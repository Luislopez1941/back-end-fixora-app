import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreatePersonnelDto } from './dto/create-personnel.dto';
import { UpdatePersonnelDto } from './dto/update-personnel.dto';
import { TransferPersonnelDto } from './dto/transfer-personnel.dto';

@Injectable()
export class PersonnelService {
  constructor(private readonly prisma: PrismaService) {}

  private async validateCatalogItemLinks(catalogItemIds?: number[]) {
    if (!catalogItemIds?.length) return;

    const uniqueIds = [...new Set(catalogItemIds)];
    const items = await this.prisma.catalogItem.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true },
    });
    const foundIds = new Set(items.map((x) => x.id));
    const missing = uniqueIds.filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
      throw new NotFoundException(
        `Ítems de catálogo no encontrados: ${missing.join(', ')}`,
      );
    }
  }

  private async validateOrganizationLinks(
    companyId?: number,
    branchId?: number,
  ) {
    if (companyId) {
      const company = await this.prisma.company.findUnique({
        where: { id: companyId },
      });
      if (!company) {
        throw new NotFoundException(
          `Empresa con ID ${companyId} no encontrada`,
        );
      }
    }

    if (branchId) {
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id: branchId },
      });
      if (!branch) {
        throw new NotFoundException(
          `Sucursal con ID ${branchId} no encontrada`,
        );
      }
      if (companyId && branch.company_id !== companyId) {
        throw new BadRequestException(
          'La sucursal no pertenece a la empresa enviada',
        );
      }
    }
  }

  private async validateUserLink(userId?: number) {
    if (!userId) return;
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException(`Usuario con ID ${userId} no encontrado`);
    }
  }

  async create(createPersonnelDto: CreatePersonnelDto) {
    // Validaciones independientes: en paralelo (si alguna falla, lanza igual que antes)
    await Promise.all([
      this.validateUserLink(createPersonnelDto.user_id),
      this.validateOrganizationLinks(
        createPersonnelDto.company_id,
        createPersonnelDto.branch_id,
      ),
      this.validateCatalogItemLinks(createPersonnelDto.catalog_item_ids),
    ]);

    const salaryEnabled = createPersonnelDto.salary_enabled ?? false;
    const calendarEnabled =
      createPersonnelDto.calendar_enabled ??
      (createPersonnelDto.calendar ? true : false);
    const catalogItemIds = [
      ...new Set(createPersonnelDto.catalog_item_ids ?? []),
    ];

    return this.prisma.$transaction(async (tx) => {
      const personnel = await tx.personnel.create({
        data: {
          full_name: createPersonnelDto.full_name,
          type: createPersonnelDto.type,
          role: createPersonnelDto.role,
          phone: createPersonnelDto.phone,
          public_visible: createPersonnelDto.public_visible ?? false,
          profile_photo: createPersonnelDto.profile_photo,
          calendar: createPersonnelDto.calendar,
          calendar_enabled: calendarEnabled,
          salary_enabled: salaryEnabled,
          salary: salaryEnabled ? (createPersonnelDto.salary ?? null) : null,
          notes: createPersonnelDto.notes,
          is_active: createPersonnelDto.is_active ?? true,
          user_id: createPersonnelDto.user_id,
          company_id: createPersonnelDto.company_id,
          branch_id: createPersonnelDto.branch_id,
        },
      });

      if (catalogItemIds.length > 0) {
        await tx.personnelCatalogItem.createMany({
          data: catalogItemIds.map((catalogItemId) => ({
            personnel_id: personnel.id,
            catalog_item_id: catalogItemId,
          })),
          skipDuplicates: true,
        });
      }

      return tx.personnel.findUnique({
        where: { id: personnel.id },
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
            },
          },
          company: { select: { id: true, legal_name: true, trade_name: true } },
          branch: { select: { id: true, name: true, company_id: true } },
          serviceAssignments: {
            where: { is_active: true },
            select: {
              catalog_item_id: true,
              custom_price: true,
              catalogItem: {
                select: {
                  id: true,
                  title: true,
                  item_type: true,
                  base_price: true,
                  currency: true,
                },
              },
            },
          },
        },
      });
    });
  }

  findAll() {
    return this.prisma.personnel.findMany({
      include: {
        user: {
          select: {
            id: true,
            first_name: true,
            first_surname: true,
            email: true,
          },
        },
        company: { select: { id: true, legal_name: true, trade_name: true } },
        branch: { select: { id: true, name: true, company_id: true } },
        serviceAssignments: {
          where: { is_active: true },
          select: {
            catalog_item_id: true,
            custom_price: true,
            catalogItem: {
              select: {
                id: true,
                title: true,
                item_type: true,
                base_price: true,
                currency: true,
              },
            },
          },
        },
      },
      orderBy: { id: 'desc' },
    });
  }

  async findByTypeAndId(type: string, id: number) {
    const normalized = type?.trim().toLowerCase();
    const isUser = normalized === 'user';
    const isCompany = normalized === 'company';
    const isBranch =
      normalized === 'company_branch' || normalized === 'company-branch';

    if (!isUser && !isCompany && !isBranch) {
      throw new BadRequestException(
        'Tipo inválido. Usa `user`, `company` o `company_branch`.',
      );
    }

    if (isUser) {
      const user = await this.prisma.user.findUnique({ where: { id } });
      if (!user) {
        throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
      }
    } else if (isCompany) {
      const company = await this.prisma.company.findUnique({ where: { id } });
      if (!company) {
        throw new NotFoundException(`Empresa con ID ${id} no encontrada`);
      }
    } else {
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id },
      });
      if (!branch) {
        throw new NotFoundException(`Sucursal con ID ${id} no encontrada`);
      }
    }

    const where = isUser
      ? { user_id: id }
      : isCompany
        ? { company_id: id }
        : { branch_id: id };

    const list = await this.prisma.personnel.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            first_name: true,
            first_surname: true,
            email: true,
          },
        },
        company: { select: { id: true, legal_name: true, trade_name: true } },
        branch: { select: { id: true, name: true, company_id: true } },
        serviceAssignments: {
          where: { is_active: true },
          select: {
            catalog_item_id: true,
            custom_price: true,
            catalogItem: {
              select: {
                id: true,
                title: true,
                item_type: true,
                base_price: true,
                currency: true,
              },
            },
          },
        },
      },
      orderBy: { id: 'desc' },
    });

    return {
      status: 'success',
      message: 'Personal obtenido exitosamente',
      type: isUser ? 'user' : isCompany ? 'company' : 'company_branch',
      data: list,
      count: list.length,
    };
  }

  async findOne(id: number) {
    const personnel = await this.prisma.personnel.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            first_name: true,
            first_surname: true,
            email: true,
          },
        },
        company: { select: { id: true, legal_name: true, trade_name: true } },
        branch: { select: { id: true, name: true, company_id: true } },
        serviceAssignments: {
          where: { is_active: true },
          select: {
            catalog_item_id: true,
            custom_price: true,
            catalogItem: {
              select: {
                id: true,
                title: true,
                item_type: true,
                base_price: true,
                currency: true,
              },
            },
          },
        },
      },
    });
    if (!personnel) {
      throw new NotFoundException(`Personal con ID ${id} no encontrado`);
    }
    return personnel;
  }

  async update(id: number, updatePersonnelDto: UpdatePersonnelDto) {
    // Validaciones independientes: en paralelo (si alguna falla, lanza igual que antes)
    await Promise.all([
      this.findOne(id),
      this.validateUserLink(updatePersonnelDto.user_id),
      this.validateOrganizationLinks(
        updatePersonnelDto.company_id,
        updatePersonnelDto.branch_id,
      ),
      this.validateCatalogItemLinks(updatePersonnelDto.catalog_item_ids),
    ]);

    const salaryEnabled =
      updatePersonnelDto.salary_enabled === undefined
        ? undefined
        : updatePersonnelDto.salary_enabled;
    const calendarEnabled =
      updatePersonnelDto.calendar_enabled !== undefined
        ? updatePersonnelDto.calendar_enabled
        : updatePersonnelDto.calendar !== undefined
          ? true
          : undefined;

    const { catalog_item_ids, ...dataPayload } =
      updatePersonnelDto as UpdatePersonnelDto & {
        catalog_item_ids?: number[];
      };

    return this.prisma.$transaction(async (tx) => {
      await tx.personnel.update({
        where: { id },
        data: {
          ...dataPayload,
          calendar_enabled: calendarEnabled,
          salary:
            salaryEnabled === false
              ? null
              : updatePersonnelDto.salary === undefined
                ? undefined
                : updatePersonnelDto.salary,
        },
      });

      if (catalog_item_ids !== undefined) {
        const catalogItemIds = [...new Set(catalog_item_ids)];
        await tx.personnelCatalogItem.deleteMany({
          where: { personnel_id: id },
        });
        if (catalogItemIds.length > 0) {
          await tx.personnelCatalogItem.createMany({
            data: catalogItemIds.map((catalogItemId) => ({
              personnel_id: id,
              catalog_item_id: catalogItemId,
            })),
            skipDuplicates: true,
          });
        }
      }

      return tx.personnel.findUnique({
        where: { id },
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
            },
          },
          company: { select: { id: true, legal_name: true, trade_name: true } },
          branch: { select: { id: true, name: true, company_id: true } },
          serviceAssignments: {
            where: { is_active: true },
            select: {
              catalog_item_id: true,
              custom_price: true,
              catalogItem: {
                select: {
                  id: true,
                  title: true,
                  item_type: true,
                  base_price: true,
                  currency: true,
                },
              },
            },
          },
        },
      });
    });
  }

  async transfer(id: number, transferDto: TransferPersonnelDto) {
    // Validaciones independientes: en paralelo
    const [current] = await Promise.all([
      this.findOne(id),
      this.validateUserLink(transferDto.moved_by_user_id),
      this.validateOrganizationLinks(
        transferDto.to_company_id,
        transferDto.to_branch_id,
      ),
    ]);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.personnel.update({
        where: { id },
        data: {
          company_id:
            transferDto.to_company_id === undefined
              ? current.company_id
              : transferDto.to_company_id,
          branch_id:
            transferDto.to_branch_id === undefined
              ? current.branch_id
              : transferDto.to_branch_id,
        },
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
            },
          },
          company: { select: { id: true, legal_name: true, trade_name: true } },
          branch: { select: { id: true, name: true, company_id: true } },
          serviceAssignments: {
            where: { is_active: true },
            select: {
              catalog_item_id: true,
              custom_price: true,
              catalogItem: {
                select: {
                  id: true,
                  title: true,
                  item_type: true,
                  base_price: true,
                  currency: true,
                },
              },
            },
          },
        },
      });

      await tx.personnelTransfer.create({
        data: {
          personnel_id: id,
          from_company_id: current.company_id,
          from_branch_id: current.branch_id,
          to_company_id: updated.company_id,
          to_branch_id: updated.branch_id,
          moved_by_user_id: transferDto.moved_by_user_id,
          reason: transferDto.reason,
        },
      });

      return updated;
    });
  }

  getTransfers(id: number) {
    return this.prisma.personnelTransfer.findMany({
      where: { personnel_id: id },
      orderBy: { created_at: 'desc' },
      include: {
        fromCompany: {
          select: { id: true, legal_name: true, trade_name: true },
        },
        toCompany: { select: { id: true, legal_name: true, trade_name: true } },
        fromBranch: { select: { id: true, name: true } },
        toBranch: { select: { id: true, name: true } },
        movedBy: {
          select: {
            id: true,
            first_name: true,
            first_surname: true,
            email: true,
          },
        },
      },
    });
  }

  async getPersonnelByCatalogItemId(catalogItemId: number) {
    const item = await this.prisma.catalogItem.findUnique({
      where: { id: catalogItemId },
      select: { id: true, title: true },
    });

    if (!item) {
      throw new NotFoundException(
        `Ítem de catálogo no encontrado: ${catalogItemId}`,
      );
    }

    const relations = await this.prisma.personnelCatalogItem.findMany({
      where: {
        catalog_item_id: catalogItemId,
        is_active: true,
      },
      include: {
        personnel: {
          // Ruta pública (la app de clientes elige con quién agendar): sin teléfono, sueldo, notas ni correo
          omit: { phone: true, salary: true, salary_enabled: true, notes: true },
          include: {
            user: {
              select: {
                id: true,
                first_name: true,
                first_surname: true,
              },
            },
            company: {
              select: { id: true, legal_name: true, trade_name: true },
            },
            branch: { select: { id: true, name: true, company_id: true } },
          },
        },
      },
      orderBy: { id: 'desc' },
    });

    return {
      status: 'success',
      message:
        relations.length === 0
          ? 'No hay personal asociado a este servicio/producto'
          : `Se encontraron ${relations.length} personal(es) asociado(s)`,
      catalog_item: item,
      data: relations.map((r) => ({
        ...r.personnel,
        assignment: {
          custom_price: r.custom_price,
          is_active: r.is_active,
        },
      })),
      count: relations.length,
    };
  }

  async remove(id: number) {
    await this.findOne(id);
    return this.prisma.personnel.delete({ where: { id } });
  }
}
