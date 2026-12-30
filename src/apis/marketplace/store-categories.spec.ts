/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any -- base falsa en memoria para pruebas */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { SupabaseStorageService } from '../storage/supabase-storage.service';
import { GoogleMapsService } from '../google-maps/google-maps.service';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { MyStoresController } from './my-stores.controller';
import { MyStoresService } from './my-stores.service';
import { MyCategoriesController } from './my-categories.controller';

// ---------- Base en memoria con un "where" sencillo (igualdad, in, not, gt) ----------
const matches = (row: any, where: any = {}): boolean =>
  Object.entries(where).every(([k, v]: [string, any]) => {
    if (k === 'OR') return (v as any[]).some((w) => matches(row, w));
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if ('in' in v) return v.in.includes(row[k]);
      if ('not' in v) return row[k] !== v.not;
      if ('gt' in v) return row[k] > v.gt;
    }
    return row[k] === v;
  });

let db: any;
const reset = () => {
  db = {
    companies: [
      {
        id: 50,
        owner_user_id: 7,
        is_active: true,
        trade_name: 'Blessman',
        legal_name: 'Luis Lopez',
        logo_url:
          'https://x.supabase.co/storage/v1/object/public/company-photos/logo-50.webp',
      },
      { id: 51, owner_user_id: 7, is_active: true },
      { id: 60, owner_user_id: 8, is_active: true },
    ],
    cats: [
      {
        id: 1,
        name: 'Artículos',
        slug: 'articulos',
        is_global: true,
        level: 0,
        parent_id: null,
        user_id: null,
        company_id: null,
        is_active: true,
        sort_order: 0,
        is_erp_synced: false,
      },
      {
        id: 2,
        name: 'Servicios',
        slug: 'servicios',
        is_global: true,
        level: 0,
        parent_id: null,
        user_id: null,
        company_id: null,
        is_active: true,
        sort_order: 0,
        is_erp_synced: false,
      },
      // De antes (sin tienda): "Cabello" con subcategoría "Ceras", usada en las tiendas 50 y 51
      {
        id: 10,
        name: 'Cabello',
        slug: 'cabello',
        is_global: false,
        level: 1,
        parent_id: 1,
        user_id: 7,
        company_id: null,
        is_active: true,
        sort_order: 0,
        is_erp_synced: false,
      },
      {
        id: 11,
        name: 'Ceras',
        slug: 'ceras',
        is_global: false,
        level: 2,
        parent_id: 10,
        user_id: 7,
        company_id: null,
        is_active: true,
        sort_order: 0,
        is_erp_synced: false,
      },
      // Categoría de servicios de la persona: no se toca
      {
        id: 12,
        name: 'Cortes',
        slug: 'cortes',
        is_global: false,
        level: 1,
        parent_id: 2,
        user_id: 7,
        company_id: null,
        is_active: true,
        sort_order: 0,
        is_erp_synced: false,
      },
    ],
    items: [
      {
        id: 100,
        user_id: 7,
        company_id: 50,
        category_id: 11,
        item_type: 'article',
        is_erp_synced: false,
      },
      {
        id: 101,
        user_id: 7,
        company_id: 51,
        category_id: 10,
        item_type: 'article',
        is_erp_synced: false,
      },
      {
        id: 102,
        user_id: 7,
        company_id: 51,
        category_id: 11,
        item_type: 'article',
        is_erp_synced: false,
      },
    ],
    erp: null,
    promos: [] as any[],
    sales: 0,
    redemptions: 0,
  };
};
let nextId = 1000;
const deletedFiles: string[] = [];
const storage: any = {
  deleteImage: async (path: string, bucket: string) => {
    deletedFiles.push(`${bucket}/${path}`);
    return true;
  },
};
const prisma: any = {
  $transaction: async (ops: any[]) => Promise.all(ops),
  catalogPromotion: {
    count: async ({ where }: any) =>
      db.promos.filter((x: any) => matches(x, where)).length,
    updateMany: async ({ where, data }: any) => {
      const hit = db.promos.filter((x: any) => matches(x, where));
      hit.forEach((x: any) => Object.assign(x, data));
      return { count: hit.length };
    },
    deleteMany: async ({ where }: any) => {
      const before = db.promos.length;
      db.promos = db.promos.filter((x: any) => !matches(x, where));
      return { count: before - db.promos.length };
    },
  },
  catalogCoupon: {
    count: async () => 0,
    updateMany: async () => ({ count: 0 }),
    deleteMany: async () => ({ count: 0 }),
  },
  sale: { count: async () => db.sales },
  catalogCouponRedemption: { count: async () => db.redemptions },
  user: { update: async () => ({}) },
  erpConnection: { findUnique: async () => db.erp },
  userCompanyMembership: { findFirst: async () => db.membership ?? null },
  company: {
    findUnique: async ({ where }: any) =>
      db.companies.find((c: any) => c.id === where.id) ?? null,
    findMany: async ({ where }: any) =>
      db.companies
        .filter((c: any) => matches(c, where))
        .sort((a: any, b: any) => a.id - b.id),
    count: async ({ where }: any) =>
      db.companies.filter((c: any) => matches(c, where)).length,
    delete: async ({ where }: any) => {
      const c = db.companies.find((x: any) => x.id === where.id);
      db.companies = db.companies.filter((x: any) => x.id !== where.id);
      return c;
    },
  },
  catalogCategory: {
    count: async ({ where }: any) =>
      db.cats.filter((c: any) => matches(c, where)).length,
    findFirst: async ({ where }: any) =>
      db.cats.find((c: any) => matches(c, where)) ?? null,
    findUnique: async ({ where }: any) =>
      db.cats.find((c: any) => c.id === where.id) ?? null,
    findMany: async ({ where }: any) =>
      db.cats
        .filter((c: any) => matches(c, where))
        .map((c: any) => ({
          ...c,
          _count: {
            catalogItems: db.items.filter(
              (i: any) =>
                i.category_id === c.id && i.company_id === where.company_id,
            ).length,
          },
        })),
    updateMany: async ({ where, data }: any) => {
      const hit = db.cats.filter((c: any) => matches(c, where));
      hit.forEach((c: any) => Object.assign(c, data));
      return { count: hit.length };
    },
    create: async ({ data }: any) => {
      const c = {
        id: nextId++,
        is_global: false,
        sort_order: 0,
        is_erp_synced: false,
        ...data,
      };
      db.cats.push(c);
      return c;
    },
    update: async ({ where, data }: any) =>
      Object.assign(
        db.cats.find((c: any) => c.id === where.id),
        data,
      ),
    deleteMany: async ({ where }: any) => {
      const before = db.cats.length;
      db.cats = db.cats.filter((c: any) => !matches(c, where));
      return { count: before - db.cats.length };
    },
    delete: async ({ where }: any) => {
      const c = db.cats.find((x: any) => x.id === where.id);
      db.cats = db.cats.filter((x: any) => x.id !== where.id);
      return c;
    },
  },
  catalogItem: {
    findUnique: async ({ where }: any) =>
      db.items.find((i: any) => i.id === where.id) ?? null,
    findMany: async ({ where, distinct }: any) => {
      const rows = db.items.filter((i: any) => matches(i, where));
      if (distinct)
        return [...new Set(rows.map((r: any) => r.company_id))].map(
          (company_id) => ({ company_id }),
        );
      return rows;
    },
    updateMany: async ({ where, data }: any) => {
      const hit = db.items.filter((i: any) => matches(i, where));
      hit.forEach((i: any) => Object.assign(i, data));
      return { count: hit.length };
    },
    update: async ({ where, data }: any) =>
      Object.assign(
        db.items.find((i: any) => i.id === where.id),
        data,
      ),
    deleteMany: async ({ where }: any) => {
      const before = db.items.length;
      db.items = db.items.filter((i: any) => !matches(i, where));
      return { count: before - db.items.length };
    },
  },
  companyBranch: { findUnique: async () => null, count: async () => 0 },
};

