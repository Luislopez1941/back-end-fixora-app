import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncOutboxService } from '../sync-outbox/sync-outbox.service';
import {
  CreateCouponDto,
  CreatePromotionDto,
  UpdateCouponDto,
  UpdatePromotionDto,
} from './dto/promotion.dto';
import { pointsRedemption } from '../loyalty-program/loyalty-engine.service';
import {
  applyDiscountSteps,
  appliesToItem,
  bestDiscount,
  computeDiscountCents,
  fromCents,
  isActiveNow,
  toCents,
} from './pricing';
import { AppCacheService } from '../../common/cache/app-cache.service';

export type FundedBy = 'professional' | 'ally' | 'platform';

/** Un descuento aplicado (promoción, cupón o puntos) dentro de la reserva. */
export type DiscountComponent = {
  source: 'promotion' | 'coupon' | 'points';
  id: number | null;
  name: string;
  code: string | null;
  discount_type: 'percentage' | 'fixed_amount' | 'points';
  discount_value: number;
  amount_cents: number;
  funded_by: FundedBy;
  ally_name: string | null;
};

/** Reglas del profesional (tabla discount_settings); sin fila = no se acumulan. */
export type DiscountSettingsValue = {
  allow_promotion_with_coupon: boolean;
  allow_points_with_discounts: boolean;
  max_discount_percent: number | null;
};

export const DEFAULT_DISCOUNT_SETTINGS: DiscountSettingsValue = {
  allow_promotion_with_coupon: false,
  allow_points_with_discounts: false,
  max_discount_percent: null,
};

/** Lo que se lee ANTES de la transacción de la reserva (tablas nuevas: si aún no existen, valores por defecto). */
export type DiscountContext = {
  settings: DiscountSettingsValue;
  meta: Map<string, { funded_by: FundedBy; ally_name: string | null }>;
  /** Canje de puntos del cliente con este profesional (si lo pidió) */
  loyalty?: {
    balance: number;
    point_value_cents: number;
    min_points_to_redeem: number;
    max_redeem_percent: number | null;
  };
};

/** Descuento resuelto para una reserva (se guarda en reservations.payment_snapshot.discount). */
export type ReservationDiscount = {
  /** Detalle por descuento aplicado (orden: promoción → cupón → puntos) */
  components?: DiscountComponent[];
  /** Quién paga el primer descuento (compatibilidad); el detalle va en components */
  funded_by?: FundedBy;
  source: 'promotion' | 'coupon' | 'points';
  promotion_id: number | null;
  coupon_id: number | null;
  name: string;
  code: string | null;
  discount_type: 'percentage' | 'fixed_amount';
  discount_value: number;
  original_cents: number;
  amount_cents: number;
  final_cents: number;
  /** Puntos de fidelidad canjeados en esta reserva (se descuentan del monedero del cliente) */
  points_used?: number;
};

type Tx = Prisma.TransactionClient;

/**
 * Promociones (descuento automático) y cupones (código) de cada profesional. Reglas:
 * - No se acumulan: con cupón válido se usa el cupón; si no, la promoción vigente más favorable.
 * - Solo al servicio (no a materiales), nunca con cortesía, precio variable o sin servicio; precio final ≥ 0.
 * - Usos: incremento condicional dentro de la transacción de la reserva (no se pasa del límite con reservas a la vez).
 */
