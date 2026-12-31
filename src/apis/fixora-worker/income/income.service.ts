import { Injectable } from '@nestjs/common';
import { CreateIncomeDto } from './dto/create-income.dto';
import { UpdateIncomeDto } from './dto/update-income.dto';
import { GetSalesTotalDto, PeriodType } from './dto/get-sales-total.dto';
import { PrismaService } from '../../../prisma/prisma.service';

/** Ventas que cuentan como ingreso: citas cobradas y ventas de productos (punto de venta / inventario). */
type StatsRow = Record<
  | 'completed_sum'
  | 'completed_count'
  | 'pending_sum'
  | 'pending_count'
  | 'p_today_sum'
  | 'p_previous_sum'
  | 'period_sum'
  | 'period_count'
  | 'courtesy_count'
  | 's_today_sum'
  | 's_previous_sum',
  bigint | number | string | null
>;

type ProposalRow = {
  id: number;
  price_total: number | null;
  status: string;
  title: string;
  created_at: Date;
  updated_at: Date;
  issuer_id: number;
  first_name: string | null;
  second_name: string | null;
};

const incomeSalesWhere = (sellerId: number) => ({
  seller_user_id: sellerId,
  status: 'paid' as const,
  OR: [
    { reservation_id: { not: null } },
    { metadata: { path: ['source'], equals: 'pos' } },
  ],
});

@Injectable()
export class IncomeService {
  constructor(private readonly prisma: PrismaService) {}

  create(createIncomeDto: CreateIncomeDto) {
    return 'This action adds a new income';
  }

  findAll() {
    return `This action returns all income`;
  }

  findOne(id: number) {
    return `This action returns a #${id} income`;
  }

  update(id: number, updateIncomeDto: UpdateIncomeDto) {
    return `This action updates a #${id} income`;
  }

  remove(id: number) {
    return `This action removes a #${id} income`;
  }

  async getSalesTotal(dto: GetSalesTotalDto) {
    const { userId, period } = dto;
    const now = new Date();
    let startDate: Date;

    switch (period) {
      case PeriodType.DAY:
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        break;
      case PeriodType.WEEK:
        const dayOfWeek = now.getDay();
        const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        startDate = new Date(now);
        startDate.setDate(now.getDate() - diff);
        startDate.setHours(0, 0, 0, 0);
        break;
      case PeriodType.MONTH:
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case PeriodType.YEAR:
        startDate = new Date(now.getFullYear(), 0, 1);
        break;
      default:
        throw new Error('Invalid period type');
    }

    // Suma y conteo en la base (índice seller_user_id, status, created_at)
    const agg = await this.prisma.sale.aggregate({
      where: {
        seller_user_id: userId,
        status: 'paid',
        created_at: { gte: startDate, lte: now },
      },
      _sum: { total: true },
      _count: { _all: true },
    });
    const totalSales = Number(agg._sum.total ?? 0);

    return {
      userId,
      period,
      startDate,
      endDate: now,
      totalSales,
      salesCount: agg._count._all,
    };
  }

  async getProfessionalStats(professionalId: number, period: string) {
    const now = new Date();
    let startDate: Date;

    switch (period) {
      case 'day':
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        break;
      case 'week':
        const dayOfWeek = now.getDay();
        const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        startDate = new Date(now);
        startDate.setDate(now.getDate() - diff);
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'month':
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case 'year':
        startDate = new Date(now.getFullYear(), 0, 1);
        break;
      default:
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    }

    // Todas las consultas van en paralelo (antes eran 6 en serie: ~4.6 s contra la base en la nube)
    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );
    // Variación contra el periodo anterior del mismo tipo (ayer, semana pasada, mes pasado, año pasado)
    const previousStart = new Date(startDate);
    if (period === 'day') previousStart.setDate(previousStart.getDate() - 1);
    else if (period === 'week')
      previousStart.setDate(previousStart.getDate() - 7);
    else if (period === 'year')
      previousStart.setFullYear(previousStart.getFullYear() - 1);
    else previousStart.setMonth(previousStart.getMonth() - 1);

