import { Injectable, Logger } from '@nestjs/common';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';
import { PrismaService } from '../../prisma/prisma.service';
import {
  syncCompanyHasMultipleBranches,
  syncUserHasMultipleCompanies,
} from '../../prisma/sync-entity-flags';
import { normalizeProfessionsForStorage } from '../user/utils/normalize-professions';
import { GoogleMapsService } from '../google-maps/google-maps.service';
import { AddressValidationService } from '../validation/address-validation.service';
import { SupabaseStorageService } from '../storage/supabase-storage.service';
import { SaveMyStoreDto } from './dto/save-my-store.dto';

@Injectable()
export class CompanyService {
  private readonly logger = new Logger(CompanyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly googleMaps: GoogleMapsService,
    private readonly addressValidation: AddressValidationService,
    private readonly supabaseStorage: SupabaseStorageService,
  ) {}

  private isHttpUrl(value: string): boolean {
    return /^https?:\/\//i.test((value || '').trim());
  }

  private isBase64ImageLike(value: string): boolean {
    const trimmed = (value || '').trim();
    if (!trimmed) return false;
    if (/^data:image\/(jpeg|jpg|png|gif|webp);base64,/i.test(trimmed))
      return true;
    const compact = trimmed.replace(/\s+/g, '');
    return (
      compact.startsWith('iVBORw0KGgo') ||
      compact.startsWith('/9j/') ||
      compact.startsWith('R0lGOD') ||
      compact.startsWith('UklGR')
    );
  }

  private buildLocationAddressFromStructured(input: {
    location_street?: string | null;
    location_colony?: string | null;
    location_city?: string | null;
    location_state?: string | null;
    location_postal_code?: string | null;
    location_country?: string | null;
  }): string | null {
    const parts = [
      input.location_street,
      input.location_colony,
      input.location_city,
      input.location_state,
      input.location_postal_code,
      input.location_country,
    ]
      .map((p) => (typeof p === 'string' ? p.trim() : ''))
      .filter((p) => p.length > 0);

    return parts.length > 0 ? parts.join(', ') : null;
  }

  private buildCompleteAddress(
    address: string,
    country?: string | null,
  ): string {
    const clean = address.trim();
    if (!clean) return clean;
    const finalCountry = (country || 'México').trim();
    if (!finalCountry) return clean;
    if (clean.toLowerCase().includes(finalCountry.toLowerCase())) return clean;
    return `${clean}, ${finalCountry}`;
  }

  private async attachCatalogCategoriesIfEnabled(company: any) {
    if (!company) return company;
    if (!company.catalog_enabled) return company;

    const rows = await this.prisma.catalogItem.findMany({
      where: { company_id: company.id, is_active: true },
      select: { category_id: true },
      distinct: ['category_id'],
    });

    const categoryIds = rows.map((r) => r.category_id);
    if (categoryIds.length === 0) {
      return { ...company, catalog_categories: [] };
    }

    const categories = await this.prisma.catalogCategory.findMany({
      where: { id: { in: categoryIds }, is_active: true },
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
    });

    return { ...company, catalog_categories: categories };
  }

