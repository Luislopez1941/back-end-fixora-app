import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { PrismaService } from '../../../prisma/prisma.service';
import { AppJwtGuard } from '../../erp-integration/app-jwt.guard';
import { IncomeController } from './income.controller';
import { IncomeService } from './income.service';

// Secreto solo para estas pruebas (nunca el JWT_SECRET real)
const TEST_SECRET = 'secreto-de-pruebas-income';

const statsRow = {
  completed_sum: BigInt(250000), // centavos: $2,500 de propuestas aceptadas en el periodo
  completed_count: BigInt(2),
  pending_sum: BigInt(80000),
  pending_count: BigInt(1),
  p_today_sum: BigInt(50000),
  p_previous_sum: BigInt(100000),
  period_sum: '1500.50', // pesos (numeric)
  period_count: BigInt(4),
  courtesy_count: BigInt(1),
  s_today_sum: '300',
  s_previous_sum: '1000',
};

describe('income (Nuvlim Pro · Ingresos)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const prisma = {
    $queryRaw: jest.fn(),
    sale: { findMany: jest.fn() },
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: TEST_SECRET })],
      controllers: [IncomeController],
      providers: [
        IncomeService,
        AppJwtGuard,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    app = mod.createNestApplication();
    await app.init();
    jwt = mod.get(JwtService);
  });
  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  const token = (sub: number) => `Bearer ${jwt.sign({ sub })}`;

  it('sin sesión responde 401 y no consulta la base', async () => {
    await request(app.getHttpServer())
      .get('/income/professional/7/stats')
      .expect(401);
    await request(app.getHttpServer())
      .get('/income/professional/7/transactions')
      .expect(401);
    await request(app.getHttpServer())
      .post('/income/sales-total')
      .send({ userId: 7, period: 'month' })
      .expect(401);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('token inválido o firmado con otro secreto responde 401', async () => {
    const other = new JwtService({ secret: 'otro-secreto' }).sign({ sub: 7 });
    await request(app.getHttpServer())
      .get('/income/professional/7/stats')
      .set('Authorization', `Bearer ${other}`)
      .expect(401);
  });

  it('con la sesión de otro usuario responde 403', async () => {
    await request(app.getHttpServer())
      .get('/income/professional/7/stats')
      .set('Authorization', token(8))
      .expect(403);
    await request(app.getHttpServer())
      .get('/income/professional/7/transactions')
      .set('Authorization', token(8))
      .expect(403);
    await request(app.getHttpServer())
      .post('/income/sales-total')
      .set('Authorization', token(8))
      .send({ userId: 7, period: 'month' })
      .expect(403);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('con su propia sesión: totales de Ingresos en una sola consulta', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([statsRow]);
    const res = await request(app.getHttpServer())
      .get('/income/professional/7/stats?period=month')
      .set('Authorization', token(7))
      .expect(200);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const b = res.body as Record<string, number | string | null>;
    expect(b.totalIncome).toBeCloseTo(2500 + 1500.5); // propuestas (centavos/100) + ventas
    expect(b.todayIncome).toBeCloseTo(500 + 300);
    expect(b.completedJobs).toBe(2 + 4);
    expect(b.pendingJobs).toBe(1);
    expect(b.pendingAmount).toBe(800);
    expect(b.previousIncome).toBe(1000 + 1000);
    // promedio solo sobre trabajos cobrados: la cortesía cuenta como hecho pero no como cobrado
    expect(b.averageJobValue).toBeCloseTo(4000.5 / (2 + (4 - 1)));
    expect(b.growthPercent).toBe(
      Math.round(((4000.5 - 2000) / 2000) * 1000) / 10,
    );
    expect(b.period).toBe('month');
  });

  it('sin movimientos: todo en cero y sin variación', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([
      Object.fromEntries(
        Object.keys(statsRow).map((k) => [
          k,
          k.endsWith('count') ? BigInt(0) : 0,
        ]),
      ),
    ]);
    const res = await request(app.getHttpServer())
      .get('/income/professional/7/stats?period=day')
      .set('Authorization', token(7))
      .expect(200);
    expect(res.body).toMatchObject({
      totalIncome: 0,
      todayIncome: 0,
      completedJobs: 0,
      pendingJobs: 0,
      pendingAmount: 0,
      averageJobValue: 0,
      growthPercent: null,
    });
  });

  it('transactions: propuestas y ventas juntas, ordenadas y con tope de 100', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([
      {
        id: 1,
        price_total: 120000,
        status: 'accepted',
        title: 'Pintura',
        created_at: new Date('2026-12-01'),
        updated_at: new Date('2026-12-10'),
        issuer_id: 3,
        first_name: 'Ana',
        second_name: null,
      },
      {
        id: 2,
        price_total: 50000,
        status: 'active',
        title: 'Plomería',
        created_at: new Date('2026-12-02'),
        updated_at: new Date('2026-12-05'),
        issuer_id: 4,
        first_name: null,
        second_name: null,
      },
    ]);
    prisma.sale.findMany.mockResolvedValueOnce([
      {
        id: 9,
        public_code: 'INT-9',
        total: '350',
        metadata: { source: 'pos', payment_label: 'Efectivo' },
        created_at: new Date('2026-12-08'),
        reservation_id: null,
        customer: null,
        company: { legal_name: 'X', trade_name: 'Tienda' },
        lines: [{ title: 'Playera', item_type: 'product', quantity: '2' }],
      },
    ]);
    const res = await request(app.getHttpServer())
      .get('/income/professional/7/transactions?limit=500')
      .set('Authorization', token(7))
      .expect(200);
    expect(
      (prisma.sale.findMany.mock.calls as unknown[][])[0][0],
    ).toMatchObject({
      take: 100,
      relationLoadStrategy: 'join',
    });
    const rows = res.body as Array<Record<string, unknown>>;
    expect(rows.map((t) => t.key)).toEqual([
      'proposal-1',
      'sale-9',
      'proposal-2',
    ]);
    expect(rows[0]).toMatchObject({
      client: 'Ana',
      amount: 1200,
      status: 'completed',
    });
    expect(rows[2]).toMatchObject({
      client: 'Cliente',
      amount: 500,
      status: 'pending',
    });
    expect(rows[1]).toMatchObject({
      source: 'product',
      folio: 'INT-9',
      pieces: 2,
      store: 'Tienda',
      amount: 350,
    });
  });
});