    // Una sola ida a la base (antes 8 consultas: con 5 conexiones por proceso iban en 2 tandas). Las sumas se hacen
    // en SQL con FILTER sobre las mismas condiciones de antes; los valores van como parámetros, nunca concatenados.
    // Índices: JobProposal(receiver_id, status, updated_at) y sales(seller_user_id, status, created_at).
    const [row] = await this.prisma.$queryRaw<StatsRow[]>`
      WITH p AS (
        SELECT
          COALESCE(SUM(price_total) FILTER (WHERE status = 'accepted' AND updated_at >= ${startDate} AND updated_at <= ${now}), 0) AS completed_sum,
          COUNT(*) FILTER (WHERE status = 'accepted' AND updated_at >= ${startDate} AND updated_at <= ${now}) AS completed_count,
          COALESCE(SUM(price_total) FILTER (WHERE status = 'active'), 0) AS pending_sum,
          COUNT(*) FILTER (WHERE status = 'active') AS pending_count,
          COALESCE(SUM(price_total) FILTER (WHERE status = 'accepted' AND updated_at >= ${todayStart} AND updated_at <= ${now}), 0) AS today_sum,
          COALESCE(SUM(price_total) FILTER (WHERE status = 'accepted' AND updated_at >= ${previousStart} AND updated_at < ${startDate}), 0) AS previous_sum
        FROM "JobProposal"
        WHERE receiver_id = ${professionalId} AND status IN ('accepted', 'active')
      ),
      s AS (
        SELECT
          COALESCE(SUM(total) FILTER (WHERE created_at >= ${startDate} AND created_at <= ${now}), 0) AS period_sum,
          COUNT(*) FILTER (WHERE created_at >= ${startDate} AND created_at <= ${now}) AS period_count,
          COUNT(*) FILTER (WHERE created_at >= ${startDate} AND created_at <= ${now} AND metadata #> '{courtesy}' = 'true'::jsonb) AS courtesy_count,
          COALESCE(SUM(total) FILTER (WHERE created_at >= ${todayStart} AND created_at <= ${now}), 0) AS today_sum,
          COALESCE(SUM(total) FILTER (WHERE created_at >= ${previousStart} AND created_at < ${startDate}), 0) AS previous_sum
        FROM sales
        WHERE seller_user_id = ${professionalId}
          AND status = 'paid'
          AND (reservation_id IS NOT NULL OR metadata #> '{source}' = '"pos"'::jsonb)
      )
      SELECT
        p.completed_sum, p.completed_count, p.pending_sum, p.pending_count, p.today_sum AS p_today_sum,
        p.previous_sum AS p_previous_sum, s.period_sum, s.period_count, s.courtesy_count, s.today_sum AS s_today_sum,
        s.previous_sum AS s_previous_sum
      FROM p, s`;
    const n = (v: unknown) => Number(v ?? 0);
    // price_total está en centavos; sales.total en pesos
    const completedAgg = {
      _sum: { price_total: n(row.completed_sum) },
      _count: { _all: n(row.completed_count) },
    };
    const pendingAgg = {
      _sum: { price_total: n(row.pending_sum) },
      _count: { _all: n(row.pending_count) },
    };
    const appointmentAgg = {
      _sum: { total: n(row.period_sum) },
      _count: { _all: n(row.period_count) },
    };
    const courtesyCount = n(row.courtesy_count);
    const todayProposalAgg = { _sum: { price_total: n(row.p_today_sum) } };
    const todaySalesAgg = { _sum: { total: n(row.s_today_sum) } };
    const previousIncome = n(row.p_previous_sum) / 100 + n(row.s_previous_sum);

    const pendingProposals = pendingAgg._count._all;
    const pendingAmount = Number(pendingAgg._sum.price_total ?? 0) / 100;

    // price_total está en centavos
    const totalIncome =
      Number(completedAgg._sum.price_total ?? 0) / 100 +
      Number(appointmentAgg._sum.total ?? 0);

    const completedJobs = completedAgg._count._all + appointmentAgg._count._all;
    const paidJobs =
      completedAgg._count._all + (appointmentAgg._count._all - courtesyCount);
    const averageJobValue = paidJobs > 0 ? totalIncome / paidJobs : 0;

    const todayIncome =
      Number(todayProposalAgg._sum.price_total ?? 0) / 100 +
      Number(todaySalesAgg._sum.total ?? 0);

    const growthPercent =
      previousIncome > 0
        ? Math.round(((totalIncome - previousIncome) / previousIncome) * 1000) /
          10
        : null;