  async create(createCompanyDto: CreateCompanyDto) {
    try {
      const normalizedCreateProfessions =
        createCompanyDto.professions !== undefined
          ? normalizeProfessionsForStorage(createCompanyDto.professions)
          : undefined;

      if (
        createCompanyDto.professions !== undefined &&
        normalizedCreateProfessions === undefined
      ) {
        return {
          status: 'warning',
          message:
            'Formato inválido en professions. Usa array JSON: [{ id, name }]',
        };
      }

      const structuredAddress = this.buildLocationAddressFromStructured({
        location_street: createCompanyDto.location_street ?? null,
        location_colony: createCompanyDto.location_colony ?? null,
        location_city: createCompanyDto.location_city ?? null,
        location_state: createCompanyDto.location_state ?? null,
        location_postal_code: createCompanyDto.location_postal_code ?? null,
        location_country: createCompanyDto.location_country ?? null,
      });

      const rawAddress =
        createCompanyDto.location_address?.trim() || structuredAddress;
      let geocodedLocation: any = {};

      if (rawAddress) {
        const validation =
          this.addressValidation.validateAddressInput(rawAddress);
        if (!validation.isValid) {
          return {
            status: 'warning',
            message: `Dirección de empresa inválida: ${validation.errors.join('. ')}`,
          };
        }

        const fullAddress = this.buildCompleteAddress(
          validation.cleanAddress,
          createCompanyDto.location_country,
        );

        try {
          const locationData =
            await this.googleMaps.geocodeAddress(fullAddress);
          const coordValidation = this.addressValidation.validateCoordinates(
            locationData.coordinates.lat,
            locationData.coordinates.lng,
            createCompanyDto.location_country,
          );
          if (!coordValidation.isValid) {
            return {
              status: 'warning',
              message: `Coordenadas inválidas para empresa: ${coordValidation.errors.join(', ')}`,
            };
          }

          geocodedLocation = {
            location_address: locationData.address,
            location_lat: locationData.coordinates.lat,
            location_lng: locationData.coordinates.lng,
            location_place_id: locationData.place_id,
            location_bounds: locationData.bounds ?? null,
          };
        } catch {
          return {
            status: 'warning',
            message: 'No se pudo geocodificar la dirección de la empresa',
          };
        }
      }

      const requestedLogo = createCompanyDto.logo_url?.trim() || null;
      const shouldUploadLogo =
        requestedLogo != null && this.isBase64ImageLike(requestedLogo);
      const storedLogoUrl =
        requestedLogo != null && this.isHttpUrl(requestedLogo)
          ? requestedLogo
          : null;

      const company = await this.prisma.company.create({
        data: {
          owner_user_id: createCompanyDto.owner_user_id,
          legal_name: createCompanyDto.legal_name,
          trade_name: createCompanyDto.trade_name?.trim() || null,
          type: createCompanyDto.type,
          industry: createCompanyDto.industry,
          tax_id: createCompanyDto.tax_id?.trim() || null,
          email: createCompanyDto.email?.trim() || null,
          phone: createCompanyDto.phone?.trim() || null,
          description: createCompanyDto.description?.trim() || null,
          search_tags: createCompanyDto.search_tags?.trim() || null,
          logo_url: storedLogoUrl,
          website_url: createCompanyDto.website_url?.trim() || null,
          location_address: createCompanyDto.location_address?.trim() || null,
          location_lat: createCompanyDto.location_lat ?? null,
          location_lng: createCompanyDto.location_lng ?? null,
          location_place_id: createCompanyDto.location_place_id?.trim() || null,
          location_bounds: createCompanyDto.location_bounds ?? null,
          location_street: createCompanyDto.location_street?.trim() || null,
          location_colony: createCompanyDto.location_colony?.trim() || null,
          location_city: createCompanyDto.location_city?.trim() || null,
          location_state: createCompanyDto.location_state?.trim() || null,
          location_postal_code:
            createCompanyDto.location_postal_code?.trim() || null,
          location_country: createCompanyDto.location_country?.trim() || null,
          calendar: createCompanyDto.calendar ?? null,
          calendar_enabled: createCompanyDto.calendar_enabled ?? false,
          map_enabled: createCompanyDto.map_enabled ?? false,
          catalog_enabled: createCompanyDto.catalog_enabled ?? false,
          ...geocodedLocation,
          ...(normalizedCreateProfessions !== undefined
            ? { professions: normalizedCreateProfessions }
            : {}),
        },
      });

      if (shouldUploadLogo && requestedLogo) {
        try {
          const uploadedLogoUrl = await this.supabaseStorage.uploadCompanyPhoto(
            requestedLogo,
            company.id,
          );
          await this.prisma.company.update({
            where: { id: company.id },
            data: { logo_url: uploadedLogoUrl },
          });
          (company as any).logo_url = uploadedLogoUrl;
        } catch (error) {
          this.logger.error('Error al subir logo de empresa:', error);
        }
      }

      const companyWithCatalog =
        await this.attachCatalogCategoriesIfEnabled(company);

      await Promise.all([
        syncUserHasMultipleCompanies(
          this.prisma,
          createCompanyDto.owner_user_id,
        ),
        syncCompanyHasMultipleBranches(this.prisma, company.id),
      ]);

      return {
        status: 'success',
        message: 'Empresa creada exitosamente',
        data: companyWithCatalog,
      };
    } catch (error) {
      console.error('Error en create company:', error);
      return {
        status: 'error',
        message: 'Error al crear empresa',
      };
    }
  }

