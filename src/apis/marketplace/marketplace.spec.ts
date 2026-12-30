/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any -- base falsa en memoria para pruebas */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { SupabaseStorageService } from '../storage/supabase-storage.service';
import { GoogleMapsService } from '../google-maps/google-maps.service';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { MarketplaceController } from './marketplace.controller';
import { MarketplaceService } from './marketplace.service';
import { MyStoresController } from './my-stores.controller';
import { MyStoresService } from './my-stores.service';
import { InventoryService } from '../inventory/inventory.service';

// ---------- Base en memoria (nunca la real) ----------
const db: any = {};
const calls: any[] = [];
const reset = () => {
  db.users = [
    {
      id: 7,
      first_name: 'Luis',
      first_surname: 'Lopez',
      professions: [{ id: 30, name: 'Barbero' }],
      type_user: 'worker',
      rating: 4.5,
      reviewsCount: 3,
      verified: true,
      profilePhoto: 'https://img/luis.jpg',
      calendar_enabled: true,
      send_proposal_enabled: true,
      location_lat: 21.16,
      location_lng: -86.85,
      location_city: 'Cancún',
      location_state: 'Q.R.',
      location_address: 'Mi casa 123',
      work_location_status: true,
      work_location: { latitude: 21.17, longitude: -86.84, note: 'Local 5' },
      email: 'secreto@x.com',
      phone: '999',
    },
    {
      id: 8,
      first_name: 'Ana',
      first_surname: 'Ruiz',
      professions: [],
      type_user: 'worker',
      rating: 0,
      reviewsCount: 0,
      verified: false,
      profilePhoto: null,
      calendar_enabled: false,
      send_proposal_enabled: false,
      location_lat: 21.2,
      location_lng: -86.9,
      location_city: 'Cancún',
      location_state: 'Q.R.',
      location_address: 'Casa Ana',
      work_location_status: false,
      work_location: null,
    },
  ];
  db.companies = [];
  db.branches = [];
  db.hours = [];
  db.items = [
    {
      id: 100,
      user_id: 7,
      company_id: null,
      branch_id: null,
      item_type: 'article',
      is_active: true,
      title: 'Cera',
      is_erp_synced: false,
    },
    {
      id: 101,
      user_id: 7,
      company_id: null,
      branch_id: null,
      item_type: 'service',
      is_active: true,
      title: 'Corte',
      is_erp_synced: false,
    },
    {
      id: 102,
      user_id: 8,
      company_id: null,
      branch_id: null,
      item_type: 'article',
      is_active: true,
      title: 'Pulsera',
      is_erp_synced: false,
    },
    {
      id: 103,
      user_id: 7,
      company_id: null,
      branch_id: null,
      item_type: 'article',
      is_active: true,
      title: 'ERP item',
      is_erp_synced: true,
      gallery_images: [
        'https://img/a.jpg',
        'data:no',
        { url: 'https://img/b.jpg' },
      ],
      template_data: {
        erp: {
          variations: [
            {
              id: 1,
              size: 'M',
              color: 'Negro',
              colorHex: '#000000',
              images: ['https://img/m.jpg'],
            },
            {
              id: 2,
              size: 'G',
              color: 'Negro',
              colorHex: '#000000',
              images: [],
            },
            {
              id: 3,
              size: 'CH',
              color: 'Rojo',
              colorHex: 'rojo',
              active: false,
            },
          ],
        },
      },
    },
  ];
  db.erp = null;
  db.membership = null;
  calls.length = 0;
};
const pickSel = (o: any, sel?: any) => {
  if (!sel || !o) return o;
  const out: any = {};
  for (const k of Object.keys(sel)) if (k in o) out[k] = o[k];
  return out;
};
const ownerOf = (c: any) => db.users.find((u: any) => u.id === c.owner_user_id);
const prisma: any = {
  $transaction: async (ops: any[]) => Promise.all(ops),
  erpConnection: { findUnique: async () => db.erp },
  inventoryStock: { groupBy: async () => [] },
  inventoryItemSettings: { findMany: async () => [] },
  userCompanyMembership: { findFirst: async () => db.membership ?? null },
  user: {
    findUnique: async ({ where }: any) =>
      db.users.find((u: any) => u.id === where.id) ?? null,
    update: async () => ({}),
    findMany: async () =>
      db.users
        .filter((u: any) =>
          db.items.some(
            (i: any) =>
              i.user_id === u.id &&
              i.company_id == null &&
              i.item_type === 'article' &&
              i.is_active,
          ),
        )
        .map((u: any) => ({
          ...u,
          _count: {
            catalogItems: db.items.filter(
              (i: any) =>
                i.user_id === u.id &&
                i.company_id == null &&
                i.item_type === 'article',
            ).length,
          },
        })),
  },
  company: {
    count: async ({ where }: any) =>
      db.companies.filter((c: any) => c.owner_user_id === where.owner_user_id)
        .length,
    findUnique: async ({ where, select }: any) => {
      const c = db.companies.find((x: any) => x.id === where.id);
      if (!c) return null;
      if (select?.branches)
        return {
          ...pickSel(c, select),
          branches: db.branches
            .filter((b: any) => b.company_id === c.id)
            .map((b: any) => ({
              ...b,
              businessHours: db.hours.filter((h: any) => h.branch_id === b.id),
            })),
        };
      return pickSel(c, select);
    },
    findFirst: async ({ where }: any) => {
      const c = db.companies.find((x: any) => x.id === where.id && x.is_active);
      if (!c) return null;
      return {
        ...c,
        owner: ownerOf(c),
        businessHours: [],
        branches: db.branches
          .filter((b: any) => b.company_id === c.id && b.is_active)
          .map((b: any) => ({
            ...b,
            businessHours: db.hours.filter((h: any) => h.branch_id === b.id),
          })),
        _count: {
          catalogItems: db.items.filter((i: any) => i.company_id === c.id)
            .length,
        },
      };
    },
    findMany: async ({ where, select }: any) => {
      calls.push({ op: 'company.findMany', where });
      let list = db.companies;
      if (where?.owner_user_id)
        list = list.filter((c: any) => c.owner_user_id === where.owner_user_id);
      if (select?._count?.select?.branches)
        return list.map((c: any) => ({
          ...pickSel(c, select),
          _count: {
            branches: db.branches.filter(
              (b: any) => b.company_id === c.id && b.is_active,
            ).length,
            catalogItems: db.items.filter(
              (i: any) => i.company_id === c.id && i.item_type === 'article',
            ).length,
          },
        }));
      return list
        .filter((c: any) => c.is_active)
        .map((c: any) => ({
          ...c,
          owner: ownerOf(c),
          branches: db.branches.filter(
            (b: any) => b.company_id === c.id && b.is_active,
          ),
          _count: {
            catalogItems: db.items.filter(
              (i: any) => i.company_id === c.id && i.item_type === 'article',
            ).length,
          },
        }));
    },
    create: async ({ data, select }: any) => {
      const c = {
        id: 50 + db.companies.length,
        logo_url: null,
        location_lat: null,
        location_lng: null,
        location_city: null,
        location_address: null,
        ...data,
      };
      db.companies.push(c);
      return pickSel(c, select);
    },
    update: async ({ where, data, select }: any) => {
      const c = db.companies.find((x: any) => x.id === where.id);
      Object.assign(c, data);
      return pickSel(c, select);
    },
  },
  companyBranch: {
    count: async ({ where }: any) =>
      db.branches.filter((b: any) => b.company_id === where.company_id).length,
    create: async ({ data }: any) => {
      const b = {
        id: 200 + db.branches.length,
        address: null,
        location_lat: null,
        location_lng: null,
        location_city: null,
        location_state: null,
        phone: null,
        is_active: true,
        ...data,
      };
      db.branches.push(b);
      return { id: b.id };
    },
    findUnique: async ({ where, select }: any) => {
      const b = db.branches.find((x: any) => x.id === where.id);
      if (!b) return null;
      return select?.businessHours
        ? {
            ...b,
            businessHours: db.hours.filter((h: any) => h.branch_id === b.id),
          }
        : b;
    },
    update: async ({ where, data }: any) =>
      Object.assign(
        db.branches.find((x: any) => x.id === where.id),
        data,
      ),
    updateMany: async ({ where, data }: any) => {
      db.branches
        .filter(
          (b: any) =>
            b.company_id === where.company_id && b.id !== where.id.not,
        )
        .forEach((b: any) => Object.assign(b, data));
      return { count: 1 };
    },
  },
  businessHour: {
    deleteMany: async ({ where }: any) => {
      db.hours = db.hours.filter((h: any) => h.branch_id !== where.branch_id);
      return { count: 0 };
    },
    createMany: async ({ data }: any) => {
      db.hours.push(...data);
      return { count: data.length };
    },
  },
  catalogItem: {
    count: async ({ where }: any) =>
      db.items.filter(
        (i: any) =>
          (where.user_id == null || i.user_id === where.user_id) &&
          (!('company_id' in where) || i.company_id === where.company_id) &&
          i.item_type === 'article',
      ).length,
    updateMany: async ({ where, data }: any) => {
      calls.push({ op: 'item.updateMany', where });
      const hit = db.items.filter(
        (i: any) =>
          i.user_id === where.user_id &&
          i.company_id === where.company_id &&
          i.item_type === where.item_type,
      );
      hit.forEach((i: any) => Object.assign(i, data));
      return { count: hit.length };
    },
    findUnique: async ({ where }: any) =>
      db.items.find((i: any) => i.id === where.id) ?? null,
    update: async ({ where, data }: any) => {
      const i = db.items.find((x: any) => x.id === where.id);
      Object.assign(i, data);
      return { id: i.id, company_id: i.company_id, branch_id: i.branch_id };
    },
    findMany: async ({ where, select }: any) => {
      calls.push({ op: 'item.findMany', where });
      if (!select)
        return db.items.filter((i: any) => i.company_id === where.company_id);
      if (select?.company) {
        return db.items
          .filter((i: any) => i.item_type === 'article')
          .map((i: any) => ({
            ...i,
            description: null,
            main_image_url: null,
            base_price: '150.00',
            currency: 'MXN',
            has_variable_price: false,
            category_id: 1,
            company:
              db.companies.find((c: any) => c.id === i.company_id) ?? null,
            branch: null,
            user: db.users.find((u: any) => u.id === i.user_id),
          }));
      }
      return [{ id: 1, title: 'muestra', main_image_url: 'https://img/1.jpg' }];
    },
  },
};
const storage: any = {
  uploadCompanyPhoto: async (_: string, id: number) =>
    `https://cdn/company-${id}.jpg`,
};
const maps: any = {
  reverseGeocode: async () => ({
    place_id: 'P1',
    formatted_address: 'Av. Tulum 1, Cancún',
    address_components: [
      { types: ['locality'], long_name: 'Cancún' },
      { types: ['administrative_area_level_1'], long_name: 'Quintana Roo' },
    ],
  }),
};