describe('categorías de productos por tienda', () => {
  let app: INestApplication;
  let tok: string;
  let tok8: string;
  const H = () => ({ Authorization: `Bearer ${tok}` });
  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test' })],
      controllers: [MyStoresController, MyCategoriesController],
      providers: [
        MyStoresService,
        AppJwtGuard,
        { provide: PrismaService, useValue: prisma },
        { provide: SupabaseStorageService, useValue: storage },
        { provide: GoogleMapsService, useValue: {} },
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

  it('las categorías de antes siguen a sus productos (copia por tienda) y las de servicios no se tocan', async () => {
    const r50 = await S().get('/my-stores/50/categories').set(H()).expect(200);
    expect(r50.body.data.root_id).toBe(1);
    expect(r50.body.data.categories).toEqual([
      expect.objectContaining({
        id: 10,
        name: 'Cabello',
        children: [expect.objectContaining({ id: 11, name: 'Ceras' })],
      }),
    ]);
    const r51 = await S().get('/my-stores/51/categories').set(H()).expect(200);
    const [copy] = r51.body.data.categories;
    expect(copy).toMatchObject({ name: 'Cabello' });
    expect(copy.id).not.toBe(10);
    expect(copy.children[0]).toMatchObject({ name: 'Ceras' });
    // Productos de la tienda 51 apuntan a la copia; los de la 50 siguen en la original
    expect(db.items.find((i: any) => i.id === 101).category_id).toBe(copy.id);
    expect(db.items.find((i: any) => i.id === 102).category_id).toBe(
      copy.children[0].id,
    );
    expect(db.items.find((i: any) => i.id === 100).category_id).toBe(11);
    expect(db.cats.find((c: any) => c.id === 12).company_id).toBeNull();
    // Idempotente: otra lectura no duplica
    await S().get('/my-stores/51/categories').set(H()).expect(200);
    expect(db.cats.filter((c: any) => c.name === 'Cabello')).toHaveLength(2);
  });

  it('crear categoría y subcategoría; no más de dos niveles; solo en mis tiendas', async () => {
    const c = await S()
      .post('/my-stores/50/categories')
      .set(H())
      .send({ name: ' Bebidas ' })
      .expect(201);
    expect(c.body.data).toMatchObject({
      name: 'Bebidas',
      parent_id: 1,
      level: 1,
    });
    const sub = await S()
      .post('/my-stores/50/categories')
      .set(H())
      .send({ name: 'Frías', parent_id: c.body.data.id })
      .expect(201);
    expect(sub.body.data).toMatchObject({
      parent_id: c.body.data.id,
      level: 2,
    });
    await S()
      .post('/my-stores/50/categories')
      .set(H())
      .send({ name: 'X', parent_id: sub.body.data.id })
      .expect(400);
    // Padre de otra tienda mía
    await S()
      .post('/my-stores/51/categories')
      .set(H())
      .send({ name: 'X', parent_id: c.body.data.id })
      .expect(400);
    await S()
      .post('/my-stores/60/categories')
      .set(H())
      .send({ name: 'X' })
      .expect(403);
    await S()
      .post('/my-stores/50/categories')
      .set(H())
      .send({ name: '' })
      .expect(400);
    await S()
      .post('/my-stores/50/categories')
      .set({ Authorization: `Bearer ${tok8}` })
      .send({ name: 'X' })
      .expect(403);
  });

  it('renombrar u ocultar; tienda del ERP en solo lectura', async () => {
    const c = await S()
      .post('/my-stores/50/categories')
      .set(H())
      .send({ name: 'Bebidas' })
      .expect(201);
    const r = await S()
      .patch(`/my-stores/50/categories/${c.body.data.id}`)
      .set(H())
      .send({ name: 'Refrescos', is_active: false })
      .expect(200);
    expect(r.body.data).toMatchObject({ name: 'Refrescos', is_active: false });
    await S()
      .patch(`/my-stores/51/categories/${c.body.data.id}`)
      .set(H())
      .send({ name: 'x' })
      .expect(404);
    db.erp = { company_id: 50, is_active: true };
    await S()
      .post('/my-stores/50/categories')
      .set(H())
      .send({ name: 'Y' })
      .expect(409);
  });

  it('mover un producto a otra tienda exige una categoría de la tienda destino', async () => {
    await S().get('/my-stores/50/categories').set(H()).expect(200); // adopta las de antes
    const dest = await S()
      .post('/my-stores/51/categories')
      .set(H())
      .send({ name: 'Nueva' })
      .expect(201);
    // Categoría de la tienda 50 no vale en la 51
    await S()
      .patch('/my-stores/items/100/placement')
      .set(H())
      .send({ company_id: 51, category_id: 10 })
      .expect(400);
    const ok = await S()
      .patch('/my-stores/items/100/placement')
      .set(H())
      .send({ company_id: 51, category_id: dest.body.data.id })
      .expect(200);
    expect(ok.body.data).toMatchObject({
      company_id: 51,
      category_id: dest.body.data.id,
    });
  });

  describe('eliminar categorías', () => {
    const del = (store: number, cat: number, body: any = {}, tokn?: string) =>
      S()
        .delete(`/my-stores/${store}/categories/${cat}`)
        .set({ Authorization: `Bearer ${tokn ?? tok}` })
        .send(body);
    beforeEach(async () => {
      await S().get('/my-stores/50/categories').set(H()).expect(200); // adopta las de antes (10 y 11 → tienda 50)
    });

    it('sin categoría + borrar subcategorías: los productos nunca se borran', async () => {
      const r = await del(50, 10, {
        products: 'uncategorize',
        subcategories: 'delete',
      }).expect(200);
      expect(r.body.data).toMatchObject({
        moved_items: 1,
        deleted_categories: 2,
      });
      expect(db.cats.find((c: any) => c.id === 10)).toBeUndefined();
      expect(db.cats.find((c: any) => c.id === 11)).toBeUndefined();
      expect(db.items.find((i: any) => i.id === 100)).toMatchObject({
        category_id: 1,
      });
      expect(db.items).toHaveLength(3);
    });

    it('subir subcategorías a principales: conservan sus productos', async () => {
      const r = await del(50, 10, { subcategories: 'promote' }).expect(200);
      expect(r.body.data).toMatchObject({
        promoted_subcategories: 1,
        deleted_categories: 1,
      });
      expect(db.cats.find((c: any) => c.id === 11)).toMatchObject({
        parent_id: 1,
        level: 1,
      });
      expect(db.items.find((i: any) => i.id === 100).category_id).toBe(11);
    });

    it('mover a otra categoría de la misma tienda (con sus promociones); destinos inválidos se rechazan', async () => {
      const dest = await S()
        .post('/my-stores/50/categories')
        .set(H())
        .send({ name: 'Nueva' })
        .expect(201);
      const other = await S()
        .post('/my-stores/51/categories')
        .set(H())
        .send({ name: 'Ajena' })
        .expect(201);
      db.promos.push({ id: 900, category_id: 11 });
      await del(50, 10, { products: 'uncategorize' }).expect(409); // promoción en la subcategoría que se borra
      await del(50, 10, { products: 'move' }).expect(400); // falta destino
      await del(50, 10, { products: 'move', target_category_id: 11 }).expect(
        400,
      ); // se borra también
      await del(50, 10, {
        products: 'move',
        target_category_id: other.body.data.id,
      }).expect(400); // otra tienda
      const r = await del(50, 10, {
        products: 'move',
        target_category_id: dest.body.data.id,
      }).expect(200);
      expect(r.body.data.moved_to).toBe(dest.body.data.id);
      expect(db.items.find((i: any) => i.id === 100).category_id).toBe(
        dest.body.data.id,
      );
      expect(db.promos[0].category_id).toBe(dest.body.data.id);
    });

    it('solo el dueño; tienda del ERP en solo lectura; valida el cuerpo', async () => {
      await del(50, 10, {}, tok8).expect(403);
      await del(50, 10, { products: 'borrar' }).expect(400);
      await del(51, 10).expect(404); // la categoría es de la tienda 50
      db.erp = { company_id: 50, is_active: true };
      await del(50, 10).expect(409);
    });

    it('categorías de servicios (Mis servicios): se eliminan aparte, sin tocar las de tiendas', async () => {
      db.items.push({
        id: 200,
        user_id: 7,
        company_id: null,
        category_id: 12,
        item_type: 'service',
        is_erp_synced: false,
      });
      const r = await S()
        .delete('/my-categories/12')
        .set(H())
        .send({ products: 'uncategorize' })
        .expect(200);
      expect(r.body.data.moved_items).toBe(1);
      expect(db.items.find((i: any) => i.id === 200).category_id).toBe(2); // raíz "Servicios"
      await S().delete('/my-categories/10').set(H()).send({}).expect(404); // es de una tienda
      await S()
        .delete('/my-categories/12')
        .set({ Authorization: `Bearer ${tok8}` })
        .send({})
        .expect(404);
    });
  });

  describe('eliminar tienda', () => {
    const del = (id: number, body: any, tokn?: string) =>
      S()
        .delete(`/my-stores/${id}`)
        .set({ Authorization: `Bearer ${tokn ?? tok}` })
        .send(body);

    it('vista previa: cuenta lo que se borraría', async () => {
      await S().get('/my-stores/50/categories').set(H()).expect(200); // categorías de antes → tienda 50
      const r = await S()
        .get('/my-stores/50/delete-preview')
        .set(H())
        .expect(200);
      expect(r.body.data).toMatchObject({
        name: 'Blessman',
        items: 1,
        categories: 2,
        can_delete: true,
        blocked_by: null,
      });
    });

    it('borra productos, categorías, promociones y la tienda; pide el nombre exacto; no toca otras tiendas', async () => {
      db.items[0].main_image_url =
        'https://x.supabase.co/storage/v1/object/public/catalog-item-images/item-100.jpg';
      await S().get('/my-stores/50/categories').set(H()).expect(200);
      db.promos.push(
        { id: 1, company_id: 50 },
        { id: 2, catalog_item_id: 100 },
        { id: 3, company_id: 51 },
      );
      await del(50, { confirm_name: 'otra' }).expect(400);
      await del(50, {}).expect(400);
      deletedFiles.length = 0;
      const r = await del(50, { confirm_name: ' blessman ' }).expect(200);
      expect(r.body.data).toMatchObject({
        items: 1,
        promotions: 2,
        categories: 2,
      });
      expect(db.companies.find((c: any) => c.id === 50)).toBeUndefined();
      expect(db.items.map((i: any) => i.id).sort()).toEqual([101, 102]); // los de la tienda 51 siguen
      expect(db.cats.some((c: any) => c.company_id === 50)).toBe(false);
      expect(db.promos.map((p: any) => p.id)).toEqual([3]);
      expect(deletedFiles).toEqual([
        'company-photos/logo-50.webp',
        'catalog-item-images/item-100.jpg',
      ]);
    });

    it('no borra si hay historial (ventas o cupones usados), ni la del ERP, ni la empresa principal, ni la ajena', async () => {
      db.sales = 2;
      const p = await S()
        .get('/my-stores/50/delete-preview')
        .set(H())
        .expect(200);
      expect(p.body.data).toMatchObject({
        can_delete: false,
        blocked_by: 'history',
      });
      await del(50, { confirm_name: 'Blessman' }).expect(409);
      db.sales = 0;
      db.redemptions = 1;
      await del(50, { confirm_name: 'Blessman' }).expect(409);
      db.redemptions = 0;
      db.erp = { company_id: 50, is_active: true };
      await del(50, { confirm_name: 'Blessman' }).expect(409);
      db.erp = null;
      db.membership = { company_id: 50 };
      await del(50, { confirm_name: 'Blessman' }).expect(409);
      db.membership = null;
      await del(50, { confirm_name: 'Blessman' }, tok8).expect(403);
      expect(db.companies.find((c: any) => c.id === 50)).toBeDefined();
    });
  });
});