@Injectable()
export class PromotionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly outbox?: SyncOutboxService,
    @Optional() private readonly cache?: AppCacheService,
  ) {
    // Promociones vigentes de un profesional (las ve cada cliente en su perfil y al reservar):
    // 60 s en caché, y se borran al crear, editar o quitar una promoción
    if (this.cache) {
      this.cache.cacheMethod(
        this,
        'listActivePromotions',
        (id) => `promos:active:${id}`,
        60,
        (v) => v != null,
      );
      for (const m of [
        'createPromotion',
        'updatePromotion',
        'deletePromotion',
      ]) {
        this.cache.invalidateAfter(this, m, (userId) => [
          `promos:active:${userId}`,
        ]);
      }
    }
  }

  // ───────────────────────── Promociones (dueño) ─────────────────────────

  private async assertItemsOwned(
    userId: number,
    dto: { category_id?: number | null; catalog_item_id?: number | null },
  ) {
    if (dto.catalog_item_id) {
      const item = await this.prisma.catalogItem.findUnique({
        where: { id: dto.catalog_item_id },
        select: { user_id: true },
      });
      if (!item || item.user_id !== userId)
        throw new BadRequestException('El servicio no es tuyo o no existe');
    }
    if (dto.category_id) {
      const cat = await this.prisma.catalogCategory.findUnique({
        where: { id: dto.category_id },
        select: { user_id: true },
      });
      if (!cat || cat.user_id !== userId)
        throw new BadRequestException('La categoría no es tuya o no existe');
    }
  }

  private scopeFields(dto: {
    scope?: string;
    category_id?: number | null;
    catalog_item_id?: number | null;
  }) {
    if (dto.scope === 'item' && !dto.catalog_item_id)
      throw new BadRequestException('Elige el servicio de la promoción');
    if (dto.scope === 'category' && !dto.category_id)
      throw new BadRequestException('Elige la categoría de la promoción');
    return {
      category_id: dto.scope === 'category' ? (dto.category_id ?? null) : null,
      catalog_item_id:
        dto.scope === 'item' ? (dto.catalog_item_id ?? null) : null,
    };
  }

  private checkDiscount(type?: string, value?: number) {
    if (type === 'percentage' && value != null && value > 100)
      throw new BadRequestException('El porcentaje no puede pasar de 100');
  }

  async listMyPromotions(userId: number) {
    const rows = await this.prisma.catalogPromotion.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      include: {
        catalogItem: { select: { id: true, title: true } },
        category: { select: { id: true, name: true } },
      },
    });
    const meta = await this.loadMeta([
      { type: 'promotion', ids: rows.map((r) => r.id) },
    ]);
    return {
      status: 'success',
      data: rows.map((r) => ({
        ...r,
        ...(meta.get(`promotion:${r.id}`) ?? {
          funded_by: 'professional',
          ally_name: null,
        }),
      })),
    };
  }

  async createPromotion(userId: number, dto: CreatePromotionDto) {
    this.checkDiscount(dto.discount_type, dto.discount_value);
    await this.assertItemsOwned(userId, dto);
    const row = await this.prisma.catalogPromotion.create({
      data: {
        user_id: userId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        scope: dto.scope,
        ...this.scopeFields(dto),
        discount_type: dto.discount_type,
        discount_value: dto.discount_value,
        starts_at: dto.starts_at ? new Date(dto.starts_at) : null,
        ends_at: dto.ends_at ? new Date(dto.ends_at) : null,
        is_active: dto.is_active ?? true,
        max_uses: dto.max_uses ?? null,
      },
    });
    await this.saveMeta('promotion', row.id, dto.funded_by, dto.ally_name);
    await this.outbox?.enqueue({
      entity: 'promotion',
      operation: 'create',
      localId: row.id,
      ownerUserId: userId,
      payload: row,
    });
    return { status: 'success', data: row };
  }

  private async ownPromotion(userId: number, id: number) {
    const row = await this.prisma.catalogPromotion.findUnique({
      where: { id },
    });
    if (!row) throw new NotFoundException('Promoción no encontrada');
    if (row.user_id !== userId)
      throw new ForbiddenException('Esta promoción no es tuya');
    return row;
  }

  async updatePromotion(userId: number, id: number, dto: UpdatePromotionDto) {
    const current = await this.ownPromotion(userId, id);
    this.checkDiscount(
      dto.discount_type ?? current.discount_type,
      dto.discount_value,
    );
    await this.assertItemsOwned(userId, dto);
    const scope = dto.scope ?? current.scope;
    const row = await this.prisma.catalogPromotion.update({
      where: { id },
      data: {
        ...(dto.name != null ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.scope ||
        dto.category_id !== undefined ||
        dto.catalog_item_id !== undefined
          ? {
              scope,
              ...this.scopeFields({
                scope,
                category_id: dto.category_id ?? current.category_id,
                catalog_item_id: dto.catalog_item_id ?? current.catalog_item_id,
              }),
            }
          : {}),
        ...(dto.discount_type ? { discount_type: dto.discount_type } : {}),
        ...(dto.discount_value != null
          ? { discount_value: dto.discount_value }
          : {}),
        ...(dto.starts_at !== undefined
          ? { starts_at: dto.starts_at ? new Date(dto.starts_at) : null }
          : {}),
        ...(dto.ends_at !== undefined
          ? { ends_at: dto.ends_at ? new Date(dto.ends_at) : null }
          : {}),
        ...(dto.is_active != null ? { is_active: dto.is_active } : {}),
        ...(dto.max_uses !== undefined
          ? { max_uses: dto.max_uses ?? null }
          : {}),
        updated_at: new Date(),
      },
    });
    await this.saveMeta('promotion', id, dto.funded_by, dto.ally_name);
    await this.outbox?.enqueue({
      entity: 'promotion',
      operation: 'update',
      localId: id,
      ownerUserId: userId,
      payload: row,
    });
    return { status: 'success', data: row };
  }

  /** Se desactiva (no se borra) para conservar el historial de reservas que la usaron. */
  async deletePromotion(userId: number, id: number) {
    await this.ownPromotion(userId, id);
    const row = await this.prisma.catalogPromotion.update({
      where: { id },
      data: { is_active: false, updated_at: new Date() },
    });
    await this.outbox?.enqueue({
      entity: 'promotion',
      operation: 'delete',
      localId: id,
      ownerUserId: userId,
      payload: row,
    });
    return { status: 'success', message: 'Promoción desactivada' };
  }

  /** Promociones vigentes de un profesional (público: perfil y catálogo de la app de clientes). */
  async listActivePromotions(professionalId: number) {
    const now = new Date();
    const rows = await this.prisma.catalogPromotion.findMany({
      where: {
        user_id: professionalId,
        is_active: true,
        OR: [{ starts_at: null }, { starts_at: { lte: now } }],
        AND: [{ OR: [{ ends_at: null }, { ends_at: { gte: now } }] }],
      },
      orderBy: { created_at: 'desc' },
    });
    const available = rows.filter(
      (p) => p.max_uses == null || p.used_count < p.max_uses,
    );
    return {
      status: 'success',
      data: available.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        scope: p.scope,
        category_id: p.category_id,
        catalog_item_id: p.catalog_item_id,
        discount_type: p.discount_type,
        discount_value: Number(p.discount_value),
        ends_at: p.ends_at,
      })),
    };
  }

  /** Promociones vigentes de varios profesionales en UNA consulta (Marketplace: una petición por pantalla). */
  async listActivePromotionsFor(professionalIds: number[]) {
    const ids = [
      ...new Set(professionalIds.filter((n) => Number.isInteger(n) && n > 0)),
    ].slice(0, 100);
    const out: Record<number, unknown[]> = {};
    for (const id of ids) out[id] = [];
    if (ids.length === 0) return { status: 'success', data: out };
    const now = new Date();
    const rows = await this.prisma.catalogPromotion.findMany({
      where: {
        user_id: { in: ids },
        is_active: true,
        OR: [{ starts_at: null }, { starts_at: { lte: now } }],
        AND: [{ OR: [{ ends_at: null }, { ends_at: { gte: now } }] }],
      },
      orderBy: { created_at: 'desc' },
    });
    for (const p of rows) {
      if (p.max_uses != null && p.used_count >= p.max_uses) continue;
      if (p.user_id == null) continue;
      (out[p.user_id] ??= []).push({
        id: p.id,
        name: p.name,
        description: p.description,
        scope: p.scope,
        category_id: p.category_id,
        catalog_item_id: p.catalog_item_id,
        discount_type: p.discount_type,
        discount_value: Number(p.discount_value),
        ends_at: p.ends_at,
      });
    }
    return { status: 'success', data: out };
  }

  // ───────────────────────── Cupones (dueño) ─────────────────────────

  async listMyCoupons(userId: number) {
    const rows = await this.prisma.catalogCoupon.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      include: {
        promotion: { select: { id: true, name: true } },
        catalogItem: { select: { id: true, title: true } },
      },
    });
    const meta = await this.loadMeta([
      { type: 'coupon', ids: rows.map((r) => r.id) },
    ]);
    return {
      status: 'success',
      data: rows.map((r) => ({
        ...r,
        ...(meta.get(`coupon:${r.id}`) ?? {
          funded_by: 'professional',
          ally_name: null,
        }),
      })),
    };
  }

  async createCoupon(userId: number, dto: CreateCouponDto) {
    this.checkDiscount(dto.discount_type, dto.discount_value);
    await this.assertItemsOwned(userId, dto);
    if (dto.promotion_id) await this.ownPromotion(userId, dto.promotion_id);
    const code = dto.code.trim().toUpperCase();
    const taken = await this.prisma.catalogCoupon.findUnique({
      where: { code },
    });
    if (taken)
      throw new BadRequestException('Ese código ya existe, elige otro');
    const row = await this.prisma.catalogCoupon.create({
      data: {
        user_id: userId,
        code,
        description: dto.description?.trim() || null,
        promotion_id: dto.promotion_id ?? null,
        category_id: dto.category_id ?? null,
        catalog_item_id: dto.catalog_item_id ?? null,
        discount_type: dto.discount_type,
        discount_value: dto.discount_value,
        minimum_amount: dto.minimum_amount ?? null,
        maximum_discount: dto.maximum_discount ?? null,
        starts_at: dto.starts_at ? new Date(dto.starts_at) : null,
        ends_at: dto.ends_at ? new Date(dto.ends_at) : null,
        is_active: dto.is_active ?? true,
        max_uses: dto.max_uses ?? null,
        max_uses_per_user: dto.max_uses_per_user ?? null,
      },
    });
    await this.saveMeta('coupon', row.id, dto.funded_by, dto.ally_name);
    await this.outbox?.enqueue({
      entity: 'coupon',
      operation: 'create',
      localId: row.id,
      ownerUserId: userId,
      payload: row,
    });
    return { status: 'success', data: row };
  }

  private async ownCoupon(userId: number, id: number) {
    const row = await this.prisma.catalogCoupon.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Cupón no encontrado');
    if (row.user_id !== userId)
      throw new ForbiddenException('Este cupón no es tuyo');
    return row;
  }

  async updateCoupon(userId: number, id: number, dto: UpdateCouponDto) {
    const current = await this.ownCoupon(userId, id);
    this.checkDiscount(
      dto.discount_type ?? current.discount_type,
      dto.discount_value,
    );
    await this.assertItemsOwned(userId, dto);
    if (dto.promotion_id) await this.ownPromotion(userId, dto.promotion_id);
    let code: string | undefined;
    if (dto.code) {
      code = dto.code.trim().toUpperCase();
      const taken = await this.prisma.catalogCoupon.findUnique({
        where: { code },
      });
      if (taken && taken.id !== id)
        throw new BadRequestException('Ese código ya existe, elige otro');
    }
    const row = await this.prisma.catalogCoupon.update({
      where: { id },
      data: {
        ...(code ? { code } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.promotion_id !== undefined
          ? { promotion_id: dto.promotion_id ?? null }
          : {}),
        ...(dto.category_id !== undefined
          ? { category_id: dto.category_id ?? null }
          : {}),
        ...(dto.catalog_item_id !== undefined
          ? { catalog_item_id: dto.catalog_item_id ?? null }
          : {}),
        ...(dto.discount_type ? { discount_type: dto.discount_type } : {}),
        ...(dto.discount_value != null
          ? { discount_value: dto.discount_value }
          : {}),
        ...(dto.minimum_amount !== undefined
          ? { minimum_amount: dto.minimum_amount ?? null }
          : {}),
        ...(dto.maximum_discount !== undefined
          ? { maximum_discount: dto.maximum_discount ?? null }
          : {}),
        ...(dto.starts_at !== undefined
          ? { starts_at: dto.starts_at ? new Date(dto.starts_at) : null }
          : {}),
        ...(dto.ends_at !== undefined
          ? { ends_at: dto.ends_at ? new Date(dto.ends_at) : null }
          : {}),
        ...(dto.is_active != null ? { is_active: dto.is_active } : {}),
        ...(dto.max_uses !== undefined
          ? { max_uses: dto.max_uses ?? null }
          : {}),
        ...(dto.max_uses_per_user !== undefined
          ? { max_uses_per_user: dto.max_uses_per_user ?? null }
          : {}),
        updated_at: new Date(),
      },
    });
    await this.saveMeta('coupon', id, dto.funded_by, dto.ally_name);
    await this.outbox?.enqueue({
      entity: 'coupon',
      operation: 'update',
      localId: id,
      ownerUserId: userId,
      payload: row,
    });
    return { status: 'success', data: row };
  }

  async deleteCoupon(userId: number, id: number) {
    await this.ownCoupon(userId, id);
    const row = await this.prisma.catalogCoupon.update({
      where: { id },
      data: { is_active: false, updated_at: new Date() },
    });
    await this.outbox?.enqueue({
      entity: 'coupon',
      operation: 'delete',
      localId: id,
      ownerUserId: userId,
      payload: row,
    });
    return { status: 'success', message: 'Cupón desactivado' };
  }

  async listRedemptions(userId: number, couponId: number) {
    await this.ownCoupon(userId, couponId);
    const rows = await this.prisma.catalogCouponRedemption.findMany({
      where: { coupon_id: couponId },
      orderBy: { created_at: 'desc' },
      include: {
        user: { select: { id: true, first_name: true, first_surname: true } },
      },
    });
    return {
      status: 'success',
      data: rows.map((r) => ({
        id: r.id,
        reservation_id: r.reservation_id,
        amount_discounted:
          r.amount_discounted != null ? Number(r.amount_discounted) : null,
        created_at: r.created_at,
        client:
          [r.user?.first_name, r.user?.first_surname]
            .filter(Boolean)
            .join(' ') || 'Cliente',
      })),
    };
  }

  // ───────────────────────── Cálculo (cliente / reserva) ─────────────────────────

  /** Servicio con precio aplicable a descuento (o null si es precio variable, sin precio o no es del profesional). */
  private async priceableItem(
    db: Tx | PrismaService,
    professionalId: number,
    catalogItemId: number,
  ) {
    const item = await db.catalogItem.findUnique({
      where: { id: catalogItemId },
      select: {
        id: true,
        user_id: true,
        category_id: true,
        base_price: true,
        has_variable_price: true,
        title: true,
      },
    });
    if (!item || item.user_id !== professionalId) return null;
    const priceCents = toCents(item.base_price);
    if (item.has_variable_price || priceCents <= 0) return null;
    return { ...item, priceCents };
  }

  private async couponProblem(
    db: Tx | PrismaService,
    coupon: any,
    professionalId: number,
    item: { id: number; category_id: number | null },
    clientId?: number,
  ) {
    if (!coupon || coupon.user_id !== professionalId)
      return 'El cupón no existe para este profesional';
    if (!isActiveNow(coupon)) return 'El cupón no está vigente';
    if (coupon.max_uses != null && coupon.used_count >= coupon.max_uses)
      return 'El cupón ya alcanzó su límite de usos';
    if (!appliesToItem(coupon, item))
      return 'El cupón no aplica a este servicio';
    if (clientId && coupon.max_uses_per_user != null) {
      const used = await db.catalogCouponRedemption.count({
        where: { coupon_id: coupon.id, user_id: clientId },
      });
      if (used >= coupon.max_uses_per_user)
        return 'Ya usaste este cupón el máximo de veces';
    }
    return null;
  }

  private couponDiscountCents(coupon: any, priceCents: number) {
    return computeDiscountCents(priceCents, {
      type: coupon.discount_type,
      value: coupon.discount_value,
      maximumDiscount: coupon.maximum_discount,
      minimumAmount: coupon.minimum_amount,
    });
  }

  /** Valida un cupón para un servicio (no lo aplica ni cuenta usos). El total respeta las reglas de combinación. */
  async validateCoupon(
    professionalId: number,
    code: string,
    catalogItemId: number,
    clientId?: number,
  ) {
    const item = await this.priceableItem(
      this.prisma,
      professionalId,
      catalogItemId,
    );
    if (!item)
      return {
        status: 'error',
        message:
          'Este servicio no tiene un precio fijo al que aplicar descuento',
        data: null,
      };
    const coupon = await this.prisma.catalogCoupon.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    const problem = await this.couponProblem(
      this.prisma,
      coupon,
      professionalId,
      item,
      clientId,
    );
    if (problem) return { status: 'error', message: problem, data: null };

    const settings = await this.getDiscountSettings(professionalId);
    const steps: { ref: string; compute: (rem: number) => number }[] = [];
    let promoName: string | null = null;
    if (settings.allow_promotion_with_coupon) {
      const now = new Date();
      const promos = (
        await this.prisma.catalogPromotion.findMany({
          where: { user_id: professionalId, is_active: true },
        })
      ).filter(
        (p) =>
          isActiveNow(p, now) &&
          appliesToItem(p, item) &&
          (p.max_uses == null || p.used_count < p.max_uses),
      );
      const best = bestDiscount(
        item.priceCents,
        promos.map((p) => ({
          item: p,
          type: p.discount_type,
          value: p.discount_value,
        })),
      );
      if (best) {
        promoName = best.item.name;
        steps.push({
          ref: 'promotion',
          compute: (rem) =>
            computeDiscountCents(rem, {
              type: best.item.discount_type,
              value: best.item.discount_value,
            }),
        });
      }
    }
    steps.push({
      ref: 'coupon',
      compute: (rem) => this.couponDiscountCents(coupon, rem),
    });
    const result = applyDiscountSteps(
      item.priceCents,
      steps,
      settings.max_discount_percent,
    );
    const couponCents =
      result.applied.find((a) => a.ref === 'coupon')?.cents ?? 0;
    if (couponCents <= 0)
      return {
        status: 'error',
        message: 'El cupón no aplica a este monto',
        data: null,
      };
    return {
      status: 'success',
      data: {
        code: coupon!.code,
        discount_type: coupon!.discount_type,
        discount_value: Number(coupon!.discount_value),
        original: fromCents(item.priceCents),
        discount: fromCents(result.totalCents),
        coupon_discount: fromCents(couponCents),
        combined_with_promotion: promoName,
        total: fromCents(result.finalCents),
      },
    };
  }

  // ───────────────────────── Reglas y datos extra (tablas nuevas) ─────────────────────────

  /** Reglas de combinación del profesional; si la tabla aún no existe, por defecto no se acumulan. */
  async getDiscountSettings(userId: number): Promise<DiscountSettingsValue> {
    try {
      const row = await this.prisma.discountSettings.findUnique({
        where: { user_id: userId },
      });
      return row
        ? {
            allow_promotion_with_coupon: row.allow_promotion_with_coupon,
            allow_points_with_discounts: row.allow_points_with_discounts,
            max_discount_percent: row.max_discount_percent,
          }
        : DEFAULT_DISCOUNT_SETTINGS;
    } catch {
      return DEFAULT_DISCOUNT_SETTINGS;
    }
  }

  async saveDiscountSettings(
    userId: number,
    dto: Partial<DiscountSettingsValue>,
  ) {
    const max = dto.max_discount_percent;
    if (max != null && (!Number.isInteger(max) || max < 1 || max > 100)) {
      throw new BadRequestException(
        'El tope debe ser un porcentaje entero de 1 a 100',
      );
    }
    const data = {
      ...(dto.allow_promotion_with_coupon != null
        ? { allow_promotion_with_coupon: dto.allow_promotion_with_coupon }
        : {}),
      ...(dto.allow_points_with_discounts != null
        ? { allow_points_with_discounts: dto.allow_points_with_discounts }
        : {}),
      ...(dto.max_discount_percent !== undefined
        ? { max_discount_percent: dto.max_discount_percent }
        : {}),
    };
    try {
      const row = await this.prisma.discountSettings.upsert({
        where: { user_id: userId },
        update: data,
        create: { user_id: userId, ...data },
      });
      await this.outbox?.enqueue({
        entity: 'discount_settings',
        operation: 'update',
        localId: row.id,
        ownerUserId: userId,
        payload: row,
      });
      return { status: 'success', data: row };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2021'
      ) {
        throw new BadRequestException(
          'Falta aplicar la migración de descuentos en la base de datos',
        );
      }
      throw error;
    }
  }

  /** Quién paga cada promoción/cupón (tabla discount_meta); sin fila = el profesional. */
  private async loadMeta(
    targets: { type: 'promotion' | 'coupon'; ids: number[] }[],
  ) {
    const meta = new Map<
      string,
      { funded_by: FundedBy; ally_name: string | null }
    >();
    try {
      const where = targets
        .filter((t) => t.ids.length)
        .map((t) => ({ target_type: t.type, target_id: { in: t.ids } }));
      if (!where.length) return meta;
      const rows = await this.prisma.discountMeta.findMany({
        where: { OR: where, deleted_at: null },
      });
      rows.forEach((r) =>
        meta.set(`${r.target_type}:${r.target_id}`, {
          funded_by: r.funded_by,
          ally_name: r.ally_name,
        }),
      );
    } catch {
      // Tabla aún sin crear: todo lo paga el profesional
    }
    return meta;
  }

  /** Guarda quién paga una promoción/cupón (si la tabla no existe y es "profesional", no hace falta guardar nada). */
  async saveMeta(
    type: 'promotion' | 'coupon',
    id: number,
    fundedBy?: FundedBy,
    allyName?: string | null,
  ) {
    if (!fundedBy) return;
    try {
      await this.prisma.discountMeta.upsert({
        where: { target_type_target_id: { target_type: type, target_id: id } },
        update: {
          funded_by: fundedBy,
          ally_name: fundedBy === 'ally' ? allyName?.trim() || null : null,
          version: { increment: 1 },
        },
        create: {
          target_type: type,
          target_id: id,
          funded_by: fundedBy,
          ally_name: fundedBy === 'ally' ? allyName?.trim() || null : null,
        },
      });
    } catch (error) {
      if (fundedBy !== 'professional') {
        throw new BadRequestException(
          'Falta aplicar la migración de descuentos para guardar quién paga el descuento',
        );
      }
    }
  }

  /** Lee reglas y "quién paga" fuera de la transacción de la reserva (si una tabla falta, no aborta la reserva). */
  async loadDiscountContext(
    professionalId: number,
    couponCode?: string | null,
  ): Promise<DiscountContext> {
    const [settings, promos, coupon] = await Promise.all([
      this.getDiscountSettings(professionalId),
      this.prisma.catalogPromotion.findMany({
        where: { user_id: professionalId, is_active: true },
        select: { id: true },
      }),
      couponCode
        ? this.prisma.catalogCoupon.findUnique({
            where: { code: couponCode.trim().toUpperCase() },
            select: { id: true },
          })
        : null,
    ]);
    const meta = await this.loadMeta([
      { type: 'promotion', ids: promos.map((p) => p.id) },
      { type: 'coupon', ids: coupon ? [coupon.id] : [] },
    ]);
    return { settings, meta };
  }

  /**
   * Resuelve y RESERVA el descuento de una reserva dentro de su transacción.
   * Orden: promoción → cupón (cada uno sobre lo que queda). Si el profesional no permite combinarlos, con cupón se
   * usa solo el cupón y sin cupón la promoción vigente más favorable. Tope opcional del descuento total. Los usos se
   * suman con condición (no se pasa del límite aunque haya reservas a la vez). Null si no aplica (cortesía, precio
   * variable, sin servicio…).
   */
  async reserveDiscountInTx(
    tx: Tx,
    input: {
      professionalId: number;
      catalogItemId?: number | null;
      clientId: number;
      couponCode?: string | null;
      courtesy?: boolean;
      redeemPoints?: number | null;
    },
    ctx: DiscountContext = {
      settings: DEFAULT_DISCOUNT_SETTINGS,
      meta: new Map(),
    },
  ): Promise<ReservationDiscount | null> {
    const wantsPoints = (input.redeemPoints ?? 0) > 0;
    if (wantsPoints && !ctx.loyalty)
      throw new BadRequestException(
        'Este profesional no tiene puntos para canjear',
      );
    // Sin permiso de combinar: cupón + puntos no se puede; con solo puntos se deja fuera la promoción automática
    if (
      wantsPoints &&
      input.couponCode &&
      !ctx.settings.allow_points_with_discounts
    ) {
      throw new BadRequestException(
        'Este profesional no permite usar puntos junto con un cupón',
      );
    }
    const skipPromotion =
      wantsPoints && !ctx.settings.allow_points_with_discounts;
    if (input.courtesy || !input.catalogItemId) {
      if (input.couponCode)
        throw new BadRequestException(
          'Este servicio no tiene un precio fijo al que aplicar el cupón',
        );
      return null;
    }
    const item = await this.priceableItem(
      tx,
      input.professionalId,
      input.catalogItemId,
    );
    if (!item) {
      if (input.couponCode)
        throw new BadRequestException(
          'Este servicio no tiene un precio fijo al que aplicar el cupón',
        );
      return null;
    }

    const funding = (type: 'promotion' | 'coupon', id: number) =>
      ctx.meta.get(`${type}:${id}`) ?? {
        funded_by: 'professional' as FundedBy,
        ally_name: null,
      };
    const steps: {
      ref: DiscountComponent & { claim?: () => Promise<boolean> };
      compute: (rem: number) => number;
    }[] = [];

    // Promoción: si no hay cupón, o si el profesional permite combinarla con cupón
    if (
      !skipPromotion &&
      (!input.couponCode || ctx.settings.allow_promotion_with_coupon)
    ) {
      const now = new Date();
      const promos = (
        await tx.catalogPromotion.findMany({
          where: { user_id: input.professionalId, is_active: true },
        })
      ).filter(
        (p) =>
          isActiveNow(p, now) &&
          appliesToItem(p, item) &&
          (p.max_uses == null || p.used_count < p.max_uses),
      );
      const best = bestDiscount(
        item.priceCents,
        promos.map((p) => ({
          item: p,
          type: p.discount_type,
          value: p.discount_value,
        })),
      );
      if (best) {
        const claimed = await tx.catalogPromotion.updateMany({
          where: {
            id: best.item.id,
            ...(best.item.max_uses != null
              ? { used_count: { lt: best.item.max_uses } }
              : {}),
          },
          data: { used_count: { increment: 1 } },
        });
        if (claimed.count === 1) {
          const f = funding('promotion', best.item.id);
          steps.push({
            ref: {
              source: 'promotion',
              id: best.item.id,
              name: best.item.name,
              code: null,
              discount_type: best.item.discount_type,
              discount_value: Number(best.item.discount_value),
              amount_cents: 0,
              funded_by: f.funded_by,
              ally_name: f.ally_name,
            },
            compute: (rem) =>
              computeDiscountCents(rem, {
                type: best.item.discount_type,
                value: best.item.discount_value,
              }),
          });
        }
      }
    }

    if (input.couponCode) {
      const code = input.couponCode.trim().toUpperCase();
      const coupon = await tx.catalogCoupon.findUnique({ where: { code } });
      // Suma el uso primero: bloquea la fila del cupón hasta terminar la reserva
      const claimed = coupon
        ? await tx.catalogCoupon.updateMany({
            where: {
              id: coupon.id,
              is_active: true,
              ...(coupon.max_uses != null
                ? { used_count: { lt: coupon.max_uses } }
                : {}),
            },
            data: { used_count: { increment: 1 } },
          })
        : { count: 0 };
      if (!coupon || claimed.count !== 1)
        throw new BadRequestException('El cupón ya no está disponible');
      const problem = await this.couponProblem(
        tx,
        { ...coupon, used_count: 0 },
        input.professionalId,
        item,
        input.clientId,
      );
      if (problem) throw new BadRequestException(problem);
      const f = funding('coupon', coupon.id);
      steps.push({
        ref: {
          source: 'coupon',
          id: coupon.id,
          name: coupon.description || `Cupón ${coupon.code}`,
          code: coupon.code,
          discount_type: coupon.discount_type,
          discount_value: Number(coupon.discount_value),
          amount_cents: 0,
          funded_by: f.funded_by,
          ally_name: f.ally_name,
        },
        compute: (rem) => this.couponDiscountCents(coupon, rem),
      });
    }

    // Puntos al final, sobre lo que queda (respeta mínimo, tope % del profesional y el saldo del cliente)
    let pointsUsed = 0;
    if (wantsPoints && ctx.loyalty) {
      const loyalty = ctx.loyalty;
      steps.push({
        ref: {
          source: 'points',
          id: null,
          name: 'Puntos de fidelidad',
          code: null,
          discount_type: 'points',
          discount_value: 0,
          amount_cents: 0,
          funded_by: 'professional',
          ally_name: null,
        },
        compute: (rem) => {
          const r = pointsRedemption(
            input.redeemPoints!,
            loyalty.balance,
            rem,
            item.priceCents,
            loyalty,
          );
          pointsUsed = r.points;
          return r.cents;
        },
      });
    }

    const result = applyDiscountSteps(
      item.priceCents,
      steps,
      ctx.settings.max_discount_percent,
    );
    const pointsComponent = result.applied.find(
      (a) => a.ref.source === 'points',
    );
    if (pointsComponent && ctx.loyalty) {
      // Si el tope recortó el canje, se cobran solo los puntos necesarios
      pointsUsed = Math.ceil(
        pointsComponent.cents / ctx.loyalty.point_value_cents,
      );
      pointsComponent.ref.discount_value = pointsUsed;
    } else {
      pointsUsed = 0;
    }
    if (
      input.couponCode &&
      !result.applied.some((a) => a.ref.source === 'coupon')
    ) {
      throw new BadRequestException('El cupón no aplica a este monto');
    }
    if (!result.applied.length) return null;
    const components = result.applied.map((a) => ({
      ...a.ref,
      amount_cents: a.cents,
    }));
    const first = components[0];
    const coupon = components.find((c) => c.source === 'coupon');
    return {
      components,
      funded_by: first.funded_by,
      source: coupon
        ? 'coupon'
        : components[0].source === 'points'
          ? 'points'
          : 'promotion',
      promotion_id:
        components.find((c) => c.source === 'promotion')?.id ?? null,
      coupon_id: coupon?.id ?? null,
      name: components.map((c) => c.name).join(' + '),
      code: coupon?.code ?? null,
      discount_type: first.discount_type as 'percentage' | 'fixed_amount',
      discount_value: first.discount_value,
      original_cents: item.priceCents,
      amount_cents: result.totalCents,
      final_cents: result.finalCents,
      points_used: pointsUsed || undefined,
    };
  }

  /** Registra el canje del cupón ligado a la reserva (una sola vez por reserva). */
  async recordRedemptionInTx(
    tx: Tx,
    discount: ReservationDiscount | null,
    clientId: number,
    reservationId: number,
  ) {
    if (!discount?.coupon_id) return;
    const exists = await tx.catalogCouponRedemption.findFirst({
      where: { coupon_id: discount.coupon_id, reservation_id: reservationId },
    });
    if (exists) return;
    await tx.catalogCouponRedemption.create({
      data: {
        coupon_id: discount.coupon_id,
        user_id: clientId,
        reservation_id: reservationId,
        amount_discounted: fromCents(
          discount.components?.find((c) => c.source === 'coupon')
            ?.amount_cents ?? discount.amount_cents,
        ),
      },
    });
  }
}
