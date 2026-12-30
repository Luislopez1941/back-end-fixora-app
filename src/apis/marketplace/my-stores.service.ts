import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CatalogItemType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SupabaseStorageService } from '../storage/supabase-storage.service';
import { GoogleMapsService } from '../google-maps/google-maps.service';
import {
  syncCompanyHasMultipleBranches,
  syncUserHasMultipleCompanies,
} from '../../prisma/sync-entity-flags';
import {
  CreateStoreCategoryDto,
  DeleteCategoryDto,
  DeleteStoreDto,
  ItemPlacementDto,
  UpdateStoreCategoryDto,
  MyItemsQueryDto,
  SaveBranchDto,
  SaveStoreDto,
} from './dto/my-stores.dto';

const STORE_SELECT = {
  id: true,
  trade_name: true,
  legal_name: true,
  description: true,
  logo_url: true,
  is_active: true,
  location_address: true,
  location_city: true,
  location_lat: true,
  location_lng: true,
} as const;

const BRANCH_SELECT = {
  id: true,
  name: true,
  address: true,
  location_lat: true,
  location_lng: true,
  location_city: true,
  location_state: true,
  phone: true,
  is_active: true,
  is_main: true,
  businessHours: {
    where: { is_active: true },
    orderBy: { day_of_week: 'asc' as const },
    select: { day_of_week: true, open_time: true, close_time: true },
  },
} as const;

/**
 * "Mis tiendas" del profesional autenticado. Cada tienda es una fila de `companies` (varias por dueño) y sus
 * sucursales son `company_branches`. Todo se valida contra el usuario del token: nunca se edita algo ajeno.
 * Las tiendas conectadas a Navik ERP administran sucursales y catálogo desde el ERP (aquí quedan en solo lectura).
 */
@Injectable()
export class MyStoresService {
  private readonly logger = new Logger(MyStoresService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: SupabaseStorageService,
    private readonly maps: GoogleMapsService,
  ) {}

  /** Tienda vinculada al ERP (si la hay) del usuario. */
  private async erpCompanyId(userId: number) {
    const conn = await this.prisma.erpConnection.findUnique({
      where: { user_id: userId },
      select: { company_id: true, is_active: true },
    });
    return conn?.is_active ? (conn.company_id ?? null) : null;
  }

  /**
   * Cuenta empresa: tiene una empresa principal (la del alta como empresa: membresía owner marcada como empresa por
   * defecto) o una empresa vinculada a Navik ERP. Para estas cuentas la empresa ES la tienda (y sus sucursales los
   * locales): no se crean más tiendas. null = cuenta de persona.
   */
  async businessCompanyId(userId: number): Promise<number | null> {
    const [membership, erpId] = await Promise.all([
      this.prisma.userCompanyMembership.findFirst({
        where: {
          user_id: userId,
          role: 'owner',
          is_default_company: true,
          is_active: true,
          company: { is_active: true, owner_user_id: userId },
        },
        orderBy: { id: 'asc' },
        select: { company_id: true },
      }),
      this.erpCompanyId(userId),
    ]);
    return membership?.company_id ?? erpId ?? null;
  }

