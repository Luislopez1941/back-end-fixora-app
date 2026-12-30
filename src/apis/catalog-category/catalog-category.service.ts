import { TX_OPTIONS } from '../inventory/inventory.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCatalogCategoryDto } from './dto/create-catalog-category.dto';
import { UpdateCatalogCategoryDto } from './dto/update-catalog-category.dto';
import { GetCategoriesByUserDto } from './dto/get-categories-by-user.dto';
import { CreateCategoryChildrenDto } from './dto/create-category-children.dto';
import { GetCategoriesServedDto } from './dto/get-categories-served.dto';

@Injectable()
export class CatalogCategoryService {
  constructor(private readonly prisma: PrismaService) {}

  async createChildren(dto: CreateCategoryChildrenDto) {
    if (!dto.children?.length) {
      throw new BadRequestException(
        'Debes enviar al menos un hijo en `children`',
      );
    }

    const parent = await this.prisma.catalogCategory.findUnique({
      where: { id: dto.parent_id },
    });

    if (!parent) {
      throw new BadRequestException(
        `Categoría padre no encontrada: ${dto.parent_id}`,
      );
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const rows: any[] = [];
        for (const child of dto.children) {
          const row = await tx.catalogCategory.create({
            data: {
              name: child.name,
              slug: child.slug,
              description: child.description ?? null,
              image_url: child.image_url ?? null,
              parent_id: parent.id,
              level: parent.level + 1,
              sort_order: child.sort_order ?? 0,
              is_active: child.is_active ?? true,
              user_id: child.user_id ?? parent.user_id ?? null,
              company_id: child.company_id ?? parent.company_id ?? null,
              branch_id: child.branch_id ?? parent.branch_id ?? null,
            },
          });
          rows.push(row);
        }
        return rows;
      }, TX_OPTIONS);