    return {
      totalIncome,
      todayIncome,
      completedJobs,
      pendingJobs: pendingProposals,
      pendingAmount,
      previousIncome,
      growthPercent,
      averageJobValue,
      period,
      startDate,
      endDate: now,
    };
  }

  async getProfessionalTransactions(
    professionalId: number,
    limit: number = 10,
  ) {
    // Propuestas (con el nombre del cliente) y ventas (con cliente, tienda y líneas) salen en paralelo, cada una en
    // una sola consulta: antes eran ~5 idas a la base una tras otra.
    const [proposals, sales] = await Promise.all([
      this.prisma.$queryRaw<ProposalRow[]>`
        SELECT p.id, p.price_total, p.status::text AS status, p.title, p.created_at, p.updated_at, p.issuer_id,
               u.first_name, u.second_name
        FROM "JobProposal" p
        LEFT JOIN users u ON u.id = p.issuer_id
        WHERE p.receiver_id = ${professionalId} AND p.status IN ('accepted', 'active')
        ORDER BY p.updated_at DESC
        LIMIT ${limit}`,
      this.prisma.sale.findMany({
        relationLoadStrategy: 'join',
        where: incomeSalesWhere(professionalId),
        select: {
          id: true,
          public_code: true,
          total: true,
          metadata: true,
          created_at: true,
          reservation_id: true,
          customer: { select: { first_name: true, second_name: true } },
          company: { select: { legal_name: true, trade_name: true } },
          lines: {
            select: { title: true, item_type: true, quantity: true },
            orderBy: { line_no: 'asc' },
          },
        },
        orderBy: { created_at: 'desc' },
        take: limit,
      }),
    ]);

    const clientName = (p: ProposalRow) =>
      p.first_name == null
        ? 'Cliente'
        : `${p.first_name} ${p.second_name || ''}`.trim() || 'Cliente';

    const fromProposals = proposals.map((proposal) => ({
      id: proposal.id,
      key: `proposal-${proposal.id}`,
      source: 'proposal' as const,
      client: clientName(proposal),
      jobTitle: proposal.title,
      amount: Number(proposal.price_total) / 100,
      courtesy: false,
      date: proposal.updated_at,
      status: proposal.status === 'accepted' ? 'completed' : 'pending',
    }));

    const fromAppointments = sales.map((sale) => {
      const meta = (sale.metadata ?? {}) as Record<string, unknown>;
      const courtesy = meta.courtesy === true;
      if (meta.source === 'pos') {
        // Venta de productos (punto de venta o "Registrar venta" del inventario)
        const pieces = sale.lines.reduce((n, l) => n + Number(l.quantity), 0);
        const first = sale.lines[0]?.title ?? 'Productos';
        return {
          id: sale.id,
          key: `sale-${sale.id}`,
          source: 'product' as const,
          sale_id: sale.id,
          folio: sale.public_code,
          client:
            meta.counter_sale === true
              ? 'Venta de mostrador'
              : `${sale.customer?.first_name ?? ''} ${sale.customer?.second_name ?? ''}`.trim() ||
                'Cliente',
          jobTitle:
            sale.lines.length > 1
              ? `${first} y ${sale.lines.length - 1} más`
              : first,
          store: sale.company
            ? sale.company.trade_name || sale.company.legal_name
            : null,
          pieces,
          paymentMethod:
            typeof meta.payment_label === 'string' ? meta.payment_label : null,
          amount: Number(sale.total),
          courtesy: false,
          date: sale.created_at,
          status: 'completed',
        };
      }
      return {
        id: sale.id,
        key: `sale-${sale.id}`,
        source: 'appointment' as const,
        sale_id: sale.id,
        folio: sale.public_code,
        client:
          `${sale.customer?.first_name ?? ''} ${sale.customer?.second_name ?? ''}`.trim() ||
          'Cliente',
        jobTitle: (
          sale.lines.find((l) => l.item_type === 'service')?.title ??
          sale.lines[0]?.title ??
          'Cita'
        ).replace(/ \(cortesía\)$/, ''),
        // Cortesía: sin monto (la app muestra "Cortesía · sin cargo")
        amount: courtesy ? null : Number(sale.total),
        courtesy,
        date: sale.created_at,
        status: 'completed',
      };
    });

    return [...fromProposals, ...fromAppointments]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, limit);
  }
}
