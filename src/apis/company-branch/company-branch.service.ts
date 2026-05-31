import { Injectable, Logger } from '@nestjs/common';
import { CreateCompanyBranchDto } from './dto/create-company-branch.dto';
import { UpdateCompanyBranchDto } from './dto/update-company-branch.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { SupabaseStorageService } from '../storage/supabase-storage.service';
import { normalizeProfessionsForStorage } from '../user/utils/normalize-professions';
import { syncCompanyHasMultipleBranches } from '../../prisma/sync-entity-flags';

@Injectable()
export class CompanyBranchService {
  private readonly logger = new Logger(CompanyBranchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly supabaseStorage: SupabaseStorageService,
  ) {}

  async create(createCompanyBranchDto: CreateCompanyBranchDto) {
    try {
      // Verificar que la empresa existe
      const company = await this.prisma.company.findUnique({
        where: { id: createCompanyBranchDto.company_id },
        select: { id: true, legal_name: true },
      });

      if (!company) {
        return {
          status: 'warning',
          message: 'Empresa no encontrada',
        };
      }

      // Normalizar profesiones si se proporcionan
      const normalizedProfessions =
        createCompanyBranchDto.professions !== undefined
          ? normalizeProfessionsForStorage(createCompanyBranchDto.professions)
          : null;

      if (
        createCompanyBranchDto.professions !== undefined &&
        normalizedProfessions === undefined
      ) {
        return {
          status: 'warning',
          message:
            'Formato inválido en professions. Usa array JSON: [{ id, name }]',
        };
      }

      // Procesar photo_base64 si se proporciona
      let uploadedPhotoUrl: string | undefined;
      if (createCompanyBranchDto.photo_base64) {
        try {
          // Crear temporalmente sin photo para obtener el ID
          const tempBranch = await this.prisma.companyBranch.create({
            data: {
              company_id: createCompanyBranchDto.company_id,
              name: createCompanyBranchDto.name,
              industry_override: createCompanyBranchDto.industry_override,
              code: createCompanyBranchDto.code?.trim() || null,
              phone: createCompanyBranchDto.phone?.trim() || null,
              email: createCompanyBranchDto.email?.trim() || null,
              address: createCompanyBranchDto.address?.trim() || null,
              photo_url: null,
              search_tags: createCompanyBranchDto.search_tags?.trim() || null,
              ...(normalizedProfessions !== null
                ? { professions: normalizedProfessions }
                : {}),
              location_lat: createCompanyBranchDto.location_lat,
              location_lng: createCompanyBranchDto.location_lng,
              location_place_id:
                createCompanyBranchDto.location_place_id?.trim() || null,
              location_bounds: createCompanyBranchDto.location_bounds,
              location_street:
                createCompanyBranchDto.location_street?.trim() || null,
              location_colony:
                createCompanyBranchDto.location_colony?.trim() || null,
              location_city:
                createCompanyBranchDto.location_city?.trim() || null,
              location_state:
                createCompanyBranchDto.location_state?.trim() || null,
              location_postal_code:
                createCompanyBranchDto.location_postal_code?.trim() || null,
              location_country:
                createCompanyBranchDto.location_country?.trim() || null,
              is_main: createCompanyBranchDto.is_main ?? false,
              is_active: createCompanyBranchDto.is_active ?? true,
            },
          });

          // Subir la foto con el ID de la sucursal
          this.logger.log(
            `Subiendo foto de sucursal ${tempBranch.id} a Supabase Storage...`,
          );
          uploadedPhotoUrl = await this.supabaseStorage.uploadBranchPhoto(
            createCompanyBranchDto.photo_base64,
            tempBranch.id,
          );
          this.logger.log(`Foto subida exitosamente: ${uploadedPhotoUrl}`);

          // Actualizar la sucursal con la URL de la foto
          const branch = await this.prisma.companyBranch.update({
            where: { id: tempBranch.id },
            data: { photo_url: uploadedPhotoUrl },
          });

          await syncCompanyHasMultipleBranches(
            this.prisma,
            createCompanyBranchDto.company_id,
          );

          return {
            status: 'success',
            message: 'Sucursal creada exitosamente',
            data: branch,
          };
        } catch (error) {
          this.logger.error('Error al subir foto de sucursal:', error);
          return {
            status: 'error',
            message: `Error al procesar la foto: ${error.message}`,
          };
        }
      }

      // Crear sucursal sin foto base64
      const branch = await this.prisma.companyBranch.create({
        data: {
          company_id: createCompanyBranchDto.company_id,
          name: createCompanyBranchDto.name,
          industry_override: createCompanyBranchDto.industry_override,
          code: createCompanyBranchDto.code?.trim() || null,
          phone: createCompanyBranchDto.phone?.trim() || null,
          email: createCompanyBranchDto.email?.trim() || null,
          address: createCompanyBranchDto.address?.trim() || null,
          photo_url: createCompanyBranchDto.photo_url?.trim() || null,
          search_tags: createCompanyBranchDto.search_tags?.trim() || null,
          ...(normalizedProfessions !== null
            ? { professions: normalizedProfessions }
            : {}),
          location_lat: createCompanyBranchDto.location_lat,
          location_lng: createCompanyBranchDto.location_lng,
          location_place_id:
            createCompanyBranchDto.location_place_id?.trim() || null,
          location_bounds: createCompanyBranchDto.location_bounds,
          location_street:
            createCompanyBranchDto.location_street?.trim() || null,
          location_colony:
            createCompanyBranchDto.location_colony?.trim() || null,
          location_city: createCompanyBranchDto.location_city?.trim() || null,
          location_state: createCompanyBranchDto.location_state?.trim() || null,
          location_postal_code:
            createCompanyBranchDto.location_postal_code?.trim() || null,
          location_country:
            createCompanyBranchDto.location_country?.trim() || null,
          is_main: createCompanyBranchDto.is_main ?? false,
          is_active: createCompanyBranchDto.is_active ?? true,
        },
      });

      await syncCompanyHasMultipleBranches(
        this.prisma,
        createCompanyBranchDto.company_id,
      );

      return {
        status: 'success',
        message: 'Sucursal creada exitosamente',
        data: branch,
      };
    } catch (error) {
      this.logger.error('Error al crear sucursal:', error);
      return {
        status: 'error',
        message: `Error al crear la sucursal: ${error.message}`,
      };
    }
  }

