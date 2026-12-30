/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any -- base falsa en memoria para pruebas */
import { InventoryService } from '../inventory/inventory.service';
import { CustomerOrdersService } from './customer-orders.service';
import { readFileSync } from 'fs';
import { join } from 'path';

// Tipos que acepta la base, leídos de la última migración del CHECK.
const MOVEMENT_TYPES = [
  ...readFileSync(
    join(__dirname, '../../../prisma/movimientos_apartado.sql'),
    'utf8',
  )
    .split('CHECK (type IN (')[1]
    .split('))')[0]
    .matchAll(/'([a-z_]+)'/g),
].map((m) => m[1]);

// ---------- Base en memoria ----------
let db: any;
let seq = 1;
const matches = (row: any, where: any = {}): boolean =>
  Object.entries(where).every(([k, v]: [string, any]) => {
    if (k === 'OR') return (v as any[]).some((w) => matches(row, w));
    if (k === 'warehouse')
      return matches(
        db.warehouses.find((w: any) => w.id === row.warehouse_id) ?? {},
        v,
      );
    if (v instanceof Date) return +row[k] === +v;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if ('in' in v) return v.in.includes(row[k]);
      if ('not' in v) return row[k] !== v.not;
      if ('gte' in v) return Number(row[k]) >= Number(v.gte);
      if ('lt' in v) return row[k] != null && row[k] < v.lt;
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
    else row[k] = v;
  }
  return row;
};
const table = (name: string) => ({
  findMany: async ({ where, select }: any = {}) =>
    db[name]
      .filter((r: any) => matches(r, where))
      .map((r: any) => pick(r, select)),
  findUnique: async ({ where, select }: any) =>
    pick(db[name].find((r: any) => matches(r, where)) ?? null, select),
  create: async ({ data, select }: any) => {
    const row = { id: seq++, created_at: new Date(), ...data };
    db[name].push(row);
    return pick(row, select);
  },
  createMany: async ({ data }: any) => {
    for (const d of data) db[name].push({ id: seq++, ...d });
    return { count: data.length };
  },
  update: async ({ where, data, select }: any) =>
    pick(
      applyData(
        db[name].find((r: any) => r.id === where.id),
        data,
      ),
      select,
    ),
  updateMany: async ({ where, data }: any) => {
    const hit = db[name].filter((r: any) => matches(r, where));
    hit.forEach((r: any) => applyData(r, data));
    return { count: hit.length };
  },
  count: async ({ where }: any = {}) =>
    db[name].filter((r: any) => matches(r, where)).length,
});
const withLines = (o: any) =>
  o
    ? {
        ...o,
        lines: db.orderLines.filter((l: any) => l.order_id === o.id),
        payments: db.payments.filter((p: any) => p.order_id === o.id),
      }
    : null;

const prisma: any = {
  $transaction: async (fn: any) => {
    const snapshot = JSON.parse(JSON.stringify(db), (k, v) =>
      typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v) : v,
    );
    try {
      return await fn(prisma);
    } catch (e) {
      db = snapshot;
      throw e;
    }
  },
  erpConnection: { findUnique: async () => null },
  company: table('companies'),
  companyBranch: { findMany: async () => [] },
  user: table('users'),
  catalogItem: table('items'),
  catalogItemVariant: table('variants'),
  catalogPromotion: table('promotions'),
  inventoryItemSettings: table('settings'),
  inventoryWarehouse: table('warehouses'),
  inventoryMovement: {
    ...table('movements'),
    // Igual que el CHECK inventory_movements_type_check de la base.
    create: async (args: any) => {
      if (!MOVEMENT_TYPES.includes(args.data.type))
        throw new Error(`violates check constraint: type ${args.data.type}`);
      return table('movements').create(args);
    },
  },
  notification: table('notifications'),
  sale: table('sales'),
  saleLine: table('saleLines'),
  customerOrderLine: table('orderLines'),
  customerOrderPayment: table('payments'),
  customerOrderSettings: {
    ...table('orderSettings'),
    upsert: async ({ where, create, update }: any) => {
      const row = db.orderSettings.find(
        (r: any) => r.company_id === where.company_id,
      );
      if (row) return applyData(row, update);
      db.orderSettings.push({ ...create });
      return create;
    },
    findUnique: async ({ where }: any) =>
      db.orderSettings.find((r: any) => r.company_id === where.company_id) ??
      null,
  },
  customerOrder: {
    ...table('orders'),
    findMany: async ({ where }: any) =>
      db.orders.filter((r: any) => matches(r, where)).map(withLines),
    findUnique: async ({ where }: any) =>
      withLines(db.orders.find((r: any) => r.id === where.id)),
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
  },
};