  /** Tienda del profesional = su primera empresa activa (misma regla que usa user/search para el Marketplace). */
  private findStoreOf(userId: number) {
    return this.prisma.company.findFirst({
      where: { owner_user_id: userId, is_active: true },
      orderBy: { id: 'asc' },
      select: { id: true, trade_name: true, description: true, logo_url: true },
    });
  }

  /** GET company/my-store: la tienda del usuario del token (null si aún no la crea). */
  async getMyStore(userId: number) {
    const store = await this.findStoreOf(userId);
    return { status: 'success', data: store };
  }

  /**
   * PATCH company/my-store: crea o edita la tienda del usuario del token. Si no tiene empresa, crea una con la razón
   * social = nombre comercial o su nombre (obligatoria en `companies`) y sus oficios. El logo en base64 se sube a
   * Storage y la URL queda en `logo_url`.
   */
  async saveMyStore(userId: number, dto: SaveMyStoreDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, first_name: true, first_surname: true, professions: true },
    });
    if (!user) return { status: 'error', message: 'Usuario no encontrado', data: null };

    const trade = dto.trade_name !== undefined ? dto.trade_name.trim() || null : undefined;
    const description = dto.description !== undefined ? dto.description.trim() || null : undefined;
    let store = await this.findStoreOf(userId);

    if (!store) {
      const personName = [user.first_name, user.first_surname].filter(Boolean).join(' ').trim() || 'Mi tienda';
      const created = await this.prisma.company.create({
        data: {
          owner_user_id: userId,
          legal_name: trade || personName,
          trade_name: trade ?? null,
          description: description ?? null,
          catalog_enabled: true,
          ...(Array.isArray(user.professions) ? { professions: user.professions as any } : {}),
        },
        select: { id: true, trade_name: true, description: true, logo_url: true },
      });
      await syncUserHasMultipleCompanies(this.prisma, userId);
      store = created;
    } else if (trade !== undefined || description !== undefined) {
      store = await this.prisma.company.update({
        where: { id: store.id },
        data: {
          ...(trade !== undefined ? { trade_name: trade } : {}),
          ...(description !== undefined ? { description } : {}),
          updated_at: new Date(),
        },
        select: { id: true, trade_name: true, description: true, logo_url: true },
      });
    }

    if (dto.logo_base64?.trim()) {
      try {
        const url = await this.supabaseStorage.uploadCompanyPhoto(dto.logo_base64.trim(), store.id);
        store = await this.prisma.company.update({
          where: { id: store.id },
          data: { logo_url: url, updated_at: new Date() },
          select: { id: true, trade_name: true, description: true, logo_url: true },
        });
      } catch (error: any) {
        this.logger.error('Error al subir logo de la tienda:', error);
        return {
          status: 'warning',
          message: 'Se guardó la tienda, pero no se pudo subir el logo. Inténtalo de nuevo.',
          data: store,
        };
      }
    } else if (dto.remove_logo) {
      store = await this.prisma.company.update({
        where: { id: store.id },
        data: { logo_url: null, updated_at: new Date() },
        select: { id: true, trade_name: true, description: true, logo_url: true },
      });
    }

    return { status: 'success', message: 'Tienda guardada', data: store };
  }

  async findAll() {
    return this.prisma.company.findMany({
      orderBy: { id: 'desc' },
    });
  }

  /** Empresas donde el usuario es dueño (`owner_user_id`). */
  async findByOwnerUserId(ownerUserId: number) {
    const data = await this.prisma.company.findMany({
      where: { owner_user_id: ownerUserId },
      orderBy: { id: 'desc' },
    });

    return {
      status: 'success',
      message:
        data.length === 0
          ? 'No hay empresas para este usuario'
          : `Se encontraron ${data.length} empresa(s)`,
      data,
    };
  }

  async findOne(id: number) {
    const company = await this.prisma.company.findUnique({
      where: { id },
    });

    if (!company) return company;

    const logo = (company as any).logo_url;
    if (typeof logo === 'string' && this.isBase64ImageLike(logo)) {
      try {
        const uploadedLogoUrl = await this.supabaseStorage.uploadCompanyPhoto(
          logo,
          company.id,
        );
        const updated = await this.prisma.company.update({
          where: { id: company.id },
          data: { logo_url: uploadedLogoUrl },
        });
        return updated;
      } catch (error) {
        this.logger.error('Error al normalizar logo de empresa:', error);
      }
    }

    return company;
  }

  async getCategoriesByCompanyId(companyId: number) {
    const rows = await this.prisma.catalogItem.findMany({
      where: { company_id: companyId, is_active: true },
      select: { category_id: true },
      distinct: ['category_id'],
    });

    const categoryIds = rows.map((r) => r.category_id);
    if (categoryIds.length === 0) {
      return [];
    }

    return this.prisma.catalogCategory.findMany({
      where: { id: { in: categoryIds }, is_active: true },
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
    });
  }

  async update(id: number, updateCompanyDto: UpdateCompanyDto) {
    try {
      const existingCompany = await this.prisma.company.findUnique({
        where: { id },
      });

      if (!existingCompany) {
        return {
          status: 'warning',
          message: 'Empresa no encontrada',
        };
      }

      if (updateCompanyDto.tax_id) {
        const duplicateTaxId = await this.prisma.company.findFirst({
          where: {
            tax_id: updateCompanyDto.tax_id.trim(),
            id: { not: id },
          },
          select: { id: true },
        });

        if (duplicateTaxId) {
          return {
            status: 'warning',
            message: 'Ya existe otra empresa con ese RFC/tax_id',
          };
        }
      }

      const normalizedUpdateProfessions =
        updateCompanyDto.professions !== undefined
          ? normalizeProfessionsForStorage(updateCompanyDto.professions)
          : undefined;

      if (
        updateCompanyDto.professions !== undefined &&
        normalizedUpdateProfessions === undefined
      ) {
        return {
          status: 'warning',
          message:
            'Formato inválido en professions. Usa array JSON: [{ id, name }]',
        };
      }

      // Procesar logo_base64 si se proporciona
      let uploadedLogoUrl: string | undefined;
      if (updateCompanyDto.logo_base64) {
        try {
          this.logger.log(
            `Subiendo logo de empresa ${id} a Supabase Storage...`,
          );
          uploadedLogoUrl = await this.supabaseStorage.uploadCompanyPhoto(
            updateCompanyDto.logo_base64,
            id,
          );
          this.logger.log(`Logo subido exitosamente: ${uploadedLogoUrl}`);
        } catch (error) {
          this.logger.error('Error al subir logo de empresa:', error);
          return {
            status: 'error',
            message: `Error al procesar el logo: ${error.message}`,
          };
        }
      }

      if (
        !uploadedLogoUrl &&
        updateCompanyDto.logo_url &&
        this.isBase64ImageLike(updateCompanyDto.logo_url)
      ) {
        try {
          uploadedLogoUrl = await this.supabaseStorage.uploadCompanyPhoto(
            updateCompanyDto.logo_url,
            id,
          );
        } catch (error) {
          this.logger.error('Error al subir logo de empresa:', error);
          return {
            status: 'error',
            message: `Error al procesar el logo: ${error.message}`,
          };
        }
      }

      const updateData: any = {
        ...(updateCompanyDto.legal_name !== undefined
          ? { legal_name: updateCompanyDto.legal_name }
          : {}),
        ...(updateCompanyDto.trade_name !== undefined
          ? { trade_name: updateCompanyDto.trade_name?.trim() || null }
          : {}),
        ...(updateCompanyDto.type !== undefined
          ? { type: updateCompanyDto.type }
          : {}),
        ...(updateCompanyDto.industry !== undefined
          ? { industry: updateCompanyDto.industry }
          : {}),
        ...(updateCompanyDto.tax_id !== undefined
          ? { tax_id: updateCompanyDto.tax_id?.trim() || null }
          : {}),
        ...(updateCompanyDto.email !== undefined
          ? { email: updateCompanyDto.email?.trim() || null }
          : {}),
        ...(updateCompanyDto.phone !== undefined
          ? { phone: updateCompanyDto.phone?.trim() || null }
          : {}),
        ...(updateCompanyDto.description !== undefined
          ? { description: updateCompanyDto.description?.trim() || null }
          : {}),
        ...(updateCompanyDto.search_tags !== undefined
          ? { search_tags: updateCompanyDto.search_tags?.trim() || null }
          : {}),
        ...(uploadedLogoUrl
          ? { logo_url: uploadedLogoUrl }
          : updateCompanyDto.logo_url !== undefined
            ? { logo_url: updateCompanyDto.logo_url?.trim() || null }
            : {}),
        ...(updateCompanyDto.website_url !== undefined
          ? { website_url: updateCompanyDto.website_url?.trim() || null }
          : {}),
        ...(updateCompanyDto.is_active !== undefined
          ? { is_active: updateCompanyDto.is_active }
          : {}),
        ...(updateCompanyDto.location_address !== undefined
          ? {
              location_address:
                updateCompanyDto.location_address?.trim() || null,
            }
          : {}),
        ...(updateCompanyDto.location_lat !== undefined
          ? { location_lat: updateCompanyDto.location_lat }
          : {}),
        ...(updateCompanyDto.location_lng !== undefined
          ? { location_lng: updateCompanyDto.location_lng }
          : {}),
        ...(updateCompanyDto.location_place_id !== undefined
          ? {
              location_place_id:
                updateCompanyDto.location_place_id?.trim() || null,
            }
          : {}),
        ...(updateCompanyDto.location_bounds !== undefined
          ? { location_bounds: updateCompanyDto.location_bounds }
          : {}),
        ...(updateCompanyDto.location_street !== undefined
          ? {
              location_street: updateCompanyDto.location_street?.trim() || null,
            }
          : {}),
        ...(updateCompanyDto.location_colony !== undefined
          ? {
              location_colony: updateCompanyDto.location_colony?.trim() || null,
            }
          : {}),
        ...(updateCompanyDto.location_city !== undefined
          ? { location_city: updateCompanyDto.location_city?.trim() || null }
          : {}),
        ...(updateCompanyDto.location_state !== undefined
          ? { location_state: updateCompanyDto.location_state?.trim() || null }
          : {}),
        ...(updateCompanyDto.location_postal_code !== undefined
          ? {
              location_postal_code:
                updateCompanyDto.location_postal_code?.trim() || null,
            }
          : {}),
        ...(updateCompanyDto.location_country !== undefined
          ? {
              location_country:
                updateCompanyDto.location_country?.trim() || null,
            }
          : {}),
        ...(updateCompanyDto.calendar !== undefined
          ? { calendar: updateCompanyDto.calendar }
          : {}),
        ...(updateCompanyDto.calendar_enabled !== undefined
          ? { calendar_enabled: updateCompanyDto.calendar_enabled }
          : {}),
        ...(updateCompanyDto.map_enabled !== undefined
          ? { map_enabled: updateCompanyDto.map_enabled }
          : {}),
        ...(updateCompanyDto.catalog_enabled !== undefined
          ? { catalog_enabled: updateCompanyDto.catalog_enabled }
          : {}),
        ...(normalizedUpdateProfessions !== undefined
          ? { professions: normalizedUpdateProfessions }
          : {}),
        updated_at: new Date(),
      };

      const mergedStructuredAddress = this.buildLocationAddressFromStructured({
        location_street:
          updateCompanyDto.location_street !== undefined
            ? updateCompanyDto.location_street
            : existingCompany.location_street,
        location_colony:
          updateCompanyDto.location_colony !== undefined
            ? updateCompanyDto.location_colony
            : existingCompany.location_colony,
        location_city:
          updateCompanyDto.location_city !== undefined
            ? updateCompanyDto.location_city
            : existingCompany.location_city,
        location_state:
          updateCompanyDto.location_state !== undefined
            ? updateCompanyDto.location_state
            : existingCompany.location_state,
        location_postal_code:
          updateCompanyDto.location_postal_code !== undefined
            ? updateCompanyDto.location_postal_code
            : existingCompany.location_postal_code,
        location_country:
          updateCompanyDto.location_country !== undefined
            ? updateCompanyDto.location_country
            : existingCompany.location_country,
      });

      const locationPayloadTouched =
        updateCompanyDto.location_address !== undefined ||
        updateCompanyDto.location_street !== undefined ||
        updateCompanyDto.location_colony !== undefined ||
        updateCompanyDto.location_city !== undefined ||
        updateCompanyDto.location_state !== undefined ||
        updateCompanyDto.location_postal_code !== undefined ||
        updateCompanyDto.location_country !== undefined;

      if (locationPayloadTouched) {
        const candidateAddress =
          updateCompanyDto.location_address !== undefined
            ? updateCompanyDto.location_address?.trim() || null
            : mergedStructuredAddress;

        if (candidateAddress) {
          const validation =
            this.addressValidation.validateAddressInput(candidateAddress);
          if (!validation.isValid) {
            return {
              status: 'warning',
              message: `Dirección de empresa inválida: ${validation.errors.join('. ')}`,
            };
          }

          const fullAddress = this.buildCompleteAddress(
            validation.cleanAddress,
            updateCompanyDto.location_country ??
              existingCompany.location_country,
          );

          try {
            const locationData =
              await this.googleMaps.geocodeAddress(fullAddress);
            const coordValidation = this.addressValidation.validateCoordinates(
              locationData.coordinates.lat,
              locationData.coordinates.lng,
              (updateCompanyDto.location_country ??
                existingCompany.location_country) as string | undefined,
            );
            if (!coordValidation.isValid) {
              return {
                status: 'warning',
                message: `Coordenadas inválidas para empresa: ${coordValidation.errors.join(', ')}`,
              };
            }

            updateData.location_address = locationData.address;
            updateData.location_lat = locationData.coordinates.lat;
            updateData.location_lng = locationData.coordinates.lng;
            updateData.location_place_id = locationData.place_id;
            updateData.location_bounds = locationData.bounds ?? null;
          } catch {
            return {
              status: 'warning',
              message: 'No se pudo geocodificar la dirección de la empresa',
            };
          }
        } else if (updateCompanyDto.location_address !== undefined) {
          // Si limpiaron address explícitamente, limpiar metadatos geográficos.
          updateData.location_address = null;
          updateData.location_lat = null;
          updateData.location_lng = null;
          updateData.location_place_id = null;
          updateData.location_bounds = null;
        }
      }

      const company = await this.prisma.company.update({
        where: { id },
        data: updateData,
      });

      const companyWithCatalog =
        await this.attachCatalogCategoriesIfEnabled(company);

      return {
        status: 'success',
        message: 'Empresa actualizada exitosamente',
        data: companyWithCatalog,
      };
    } catch (error) {
      console.error('Error en update company:', error);
      return {
        status: 'error',
        message: 'Error al actualizar empresa',
      };
    }
  }

  /** Dueño de la empresa (para comprobar que quien la edita o borra es el dueño). null si no existe. */
  async ownerOf(id: number): Promise<number | null> {
    const row = await this.prisma.company.findUnique({
      where: { id },
      select: { owner_user_id: true },
    });
    return row?.owner_user_id ?? null;
  }

  async remove(id: number) {
    const existing = await this.prisma.company.findUnique({
      where: { id },
      select: { owner_user_id: true },
    });
    const removed = await this.prisma.company.delete({
      where: { id },
    });
    if (existing) {
      await syncUserHasMultipleCompanies(this.prisma, existing.owner_user_id);
    }
    return removed;
  }
}
