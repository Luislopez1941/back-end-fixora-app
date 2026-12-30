import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import axios, { AxiosError } from 'axios';
import { PrismaService } from '../../prisma/prisma.service';
import { ConnectErpDto } from './dto/connect-erp.dto';

type ErpConnectionRow = Prisma.ErpConnectionGetPayload<{}>;

export interface ErpCategory {
  id: number;
  title: string;
  description?: string | null;
  image?: string | null;
  level?: number;
  parentId?: number | null;
}

export interface ErpCompany {
  id: number;
  name: string;
  businessName?: string;
  logo?: string | null;
  branches: Array<{ id: number; name: string; address?: string | null }>;
}

export interface SyncResult {
  categoriesCreated: number;
  categoriesUpdated: number;
  categoriesDeactivated: number;
  itemsCreated: number;
  itemsUpdated: number;
  itemsDeactivated: number;
}

/** Slug sin acentos ni símbolos, para las categorías que vienen del ERP. */
function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200);
}

/** Lee el payload de un JWT sin verificar la firma (el token lo acaba de emitir el ERP en esta misma llamada). */
function decodeJwtPayload(token: string): any {
  try {
    const part = token.split('.')[1];
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

@Injectable()
export class ErpIntegrationService {
  private readonly logger = new Logger(ErpIntegrationService.name);
  private readonly erpBaseUrl: string;
  private readonly erpApiKey: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.erpBaseUrl = (this.configService.get<string>('ERP_BASE_URL') ?? '').replace(/\/+$/, '');
    this.erpApiKey = this.configService.get<string>('ERP_INTEGRATION_KEY') ?? '';
  }

  private assertConfigured() {
    if (!this.erpBaseUrl || !this.erpApiKey) {
      throw new BadRequestException('La integración con Fixora ERP no está configurada (ERP_BASE_URL / ERP_INTEGRATION_KEY)');
    }
  }

  /** Headers de las llamadas a /integration del ERP: su llave + el cliente, para que el ERP elija la base correcta. */
  private erpHeaders(erpClientUserId: number) {
    return {
      'x-integration-key': this.erpApiKey,
      ...(erpClientUserId ? { 'x-client-user-id': String(erpClientUserId) } : {}),
    };
  }

  private async erpGet<T>(path: string, erpClientUserId: number, params?: Record<string, any>): Promise<T> {
    try {
      const response = await axios.get(`${this.erpBaseUrl}${path}`, {
        headers: this.erpHeaders(erpClientUserId),
        params,
        timeout: 30_000,
      });
      return response.data as T;
    } catch (error) {
      const err = error as AxiosError<any>;
      const detail = err.response?.data?.message ?? err.message;
      this.logger.error(`[ERP] GET ${path} falló: ${detail}`);
      throw new BadRequestException(`Fixora ERP respondió con error: ${detail}`);
    }
  }

  // ───────────────────────── Vincular ─────────────────────────

  async connect(userId: number, dto: ConnectErpDto) {
    this.assertConfigured();

    // 1. Validar las credenciales en el ERP. La contraseña solo se usa aquí.
    let login: any;
    try {
      const response = await axios.post(
        `${this.erpBaseUrl}/auth/login`,
        { email: dto.email, password: dto.password },
        { timeout: 30_000 },
      );
      login = response.data;
    } catch (error) {
      const err = error as AxiosError<any>;
      throw new BadRequestException(err.response?.data?.message ?? 'No se pudo contactar a Fixora ERP');
    }

    if (login?.status !== 'success' || !login?.data?.token) {
      const reasons: Record<string, string> = {
        pending_setup: 'Tu ERP todavía se está configurando. Intenta en unos minutos.',
        license_required: 'Tu ERP necesita una licencia activa antes de vincularlo.',
      };
      throw new BadRequestException(reasons[login?.status] ?? login?.message ?? 'Correo o contraseña incorrectos');
    }

    const payload = decodeJwtPayload(login.data.token) ?? {};
    // Solo el dueño (nivel de rol ≤ 1) puede publicar el catálogo de su empresa en la app
    if (typeof payload.roleLevel === 'number' && payload.roleLevel > 1) {
      throw new BadRequestException('Solo el dueño de la empresa en Fixora ERP puede vincularla');
    }
    const erpClientUserId = Number(payload.clientUserId ?? 0);
    const allowedCompanyIds: number[] = Array.isArray(payload.companyIds) ? payload.companyIds.map(Number) : [];

    // 2. Empresas del cliente en el ERP, limitadas a las del usuario que inició sesión
    const companies = (await this.erpGet<ErpCompany[]>('/integration/companies', erpClientUserId)).filter(
      (c) => allowedCompanyIds.length === 0 || allowedCompanyIds.includes(c.id),
    );
    if (companies.length === 0) {
      throw new BadRequestException('Tu usuario del ERP no tiene empresas activas');
    }

    const erpCompany =
      dto.erpCompanyId !== undefined
        ? companies.find((c) => c.id === dto.erpCompanyId)
        : companies.length === 1
          ? companies[0]
          : undefined;

    if (!erpCompany) {
      if (dto.erpCompanyId !== undefined) throw new BadRequestException('Esa empresa no pertenece a tu usuario del ERP');
      return { status: 'choose_company', message: 'Elige la empresa del ERP que quieres vincular', data: { companies } };
    }

    let erpBranch: ErpCompany['branches'][number] | undefined;
    if (dto.erpBranchId !== undefined) {
      erpBranch = erpCompany.branches.find((b) => b.id === dto.erpBranchId);
      if (!erpBranch) throw new BadRequestException('Esa sucursal no pertenece a la empresa elegida');
    }

    // 3. Empresa de la app (opcional): debe ser del usuario o donde sea owner/admin
    const companyId = await this.resolveAppCompany(userId, dto.companyId);

    const data = {
      company_id: companyId,
      erp_client_user_id: erpClientUserId,
      erp_company_id: erpCompany.id,
      erp_company_name: erpCompany.name,
      erp_branch_id: erpBranch?.id ?? null,
      erp_branch_name: erpBranch?.name ?? null,
      erp_email: dto.email.trim().toLowerCase(),
      is_active: true,
      last_sync_error: null,
    };

    const existing = await this.prisma.erpConnection.findUnique({ where: { user_id: userId } });
    if (existing && existing.erp_company_id !== erpCompany.id) {
      // Cambió de empresa del ERP: lo sincronizado de la empresa anterior ya no se actualizará; se desactiva
      await this.deactivateSynced(userId, existing.erp_company_id);
    }

    const connection = await this.prisma.erpConnection.upsert({
      where: { user_id: userId },
      create: { user_id: userId, ...data },
      update: data,
    });

    return { status: 'success', message: 'Cuenta vinculada con Fixora ERP', data: connection };
  }

  private async resolveAppCompany(userId: number, companyId?: number): Promise<number | null> {
    const owned = await this.prisma.company.findMany({
      where: {
        is_active: true,
        OR: [
          { owner_user_id: userId },
          { memberships: { some: { user_id: userId, is_active: true, role: { in: ['owner', 'admin'] } } } },
        ],
      },
      select: { id: true },
    });
    const ownedIds = owned.map((c) => c.id);

    if (companyId !== undefined) {
      if (!ownedIds.includes(companyId)) throw new BadRequestException('Esa empresa de la app no es tuya');
      return companyId;
    }
    return ownedIds.length === 1 ? ownedIds[0] : null;
  }

  async getConnection(userId: number) {
    const connection = await this.prisma.erpConnection.findUnique({ where: { user_id: userId } });
    return { status: 'success', data: connection };
  }

  async disconnect(userId: number) {
    const connection = await this.prisma.erpConnection.findUnique({ where: { user_id: userId } });
    if (!connection) throw new NotFoundException('No hay una cuenta de Fixora ERP vinculada');
    await this.prisma.erpConnection.delete({ where: { user_id: userId } });
    return { status: 'success', message: 'Cuenta desvinculada. Tu catálogo se queda como está.' };
  }

  // ───────────────────────── Sincronizar ERP → app ─────────────────────────

  async syncForUser(userId: number) {
    this.assertConfigured();
    const connection = await this.prisma.erpConnection.findUnique({ where: { user_id: userId } });
    if (!connection || !connection.is_active) {
      throw new NotFoundException('Primero vincula tu cuenta con Fixora ERP');
    }

    try {
      const result = await this.syncCatalog(connection);
      await this.prisma.erpConnection.update({
        where: { id: connection.id },
        data: { last_synced_at: new Date(), last_sync_result: result as any, last_sync_error: null },
      });
      return { status: 'success', message: 'Catálogo sincronizado con Fixora ERP', data: result };
    } catch (error: any) {
      await this.prisma.erpConnection.update({
        where: { id: connection.id },
        data: { last_sync_error: String(error?.message ?? error).slice(0, 2000) },
      });
      throw error;
    }
  }

  /**
   * Trae categorías y productos publicados (appPublished) de la empresa del ERP y los guarda como catálogo del usuario.
   * Todo se busca por (usuario, empresa del ERP, id del ERP): los ids del ERP se repiten entre clientes, porque cada
   * cliente tiene su propia base de datos.
   */
  private async syncCatalog(conn: ErpConnectionRow): Promise<SyncResult> {
    const result: SyncResult = {
      categoriesCreated: 0,
      categoriesUpdated: 0,
      categoriesDeactivated: 0,
      itemsCreated: 0,
      itemsUpdated: 0,
      itemsDeactivated: 0,
    };
    const params = conn.erp_branch_id ? { branchId: conn.erp_branch_id } : undefined;
    const scope = { user_id: conn.user_id, erp_company_id: conn.erp_company_id };
    const now = new Date();

    // 1. Categorías
    const categories = await this.erpGet<ErpCategory[]>(
      `/integration/categories/${conn.erp_company_id}`,
      conn.erp_client_user_id,
      params,
    );
    const erpById = new Map(categories.map((c) => [c.id, c]));
    // Nivel en la app: 0 = raíz. Se calcula del árbol (en el ERP el nivel empieza en 1 y puede faltar el padre).
    const depthOf = (cat: ErpCategory, guard = 0): number => {
      const parent = cat.parentId ? erpById.get(cat.parentId) : undefined;
      return parent && guard < 20 ? depthOf(parent, guard + 1) + 1 : 0;
    };

    const appIdByErpId = new Map<number, number>();
    // Las categorías ya sincronizadas se leen en UNA consulta (antes: una por categoría, N+1)
    const existingCategories = await this.prisma.catalogCategory.findMany({
      where: { ...scope, erp_category_id: { in: categories.map((c) => c.id) } },
      select: { id: true, erp_category_id: true },
    });
    const existingCategoryByErpId = new Map(existingCategories.map((c) => [c.erp_category_id, c]));
    for (const cat of [...categories].sort((a, b) => depthOf(a) - depthOf(b))) {
      const level = depthOf(cat);
      const parentAppId = cat.parentId ? (appIdByErpId.get(cat.parentId) ?? null) : null;
      const existing = existingCategoryByErpId.get(cat.id);
      const data = {
        name: cat.title,
        description: cat.description ?? null,
        image_url: cat.image ?? null,
        parent_id: parentAppId,
        level,
        company_id: conn.company_id,
        is_active: true,
        erp_branch_id: conn.erp_branch_id,
        is_erp_synced: true,
        erp_synced_at: now,
        updated_at: now,
      };

      if (existing) {
        await this.prisma.catalogCategory.update({ where: { id: existing.id }, data });
        appIdByErpId.set(cat.id, existing.id);
        result.categoriesUpdated++;
      } else {
        const created = await this.prisma.catalogCategory.create({
          data: {
            ...data,
            user_id: conn.user_id,
            slug: `erp-${conn.erp_company_id}-${cat.id}-${slugify(cat.title) || 'categoria'}`,
            erp_company_id: conn.erp_company_id,
            erp_category_id: cat.id,
          },
          select: { id: true },
        });
        appIdByErpId.set(cat.id, created.id);
        result.categoriesCreated++;
      }
    }

    // 2. Productos y servicios
    const items = await this.erpGet<any[]>(`/integration/items/${conn.erp_company_id}`, conn.erp_client_user_id, params);
    let fallbackCategoryId: number | null = null;
    // Los ítems ya sincronizados se leen en UNA consulta (antes: una por ítem, N+1)
    const existingItems = await this.prisma.catalogItem.findMany({
      where: { ...scope, erp_item_id: { in: items.map((i) => i.erpItemId).filter((id) => id != null) } },
      select: { id: true, erp_item_id: true },
    });
    const existingItemByErpId = new Map(existingItems.map((i) => [i.erp_item_id, i]));

    for (const item of items) {
      let categoryId = item.erpCategoryId ? appIdByErpId.get(item.erpCategoryId) : undefined;
      if (!categoryId) {
        fallbackCategoryId ??= await this.ensureFallbackCategory(conn);
        categoryId = fallbackCategoryId;
      }

      const priceRanges: Array<{ minQuantity: number; price: any }> = item.priceRanges ?? [];
      const basePrice = priceRanges.length
        ? [...priceRanges].sort((a, b) => Number(a.minQuantity) - Number(b.minQuantity))[0].price
        : null;
      const images: string[] = Array.isArray(item.images) ? item.images : [];

      const data = {
        title: item.name,
        description: item.description ?? null,
        item_type: item.type === 'SERVICE' ? ('service' as const) : ('article' as const),
        category_id: categoryId,
        company_id: conn.company_id,
        main_image_url: images[0] ?? null,
        gallery_images: images,
        base_price: basePrice !== null ? new Prisma.Decimal(basePrice) : null,
        has_variable_price: priceRanges.length > 1 || (item.variations?.length ?? 0) > 0,
        // Lo que la app no tiene como columna se guarda aparte, sin pisar otros datos del ítem
        template_data: {
          erp: {
            code: item.code ?? null,
            barcode: item.barcode ?? null,
            appAllowSales: item.appAllowSales,
            appAllowReservations: item.appAllowReservations,
            includesIVA: item.includesIVA,
            discountPercent: item.discountPercent,
            priceRanges,
            variations: item.variations ?? [],
            units: item.units ?? [],
            branchIds: item.erpBranchIds ?? [],
          },
        },
        is_active: true,
        erp_branch_id: conn.erp_branch_id,
        erp_category_id: item.erpCategoryId ?? null,
        is_erp_synced: true,
        erp_synced_at: now,
        updated_at: now,
      };

      const existing = existingItemByErpId.get(item.erpItemId);

      if (existing) {
        await this.prisma.catalogItem.update({ where: { id: existing.id }, data });
        result.itemsUpdated++;
      } else {
        await this.prisma.catalogItem.create({
          data: {
            ...data,
            user_id: conn.user_id,
            currency: 'MXN',
            erp_company_id: conn.erp_company_id,
            erp_item_id: item.erpItemId,
          },
        });
        result.itemsCreated++;
      }
    }

    // 3. Lo que ya no está publicado en el ERP se desactiva (no se borra: puede tener citas o ventas)
    const erpItemIds = items.map((i) => i.erpItemId);
    const deactivatedItems = await this.prisma.catalogItem.updateMany({
      where: { ...scope, is_erp_synced: true, is_active: true, erp_item_id: { notIn: erpItemIds } },
      data: { is_active: false, updated_at: now },
    });
    result.itemsDeactivated = deactivatedItems.count;

    const keepCategoryIds = [...appIdByErpId.values()];
    if (fallbackCategoryId) keepCategoryIds.push(fallbackCategoryId);
    const deactivatedCategories = await this.prisma.catalogCategory.updateMany({
      where: { ...scope, is_erp_synced: true, is_active: true, id: { notIn: keepCategoryIds } },
      data: { is_active: false, updated_at: now },
    });
    result.categoriesDeactivated = deactivatedCategories.count;

    return result;
  }

  /** Categoría "Otros (ERP)" para productos del ERP sin categoría publicada. */
  private async ensureFallbackCategory(conn: ErpConnectionRow): Promise<number> {
    const slug = `erp-${conn.erp_company_id}-sin-categoria`;
    const existing = await this.prisma.catalogCategory.findFirst({
      where: { user_id: conn.user_id, erp_company_id: conn.erp_company_id, slug },
      select: { id: true },
    });
    if (existing) {
      await this.prisma.catalogCategory.update({ where: { id: existing.id }, data: { is_active: true } });
      return existing.id;
    }
    const created = await this.prisma.catalogCategory.create({
      data: {
        user_id: conn.user_id,
        company_id: conn.company_id,
        name: 'Otros',
        slug,
        level: 0,
        erp_company_id: conn.erp_company_id,
        is_erp_synced: true,
        erp_synced_at: new Date(),
      },
      select: { id: true },
    });
    return created.id;
  }

  /** Al cambiar de empresa del ERP, lo que venía de la anterior se desactiva. */
  private async deactivateSynced(userId: number, erpCompanyId: number) {
    const scope = { user_id: userId, erp_company_id: erpCompanyId, is_erp_synced: true };
    await Promise.all([
      this.prisma.catalogItem.updateMany({ where: scope, data: { is_active: false } }),
      this.prisma.catalogCategory.updateMany({ where: scope, data: { is_active: false } }),
    ]);
  }
}