const reset = () => {
  seq = 1;
  db = {
    companies: [
      {
        id: 50,
        owner_user_id: 7,
        is_active: true,
        trade_name: 'Blessman',
        legal_name: 'Blessman',
        logo_url: null,
      },
    ],
    users: [
      { id: 7, first_name: 'Vendedor', first_surname: 'Uno' },
      { id: 9, first_name: 'Ana', first_surname: 'López' },
      { id: 10, first_name: 'Beto', first_surname: 'Ruiz' },
    ],
    items: [
      {
        id: 100,
        title: 'Playera',
        user_id: 7,
        company_id: 50,
        item_type: 'article',
        is_active: true,
        is_erp_synced: false,
        base_price: 200,
        has_variable_price: false,
        category_id: 5,
        main_image_url: 'https://x/p.jpg',
      },
      {
        id: 101,
        title: 'Gorra',
        user_id: 7,
        company_id: 50,
        item_type: 'article',
        is_active: true,
        is_erp_synced: false,
        base_price: 150,
        has_variable_price: false,
        category_id: 6,
        main_image_url: null,
      },
    ],
    variants: [
      {
        id: 1,
        catalog_item_id: 100,
        label: 'M / Rojo',
        price: null,
        image_url: null,
        is_active: true,
      },
    ],
    promotions: [
      {
        id: 1,
        user_id: 7,
        is_active: true,
        name: '10% Playeras',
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
    ],
    settings: [],
    warehouses: [
      {
        id: 1,
        company_id: 50,
        branch_id: null,
        name: 'Principal',
        is_default: true,
        is_active: true,
      },
    ],
    stock: [
      {
        id: 2,
        warehouse_id: 1,
        catalog_item_id: 100,
        variant_id: 1,
        quantity: 3,
      },
      {
        id: 3,
        warehouse_id: 1,
        catalog_item_id: 101,
        variant_id: 0,
        quantity: 5,
      },
    ],
    movements: [],
    notifications: [],
    sales: [],
    saleLines: [],
    orders: [],
    orderLines: [],
    orderSettings: [],
    payments: [],
  };
  seq = 500;
};

describe('pedidos del Marketplace (apartado)', () => {
  const inventory = new InventoryService(prisma);
  const svc = new CustomerOrdersService(prisma, inventory);
  beforeEach(reset);
  const qty = (item: number, variant: number) =>
    db.stock.find(
      (s: any) => s.catalog_item_id === item && s.variant_id === variant,
    )?.quantity;
  const order = (
    customer = 9,
    lines: any[] = [{ item_id: 100, variant_id: 1, quantity: 2 }],
  ) => svc.create(customer, { company_id: 50, lines, note: 'Lo recojo hoy' });

  it('el cliente pide con el precio del servidor (con promoción) y avisa a la tienda', async () => {
    const res = await order(9, [
      { item_id: 100, variant_id: 1, quantity: 1 },
      { item_id: 100, variant_id: 1, quantity: 1 },
      { item_id: 101, quantity: 1 },
    ]);
    expect(res.data).toMatchObject({
      status: 'pending',
      folio: expect.stringMatching(/^PED-\d{8}$/),
      total: 180 * 2 + 150,
      pieces: 3,
    });
    expect(res.data.lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: 'Playera',
          quantity: 2,
          unit_price: 180,
          original_price: 200,
          promo_name: '10% Playeras',
        }),
        expect.objectContaining({
          title: 'Gorra',
          quantity: 1,
          unit_price: 150,
          original_price: null,
        }),
      ]),
    );
    expect(qty(100, 1)).toBe(3); // todavía no se aparta
    expect(db.notifications).toEqual([
      expect.objectContaining({ user_id: 7, title: 'Nuevo pedido' }),
    ]);
  });

  it('valida: no en tu tienda, talla obligatoria, sin existencia suficiente', async () => {
    await expect(order(7)).rejects.toThrow('propia tienda');
    await expect(order(9, [{ item_id: 100, quantity: 1 }])).rejects.toThrow(
      'elige la talla',
    );
    await expect(
      order(9, [{ item_id: 100, variant_id: 1, quantity: 4 }]),
    ).rejects.toThrow('solo quedan 3');
    db.orderSettings.push({
      company_id: 50,
      hold_hours: 24,
      accepts_orders: false,
    });
    await expect(order(9)).rejects.toThrow('no está recibiendo pedidos');
  });

  it('aceptar aparta las piezas (todo o nada) y nadie más puede apartarlas', async () => {
    const a = await order(9);
    const b = await order(10);
    const ok = await svc.accept(7, a.data.id, {});
    expect(ok.data.status).toBe('accepted');
    expect(ok.data.expires_at).toBeInstanceOf(Date);
    expect(qty(100, 1)).toBe(1);
    expect(db.movements).toEqual([
      expect.objectContaining({
        type: 'apartado',
        quantity: -2,
        balance_after: 1,
      }),
    ]);
    // El segundo pedido ya no alcanza: no se aparta nada y sigue pendiente
    await expect(svc.accept(7, b.data.id, {})).rejects.toThrow(
      'No hay existencia suficiente',
    );
    expect(qty(100, 1)).toBe(1);
    expect(db.orders.find((o: any) => o.id === b.data.id).status).toBe(
      'pending',
    );
    // Otro vendedor no lo ve
    await expect(svc.accept(8, a.data.id, {})).rejects.toThrow('no encontrado');
    await expect(svc.accept(7, a.data.id, {})).rejects.toThrow(
      'ya está apartado',
    );
  });

  it('rechazar, cancelar o vencer regresa las piezas apartadas', async () => {
    const a = await order(9, [{ item_id: 101, quantity: 2 }]);
    await svc.accept(7, a.data.id, {});
    expect(qty(101, 0)).toBe(3);
    const r = await svc.reject(7, a.data.id, { reason: 'Se manchó' });
    expect(r.data).toMatchObject({
      status: 'rejected',
      reject_reason: 'Se manchó',
    });
    expect(qty(101, 0)).toBe(5);

    const b = await order(9, [{ item_id: 101, quantity: 1 }]);
    await svc.accept(7, b.data.id, {});
    await svc.cancelMine(9, b.data.id);
    expect(qty(101, 0)).toBe(5);
    await expect(svc.cancelMine(10, b.data.id)).rejects.toThrow(
      'no encontrado',
    );

    const c = await order(10, [{ item_id: 101, quantity: 4 }]);
    await svc.accept(7, c.data.id, {});
    expect(qty(101, 0)).toBe(1);
    db.orders.find((o: any) => o.id === c.data.id).expires_at = new Date(
      Date.now() - 1000,
    );
    const list = await svc.listMine(10, {});
    expect(list.data[0]).toMatchObject({
      status: 'expired',
      status_label: 'Vencido',
    });
    expect(qty(101, 0)).toBe(5);
    expect(
      db.movements.filter((m: any) => m.type === 'apartado_liberado'),
    ).toHaveLength(3);
  });

  it('entregar y cobrar crea la venta con folio a nombre del cliente sin descontar otra vez', async () => {
    const a = await order(9);
    await expect(
      svc.complete(7, a.data.id, { payment_method: 'efectivo' }),
    ).rejects.toThrow('Primero acepta');
    await svc.accept(7, a.data.id, {});
    await expect(
      svc.complete(7, a.data.id, {
        payment_method: 'efectivo',
        cash_received: 100,
      }),
    ).rejects.toThrow('no alcanza');
    const done = await svc.complete(7, a.data.id, {
      payment_method: 'efectivo',
      cash_received: 400,
    });
    expect(done.data).toMatchObject({
      status: 'completed',
      folio: expect.stringMatching(/^INT-\d{8}$/),
      change: 40,
    });
    expect(qty(100, 1)).toBe(1);
    const sale = db.sales[0];
    expect(sale).toMatchObject({
      customer_user_id: 9,
      seller_user_id: 7,
      status: 'paid',
      total: 360,
    });
    expect(sale.metadata).toMatchObject({
      source: 'pos',
      counter_sale: false,
      channel: 'marketplace',
      order_folio: a.data.folio,
    });
    expect(db.saleLines).toEqual([
      expect.objectContaining({
        catalog_item_id: 100,
        quantity: 2,
        unit_price: 180,
      }),
    ]);
    expect(db.movements[0].sale_id).toBe(sale.id);
    const mine = await svc.getMine(9, a.data.id);
    expect(mine.data.sale_folio).toBe(done.data.folio);
    await expect(svc.cancelMine(9, a.data.id)).rejects.toThrow('completada');
  });

  it('el vendedor ve contadores de pedidos por aceptar y apartados', async () => {
    const a = await order(9, [{ item_id: 101, quantity: 1 }]);
    await order(10, [{ item_id: 101, quantity: 1 }]);
    await svc.accept(7, a.data.id, {});
    const res = await svc.listIncoming(7, { status: 'open' });
    expect(res.counts).toEqual({ pending: 1, accepted: 1 });
    expect(res.data.map((o: any) => o.customer.name).sort()).toEqual([
      'Ana López',
      'Beto Ruiz',
    ]);
    expect((await svc.pendingCount(7)).data.pending).toBe(1);
  });

  describe('anticipos y fecha del apartado', () => {
    it('aparta con fecha propia y anticipo; abona; al entregar cobra solo el resto sin duplicar ingresos', async () => {
      const a = await order(9, [{ item_id: 101, quantity: 2 }]); // $300
      const when = new Date(Date.now() + 5 * 86400000).toISOString();
      const ok = await svc.accept(7, a.data.id, {
        expires_at: when,
        deposit: { amount: 100, payment_method: 'efectivo' },
      });
      expect(ok.data).toMatchObject({
        status: 'accepted',
        paid: 100,
        remaining: 200,
      });
      expect(+new Date(ok.data.expires_at as any)).toBe(+new Date(when));
      expect(db.sales).toHaveLength(1);
      expect(db.sales[0]).toMatchObject({
        total: 100,
        status: 'paid',
        customer_user_id: 9,
      });
      expect(db.sales[0].metadata).toMatchObject({
        kind: 'anticipo',
        source: 'pos',
        order_folio: a.data.folio,
      });

      await expect(
        svc.addDeposit(7, a.data.id, {
          amount: 250,
          payment_method: 'tarjeta',
        }),
      ).rejects.toThrow('resta $200');
      const ab = await svc.addDeposit(7, a.data.id, {
        amount: 50,
        payment_method: 'tarjeta',
      });
      expect(ab.data).toMatchObject({ paid: 150, remaining: 150 });
      expect(ab.data.payments).toHaveLength(2);

      await expect(
        svc.complete(7, a.data.id, {
          payment_method: 'efectivo',
          cash_received: 100,
        }),
      ).rejects.toThrow('no alcanza');
      const done = await svc.complete(7, a.data.id, {
        payment_method: 'efectivo',
        cash_received: 200,
      });
      expect(done.data).toMatchObject({
        status: 'completed',
        charged: 150,
        change: 50,
      });
      const final = db.sales[db.sales.length - 1];
      expect(final).toMatchObject({
        subtotal: 300,
        discount_total: 150,
        total: 150,
      });
      // Ingresos: 100 + 50 + 150 = 300 (el total una sola vez)
      expect(
        db.sales
          .filter((x: any) => x.status === 'paid')
          .reduce((n: number, x: any) => n + Number(x.total), 0),
      ).toBe(300);
    });

    it('fechas inválidas y extender el apartado', async () => {
      const a = await order(9, [{ item_id: 101, quantity: 1 }]);
      await expect(
        svc.accept(7, a.data.id, {
          expires_at: new Date(Date.now() - 1000).toISOString(),
        }),
      ).rejects.toThrow('futura');
      await expect(
        svc.accept(7, a.data.id, {
          expires_at: new Date(Date.now() + 90 * 86400000).toISOString(),
        }),
      ).rejects.toThrow('60 días');
      await svc.accept(7, a.data.id, {});
      const later = new Date(Date.now() + 10 * 86400000).toISOString();
      const ext = await svc.extend(7, a.data.id, { expires_at: later });
      expect(+new Date(ext.data.expires_at as any)).toBe(+new Date(later));
      expect(
        db.notifications.some(
          (n: any) => n.title === 'Nueva fecha de tu apartado',
        ),
      ).toBe(true);
    });

    it('al rechazar se devuelve el anticipo; si el cliente cancela, según la política de la tienda', async () => {
      const a = await order(9, [{ item_id: 101, quantity: 1 }]);
      await svc.accept(7, a.data.id, {
        deposit: { amount: 50, payment_method: 'efectivo' },
      });
      await svc.reject(7, a.data.id, { reason: 'Sin talla' });
      expect(db.sales[0].status).toBe('cancelled');
      expect(db.payments[0].status).toBe('refunded');

      db.orderSettings.push({
        company_id: 50,
        hold_hours: 48,
        accepts_orders: true,
        deposit_policy: 'keep',
      });
      const b = await order(10, [{ item_id: 101, quantity: 1 }]);
      await svc.accept(7, b.data.id, {
        deposit: { amount: 40, payment_method: 'efectivo' },
      });
      const mine = await svc.cancelMine(10, b.data.id);
      expect(mine.data).toMatchObject({ status: 'cancelled', paid: 40 });
      expect(db.sales[1].status).toBe('paid');
      expect(db.payments[1].status).toBe('kept');
    });

    it('la política pública de la tienda incluye el anticipo mínimo', async () => {
      await svc.saveSettings(7, 50, {
        min_deposit_percent: 30,
        deposit_policy: 'keep',
        hold_hours: 72,
      });
      const p = await svc.publicPolicy(50);
      expect(p.data).toMatchObject({
        hold_hours: 72,
        min_deposit_percent: 30,
        min_deposit_amount: null,
        deposit_policy: 'keep',
      });
      await svc.saveSettings(7, 50, { min_deposit_amount: 100 });
      expect((await svc.publicPolicy(50)).data).toMatchObject({
        min_deposit_percent: null,
        min_deposit_amount: 100,
      });
    });
  });
});
