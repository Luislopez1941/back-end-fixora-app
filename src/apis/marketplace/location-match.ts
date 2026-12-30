/**
 * Filtros de ubicación del Marketplace con la misma regla que POST user/search: place_id exacto o texto parcial
 * (con y sin acentos) en dirección, ciudad o estado. Columnas con índice trigram/B-tree.
 */
export interface MarketLocation {
  place_id?: string;
  description?: string;
  main_text?: string;
}

const stripAccents = (v?: string) =>
  (v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const unique = (values: (string | undefined)[]) => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const t = v?.trim();
    if (!t) continue;
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
};

const ilike = (field: string, value: string) => ({
  [field]: { contains: value, mode: 'insensitive' as const },
});

export const locationTerms = (loc?: MarketLocation | null) => {
  if (!loc) return null;
  const placeId = loc.place_id?.trim() || undefined;
  const description = unique([loc.description, stripAccents(loc.description)]);
  const main = unique([loc.main_text, stripAccents(loc.main_text)]);
  if (!placeId && description.length === 0 && main.length === 0) return null;
  return { placeId, description, main };
};

type Terms = NonNullable<ReturnType<typeof locationTerms>>;

/** OR de Prisma para una tabla con columnas de dirección/ciudad/estado (users, companies, company_branches). */
export const locationOr = (
  t: Terms,
  fields: { address: string; city: string; state: string },
) => {
  const or: any[] = [];
  if (t.placeId) or.push({ location_place_id: t.placeId });
  for (const d of t.description) or.push(ilike(fields.address, d));
  for (const m of t.main)
    or.push(
      ilike(fields.address, m),
      ilike(fields.city, m),
      ilike(fields.state, m),
    );
  return or;
};

export const USER_FIELDS = {
  address: 'location_address',
  city: 'location_city',
  state: 'location_state',
};
export const COMPANY_FIELDS = USER_FIELDS;
export const BRANCH_FIELDS = {
  address: 'address',
  city: 'location_city',
  state: 'location_state',
};

/** ¿Este texto de dirección cae en la zona pedida? (para elegir la sucursal "de tu zona" cuando no hay coordenadas) */
export const textMatches = (
  t: Terms | null,
  ...values: (string | null | undefined)[]
) => {
  if (!t) return false;
  const hay = values.filter(Boolean).map((v) => stripAccents(v!).toLowerCase());
  const needles = [...t.main, ...t.description].map((n) =>
    stripAccents(n).toLowerCase(),
  );
  return needles.some((n) => hay.some((h) => h.includes(n)));
};

/**
 * Tienda en la zona: su propia dirección, la de cualquier sucursal activa o, si la tienda no tiene dirección ni
 * sucursales, la del dueño (una tienda sin sucursales usa la dirección de su perfil).
 */
export const companyInZone = (t: Terms) => ({
  OR: [
    ...locationOr(t, COMPANY_FIELDS),
    {
      branches: { some: { is_active: true, OR: locationOr(t, BRANCH_FIELDS) } },
    },
    {
      location_address: null,
      location_city: null,
      branches: { none: { is_active: true } },
      owner: { OR: locationOr(t, USER_FIELDS) },
    },
  ],
});

/** Mismo filtro de oficio que user/search: el id puede estar guardado como número o como texto. */
export const professionFilter = (id?: number | null) =>
  id != null
    ? {
        OR: [
          { professions: { array_contains: [{ id: Number(id) }] } },
          { professions: { array_contains: [{ id: String(id) }] } },
        ],
      }
    : null;

export const distanceKm = (
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
) => {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

export type GeoPoint = { lat: number; lng: number };

const point = (lat?: unknown, lng?: unknown): GeoPoint | null => {
  if (lat == null || lng == null) return null;
  const a = Number(lat);
  const b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) ? { lat: a, lng: b } : null;
};

/**
 * Dónde está una tienda, para medir distancias:
 * - su propia ubicación, si la tiene;
 * - cada sucursal activa con coordenadas (cuentas empresa);
 * - si no tiene ninguna de las dos, el punto público del profesional dueño ("Mi ubicación" que muestra en su mapa),
 *   nunca su domicilio.
 */
export const storePoints = (c: {
  location_lat?: unknown;
  location_lng?: unknown;
  branches?: { id: number; location_lat?: unknown; location_lng?: unknown }[];
  ownerPoint?: GeoPoint | null;
}) => {
  const branches = (c.branches ?? [])
    .map((b) => ({ id: b.id, p: point(b.location_lat, b.location_lng) }))
    .filter((b): b is { id: number; p: GeoPoint } => !!b.p);
  const own =
    point(c.location_lat, c.location_lng) ??
    (branches.length ? null : (c.ownerPoint ?? null));
  return { own, branches };
};

/** Distancias de una tienda al cliente: la más cercana de todas y la de cada sucursal. null = no se puede medir. */
export const storeDistance = (
  pts: ReturnType<typeof storePoints>,
  lat: number,
  lng: number,
) => {
  const ownKm = pts.own ? distanceKm(lat, lng, pts.own.lat, pts.own.lng) : null;
  const byBranch = new Map<number, number>();
  for (const b of pts.branches)
    byBranch.set(b.id, distanceKm(lat, lng, b.p.lat, b.p.lng));
  const all = [...byBranch.values(), ...(ownKm != null ? [ownKm] : [])];
  return {
    nearestKm: all.length ? Math.min(...all) : null,
    ownKm,
    byBranch,
  };
};

/** Distancia de un artículo: la de su sucursal si es "solo en sucursal X"; si no, la del punto más cercano. */
export const itemDistance = (
  d: ReturnType<typeof storeDistance> | undefined,
  branchId: number | null,
) => {
  if (!d) return null;
  if (branchId != null) return d.byBranch.get(branchId) ?? d.ownKm;
  return d.nearestKm;
};

export const RADIUS_OPTIONS_KM = [2, 5, 10, 25] as const;