      return {
        status: 'success',
        message: `Se crearon ${created.length} categoría(s) hijas`,
        parent_id: parent.id,
        data: created,
        count: created.length,
      };
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ya existe una categoría con ese slug (en uno de los hijos)',
        );
      }
      throw e;
    }
  }

  async create(dto: CreateCatalogCategoryDto) {
    let level = dto.level ?? 0;
    if (dto.parent_id != null) {
      const parent = await this.prisma.catalogCategory.findUnique({
        where: { id: dto.parent_id },
      });
      if (!parent) {
        throw new BadRequestException(
          `Categoría padre no encontrada: ${dto.parent_id}`,
        );
      }
      if (dto.level === undefined || dto.level === null) {
        level = parent.level + 1;
      }
    }

    // Validar slug duplicado solo dentro del mismo ámbito
    const where: Prisma.CatalogCategoryWhereInput = {
      slug: dto.slug,
      user_id: dto.user_id ?? null,
      company_id: dto.company_id ?? null,
      branch_id: dto.branch_id ?? null,
    };

    const existing = await this.prisma.catalogCategory.findFirst({ where });
    if (existing) {
      throw new ConflictException(
        'Ya existe una categoría con ese slug en este ámbito',
      );
    }

    try {
      return await this.prisma.catalogCategory.create({
        data: {
          name: dto.name,
          slug: dto.slug,
          description: dto.description ?? null,
          image_url: dto.image_url ?? null,
          parent_id: dto.parent_id ?? null,
          level,
          sort_order: dto.sort_order ?? 0,
          is_active: dto.is_active ?? true,
          user_id: dto.user_id ?? null,
          company_id: dto.company_id ?? null,
          branch_id: dto.branch_id ?? null,
        },
      });
    } catch (e) {
      throw e;
    }
  }

  findAll() {
    return this.prisma.catalogCategory.findMany({
      where: { is_active: true },
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
    });
  }

  async findByUserId(userId: number, page: number = 1) {
    const limit = 10;
    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      this.prisma.catalogCategory.findMany({
        where: { user_id: userId, is_active: true },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.catalogCategory.count({
        where: { user_id: userId, is_active: true },
      }),
    ]);

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getCategoriesByUser(dto: GetCategoriesByUserDto) {
    const { user_id } = dto;

    const [globalCategories, userCategories] = await Promise.all([
      this.prisma.catalogCategory.findMany({
        where: { is_global: true, is_active: true },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.catalogCategory.findMany({
        where: { user_id, is_active: true },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      }),
    ]);

    return {
      global: globalCategories,
      user: userCategories,
      all: [...globalCategories, ...userCategories],
    };
  }

  async getGlobalCategories() {
    return this.prisma.catalogCategory.findMany({
      where: { is_global: true },
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
    });
  }

  async getCategoriesLevel0(userId: number) {
    const [globalCategories, userCategories] = await Promise.all([
      this.prisma.catalogCategory.findMany({
        where: { is_global: true, level: 0 },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.catalogCategory.findMany({
        where: { user_id: userId, level: 0, is_active: true },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      }),
    ]);

    const allLevel0 = [...globalCategories, ...userCategories];

    // Hijos (level 1) de todas las categorías level 0 en 2 consultas en total
    // (antes: 2 consultas por cada categoría, N+1)
    const parentIds = allLevel0.map((c) => c.id);
    const [globalChildren, userChildren] = parentIds.length
      ? await Promise.all([
          this.prisma.catalogCategory.findMany({
            where: { parent_id: { in: parentIds }, is_global: true },
            orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
          }),
          this.prisma.catalogCategory.findMany({
            where: {
              parent_id: { in: parentIds },
              user_id: userId,
              is_active: true,
            },
            orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
          }),
        ])
      : [[], []];

    const childrenOf = (rows: typeof globalChildren, parentId: number) =>
      rows.filter((child) => child.parent_id === parentId);
    const categoriesWithChildren = allLevel0.map((category) => ({
      ...category,
      children: [
        ...childrenOf(globalChildren, category.id),
        ...childrenOf(userChildren, category.id),
      ],
    }));

    return categoriesWithChildren;
  }

  async getCategoriesOptionsLevel0(userId: number) {
    const [globalCategories, userCategories] = await Promise.all([
      this.prisma.catalogCategory.findMany({
        where: { is_global: true, level: 0 },
        select: {
          id: true,
          name: true,
          is_global: true,
        },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.catalogCategory.findMany({
        where: { user_id: userId, level: 0, is_active: true },
        select: {
          id: true,
          name: true,
          is_global: true,
        },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      }),
    ]);

    return [...globalCategories, ...userCategories];
  }

  async getCategoriesLevel1(categoryId: number, userId: number) {
    const [globalCategories, userCategories] = await Promise.all([
      this.prisma.catalogCategory.findMany({
        where: {
          parent_id: categoryId,
          is_global: true,
        },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.catalogCategory.findMany({
        where: {
          parent_id: categoryId,
          user_id: userId,
          is_active: true,
        },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      }),
    ]);

    return [...globalCategories, ...userCategories];
  }

  async getOptionsByUser(categoryId: number, userId: number) {
    return this.prisma.catalogCategory.findMany({
      where: {
        parent_id: categoryId,
        user_id: userId,
        is_active: true,
      },
      orderBy: {
        name: 'asc',
      },
    });
  }

  /** Condiciones OR para categorías “de la empresa” (misma lógica que `findByCompanyId`). */
  private async buildOrConditionsForCompany(
    companyId: number,
  ): Promise<Prisma.CatalogCategoryWhereInput[] | null> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, owner_user_id: true },
    });

    if (!company) {
      return null;
    }

    const branches = await this.prisma.companyBranch.findMany({
      where: { company_id: companyId },
      select: { id: true },
    });
    const branchIds = branches.map((b) => b.id);

    const itemCategoryRows = await this.prisma.catalogItem.findMany({
      where: { company_id: companyId, is_active: true },
      select: { category_id: true },
      distinct: ['category_id'],
    });
    const categoryIdsFromItems = itemCategoryRows.map((r) => r.category_id);

    const or: Prisma.CatalogCategoryWhereInput[] = [
      { company_id: companyId },
      {
        user_id: company.owner_user_id,
        company_id: null,
        branch_id: null,
      },
    ];
    if (branchIds.length > 0) {
      or.push({ branch_id: { in: branchIds } });
    }
    if (categoryIdsFromItems.length > 0) {
      or.push({ id: { in: categoryIdsFromItems } });
    }

    return or;
  }

  /**
   * Categorías asociadas a una empresa: varias fuentes en OR (sin duplicar filas en SQL).
   * - `catalog_categories.company_id` = empresa
   * - `branch_id` en sucursales de esa empresa
   * - Dueño de la empresa con `user_id` = owner y ámbito global (`company_id` y `branch_id` null)
   * - Cualquier categoría referenciada por `catalog_items` con ese `company_id`
   */
  async findByCompanyId(companyId: number) {
    const or = await this.buildOrConditionsForCompany(companyId);

    if (!or) {
      return {
        status: 'warning',
        message: 'Empresa no encontrada',
        data: [],
      };
    }

    const categories = await this.prisma.catalogCategory.findMany({
      where: { OR: or },
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
    });

    return {
      status: 'success',
      message:
        categories.length === 0
          ? 'La empresa no tiene categorías de catálogo registradas'
          : `Se encontraron ${categories.length} categoría(s)`,
      data: categories,
    };
  }

  /**
   * Buscador: categorías por empresa y/o sucursal, filtro opcional por nombre, máximo `limit` (defecto 15).
   * Requiere al menos `company_id` o `branch_id`. Con ambos se valida que la sucursal sea de esa empresa.
   */
  async getCategoriesServed(dto: GetCategoriesServedDto) {
    const limit = dto.limit ?? 15;
    const search = dto.search?.trim();
    const companyId = dto.company_id;
    const branchId = dto.branch_id;

    if (companyId == null && branchId == null) {
      throw new BadRequestException('Debes enviar company_id y/o branch_id');
    }

    const baseMeta = {
      company_id: companyId ?? null,
      branch_id: branchId ?? null,
      limit,
      search: search ?? null,
    };

    if (branchId != null) {
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id: branchId },
        select: { id: true, company_id: true },
      });

      if (!branch) {
        return {
          status: 'warning',
          message: 'Sucursal no encontrada',
          data: [],
          meta: { ...baseMeta, scope: 'branch' as const, count: 0 },
        };
      }

      if (companyId != null && branch.company_id !== companyId) {
        throw new BadRequestException(
          'La sucursal (branch_id) no pertenece a la empresa indicada (company_id)',
        );
      }

      const itemRows = await this.prisma.catalogItem.findMany({
        where: { branch_id: branchId, is_active: true },
        select: { category_id: true },
        distinct: ['category_id'],
      });
      const idsFromItems = itemRows.map((r) => r.category_id);

      const or: Prisma.CatalogCategoryWhereInput[] = [{ branch_id: branchId }];
      if (idsFromItems.length > 0) {
        or.push({ id: { in: idsFromItems } });
      }

      const categories = await this.prisma.catalogCategory.findMany({
        where: {
          is_active: true,
          OR: or,
          ...(search
            ? { name: { contains: search, mode: 'insensitive' } }
            : {}),
        },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
        take: limit,
      });

      return {
        status: 'success',
        message:
          categories.length === 0
            ? 'Sin categorías para esta sucursal con los criterios indicados'
            : `Se devolvieron ${categories.length} categoría(s)`,
        data: categories,
        meta: {
          ...baseMeta,
          scope: 'branch' as const,
          company_id: branch.company_id,
          count: categories.length,
        },
      };
    }

    const or = await this.buildOrConditionsForCompany(companyId!);
    if (!or) {
      return {
        status: 'warning',
        message: 'Empresa no encontrada',
        data: [],
        meta: { ...baseMeta, scope: 'company' as const, count: 0 },
      };
    }

    const categories = await this.prisma.catalogCategory.findMany({
      where: {
        is_active: true,
        OR: or,
        ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
      },
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      take: limit,
    });

    return {
      status: 'success',
      message:
        categories.length === 0
          ? 'Sin categorías para esta empresa con los criterios indicados'
          : `Se devolvieron ${categories.length} categoría(s)`,
      data: categories,
      meta: {
        ...baseMeta,
        scope: 'company' as const,
        count: categories.length,
      },
    };
  }

  /**
   * Categorías que el dueño del catálogo (user_id en catalog_items) tiene al menos un ítem asignado.
   */
  async findForCatalogOwner(userId: number) {
    const rows = await this.prisma.catalogItem.findMany({
      where: { user_id: userId, is_active: true },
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

  /**
   * Categorías usadas en ítems del catálogo con `company_id` (catálogo de empresa).
   */
  async findForCompany(companyId: number) {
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

  /**
   * Categorías usadas en ítems del catálogo con `branch_id` (catálogo de sucursal).
   */
  async findForBranch(branchId: number) {
    const rows = await this.prisma.catalogItem.findMany({
      where: { branch_id: branchId, is_active: true },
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

  async findOne(id: number) {
    const row = await this.prisma.catalogCategory.findUnique({ where: { id } });
    if (!row) {
      throw new NotFoundException(`Categoría no encontrada: ${id}`);
    }
    return row;
  }

  async update(id: number, dto: UpdateCatalogCategoryDto) {
    await this.findOne(id);

    if (dto.parent_id !== undefined && dto.parent_id !== null) {
      if (dto.parent_id === id) {
        throw new BadRequestException(
          'Una categoría no puede ser padre de sí misma',
        );
      }
      const parent = await this.prisma.catalogCategory.findUnique({
        where: { id: dto.parent_id },
      });
      if (!parent) {
        throw new BadRequestException(
          `Categoría padre no encontrada: ${dto.parent_id}`,
        );
      }
    }

    const data: Prisma.CatalogCategoryUncheckedUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.slug !== undefined) data.slug = dto.slug;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.image_url !== undefined) data.image_url = dto.image_url;
    if (dto.parent_id !== undefined) data.parent_id = dto.parent_id;
    if (dto.level !== undefined) data.level = dto.level;
    if (dto.sort_order !== undefined) data.sort_order = dto.sort_order;
    if (dto.is_active !== undefined) data.is_active = dto.is_active;
    if (dto.user_id !== undefined) data.user_id = dto.user_id;
    if (dto.company_id !== undefined) data.company_id = dto.company_id;
    if (dto.branch_id !== undefined) data.branch_id = dto.branch_id;

    try {
      return await this.prisma.catalogCategory.update({
        where: { id },
        data,
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Ya existe una categoría con ese slug');
      }
      throw e;
    }
  }

  async remove(id: number) {
    await this.findOne(id);
    try {
      await this.prisma.catalogCategory.delete({ where: { id } });
      return { id, deleted: true };
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2003'
      ) {
        throw new ConflictException(
          'No se puede eliminar: hay ítems u otras entidades que dependen de esta categoría',
        );
      }
      throw e;
    }
  }
}
