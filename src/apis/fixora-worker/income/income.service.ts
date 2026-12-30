import { Injectable } from '@nestjs/common';
import { CreateIncomeDto } from './dto/create-income.dto';
import { UpdateIncomeDto } from './dto/update-income.dto';
import { GetSalesTotalDto, PeriodType } from './dto/get-sales-total.dto';
import { PrismaService } from 'src/prisma/prisma.service';

/** Ventas que cuentan como ingreso: citas cobradas y ventas de productos (punto de venta / inventario). */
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

  /**
   * Ingreso cobrado en [from, to): propuestas aceptadas + citas cobradas. Las cortesías se guardan en $0, así que
   * sumarlas no cambia el total: la suma se hace completa en la base sin traer filas.
   */
  private async incomeInRange(professionalId: number, from: Date, to: Date) {
    const [proposals, sales] = await Promise.all([
      this.prisma.jobProposal.aggregate({
        where: {
          receiver_id: professionalId,
          status: 'accepted',
          updated_at: { gte: from, lt: to },
        },
        _sum: { price_total: true },
      }),
      this.prisma.sale.aggregate({
        where: {
          ...incomeSalesWhere(professionalId),
          created_at: { gte: from, lt: to },
        },
        _sum: { total: true },
      }),
    ]);
    return (
      Number(proposals._sum.price_total ?? 0) / 100 +
      Number(sales._sum.total ?? 0)
    );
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

    // Todo se suma y cuenta en la base (antes se traían todas las filas del periodo): con miles de trabajos al año
    // la respuesta sigue siendo instantánea. Índices: JobProposal(receiver_id, status, updated_at) y
    // sales(seller_user_id, status, created_at).
    const appointmentSalesWhere = incomeSalesWhere(professionalId);
    const [
      completedAgg,
      pendingAgg,
      appointmentAgg,
      courtesyCount,
      todayProposalAgg,
      todaySalesAgg,
      previousIncome,
    ] = await Promise.all([
      // Propuestas aceptadas (trabajos completados) - receiver_id es el profesional
      this.prisma.jobProposal.aggregate({
        where: {
          receiver_id: professionalId,
          status: 'accepted',
          updated_at: { gte: startDate, lte: now },
        },
        _sum: { price_total: true },
        _count: { _all: true },
      }),
      // Propuestas pendientes (por cobrar): cuántas y por cuánto
      this.prisma.jobProposal.aggregate({
        where: { receiver_id: professionalId, status: 'active' },
        _sum: { price_total: true },
        _count: { _all: true },
      }),
      // Citas completadas (cada una genera una venta al completarse); las cortesías van en $0 y no suman
      this.prisma.sale.aggregate({
        where: {
          ...appointmentSalesWhere,
          created_at: { gte: startDate, lte: now },
        },
        _sum: { total: true },
        _count: { _all: true },
      }),
      // Cortesías del periodo: cuentan como trabajo completado pero no como trabajo cobrado
      this.prisma.sale.count({
        where: {
          ...appointmentSalesWhere,
          created_at: { gte: startDate, lte: now },
          metadata: { path: ['courtesy'], equals: true },
        },
      }),
      // Ingresos de hoy
      this.prisma.jobProposal.aggregate({
        where: {
          receiver_id: professionalId,
          status: 'accepted',
          updated_at: { gte: todayStart, lte: now },
        },
        _sum: { price_total: true },
      }),
      this.prisma.sale.aggregate({
        where: {
          ...appointmentSalesWhere,
          created_at: { gte: todayStart, lte: now },
        },
        _sum: { total: true },
      }),
      this.incomeInRange(professionalId, previousStart, startDate),
    ]);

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
    const proposals = await this.prisma.jobProposal.findMany({
      where: {
        receiver_id: professionalId,
        status: {
          in: ['accepted', 'active'],
        },
      },
      select: {
        id: true,
        price_total: true,
        status: true,
        title: true,
        created_at: true,
        updated_at: true,
        issuer_id: true,
      },
      orderBy: {
        updated_at: 'desc',
      },
      take: limit,
    });

    // Obtener nombres de clientes
    const issuerIds = [...new Set(proposals.map((p) => p.issuer_id))];
    const users = await this.prisma.user.findMany({
      where: { id: { in: issuerIds } },
      select: { id: true, first_name: true, second_name: true },
    });

    const userMap = new Map(
      users.map((u) => [u.id, `${u.first_name} ${u.second_name || ''}`.trim()]),
    );

    const fromProposals = proposals.map((proposal) => ({
      id: proposal.id,
      key: `proposal-${proposal.id}`,
      source: 'proposal' as const,
      client: userMap.get(proposal.issuer_id) || 'Cliente',
      jobTitle: proposal.title,
      amount: Number(proposal.price_total) / 100,
      courtesy: false,
      date: proposal.updated_at,
      status: proposal.status === 'accepted' ? 'completed' : 'pending',
    }));

    const sales = await this.prisma.sale.findMany({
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
    });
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