  async findAll() {
    try {
      const branches = await this.prisma.companyBranch.findMany({
        orderBy: [{ company_id: 'asc' }, { is_main: 'desc' }, { id: 'asc' }],
        include: {
          company: {
            select: {
              id: true,
              legal_name: true,
              trade_name: true,
            },
          },
        },
      });

      return {
        status: 'success',
        message: `Se encontraron ${branches.length} sucursal(es)`,
        data: branches,
      };
    } catch (error) {
      this.logger.error('Error al listar sucursales:', error);
      return {
        status: 'error',
        message: `Error al listar las sucursales: ${error.message}`,
        data: [],
      };
    }
  }

  async findByCompanyId(companyId: number) {
    try {
      const company = await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { id: true },
      });

      if (!company) {
        return {
          status: 'warning',
          message: 'Empresa no encontrada',
          data: [],
        };
      }

      const branches = await this.prisma.companyBranch.findMany({
        where: { company_id: companyId },
        orderBy: [{ is_main: 'desc' }, { id: 'asc' }],
      });

      return {
        status: 'success',
        message:
          branches.length === 0
            ? 'La empresa no tiene sucursales registradas'
            : `Se encontraron ${branches.length} sucursal(es)`,
        data: branches,
      };
    } catch (error) {
      this.logger.error('Error al buscar sucursales por empresa:', error);
      return {
        status: 'error',
        message: `Error al buscar las sucursales: ${error.message}`,
        data: [],
      };
    }
  }

  async findOne(id: number) {
    try {
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id },
        include: {
          company: {
            select: {
              id: true,
              legal_name: true,
              trade_name: true,
              logo_url: true,
            },
          },
        },
      });

      if (!branch) {
        return {
          status: 'warning',
          message: 'Sucursal no encontrada',
        };
      }

      return {
        status: 'success',
        message: 'Sucursal encontrada',
        data: branch,
      };
    } catch (error) {
      this.logger.error('Error al buscar sucursal:', error);
      return {
        status: 'error',
        message: `Error al buscar la sucursal: ${error.message}`,
      };
    }
  }

  async update(id: number, updateCompanyBranchDto: UpdateCompanyBranchDto) {
    try {
      const existingBranch = await this.prisma.companyBranch.findUnique({
        where: { id },
      });

      if (!existingBranch) {
        return {
          status: 'warning',
          message: 'Sucursal no encontrada',
        };
      }

      // Normalizar profesiones si se proporcionan
      const normalizedProfessions =
        updateCompanyBranchDto.professions !== undefined
          ? normalizeProfessionsForStorage(updateCompanyBranchDto.professions)
          : undefined;

      if (
        updateCompanyBranchDto.professions !== undefined &&
        normalizedProfessions === undefined
      ) {
        return {
          status: 'warning',
          message:
            'Formato inválido en professions. Usa array JSON: [{ id, name }]',
        };
      }

      // Procesar photo_base64 si se proporciona
      let uploadedPhotoUrl: string | undefined;
      if (updateCompanyBranchDto.photo_base64) {
        try {
          this.logger.log(
            `Subiendo foto de sucursal ${id} a Supabase Storage...`,
          );
          uploadedPhotoUrl = await this.supabaseStorage.uploadBranchPhoto(
            updateCompanyBranchDto.photo_base64,
            id,
          );
          this.logger.log(`Foto subida exitosamente: ${uploadedPhotoUrl}`);
        } catch (error) {
          this.logger.error('Error al subir foto de sucursal:', error);
          return {
            status: 'error',
            message: `Error al procesar la foto: ${error.message}`,
          };
        }
      }

      const updateData: any = {
        ...(updateCompanyBranchDto.name !== undefined
          ? { name: updateCompanyBranchDto.name }
          : {}),
        ...(updateCompanyBranchDto.industry_override !== undefined
          ? { industry_override: updateCompanyBranchDto.industry_override }
          : {}),
        ...(updateCompanyBranchDto.code !== undefined
          ? { code: updateCompanyBranchDto.code?.trim() || null }
          : {}),
        ...(updateCompanyBranchDto.phone !== undefined
          ? { phone: updateCompanyBranchDto.phone?.trim() || null }
          : {}),
        ...(updateCompanyBranchDto.email !== undefined
          ? { email: updateCompanyBranchDto.email?.trim() || null }
          : {}),
        ...(updateCompanyBranchDto.address !== undefined
          ? { address: updateCompanyBranchDto.address?.trim() || null }
          : {}),
        ...(uploadedPhotoUrl
          ? { photo_url: uploadedPhotoUrl }
          : updateCompanyBranchDto.photo_url !== undefined
            ? { photo_url: updateCompanyBranchDto.photo_url?.trim() || null }
            : {}),
        ...(updateCompanyBranchDto.search_tags !== undefined
          ? { search_tags: updateCompanyBranchDto.search_tags?.trim() || null }
          : {}),
        ...(normalizedProfessions !== undefined
          ? { professions: normalizedProfessions }
          : {}),
        ...(updateCompanyBranchDto.location_lat !== undefined
          ? { location_lat: updateCompanyBranchDto.location_lat }
          : {}),
        ...(updateCompanyBranchDto.location_lng !== undefined
          ? { location_lng: updateCompanyBranchDto.location_lng }
          : {}),
        ...(updateCompanyBranchDto.location_place_id !== undefined
          ? {
              location_place_id:
                updateCompanyBranchDto.location_place_id?.trim() || null,
            }
          : {}),
        ...(updateCompanyBranchDto.location_bounds !== undefined
          ? { location_bounds: updateCompanyBranchDto.location_bounds }
          : {}),
        ...(updateCompanyBranchDto.location_street !== undefined
          ? {
              location_street:
                updateCompanyBranchDto.location_street?.trim() || null,
            }
          : {}),
        ...(updateCompanyBranchDto.location_colony !== undefined
          ? {
              location_colony:
                updateCompanyBranchDto.location_colony?.trim() || null,
            }
          : {}),
        ...(updateCompanyBranchDto.location_city !== undefined
          ? {
              location_city:
                updateCompanyBranchDto.location_city?.trim() || null,
            }
          : {}),
        ...(updateCompanyBranchDto.location_state !== undefined
          ? {
              location_state:
                updateCompanyBranchDto.location_state?.trim() || null,
            }
          : {}),
        ...(updateCompanyBranchDto.location_postal_code !== undefined
          ? {
              location_postal_code:
                updateCompanyBranchDto.location_postal_code?.trim() || null,
            }
          : {}),
        ...(updateCompanyBranchDto.location_country !== undefined
          ? {
              location_country:
                updateCompanyBranchDto.location_country?.trim() || null,
            }
          : {}),
        ...(updateCompanyBranchDto.is_main !== undefined
          ? { is_main: updateCompanyBranchDto.is_main }
          : {}),
        ...(updateCompanyBranchDto.is_active !== undefined
          ? { is_active: updateCompanyBranchDto.is_active }
          : {}),
        updated_at: new Date(),
      };

      const branch = await this.prisma.companyBranch.update({
        where: { id },
        data: updateData,
      });

      return {
        status: 'success',
        message: 'Sucursal actualizada exitosamente',
        data: branch,
      };
    } catch (error) {
      this.logger.error('Error al actualizar sucursal:', error);
      return {
        status: 'error',
        message: `Error al actualizar la sucursal: ${error.message}`,
      };
    }
  }

  async remove(id: number) {
    try {
      const existingBranch = await this.prisma.companyBranch.findUnique({
        where: { id },
        select: { id: true, company_id: true },
      });

      if (!existingBranch) {
        return {
          status: 'warning',
          message: 'Sucursal no encontrada',
        };
      }

      await this.prisma.companyBranch.delete({
        where: { id },
      });

      await syncCompanyHasMultipleBranches(
        this.prisma,
        existingBranch.company_id,
      );

      return {
        status: 'success',
        message: 'Sucursal eliminada exitosamente',
      };
    } catch (error) {
      this.logger.error('Error al eliminar sucursal:', error);
      return {
        status: 'error',
        message: `Error al eliminar la sucursal: ${error.message}`,
      };
    }
  }
}
