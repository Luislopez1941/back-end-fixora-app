/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any -- base falsa en memoria para pruebas */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

// ---------- Base en memoria ----------
const val = (v: any) =>
  v && typeof v === 'object' && 'toNumber' in v ? v.toNumber() : v;
const matches = (row: any, where: any = {}): boolean =>
  Object.entries(where).every(([k, v]: [string, any]) => {
    if (k === 'OR') return (v as any[]).some((w) => matches(row, w));
    if (k === 'warehouse')
      return matches(
        db.warehouses.find((w: any) => w.id === row.warehouse_id) ?? {},
        v,
      );
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if ('in' in v) return v.in.includes(row[k]);
      if ('not' in v) return row[k] !== v.not;
      if ('gte' in v) return Number(row[k]) >= Number(v.gte);
    }
    return row[k] === v;
  });
const pick = (row: any, select?: any) => {
  if (!select || !row) return row;
  const o: any = {};
  for (const k of Object.keys(select)) o[k] = row[k];
  return o;
};
const applyData = (row: any, data: any) => {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object' && 'increment' in (v as any))
      row[k] = Number(row[k]) + Number((v as any).increment);
    else if (v && typeof v === 'object' && 'decrement' in (v as any))
      row[k] = Number(row[k]) - Number((v as any).decrement);
    else row[k] = val(v);
  }
  return row;
};

