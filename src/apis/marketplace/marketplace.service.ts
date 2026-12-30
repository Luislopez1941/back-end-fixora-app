import { searchScore, searchWords } from './search-text';

/** Por palabra: como se escribió (sin signos) y sin acentos, para buscar en la base con `contains`. */
const wordVariants = (q: string) =>
  q
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .map((raw) => {
      const plain = raw.replace(/[^\p{L}\p{N}]/gu, '');
      const noAccent = plain.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return [...new Set([plain, noAccent].filter(Boolean))];
    })
    .filter((v) => v.length > 0);
import { Injectable, NotFoundException } from '@nestjs/common';
import { CatalogItemType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import {
  MarketplaceItemsDto,
  MarketplaceQueryDto,
} from './dto/marketplace.dto';
import {
  BRANCH_FIELDS,
  USER_FIELDS,
  companyInZone,
  distanceKm,
  locationOr,
  locationTerms,
  itemDistance,
  professionFilter,
  storeDistance,
  storePoints,
  textMatches,
} from './location-match';

const PAGE_SIZE = 10;
/**
 * Vendedores sin tienda (personas con artículos que no pertenecen a ninguna tienda). Apagado: en el Marketplace solo
 * salen tiendas; la app de profesionales pide crear la tienda al subir el primer producto. Para volver a mostrarlos,
 * cambiar a true (no hace falta tocar nada más).
 */
export const INCLUDE_INDEPENDENT_SELLERS = false;
/** Tope de candidatos por consulta de tiendas (se ordenan por cercanía en memoria y luego se pagina). */
const STORE_CANDIDATES = 300;
/** Artículos de la zona que se califican al buscar (la búsqueda ordena por relevancia en código). */
const SEARCH_CANDIDATES = 2000;
const PREVIEW_ITEMS = 3;

const isHttp = (v?: string | null) => !!v && /^https?:\/\//i.test(v);
const ARTICLE = CatalogItemType.article;

/** Foto principal + galería (URLs http, sin repetir). */
const galleryOf = (main: string | null, gallery: unknown): string[] => {
  const list = [
    main,
    ...(Array.isArray(gallery)
      ? gallery.map((g: unknown) => {
          if (typeof g === 'string') return g;
          const url = (g as { url?: unknown } | null)?.url;
          return typeof url === 'string' ? url : null;
        })
      : []),
  ].filter((u): u is string => isHttp(u));
  return [...new Set(list)].slice(0, 10);
};

/**
 * Tallas/colores de un producto del ERP (vienen en template_data.erp.variations al sincronizar). El ERP no manda
 * existencias a la app, así que se muestran todas como disponibles y sin "Quedan N".
 */
const erpAvailability = (templateData: unknown) => {
  const erp = (templateData as any)?.erp;
  const raw: any[] = Array.isArray(erp?.variations) ? erp.variations : [];
  const variants = raw
    .filter((v) => v && v.active !== false)
    .map((v, i) => {
      const size = (v.option1 ?? v.size ?? '').toString().trim() || null;
      const color = (v.option2 ?? v.color ?? '').toString().trim() || null;
      const images: unknown[] = Array.isArray(v.images) ? v.images : [];
      const image =
        images.find((u): u is string => typeof u === 'string' && isHttp(u)) ??
        null;
      return {
        id: Number(v.id) || -(i + 1),
        label:
          v.label ||
          [size, color].filter(Boolean).join(' / ') ||
          `Opción ${i + 1}`,
        option1: size,
        option2: color,
        color_hex:
          typeof v.colorHex === 'string' && /^#[0-9a-f]{3,8}$/i.test(v.colorHex)
            ? v.colorHex
            : null,
        price:
          v.price != null && Number.isFinite(Number(v.price))
            ? Number(v.price)
            : null,
        available: true,
        left: null,
        image,
      };
    });
  if (variants.length === 0) return null;
  return {
    tracked: false,
    available: true,
    left: null,
    option1_name: 'Talla',
    option2_name: 'Color',
    variants,
  };
};

const OWNER_SELECT = {
  id: true,
  type_user: true,
  first_name: true,
  first_surname: true,
  profilePhoto: true,
  rating: true,
  reviewsCount: true,
  verified: true,
  professions: true,
  calendar_enabled: true,
  send_proposal_enabled: true,
  location_lat: true,
  location_lng: true,
  location_city: true,
  location_state: true,
  location_address: true,
  work_location: true,
  work_location_status: true,
} as const;

/** Punto público de atención del dueño (el que muestra en su mapa), nunca su domicilio. */
const publicPoint = (o: Owner) => {
  const w = o.work_location_status ? (o.work_location as any) : null;
  const lat = Number(w?.latitude);
  const lng = Number(w?.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && w?.latitude != null
    ? { lat, lng, note: w?.note ?? null }
    : null;
};

const round1 = (n: number | null) =>
  n == null ? null : Math.round(n * 10) / 10;

const BRANCH_PUBLIC = {
  id: true,
  name: true,
  address: true,
  location_city: true,
  location_state: true,
  location_lat: true,
  location_lng: true,
  phone: true,
  is_main: true,
} as const;

type Owner = Prisma.UserGetPayload<{ select: typeof OWNER_SELECT }>;
type StorePointRow = { id: number; points: ReturnType<typeof storePoints> };
type Branch = Prisma.CompanyBranchGetPayload<{ select: typeof BRANCH_PUBLIC }>;

const fullName = (o: Pick<Owner, 'first_name' | 'first_surname'>) =>
  [o.first_name, o.first_surname].filter(Boolean).join(' ').trim() ||
  'Vendedor';

/** Datos públicos del dueño (sin correo ni teléfono). "Ofrece servicios" = tiene agenda o recibe propuestas. */
const ownerOut = (o: Owner) => ({
  user_id: o.id,
  type_user: o.type_user ?? 'worker',
  name: fullName(o),
  photo: isHttp(o.profilePhoto) ? o.profilePhoto : null,
  offers_services:
    o.type_user === 'worker' &&
    (o.calendar_enabled || o.send_proposal_enabled) &&
    Array.isArray(o.professions) &&
    o.professions.length > 0,
});

/**
 * Marketplace de la app de clientes (público, sin sesión). Solo artículos (los servicios siguen en "Buscar").
 * Vendedores: tiendas (`companies`, una tarjeta por tienda aunque tenga varias sucursales) y vendedores sin tienda
 * (personas con artículos que no pertenecen a ninguna tienda).
 */
@Injectable()
export class MarketplaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  /**
   * Distancia del cliente a cada tienda activa (su ubicación, sus sucursales o, sin ninguna, el punto público del
   * dueño). Con radio: solo las que tienen algún punto dentro.
   */
  /** Puntos de todas las tiendas (30 s en memoria: cambian poco y se piden en cada búsqueda con ubicación). */
  private pointsCache: { at: number; rows: Promise<StorePointRow[]> } | null =
    null;
  private storePointRows() {
    const now = Date.now();
    if (
      this.pointsCache &&
      process.env.NODE_ENV !== 'test' &&
      now - this.pointsCache.at < 30_000
    )
      return this.pointsCache.rows;
    const rows = this.loadStorePointRows();
    this.pointsCache = { at: now, rows };
    rows.catch(() => (this.pointsCache = null));
    return rows;
  }

  private async storeDistances(lat: number, lng: number, radiusKm?: number) {
    const rows = await this.storePointRows();
    const out = new Map<number, ReturnType<typeof storeDistance>>();
    for (const c of rows) {
      const d = storeDistance(c.points, lat, lng);
      if (radiusKm != null && (d.nearestKm == null || d.nearestKm > radiusKm))
        continue;
      out.set(c.id, d);
    }
    return out;
  }

  private async loadStorePointRows(): Promise<StorePointRow[]> {
    const rows = await this.prisma.company.findMany({
      where: { is_active: true },
      take: 5000,
      select: {
        id: true,
        location_lat: true,
        location_lng: true,
        branches: {
          where: { is_active: true },
          select: { id: true, location_lat: true, location_lng: true },
        },
        owner: {
          select: { work_location: true, work_location_status: true },
        },
      },
    });
    return rows.map((c) => ({
      id: c.id,
      points: storePoints({
        ...c,
        ownerPoint: c.owner ? publicPoint(c.owner as Owner) : null,
      }),
    }));
  }

  private pickBranch(
    branches: Branch[],
    terms: ReturnType<typeof locationTerms>,
    lat?: number,
    lng?: number,
  ): (Branch & { distance_km: number | null }) | null {
    if (branches.length === 0) return null;
    if (lat != null && lng != null) {
      const withD = branches.map((b) => ({
        ...b,
        distance_km:
          b.location_lat != null && b.location_lng != null
            ? distanceKm(lat, lng, b.location_lat, b.location_lng)
            : null,
      }));
      withD.sort(
        (a, b) => (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity),
      );
      return { ...withD[0], distance_km: round1(withD[0].distance_km) };
    }
    const inZone = branches.find((b) =>
      textMatches(terms, b.address, b.location_city, b.location_state),
    );
    const main = branches.find((b) => b.is_main);
    return { ...(inZone ?? main ?? branches[0]), distance_km: null };
  }

  async stores(dto: MarketplaceQueryDto) {
    const terms = locationTerms(dto.location);
    const prof = professionFilter(dto.profession_id);
    const q = dto.q?.trim();
    const page = dto.page ?? 1;

    const lat = dto.lat;
    const lng = dto.lng;
    const hasCoords = lat != null && lng != null;
    // "Cerca de mí": con coordenadas y radio manda la distancia, no el nombre de la ciudad
    const near =
      hasCoords && dto.radius_km != null
        ? await this.storeDistances(lat, lng, dto.radius_km)
        : null;

    const companyAnd: any[] = [{ is_active: true }];
    if (near) companyAnd.push({ id: { in: [...near.keys()] } });
    else if (terms) companyAnd.push(companyInZone(terms));
    if (prof) companyAnd.push({ OR: [prof, { owner: prof }] });
    if (q) {
      // Cada palabra debe aparecer (nombre de la tienda, etiquetas o algún producto); sin importar mayúsculas
      for (const w of wordVariants(q)) {
        companyAnd.push({
          OR: w.flatMap((v) => [
            { trade_name: { contains: v, mode: 'insensitive' } },
            { legal_name: { contains: v, mode: 'insensitive' } },
            { search_tags: { contains: v, mode: 'insensitive' } },
            {
              catalogItems: {
                some: {
                  is_active: true,
                  item_type: ARTICLE,
                  title: { contains: v, mode: 'insensitive' },
                },
              },
            },
          ]),
        });
      }
    }

    const sellerAnd: any[] = [
      {
        catalogItems: {
          some: { is_active: true, item_type: ARTICLE, company_id: null },
        },
      },
    ];
    if (terms) sellerAnd.push({ OR: locationOr(terms, USER_FIELDS) });
    if (prof) sellerAnd.push(prof);
    if (q) {
      sellerAnd.push({
        OR: [
          { first_name: { contains: q, mode: 'insensitive' } },
          { first_surname: { contains: q, mode: 'insensitive' } },
          {
            catalogItems: {
              some: {
                is_active: true,
                item_type: ARTICLE,
                company_id: null,
                title: { contains: q, mode: 'insensitive' },
              },
            },
          },
        ],
      });
    }

    const [companies, sellers] = await Promise.all([
      this.prisma.company.findMany({
        where: { AND: companyAnd },
        take: STORE_CANDIDATES,
        orderBy: { id: 'asc' },
        select: {
          id: true,
          trade_name: true,
          legal_name: true,
          description: true,
          logo_url: true,
          location_lat: true,
          location_lng: true,
          location_city: true,
          location_address: true,
          owner: { select: OWNER_SELECT },
          branches: { where: { is_active: true }, select: BRANCH_PUBLIC },
          _count: {
            select: {
              catalogItems: { where: { is_active: true, item_type: ARTICLE } },
            },
          },
        },
      }),
      // Sin vendedores sueltos (INCLUDE_INDEPENDENT_SELLERS): no se consulta
      INCLUDE_INDEPENDENT_SELLERS
        ? this.prisma.user.findMany({
            where: { AND: sellerAnd },
            take: STORE_CANDIDATES,
            orderBy: { id: 'asc' },
            select: {
              ...OWNER_SELECT,
              _count: {
                select: {
                  catalogItems: {
                    where: {
                      is_active: true,
                      item_type: ARTICLE,
                      company_id: null,
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const dist = (aLat?: number | null, aLng?: number | null) =>
      lat != null && lng != null && aLat != null && aLng != null
        ? round1(distanceKm(lat, lng, aLat, aLng))
        : null;

    const cards = [
      ...companies.map((c) => {
        const nearest = this.pickBranch(c.branches, terms, lat, lng);
        // Sin sucursales: ubicación de la tienda o, si no tiene, el punto público del dueño (nunca su domicilio)
        const ownerPt = publicPoint(c.owner);
        const ownLat = c.location_lat ?? ownerPt?.lat;
        const ownLng = c.location_lng ?? ownerPt?.lng;
        return {
          kind: 'store' as const,
          company_id: c.id,
          name: c.trade_name?.trim() || c.legal_name,
          logo_url: isHttp(c.logo_url) ? c.logo_url : null,
          description: c.description,
          rating: c.owner.rating ?? 0,
          reviews: c.owner.reviewsCount ?? 0,
          verified: c.owner.verified,
          professions: Array.isArray(c.owner.professions)
            ? c.owner.professions
            : [],
          owner: ownerOut(c.owner),
          city:
            nearest?.location_city ??
            c.location_city ??
            c.owner.location_city ??
            null,
          branches_count: c.branches.length,
          nearest_branch: nearest
            ? {
                id: nearest.id,
                name: nearest.name,
                city: nearest.location_city,
                distance_km: nearest.distance_km,
              }
            : null,
          distance_km:
            nearest?.distance_km != null
              ? Math.min(
                  nearest.distance_km,
                  dist(c.location_lat, c.location_lng) ?? Infinity,
                )
              : dist(ownLat, ownLng),
          items_total: c._count.catalogItems,
        };
      }),
      ...sellers.map((s) => ({
        kind: 'seller' as const,
        company_id: null,
        name: fullName(s),
        logo_url: isHttp(s.profilePhoto) ? s.profilePhoto : null,
        description: null,
        rating: s.rating ?? 0,
        reviews: s.reviewsCount ?? 0,
        verified: s.verified,
        professions: Array.isArray(s.professions) ? s.professions : [],
        owner: ownerOut(s),
        city: s.location_city ?? null,
        branches_count: 0,
        nearest_branch: null,
        distance_km: dist(s.location_lat, s.location_lng),
        items_total: s._count.catalogItems,
      })),
    ];

    // Más cerca primero si hay coordenadas; si no, las que tienen productos y mejor calificación
    cards.sort((a, b) => {
      if (a.distance_km != null || b.distance_km != null) {
        return (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity);
      }
      return (
        Number(b.items_total > 0) - Number(a.items_total > 0) ||
        b.rating - a.rating ||
        b.reviews - a.reviews ||
        b.items_total - a.items_total
      );
    });

    const shown =
      near && dto.radius_km != null
        ? cards.filter(
            (c) => c.distance_km != null && c.distance_km <= dto.radius_km!,
          )
        : cards;
    const total = shown.length;
    const pageCards = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    // 3 artículos de muestra por tarjeta (solo de la página pedida)
    const previews = await Promise.all(
      pageCards.map((c) =>
        this.prisma.catalogItem.findMany({
          where: {
            is_active: true,
            item_type: ARTICLE,
            ...(c.kind === 'store'
              ? {
                  company_id: c.company_id,
                  OR: [{ branch_id: null }, { branch: { is_active: true } }],
                }
              : { user_id: c.owner.user_id, company_id: null }),
          },
          orderBy: { created_at: 'desc' },
          take: PREVIEW_ITEMS,
          select: { id: true, title: true, main_image_url: true },
        }),
      ),
    );

    return {
      status: 'success',
      data: {
        stores: pageCards.map((c, i) => ({
          ...c,
          items_preview: previews[i].map((p) => ({
            id: p.id,
            title: p.title,
            image: p.main_image_url,
          })),
        })),
        pagination: {
          page,
          pageSize: PAGE_SIZE,
          total,
          totalPages: Math.ceil(total / PAGE_SIZE),
        },
      },
    };
  }

  async items(dto: MarketplaceItemsDto) {
    const terms = locationTerms(dto.location);
    const prof = professionFilter(dto.profession_id);
    const q = dto.q?.trim();
    const page = dto.page ?? 1;

    const and: any[] = [{ is_active: true, item_type: ARTICLE }];
    const general = dto.company_id == null && dto.seller_user_id == null;
    const hasCoords = dto.lat != null && dto.lng != null;
    const radius = hasCoords ? dto.radius_km : undefined;
    // Distancia a cada tienda (para "a 1.2 km", ordenar por cercanía y el radio "Cerca de mí")
    const dists =
      general && hasCoords
        ? await this.storeDistances(dto.lat!, dto.lng!, radius)
        : null;

    if (dto.company_id != null) {
      // Página de una tienda: sus artículos; con sucursal, los de esa sucursal y los de "todas"
      and.push({ company_id: dto.company_id, company: { is_active: true } });
      and.push(
        dto.branch_id != null
          ? {
              OR: [
                { branch_id: null },
                { branch_id: dto.branch_id, branch: { is_active: true } },
              ],
            }
          : { OR: [{ branch_id: null }, { branch: { is_active: true } }] },
      );
    } else if (dto.seller_user_id != null) {
      and.push({ user_id: dto.seller_user_id, company_id: null });
    } else {
      // Marketplace general: artículos de tiendas en la zona (respetando "solo en sucursal X") o de vendedores sin
      // tienda en la zona
      const storeCond: any[] = [{ is_active: true }];
      if (dists && radius != null)
        storeCond.push({ id: { in: [...dists.keys()] } });
      else if (terms) storeCond.push(companyInZone(terms));
      if (prof) storeCond.push({ OR: [prof, { owner: prof }] });
      // Con radio, un artículo "solo en sucursal X" sale si esa sucursal (o la tienda) queda dentro
      const nearBranches =
        dists && radius != null
          ? [...dists.values()].flatMap((d) =>
              [...d.byBranch.entries()]
                .filter(
                  ([, km]) => km <= radius || (d.ownKm ?? Infinity) <= radius,
                )
                .map(([id]) => id),
            )
          : null;
      const branchCond = nearBranches
        ? {
            OR: [
              { branch_id: null },
              { branch_id: { in: nearBranches }, branch: { is_active: true } },
            ],
          }
        : terms
          ? {
              OR: [
                { branch_id: null },
                {
                  branch: {
                    is_active: true,
                    OR: locationOr(terms, BRANCH_FIELDS),
                  },
                },
              ],
            }
          : { OR: [{ branch_id: null }, { branch: { is_active: true } }] };
      const sellerCond: any[] = [];
      if (terms) sellerCond.push({ OR: locationOr(terms, USER_FIELDS) });
      if (prof) sellerCond.push(prof);
      and.push({
        OR: [
          { AND: [{ company: { AND: storeCond } }, branchCond] },
          ...(INCLUDE_INDEPENDENT_SELLERS
            ? [
                {
                  company_id: null,
                  ...(sellerCond.length ? { user: { AND: sellerCond } } : {}),
                },
              ]
            : []),
        ],
      });
    }

    if (dto.category_id != null) {
      and.push({
        OR: [
          { category_id: dto.category_id },
          { category: { parent_id: dto.category_id } },
        ],
      });
    }

    const where = { AND: and };

    // Con búsqueda: se califican los artículos de la zona (sin acentos, todas las palabras, por relevancia) y se
    // pagina sobre ese orden. Sin búsqueda: los más recientes.
    let pageIds: number[] | null = null;
    let searchTotal = 0;
    const searching = !!q && searchWords(q).length > 0;
    if (searching || dists) {
      const candidates = await this.prisma.catalogItem.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: SEARCH_CANDIDATES,
        select: {
          id: true,
          title: true,
          description: true,
          category: {
            select: { name: true, parent: { select: { name: true } } },
          },
          company_id: true,
          branch_id: true,
          company: { select: { trade_name: true, legal_name: true } },
          variants: { where: { is_active: true }, select: { label: true } },
        },
      });
      const kmOf = (c: {
        company_id: number | null;
        branch_id: number | null;
      }) =>
        dists && c.company_id != null
          ? (itemDistance(dists.get(c.company_id), c.branch_id) ?? Infinity)
          : Infinity;
      const ranked = candidates
        .map((c, i) => ({
          id: c.id,
          i,
          km: kmOf(c),
          score: !searching
            ? 1
            : searchScore(
                {
                  title: c.title,
                  description: c.description,
                  category: [c.category?.name, c.category?.parent?.name]
                    .filter(Boolean)
                    .join(' '),
                  variants: (c.variants ?? []).map((v) => v.label),
                  store: c.company?.trade_name || c.company?.legal_name || null,
                },
                q!,
              ),
        }))
        .filter((r) => r.score > 0)
        // Relevancia primero (si se buscó), luego lo más cercano, luego lo más reciente
        .sort((a, b) => b.score - a.score || a.km - b.km || a.i - b.i);
      searchTotal = ranked.length;
      pageIds = ranked
        .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
        .map((r) => r.id);
    }

    const [found, counted] = await Promise.all([
      this.prisma.catalogItem.findMany({
        where: pageIds ? { id: { in: pageIds } } : where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        ...(pageIds ? {} : { skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
        select: {
          id: true,
          title: true,
          description: true,
          main_image_url: true,
          gallery_images: true,
          template_data: true,
          is_erp_synced: true,
          base_price: true,
          currency: true,
          has_variable_price: true,
          category_id: true,
          user_id: true,
          company: {
            select: {
              id: true,
              trade_name: true,
              legal_name: true,
              logo_url: true,
            },
          },
          company_id: true,
          branch_id: true,
          branch: { select: { id: true, name: true } },
          user: {
            select: {
              id: true,
              type_user: true,
              first_name: true,
              first_surname: true,
              profilePhoto: true,
            },
          },
        },
      }),
      pageIds
        ? Promise.resolve(searchTotal)
        : this.prisma.catalogItem.count({ where }),
    ]);
    // Con búsqueda se respeta el orden por relevancia
    const rows = pageIds
      ? pageIds
          .map((id) => found.find((r) => r.id === id))
          .filter((r): r is (typeof found)[number] => !!r)
      : found;
    const total = counted;
    // Existencias y tallas/colores (Agotado, "Quedan 2", tallas apagadas sin existencia)
    const availability = await this.inventory.publicAvailability(
      rows.map((r) => r.id),
    );

    return {
      status: 'success',
      data: {
        items: rows.map((r) => ({
          inventory:
            availability.get(r.id) ??
            (r.is_erp_synced ? erpAvailability(r.template_data) : null),
          id: r.id,
          title: r.title,
          description: r.description,
          image: r.main_image_url,
          images: galleryOf(r.main_image_url, r.gallery_images),
          base_price: r.base_price != null ? Number(r.base_price) : null,
          currency: r.currency,
          has_variable_price: r.has_variable_price,
          category_id: r.category_id,
          owner_user_id: r.user_id,
          owner_type_user: r.user.type_user ?? 'worker',
          seller: r.company
            ? {
                kind: 'store' as const,
                company_id: r.company.id,
                name: r.company.trade_name?.trim() || r.company.legal_name,
                logo_url: isHttp(r.company.logo_url)
                  ? r.company.logo_url
                  : null,
              }
            : {
                kind: 'seller' as const,
                company_id: null,
                name: fullName(r.user),
                logo_url: isHttp(r.user.profilePhoto)
                  ? r.user.profilePhoto
                  : null,
              },
          branch: r.branch,
          distance_km:
            dists && r.company_id != null
              ? round1(itemDistance(dists.get(r.company_id), r.branch_id))
              : null,
        })),
        pagination: {
          page,
          pageSize: PAGE_SIZE,
          total,
          totalPages: Math.ceil(total / PAGE_SIZE),
        },
      },
    };
  }

  /** Categorías de la tienda que tienen productos visibles (para los chips de la página de la tienda). */
  async storeCategories(companyId: number) {
    const rows = await this.prisma.catalogCategory.findMany({
      where: {
        company_id: companyId,
        is_active: true,
        level: { gt: 0 },
        OR: [
          {
            catalogItems: {
              some: {
                company_id: companyId,
                is_active: true,
                item_type: ARTICLE,
              },
            },
          },
          {
            children: {
              some: {
                is_active: true,
                catalogItems: {
                  some: {
                    company_id: companyId,
                    is_active: true,
                    item_type: ARTICLE,
                  },
                },
              },
            },
          },
        ],
      },
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, parent_id: true },
    });
    // Solo el primer nivel como chips (cada uno incluye sus subcategorías al filtrar)
    const ids = new Set(rows.map((r) => r.id));
    return {
      status: 'success',
      data: rows
        .filter((r) => !r.parent_id || !ids.has(r.parent_id))
        .map((r) => ({ id: r.id, name: r.name })),
    };
  }

  /** Página pública de una tienda: datos, dueño, sucursales activas con horario. Los artículos van por items(). */
  async storeDetail(companyId: number) {
    const c = await this.prisma.company.findFirst({
      where: { id: companyId, is_active: true },
      select: {
        id: true,
        trade_name: true,
        legal_name: true,
        description: true,
        logo_url: true,
        location_address: true,
        location_city: true,
        location_lat: true,
        location_lng: true,
        phone: true,
        owner: { select: OWNER_SELECT },
        businessHours: {
          where: { is_active: true, branch_id: null },
          orderBy: { day_of_week: 'asc' },
          select: { day_of_week: true, open_time: true, close_time: true },
        },
        branches: {
          where: { is_active: true },
          orderBy: [{ is_main: 'desc' }, { id: 'asc' }],
          select: {
            ...BRANCH_PUBLIC,
            businessHours: {
              where: { is_active: true },
              orderBy: { day_of_week: 'asc' },
              select: { day_of_week: true, open_time: true, close_time: true },
            },
          },
        },
        _count: {
          select: {
            catalogItems: { where: { is_active: true, item_type: ARTICLE } },
          },
        },
      },
    });
    if (!c) throw new NotFoundException('Tienda no encontrada');
    const o = c.owner;
    return {
      status: 'success',
      data: {
        kind: 'store',
        company_id: c.id,
        name: c.trade_name?.trim() || c.legal_name,
        logo_url: isHttp(c.logo_url) ? c.logo_url : null,
        description: c.description,
        rating: o.rating ?? 0,
        reviews: o.reviewsCount ?? 0,
        verified: o.verified,
        owner: ownerOut(o),
        items_total: c._count.catalogItems,
        // Sin sucursales, la tienda es un solo local: su dirección o la del dueño
        // Sin sucursales, la tienda es un solo local: su dirección o el punto público de atención del dueño (nunca
        // su domicilio particular)
        location:
          c.branches.length === 0
            ? (() => {
                const p = publicPoint(o);
                const hasOwn = c.location_lat != null && c.location_lng != null;
                return {
                  address: c.location_address ?? p?.note ?? null,
                  city: c.location_city ?? o.location_city,
                  lat: hasOwn ? c.location_lat : (p?.lat ?? null),
                  lng: hasOwn ? c.location_lng : (p?.lng ?? null),
                  phone: c.phone,
                  hours: c.businessHours,
                };
              })()
            : null,
        branches: c.branches.map(({ businessHours, ...b }) => ({
          ...b,
          hours: businessHours,
        })),
      },
    };
  }

  /** Vendedor sin tienda: su perfil público mínimo para la página de "tienda". */
  async sellerDetail(userId: number) {
    const o = await this.prisma.user.findUnique({
      where: { id: userId },
      select: OWNER_SELECT,
    });
    if (!o) throw new NotFoundException('Vendedor no encontrado');
    const items = await this.prisma.catalogItem.count({
      where: {
        user_id: userId,
        company_id: null,
        is_active: true,
        item_type: ARTICLE,
      },
    });
    return {
      status: 'success',
      data: {
        kind: 'seller',
        company_id: null,
        name: fullName(o),
        logo_url: isHttp(o.profilePhoto) ? o.profilePhoto : null,
        description: null,
        rating: o.rating ?? 0,
        reviews: o.reviewsCount ?? 0,
        verified: o.verified,
        owner: ownerOut(o),
        items_total: items,
        location: {
          address: publicPoint(o)?.note ?? null,
          city: o.location_city,
          lat: publicPoint(o)?.lat ?? null,
          lng: publicPoint(o)?.lng ?? null,
          phone: null,
          hours: [],
        },
        branches: [],
      },
    };
  }
}
