import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { SearchCustomersDto } from './dto/search-customers.dto';
import { SearchCustomersPostDto } from './dto/search-customers-post.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { GoogleMapsService } from '../google-maps/google-maps.service';
import { AddressValidationService } from '../validation/address-validation.service';
import { SupabaseStorageService } from '../storage/supabase-storage.service';
import { StructuredLocationDto } from './dto/structured-location.dto';
import * as bcrypt from 'bcryptjs';
import { CompanyType, IndustryCode, Prisma } from '@prisma/client';
import { normalizeCalendarPayload } from './utils/normalize-calendar';
import { normalizeProfessionsForStorage } from './utils/normalize-professions';
import { toWorkLocationPrismaJson } from './utils/work-location-json';
import { toWorkSchedulePrismaJson } from './utils/work-schedule-json';
import {
  syncCompanyHasMultipleBranches,
  syncUserHasMultipleCompanies,
} from '../../prisma/sync-entity-flags';

@Injectable()
export class UserService {
  constructor(
    private prisma: PrismaService,
    private googleMaps: GoogleMapsService,
    private addressValidation: AddressValidationService,
    private supabaseStorage: SupabaseStorageService,
  ) {}

  async createUser(createUserDto: CreateUserDto): Promise<UserResponseDto> {
    try {
      // Verificar si el correo ya existe (solo `id` para no depender de columnas nuevas en SELECT)
      const existingUser = await this.prisma.user.findUnique({
        where: { email: createUserDto.email },
        select: { id: true },
      });

      if (existingUser) {
        return {
          status: 'warning',
          message: 'El correo ya se encuentra registrado',
        };
      }

      const locationForGeocode = this.resolveRegisterLocation(createUserDto);
      if (!locationForGeocode) {
        return {
          status: 'warning',
          message:
            'La ubicación es requerida (objeto `location` o campos planos calle/ciudad/país).',
        };
      }

      // Encriptar la contraseña antes de crear el usuario
      if (!createUserDto.password) {
        return {
          status: 'warning',
          message: 'La contraseña es requerida',
        };
      }

      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(createUserDto.password, salt);

      // Validar y geocodificar la ubicación usando Google Maps
      let locationData: any;
      let structuredLocation: StructuredLocationDto | null = null;
      try {
        // Validación robusta de la dirección
        const validationResult = this.addressValidation.validateAddressInput(
          locationForGeocode.address,
        );

        if (!validationResult.isValid) {
          const errorMessage = validationResult.errors.join('. ');
          const suggestions =
            validationResult.suggestions.length > 0
              ? ` Sugerencias: ${validationResult.suggestions.join(', ')}`
              : '';

          return {
            status: 'warning',
            message: `${errorMessage}.${suggestions}`,
          };
        }

        // Detectar direcciones sospechosas
        const suspiciousCheck = this.addressValidation.detectSuspiciousAddress(
          validationResult.cleanAddress,
        );
        if (suspiciousCheck.isSuspicious) {
          return {
            status: 'warning',
            message: `Dirección sospechosa detectada: ${suspiciousCheck.reasons.join(', ')}. Por favor, usa una dirección real.`,
          };
        }

        const cleanAddress = validationResult.cleanAddress;

        // Construir dirección completa con México al final para evitar ambigüedades
        const fullAddress = this.buildCompleteAddress(
          cleanAddress,
          locationForGeocode,
        );

        // Siempre geocodificar la dirección para generar place_id automáticamente
        locationData = await this.googleMaps.geocodeAddress(fullAddress);

        // Validar coordenadas geográficas
        const coordValidation = this.addressValidation.validateCoordinates(
          locationData.coordinates.lat,
          locationData.coordinates.lng,
          locationForGeocode.pais,
        );

        if (!coordValidation.isValid) {
          return {
            status: 'warning',
            message: `Coordenadas inválidas: ${coordValidation.errors.join(', ')}`,
          };
        }

        // Parsear la ubicación estructurada
        structuredLocation = this.parseStructuredLocation(
          locationData.address,
          locationForGeocode,
        );
      } catch (error) {
        console.error('Error en validación de dirección:', error);

        // Mensajes específicos según el tipo de error
        if (error.message.includes('No se encontró')) {
          return {
            status: 'warning',
            message:
              'No se encontró la dirección. Intenta con una dirección más específica (ej: "Calle 123, Colonia Centro, Ciudad")',
          };
        } else if (error.message.includes('API_KEY')) {
          return {
            status: 'error',
            message:
              'Error de configuración del sistema. Contacta al administrador.',
          };
        } else {
          return {
            status: 'warning',
            message:
              'La dirección no es válida. Verifica que esté escrita correctamente y sea una dirección real.',
          };
        }
      }

      // Preparar los datos para crear el usuario
      const {
        location: _locationNested,
        location_street: _regLs,
        location_colony: _regLc,
        location_city: _regLci,
        location_state: _regLst,
        location_postal_code: _regLp,
        location_country: _regLco,
        professions,
        acceptTerms,
        work_location_status,
        work_location,
        company: companyOnRegister,
        ...userData
      } = createUserDto;
      const professionsForDb = normalizeProfessionsForStorage(professions);
      const workLocationJson = toWorkLocationPrismaJson(work_location);

      if (userData.calendar !== undefined) {
        userData.calendar = normalizeCalendarPayload(
          userData.calendar,
        ) as typeof userData.calendar;
      }

      if (userData.work_schedule !== undefined) {
        const ws = toWorkSchedulePrismaJson(userData.work_schedule);
        if (ws === undefined) {
          delete userData.work_schedule;
        } else {
          userData.work_schedule = ws;
        }
      }

      // Validar que tenemos los datos de ubicación necesarios
      if (!locationData || !structuredLocation) {
        console.error('❌ Datos de ubicación faltantes:', {
          locationData: !!locationData,
          structuredLocation: !!structuredLocation,
        });
        return {
          status: 'error',
          message: 'Error al procesar la ubicación del usuario',
        };
      }

      // Crear el usuario
      const user = await this.prisma.user.create({
        data: {
          ...userData,
          password: hashedPassword,
          // Datos de ubicación de Google Maps (compatibilidad)
          location_address: locationData.address,
          location_lat: locationData.coordinates.lat,
          location_lng: locationData.coordinates.lng,
          location_place_id: locationData.place_id,
          location_bounds: locationData.bounds,
          // Datos de ubicación estructurada
          location_street: structuredLocation.street,
          location_colony: structuredLocation.colony,
          location_city: structuredLocation.city,
          location_state: structuredLocation.state,
          location_postal_code: structuredLocation.postal_code,
          location_country: structuredLocation.country,
          ...(professionsForDb !== undefined
            ? { professions: professionsForDb }
            : {}),
          ...(workLocationJson !== undefined
            ? { work_location: workLocationJson }
            : {}),
          ...(work_location_status !== undefined
            ? { work_location_status: work_location_status }
            : {}),
        },
        select: {
          id: true,
          first_name: true,
          second_name: true,
          first_surname: true,
          second_last_name: true,
          email: true,
          phone: true,
          type_user: true,
          account_type: true,
          verified: true,
          location_address: true,
          location_lat: true,
          location_lng: true,
          location_place_id: true,
          work_location: true,
          work_location_status: true,
          work_schedule: true,
          send_proposal_enabled: true,
          individual_service_delivery_mode: true,
        },
      });

      let companySummary:
        | { id: number; legal_name: string; branch_id?: number }
        | undefined;

      if (companyOnRegister) {
        const co = companyOnRegister;
        let resolvedCompanyLogo: string | null = co.logo_url?.trim()
          ? co.logo_url.trim()
          : null;
        if (resolvedCompanyLogo && !/^https?:\/\//i.test(resolvedCompanyLogo)) {
          try {
            resolvedCompanyLogo =
              await this.supabaseStorage.uploadImageFromBase64(
                resolvedCompanyLogo,
                `company-${user.id}-logo`,
                'profile-photos',
              );
          } catch (logoErr) {
            console.error(
              'No se pudo subir logo de empresa en registro:',
              logoErr,
            );
            resolvedCompanyLogo = null;
          }
        }
        try {
          companySummary = await this.prisma.$transaction(async (tx) => {
            const company = await tx.company.create({
              data: {
                owner_user_id: user.id,
                legal_name: co.legal_name,
                trade_name: co.trade_name?.trim() ? co.trade_name.trim() : null,
                industry: co.industry ?? IndustryCode.other,
                type: co.company_type ?? CompanyType.business,
                tax_id: co.tax_id?.trim() ? co.tax_id.trim() : null,
                email: co.email?.trim() ? co.email.trim() : null,
                phone: co.phone?.trim() ? co.phone.trim() : null,
                description: co.description?.trim()
                  ? co.description.trim()
                  : null,
                logo_url: resolvedCompanyLogo,
                website_url: co.website_url?.trim()
                  ? co.website_url.trim()
                  : null,
                search_tags: co.search_tags?.trim()
                  ? co.search_tags.trim()
                  : null,
                location_street: co.location_street?.trim()
                  ? co.location_street.trim()
                  : null,
                location_colony: co.location_colony?.trim()
                  ? co.location_colony.trim()
                  : null,
                location_city: co.location_city?.trim()
                  ? co.location_city.trim()
                  : null,
                location_state: co.location_state?.trim()
                  ? co.location_state.trim()
                  : null,
                location_postal_code: co.location_postal_code?.trim()
                  ? co.location_postal_code.trim()
                  : null,
                location_country: co.location_country?.trim()
                  ? co.location_country.trim()
                  : null,
                ...(co.professions !== undefined
                  ? {
                      professions:
                        normalizeProfessionsForStorage(co.professions) ?? [],
                    }
                  : {}),
              },
            });

            let branchId: number | undefined;
            if (co.branch) {
              const b = co.branch;
              const branchAddress =
                b.address?.trim() ||
                this.joinRegisterAddressParts([
                  b.location_street,
                  b.location_colony,
                  b.location_city,
                  b.location_state,
                  b.location_postal_code,
                  b.location_country,
                ]) ||
                null;
              const br = await tx.companyBranch.create({
                data: {
                  company_id: company.id,
                  name: b.name,
                  code: b.code?.trim() ? b.code.trim() : null,
                  address: branchAddress,
                  phone: b.phone?.trim() ? b.phone.trim() : null,
                  email: b.email?.trim() ? b.email.trim() : null,
                  is_main: b.is_main ?? true,
                  search_tags: b.search_tags?.trim()
                    ? b.search_tags.trim()
                    : null,
                  location_street: b.location_street?.trim()
                    ? b.location_street.trim()
                    : null,
                  location_colony: b.location_colony?.trim()
                    ? b.location_colony.trim()
                    : null,
                  location_city: b.location_city?.trim()
                    ? b.location_city.trim()
                    : null,
                  location_state: b.location_state?.trim()
                    ? b.location_state.trim()
                    : null,
                  location_postal_code: b.location_postal_code?.trim()
                    ? b.location_postal_code.trim()
                    : null,
                  location_country: b.location_country?.trim()
                    ? b.location_country.trim()
                    : null,
                  ...(b.professions !== undefined
                    ? {
                        professions:
                          normalizeProfessionsForStorage(b.professions) ?? [],
                      }
                    : {}),
                },
              });
              branchId = br.id;
            }

            await tx.userCompanyMembership.create({
              data: {
                user_id: user.id,
                company_id: company.id,
                branch_id: branchId ?? null,
                role: 'owner',
                is_default_company: true,
                is_default_branch: branchId != null,
              },
            });

            return {
              id: company.id,
              legal_name: company.legal_name,
              ...(branchId != null ? { branch_id: branchId } : {}),
            };
          });
        } catch (companyErr) {
          console.error(
            'Error al crear empresa tras registrar usuario:',
            companyErr,
          );
          return {
            status: 'warning',
            message:
              'Usuario creado, pero no se pudo crear la empresa (revisa RFC duplicado, migraciones de tablas `companies`, o datos de sucursal).',
            data: { ...user, company_error: true },
          };
        }
      }

      if (companySummary) {
        try {
          await Promise.all([
            syncUserHasMultipleCompanies(this.prisma, user.id),
            syncCompanyHasMultipleBranches(this.prisma, companySummary.id),
          ]);
        } catch (syncErr) {
          console.error(
            'Error al sincronizar flags de empresa/sucursal múltiple:',
            syncErr,
          );
        }
      }

      return {
        status: 'success',
        message: companySummary
          ? 'Usuario y empresa creados exitosamente'
          : 'Usuario creado exitosamente',
        data: companySummary ? { ...user, company: companySummary } : user,
      };
    } catch (error) {
      console.error('Error en createUser:', error);
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          const target = error.meta?.target;
          const targets = Array.isArray(target)
            ? target.map(String)
            : target != null
              ? [String(target)]
              : [];
          const isEmailUnique = targets.some(
            (t) =>
              t.toLowerCase().includes('email') ||
              t.toLowerCase().includes('users_email'),
          );
          if (isEmailUnique) {
            return {
              status: 'warning',
              message: 'El correo ya se encuentra registrado',
            };
          }
        }
        if (error.code === 'P2022') {
          return {
            status: 'warning',
            message:
              'No se pudo completar el registro: la base de datos no está al día con el servidor. Ejecuta las migraciones (`npx prisma migrate deploy`) o contacta al administrador.',
          };
        }
      }
      return {
        status: 'error',
        message: 'Error al crear el usuario',
      };
    }
  }

  async getUserById(id: number): Promise<UserResponseDto> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id },
      });

      if (!user) {
        return {
          status: 'warning',
          message: 'Usuario no encontrado',
        };
      }

      // Crear objeto de ubicación estructurada
      const structuredLocation = {
        street: user.location_street,
        colony: user.location_colony,
        city: user.location_city,
        state: user.location_state,
        postal_code: user.location_postal_code,
        country: user.location_country,
        full_address: user.location_address,
        lat: user.location_lat,
        lng: user.location_lng,
        place_id: user.location_place_id,
        bounds: user.location_bounds,
      };

      return {
        status: 'success',
        message: 'Usuario encontrado',
        data: {
          ...user,
          structured_location: structuredLocation,
        },
      };
    } catch (error) {
      console.error('Error en getUserById:', error);
      return {
        status: 'error',
        message: 'Error al obtener el usuario',
      };
    }
  }

  async updateUser(
    id: number,
    updateUserDto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    try {
      // Buscar el usuario
      const existingUser = await this.prisma.user.findUnique({
        where: { id },
      });

      if (!existingUser) {
        return {
          status: 'warning',
          message: 'Usuario no encontrado',
        };
      }

      // Procesar imágenes si están presentes
      const imageUpdates: any = {};

      // Procesar foto de perfil
      if (
        updateUserDto.profilePhoto &&
        updateUserDto.profilePhoto.trim() !== ''
      ) {
        try {
          const profilePhotoUrl = await this.supabaseStorage.uploadProfilePhoto(
            updateUserDto.profilePhoto,
            id,
          );
          imageUpdates.profilePhoto = profilePhotoUrl;
        } catch (error) {
          console.error('Error detallado al procesar foto de perfil:', error);
          return {
            status: 'error',
            message: `Error al procesar la foto de perfil: ${error.message}`,
          };
        }
      }

      // Procesar imagen de fondo
      if (updateUserDto.background && updateUserDto.background.trim() !== '') {
        try {
          const backgroundUrl =
            await this.supabaseStorage.uploadBackgroundImage(
              updateUserDto.background,
              id,
            );
          imageUpdates.background = backgroundUrl;
        } catch (error) {
          return {
            status: 'error',
            message: 'Error al procesar la imagen de fondo',
          };
        }
      }

      // Procesar fotos de trabajo
      if (updateUserDto.workPhotos && updateUserDto.workPhotos.length > 0) {
        try {
          const validWorkPhotos = updateUserDto.workPhotos.filter(
            (photo) => photo && photo.trim() !== '',
          );

          if (validWorkPhotos.length > 0) {
            const workPhotoUrls = await this.supabaseStorage.uploadWorkPhotos(
              validWorkPhotos,
              id,
            );
            imageUpdates.workPhotos = workPhotoUrls;
          }
        } catch (error) {
          return {
            status: 'error',
            message: 'Error al procesar las fotos de trabajo',
          };
        }
      }

      // Preparar los datos para actualizar el usuario
      // Extraer campos especiales que necesitan procesamiento
      const {
        profilePhoto,
        background,
        workPhotos,
        id: userId,
        type,
        professions,
        ...userData
      } = updateUserDto;

      // Si se está actualizando la contraseña, encriptarla
      const updateData = { ...userData };
      if (updateUserDto.password) {
        const salt = await bcrypt.genSalt(10);
        updateData.password = await bcrypt.hash(updateUserDto.password, salt);
      }

      // Preparar datos finales para actualización
      const finalUpdateData: any = {
        ...updateData,
        ...imageUpdates, // Incluir las URLs de las imágenes procesadas
      };

      // CRÍTICO: Agregar professions explícitamente SIEMPRE que esté presente en el DTO
      // Usar la misma lógica que createUser: ...(professions && { professions: professions })
      let professionsToSave: any = null;

      if (updateUserDto.professions !== undefined) {
        professionsToSave = updateUserDto.professions;
      } else if (professions !== undefined) {
        professionsToSave = professions;
      }

      if (professionsToSave !== null && professionsToSave !== undefined) {
        if (Array.isArray(professionsToSave)) {
          const flattened = normalizeProfessionsForStorage(professionsToSave);
          finalUpdateData.professions = flattened ?? [];
        } else {
          finalUpdateData.professions = [];
        }
      }

      if (finalUpdateData.calendar !== undefined) {
        finalUpdateData.calendar = normalizeCalendarPayload(
          finalUpdateData.calendar,
        );
      }

      if (finalUpdateData.work_location !== undefined) {
        const wj = toWorkLocationPrismaJson(finalUpdateData.work_location);
        if (wj === undefined) {
          delete finalUpdateData.work_location;
        } else {
          finalUpdateData.work_location = wj;
        }
      }

      if (finalUpdateData.work_schedule !== undefined) {
        const ws = toWorkSchedulePrismaJson(finalUpdateData.work_schedule);
        if (ws === undefined) {
          delete finalUpdateData.work_schedule;
        } else {
          finalUpdateData.work_schedule = ws;
        }
      }

      // Actualizar el usuario
      const user = await this.prisma.user.update({
        where: { id },
        data: finalUpdateData,
        select: {
          id: true,
          first_name: true,
          second_name: true,
          first_surname: true,
          second_last_name: true,
          email: true,
          phone: true,
          type_user: true,
          verified: true,
          profilePhoto: true,
          background: true,
          workPhotos: true,
          professions: true,
          calendar: true,
          work_location: true,
          work_location_status: true,
          work_schedule: true,
          send_proposal_enabled: true,
          individual_service_delivery_mode: true,
          location_address: true,
          location_lat: true,
          location_lng: true,
          location_place_id: true,
        },
      });

      const normalizedUser = {
        ...user,
        professions: user.professions || [],
      };

      return {
        status: 'success',
        message: 'Usuario actualizado exitosamente',
        data: normalizedUser,
      };
    } catch (error) {
      console.error('Error en updateUser:', error);
      return {
        status: 'error',
        message: 'Error al actualizar el usuario',
      };
    }
  }

  async searchCustomers(
    searchParams: SearchCustomersDto,
  ): Promise<UserResponseDto> {
    try {
      const { type_service, type_location, page = 1 } = searchParams;
      const pageSize = 2;
      const offset = (page - 1) * pageSize;

      const whereCondition: any = {};

      // Agregar condición para profesiones si existe type_service
      if (type_service) {
        whereCondition.professions = {
          path: '$[*].id',
          array_contains: type_service,
        };
      }

      const [users, total] = await Promise.all([
        this.prisma.user.findMany({
          where: whereCondition,
          skip: offset,
          take: pageSize,
          orderBy: { id: 'asc' },
          select: {
            id: true,
            first_name: true,
            second_name: true,
            first_surname: true,
            second_last_name: true,
            email: true,
            phone: true,
            description: true,
            type_user: true,
            verified: true,
            reviewsCount: true,
            rating: true,
            professions: true,
            workPhotos: true,
            location_address: true,
            location_lat: true,
            location_lng: true,
            location_place_id: true,
          },
        }),
        this.prisma.user.count({
          where: whereCondition,
        }),
      ]);

      const totalPages = Math.ceil(total / pageSize);
      const pageNumbers = Array.from(
        { length: totalPages },
        (_, index) => index + 1,
      );

      if (!users.length) {
        return {
          status: 'warning',
          message: 'No se encontraron usuarios',
          totalPages: [],
          currentPage: page,
          pageSize: pageSize,
        };
      }

      return {
        status: 'success',
        message: 'Usuarios encontrados',
        data: users,
        totalPages: pageNumbers,
        currentPage: page,
        pageSize: pageSize,
        total: total,
      };
    } catch (error) {
      console.error('Error en la consulta:', error);
      return {
        status: 'error',
        message: 'Error al buscar usuarios',
      };
    }
  }

  // Métodos adicionales para mantener compatibilidad
  create(createUserDto: CreateUserDto) {
    return this.createUser(createUserDto);
  }

  findAll() {
    return `This action returns all user`;
  }

  findOne(id: number) {
    return this.getUserById(id);
  }

  update(id: number, updateUserDto: UpdateUserDto) {
    return this.updateUser(id, updateUserDto);
  }

  remove(id: number) {
    return `This action removes a #${id} user`;
  }

  async rawUser(id: number) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id },
        include: {
          // Incluir todas las relaciones para obtener el esquema completo
          jobs: true,
          sentMessages: true,
          receivedMessages: true,
          user1Chats: true,
          user2Chats: true,
          proposals: true,
          reviews: true,
        },
      });

      if (!user) {
        return {
          status: 'warning',
          message: 'Usuario no encontrado',
        };
      }

      // Devolver el objeto tal como viene de la base de datos con todas las relaciones
      return {
        status: 'success',
        message: 'Usuario raw encontrado',
        data: user,
      };
    } catch (error) {
      console.error('Error en rawUser:', error);
      return {
        status: 'error',
        message: 'Error al obtener el usuario',
      };
    }
  }

  /**
   * Corrige la ubicación estructurada de un usuario existente
   */
  async fixStructuredLocation(id: number) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id },
      });

      if (!user) {
        return {
          status: 'warning',
          message: 'Usuario no encontrado',
        };
      }

      if (!user.location_address) {
        return {
          status: 'warning',
          message: 'El usuario no tiene dirección registrada',
        };
      }

      // Crear un objeto location simulado para usar con parseStructuredLocation
      const mockLocation = {
        municipio: user.location_city,
        estado: user.location_state,
        codigo_postal: user.location_postal_code,
        pais: user.location_country,
      };

      // Parsear la ubicación con la función mejorada
      const structuredLocation = this.parseStructuredLocation(
        user.location_address,
        mockLocation,
      );

      // Actualizar el usuario con la ubicación corregida
      const updatedUser = await this.prisma.user.update({
        where: { id },
        data: {
          location_street: structuredLocation.street,
          location_colony: structuredLocation.colony,
          location_city: structuredLocation.city,
          location_state: structuredLocation.state,
          location_postal_code: structuredLocation.postal_code,
          location_country: structuredLocation.country,
        },
      });

      return {
        status: 'success',
        message: 'Ubicación estructurada corregida exitosamente',
        data: {
          user_id: id,
          old_location: {
            street: user.location_street,
            colony: user.location_colony,
            city: user.location_city,
            state: user.location_state,
            postal_code: user.location_postal_code,
            country: user.location_country,
          },
          new_location: structuredLocation,
        },
      };
    } catch (error) {
      console.error('Error en fixStructuredLocation:', error);
      return {
        status: 'error',
        message: 'Error al corregir la ubicación estructurada',
      };
    }
  }

  /** Une partes de dirección del registro (empresa/sucursal) en una sola línea. */
  private joinRegisterAddressParts(parts: (string | undefined)[]): string {
    return parts
      .map((p) => (typeof p === 'string' ? p.trim() : ''))
      .filter((p) => p.length > 0)
      .join(', ');
  }

  /**
   * `location` anidado (address) o campos planos tipo front: location_street + city + country.
   */
  private resolveRegisterLocation(dto: CreateUserDto): {
    address: string;
    place_id?: string;
    estado?: string;
    municipio?: string;
    codigo_postal?: string;
    pais?: string;
  } | null {
    const nested = dto.location;
    if (nested?.address?.trim()) {
      return nested;
    }
    const street = dto.location_street?.trim();
    const city = dto.location_city?.trim();
    const country = dto.location_country?.trim();
    if (!street || !city || !country) {
      return null;
    }
    const parts = [
      street,
      dto.location_colony?.trim(),
      city,
      dto.location_state?.trim(),
      dto.location_postal_code?.trim(),
      country,
    ].filter((p): p is string => !!p && p.length > 0);
    return {
      address: parts.join(', '),
      pais: country,
      estado: dto.location_state?.trim(),
      municipio: city,
      codigo_postal: dto.location_postal_code?.trim(),
    };
  }

  /**
   * Parsea una dirección completa en componentes estructurados
   */
  private parseStructuredLocation(
    address: string,
    location: any,
  ): StructuredLocationDto {
    const parts = address.split(',').map((part) => part.trim());

    // Función para extraer código postal de una cadena
    const extractPostalCode = (text: string): string | undefined => {
      const postalMatch = text.match(/\b\d{5}\b/);
      return postalMatch ? postalMatch[0] : undefined;
    };

    // Función para limpiar texto de código postal
    const cleanFromPostalCode = (text: string): string => {
      return text.replace(/\b\d{5}\b/g, '').trim();
    };

    // Determinar colonia (segunda parte sin código postal)
    let colony = parts[1] || undefined;
    if (colony) {
      colony = cleanFromPostalCode(colony);
      if (colony === '') colony = undefined;
    }

    // Determinar código postal (buscar en todas las partes)
    let postalCode = location.codigo_postal || undefined;
    if (!postalCode) {
      for (const part of parts) {
        const found = extractPostalCode(part);
        if (found) {
          postalCode = found;
          break;
        }
      }
    }

    // Determinar ciudad (municipio del usuario o tercera parte limpia)
    let city = location.municipio || undefined;
    if (!city && parts[2]) {
      city = cleanFromPostalCode(parts[2]);
      if (city === '') city = undefined;
    }

    return {
      street: parts[0] || undefined, // Primera parte: calle y número
      colony: colony, // Segunda parte: colonia (sin código postal)
      city: city, // Ciudad/municipio
      state: location.estado || parts[3] || undefined, // Estado
      postal_code: postalCode, // Código postal extraído
      country: location.pais || 'México', // País
      full_address: address, // Dirección completa para compatibilidad
    };
  }

  /**
   * Construye una dirección completa usando el país del usuario
   */
  private buildCompleteAddress(address: string, location: any): string {
    const parts: string[] = [];

    // Agregar la dirección base
    parts.push(address.trim());

    // Agregar municipio si existe
    if (location.municipio) {
      parts.push(location.municipio.trim());
    }

    // Agregar estado si existe
    if (location.estado) {
      parts.push(location.estado.trim());
    }

    // Agregar código postal si existe
    if (location.codigo_postal) {
      parts.push(location.codigo_postal.trim());
    }

    // Usar el país del usuario, o México por defecto
    const pais = location.pais || 'México';
    parts.push(pais);

    const fullAddress = parts.join(', ');

    return fullAddress;
  }

  async searchCustomersPost(
    searchParams: SearchCustomersPostDto,
  ): Promise<UserResponseDto> {
    try {
      const { type, type_service, type_location, page = 1, id_user } =
        searchParams;
      const effectiveType = type?.trim() || 'get-all';
      console.log(
        '[searchCustomersPost] params =>',
        JSON.stringify(searchParams, null, 2),
      );
      const pageSize = 10; // Aumentamos el tamaño de página para POST
      const offset = (page - 1) * pageSize;
      const normalizeText = (value?: string) =>
        (value ?? '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim();

      const whereCondition: any = {};

      // Filtrar por tipo de usuario si es necesario
      if (effectiveType === 'get-user') {
        // Buscar trabajadores (profesionales)
        whereCondition.type_user = 'worker';
      }

      // Agregar condición para profesiones si existe type_service (comentado temporalmente)
      // if (type_service) {
      //   // Usar consulta SQL raw para buscar en el JSON
      //   whereCondition.professions = {
      //     not: null
      //   };
      // }

      if (
        id_user !== undefined &&
        id_user !== null &&
        Number.isFinite(Number(id_user))
      ) {
        whereCondition.id = { not: Number(id_user) };
      }

      // Filtrar por ubicación usando place_id o descripción
      if (type_location?.place_id) {
        // Buscar por place_id exacto o por descripción que contenga "Cancún"
        whereCondition.OR = [
          { location_place_id: type_location.place_id },
          { location_address: { contains: 'Cancún' } },
        ];
      }

      const locationDescription = type_location?.description?.trim();
      const locationDescriptionNormalized = normalizeText(
        type_location?.description,
      );
      const locationMainText = type_location?.main_text?.trim();
      const locationMainTextNormalized = normalizeText(
        type_location?.main_text,
      );

      const companyLocationFilter = type_location?.place_id
        ? {
            OR: [
              { location_place_id: type_location.place_id },
              ...(locationDescription
                ? [
                    {
                      location_address: {
                        contains: locationDescription,
                        mode: 'insensitive' as const,
                      },
                    },
                  ]
                : []),
              ...(locationDescriptionNormalized &&
              locationDescriptionNormalized.toLowerCase() !==
                locationDescription?.toLowerCase()
                ? [
                    {
                      location_address: {
                        contains: locationDescriptionNormalized,
                        mode: 'insensitive' as const,
                      },
                    },
                  ]
                : []),
              ...(locationMainText
                ? [
                    {
                      location_address: {
                        contains: locationMainText,
                        mode: 'insensitive' as const,
                      },
                    },
                    {
                      location_city: {
                        contains: locationMainText,
                        mode: 'insensitive' as const,
                      },
                    },
                    {
                      location_state: {
                        contains: locationMainText,
                        mode: 'insensitive' as const,
                      },
                    },
                    {
                      location_country: {
                        contains: locationMainText,
                        mode: 'insensitive' as const,
                      },
                    },
                  ]
                : []),
              ...(locationMainTextNormalized &&
              locationMainTextNormalized.toLowerCase() !==
                locationMainText?.toLowerCase()
                ? [
                    {
                      location_address: {
                        contains: locationMainTextNormalized,
                        mode: 'insensitive' as const,
                      },
                    },
                    {
                      location_city: {
                        contains: locationMainTextNormalized,
                        mode: 'insensitive' as const,
                      },
                    },
                    {
                      location_state: {
                        contains: locationMainTextNormalized,
                        mode: 'insensitive' as const,
                      },
                    },
                    {
                      location_country: {
                        contains: locationMainTextNormalized,
                        mode: 'insensitive' as const,
                      },
                    },
                  ]
                : []),
            ],
          }
        : {};

      const includeUsers =
        effectiveType === 'get-user' || effectiveType === 'get-all';
      const excludeCompaniesForViewer =
        id_user !== undefined &&
        id_user !== null &&
        Number.isFinite(Number(id_user));
      const includeCompanies =
        !excludeCompaniesForViewer &&
        (effectiveType === 'get-company' || effectiveType === 'get-all');
      const includeBranches =
        effectiveType === 'get-branch' || effectiveType === 'get-all';
      console.log('[searchCustomersPost] include flags =>', {
        includeUsers,
        includeCompanies,
        includeBranches,
      });

      // Consulta normal con todos los filtros
      const [users, total, companies, branches] = await Promise.all([
        includeUsers
          ? this.prisma.user.findMany({
              where: whereCondition,
              skip: offset,
              take: pageSize,
              orderBy: { id: 'asc' },
              select: {
                id: true,
                first_name: true,
                second_name: true,
                first_surname: true,
                second_last_name: true,
                email: true,
                phone: true,
                description: true,
                type_user: true,
                verified: true,
                reviewsCount: true,
                rating: true,
                professions: true,
                workPhotos: true,
                location_address: true,
                location_lat: true,
                location_lng: true,
                location_place_id: true,
                profilePhoto: true,
              },
            })
          : Promise.resolve([] as any[]),
        includeUsers
          ? this.prisma.user.count({
              where: whereCondition,
            })
          : Promise.resolve(0),
        includeCompanies
          ? this.prisma.company.findMany({
              where: {
                is_active: true,
                AND: [
                  ...((companyLocationFilter as any).OR
                    ? [companyLocationFilter]
                    : []),
                ],
              },
              orderBy: { id: 'asc' },
              select: {
                id: true,
                legal_name: true,
                trade_name: true,
                type: true,
                industry: true,
                catalog_enabled: true,
                email: true,
                phone: true,
                description: true,
                logo_url: true,
                website_url: true,
                search_tags: true,
                professions: true,
                location_address: true,
                location_lat: true,
                location_lng: true,
                location_place_id: true,
                location_city: true,
                location_state: true,
                is_active: true,
              },
            })
          : Promise.resolve([] as any[]),
        includeBranches
          ? this.prisma.companyBranch.findMany({
              where: {
                is_active: true,
                company: {
                  is_active: true,
                },
                AND: [
                  ...(type_location?.place_id
                    ? [
                        {
                          OR: [
                            { location_place_id: type_location.place_id },
                            ...(locationDescription
                              ? [
                                  {
                                    address: {
                                      contains: locationDescription,
                                      mode: 'insensitive' as const,
                                    },
                                  },
                                ]
                              : []),
                            ...(locationDescriptionNormalized &&
                            locationDescriptionNormalized.toLowerCase() !==
                              locationDescription?.toLowerCase()
                              ? [
                                  {
                                    address: {
                                      contains: locationDescriptionNormalized,
                                      mode: 'insensitive' as const,
                                    },
                                  },
                                ]
                              : []),
                            ...(locationMainText
                              ? [
                                  {
                                    address: {
                                      contains: locationMainText,
                                      mode: 'insensitive' as const,
                                    },
                                  },
                                  {
                                    location_city: {
                                      contains: locationMainText,
                                      mode: 'insensitive' as const,
                                    },
                                  },
                                  {
                                    location_state: {
                                      contains: locationMainText,
                                      mode: 'insensitive' as const,
                                    },
                                  },
                                  {
                                    location_country: {
                                      contains: locationMainText,
                                      mode: 'insensitive' as const,
                                    },
                                  },
                                ]
                              : []),
                            ...(locationMainTextNormalized &&
                            locationMainTextNormalized.toLowerCase() !==
                              locationMainText?.toLowerCase()
                              ? [
                                  {
                                    address: {
                                      contains: locationMainTextNormalized,
                                      mode: 'insensitive' as const,
                                    },
                                  },
                                  {
                                    location_city: {
                                      contains: locationMainTextNormalized,
                                      mode: 'insensitive' as const,
                                    },
                                  },
                                  {
                                    location_state: {
                                      contains: locationMainTextNormalized,
                                      mode: 'insensitive' as const,
                                    },
                                  },
                                  {
                                    location_country: {
                                      contains: locationMainTextNormalized,
                                      mode: 'insensitive' as const,
                                    },
                                  },
                                ]
                              : []),
                          ],
                        },
                      ]
                    : []),
                ],
              },
              orderBy: { id: 'asc' },
              select: {
                id: true,
                company_id: true,
                name: true,
                code: true,
                phone: true,
                email: true,
                address: true,
                location_lat: true,
                location_lng: true,
                location_place_id: true,
                location_city: true,
                location_state: true,
                search_tags: true,
                professions: true,
                is_main: true,
                is_active: true,
                company: {
                  select: {
                    id: true,
                    legal_name: true,
                    trade_name: true,
                    logo_url: true,
                  },
                },
              },
            })
          : Promise.resolve([] as any[]),
      ]);
      console.log('[searchCustomersPost] raw counts =>', {
        users: users.length,
        companies: companies.length,
        branches: branches.length,
      });

      // Filtrar por profesiones en JavaScript si es necesario
      let filteredUsers = users;
      if (type_service) {
        // type_service es el id de la profesión directamente
        filteredUsers = users.filter((user) => {
          if (!user.professions || !Array.isArray(user.professions)) {
            return false;
          }
          return user.professions.some(
            (prof) =>
              prof && typeof prof === 'object' && prof.id === type_service,
          );
        });
      }

      let filteredCompanies = companies;
      if (type_service !== undefined) {
        filteredCompanies = companies.filter((company: any) => {
          if (!company.professions || !Array.isArray(company.professions)) {
            return false;
          }
          return company.professions.some(
            (prof: any) =>
              prof &&
              typeof prof === 'object' &&
              (prof.id === type_service ||
                String(prof.id) === String(type_service)),
          );
        });
      }
      console.log('[searchCustomersPost] company filters =>', {
        type_service,
        before: companies.length,
        after: filteredCompanies.length,
        sample: filteredCompanies.slice(0, 3).map((c: any) => ({
          id: c.id,
          legal_name: c.legal_name,
          location_place_id: c.location_place_id,
          professions: c.professions,
        })),
      });

      let filteredBranches = branches;
      if (type_service !== undefined) {
        filteredBranches = branches.filter((branch: any) => {
          if (!branch.professions || !Array.isArray(branch.professions)) {
            return false;
          }
          return branch.professions.some(
            (prof: any) =>
              prof &&
              typeof prof === 'object' &&
              (prof.id === type_service ||
                String(prof.id) === String(type_service)),
          );
        });
      }

      const usersWithType = filteredUsers.map((user) => ({
        ...user,
        type_object: 'user',
      }));

      const companiesWithType = filteredCompanies.map((company: any) => ({
        ...company,
        type_object: 'company',
      }));

      const branchesWithType = filteredBranches.map((branch) => ({
        ...branch,
        type_object: 'branch',
      }));

      const objects = [
        ...usersWithType,
        ...companiesWithType,
        ...branchesWithType,
      ];

      return {
        status: 'success',
        message: `Se encontraron ${objects.length} resultados`,
        data: {
          users: usersWithType,
          companies: companiesWithType,
          branches: branchesWithType,
          objects,
          pagination: {
            page,
            pageSize,
            total: filteredUsers.length,
            totalPages: Math.ceil(filteredUsers.length / pageSize),
          },
          searchParams: {
            type,
            type_service,
            location: type_location,
            page,
            id_user,
          },
        },
      };
    } catch (error) {
      console.error('Error en búsqueda POST:', error);
      return {
        status: 'error',
        message: 'Error al buscar profesionales',
        data: null,
      };
    }
  }

  async updateRating(userId: number, rating: number) {
    try {
      // Verificar que el usuario existe
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
      });

      if (!user) {
        return {
          status: 'error',
          message: 'Usuario no encontrado',
          data: null,
        };
      }

      // Actualizar el rating del usuario
      const updatedUser = await this.prisma.user.update({
        where: { id: userId },
        data: {
          rating: rating,
        },
        select: {
          id: true,
          first_name: true,
          first_surname: true,
          rating: true,
          reviewsCount: true,
        },
      });

      return {
        status: 'success',
        message: 'Rating actualizado exitosamente',
        data: updatedUser,
      };
    } catch (error) {
      console.error('Error updating rating:', error);
      return {
        status: 'error',
        message: 'Error al actualizar el rating',
        data: null,
      };
    }
  }

  async findUserWithReviewsAndProposals(id: number) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id },
        include: {
          ownedCompanies: {
            where: { is_active: true },
            orderBy: { id: 'asc' },
            select: {
              id: true,
              legal_name: true,
              trade_name: true,
              industry: true,
              type: true,
              tax_id: true,
              email: true,
              phone: true,
              description: true,
              logo_url: true,
              website_url: true,
              search_tags: true,
              professions: true,
              is_active: true,
              created_at: true,
              // Location fields for company
              location_address: true,
              location_lat: true,
              location_lng: true,
              location_place_id: true,
              location_bounds: true,
              location_street: true,
              location_colony: true,
              location_city: true,
              location_state: true,
              location_postal_code: true,
              location_country: true,
              // Status flags (buttons)
              calendar_enabled: true,
              map_enabled: true,
              catalog_enabled: true,
              branches: {
                where: { is_active: true },
                orderBy: [{ is_main: 'desc' }, { id: 'asc' }],
                select: {
                  id: true,
                  company_id: true,
                  name: true,
                  code: true,
                  address: true,
                  phone: true,
                  email: true,
                  photo_url: true,
                  is_main: true,
                  industry_override: true,
                  search_tags: true,
                  professions: true,
                  is_active: true,
                  // Location fields for branch
                  location_lat: true,
                  location_lng: true,
                  location_place_id: true,
                  location_bounds: true,
                  location_street: true,
                  location_colony: true,
                  location_city: true,
                  location_state: true,
                  location_postal_code: true,
                  location_country: true,
                },
              },
            },
          },
          // Información básica del usuario
          jobs: {
            select: {
              id: true,
              title: true,
              description: true,
              status: true,
              created_at: true,
              updated_at: true,
              category: true,
              budget: true,
              location: true,
              urgency: true,
              professions: true,
              images: true,
              price: true,
              proposalsCount: true,
              viewsCount: true,
              requirements: true,
              timeline: true,
              workType: true,
            },
            orderBy: {
              created_at: 'desc',
            },
          },
          proposals: {
            include: {
              user: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  profilePhoto: true,
                  email: true,
                  phone: true,
                  type_user: true,
                },
              },
              message: {
                select: {
                  id: true,
                  message: true,
                  created_at: true,
                  title: true,
                  type_message: true,
                },
              },
            },
            orderBy: {
              created_at: 'desc',
            },
          },
          reviews: {
            include: {
              user: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  profilePhoto: true,
                },
              },
            },
            orderBy: {
              created_at: 'desc',
            },
          },
        },
      });

      if (!user) {
        return {
          status: 'error',
          message: 'Usuario no encontrado',
          data: null,
        };
      }

      // Buscar job proposals relacionadas con las reviews del usuario
      const reviewsWithProposals = await Promise.all(
        user.reviews.map(async (review) => {
          let proposal: any = null;

          if (review.job_id) {
            proposal = await this.prisma.jobProposal.findFirst({
              where: {
                id: review.job_id,
              },
              include: {
                user: {
                  select: {
                    id: true,
                    first_name: true,
                    first_surname: true,
                    profilePhoto: true,
                  },
                },
                message: {
                  select: {
                    id: true,
                    message: true,
                    created_at: true,
                  },
                },
              },
            });
          }

          return {
            ...review,
            proposal,
          };
        }),
      );

      const normalizedUser = {
        ...user,
        professions: user.professions || [],
        reviews: reviewsWithProposals,
      };

      return {
        status: 'success',
        message: 'Usuario con reviews y propuestas obtenido exitosamente',
        data: normalizedUser,
      };
    } catch (error) {
      console.error('Error fetching user with reviews and proposals:', error);
      return {
        status: 'error',
        message: 'Error al obtener el usuario con reviews y propuestas',
        data: null,
      };
    }
  }
}