let db: any;
let seq = 1;
const reset = () => {
  seq = 1;
  db = {
    companies: [
      { id: 50, owner_user_id: 7 },
      { id: 60, owner_user_id: 8 },
    ],
    branches: [] as any[],
    items: [
      {
        id: 100,
        item_type: 'article',
        is_active: true,
        main_image_url: null,
        title: 'Playera',
        user_id: 7,
        company_id: 50,
        is_erp_synced: false,
        base_price: 200,
        has_variable_price: false,
      },
      {
        id: 101,
        item_type: 'article',
        is_active: true,
        main_image_url: null,
        title: 'Gorra',
        user_id: 7,
        company_id: 50,
        is_erp_synced: false,
        base_price: 150,
        has_variable_price: false,
      },
      {
        id: 102,
        item_type: 'article',
        is_active: true,
        main_image_url: null,
        title: 'Ajena',
        user_id: 8,
        company_id: 60,
        is_erp_synced: false,
        base_price: 1,
        has_variable_price: false,
      },
      {
        id: 103,
        item_type: 'article',
        is_active: true,
        main_image_url: null,
        title: 'Del ERP',
        user_id: 7,
        company_id: 50,
        is_erp_synced: true,
        base_price: 1,
        has_variable_price: false,
      },
    ],
    warehouses: [] as any[],
    variants: [] as any[],
    settings: [] as any[],
    stock: [] as any[],
    movements: [] as any[],
    sales: [] as any[],
    saleLines: [] as any[],
    promotions: [] as any[],
    users: [
      { id: 7 },
      { id: 8 },
      { id: 9, first_name: 'Ana', second_name: 'López' },
    ],
    erp: null,
  };
};
const table = (name: string) => ({
  findMany: async ({ where, select }: any = {}) =>
    db[name]
      .filter((r: any) => matches(r, where))
      .map((r: any) => pick(r, select)),
  findUnique: async ({ where }: any) => {
    if (where.warehouse_id_catalog_item_id_variant_id) {
      const k = where.warehouse_id_catalog_item_id_variant_id;
      return (
        db[name].find(
          (r: any) =>
            r.warehouse_id === k.warehouse_id &&
            r.catalog_item_id === k.catalog_item_id &&
            r.variant_id === k.variant_id,
        ) ?? null
      );
    }
    const [k, v] = Object.entries(where)[0];
    return db[name].find((r: any) => r[k] === v) ?? null;
  },
  create: async ({ data }: any) => {
    const row = {
      id: seq++,
      is_active: true,
      is_default: false,
      branch_id: null,
      ...data,
    };
    for (const k of Object.keys(row)) row[k] = val(row[k]);
    db[name].push(row);
    return row;
  },
  update: async ({ where, data }: any) =>
    applyData(
      db[name].find((r: any) => r.id === where.id),
      data,
    ),
  createMany: async ({ data }: any) => {
    for (const d of data) await table(name).create({ data: d });
    return { count: data.length };
  },
  updateMany: async ({ where, data }: any) => {
    const hit = db[name].filter((r: any) => matches(r, where));
    hit.forEach((r: any) => applyData(r, data));
    return { count: hit.length };
  },
  delete: async ({ where }: any) => {
    db[name] = db[name].filter((r: any) => r.id !== where.id);
    return {};
  },
  count: async ({ where }: any = {}) =>
    db[name].filter((r: any) => matches(r, where)).length,
});
const prisma: any = {
  // Transacción con "rollback": si falla, la base vuelve a como estaba
  $transaction: async (fn: any) => {
    const snapshot = JSON.parse(JSON.stringify(db));
    try {
      return await fn(prisma);
    } catch (e) {
      db = snapshot;
      throw e;
    }
  },
  erpConnection: { findUnique: async () => db.erp },
  user: {
    findUnique: async ({ where }: any) =>
      db.users.find((u: any) => u.id === where.id) ?? null,
  },
  sale: {
    ...table('sales'),
    create: async ({ data, select }: any) => {
      const row = {
        id: 1000 + seq++,
        created_at: new Date(),
        cancelled_at: null,
        ...data,
      };
      db.sales.push(row);
      return pick(row, select);
    },
    findUnique: async ({ where, include }: any) => {
      const s = db.sales.find((x: any) => x.id === where.id);
      if (!s) return null;
      if (!include) return s;
      return {
        ...s,
        lines: db.saleLines.filter((l: any) => l.sale_id === s.id),
        customer:
          db.users.find((u: any) => u.id === s.customer_user_id) ?? null,
        company: {
          id: s.company_id,
          legal_name: 'Mi tienda',
          trade_name: null,
        },
      };
    },
  },
  saleLine: {
    createMany: async ({ data }: any) => {
      for (const d of data) db.saleLines.push({ id: seq++, ...d });
      return { count: data.length };
    },
  },
  company: {
    findUnique: async ({ where }: any) =>
      db.companies.find((c: any) => c.id === where.id) ?? null,
  },
  companyBranch: {
    findMany: async ({ where }: any) =>
      db.branches.filter((b: any) => matches(b, where)),
  },
  catalogItem: {
    findUnique: async ({ where }: any) =>
      db.items.find((i: any) => i.id === where.id) ?? null,
    findMany: async ({ where }: any) =>
      db.items.filter((i: any) => {
        const { title, ...rest } = where;
        return (
          matches(i, rest) &&
          (!title ||
            i.title.toLowerCase().includes(title.contains.toLowerCase()))
        );
      }),
  },
  catalogPromotion: {
    findMany: async ({ where }: any) =>
      (db.promotions ?? []).filter((p: any) => matches(p, where)),
  },
  inventoryWarehouse: table('warehouses'),
  catalogItemVariant: table('variants'),
  inventoryMovement: {
    ...table('movements'),
    findMany: async ({ where }: any) =>
      db.movements
        .filter((m: any) => matches(m, where))
        .reverse()
        .map((m: any) => ({
          ...m,
          warehouse: { id: m.warehouse_id },
          relatedWarehouse: null,
        })),
  },
  inventoryItemSettings: {
    ...table('settings'),
    findUnique: async ({ where }: any) =>
      db.settings.find(
        (s: any) => s.catalog_item_id === where.catalog_item_id,
      ) ?? null,
    upsert: async ({ where, create, update }: any) => {
      const row = db.settings.find(
        (s: any) => s.catalog_item_id === where.catalog_item_id,
      );
      if (row) return applyData(row, update);
      const r = {
        track_inventory: true,
        allow_negative_stock: false,
        low_stock_threshold: null,
        option1_name: 'Talla',
        option2_name: 'Color',
        ...create,
      };
      db.settings.push(r);
      return r;
    },
  },
  inventoryStock: {
    ...table('stock'),
    // Como Postgres: clave compuesta + condiciones extra (quantity >= n); sin renglón que cumpla → P2025
    upsert: async ({ where, create, update }: any) => {
      const k = where.warehouse_id_catalog_item_id_variant_id;
      let row = db.stock.find(
        (r: any) =>
          r.warehouse_id === k.warehouse_id &&
          r.catalog_item_id === k.catalog_item_id &&
          r.variant_id === k.variant_id,
      );
      if (!row) {
        row = { id: seq++, ...create };
        db.stock.push(row);
      } else applyData(row, update ?? {});
      return row;
    },
    update: async ({ where, data }: any) => {
      const { warehouse_id_catalog_item_id_variant_id: k, ...rest } = where;
      const row = db.stock.find((r: any) =>
        k
          ? r.warehouse_id === k.warehouse_id &&
            r.catalog_item_id === k.catalog_item_id &&
            r.variant_id === k.variant_id &&
            matches(r, rest)
          : matches(r, where),
      );
      if (!row)
        throw Object.assign(new Error('Record not found'), { code: 'P2025' });
      return applyData(row, data);
    },
    groupBy: async ({ where }: any) => {
      const rows = db.stock.filter((r: any) => matches(r, where));
      const ids = [...new Set(rows.map((r: any) => r.warehouse_id))];
      return ids.map((id) => ({
        warehouse_id: id,
        _sum: {
          quantity: rows
            .filter((r: any) => r.warehouse_id === id)
            .reduce((n: number, r: any) => n + Number(r.quantity), 0),
        },
      }));
    },
    aggregate: async ({ where }: any) => ({
      _count: { _all: db.stock.filter((r: any) => matches(r, where)).length },
    }),
  },
};

