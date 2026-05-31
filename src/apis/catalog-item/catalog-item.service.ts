import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CatalogItemType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SupabaseStorageService } from '../storage/supabase-storage.service';
import { CreateCatalogItemDto } from './dto/create-catalog-item.dto';
import { GetCatalogItemsFilterDto } from './dto/get-catalog-items-filter.dto';
import { UpdateCatalogItemDto } from './dto/update-catalog-item.dto';
import { GetItemsByUserDto } from './dto/get-items-by-user.dto';
import { SearchItemsDto } from './dto/search-items.dto';

@Injectable()
export class CatalogItemService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supabaseStorage: SupabaseStorageService,
  ) {}

  async create(dto: CreateCatalogItemDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: dto.user_id },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException(`Usuario no encontrado: ${dto.user_id}`);
    }

    const category = await this.prisma.catalogCategory.findUnique({
      where: { id: dto.category_id },
      select: { id: true },
    });
    if (!category) {
      throw new NotFoundException(
        `Categoría no encontrada: ${dto.category_id}`,
      );
    }

    if (dto.direct_discount_type != null && dto.direct_discount_value == null) {
      throw new BadRequestException(
        'Si envías direct_discount_type debes enviar direct_discount_value',
      );
    }
    if (dto.direct_discount_value != null && dto.direct_discount_type == null) {
      throw new BadRequestException(
        'Si envías direct_discount_value debes enviar direct_discount_type',
      );
    }

    if (dto.catalog_item_template_id != null) {
      const tpl = await this.prisma.catalogItemTemplate.findUnique({
        where: { id: dto.catalog_item_template_id },
        select: { id: true, is_active: true },
      });
      if (!tpl) {
        throw new NotFoundException(
          `Plantilla de catálogo no encontrada: ${dto.catalog_item_template_id}`,
        );
      }
      if (!tpl.is_active) {
        throw new BadRequestException('La plantilla de catálogo está inactiva');
      }
    }

    let companyId = dto.company_id ?? null;
    const branchId = dto.branch_id ?? null;

    if (branchId != null) {
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id: branchId },
        select: { id: true, company_id: true },
      });
      if (!branch) {
        throw new NotFoundException(`Sucursal no encontrada: ${branchId}`);
      }
      if (companyId != null && branch.company_id !== companyId) {
        throw new BadRequestException(
          'branch_id no corresponde a la empresa indicada en company_id',
        );
      }
      if (companyId == null) {
        companyId = branch.company_id;
      }
    }

    const estimatedDurationEnabled =
      dto.estimated_duration_enabled ?? dto.estimated_duration_minutes != null;

    const stamp = Date.now();
    const filePrefix = `item-${dto.user_id}-${stamp}`;

    let main_image_url: string | null = null;
    if (dto.main_image_url?.trim()) {
      try {
        main_image_url = await this.supabaseStorage.uploadCatalogItemMainImage(
          dto.main_image_url.trim(),
          `${filePrefix}-main`,
        );
      } catch (e: any) {
        throw new BadRequestException(
          `No se pudo procesar la imagen principal: ${e?.message ?? 'error desconocido'}`,
        );
      }
    } else if (dto.main_image_base64?.trim()) {
      try {
        main_image_url = await this.supabaseStorage.uploadCatalogItemMainImage(
          dto.main_image_base64.trim(),
          `${filePrefix}-main`,
        );
      } catch (e: any) {
        throw new BadRequestException(
          `No se pudo subir la imagen principal: ${e?.message ?? 'error desconocido'}`,
        );
      }
    }

    let galleryImagesJson: Prisma.InputJsonValue | undefined = undefined;
    if (dto.gallery_images_base64?.length) {
      try {
        const urls = await this.supabaseStorage.uploadCatalogItemGalleryImages(
          dto.gallery_images_base64,
          `${filePrefix}-gallery`,
        );
        if (urls.length > 0) {
          galleryImagesJson = urls;
        }
      } catch (e: any) {
        throw new BadRequestException(
          `No se pudo subir la galería: ${e?.message ?? 'error desconocido'}`,
        );
      }
    }

    try {
      const item = await this.prisma.catalogItem.create({
        data: {
          user_id: dto.user_id,
          company_id: companyId,
          branch_id: branchId,
          item_type: dto.item_type ?? CatalogItemType.service,
          category_id: dto.category_id,
          catalog_item_template_id: dto.catalog_item_template_id ?? null,
          estimated_duration_enabled: estimatedDurationEnabled,
          estimated_duration_minutes: estimatedDurationEnabled
            ? (dto.estimated_duration_minutes ?? null)
            : null,
          template_data:
            dto.template_data != null
              ? (dto.template_data as Prisma.InputJsonValue)
              : undefined,
          title: dto.title.trim(),
          description: dto.description?.trim() ?? null,
          main_image_url,
          gallery_images: galleryImagesJson,
          base_price:
            dto.base_price != null ? new Prisma.Decimal(dto.base_price) : null,
          currency: dto.currency?.trim() || 'MXN',
          has_variable_price: dto.has_variable_price ?? false,
          direct_discount_type: dto.direct_discount_type ?? null,
          direct_discount_value:
            dto.direct_discount_value != null
              ? new Prisma.Decimal(dto.direct_discount_value)
              : null,
          is_active: dto.is_active ?? true,
        },
      });

      return {
        status: 'success',
        message: 'Ítem de catálogo creado',
        data: item,
      };
    } catch (e: any) {
      if (e?.code === 'P2003') {
        throw new BadRequestException(
          'Referencia inválida (usuario, categoría, empresa o sucursal)',
        );
      }
      throw e;
    }
  }

  findAll() {
    return this.prisma.catalogItem.findMany({
      orderBy: { id: 'desc' },
    });
  }

  async searchItems(
    type: string,
    id: number,
    query?: string,
    limit?: number,
    typeItem?: string,
  ) {
    const normalizedType = type?.trim().toLowerCase();
    const isUser = normalizedType === 'user';
    const isCompany = normalizedType === 'company';
    const isBranch =
      normalizedType === 'company_branch' ||
      normalizedType === 'company-branch';

    if (!isUser && !isCompany && !isBranch) {
      throw new BadRequestException(
        'Tipo inválido. Usa `user`, `company` o `company_branch`.',
      );
    }

    if (isUser) {
      const user = await this.prisma.user.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!user) {
        throw new NotFoundException(`Usuario no encontrado: ${id}`);
      }
    } else if (isCompany) {
      const company = await this.prisma.company.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!company) {
        throw new NotFoundException(`Empresa no encontrada: ${id}`);
      }
    } else {
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!branch) {
        throw new NotFoundException(`Sucursal no encontrada: ${id}`);
      }
    }

    const safeLimit =
      Number.isFinite(limit) && (limit as number) > 0
        ? Math.min(limit as number, 100)
        : 15;
    const search = query?.trim();
    const normalizedTypeItem = typeItem?.trim().toLowerCase();
    let itemTypeFilter: CatalogItemType | undefined;

    if (normalizedTypeItem) {
      if (
        normalizedTypeItem !== 'article' &&
        normalizedTypeItem !== 'service'
      ) {
        throw new BadRequestException(
          'type_item inválido. Usa `article` o `service`.',
        );
      }
      itemTypeFilter = normalizedTypeItem as CatalogItemType;
    }

    const where: Prisma.CatalogItemWhereInput = {
      is_active: true,
      ...(isUser
        ? { user_id: id }
        : isCompany
          ? { company_id: id }
          : { branch_id: id }),
      ...(itemTypeFilter ? { item_type: itemTypeFilter } : {}),
      ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
    };

    const data = await this.prisma.catalogItem.findMany({
      where,
      orderBy: [{ id: 'desc' }],
      take: safeLimit,
    });

    return {
      status: 'success',
      message:
        data.length === 0
          ? 'No se encontraron ítems'
          : `Se encontraron ${data.length} ítem(s)`,
      type: isUser ? 'user' : isCompany ? 'company' : 'company_branch',
      data,
      count: data.length,
      limit: safeLimit,
      query: search ?? null,
      type_item: itemTypeFilter ?? null,
    };
  }

  async getItemsbyCategoryId(categoryId: number) {
    const category = await this.prisma.catalogCategory.findUnique({
      where: { id: categoryId },
      select: { id: true },
    });

    if (!category) {
      return {
        status: 'warning',
        message: 'Categoría no encontrada',
        data: [],
      };
    }

    const data = await this.prisma.catalogItem.findMany({
      where: {
        category_id: categoryId,
        is_active: true,
      },
      orderBy: [{ id: 'desc' }],
    });

    return {
      status: 'success',
      message:
        data.length === 0
          ? 'La categoría no tiene ítems registrados'
          : `Se encontraron ${data.length} ítem(s)`,
      data,
    };
  }

  async getArticlesByCompany(
    companyId: number,
    filter: GetCatalogItemsFilterDto,
  ) {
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

    const page = filter.page ?? 1;
    const pageSize = filter.pageSize ?? 10;
    const search = filter.search?.trim();
    const skip = (page - 1) * pageSize;

    const where: Prisma.CatalogItemWhereInput = {
      company_id: companyId,
      item_type: CatalogItemType.article,
      is_active: true,
      ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
    };

    const [total, data] = await Promise.all([
      this.prisma.catalogItem.count({ where }),
      this.prisma.catalogItem.findMany({
        where,
        orderBy: [{ id: 'desc' }],
        skip,
        take: pageSize,
      }),
    ]);

    return {
      status: 'success',
      message:
        data.length === 0
          ? 'La empresa no tiene artículos registrados'
          : `Se encontraron ${total} artículo(s)`,
      data,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
      searchParams: {
        search: search ?? null,
      },
    };
  }

  async getServicesByBranch(
    branchId: number,
    filter: GetCatalogItemsFilterDto,
  ) {
    const branch = await this.prisma.companyBranch.findUnique({
      where: { id: branchId },
      select: { id: true },
    });

    if (!branch) {
      return {
        status: 'warning',
        message: 'Sucursal no encontrada',
        data: [],
        pagination: {
          page: filter.page ?? 1,
          pageSize: filter.pageSize ?? 10,
          total: 0,
          totalPages: 0,
        },
      };
    }

    const page = filter.page ?? 1;
    const pageSize = filter.pageSize ?? 10;
    const search = filter.search?.trim();
    const skip = (page - 1) * pageSize;

    const where: Prisma.CatalogItemWhereInput = {
      branch_id: branchId,
      item_type: CatalogItemType.service,
      is_active: true,
      ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
    };

    const [total, data] = await Promise.all([
      this.prisma.catalogItem.count({ where }),
      this.prisma.catalogItem.findMany({
        where,
        orderBy: [{ id: 'desc' }],
        skip,
        take: pageSize,
      }),
    ]);

    return {
      status: 'success',
      message:
        data.length === 0
          ? 'La sucursal no tiene servicios registrados'
          : `Se encontraron ${total} servicio(s)`,
      data,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
      searchParams: {
        search: search ?? null,
      },
    };
  }

  async findOne(id: number) {
    const row = await this.prisma.catalogItem.findUnique({ where: { id } });
    if (!row) {
      throw new NotFoundException(`Ítem no encontrado: ${id}`);
    }
    return row;
  }

  async getItemsByUserId(dto: GetItemsByUserDto) {
    const { user_id, category_id, page = 1 } = dto;
    const limit = 10;
    const skip = (page - 1) * limit;

    const where: Prisma.CatalogItemWhereInput = {
      user_id,
      is_active: true,
      ...(category_id ? { category_id } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.catalogItem.findMany({
        where,
        orderBy: [{ created_at: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.catalogItem.count({ where }),
    ]);

    return {
      status: 'success',
      message: category_id
        ? `Items del usuario ${user_id} en categoría ${category_id}`
        : `Items del usuario ${user_id}`,
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async searchItemsByUser(dto: SearchItemsDto) {
    const { user_id, category_id, name, page = 1 } = dto;
    const limit = 10;
    const skip = (page - 1) * limit;

    const where: Prisma.CatalogItemWhereInput = {
      user_id,
      is_active: true,
      ...(category_id !== 0 ? { category_id } : {}),
      ...(name ? { title: { contains: name, mode: 'insensitive' } } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.catalogItem.findMany({
        where,
        orderBy: [{ created_at: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.catalogItem.count({ where }),
    ]);

    return {
      status: 'success',
      message: category_id === 0
        ? `Búsqueda en todas las categorías del usuario ${user_id}`
        : `Búsqueda en categoría ${category_id} del usuario ${user_id}`,
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async update(id: number, dto: UpdateCatalogItemDto) {
    const existingItem = await this.prisma.catalogItem.findUnique({
      where: { id },
    });
    
    if (!existingItem) {
      throw new NotFoundException(`Ítem no encontrado: ${id}`);
    }

    // Validaciones opcionales
    if (dto.category_id) {
      const category = await this.prisma.catalogCategory.findUnique({
        where: { id: dto.category_id },
      });
      if (!category) {
        throw new NotFoundException(`Categoría no encontrada: ${dto.category_id}`);
      }
    }

    // Manejo de imagen principal
    let main_image_url = existingItem.main_image_url;
    
    if (dto.main_image_url?.trim()) {
      try {
        const stamp = Date.now();
        const filePrefix = `item-${existingItem.user_id}-${stamp}`;
        main_image_url = await this.supabaseStorage.uploadCatalogItemMainImage(
          dto.main_image_url.trim(),
          `${filePrefix}-main`,
        );
      } catch (e: any) {
        throw new BadRequestException(
          `No se pudo procesar la imagen principal: ${e?.message ?? 'error desconocido'}`,
        );
      }
    } else if (dto.main_image_base64?.trim()) {
      try {
        const stamp = Date.now();
        const filePrefix = `item-${existingItem.user_id}-${stamp}`;
        main_image_url = await this.supabaseStorage.uploadCatalogItemMainImage(
          dto.main_image_base64.trim(),
          `${filePrefix}-main`,
        );
      } catch (e: any) {
        throw new BadRequestException(
          `No se pudo subir la imagen principal: ${e?.message ?? 'error desconocido'}`,
        );
      }
    }

    // Manejo de galería de imágenes
    let galleryImagesJson = existingItem.gallery_images;
    if (dto.gallery_images_base64?.length) {
      try {
        const stamp = Date.now();
        const filePrefix = `item-${existingItem.user_id}-${stamp}`;
        const urls = await this.supabaseStorage.uploadCatalogItemGalleryImages(
          dto.gallery_images_base64,
          `${filePrefix}-gallery`,
        );
        if (urls.length > 0) {
          galleryImagesJson = urls as any;
        }
      } catch (e: any) {
        throw new BadRequestException(
          `No se pudo subir la galería: ${e?.message ?? 'error desconocido'}`,
        );
      }
    }

    const updateData: any = {
      updated_at: new Date(),
    };

    if (dto.category_id) updateData.category_id = dto.category_id;
    if (dto.item_type) updateData.item_type = dto.item_type;
    if (dto.title) updateData.title = dto.title;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.estimated_duration_enabled !== undefined) updateData.estimated_duration_enabled = dto.estimated_duration_enabled;
    if (dto.estimated_duration_minutes !== undefined) updateData.estimated_duration_minutes = dto.estimated_duration_minutes;
    if (dto.template_data) updateData.template_data = dto.template_data as Prisma.InputJsonValue;
    if (main_image_url) updateData.main_image_url = main_image_url;
    if (galleryImagesJson) updateData.gallery_images = galleryImagesJson;
    if (dto.base_price !== undefined) updateData.base_price = dto.base_price;
    if (dto.currency) updateData.currency = dto.currency;
    if (dto.has_variable_price !== undefined) updateData.has_variable_price = dto.has_variable_price;
    if (dto.direct_discount_type !== undefined) updateData.direct_discount_type = dto.direct_discount_type;
    if (dto.direct_discount_value !== undefined) updateData.direct_discount_value = dto.direct_discount_value;
    if (dto.is_active !== undefined) updateData.is_active = dto.is_active;

    return await this.prisma.catalogItem.update({
      where: { id },
      data: updateData,
    });
  }

  remove(id: number) {
    return `This action removes a #${id} catalogItem`;
  }
}