  private async ownStore(userId: number, companyId: number) {
    const store = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, owner_user_id: true },
    });
    if (!store) throw new NotFoundException('Tienda no encontrada');
    if (store.owner_user_id !== userId)
      throw new ForbiddenException('Esta tienda no es tuya');
    return store;
  }

  private async assertNotErp(userId: number, companyId: number) {
    if ((await this.erpCompanyId(userId)) === companyId) {
      throw new ConflictException('Esta tienda se administra desde Navik ERP');
    }
  }

  private personName(u: { first_name: string; first_surname: string } | null) {
    return (
      [u?.first_name, u?.first_surname].filter(Boolean).join(' ').trim() ||
      'Mi tienda'
    );
  }

  async list(userId: number) {
    const [stores, erpId, independent, user, businessId] = await Promise.all([
      this.prisma.company.findMany({
        where: { owner_user_id: userId },
        orderBy: { id: 'asc' },
        select: {
          ...STORE_SELECT,
          _count: {
            select: {
              branches: { where: { is_active: true } },
              catalogItems: {
                where: { is_active: true, item_type: CatalogItemType.article },
              },
            },
          },
        },
      }),
      this.erpCompanyId(userId),
      this.prisma.catalogItem.count({
        where: {
          user_id: userId,
          company_id: null,
          is_active: true,
          item_type: CatalogItemType.article,
        },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { first_name: true, first_surname: true },
      }),
      this.businessCompanyId(userId),
    ]);
    return {
      status: 'success',
      data: {
        person_name: this.personName(user),
        // Cuenta empresa: una sola tienda (su empresa), sin "Nueva tienda"
        account:
          businessId != null
            ? { kind: 'business', company_id: businessId }
            : { kind: 'person', company_id: null },
        independent_items: independent,
        stores: stores.map(({ _count, ...s }) => ({
          ...s,
          branches_count: _count.branches,
          items_count: _count.catalogItems,
          erp_managed: s.id === erpId,
        })),
      },
    };
  }

  async detail(userId: number, companyId: number) {
    await this.ownStore(userId, companyId);
    const [store, erpId] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: {
          ...STORE_SELECT,
          branches: {
            orderBy: [{ is_main: 'desc' }, { id: 'asc' }],
            select: BRANCH_SELECT,
          },
        },
      }),
      this.erpCompanyId(userId),
    ]);
    const branches = (store?.branches ?? []).map(({ businessHours, ...b }) => ({
      ...b,
      hours: businessHours,
    }));
    return {
      status: 'success',
      data: { ...store, branches, erp_managed: companyId === erpId },
    };
  }

  private async uploadLogo(companyId: number, base64: string) {
    try {
      return await this.storage.uploadCompanyPhoto(base64.trim(), companyId);
    } catch (error) {
      this.logger.error('Error al subir logo de la tienda:', error);
      return null;
    }
  }

  /**
   * Crea una tienda. Si es la primera empresa del usuario, sus artículos que no tenían tienda pasan a ella (así ya
   * no aparece como "Vendedor" suelto sino con su tienda).
   */
  async create(userId: number, dto: SaveStoreDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { first_name: true, first_surname: true, professions: true },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    if ((await this.businessCompanyId(userId)) != null) {
      throw new ConflictException(
        'Tu cuenta es de empresa: tu tienda es tu empresa. Agrega sucursales en lugar de tiendas.',
      );
    }
    const isFirst =
      (await this.prisma.company.count({
        where: { owner_user_id: userId },
      })) === 0;
    const trade = dto.trade_name?.trim() || null;

    const store = await this.prisma.company.create({
      data: {
        owner_user_id: userId,
        legal_name: trade || this.personName(user),
        trade_name: trade,
        // Tienda de una persona (las empresas se dan de alta como empresa)
        type: 'individual',
        ...(await this.storeLocationData(dto)),
        description: dto.description?.trim() || null,
        catalog_enabled: true,
        is_active: dto.is_active ?? true,
        ...(Array.isArray(user.professions)
          ? { professions: user.professions as any }
          : {}),
      },
      select: STORE_SELECT,
    });

    let moved = 0;
    if (isFirst) {
      const res = await this.prisma.catalogItem.updateMany({
        where: {
          user_id: userId,
          company_id: null,
          item_type: CatalogItemType.article,
        },
        data: { company_id: store.id, updated_at: new Date() },
      });
      moved = res.count;
    }
    await syncUserHasMultipleCompanies(this.prisma, userId);
    // Sus categorías de artículos (de antes) siguen a sus productos
    await this.adoptLegacyCategories(userId).catch(() => undefined);

    let warning: string | null = null;
    let result: any = store;
    if (dto.logo_base64?.trim()) {
      const url = await this.uploadLogo(store.id, dto.logo_base64);
      if (url) {
        result = await this.prisma.company.update({
          where: { id: store.id },
          data: { logo_url: url },
          select: STORE_SELECT,
        });
      } else {
        warning = 'La tienda se creó, pero no se pudo subir el logo.';
      }
    }
    return {
      status: warning ? 'warning' : 'success',
      message: warning ?? 'Tienda creada',
      data: { ...result, moved_items: moved },
    };
  }

  /** Ubicación propia de la tienda: el punto del mapa completa ciudad/estado/place_id para la búsqueda por zona. */
  private async storeLocationData(
    dto: SaveStoreDto,
  ): Promise<Record<string, unknown>> {
    if (dto.clear_location) {
      return {
        location_address: null,
        location_lat: null,
        location_lng: null,
        location_place_id: null,
        location_city: null,
        location_state: null,
        location_country: null,
        location_postal_code: null,
      };
    }
    if (dto.location_lat == null || dto.location_lng == null) {
      return dto.location_address !== undefined
        ? { location_address: dto.location_address.trim() || null }
        : {};
    }
    const { formatted, ...geo } = (await this.geocodeFields(
      dto.location_lat,
      dto.location_lng,
    )) as Record<string, any>;
    return {
      ...geo,
      location_lat: dto.location_lat,
      location_lng: dto.location_lng,
      location_address: dto.location_address?.trim() || formatted || null,
    };
  }

  async update(userId: number, companyId: number, dto: SaveStoreDto) {
    await this.ownStore(userId, companyId);
    const data: any = { updated_at: new Date() };
    if (dto.trade_name !== undefined)
      data.trade_name = dto.trade_name.trim() || null;
    if (dto.description !== undefined)
      data.description = dto.description.trim() || null;
    if (dto.is_active !== undefined) data.is_active = dto.is_active;
    Object.assign(data, await this.storeLocationData(dto));
    let warning: string | null = null;
    if (dto.logo_base64?.trim()) {
      const url = await this.uploadLogo(companyId, dto.logo_base64);
      if (url) data.logo_url = url;
      else warning = 'Se guardó la tienda, pero no se pudo subir el logo.';
    } else if (dto.remove_logo) {
      data.logo_url = null;
    }
    const store = await this.prisma.company.update({
      where: { id: companyId },
      data,
      select: STORE_SELECT,
    });
    return {
      status: warning ? 'warning' : 'success',
      message: warning ?? 'Tienda guardada',
      data: store,
    };
  }

  /** Completa ciudad/estado/place_id desde las coordenadas para que la sucursal salga en las búsquedas por zona. */
  private async geocodeFields(lat?: number, lng?: number) {
    if (lat == null || lng == null) return {};
    try {
      const r = await this.maps.reverseGeocode(lat, lng);
      const comp = (type: string) =>
        r?.address_components?.find((c: any) => c.types?.includes(type))
          ?.long_name ?? null;
      return {
        location_city: comp('locality') ?? comp('administrative_area_level_2'),
        location_state: comp('administrative_area_level_1'),
        location_country: comp('country'),
        location_postal_code: comp('postal_code'),
        location_place_id: r?.place_id ?? null,
        formatted: r?.formatted_address ?? null,
      };
    } catch {
      return {};
    }
  }

  private async saveHours(
    companyId: number,
    branchId: number,
    hours: SaveBranchDto['hours'],
  ) {
    if (!hours) return;
    for (const h of hours) {
      if (h.close_time <= h.open_time) {
        throw new BadRequestException(
          'La hora de cierre debe ser después de la de apertura',
        );
      }
    }
    await this.prisma.$transaction([
      this.prisma.businessHour.deleteMany({ where: { branch_id: branchId } }),
      this.prisma.businessHour.createMany({
        data: hours.map((h) => ({
          company_id: companyId,
          branch_id: branchId,
          day_of_week: h.day_of_week,
          open_time: h.open_time,
          close_time: h.close_time,
        })),
      }),
    ]);
  }

  private async branchData(
    dto: SaveBranchDto,
    current?: { location_lat: number | null; location_lng: number | null },
  ) {
    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name.trim() || 'Sucursal';
    if (dto.phone !== undefined) data.phone = dto.phone.trim() || null;
    if (dto.is_active !== undefined) data.is_active = dto.is_active;
    if (dto.is_main !== undefined) data.is_main = dto.is_main;
    if (dto.location_lat !== undefined) data.location_lat = dto.location_lat;
    if (dto.location_lng !== undefined) data.location_lng = dto.location_lng;
    const moved =
      dto.location_lat !== undefined &&
      dto.location_lng !== undefined &&
      (dto.location_lat !== current?.location_lat ||
        dto.location_lng !== current?.location_lng);
    if (moved) {
      const { formatted, ...geo } = await this.geocodeFields(
        dto.location_lat,
        dto.location_lng,
      );
      Object.assign(data, geo);
      if (dto.address === undefined && formatted) data.address = formatted;
    }
    if (dto.address !== undefined) data.address = dto.address.trim() || null;
    return data;
  }

  private async unsetOtherMains(companyId: number, keepId: number) {
    await this.prisma.companyBranch.updateMany({
      where: { company_id: companyId, id: { not: keepId }, is_main: true },
      data: { is_main: false },
    });
  }

  async createBranch(userId: number, companyId: number, dto: SaveBranchDto) {
    await this.ownStore(userId, companyId);
    await this.assertNotErp(userId, companyId);
    // Las sucursales son de las empresas; una tienda de persona es un solo local (con su propia ubicación)
    if ((await this.businessCompanyId(userId)) !== companyId) {
      throw new ConflictException(
        'Las tiendas no llevan sucursales: solo las empresas. Pon la ubicación de tu tienda en "Datos".',
      );
    }
    const hasBranches =
      (await this.prisma.companyBranch.count({
        where: { company_id: companyId },
      })) > 0;
    const data = await this.branchData(dto);
    const branch = await this.prisma.companyBranch.create({
      data: {
        company_id: companyId,
        name: data.name ?? (hasBranches ? 'Sucursal' : 'Principal'),
        ...data,
        // La primera sucursal es la principal
        is_main: dto.is_main ?? !hasBranches,
        updated_at: new Date(),
      },
      select: { id: true },
    });
    if (dto.is_main || !hasBranches)
      await this.unsetOtherMains(companyId, branch.id);
    await this.saveHours(companyId, branch.id, dto.hours);
    await syncCompanyHasMultipleBranches(this.prisma, companyId);
    return {
      status: 'success',
      message: 'Sucursal creada',
      data: await this.branchOut(branch.id),
    };
  }

  async updateBranch(
    userId: number,
    companyId: number,
    branchId: number,
    dto: SaveBranchDto,
  ) {
    await this.ownStore(userId, companyId);
    await this.assertNotErp(userId, companyId);
    const current = await this.prisma.companyBranch.findUnique({
      where: { id: branchId },
      select: { company_id: true, location_lat: true, location_lng: true },
    });
    if (!current || current.company_id !== companyId)
      throw new NotFoundException('Sucursal no encontrada');
    const data = await this.branchData(dto, current);
    await this.prisma.companyBranch.update({
      where: { id: branchId },
      data: { ...data, updated_at: new Date() },
    });
    if (dto.is_main) await this.unsetOtherMains(companyId, branchId);
    await this.saveHours(companyId, branchId, dto.hours);
    return {
      status: 'success',
      message: 'Sucursal guardada',
      data: await this.branchOut(branchId),
    };
  }

  private async branchOut(branchId: number) {
    const b = await this.prisma.companyBranch.findUnique({
      where: { id: branchId },
      select: BRANCH_SELECT,
    });
    if (!b) return null;
    const { businessHours, ...rest } = b;
    return { ...rest, hours: businessHours };
  }

  /**
   * Productos (artículos) de una de mis tiendas, activos y ocultos, para administrarlos desde la app de
   * profesionales. 20 por página, los más recientes primero.
   */
  async listItems(userId: number, companyId: number, dto: MyItemsQueryDto) {
    await this.ownStore(userId, companyId);
    const page = dto.page ?? 1;
    const take = 20;
    const q = dto.q?.trim();
    const and: Prisma.CatalogItemWhereInput[] = [];
    // Sucursal: los de "todas las sucursales" y los exclusivos de esa sucursal
    if (dto.branch_id)
      and.push({ OR: [{ branch_id: null }, { branch_id: dto.branch_id }] });
    // Categoría con sus subcategorías
    if (dto.category_id) {
      and.push({
        OR: [
          { category_id: dto.category_id },
          { category: { parent_id: dto.category_id } },
        ],
      });
    }
    if (q) {
      and.push({
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      });
    }
    const where: Prisma.CatalogItemWhereInput = {
      user_id: userId,
      item_type: CatalogItemType.article,
      company_id: companyId,
      ...(and.length ? { AND: and } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.catalogItem.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * take,
        take,
        include: {
          branch: { select: { id: true, name: true, is_active: true } },
        },
      }),
      this.prisma.catalogItem.count({ where }),
    ]);
    // Existencia total por producto (para "Existencia: 5" en la lista); null = no lleva inventario
    const ids = data.map((d) => d.id);
    const [stock, settings] = ids.length
      ? await Promise.all([
          this.prisma.inventoryStock.groupBy({
            by: ['catalog_item_id'],
            where: { catalog_item_id: { in: ids } },
            _sum: { quantity: true },
          }),
          this.prisma.inventoryItemSettings.findMany({
            where: { catalog_item_id: { in: ids } },
            select: {
              catalog_item_id: true,
              track_inventory: true,
              low_stock_threshold: true,
            },
          }),
        ])
      : [[], []];
    const withStock = data.map((d) => {
      const st = stock.find((x) => x.catalog_item_id === d.id);
      const cfg = settings.find((x) => x.catalog_item_id === d.id);
      const tracked = cfg ? cfg.track_inventory : !!st;
      const total = st?._sum.quantity != null ? Number(st._sum.quantity) : 0;
      const threshold =
        cfg?.low_stock_threshold != null
          ? Number(cfg.low_stock_threshold)
          : null;
      return {
        ...d,
        stock: tracked
          ? { total, low: threshold != null ? total <= threshold : total <= 0 }
          : null,
      };
    });
    return {
      status: 'success',
      data: withStock,
      pagination: {
        page,
        limit: take,
        total,
        totalPages: Math.ceil(total / take),
      },
    };
  }

  /**
   * Pasa a esta tienda los artículos del usuario que no tienen tienda (p. ej. si ya tenía una empresa antes de crear
   * su tienda y sus artículos quedaron sueltos). En el Marketplace solo se muestran artículos de tiendas.
   */
  async adoptLooseItems(userId: number, companyId: number) {
    await this.ownStore(userId, companyId);
    const res = await this.prisma.catalogItem.updateMany({
      where: {
        user_id: userId,
        company_id: null,
        item_type: CatalogItemType.article,
      },
      data: { company_id: companyId, updated_at: new Date() },
    });
    await this.adoptLegacyCategories(userId).catch(() => undefined);
    return {
      status: 'success',
      message: 'Productos movidos a la tienda',
      data: { moved_items: res.count },
    };
  }

  /** A qué tienda y sucursal pertenece un artículo del usuario (null = sin tienda / todas las sucursales). */
  async placeItem(userId: number, itemId: number, dto: ItemPlacementDto) {
    const item = await this.prisma.catalogItem.findUnique({
      where: { id: itemId },
      select: { user_id: true, is_erp_synced: true },
    });
    if (!item) throw new NotFoundException('Artículo no encontrado');
    if (item.user_id !== userId)
      throw new ForbiddenException('Este artículo no es tuyo');
    if (item.is_erp_synced)
      throw new ConflictException(
        'Este artículo se administra desde Navik ERP',
      );

    const companyId = dto.company_id ?? null;
    const branchId = dto.branch_id ?? null;
    if (companyId != null) await this.ownStore(userId, companyId);
    if (branchId != null) {
      if (companyId == null)
        throw new BadRequestException('Para elegir sucursal indica la tienda');
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id: branchId },
        select: { company_id: true },
      });
      if (!branch || branch.company_id !== companyId) {
        throw new BadRequestException('La sucursal no pertenece a esa tienda');
      }
    }
    // Al cambiar de tienda, la categoría debe ser de la tienda destino
    let categoryId: number | undefined;
    if (dto.category_id != null) {
      if (companyId == null)
        throw new BadRequestException('Para elegir categoría indica la tienda');
      await this.assertStoreCategory(userId, companyId, dto.category_id);
      categoryId = dto.category_id;
    }
    const updated = await this.prisma.catalogItem.update({
      where: { id: itemId },
      data: {
        company_id: companyId,
        branch_id: branchId,
        ...(categoryId != null ? { category_id: categoryId } : {}),
        updated_at: new Date(),
      },
      select: {
        id: true,
        company_id: true,
        branch_id: true,
        category_id: true,
      },
    });
    return { status: 'success', data: updated };
  }

  // ───────────────────────── Categorías de productos por tienda ─────────────────────────
  // Árbol: "Artículos" (global, nivel 0) → categorías de la tienda (nivel 1) → subcategorías (nivel 2).
  // Las de servicios siguen siendo de la persona (Mis servicios). Se usa `company_id` (ya existe en la tabla).

  /** Categoría raíz global "Artículos". */
  private async articlesRoot() {
    const root = await this.prisma.catalogCategory.findFirst({
      where: { is_global: true, level: 0, name: 'Artículos' },
      select: { id: true, level: true },
    });
    if (!root)
      throw new NotFoundException('No existe la categoría global "Artículos"');
    return root;
  }

  /** La categoría debe ser la raíz "Artículos" o una categoría/subcategoría de esta tienda. */
  private async assertStoreCategory(
    userId: number,
    companyId: number,
    categoryId: number,
  ) {
    const root = await this.articlesRoot();
    if (categoryId === root.id) return;
    const cat = await this.prisma.catalogCategory.findUnique({
      where: { id: categoryId },
      select: { company_id: true, user_id: true },
    });
    if (!cat || cat.company_id !== companyId || cat.user_id !== userId) {
      throw new BadRequestException('Esa categoría no es de esta tienda');
    }
  }

  /**
   * Categorías de artículos que aún no tienen tienda (de antes): pasan a la tienda donde están sus productos.
   * Si sus productos están en varias tiendas, se copia la categoría en cada una y se reasignan los productos;
   * si no tiene productos, pasa a la primera tienda. Idempotente: solo toca las que tienen company_id vacío.
   */
  async adoptLegacyCategories(userId: number) {
    const root = await this.articlesRoot();
    const stores = await this.prisma.company.findMany({
      where: { owner_user_id: userId },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    if (stores.length === 0) return { adopted: 0 };
    const legacy = await this.prisma.catalogCategory.findMany({
      where: { user_id: userId, company_id: null, parent_id: root.id },
      select: {
        id: true,
        name: true,
        slug: true,
        level: true,
        sort_order: true,
        is_active: true,
      },
    });
    let adopted = 0;
    for (const cat of legacy) {
      const subs = await this.prisma.catalogCategory.findMany({
        where: { parent_id: cat.id, user_id: userId, company_id: null },
        select: { id: true },
      });
      const ids = [cat.id, ...subs.map((x) => x.id)];
      const usedIn = await this.prisma.catalogItem.findMany({
        where: {
          user_id: userId,
          category_id: { in: ids },
          company_id: { not: null },
        },
        select: { company_id: true },
        distinct: ['company_id'],
      });
      const storeIds = usedIn
        .map((u) => u.company_id!)
        .filter((id) => stores.some((st) => st.id === id));
      const [first, ...others] =
        storeIds.length > 0 ? storeIds : [stores[0].id];
      await this.prisma.catalogCategory.updateMany({
        where: { id: { in: ids } },
        data: { company_id: first, updated_at: new Date() },
      });
      // Usada en más de una tienda: copia por tienda (con sus subcategorías) y se mueven los productos de esa tienda
      for (const other of others) {
        const copy = await this.prisma.catalogCategory.create({
          data: {
            name: cat.name,
            slug: `${cat.slug}-t${other}`,
            parent_id: root.id,
            level: cat.level,
            sort_order: cat.sort_order,
            is_active: cat.is_active,
            user_id: userId,
            company_id: other,
          },
          select: { id: true },
        });
        await this.prisma.catalogItem.updateMany({
          where: { user_id: userId, company_id: other, category_id: cat.id },
          data: { category_id: copy.id },
        });
        for (const sub of subs) {
          const subRow = await this.prisma.catalogCategory.findUnique({
            where: { id: sub.id },
          });
          if (!subRow) continue;
          const subCopy = await this.prisma.catalogCategory.create({
            data: {
              name: subRow.name,
              slug: `${subRow.slug}-t${other}`,
              parent_id: copy.id,
              level: subRow.level,
              sort_order: subRow.sort_order,
              is_active: subRow.is_active,
              user_id: userId,
              company_id: other,
            },
            select: { id: true },
          });
          await this.prisma.catalogItem.updateMany({
            where: { user_id: userId, company_id: other, category_id: sub.id },
            data: { category_id: subCopy.id },
          });
        }
      }
      adopted++;
    }
    return { adopted };
  }

  /** Categorías (y subcategorías) de productos de una tienda, con cuántos productos tiene cada una. */
  async listCategories(userId: number, companyId: number) {
    await this.ownStore(userId, companyId);
    await this.adoptLegacyCategories(userId);
    const root = await this.articlesRoot();
    const rows = await this.prisma.catalogCategory.findMany({
      where: { company_id: companyId, user_id: userId, level: { gt: 0 } },
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        parent_id: true,
        level: true,
        is_active: true,
        is_erp_synced: true,
        _count: {
          select: { catalogItems: { where: { company_id: companyId } } },
        },
      },
    });
    const toNode = (r: (typeof rows)[number]) => ({
      id: r.id,
      name: r.name,
      parent_id: r.parent_id,
      is_active: r.is_active,
      is_erp_synced: r.is_erp_synced,
      items_count: r._count.catalogItems,
    });
    const top = rows.filter((r) => r.parent_id === root.id);
    return {
      status: 'success',
      data: {
        root_id: root.id,
        categories: top.map((t) => ({
          ...toNode(t),
          children: rows.filter((r) => r.parent_id === t.id).map(toNode),
        })),
      },
    };
  }

  private slugify(name: string) {
    return (
      name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60) || 'categoria'
    );
  }

  async createCategory(
    userId: number,
    companyId: number,
    dto: CreateStoreCategoryDto,
  ) {
    await this.ownStore(userId, companyId);
    await this.assertNotErp(userId, companyId);
    const root = await this.articlesRoot();
    const name = dto.name.trim();
    if (!name)
      throw new BadRequestException('Escribe el nombre de la categoría');
    let parentId = root.id;
    let level = root.level + 1;
    if (dto.parent_id != null && dto.parent_id !== root.id) {
      const parent = await this.prisma.catalogCategory.findUnique({
        where: { id: dto.parent_id },
        select: {
          id: true,
          company_id: true,
          user_id: true,
          parent_id: true,
          level: true,
        },
      });
      if (
        !parent ||
        parent.company_id !== companyId ||
        parent.user_id !== userId
      ) {
        throw new BadRequestException(
          'La categoría padre no es de esta tienda',
        );
      }
      // Solo dos niveles: categoría → subcategoría
      if (parent.parent_id !== root.id)
        throw new BadRequestException(
          'Solo se permiten subcategorías de un nivel',
        );
      parentId = parent.id;
      level = parent.level + 1;
    }
    const created = await this.prisma.catalogCategory.create({
      data: {
        name,
        slug: `${this.slugify(name)}-t${companyId}-${Date.now().toString(36)}`,
        parent_id: parentId,
        level,
        user_id: userId,
        company_id: companyId,
        is_active: true,
      },
      select: {
        id: true,
        name: true,
        parent_id: true,
        level: true,
        is_active: true,
      },
    });
    return { status: 'success', message: 'Categoría creada', data: created };
  }

  async updateCategory(
    userId: number,
    companyId: number,
    categoryId: number,
    dto: UpdateStoreCategoryDto,
  ) {
    await this.ownStore(userId, companyId);
    await this.assertNotErp(userId, companyId);
    const cat = await this.prisma.catalogCategory.findUnique({
      where: { id: categoryId },
      select: { company_id: true, user_id: true },
    });
    if (!cat || cat.company_id !== companyId || cat.user_id !== userId) {
      throw new NotFoundException('Categoría no encontrada en esta tienda');
    }
    const data: Prisma.CatalogCategoryUpdateInput = { updated_at: new Date() };
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name)
        throw new BadRequestException('Escribe el nombre de la categoría');
      data.name = name;
    }
    if (dto.is_active !== undefined) data.is_active = dto.is_active;
    const updated = await this.prisma.catalogCategory.update({
      where: { id: categoryId },
      data,
      select: {
        id: true,
        name: true,
        parent_id: true,
        level: true,
        is_active: true,
      },
    });
    return { status: 'success', message: 'Categoría guardada', data: updated };
  }

  /**
   * Elimina una categoría (de una tienda o, con companyId null, una de servicios de la persona). Nunca borra
   * productos: quedan "Sin categoría" (en la raíz) o se mueven a otra categoría del mismo ámbito. Las subcategorías
   * se eliminan (sus productos siguen la misma regla) o suben a categorías principales. Promociones y cupones de las
   * categorías borradas pasan a la categoría destino; si los productos quedan sin categoría y hay promociones o
   * cupones, se pide resolverlos primero (si no, dejarían de aplicar sin aviso).
   */
  async removeCategory(
    userId: number,
    companyId: number | null,
    categoryId: number,
    dto: DeleteCategoryDto,
  ) {
    const cat = await this.prisma.catalogCategory.findUnique({
      where: { id: categoryId },
      select: {
        id: true,
        company_id: true,
        user_id: true,
        parent_id: true,
        level: true,
        is_erp_synced: true,
        is_global: true,
      },
    });
    if (
      !cat ||
      cat.is_global ||
      cat.user_id !== userId ||
      cat.company_id !== companyId ||
      cat.level < 1
    ) {
      throw new NotFoundException('Categoría no encontrada');
    }
    if (cat.is_erp_synced)
      throw new ConflictException(
        'Esta categoría se administra desde Navik ERP',
      );

    // Raíz del árbol (Artículos o Servicios): "Sin categoría"
    let rootId = cat.parent_id!;
    for (let guard = 0; guard < 5; guard++) {
      const p = await this.prisma.catalogCategory.findUnique({
        where: { id: rootId },
        select: { id: true, parent_id: true, level: true },
      });
      if (!p || p.level === 0 || p.parent_id == null) break;
      rootId = p.parent_id;
    }

    const children = await this.prisma.catalogCategory.findMany({
      where: { parent_id: cat.id },
      select: { id: true },
    });
    const promote = dto.subcategories === 'promote';
    const deletedIds = [cat.id, ...(promote ? [] : children.map((c) => c.id))];

    let target = rootId;
    if (dto.products === 'move') {
      if (dto.target_category_id == null)
        throw new BadRequestException(
          'Elige a qué categoría mover los productos',
        );
      if (deletedIds.includes(dto.target_category_id)) {
        throw new BadRequestException(
          'No puedes mover los productos a una categoría que también se elimina',
        );
      }
      const t = await this.prisma.catalogCategory.findUnique({
        where: { id: dto.target_category_id },
        select: { id: true, user_id: true, company_id: true },
      });
      if (
        dto.target_category_id !== rootId &&
        (!t || t.user_id !== userId || t.company_id !== companyId)
      ) {
        throw new BadRequestException(
          'La categoría destino no es de este catálogo',
        );
      }
      target = dto.target_category_id;
    }

    const [promos, coupons] = await Promise.all([
      this.prisma.catalogPromotion.count({
        where: { category_id: { in: deletedIds } },
      }),
      this.prisma.catalogCoupon.count({
        where: { category_id: { in: deletedIds } },
      }),
    ]);
    if (promos + coupons > 0 && target === rootId) {
      throw new ConflictException(
        'Esta categoría tiene promociones o cupones. Mueve sus productos a otra categoría (se llevan las promociones) o quítalas primero.',
      );
    }

    const ops: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.catalogItem.updateMany({
        where: { category_id: { in: deletedIds } },
        data: { category_id: target, updated_at: new Date() },
      }),
      this.prisma.catalogPromotion.updateMany({
        where: { category_id: { in: deletedIds } },
        data: { category_id: target },
      }),
      this.prisma.catalogCoupon.updateMany({
        where: { category_id: { in: deletedIds } },
        data: { category_id: target },
      }),
    ];
    if (promote) {
      ops.push(
        this.prisma.catalogCategory.updateMany({
          where: { parent_id: cat.id },
          data: { parent_id: rootId, level: 1, updated_at: new Date() },
        }),
      );
    } else {
      ops.push(
        this.prisma.catalogCategory.deleteMany({
          where: { parent_id: cat.id },
        }),
      );
    }
    ops.push(this.prisma.catalogCategory.delete({ where: { id: cat.id } }));
    const results = await this.prisma.$transaction(ops);
    const moved = results[0] as { count: number };
    return {
      status: 'success',
      message: 'Categoría eliminada',
      data: {
        moved_items: moved.count,
        deleted_categories: deletedIds.length,
        promoted_subcategories: promote ? children.length : 0,
        moved_to: target === rootId ? null : target,
      },
    };
  }

  /** Eliminar una categoría de productos de una de mis tiendas. */
  async deleteCategory(
    userId: number,
    companyId: number,
    categoryId: number,
    dto: DeleteCategoryDto,
  ) {
    await this.ownStore(userId, companyId);
    await this.assertNotErp(userId, companyId);
    return this.removeCategory(userId, companyId, categoryId, dto);
  }

  /** Eliminar una categoría de servicios de la persona (Mis servicios). */
  async deleteServiceCategory(
    userId: number,
    categoryId: number,
    dto: DeleteCategoryDto,
  ) {
    return this.removeCategory(userId, null, categoryId, dto);
  }

  // ───────────────────────── Eliminar tienda ─────────────────────────

  private storeDisplayName(c: {
    trade_name: string | null;
    legal_name: string;
  }) {
    return c.trade_name?.trim() || c.legal_name;
  }

  /**
   * Lo que se borraría al eliminar la tienda, y si tiene historial que NO se debe perder (ventas registradas con la
   * tienda o cupones ya usados): en ese caso no se elimina; se ofrece desactivarla.
   */
  async deletePreview(userId: number, companyId: number) {
    await this.ownStore(userId, companyId);
    const items = await this.prisma.catalogItem.findMany({
      where: { company_id: companyId },
      select: { id: true },
    });
    const itemIds = items.map((i) => i.id);
    const [
      categories,
      promotions,
      coupons,
      branches,
      sales,
      redemptions,
      company,
      erpId,
      businessId,
    ] = await Promise.all([
      this.prisma.catalogCategory.count({ where: { company_id: companyId } }),
      this.prisma.catalogPromotion.count({
        where: {
          OR: [
            { company_id: companyId },
            ...(itemIds.length ? [{ catalog_item_id: { in: itemIds } }] : []),
          ],
        },
      }),
      this.prisma.catalogCoupon.count({
        where: {
          OR: [
            { company_id: companyId },
            ...(itemIds.length ? [{ catalog_item_id: { in: itemIds } }] : []),
          ],
        },
      }),
      this.prisma.companyBranch.count({ where: { company_id: companyId } }),
      this.prisma.sale.count({ where: { company_id: companyId } }),
      this.prisma.catalogCouponRedemption.count({
        where: {
          coupon: {
            OR: [
              { company_id: companyId },
              ...(itemIds.length ? [{ catalog_item_id: { in: itemIds } }] : []),
            ],
          },
        },
      }),
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: { trade_name: true, legal_name: true },
      }),
      this.erpCompanyId(userId),
      this.businessCompanyId(userId),
    ]);
    const blockedBy =
      companyId === erpId
        ? 'erp'
        : companyId === businessId
          ? 'business'
          : sales + redemptions > 0
            ? 'history'
            : null;
    return {
      status: 'success',
      data: {
        name: company ? this.storeDisplayName(company) : '',
        items: itemIds.length,
        categories,
        promotions,
        coupons,
        branches,
        sales,
        coupon_redemptions: redemptions,
        can_delete: blockedBy == null,
        blocked_by: blockedBy,
      },
    };
  }

  /** Ruta dentro de Supabase Storage a partir de la URL pública (solo imágenes de nuestro storage). */
  private storagePath(url?: string | null) {
    const m = url?.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
    return m
      ? { bucket: m[1], path: decodeURIComponent(m[2].split('?')[0]) }
      : null;
  }

  /**
   * Elimina la tienda y todo lo suyo: productos, categorías y subcategorías, promociones y cupones, sucursales y
   * horarios (y después sus imágenes del storage). Las citas y líneas de venta que mencionaban sus productos conservan
   * su copia (nombre y precio) y solo pierden el enlace. Con historial de ventas o cupones usados no se elimina.
   */
  async deleteStore(userId: number, companyId: number, dto: DeleteStoreDto) {
    const preview = (await this.deletePreview(userId, companyId)).data;
    if (preview.blocked_by === 'erp')
      throw new ConflictException('Esta tienda se administra desde Navik ERP');
    if (preview.blocked_by === 'business') {
      throw new ConflictException(
        'Es la empresa principal de tu cuenta: no se elimina desde aquí',
      );
    }
    if (preview.blocked_by === 'history') {
      throw new ConflictException(
        'Esta tienda tiene ventas o cupones usados registrados. Para no perder ese historial, desactívala en lugar de eliminarla.',
      );
    }
    if (
      dto.confirm_name.trim().toLowerCase() !==
      preview.name.trim().toLowerCase()
    ) {
      throw new BadRequestException(
        'Escribe el nombre de la tienda exactamente para confirmar',
      );
    }

    const [store, items] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: { logo_url: true },
      }),
      this.prisma.catalogItem.findMany({
        where: { company_id: companyId },
        select: { id: true, main_image_url: true, gallery_images: true },
      }),
    ]);
    const itemIds = items.map((i) => i.id);
    const byItem = itemIds.length ? [{ catalog_item_id: { in: itemIds } }] : [];
    const storeCats = await this.prisma.catalogCategory.findMany({
      where: { company_id: companyId },
      select: { id: true },
    });
    const catIds = storeCats.map((c) => c.id);
    const root = catIds.length ? await this.articlesRoot() : null;

    const byCategory = catIds.length ? [{ category_id: { in: catIds } }] : [];
    const results = await this.prisma.$transaction([
      this.prisma.catalogPromotion.deleteMany({
        where: { OR: [{ company_id: companyId }, ...byItem, ...byCategory] },
      }),
      this.prisma.catalogCoupon.deleteMany({
        where: { OR: [{ company_id: companyId }, ...byItem, ...byCategory] },
      }),
      this.prisma.catalogItem.deleteMany({ where: { company_id: companyId } }),
      // Por si un producto de otra tienda quedó con una de estas categorías: pasa a "Sin categoría"
      this.prisma.catalogItem.updateMany({
        where: { category_id: { in: catIds } },
        data: { category_id: root?.id ?? undefined },
      }),
      this.prisma.catalogCategory.updateMany({
        where: { company_id: companyId },
        data: { parent_id: null },
      }),
      this.prisma.catalogCategory.deleteMany({
        where: { company_id: companyId },
      }),
      // Sucursales, horarios y membresías se borran en cascada con la empresa
      this.prisma.company.delete({ where: { id: companyId } }),
    ]);
    await syncUserHasMultipleCompanies(this.prisma, userId).catch(
      () => undefined,
    );

    // Imágenes en el storage (después de borrar los datos; si alguna falla, no se revierte nada)
    const files = [
      store?.logo_url,
      ...items.flatMap((i) => [
        i.main_image_url,
        ...(Array.isArray(i.gallery_images)
          ? (i.gallery_images as unknown[]).map((g) =>
              typeof g === 'string' ? g : null,
            )
          : []),
      ]),
    ]
      .map((u) => this.storagePath(u))
      .filter((f): f is { bucket: string; path: string } => !!f);
    let imagesDeleted = 0;
    for (const f of files) {
      if (await this.storage.deleteImage(f.path, f.bucket).catch(() => false))
        imagesDeleted++;
    }

    return {
      status: 'success',
      message: 'Tienda eliminada',
      data: {
        promotions: (results[0] as { count: number }).count,
        coupons: (results[1] as { count: number }).count,
        items: (results[2] as { count: number }).count,
        categories: (results[5] as { count: number }).count,
        branches: preview.branches,
        images: imagesDeleted,
      },
    };
  }
}
