import {
  appliesToItem,
  bestDiscount,
  computeDiscountCents,
  isActiveNow,
  toCents,
} from './pricing';

describe('pricing (centavos enteros)', () => {
  it('porcentaje con redondeo al centavo', () => {
    expect(computeDiscountCents(32000, { type: 'percentage', value: 10 })).toBe(
      3200,
    );
    // 33.33 × 15% = 4.9995 → 5.00
    expect(computeDiscountCents(3333, { type: 'percentage', value: 15 })).toBe(
      500,
    );
    // 0.1 + 0.2 no se usa: siempre enteros
    expect(computeDiscountCents(30, { type: 'percentage', value: 33.33 })).toBe(
      10,
    );
  });

  it('monto fijo y nunca mayor al precio (precio final no negativo)', () => {
    expect(
      computeDiscountCents(32000, { type: 'fixed_amount', value: 50 }),
    ).toBe(5000);
    expect(
      computeDiscountCents(3000, { type: 'fixed_amount', value: 50 }),
    ).toBe(3000);
    expect(
      computeDiscountCents(32000, { type: 'percentage', value: 150 }),
    ).toBe(32000);
  });

  it('tope, mínimo de compra y valores inválidos', () => {
    expect(
      computeDiscountCents(100000, {
        type: 'percentage',
        value: 50,
        maximumDiscount: 100,
      }),
    ).toBe(10000);
    expect(
      computeDiscountCents(5000, {
        type: 'fixed_amount',
        value: 20,
        minimumAmount: 100,
      }),
    ).toBe(0);
    expect(computeDiscountCents(0, { type: 'fixed_amount', value: 20 })).toBe(
      0,
    );
    expect(computeDiscountCents(5000, { type: 'percentage', value: -5 })).toBe(
      0,
    );
    expect(toCents('12.345')).toBe(1235);
  });

  it('elige la promoción más favorable sin acumular', () => {
    const best = bestDiscount(32000, [
      { item: 'a', type: 'percentage', value: 10 },
      { item: 'b', type: 'fixed_amount', value: 50 },
    ]);
    expect(best).toEqual({ item: 'b', cents: 5000 });
  });

  it('vigencia y alcance', () => {
    const now = new Date('2026-10-30T12:00:00Z');
    expect(
      isActiveNow({ is_active: true, starts_at: null, ends_at: null }, now),
    ).toBe(true);
    expect(
      isActiveNow(
        { is_active: true, starts_at: null, ends_at: new Date('2026-10-01') },
        now,
      ),
    ).toBe(false);
    expect(
      isActiveNow({ is_active: false, starts_at: null, ends_at: null }, now),
    ).toBe(false);
    expect(
      appliesToItem(
        { scope: 'item', category_id: null, catalog_item_id: 2 },
        { id: 2, category_id: 5 },
      ),
    ).toBe(true);
    expect(
      appliesToItem(
        { scope: 'category', category_id: 5, catalog_item_id: null },
        { id: 3, category_id: 5 },
      ),
    ).toBe(true);
    expect(
      appliesToItem(
        { scope: 'category', category_id: 6, catalog_item_id: null },
        { id: 3, category_id: 5 },
      ),
    ).toBe(false);
    expect(
      appliesToItem(
        { scope: 'all_catalog', category_id: null, catalog_item_id: null },
        { id: 9, category_id: null },
      ),
    ).toBe(true);
  });
});

import { applyDiscountSteps } from './pricing';

describe('applyDiscountSteps (combinaciones)', () => {
  it('aplica en orden sobre lo que queda', () => {
    const r = applyDiscountSteps(32000, [
      { ref: 'promo', compute: (rem) => Math.round(rem * 0.1) },
      { ref: 'cupon', compute: () => 5000 },
    ]);
    expect(r.applied).toEqual([
      { ref: 'promo', cents: 3200 },
      { ref: 'cupon', cents: 5000 },
    ]);
    expect(r.finalCents).toBe(23800);
  });

  it('respeta el tope de descuento total y nunca deja precio negativo', () => {
    const r = applyDiscountSteps(
      10000,
      [
        { ref: 'a', compute: () => 3000 },
        { ref: 'b', compute: () => 9000 },
      ],
      40,
    );
    expect(r.totalCents).toBe(4000);
    const all = applyDiscountSteps(10000, [
      { ref: 'a', compute: () => 999999 },
    ]);
    expect(all.finalCents).toBe(0);
  });
});
