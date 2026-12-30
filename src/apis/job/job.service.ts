import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { GoogleMapsService } from '../google-maps/google-maps.service';
import { CreateJobDto } from './dto/create-job.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { SearchJobsDto } from './dto/search-jobs.dto';
import { SearchJobsByLocationDto } from './dto/search-jobs-location.dto';
import { SearchJobsByProfessionDto } from './dto/search-jobs-profession.dto';
import { Prisma } from '@prisma/client';
import { WalletService } from '../wallet/wallet.service';
import { AppCacheService } from '../../common/cache/app-cache.service';

@Injectable()
export class JobService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly googleMapsService: GoogleMapsService,
    private readonly walletService: WalletService,
    private readonly cache: AppCacheService,
  ) {
    // Resumen del Inicio (lo abre cada profesional al entrar): se recalcula como mucho cada 20 s
    this.cache.cacheMethod(this, 'homeSummary', (recent = 5) => `job:home-summary:${recent}`, 20);
  }

  private async resolveJobLocation(createJobDto: CreateJobDto): Promise<{
    location: string;
    location_address: string;
    location_lat: number;
    location_lng: number;
  }> {
    const lat = createJobDto.location_lat;
    const lng = createJobDto.location_lng;
    if (lat == null || lng == null || Number.isNaN(lat) || Number.isNaN(lng)) {
      throw new BadRequestException(
        'Debes indicar la ubicación del trabajo en el mapa',
      );
    }

    // Intentar obtener dirección en orden de prioridad
    let address =
      createJobDto.location_address?.trim() ||
      createJobDto.location?.trim() ||
      '';
    
    if (!address) {
      try {
        const geocodeResult = await this.googleMapsService.reverseGeocode(lat, lng);
        // Si reverseGeocode retorna un objeto, extraer formatted_address
        if (typeof geocodeResult === 'object' && geocodeResult.formatted_address) {
          address = geocodeResult.formatted_address;
        } else if (typeof geocodeResult === 'string') {
          address = geocodeResult;
        } else {
          address = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        }
      } catch {
        address = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      }
    }

    return {
      location: address, // Ahora siempre es string, nunca null
      location_address: address,
      location_lat: lat,
      location_lng: lng,
    };
  }

  async create(createJobDto: CreateJobDto) {
    try {
      console.log('🔍 DEBUG: Creando job con datos:', createJobDto);

      // Verificar que el usuario existe
      const user = await this.prisma.user.findUnique({
        where: { id: createJobDto.id_user },
      });

      if (!user) {
        return {
          status: 'error',
          message: 'El usuario no existe',
          data: null,
        };
      }

      const locationFields = await this.resolveJobLocation(createJobDto);

      // Crear el trabajo
      const job = await this.prisma.job.create({
        data: {
          id_user: createJobDto.id_user,
          title: createJobDto.title,
          description: createJobDto.description,
          category: createJobDto.category,
          budget: createJobDto.budget,
          location: locationFields.location,
          urgency: createJobDto.urgency || 'normal',
          status: createJobDto.status || 'open',
          professions: createJobDto.professions,
          images: createJobDto.images || Prisma.JsonNull,
          price: createJobDto.price,
          price_range: createJobDto.price_range || false,
          proposalsCount: createJobDto.proposalsCount || 0,
          viewsCount: createJobDto.viewsCount || 0,
          requirements: createJobDto.requirements || Prisma.JsonNull,
          timeline: createJobDto.timeline || null,
          workType: createJobDto.workType || null,

          // Google Maps Location Data
          location_address: locationFields.location_address,
          location_lat: locationFields.location_lat,
          location_lng: locationFields.location_lng,
          location_place_id: createJobDto.location_place_id || null,
          location_bounds: createJobDto.location_bounds || Prisma.JsonNull,

          // Structured Location Data
          location_street: createJobDto.location_street || null,
          location_colony: createJobDto.location_colony || null,
          location_city: createJobDto.location_city || null,
          location_state: createJobDto.location_state || null,
          location_postal_code: createJobDto.location_postal_code || null,
          location_country: createJobDto.location_country || null,
        },
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              profilePhoto: true,
              rating: true,
              reviewsCount: true,
            },
          },
        },
      });

      console.log('✅ Job creado exitosamente:', job.id);

      return {
        status: 'success',
        message: 'Trabajo creado exitosamente',
        data: job,
      };
    } catch (error) {
      console.error('❌ Error creando job:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async findAll() {
    try {
      const jobs = await this.prisma.job.findMany({
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              profilePhoto: true,
              rating: true,
              reviewsCount: true,
            },
          },
        },
        orderBy: {
          created_at: 'desc',
        },
      });

      return {
        status: 'success',
        message: 'Trabajos obtenidos exitosamente',
        data: jobs,
      };
    } catch (error) {
      console.error('❌ Error obteniendo jobs:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async debugAllJobs() {
    try {
      const jobs = await this.prisma.job.findMany({
        select: {
          id: true,
          title: true,
          location: true,
          location_place_id: true,
          location_address: true,
          location_city: true,
          location_state: true,
          professions: true,
          created_at: true,
        },
        orderBy: {
          created_at: 'desc',
        },
      });

      console.log(
        '🔍 DEBUG - Todos los trabajos:',
        JSON.stringify(jobs, null, 2),
      );

      return {
        status: 'success',
        message: 'Datos de debug obtenidos',
        data: jobs,
      };
    } catch (error) {
      console.error('❌ Error en debug:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async findOne(id: number) {
    try {
      if (!id || isNaN(id)) {
        throw new Error('ID inválido');
      }

      const job = await this.prisma.job.findUnique({
        where: { id },
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              profilePhoto: true,
              rating: true,
              reviewsCount: true,
              description: true,
              phone: true,
            },
          },
        },
      });

      if (!job) {
        return {
          status: 'error',
          message: 'Trabajo no encontrado',
          data: null,
        };
      }

      // Incrementar el contador de vistas
      await this.prisma.job.update({
        where: { id },
        data: {
          viewsCount: job.viewsCount + 1,
        },
      });

      return {
        status: 'success',
        message: 'Trabajo obtenido exitosamente',
        data: job,
      };
    } catch (error) {
      console.error('❌ Error obteniendo job:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async update(id: number, updateJobDto: UpdateJobDto) {
    try {
      const job = await this.prisma.job.findUnique({
        where: { id },
      });

      if (!job) {
        return {
          status: 'error',
          message: 'Trabajo no encontrado',
          data: null,
        };
      }

      const updatedJob = await this.prisma.job.update({
        where: { id },
        data: {
          ...updateJobDto,
          updated_at: new Date(),
        },
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              profilePhoto: true,
              rating: true,
              reviewsCount: true,
            },
          },
        },
      });

      return {
        status: 'success',
        message: 'Trabajo actualizado exitosamente',
        data: updatedJob,
      };
    } catch (error) {
      console.error('❌ Error actualizando job:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async remove(id: number) {
    try {
      const job = await this.prisma.job.findUnique({
        where: { id },
      });

      if (!job) {
        return {
          status: 'error',
          message: 'Trabajo no encontrado',
          data: null,
        };
      }

      await this.prisma.job.delete({
        where: { id },
      });

      return {
        status: 'success',
        message: 'Trabajo eliminado exitosamente',
        data: null,
      };
    } catch (error) {
      console.error('❌ Error eliminando job:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  /** Trabajos publicados por el usuario. Con `page`/`limit` responde paginado (y `pagination` con el total). */
  async findByUser(userId: number, page?: number, limit?: number) {
    try {
      const paginate = !!(page || limit);
      const take = paginate ? Math.min(Math.max(limit || 20, 1), 50) : undefined;
      const currentPage = Math.max(page || 1, 1);
      const [jobs, total] = await Promise.all([this.prisma.job.findMany({
        where: { id_user: userId },
        ...(paginate ? { skip: (currentPage - 1) * take!, take } : {}),
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          budget: true,
          location: true,
          urgency: true,
          status: true,
          professions: true,
          images: true,
          is_private: true,
          assigned_professional_id: true,
          price: true,
          price_range: true,
          proposalsCount: true,
          viewsCount: true,
          requirements: true,
          timeline: true,
          workType: true,
          created_at: true,
          updated_at: true,
          //////////////////////Rating///////////////////////////
          rating_status_reviwer: true,
          rating_status_receiver: true,
          review_status_reviewer: true,
          review_status_receiver: true,
          rating_reviewer: true,
          rating_receiver: true,
          //////////////////////Location Data///////////////////////////
          location_address: true,
          location_lat: true,
          location_lng: true,
          location_place_id: true,
          location_street: true,
          location_colony: true,
          location_city: true,
          location_state: true,
          location_postal_code: true,
          location_country: true,
          // Relación con usuario
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              profilePhoto: true,
              rating: true,
              reviewsCount: true,
            },
          },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      }), paginate ? this.prisma.job.count({ where: { id_user: userId } }) : Promise.resolve(0)]);

      return {
        status: 'success',
        message: 'Trabajos del usuario obtenidos exitosamente',
        data: jobs,
        ...(paginate
          ? {
              pagination: {
                page: currentPage,
                limit: take,
                total,
                hasMore: currentPage * take! < total,
              },
            }
          : {}),
      };
    } catch (error) {
      console.error('❌ Error obteniendo jobs del usuario:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  /**
   * Inicio del profesional en una sola llamada: total de trabajos abiertos, los más recientes (sin imágenes) y el
   * conteo por categoría calculado en la base (antes la app bajaba 100 trabajos completos para contarlos).
   */
  async homeSummary(recentLimit = 5) {
    const take = Math.min(Math.max(recentLimit, 1), 20);
    const where = { status: 'open' as const };
    const [total, recent, byCategory] = await Promise.all([
      this.prisma.job.count({ where }),
      this.prisma.job.findMany({
        where,
        select: {
          id: true,
          title: true,
          category: true,
          professions: true,
          urgency: true,
          workType: true,
          price: true,
          budget: true,
          location_city: true,
          location_colony: true,
          proposalsCount: true,
          created_at: true,
          postedTime: true,
        },
        orderBy: { created_at: 'desc' },
        take,
      }),
      this.prisma.job.groupBy({ by: ['category'], where, _count: { _all: true } }),
    ]);
    return {
      status: 'success',
      data: {
        total_open: total,
        recent,
        categories: byCategory.map((c) => ({ category: c.category, count: c._count._all })),
      },
    };
  }

  async findByProfessional(professionalId: number) {
    try {
      console.log('🔍 DEBUG findByProfessional - professionalId:', professionalId);
      
      const jobs = await this.prisma.job.findMany({
        where: {
          OR: [
            { assigned_professional_id: professionalId },
            { receiver_id: professionalId },
            { issuer_id: professionalId },
          ],
        },
        // El listado de Trabajos no muestra imágenes (base64 pesado); el detalle sí las trae
        omit: { images: true },
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
              type_user: true,
              phone: true,
            },
          },
          _count: {
            select: {
              workExtraItems: true,
            },
          },
        },
        orderBy: { created_at: 'desc' },
      });

      console.log('🔍 DEBUG findByProfessional - jobs encontrados:', jobs.length);

      return {
        status: 'success',
        message: `Se encontraron ${jobs.length} trabajos`,
        data: jobs,
      };
    } catch (error) {
      console.error('❌ Error obteniendo jobs del profesional:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async findByCategory(category: string) {
    try {
      const jobs = await this.prisma.job.findMany({
        where: {
          category: {
            contains: category,
            mode: 'insensitive',
          },
        },
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              profilePhoto: true,
              rating: true,
              reviewsCount: true,
            },
          },
        },
        orderBy: {
          created_at: 'desc',
        },
      });

      return {
        status: 'success',
        message: 'Trabajos por categoría obtenidos exitosamente',
        data: jobs,
      };
    } catch (error) {
      console.error('❌ Error obteniendo jobs por categoría:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async searchJobsByLocation(searchParams: SearchJobsByLocationDto) {
    try {
      const { location, professions, page = 1, limit = 10 } = searchParams;
      const skip = (page - 1) * limit;

      // Construir filtros dinámicos
      const where: any = {};

      // Filtro por ubicación
      if (location) {
        // Búsqueda por place_id (Google Places)
        if (location.place_id) {
          where.location_place_id = location.place_id;
        }

        // Búsqueda por descripción o main_text
        if (location.description || location.main_text) {
          const searchText = location.description || location.main_text;
          where.OR = [
            {
              location_address: {
                contains: searchText,
                mode: 'insensitive',
              },
            },
            {
              location_city: {
                contains: searchText,
                mode: 'insensitive',
              },
            },
            {
              location_state: {
                contains: searchText,
                mode: 'insensitive',
              },
            },
          ];
        }

        // Búsqueda por campos específicos
        if (location.location_city) {
          where.location_city = {
            contains: location.location_city,
            mode: 'insensitive',
          };
        }
        if (location.location_state) {
          where.location_state = {
            contains: location.location_state,
            mode: 'insensitive',
          };
        }
        if (location.location_country) {
          where.location_country = {
            contains: location.location_country,
            mode: 'insensitive',
          };
        }
        if (location.location_postal_code) {
          where.location_postal_code = location.location_postal_code;
        }
        if (location.place_id) {
          where.location_place_id = location.place_id;
        }
        if (location.location_lat && location.location_lng) {
          // Búsqueda por proximidad (radio de 10km)
          const radius = 0.1; // Aproximadamente 10km
          where.AND = [
            {
              location_lat: {
                gte: location.location_lat - radius,
                lte: location.location_lat + radius,
              },
            },
            {
              location_lng: {
                gte: location.location_lng - radius,
                lte: location.location_lng + radius,
              },
            },
          ];
        }
      }

      // Filtro por profesiones
      if (professions && professions.length > 0) {
        // Buscar trabajos que contengan alguna de las profesiones especificadas
        const professionNames = professions
          .map((prof) => prof.name)
          .filter((name) => name);
        const professionIds = professions
          .map((prof) => prof.id)
          .filter((id) => id);

        if (professionNames.length > 0 || professionIds.length > 0) {
          where.OR = [];

          // Buscar por nombres de profesiones
          professionNames.forEach((name) => {
            where.OR.push({
              professions: {
                path: ['$'],
                string_contains: name,
              },
            });
          });

          // Buscar por IDs de profesiones
          professionIds.forEach((id) => {
            where.OR.push({
              professions: {
                path: ['$'],
                string_contains: `"id":${id}`,
              },
            });
          });
        }
      }

      // Página y total en paralelo (no dependen entre sí)
      const [jobs, total] = await Promise.all([
        this.prisma.job.findMany({
          where,
          include: {
            user: {
              select: {
                id: true,
                first_name: true,
                first_surname: true,
                profilePhoto: true,
                rating: true,
                reviewsCount: true,
              },
            },
          },
          orderBy: {
            created_at: 'desc',
          },
          skip,
          take: limit,
        }),
        this.prisma.job.count({ where }),
      ]);

      return {
        status: 'success',
        message: 'Trabajos filtrados por ubicación obtenidos exitosamente',
        data: {
          jobs,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
        },
      };
    } catch (error) {
      console.error('❌ Error buscando trabajos por ubicación:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async searchJobsByProfession(searchParams: SearchJobsByProfessionDto) {
    try {
      const { professions, page = 1, limit = 10 } = searchParams;
      const skip = (page - 1) * limit;

      // Construir filtros dinámicos
      const where: any = {};

      // Filtro por profesiones
      if (professions && professions.length > 0) {
        // Buscar trabajos que contengan alguna de las profesiones especificadas
        const professionNames = professions
          .map((prof) => prof.name)
          .filter((name) => name);
        const professionIds = professions
          .map((prof) => prof.id)
          .filter((id) => id);

        if (professionNames.length > 0 || professionIds.length > 0) {
          where.OR = [];

          // Buscar por nombres de profesiones
          professionNames.forEach((name) => {
            where.OR.push({
              professions: {
                path: ['$'],
                string_contains: name,
              },
            });
          });

          // Buscar por IDs de profesiones
          professionIds.forEach((id) => {
            where.OR.push({
              professions: {
                path: ['$'],
                string_contains: `"id":${id}`,
              },
            });
          });
        }
      }

      // Página y total en paralelo (no dependen entre sí)
      const [jobs, total] = await Promise.all([
        this.prisma.job.findMany({
          where,
          include: {
            user: {
              select: {
                id: true,
                first_name: true,
                first_surname: true,
                profilePhoto: true,
                rating: true,
                reviewsCount: true,
              },
            },
          },
          orderBy: {
            created_at: 'desc',
          },
          skip,
          take: limit,
        }),
        this.prisma.job.count({ where }),
      ]);

      return {
        status: 'success',
        message: 'Trabajos filtrados por profesión obtenidos exitosamente',
        data: {
          jobs,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
        },
      };
    } catch (error) {
      console.error('❌ Error buscando trabajos por profesión:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async searchJobs(searchParams: SearchJobsDto) {
    try {
      const {
        searchTerm,
        category,
        urgency,
        status,
        workType,
        minPrice,
        maxPrice,
        location,
        professions,
        page = 1,
        limit: requestedLimit = 10,
      } = searchParams;
      // Tope de página: una página grande con miles de trabajos haría lenta la respuesta
      const limit = Math.min(Math.max(Number(requestedLimit) || 10, 1), 50);
      const skip = (page - 1) * limit;

      // Construir filtros dinámicos
      const where: any = {};

      // Búsqueda por término general (título, descripción y categoría)
      if (searchTerm) {
        where.OR = [
          {
            title: {
              contains: searchTerm,
              mode: 'insensitive',
            },
          },
          {
            description: {
              contains: searchTerm,
              mode: 'insensitive',
            },
          },
          {
            category: {
              contains: searchTerm,
              mode: 'insensitive',
            },
          },
        ];
      }

      // Filtros específicos
      if (category) {
        where.category = {
          contains: category,
          mode: 'insensitive',
        };
      }
      if (urgency) {
        where.urgency = urgency;
      }
      if (status) {
        where.status = status;
      }
      if (workType) {
        where.workType = workType;
      }

      // Filtro por rango de precios sobre las columnas numéricas (antes se comparaba el texto: "900" > "1500").
      // Un trabajo entra si su rango [price_min, price_max] se cruza con el rango pedido.
      if (minPrice !== undefined && minPrice !== null) {
        where.AND = where.AND || [];
        where.AND.push({ price_max: { gte: Number(minPrice) } });
      }
      if (maxPrice !== undefined && maxPrice !== null) {
        where.AND = where.AND || [];
        where.AND.push({ price_min: { lte: Number(maxPrice) } });
      }

      // Filtro por ubicación - VERSIÓN MEJORADA CON GOOGLE MAPS
      if (location) {

        const locationConditions: any[] = [];

        // Búsqueda por place_id (Google Places) - SOLO si existe en BD
        if (location.place_id) {
          locationConditions.push({
            location_place_id: location.place_id,
          });
        }

        // Búsqueda inteligente por ubicación usando Google Maps data
        if (location.description || location.main_text) {
          const searchText = location.description || location.main_text;

          // Extraer partes del texto para búsqueda más flexible
          const textParts =
            searchText?.split(',').map((part) => part.trim()) || [];

          // Buscar en múltiples campos de ubicación
          // Usar solo la primera parte (ciudad) para búsqueda más precisa
          const mainLocation = textParts[0];
          if (mainLocation && mainLocation.length > 2) {

            // Crear condiciones OR para buscar en todos los campos de ubicación
            const partConditions: any[] = [];

            // Buscar en el campo location básico
            partConditions.push({
              location: {
                contains: mainLocation,
                mode: 'insensitive',
              },
            });

            // Buscar en campos específicos de Google Maps
            partConditions.push({
              location_city: {
                contains: mainLocation,
                mode: 'insensitive',
              },
            });

            partConditions.push({
              location_state: {
                contains: mainLocation,
                mode: 'insensitive',
              },
            });

            partConditions.push({
              location_country: {
                contains: mainLocation,
                mode: 'insensitive',
              },
            });

            partConditions.push({
              location_address: {
                contains: mainLocation,
                mode: 'insensitive',
              },
            });

            // Usar directamente las condiciones OR sin anidar
            locationConditions.push(...partConditions);
          }
        }

        if (locationConditions.length > 0) {
          // Agregar condiciones de ubicación con OR simple
          // NOTA: Si los trabajos no tienen datos de ubicación completos,
          // esta búsqueda puede no encontrar resultados
          where.AND = where.AND || [];
          where.AND.push({ OR: locationConditions });
        } else {
        }
      }

      // Filtro por profesiones: `array_contains` = operador `@>` de jsonb (usa el índice GIN de `professions`).
      // Antes se usaba `string_contains` sobre un array, que nunca coincidía, y se mezclaba con el OR del texto.
      if (professions && professions.length > 0) {
        const professionFilters: any[] = [];
        for (const prof of professions) {
          if (prof?.id !== undefined && prof?.id !== null) {
            professionFilters.push(
              { professions: { array_contains: [{ id: Number(prof.id) }] } },
              { professions: { array_contains: [{ id: String(prof.id) }] } },
            );
          } else if (prof?.name) {
            professionFilters.push({ professions: { array_contains: [{ name: prof.name }] } });
          }
        }
        if (professionFilters.length > 0) {
          where.AND = where.AND || [];
          where.AND.push({ OR: professionFilters });
        }
      }

      // Página y total en paralelo (una sola espera); sin imágenes base64 salvo que se pidan
      const [jobs, total] = await Promise.all([
        this.prisma.job.findMany({
          where,
          ...(searchParams.includeImages ? {} : { omit: { images: true } }),
          include: {
            user: {
              select: {
                id: true,
                first_name: true,
                first_surname: true,
                profilePhoto: true,
                rating: true,
                reviewsCount: true,
              },
            },
          },
          orderBy: {
            created_at: 'desc',
          },
          skip,
          take: limit,
        }),
        this.prisma.job.count({ where }),
      ]);

      return {
        status: 'success',
        message: 'Trabajos encontrados exitosamente',
        data: {
          jobs,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
        },
      };
    } catch (error) {
      console.error('❌ Error buscando trabajos:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async updateStatus(id: number, status: string, receiver_id?: number) {
    try {
      console.log(`🔄 Actualizando status del trabajo ${id} a: ${status}`);
      if (receiver_id) {
        console.log(`🔄 Vincular receiver_id: ${receiver_id} al trabajo ${id}`);
      }

      // Verificar que el trabajo existe
      const existingJob = await this.prisma.job.findUnique({
        where: { id },
      });

      if (!existingJob) {
        return {
          status: 'error',
          message: 'Trabajo no encontrado',
          data: null,
        };
      }

      // Validar que el status es válido
      const validStatuses = [
        'open',
        'in_progress',
        'completed',
        'cancelled',
        'accepted',
        'completed_work',
        'payment_pending',
        'payment_completed',
        'confirmed_payment',
      ];
      if (!validStatuses.includes(status)) {
        return {
          status: 'error',
          message:
            'Estado inválido. Los estados válidos son: open, in_progress, completed, cancelled, accepted, completed_work, payment_pending, payment_completed, confirmed_payment',
          data: null,
        };
      }

      // Validación especial para status "accepted"
      if (status === 'accepted') {
        if (!receiver_id) {
          return {
            status: 'error',
            message:
              'El receiver_id es requerido cuando el status es "accepted"',
            data: null,
          };
        }

        // Verificar que el receiver_id existe
        const receiver = await this.prisma.user.findUnique({
          where: { id: receiver_id },
        });

        if (!receiver) {
          return {
            status: 'error',
            message: 'El usuario receiver_id no existe',
            data: null,
          };
        }
      }

      // Preparar datos para actualizar
      const updateData: any = {
        status: status as any,
        updated_at: new Date(),
      };

      // Si el status es "accepted" y se proporciona receiver_id, vincularlo
      if (status === 'accepted' && receiver_id) {
        updateData.receiver_id = receiver_id;
        console.log(`✅ Vincular receiver_id ${receiver_id} al trabajo ${id}`);
      }

      // Actualizar el trabajo
      const updatedJob = await this.prisma.job.update({
        where: { id },
        data: updateData,
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              profilePhoto: true,
              rating: true,
              reviewsCount: true,
            },
          },
        },
      });

      console.log(
        `✅ Status del trabajo ${id} actualizado exitosamente a: ${status}`,
      );
      if (status === 'accepted' && receiver_id) {
        console.log(
          `✅ Trabajo ${id} vinculado al receiver_id: ${receiver_id}`,
        );
      }

      // Trabajo pagado: bonos del monedero (primer trabajo, cada 10). Los trabajos de una cita cuentan con la cita.
      const walletEarned =
        status === 'confirmed_payment' && updatedJob.assigned_professional_id
          ? await this.walletService.evaluateRules(updatedJob.assigned_professional_id)
          : [];

      return {
        status: 'success',
        wallet_earned: walletEarned,
        message:
          status === 'accepted' && receiver_id
            ? 'Estado del trabajo actualizado exitosamente y vinculado al usuario receptor'
            : 'Estado del trabajo actualizado exitosamente',
        data: updatedJob,
      };
    } catch (error) {
      console.error('❌ Error actualizando status del trabajo:', error);
      return {
        status: 'error',
        message: 'Error interno del servidor',
        data: null,
      };
    }
  }

  async updateJobRating(jobId: number, rating: number, raterId: number, ratedUserId?: number) {
    try {
      console.log(`⭐ Actualizando rating del Job ${jobId}: rating=${rating}, raterId=${raterId}, ratedUserId=${ratedUserId}`);
      
      // Obtener el trabajo
      const job = await this.prisma.job.findUnique({
        where: { id: jobId },
        select: { id: true, id_user: true, assigned_professional_id: true },
      });
      
      if (!job) {
        throw new Error(`Trabajo ${jobId} no encontrado`);
      }

      // Determinar quién califica y quién recibe la calificación
      const isClient = raterId === job.id_user;
      const isProfessional = raterId === job.assigned_professional_id;

      if (!isClient && !isProfessional) {
        throw new Error(`Usuario ${raterId} no está autorizado para calificar este trabajo`);
      }

      // Si no se proporcionó ratedUserId, determinarlo automáticamente
      let effectiveRatedUserId = ratedUserId;
      if (!effectiveRatedUserId || effectiveRatedUserId === 0) {
        effectiveRatedUserId = (isClient ? job.assigned_professional_id : job.id_user) || 0;
      }

      console.log(`👤 ${isClient ? 'CLIENTE' : 'PROFESIONAL'} califica a usuario ${effectiveRatedUserId}`);

      // Actualizar rating del usuario que recibe la calificación
      const currentUser = await this.prisma.user.findUnique({
        where: { id: effectiveRatedUserId },
        select: { rating: true, reviewsCount: true },
      });

      if (currentUser) {
        const currentTotal = (currentUser.rating || 0) * (currentUser.reviewsCount || 0);
        const newTotal = currentTotal + rating;
        const newReviewsCount = (currentUser.reviewsCount || 0) + 1;
        const newAverageRating = newTotal / newReviewsCount;
        const roundedRating = Math.round(newAverageRating * 10) / 10;

        await this.prisma.user.update({
          where: { id: effectiveRatedUserId },
          data: {
            rating: roundedRating,
            reviewsCount: newReviewsCount,
          },
        });
        console.log(`✅ Usuario ${effectiveRatedUserId} actualizado: rating=${roundedRating}, reviews=${newReviewsCount}`);
      }

      // Actualizar el Job con el rating del cliente (reviewer) y status completed
      const updatedJob = await this.prisma.job.update({
        where: { id: jobId },
        data: {
          status: 'completed' as any,
          rating_status_reviwer: true,
          rating_reviewer: rating,
        },
      });
      console.log(`✅ Job ${jobId} actualizado: status=completed, rating_reviewer=${rating}`);

      return {
        status: 'success',
        message: 'Rating actualizado exitosamente',
        data: updatedJob,
      };
    } catch (error) {
      console.error('❌ Error actualizando rating del job:', error);
      return {
        status: 'error',
        message: error.message || 'Error interno del servidor',
        data: null,
      };
    }
  }
}
