/**
 * Cálculo de descuentos en centavos enteros (nunca float). Funciones puras: se prueban sin base de datos.
 *
 * Reglas:
 * - Porcentaje: redondeo al centavo más cercano (mitad hacia arriba) sobre el precio del servicio.
 * - Monto fijo: el valor en pesos convertido a centavos.
 * - Tope opcional (maximum_discount) y mínimo de compra opcional (minimum_amount).
 * - El descuento nunca supera el precio: el precio final nunca es negativo.
 * - Solo aplica al servicio, no a materiales extras.
 */
export type DiscountType = 'percentage' | 'fixed_amount';

export const toCents = (
  value: number | string | { toString(): string } | null | undefined,
): number => {
  if (value == null) return 0;
  const n = Number(value.toString());
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

export const fromCents = (cents: number) => Math.round(cents) / 100;

export function computeDiscountCents(
  priceCents: number,
  discount: {
    type: DiscountType;
    value: number | string | { toString(): string };
    maximumDiscount?: unknown;
    minimumAmount?: unknown;
  },
): number {
  if (!Number.isInteger(priceCents) || priceCents <= 0) return 0;
  const minimum =
    discount.minimumAmount != null
      ? toCents(discount.minimumAmount as number)
      : 0;
  if (minimum > 0 && priceCents < minimum) return 0;

  const value = Number(discount.value.toString());
  if (!Number.isFinite(value) || value <= 0) return 0;

  let cents: number;
  if (discount.type === 'percentage') {
    const pct = Math.min(value, 100);
    // Enteros: precio(centavos) × porcentaje(centésimas) / 10000, mitad hacia arriba
    cents = Math.floor((priceCents * Math.round(pct * 100) + 5000) / 10000);
  } else {
    cents = toCents(value);
  }

  const maximum =
    discount.maximumDiscount != null
      ? toCents(discount.maximumDiscount as number)
      : 0;
  if (maximum > 0) cents = Math.min(cents, maximum);
  return Math.max(0, Math.min(cents, priceCents));
}

/** Entre varias promociones aplicables, la que más descuenta (sin acumular). */
export function bestDiscount<T>(
  priceCents: number,
  candidates: {
    item: T;
    type: DiscountType;
    value: number | string | { toString(): string };
  }[],
) {
  let best: { item: T; cents: number } | null = null;
  for (const c of candidates) {
    const cents = computeDiscountCents(priceCents, c);
    if (cents > 0 && (!best || cents > best.cents))
      best = { item: c.item, cents };
  }
  return best;
}

/** Vigente ahora: activa y dentro de fechas (si las tiene). */
export const isActiveNow = (
  p: { is_active: boolean; starts_at: Date | null; ends_at: Date | null },
  now = new Date(),
) =>
  p.is_active &&
  (!p.starts_at || p.starts_at <= now) &&
  (!p.ends_at || p.ends_at >= now);

/** Aplica al servicio según el alcance de la promoción o el cupón. */
export const appliesToItem = (
  p: {
    scope?: string | null;
    category_id: number | null;
    catalog_item_id: number | null;
  },
  item: { id: number; category_id: number | null },
) => {
  if (p.catalog_item_id) return p.catalog_item_id === item.id;
  if (p.category_id) return p.category_id === item.category_id;
  return p.scope == null || p.scope === 'all_catalog';
};

/** Paso del motor de precio: calcula su descuento sobre lo que queda del precio. */
export type DiscountStep<T = unknown> = {
  ref: T;
  compute: (remainingCents: number) => number;
};

/**
 * Aplica descuentos en orden (promoción → cupón → puntos), cada uno sobre lo que queda, con un tope opcional del
 * descuento total (% del precio) y sin dejar el precio negativo. Devuelve cuánto aportó cada paso.
 */
export function applyDiscountSteps<T>(
  priceCents: number,
  steps: DiscountStep<T>[],
  maxDiscountPercent?: number | null,
) {
  const cap =
    maxDiscountPercent != null &&
    maxDiscountPercent > 0 &&
    maxDiscountPercent < 100
      ? Math.floor((priceCents * maxDiscountPercent) / 100)
      : priceCents;
  let remaining = priceCents;
  let total = 0;
  const applied: { ref: T; cents: number }[] = [];
  for (const step of steps) {
    const room = Math.min(remaining, cap - total);
    if (room <= 0) break;
    const cents = Math.max(0, Math.min(step.compute(remaining), room));
    if (cents > 0) {
      applied.push({ ref: step.ref, cents });
      total += cents;
      remaining -= cents;
    }
  }
  return { applied, totalCents: total, finalCents: priceCents - total };
}