describe('my-stores y marketplace', () => {
  let app: INestApplication;
  let tok: string;
  let tok8: string;
  const H = () => ({ Authorization: `Bearer ${tok}` });
  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test' })],
      controllers: [MarketplaceController, MyStoresController],
      providers: [
        MarketplaceService,
        MyStoresService,
        AppJwtGuard,
        {
          provide: InventoryService,
          useValue: { publicAvailability: async () => new Map() },
        },
        { provide: PrismaService, useValue: prisma },
        { provide: SupabaseStorageService, useValue: storage },
        { provide: GoogleMapsService, useValue: maps },
      ],
    }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
    tok = await mod.get(JwtService).signAsync({ sub: 7 });
    tok8 = await mod.get(JwtService).signAsync({ sub: 8 });
  });
  beforeEach(reset);
  afterAll(() => app.close());
  const S = () => request(app.getHttpServer());

  it('my-stores exige sesión', async () => {
    await S().get('/my-stores').expect(401);
    await S().post('/my-stores').send({}).expect(401);
  });

  it('crear la primera tienda mueve solo los artículos sin tienda (no servicios ni otros usuarios)', async () => {
    const r = await S()
      .post('/my-stores')
      .set(H())
      .send({
        trade_name: ' Blessman ',
        logo_base64: 'data:image/png;base64,AA',
      })
      .expect(201);
    expect(r.body.data).toMatchObject({
      trade_name: 'Blessman',
      logo_url: 'https://cdn/company-50.jpg',
      moved_items: 2,
    });
    expect(db.items.find((i: any) => i.id === 100).company_id).toBe(50);
    expect(db.items.find((i: any) => i.id === 101).company_id).toBeNull();
    expect(db.items.find((i: any) => i.id === 102).company_id).toBeNull();
    const r2 = await S()
      .post('/my-stores')
      .set(H())
      .send({ trade_name: 'Segunda' })
      .expect(201);
    expect(r2.body.data.moved_items).toBe(0);
    const l = await S().get('/my-stores').set(H()).expect(200);
    expect(l.body.data.stores).toHaveLength(2);
    expect(l.body.data.person_name).toBe('Luis Lopez');
  });

  it('no deja editar tiendas ajenas ni mandar campos de más', async () => {
    await S().post('/my-stores').set(H()).send({ trade_name: 'A' }).expect(201);
    await S()
      .patch('/my-stores/50')
      .set({ Authorization: `Bearer ${tok8}` })
      .send({ trade_name: 'robada' })
      .expect(403);
    await S()
      .patch('/my-stores/50')
      .set(H())
      .send({ owner_user_id: 8 })
      .expect(400);
    const r = await S()
      .patch('/my-stores/50')
      .set(H())
      .send({ is_active: false, remove_logo: true })
      .expect(200);
    expect(r.body.data.is_active).toBe(false);
  });

  it('sucursales: la primera es principal, geocodifica, guarda horario y valida horas', async () => {
    await S().post('/my-stores').set(H()).send({}).expect(201);
    // Las sucursales son de las empresas: esta cuenta es empresa (su empresa principal es la 50)
    await S()
      .post('/my-stores/50/branches')
      .set(H())
      .send({ name: 'X' })
      .expect(409);
    db.membership = { company_id: 50 };
    db.branches = [];
    const b1 = await S()
      .post('/my-stores/50/branches')
      .set(H())
      .send({
        location_lat: 21.1,
        location_lng: -86.8,
        phone: '998',
        hours: [{ day_of_week: 1, open_time: '09:00', close_time: '18:00' }],
      })
      .expect(201);
    expect(b1.body.data).toMatchObject({
      name: 'Principal',
      is_main: true,
      location_city: 'Cancún',
      address: 'Av. Tulum 1, Cancún',
      location_place_id: 'P1',
    });
    expect(b1.body.data.hours).toHaveLength(1);
    const b2 = await S()
      .post('/my-stores/50/branches')
      .set(H())
      .send({ name: 'Centro', is_main: true })
      .expect(201);
    expect(b2.body.data.is_main).toBe(true);
    expect(db.branches[0].is_main).toBe(false);
    await S()
      .patch(`/my-stores/50/branches/${b2.body.data.id}`)
      .set(H())
      .send({
        hours: [{ day_of_week: 2, open_time: '18:00', close_time: '09:00' }],
      })
      .expect(400);
    await S()
      .patch(`/my-stores/50/branches/${b2.body.data.id}`)
      .set(H())
      .send({
        hours: [{ day_of_week: 2, open_time: '9am', close_time: '18:00' }],
      })
      .expect(400);
    const off = await S()
      .patch(`/my-stores/50/branches/${b2.body.data.id}`)
      .set(H())
      .send({ is_active: false })
      .expect(200);
    expect(off.body.data.is_active).toBe(false);
    const d = await S().get('/my-stores/50').set(H()).expect(200);
    expect(d.body.data.branches).toHaveLength(2);
  });

  it('tienda del ERP: sucursales y artículos sincronizados en solo lectura', async () => {
    await S().post('/my-stores').set(H()).send({}).expect(201);
    db.erp = { company_id: 50, is_active: true };
    await S()
      .post('/my-stores/50/branches')
      .set(H())
      .send({ name: 'X' })
      .expect(409);
    await S()
      .patch('/my-stores/items/103/placement')
      .set(H())
      .send({ company_id: 50 })
      .expect(409);
    const l = await S().get('/my-stores').set(H()).expect(200);
    expect(l.body.data.stores[0].erp_managed).toBe(true);
  });

  it('asignar artículo: dueño, tienda propia y sucursal de esa tienda', async () => {
    await S().post('/my-stores').set(H()).send({}).expect(201);
    // Las sucursales son de las empresas: esta cuenta es empresa (su empresa principal es la 50)
    await S()
      .post('/my-stores/50/branches')
      .set(H())
      .send({ name: 'X' })
      .expect(409);
    db.membership = { company_id: 50 };
    db.branches = [];
    await S()
      .post('/my-stores/50/branches')
      .set(H())
      .send({ name: 'A' })
      .expect(201);
    await S()
      .patch('/my-stores/items/102/placement')
      .set(H())
      .send({ company_id: 50 })
      .expect(403);
    await S()
      .patch('/my-stores/items/100/placement')
      .set(H())
      .send({ branch_id: 200 })
      .expect(400);
    let r = await S()
      .patch('/my-stores/items/100/placement')
      .set(H())
      .send({ company_id: 50, branch_id: 200 })
      .expect(200);
    expect(r.body.data).toEqual({ id: 100, company_id: 50, branch_id: 200 });
    r = await S()
      .patch('/my-stores/items/100/placement')
      .set(H())
      .send({ company_id: 50, branch_id: null })
      .expect(200);
    expect(r.body.data.branch_id).toBeNull();
  });

  it('marketplace/stores: solo tiendas (sin vendedores sueltos), sucursal más cercana, sin datos privados', async () => {
    await S()
      .post('/my-stores')
      .set(H())
      .send({ trade_name: 'Blessman' })
      .expect(201);
    db.branches.push({
      id: 300,
      company_id: 50,
      name: 'Lejos',
      is_active: true,
      is_main: true,
      location_lat: 20.5,
      location_lng: -87.4,
      location_city: 'Tulum',
    });
    db.branches.push({
      id: 301,
      company_id: 50,
      name: 'Centro',
      is_active: true,
      is_main: false,
      location_lat: 21.161,
      location_lng: -86.851,
      location_city: 'Cancún',
    });
    const r = await S()
      .post('/marketplace/stores')
      .send({ lat: 21.16, lng: -86.85, location: { main_text: 'Cancún' } })
      .expect(200);
    const [first, ...rest] = r.body.data.stores;
    expect(first).toMatchObject({
      kind: 'store',
      name: 'Blessman',
      branches_count: 2,
      nearest_branch: { id: 301, name: 'Centro' },
    });
    expect(first.distance_km).toBeLessThan(1);
    expect(first.owner).toMatchObject({
      name: 'Luis Lopez',
      offers_services: true,
    });
    // Vendedores sin tienda apagados (INCLUDE_INDEPENDENT_SELLERS = false): Ana no aparece
    expect(rest).toHaveLength(0);
    expect(JSON.stringify(r.body)).not.toMatch(
      /secreto@x.com|Mi casa 123|"999"/,
    );
    expect(r.body.data.pagination).toMatchObject({
      page: 1,
      total: 1,
      totalPages: 1,
    });
    expect(first.items_preview).toHaveLength(1);
  });

  it('marketplace/stores: radio "Cerca de mí" por sucursal; tienda sin coordenadas queda fuera', async () => {
    await S()
      .post('/my-stores')
      .set(H())
      .send({ trade_name: 'Blessman' })
      .expect(201);
    db.branches.push({
      id: 301,
      company_id: 50,
      name: 'Centro',
      is_active: true,
      is_main: true,
      location_lat: 21.161,
      location_lng: -86.851,
      location_city: 'Cancún',
    });
    let r = await S()
      .post('/marketplace/stores')
      .send({ lat: 21.16, lng: -86.85, radius_km: 2 })
      .expect(200);
    expect(r.body.data.stores.map((x: any) => x.name)).toEqual(['Blessman']);
    expect(r.body.data.stores[0].distance_km).toBeLessThan(1);
    // Desde Mérida (~300 km) no entra en 25 km
    r = await S()
      .post('/marketplace/stores')
      .send({ lat: 20.97, lng: -89.62, radius_km: 25 })
      .expect(200);
    expect(r.body.data.stores).toHaveLength(0);
    expect(r.body.data.pagination.total).toBe(0);
  });

  it('marketplace/items: filtro por tienda/sucursal y nombre de la tienda en cada artículo', async () => {
    await S()
      .post('/my-stores')
      .set(H())
      .send({ trade_name: 'Blessman' })
      .expect(201);
    const r = await S()
      .post('/marketplace/items')
      .send({ company_id: 50, branch_id: 301, page: 1 })
      .expect(200);
    const where = calls.filter((c) => c.op === 'item.findMany').pop().where;
    expect(JSON.stringify(where)).toContain('"company_id":50');
    expect(JSON.stringify(where)).toContain('"branch_id":301');
    const byId = Object.fromEntries(
      r.body.data.items.map((i: any) => [i.id, i]),
    );
    expect(byId[100].seller).toMatchObject({ kind: 'store', name: 'Blessman' });
    // Búsqueda general: solo artículos de tiendas (sin rama de vendedores sueltos)
    await S().post('/marketplace/items').send({ page: 1 }).expect(200);
    const generalWhere = calls
      .filter((c) => c.op === 'item.findMany')
      .pop().where;
    expect(JSON.stringify(generalWhere)).not.toContain('"company_id":null');
    expect(byId[100].base_price).toBe(150);
    // Producto del ERP: galería (solo URLs) y tallas/colores desde lo sincronizado, sin existencias exactas
    const erpItem = r.body.data.items.find((i: any) => i.title === 'ERP item');
    expect(erpItem).toBeTruthy();
    {
      expect(erpItem.images).toEqual([
        'https://img/a.jpg',
        'https://img/b.jpg',
      ]);
      expect(erpItem.inventory).toMatchObject({
        tracked: false,
        available: true,
        left: null,
      });
      expect(erpItem.inventory.variants).toEqual([
        expect.objectContaining({
          option1: 'M',
          option2: 'Negro',
          color_hex: '#000000',
          image: 'https://img/m.jpg',
          left: null,
        }),
        expect.objectContaining({ option1: 'G', image: null }),
      ]);
    }
    await S().post('/marketplace/items').send({ page: 0 }).expect(400);
  });

  it('página de tienda: sin sucursales usa el punto público de atención, nunca el domicilio', async () => {
    await S()
      .post('/my-stores')
      .set(H())
      .send({ trade_name: 'Blessman' })
      .expect(201);
    const r = await S().get('/marketplace/stores/50').expect(200);
    expect(r.body.data.location).toMatchObject({
      lat: 21.17,
      lng: -86.84,
      address: 'Local 5',
      city: 'Cancún',
    });
    expect(JSON.stringify(r.body)).not.toMatch(/Mi casa 123|secreto@x.com/);
    await S()
      .patch('/my-stores/50')
      .set(H())
      .send({ is_active: false })
      .expect(200);
    await S().get('/marketplace/stores/50').expect(404);
    const s = await S().get('/marketplace/sellers/8').expect(200);
    expect(s.body.data).toMatchObject({
      kind: 'seller',
      name: 'Ana Ruiz',
      location: { lat: null, address: null },
    });
  });

  it('productos de una tienda: solo el dueño, con búsqueda; y pasar los sueltos a la tienda', async () => {
    await S()
      .post('/my-stores')
      .set(H())
      .send({ trade_name: 'Blessman' })
      .expect(201);
    await S()
      .get('/my-stores/50/items')
      .set({ Authorization: `Bearer ${tok8}` })
      .expect(403);
    await S().get('/my-stores/50/items?q=cera&page=1').set(H()).expect(200);
    const where = calls.filter((c) => c.op === 'item.findMany').pop().where;
    expect(where).toMatchObject({
      user_id: 7,
      company_id: 50,
      item_type: 'article',
    });
    expect(JSON.stringify(where)).toContain('"contains":"cera"');
    await S().get('/my-stores/50/items?page=0').set(H()).expect(400);
    // Un artículo suelto nuevo (p. ej. subido con la app vieja) se pasa a la tienda
    db.items.push({
      id: 104,
      user_id: 7,
      company_id: null,
      branch_id: null,
      item_type: 'article',
      is_active: true,
      title: 'Gel',
    });
    const r = await S()
      .post('/my-stores/50/adopt-loose-items')
      .set(H())
      .expect(201);
    expect(r.body.data.moved_items).toBe(1);
    expect(db.items.find((i: any) => i.id === 104).company_id).toBe(50);
    await S()
      .post('/my-stores/50/adopt-loose-items')
      .set({ Authorization: `Bearer ${tok8}` })
      .expect(403);
  });

  it('cuenta empresa: una sola tienda (su empresa), no puede crear otra; filtro por sucursal', async () => {
    db.companies.push({
      id: 70,
      owner_user_id: 7,
      legal_name: 'Empresa SA',
      trade_name: 'Empresa',
      is_active: true,
      logo_url: null,
    });
    db.membership = { company_id: 70 };
    const l = await S().get('/my-stores').set(H()).expect(200);
    expect(l.body.data.account).toEqual({ kind: 'business', company_id: 70 });
    await S()
      .post('/my-stores')
      .set(H())
      .send({ trade_name: 'Otra' })
      .expect(409);
    await S().get('/my-stores/70/items?branch_id=301').set(H()).expect(200);
    const where = calls.filter((c) => c.op === 'item.findMany').pop().where;
    expect(JSON.stringify(where)).toContain(
      '{"OR":[{"branch_id":null},{"branch_id":301}]}',
    );
    db.membership = null;
    const p = await S().get('/my-stores').set(H()).expect(200);
    expect(p.body.data.account).toEqual({ kind: 'person', company_id: null });
  });

  it('las tiendas de personas se crean como "individual"', async () => {
    await S().post('/my-stores').set(H()).send({}).expect(201);
    expect(db.companies.find((c: any) => c.id === 50).type).toBe('individual');
  });
});