describe('inventario', () => {
  let app: INestApplication;
  let tok: string;
  let tok8: string;
  const H = () => ({ Authorization: `Bearer ${tok}` });
  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test' })],
      controllers: [InventoryController],
      providers: [
        InventoryService,
        AppJwtGuard,
        { provide: PrismaService, useValue: prisma },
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
  const move = (item: number, body: any, t = tok) =>
    S()
      .post(`/my-inventory/items/${item}/movements`)
      .set({ Authorization: `Bearer ${t}` })
      .send(body);

  it('exige sesión y ser el dueño', async () => {
    await S().get('/my-inventory/items/100').expect(401);
    await S().get('/my-inventory/items/102').set(H()).expect(403);
    await move(100, { type: 'entrada', quantity: 1 }, tok8).expect(403);
  });

  it('producto sin tallas: el almacén Principal se crea solo; entrada, venta y ajuste', async () => {
    const inv = await S().get('/my-inventory/items/100').set(H()).expect(200);
    expect(inv.body.data.warehouses).toEqual([
      expect.objectContaining({ name: 'Principal', is_default: true }),
    ]);
    let r = await move(100, { type: 'entrada', quantity: 5 }).expect(201);
    expect(r.body.data.inventory.total).toBe(5);
    r = await move(100, { type: 'venta', quantity: 2 }).expect(201);
    expect(r.body.data.movements[0]).toMatchObject({
      quantity: -2,
      balance_after: 3,
    });
    expect(db.movements.find((m: any) => m.type === 'venta')).toMatchObject({
      unit_price: 200,
      item_title: 'Playera',
      user_id: 7,
    });
    r = await move(100, {
      type: 'ajuste',
      quantity: 10,
      reason: 'Conteo',
    }).expect(201);
    expect(r.body.data.movements[0]).toMatchObject({
      quantity: 7,
      balance_after: 10,
    });
  });

  it('no vende sin existencia (salvo que el producto lo permita) y nunca deja negativo', async () => {
    await move(100, { type: 'entrada', quantity: 1 }).expect(201);
    const r = await move(100, { type: 'venta', quantity: 2 }).expect(409);
    expect(r.body.message).toMatch(/quedan 1/);
    expect(db.stock[0].quantity).toBe(1);
    await S()
      .patch('/my-inventory/items/100/settings')
      .set(H())
      .send({ allow_negative_stock: true })
      .expect(200);
    const ok = await move(100, { type: 'venta', quantity: 2 }).expect(201);
    expect(ok.body.data.movements[0].balance_after).toBe(-1);
  });

  it('tallas × colores: arma combinaciones, exige elegir variante y apaga las que se quitan', async () => {
    const r = await S()
      .put('/my-inventory/items/100/variants')
      .set(H())
      .send({
        sizes: ['CH', 'M', 'm'],
        colors: [{ name: 'Rojo', hex: '#D32F2F' }, { name: 'Azul' }],
      })
      .expect(200);
    expect(r.body.data.variants.map((v: any) => v.label)).toEqual([
      'CH / Rojo',
      'CH / Azul',
      'M / Rojo',
      'M / Azul',
    ]);
    const mRojo = r.body.data.variants.find((v: any) => v.label === 'M / Rojo');
    await move(100, { type: 'entrada', quantity: 3 }).expect(400); // falta elegir talla/color
    await move(100, {
      type: 'entrada',
      quantity: 3,
      variant_id: mRojo.id,
    }).expect(201);
    await move(100, {
      type: 'venta',
      quantity: 1,
      variant_id: mRojo.id,
    }).expect(201);
    const after = await S().get('/my-inventory/items/100').set(H()).expect(200);
    expect(
      after.body.data.variants.find((v: any) => v.id === mRojo.id).quantity,
    ).toBe(2);
    // Quitar el azul: se apagan (no se borran) y conservan su historial
    const r2 = await S()
      .put('/my-inventory/items/100/variants')
      .set(H())
      .send({ sizes: ['CH', 'M'], colors: [{ name: 'Rojo' }] })
      .expect(200);
    expect(
      r2.body.data.variants
        .filter((v: any) => v.is_active)
        .map((v: any) => v.label),
    ).toEqual(['CH / Rojo', 'M / Rojo']);
    expect(r2.body.data.variants).toHaveLength(4);
    await S()
      .patch(`/my-inventory/variants/${mRojo.id}`)
      .set(H())
      .send({ price: 250 })
      .expect(200);
    await move(100, {
      type: 'venta',
      quantity: 1,
      variant_id: mRojo.id,
    }).expect(201);
    expect(
      db.movements.filter((m: any) => m.type === 'venta').pop().unit_price,
    ).toBe(250);
  });

  it('varios almacenes: traspaso sin dejar negativo; no se borra el Principal ni uno con piezas', async () => {
    const w = await S()
      .post('/my-inventory/stores/50/warehouses')
      .set(H())
      .send({ name: 'Bodega' })
      .expect(201);
    const principal = db.warehouses.find((x: any) => x.is_default);
    await move(101, { type: 'entrada', quantity: 4 }).expect(201);
    await move(101, {
      type: 'traspaso',
      quantity: 5,
      to_warehouse_id: w.body.data.id,
    }).expect(409);
    const t = await move(101, {
      type: 'traspaso',
      quantity: 3,
      to_warehouse_id: w.body.data.id,
    }).expect(201);
    expect(
      t.body.data.movements.map((m: any) => [m.quantity, m.balance_after]),
    ).toEqual([
      [-3, 1],
      [3, 3],
    ]);
    await move(101, {
      type: 'traspaso',
      quantity: 1,
      to_warehouse_id: principal.id,
    }).expect(400); // mismo almacén
    await S()
      .delete(`/my-inventory/warehouses/${principal.id}`)
      .set(H())
      .expect(409);
    await S()
      .delete(`/my-inventory/warehouses/${w.body.data.id}`)
      .set(H())
      .expect(409); // tiene 3 piezas
    await move(101, {
      type: 'traspaso',
      quantity: 3,
      warehouse_id: w.body.data.id,
      to_warehouse_id: principal.id,
    }).expect(201);
    await S()
      .delete(`/my-inventory/warehouses/${w.body.data.id}`)
      .set(H())
      .expect(200);
    const list = await S()
      .get('/my-inventory/stores/50/warehouses')
      .set(H())
      .expect(200);
    expect(list.body.data).toEqual([
      expect.objectContaining({ name: 'Principal', units: 4 }),
    ]);
  });

  it('productos del ERP: se ven pero no se modifican; valida el cuerpo', async () => {
    await S().get('/my-inventory/items/103').set(H()).expect(200);
    await move(103, { type: 'entrada', quantity: 1 }).expect(409);
    await move(100, { type: 'robar', quantity: 1 }).expect(400);
    await move(100, { type: 'entrada', quantity: -1 }).expect(400);
    await move(100, { type: 'entrada', quantity: 0 }).expect(400);
  });

  it('disponibilidad pública: Agotado, "Quedan 2" y tallas apagadas', async () => {
    const svc = app.get(InventoryService);
    const r = await S()
      .put('/my-inventory/items/100/variants')
      .set(H())
      .send({ sizes: ['CH', 'M'], colors: [] })
      .expect(200);
    const [ch, m] = r.body.data.variants;
    await move(100, { type: 'entrada', quantity: 2, variant_id: m.id }).expect(
      201,
    );
    const map = await svc.publicAvailability([100, 101]);
    expect(map.get(100)).toMatchObject({ available: true, left: 2 });
    expect(map.get(100)!.variants.find((v) => v.id === ch.id)).toMatchObject({
      available: false,
    });
    expect(map.get(100)!.variants.find((v) => v.id === m.id)).toMatchObject({
      available: true,
      left: 2,
    });
    expect(map.has(101)).toBe(false); // sin inventario: no muestra nada
    await move(100, { type: 'venta', quantity: 2, variant_id: m.id }).expect(
      201,
    );
    expect((await svc.publicAvailability([100])).get(100)).toMatchObject({
      available: false,
    });
  });

  describe('tienda completa: inventario y punto de venta', () => {
    const post = (path: string, body: any, t = tok) =>
      S()
        .post(`/my-inventory/stores/50/${path}`)
        .set({ Authorization: `Bearer ${t}` })
        .send(body);

    it('entrada múltiple y lista con filtros (pocas, sin inventario) y resumen', async () => {
      await post('entries', {
        reason: 'Proveedor',
        lines: [
          { item_id: 100, quantity: 10 },
          { item_id: 101, quantity: 1 },
        ],
      }).expect(201);
      await S()
        .patch('/my-inventory/items/101/settings')
        .set(H())
        .send({ low_stock_threshold: 2 })
        .expect(200);
      const all = await S()
        .get('/my-inventory/stores/50/items')
        .set(H())
        .expect(200);
      expect(all.body.data.map((r: any) => [r.title, r.total]).sort()).toEqual([
        ['Del ERP', 0],
        ['Gorra', 1],
        ['Playera', 10],
      ]);
      const low = await S()
        .get('/my-inventory/stores/50/items?filter=low')
        .set(H())
        .expect(200);
      expect(low.body.data.map((r: any) => r.title)).toEqual(['Gorra']);
      const untracked = await S()
        .get('/my-inventory/stores/50/items?filter=untracked')
        .set(H())
        .expect(200);
      expect(untracked.body.data.map((r: any) => r.title)).toEqual(['Del ERP']);
      const sum = await S()
        .get('/my-inventory/stores/50/summary')
        .set(H())
        .expect(200);
      expect(sum.body.data).toMatchObject({
        products: 3,
        units: 11,
        low: 1,
        out_of_stock: 0,
        untracked: 1,
        value: 10 * 200 + 150,
      });
      await S().get('/my-inventory/stores/60/items').set(H()).expect(403);
    });

    it('precio con promoción vigente en la lista del punto de venta', async () => {
      db.promotions.push(
        {
          id: 1,
          user_id: 7,
          is_active: true,
          name: '10% Playera',
          scope: 'item',
          category_id: null,
          catalog_item_id: 100,
          discount_type: 'percentage',
          discount_value: 10,
          starts_at: null,
          ends_at: null,
          max_uses: null,
          used_count: 0,
        },
        {
          id: 2,
          user_id: 7,
          is_active: true,
          name: 'Vencida',
          scope: 'all_catalog',
          category_id: null,
          catalog_item_id: null,
          discount_type: 'fixed_amount',
          discount_value: 50,
          starts_at: null,
          ends_at: new Date('2020-01-01'),
          max_uses: null,
          used_count: 0,
        },
        {
          id: 3,
          user_id: 8,
          is_active: true,
          name: 'Ajena',
          scope: 'all_catalog',
          category_id: null,
          catalog_item_id: null,
          discount_type: 'percentage',
          discount_value: 90,
          starts_at: null,
          ends_at: null,
          max_uses: null,
          used_count: 0,
        },
      );
      const res = await S()
        .get('/my-inventory/stores/50/items')
        .set(H())
        .expect(200);
      const by = (t: string) => res.body.data.find((r: any) => r.title === t);
      expect(by('Playera')).toMatchObject({
        base_price: 200,
        sale_price: 180,
        promo_name: '10% Playera',
      });
      expect(by('Gorra')).toMatchObject({
        base_price: 150,
        sale_price: null,
        promo_name: null,
      });
    });

    it('venta con varias líneas: todo o nada, folio, descuento y cambio', async () => {
      await post('entries', {
        lines: [
          { item_id: 100, quantity: 3 },
          { item_id: 101, quantity: 1 },
        ],
      }).expect(201);
      // A la gorra le falta existencia: no se cobra nada (la playera tampoco se descuenta)
      const fail = await post('sales', {
        payment_method: 'efectivo',
        lines: [
          { item_id: 100, quantity: 2 },
          { item_id: 101, quantity: 2 },
        ],
      }).expect(409);
      expect(fail.body.message).toMatch(/Gorra.*quedan 1/);
      const items = await S()
        .get('/my-inventory/stores/50/items')
        .set(H())
        .expect(200);
      expect(items.body.data.find((r: any) => r.id === 100).total).toBe(3);
      expect(db.movements.filter((m: any) => m.type === 'venta')).toHaveLength(
        0,
      );

      const ok = await post('sales', {
        payment_method: 'efectivo',
        cash_received: 600,
        discount: 50,
        lines: [
          { item_id: 100, quantity: 2 },
          { item_id: 101, quantity: 1, unit_price: 120 },
        ],
      }).expect(201);
      expect(ok.body.data).toMatchObject({
        subtotal: 520,
        discount: 50,
        total: 470,
        change: 130,
      });
      // Queda como venta (igual que un servicio): folio INT-, cobrada, con sus líneas, y los movimientos ligados
      expect(ok.body.data.folio).toMatch(/^INT-\d{8}$/);
      expect(db.sales).toHaveLength(1);
      expect(db.sales[0]).toMatchObject({
        public_code: ok.body.data.folio,
        status: 'paid',
        seller_user_id: 7,
        customer_user_id: 7,
        company_id: 50,
        subtotal: 520,
        discount_total: 50,
        total: 470,
        metadata: expect.objectContaining({
          source: 'pos',
          counter_sale: true,
          payment_label: 'Efectivo',
          change: 130,
        }),
      });
      expect(
        db.saleLines.map((l: any) => [
          l.title,
          l.quantity,
          l.unit_price,
          l.item_type,
        ]),
      ).toEqual([
        ['Playera', 2, 200, 'article'],
        ['Gorra', 1, 120, 'article'],
      ]);
      const sales = db.movements.filter((m: any) => m.type === 'venta');
      expect(sales).toHaveLength(2);
      expect(sales[0].reason).toContain(ok.body.data.folio);
      expect(sales.every((m: any) => m.sale_id === db.sales[0].id)).toBe(true);
      await post('sales', {
        payment_method: 'efectivo',
        cash_received: 10,
        lines: [{ item_id: 100, quantity: 1 }],
      }).expect(400);
      await post('sales', {
        payment_method: 'cheque',
        lines: [{ item_id: 100, quantity: 1 }],
      }).expect(400);
      await post('sales', {
        payment_method: 'tarjeta',
        lines: [{ item_id: 102, quantity: 1 }],
      }).expect(400); // de otra tienda
      await post('sales', {
        payment_method: 'tarjeta',
        lines: [{ item_id: 103, quantity: 1 }],
      }).expect(409); // del ERP
      await post('sales', { payment_method: 'tarjeta', lines: [] }).expect(400);
      await post(
        'sales',
        { payment_method: 'tarjeta', lines: [{ item_id: 100, quantity: 1 }] },
        tok8,
      ).expect(403);
    });

    it('historial de toda la tienda por tipo', async () => {
      await post('entries', { lines: [{ item_id: 100, quantity: 5 }] }).expect(
        201,
      );
      await post('sales', {
        payment_method: 'tarjeta',
        lines: [{ item_id: 100, quantity: 1 }],
      }).expect(201);
      const all = await S()
        .get('/my-inventory/stores/50/movements')
        .set(H())
        .expect(200);
      expect(all.body.data.map((m: any) => m.type)).toEqual([
        'venta',
        'entrada',
      ]);
      const sales = await S()
        .get('/my-inventory/stores/50/movements?type=venta')
        .set(H())
        .expect(200);
      expect(sales.body.data).toHaveLength(1);
      await S()
        .get('/my-inventory/stores/50/movements?from=hoy')
        .set(H())
        .expect(400);
    });
  });

  describe('ventas de productos en Ingresos', () => {
    const post = (path: string, body: any, t = tok) =>
      S()
        .post(`/my-inventory/${path}`)
        .set({ Authorization: `Bearer ${t}` })
        .send(body);

    it('cliente opcional, detalle y cancelación que regresa las piezas', async () => {
      await post('stores/50/entries', {
        lines: [{ item_id: 100, quantity: 5 }],
      }).expect(201);
      await post('stores/50/sales', {
        payment_method: 'tarjeta',
        customer_user_id: 404,
        lines: [{ item_id: 100, quantity: 1 }],
      }).expect(400);
      const ok = await post('stores/50/sales', {
        payment_method: 'tarjeta',
        customer_user_id: 9,
        lines: [{ item_id: 100, quantity: 2 }],
      }).expect(201);
      const saleId = db.sales[0].id;
      expect(db.sales[0]).toMatchObject({
        customer_user_id: 9,
        metadata: expect.objectContaining({ counter_sale: false }),
      });

      const det = await S()
        .get(`/my-inventory/sales/${saleId}`)
        .set(H())
        .expect(200);
      expect(det.body.data).toMatchObject({
        folio: ok.body.data.folio,
        kind: 'product',
        client: 'Ana López',
        payment_method: 'Tarjeta',
        pieces: 2,
        total: 400,
        can_cancel: true,
      });
      await S()
        .get(`/my-inventory/sales/${saleId}`)
        .set({ Authorization: `Bearer ${tok8}` })
        .expect(404);

      const c = await post(`sales/${saleId}/cancel`, {
        reason: 'Se arrepintió',
      }).expect(201);
      expect(c.body.data).toMatchObject({
        status: 'cancelled',
        can_cancel: false,
      });
      const stock = db.stock.find((r: any) => r.catalog_item_id === 100);
      expect(stock.quantity).toBe(5);
      const back = db.movements.find((m: any) => m.type === 'devolucion');
      expect(back).toMatchObject({ quantity: 2, sale_id: saleId });
      expect(back.reason).toContain(ok.body.data.folio);
      await post(`sales/${saleId}/cancel`, {}).expect(409);
      expect(
        db.stock.find((r: any) => r.catalog_item_id === 100).quantity,
      ).toBe(5);
    });

    it('"Registrar venta" de un producto también crea la venta con folio', async () => {
      await move(100, { type: 'entrada', quantity: 3 }).expect(201);
      await move(100, {
        type: 'venta',
        quantity: 1,
        payment_method: 'transferencia',
      }).expect(201);
      expect(db.sales).toHaveLength(1);
      expect(db.sales[0]).toMatchObject({
        total: 200,
        status: 'paid',
        metadata: expect.objectContaining({ payment_label: 'Transferencia' }),
      });
      const m = db.movements.find((x: any) => x.type === 'venta');
      expect(m.sale_id).toBe(db.sales[0].id);
      expect(m.reason).toBe(`Venta ${db.sales[0].public_code} · Transferencia`);
      // Una venta de servicio no se cancela desde aquí
      db.sales.push({
        id: 5000,
        seller_user_id: 7,
        status: 'paid',
        public_code: 'INT-1',
        metadata: { source: 'reservation_close' },
      });
      await post('sales/5000/cancel', {}).expect(400);
    });
  });
});
