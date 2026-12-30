import { BadRequestException } from '@nestjs/common';
import { PromotionsService } from './promotions.service';

/** Reserva de descuento con una "transacción" simulada (sin base de datos). */
const item = {
  id: 2,
  user_id: 1,
  category_id: 5,
  base_price: '320.00',
  has_variable_price: false,
  title: 'Corte',
};
const coupon = {
  id: 9,
  user_id: 1,
  code: 'CORTE20',
  description: null,
  promotion_id: null,
  category_id: null,
  catalog_item_id: null,
  discount_type: 'percentage',
  discount_value: '20',
  minimum_amount: null,
  maximum_discount: null,
  starts_at: null,
  ends_at: null,
  is_active: true,
  max_uses: 1,
  used_count: 0,
  max_uses_per_user: null,
};

const makeTx = (over: Partial<Record<string, any>> = {}) => ({
  catalogItem: { findUnique: jest.fn().mockResolvedValue(item) },
  catalogCoupon: {
    findUnique: jest.fn().mockResolvedValue(coupon),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  },
  catalogCouponRedemption: {
    count: jest.fn().mockResolvedValue(0),
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn(),
  },
  catalogPromotion: {
    findMany: jest.fn().mockResolvedValue([]),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  },
  ...over,
});

describe('PromotionsService.reserveDiscountInTx', () => {
  const service = new PromotionsService({} as any);

  it('aplica el cupón y suma su uso con condición de límite', async () => {
    const tx: any = makeTx();
    const d = await service.reserveDiscountInTx(tx, {
      professionalId: 1,
      catalogItemId: 2,
      clientId: 7,
      couponCode: 'corte20',
    });
    expect(d).toMatchObject({
      source: 'coupon',
      coupon_id: 9,
      original_cents: 32000,
      amount_cents: 6400,
      final_cents: 25600,
    });
    expect(tx.catalogCoupon.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ used_count: { lt: 1 } }),
      }),
    );
  });

  it('si otra reserva ganó el último uso (0 filas actualizadas) se rechaza', async () => {
    const tx: any = makeTx({
      catalogCoupon: {
        findUnique: jest.fn().mockResolvedValue(coupon),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    });
    await expect(
      service.reserveDiscountInTx(tx, {
        professionalId: 1,
        catalogItemId: 2,
        clientId: 7,
        couponCode: 'CORTE20',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('cortesía o precio variable: sin descuento (y el cupón se rechaza)', async () => {
    const tx: any = makeTx();
    expect(
      await service.reserveDiscountInTx(tx, {
        professionalId: 1,
        catalogItemId: 2,
        clientId: 7,
        courtesy: true,
      }),
    ).toBeNull();
    const variable: any = makeTx({
      catalogItem: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ ...item, has_variable_price: true }),
      },
    });
    expect(
      await service.reserveDiscountInTx(variable, {
        professionalId: 1,
        catalogItemId: 2,
        clientId: 7,
      }),
    ).toBeNull();
    await expect(
      service.reserveDiscountInTx(variable, {
        professionalId: 1,
        catalogItemId: 2,
        clientId: 7,
        couponCode: 'CORTE20',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sin cupón usa la promoción más favorable (no acumula)', async () => {
    const promos = [
      {
        id: 1,
        name: '10%',
        user_id: 1,
        scope: 'all_catalog',
        category_id: null,
        catalog_item_id: null,
        discount_type: 'percentage',
        discount_value: '10',
        is_active: true,
        starts_at: null,
        ends_at: null,
        max_uses: null,
        used_count: 0,
      },
      {
        id: 2,
        name: '$50',
        user_id: 1,
        scope: 'item',
        category_id: null,
        catalog_item_id: 2,
        discount_type: 'fixed_amount',
        discount_value: '50',
        is_active: true,
        starts_at: null,
        ends_at: null,
        max_uses: null,
        used_count: 0,
      },
    ];
    const tx: any = makeTx({
      catalogPromotion: {
        findMany: jest.fn().mockResolvedValue(promos),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });
    const d = await service.reserveDiscountInTx(tx, {
      professionalId: 1,
      catalogItemId: 2,
      clientId: 7,
    });
    expect(d).toMatchObject({
      source: 'promotion',
      promotion_id: 2,
      amount_cents: 5000,
      final_cents: 27000,
    });
  });

  it('el canje se registra una sola vez por reserva', async () => {
    const tx: any = makeTx();
    tx.catalogCouponRedemption.findFirst.mockResolvedValueOnce({ id: 1 });
    await service.recordRedemptionInTx(
      tx,
      { coupon_id: 9, amount_cents: 6400 } as any,
      7,
      50,
    );
    expect(tx.catalogCouponRedemption.create).not.toHaveBeenCalled();
  });
});

describe('PromotionsService combinaciones configurables', () => {
  const service = new PromotionsService({} as any);
  const promo = {
    id: 1,
    name: '10%',
    user_id: 1,
    scope: 'all_catalog',
    category_id: null,
    catalog_item_id: null,
    discount_type: 'percentage',
    discount_value: '10',
    is_active: true,
    starts_at: null,
    ends_at: null,
    max_uses: null,
    used_count: 0,
  };

  it('por defecto no acumula: con cupón solo aplica el cupón', async () => {
    const tx: any = makeTx({
      catalogPromotion: {
        findMany: jest.fn().mockResolvedValue([promo]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });
    const d = await service.reserveDiscountInTx(tx, {
      professionalId: 1,
      catalogItemId: 2,
      clientId: 7,
      couponCode: 'CORTE20',
    });
    expect(d?.components?.map((c) => c.source)).toEqual(['coupon']);
    expect(tx.catalogPromotion.findMany).not.toHaveBeenCalled();
  });

  it('si el profesional lo permite: promoción y luego cupón sobre lo que queda, con quién paga', async () => {
    const tx: any = makeTx({
      catalogPromotion: {
        findMany: jest.fn().mockResolvedValue([promo]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });
    const ctx = {
      settings: {
        allow_promotion_with_coupon: true,
        allow_points_with_discounts: false,
        max_discount_percent: null,
      },
      meta: new Map([
        ['coupon:9', { funded_by: 'ally' as const, ally_name: 'Ferretería X' }],
      ]),
    };
    const d = await service.reserveDiscountInTx(
      tx,
      {
        professionalId: 1,
        catalogItemId: 2,
        clientId: 7,
        couponCode: 'CORTE20',
      },
      ctx,
    );
    // 320 − 10% = 288; cupón 20% de 288 = 57.60 → total 89.60, final 230.40
    expect(d?.components).toEqual([
      expect.objectContaining({
        source: 'promotion',
        amount_cents: 3200,
        funded_by: 'professional',
      }),
      expect.objectContaining({
        source: 'coupon',
        amount_cents: 5760,
        funded_by: 'ally',
        ally_name: 'Ferretería X',
      }),
    ]);
    expect(d).toMatchObject({ amount_cents: 8960, final_cents: 23040 });
  });

  it('respeta el tope de descuento total', async () => {
    const tx: any = makeTx({
      catalogPromotion: {
        findMany: jest.fn().mockResolvedValue([promo]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });
    const ctx = {
      settings: {
        allow_promotion_with_coupon: true,
        allow_points_with_discounts: false,
        max_discount_percent: 15,
      },
      meta: new Map(),
    };
    const d = await service.reserveDiscountInTx(
      tx,
      {
        professionalId: 1,
        catalogItemId: 2,
        clientId: 7,
        couponCode: 'CORTE20',
      },
      ctx,
    );
    expect(d?.amount_cents).toBe(4800);
  });
});

describe('PromotionsService canje de puntos', () => {
  const service = new PromotionsService({} as any);
  const loyalty = {
    balance: 100,
    point_value_cents: 100,
    min_points_to_redeem: 10,
    max_redeem_percent: null,
  };

  it('solo puntos: descuenta su valor y reporta los puntos usados', async () => {
    const tx: any = makeTx();
    const d = await service.reserveDiscountInTx(
      tx,
      { professionalId: 1, catalogItemId: 2, clientId: 7, redeemPoints: 50 },
      {
        settings: {
          allow_promotion_with_coupon: false,
          allow_points_with_discounts: false,
          max_discount_percent: null,
        },
        meta: new Map(),
        loyalty,
      },
    );
    expect(d).toMatchObject({
      amount_cents: 5000,
      final_cents: 27000,
      points_used: 50,
    });
  });

  it('sin permiso de combinar: cupón + puntos se rechaza', async () => {
    const tx: any = makeTx();
    await expect(
      service.reserveDiscountInTx(
        tx,
        {
          professionalId: 1,
          catalogItemId: 2,
          clientId: 7,
          couponCode: 'CORTE20',
          redeemPoints: 50,
        },
        {
          settings: {
            allow_promotion_with_coupon: false,
            allow_points_with_discounts: false,
            max_discount_percent: null,
          },
          meta: new Map(),
          loyalty,
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('con permiso: cupón y luego puntos, con tope total recortando los puntos', async () => {
    const tx: any = makeTx();
    const d = await service.reserveDiscountInTx(
      tx,
      {
        professionalId: 1,
        catalogItemId: 2,
        clientId: 7,
        couponCode: 'CORTE20',
        redeemPoints: 100,
      },
      {
        settings: {
          allow_promotion_with_coupon: false,
          allow_points_with_discounts: true,
          max_discount_percent: 25,
        },
        meta: new Map(),
        loyalty,
      },
    );
    // cupón 20% = 64.00; tope 25% = 80.00 → puntos solo 16.00 = 16 pts
    expect(d).toMatchObject({ amount_cents: 8000, points_used: 16 });
  });
});
