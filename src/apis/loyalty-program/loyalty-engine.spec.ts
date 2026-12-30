import { pointsForPayment, pointsRedemption } from './loyalty-engine.service';

describe('fidelidad: puntos', () => {
  it('X puntos por cada $Y pagados (sin fracciones)', () => {
    expect(pointsForPayment(32000, { points_per_amount: 1, amount_per_points: 10 })).toBe(32);
    expect(pointsForPayment(999, { points_per_amount: 1, amount_per_points: 10 })).toBe(0);
    expect(pointsForPayment(25000, { points_per_amount: 5, amount_per_points: 100 })).toBe(10);
  });

  it('canje: saldo, mínimo, tope % y nunca más que el precio', () => {
    const cfg = { point_value_cents: 100, min_points_to_redeem: 10, max_redeem_percent: 50 };
    expect(pointsRedemption(5, 50, 32000, 32000, cfg)).toEqual({ cents: 0, points: 0 });
    expect(pointsRedemption(40, 30, 32000, 32000, cfg)).toEqual({ cents: 3000, points: 30 });
    expect(pointsRedemption(500, 500, 32000, 32000, cfg)).toEqual({ cents: 16000, points: 160 });
    expect(pointsRedemption(500, 500, 2000, 32000, { ...cfg, max_redeem_percent: null })).toEqual({ cents: 2000, points: 20 });
  });
});
