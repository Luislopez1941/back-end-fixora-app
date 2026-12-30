import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  InventoryService,
  PAYMENT_LABELS,
  Tx,
  TX_OPTIONS,
} from '../inventory/inventory.service';
import {
  AcceptOrderDto,
  CompleteOrderDto,
  CreateOrderDto,
  DepositDto,
  ExtendOrderDto,
  RejectOrderDto,
  OrderSettingsDto,
  OrdersQueryDto,
} from './dto/customer-orders.dto';

const num = (v: Prisma.Decimal | number | string | null | undefined) =>
  v == null ? 0 : Number(v);
const round2 = (n: number) => Math.round(n * 100) / 100;
const DEFAULT_HOLD_HOURS = 48;
/** Cada cuánto se revisan apartados vencidos (además de al consultar). */
const EXPIRE_EVERY_MS = 10 * 60 * 1000;

export const ORDER_LABELS: Record<string, string> = {
  pending: 'Esperando que la tienda acepte',
  accepted: 'Apartado',
  completed: 'Compra completada',
  rejected: 'Rechazado',
  cancelled: 'Cancelado',
  expired: 'Vencido',
};

const OPEN = ['pending', 'accepted'];
/** Máximo que se puede extender un apartado desde hoy. */
const MAX_HOLD_DAYS = 60;

const policyOf = (v?: string | null): 'keep' | 'refund' =>
  v === 'keep' ? 'keep' : 'refund';

/** Anticipos vigentes (pagados y no devueltos) de un pedido. */
const paidOf = (o: {
  payments?: {
    kind: string;
    status: string;
    amount: Prisma.Decimal | number;
  }[];
}) =>
  round2(
    (o.payments ?? [])
      .filter((p) => p.kind === 'anticipo' && p.status !== 'refunded')
      .reduce((n, p) => n + num(p.amount), 0),
  );
const CLOSED = ['completed', 'rejected', 'cancelled', 'expired'];

const fullName = (
  u?: { first_name?: string | null; first_surname?: string | null } | null,
) =>
  u
    ? [u.first_name, u.first_surname].filter(Boolean).join(' ').trim() ||
      'Cliente'
    : 'Cliente';

type OrderWithLines = Prisma.CustomerOrderGetPayload<{
  include: { lines: true; payments: true };
}>;

/**
 * Pedidos del Marketplace: el cliente arma su carrito (uno por tienda) y pide; la tienda acepta y aparta las piezas
 * (salen de la existencia para que nadie más las compre) hasta una fecha; al entregar y cobrar se vuelve una venta
 * con folio INT- (Ingresos). Si se rechaza, se cancela o vence, las piezas regresan solas.
 */
@Injectable()
export class CustomerOrdersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CustomerOrdersService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.expireDue().catch((e: unknown) =>
        this.logger.warn(`No se pudieron vencer apartados: ${String(e)}`),
      );
    }, EXPIRE_EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ───────────────────────── Cliente (fixora) ─────────────────────────

  async create(customerId: number, dto: CreateOrderDto) {
    const company = await this.prisma.company.findUnique({
      where: { id: dto.company_id },
      select: {
        id: true,
        owner_user_id: true,
        is_active: true,
        trade_name: true,
        legal_name: true,
      },
    });
    if (!company || !company.is_active)
      throw new NotFoundException('Tienda no encontrada');
    if (company.owner_user_id === customerId)
      throw new BadRequestException('No puedes pedir en tu propia tienda');
    const settings = await this.settingsOf(company.id);
    if (!settings.accepts_orders)
      throw new ConflictException(
        'Esta tienda no está recibiendo pedidos por ahora. Escríbele por mensaje.',
      );
    const erpId = await this.inventory.erpCompanyId(company.owner_user_id);
    if (erpId === company.id)
      throw new ConflictException(
        'Esta tienda vende desde Navik ERP: escríbele por mensaje para apartar.',
      );

    const lines = await this.priceLines(
      company.id,
      company.owner_user_id,
      dto.lines,
    );
    const subtotal = round2(lines.reduce((n, l) => n + l.lineTotal, 0));
    const pieces = lines.reduce((n, l) => n + l.quantity, 0);

    const order = await this.prisma.$transaction(async (tx) => {
      const row = await tx.customerOrder.create({
        data: {
          company_id: company.id,
          seller_user_id: company.owner_user_id,
          customer_user_id: customerId,
          status: 'pending',
          note: dto.note?.trim() || null,
          hold_hours: settings.hold_hours,
          subtotal,
          total: subtotal,
          pieces,
        },
        select: { id: true },
      });
      await tx.customerOrder.update({
        where: { id: row.id },
        data: { public_code: `PED-${String(row.id).padStart(8, '0')}` },
      });
      await tx.customerOrderLine.createMany({
        data: lines.map((l) => ({
          order_id: row.id,
          catalog_item_id: l.itemId,
          variant_id: l.variantId,
          item_title: l.title,
          variant_label: l.variantLabel,
          image_url: l.image,
          quantity: l.quantity,
          unit_price: l.price,
          original_price: l.original,
          promo_name: l.promoName,
          line_total: l.lineTotal,
          tracked: l.tracked,
        })),
      });
      return row;
    }, TX_OPTIONS);

    const full = await this.load(order.id);
    await this.notify(
      company.owner_user_id,
      customerId,
      'Nuevo pedido',
      `${pieces} ${pieces === 1 ? 'pieza' : 'piezas'} · $${subtotal}. Acéptalo para apartarlas.`,
      full,
      'seller',
    );
    return {
      status: 'success',
      message: 'Pedido enviado',
      data: await this.present(full, 'customer'),
    };
  }

  async listMine(customerId: number, dto: OrdersQueryDto) {
    await this.expireDue();
    const rows = await this.prisma.customerOrder.findMany({
      where: { customer_user_id: customerId, ...this.statusWhere(dto.status) },
      include: { lines: true, payments: true },
      orderBy: { created_at: 'desc' },
      take: 100,
    });
    return {
      status: 'success',
      data: await this.presentMany(rows, 'customer'),
    };
  }

  async getMine(customerId: number, orderId: number) {
    await this.expireDue();
    const order = await this.load(orderId);
    if (order.customer_user_id !== customerId)
      throw new NotFoundException('Pedido no encontrado');
    return { status: 'success', data: await this.present(order, 'customer') };
  }

  /** El cliente cancela antes de recoger: si ya estaba apartado, las piezas regresan. */
  async cancelMine(customerId: number, orderId: number, reason?: string) {
    const order = await this.load(orderId);
    if (order.customer_user_id !== customerId)
      throw new NotFoundException('Pedido no encontrado');
    if (!OPEN.includes(order.status))
      throw new ConflictException(
        `El pedido ya está ${ORDER_LABELS[order.status]?.toLowerCase() ?? order.status}`,
      );
    const policy = (await this.settingsOf(order.company_id)).deposit_policy;
    await this.close(
      order,
      'cancelled',
      { cancel_reason: reason?.trim() || 'Cancelado por el cliente' },
      customerId,
      policy,
    );
    const full = await this.load(orderId);
    await this.notify(
      order.seller_user_id,
      customerId,
      'Pedido cancelado',
      `El cliente canceló el pedido ${order.public_code}.${order.status === 'accepted' ? ' Las piezas regresaron a tu inventario.' : ''}`,
      full,
      'seller',
    );
    return {
      status: 'success',
      message: 'Pedido cancelado',
      data: await this.present(full, 'customer'),
    };
  }

  // ───────────────────────── Vendedor (fixora_worker) ─────────────────────────

  async listIncoming(sellerId: number, dto: OrdersQueryDto) {
    await this.expireDue();
    const where: Prisma.CustomerOrderWhereInput = {
      seller_user_id: sellerId,
      ...(dto.company_id != null ? { company_id: dto.company_id } : {}),
    };
    const [rows, pending, accepted] = await Promise.all([
      this.prisma.customerOrder.findMany({
        where: { ...where, ...this.statusWhere(dto.status) },
        include: { lines: true, payments: true },
        orderBy: { created_at: 'desc' },
        take: 100,
      }),
      this.prisma.customerOrder.count({
        where: { ...where, status: 'pending' },
      }),
      this.prisma.customerOrder.count({
        where: { ...where, status: 'accepted' },
      }),
    ]);
    return {
      status: 'success',
      data: await this.presentMany(rows, 'seller'),
      counts: { pending, accepted },
    };
  }

  /** Contador para el menú (pedidos por aceptar). */
  async pendingCount(sellerId: number) {
    await this.expireDue();
    const pending = await this.prisma.customerOrder.count({
      where: { seller_user_id: sellerId, status: 'pending' },
    });
    return { status: 'success', data: { pending } };
  }

  async getIncoming(sellerId: number, orderId: number) {
    await this.expireDue();
    const order = await this.ownOrder(sellerId, orderId);
    return { status: 'success', data: await this.present(order, 'seller') };
  }

  /**
   * Aceptar = apartar: todas las piezas salen del almacén en una transacción (o nada si a una le falta). La resta es
   * atómica, así que dos pedidos a la vez nunca apartan la misma pieza ni se vende en el punto de venta.
   */
  async accept(sellerId: number, orderId: number, dto: AcceptOrderDto) {
    await this.expireDue();
    const order = await this.ownOrder(sellerId, orderId);
    if (order.status !== 'pending')
      throw new ConflictException(
        `El pedido ya está ${ORDER_LABELS[order.status]?.toLowerCase() ?? order.status}`,
      );
    const warehouse = await this.inventory.pickWarehouse(
      order.company_id,
      dto.warehouse_id,
    );
    const settings = await this.allowNegativeMap(order.lines);
    const now = new Date();
    const expires = dto.expires_at
      ? this.checkDeadline(dto.expires_at, now)
      : new Date(now.getTime() + order.hold_hours * 3600 * 1000);
    if (dto.deposit) this.checkDeposit(dto.deposit.amount, num(order.total), 0);

    await this.prisma.$transaction(async (tx) => {
      const res = await tx.customerOrder.updateMany({
        where: { id: order.id, status: 'pending' },
        data: {
          status: 'accepted',
          accepted_at: now,
          expires_at: expires,
          warehouse_id: warehouse.id,
          updated_at: now,
        },
      });
      if (res.count === 0)
        throw new ConflictException('El pedido ya cambió: recarga');
      // Los movimientos se guardan juntos al final (una consulta en vez de una por producto)
      const movementRows: Prisma.InventoryMovementCreateManyInput[] = [];
      for (const l of order.lines) {
        if (!l.tracked || l.catalog_item_id == null) continue;
        const label = l.variant_label
          ? `${l.item_title} (${l.variant_label})`
          : `"${l.item_title}"`;
        const balance = await this.inventory.moveStock(
          tx,
          warehouse.id,
          l.catalog_item_id,
          l.variant_id,
          -num(l.quantity),
          {
            allowNegative: settings.get(l.catalog_item_id) ?? false,
            label,
          },
        );
        movementRows.push({
          warehouse_id: warehouse.id,
          catalog_item_id: l.catalog_item_id,
          variant_id: l.variant_id,
          item_title: l.item_title,
          variant_label: l.variant_label,
          type: 'apartado',
          quantity: -num(l.quantity),
          balance_after: balance,
          unit_price: num(l.unit_price),
          reason: `Apartado ${order.public_code}`,
          user_id: sellerId,
          sale_id: null,
        });
      }
      if (movementRows.length)
        await tx.inventoryMovement.createMany({ data: movementRows });
      if (dto.deposit)
        await this.recordDeposit(tx, order, sellerId, dto.deposit, warehouse);
    }, TX_OPTIONS);

    const full = await this.load(order.id);
    await this.notify(
      order.customer_user_id,
      sellerId,
      '¡Tu pedido fue aceptado!',
      `Ya te apartaron ${num(order.pieces)} ${num(order.pieces) === 1 ? 'pieza' : 'piezas'}${dto.deposit ? ` con un anticipo de $${round2(dto.deposit.amount)}` : ''}. Recoge${dto.deposit ? ' y paga el resto' : ' y paga'} antes del ${this.fmtDate(expires)}.`,
      full,
      'customer',
    );
    return {
      status: 'success',
      message: 'Pedido aceptado: piezas apartadas',
      data: await this.present(full, 'seller'),
    };
  }

  async reject(sellerId: number, orderId: number, dto: RejectOrderDto) {
    const order = await this.ownOrder(sellerId, orderId);
    if (!OPEN.includes(order.status))
      throw new ConflictException(
        `El pedido ya está ${ORDER_LABELS[order.status]?.toLowerCase() ?? order.status}`,
      );
    const why = dto.reason?.trim() || 'La tienda no pudo surtir el pedido';
    await this.close(
      order,
      'rejected',
      { reject_reason: why },
      sellerId,
      dto.keep_deposit ? 'keep' : 'refund',
    );
    const full = await this.load(order.id);
    await this.notify(
      order.customer_user_id,
      sellerId,
      'Pedido rechazado',
      `${why}.`,
      full,
      'customer',
    );
    return {
      status: 'success',
      message: 'Pedido rechazado',
      data: await this.present(full, 'seller'),
    };
  }

  /**
   * Entregar y cobrar: el apartado se vuelve venta (folio INT-, Ingresos) a nombre del cliente. Las piezas ya habían
   * salido al apartar: no se descuentan otra vez; los movimientos del apartado quedan ligados a la venta.
   */
  async complete(sellerId: number, orderId: number, dto: CompleteOrderDto) {
    await this.expireDue();
    const order = await this.ownOrder(sellerId, orderId);
    if (order.status !== 'accepted')
      throw new ConflictException(
        order.status === 'pending'
          ? 'Primero acepta el pedido'
          : `El pedido ya está ${ORDER_LABELS[order.status]?.toLowerCase() ?? order.status}`,
      );
    const fullTotal = num(order.total);
    const paid = paidOf(order);
    // Solo se cobra el resto: los anticipos ya entraron a Ingresos
    const total = round2(Math.max(0, fullTotal - paid));
    const cashReceived =
      dto.payment_method === 'efectivo' ? (dto.cash_received ?? null) : null;
    if (cashReceived != null && cashReceived < total)
      throw new BadRequestException(
        'El efectivo recibido no alcanza para el resto',
      );
    const change = cashReceived != null ? round2(cashReceived - total) : null;
    const warehouse = await this.inventory.pickWarehouse(
      order.company_id,
      order.warehouse_id ?? undefined,
    );
    const now = new Date();

    const sale = await this.prisma.$transaction(async (tx) => {
      const res = await tx.customerOrder.updateMany({
        where: { id: order.id, status: 'accepted' },
        data: { status: 'completed', completed_at: now, updated_at: now },
      });
      if (res.count === 0)
        throw new ConflictException('El pedido ya cambió: recarga');
      const record = await this.inventory.createSaleRecord(tx, {
        userId: sellerId,
        companyId: order.company_id,
        customerId: order.customer_user_id,
        counter: false,
        paymentMethod: dto.payment_method,
        subtotal: fullTotal,
        discount: paid,
        total,
        cashReceived,
        change,
        warehouse: { id: warehouse.id, name: warehouse.name },
        lines: order.lines.map((l) => ({
          itemId: l.catalog_item_id,
          title: l.item_title,
          variantId: l.variant_id,
          variantLabel: l.variant_label,
          quantity: num(l.quantity),
          price: num(l.unit_price),
        })),
        extraMeta: {
          channel: 'marketplace',
          order_id: order.id,
          order_folio: order.public_code,
          ...(paid > 0
            ? {
                applied_deposits: paid,
                deposit_sale_ids: (order.payments ?? [])
                  .filter((p) => p.kind === 'anticipo' && p.status === 'paid')
                  .map((p) => p.sale_id),
              }
            : {}),
        },
      });
      await tx.customerOrder.update({
        where: { id: order.id },
        data: { sale_id: record.id },
      });
      await tx.inventoryMovement.updateMany({
        where: {
          type: 'apartado',
          reason: `Apartado ${order.public_code}`,
          sale_id: null,
        },
        data: {
          sale_id: record.id,
          reason: `Apartado ${order.public_code} · Venta ${record.folio} · ${PAYMENT_LABELS[dto.payment_method]}`,
        },
      });
      return record;
    }, TX_OPTIONS);

    const full = await this.load(order.id);
    await this.notify(
      order.customer_user_id,
      sellerId,
      'Compra completada',
      `Gracias por tu compra. Folio ${sale.folio}.`,
      full,
      'customer',
    );
    return {
      status: 'success',
      message: 'Venta registrada',
      data: {
        ...(await this.present(full, 'seller')),
        folio: sale.folio,
        change,
        charged: total,
      },
    };
  }

  /** Abono a un apartado (anticipo después de aceptar). */
  async addDeposit(sellerId: number, orderId: number, dto: DepositDto) {
    await this.expireDue();
    const order = await this.ownOrder(sellerId, orderId);
    if (order.status !== 'accepted')
      throw new ConflictException('Solo se abona a un pedido apartado');
    this.checkDeposit(dto.amount, num(order.total), paidOf(order));
    const warehouse = await this.inventory.pickWarehouse(
      order.company_id,
      order.warehouse_id ?? undefined,
    );
    const record = await this.prisma.$transaction(
      (tx) => this.recordDeposit(tx, order, sellerId, dto, warehouse),
      TX_OPTIONS,
    );
    const full = await this.load(order.id);
    const rest = round2(num(full.total) - paidOf(full));
    await this.notify(
      order.customer_user_id,
      sellerId,
      'Abono registrado',
      `Abonaste $${round2(dto.amount)} a tu pedido ${order.public_code}. Resta $${rest}.`,
      full,
      'customer',
    );
    return {
      status: 'success',
      message: 'Abono registrado',
      data: { ...(await this.present(full, 'seller')), folio: record.folio },
    };
  }

  /** Cambiar la fecha límite del apartado (extender o acortar). */
  async extend(sellerId: number, orderId: number, dto: ExtendOrderDto) {
    const order = await this.ownOrder(sellerId, orderId);
    if (order.status !== 'accepted')
      throw new ConflictException('Solo se cambia la fecha de un apartado');
    const d = this.checkDeadline(dto.expires_at, new Date());
    await this.prisma.customerOrder.update({
      where: { id: order.id },
      data: { expires_at: d, updated_at: new Date() },
    });
    const full = await this.load(order.id);
    await this.notify(
      order.customer_user_id,
      sellerId,
      'Nueva fecha de tu apartado',
      `Tu pedido ${order.public_code} queda apartado hasta el ${this.fmtDate(d)}.`,
      full,
      'customer',
    );
    return {
      status: 'success',
      message: 'Fecha actualizada',
      data: await this.present(full, 'seller'),
    };
  }

  async publicPolicy(companyId: number) {
    const s = await this.settingsOf(companyId);
    return {
      status: 'success',
      data: s,
    };
  }

  async getSettings(sellerId: number, companyId: number) {
    await this.ownCompany(sellerId, companyId);
    return { status: 'success', data: await this.settingsOf(companyId) };
  }

  async saveSettings(
    sellerId: number,
    companyId: number,
    dto: OrderSettingsDto,
  ) {
    await this.ownCompany(sellerId, companyId);
    await this.prisma.customerOrderSettings.upsert({
      where: { company_id: companyId },
      create: {
        company_id: companyId,
        hold_hours: dto.hold_hours ?? DEFAULT_HOLD_HOURS,
        accepts_orders: dto.accepts_orders ?? true,
        min_deposit_percent: dto.min_deposit_percent ?? null,
        min_deposit_amount: dto.min_deposit_amount ?? null,
        deposit_policy: dto.deposit_policy ?? 'refund',
      },
      update: {
        ...(dto.hold_hours != null ? { hold_hours: dto.hold_hours } : {}),
        ...(dto.accepts_orders != null
          ? { accepts_orders: dto.accepts_orders }
          : {}),
        // null = sin anticipo mínimo; solo uno de los dos (porcentaje o monto)
        ...(dto.min_deposit_percent !== undefined
          ? {
              min_deposit_percent: dto.min_deposit_percent,
              ...(dto.min_deposit_percent != null
                ? { min_deposit_amount: null }
                : {}),
            }
          : {}),
        ...(dto.min_deposit_amount !== undefined
          ? {
              min_deposit_amount: dto.min_deposit_amount,
              ...(dto.min_deposit_amount != null
                ? { min_deposit_percent: null }
                : {}),
            }
          : {}),
        ...(dto.deposit_policy ? { deposit_policy: dto.deposit_policy } : {}),
        updated_at: new Date(),
      },
    });
    return {
      status: 'success',
      message: 'Guardado',
      data: await this.settingsOf(companyId),
    };
  }

  // ───────────────────────── Vencimiento ─────────────────────────

  /** Apartados vencidos: regresan las piezas y se avisa a los dos. */
  async expireDue(now = new Date()) {
    const due = await this.prisma.customerOrder.findMany({
      where: { status: 'accepted', expires_at: { lt: now } },
      include: { lines: true, payments: true },
      take: 50,
    });
    for (const order of due) {
      try {
        const policy = (await this.settingsOf(order.company_id)).deposit_policy;
        const done = await this.close(
          order,
          'expired',
          { cancel_reason: 'Venció el apartado' },
          null,
          policy,
        );
        if (!done) continue;
        const full = await this.load(order.id);
        await this.notify(
          order.customer_user_id,
          order.seller_user_id,
          'Tu apartado venció',
          `No se recogió a tiempo el pedido ${order.public_code}; las piezas se liberaron.`,
          full,
          'customer',
        );
        await this.notify(
          order.seller_user_id,
          null,
          'Apartado vencido',
          `El pedido ${order.public_code} no se recogió: las piezas regresaron a tu inventario.`,
          full,
          'seller',
        );
      } catch (e) {
        this.logger.warn(
          `Apartado ${order.id} no se pudo vencer: ${String(e)}`,
        );
      }
    }
    return due.length;
  }

  // ───────────────────────── Internos ─────────────────────────

  /**
   * Cierra un pedido abierto (rechazado, cancelado o vencido). Si estaba apartado, regresa las piezas al almacén
   * con un movimiento "apartado_liberado". Devuelve false si otro proceso ya lo cerró.
   */
  private async close(
    order: OrderWithLines,
    status: 'rejected' | 'cancelled' | 'expired',
    data: { reject_reason?: string; cancel_reason?: string },
    actorId: number | null,
    depositAction: 'refund' | 'keep' = 'refund',
  ) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const res = await tx.customerOrder.updateMany({
        where: { id: order.id, status: { in: OPEN } },
        data: { status, cancelled_at: now, updated_at: now, ...data },
      });
      if (res.count === 0) return false;
      if (order.status === 'accepted' && order.warehouse_id != null) {
        await this.releaseLines(tx, order, order.warehouse_id, actorId);
      }
      // Anticipos: se devuelven (su venta sale de Ingresos) o se conservan (se quedan como ingreso)
      for (const p of order.payments ?? []) {
        if (p.kind !== 'anticipo' || p.status !== 'paid') continue;
        if (depositAction === 'refund') {
          if (p.sale_id != null)
            await tx.sale.updateMany({
              where: { id: p.sale_id, status: 'paid' },
              data: { status: 'cancelled', cancelled_at: now, updated_at: now },
            });
          await tx.customerOrderPayment.update({
            where: { id: p.id },
            data: {
              status: 'refunded',
              note: `Devuelto: ${ORDER_LABELS[status]}`,
            },
          });
        } else {
          await tx.customerOrderPayment.update({
            where: { id: p.id },
            data: {
              status: 'kept',
              note: `Conservado: ${ORDER_LABELS[status]}`,
            },
          });
        }
      }
      return true;
    }, TX_OPTIONS);
  }

  /** Registra un anticipo: una venta con folio (entra a Ingresos como "Anticipo") y el abono del pedido. */
  private async recordDeposit(
    tx: Tx,
    order: OrderWithLines,
    sellerId: number,
    dto: DepositDto,
    // Se busca antes de abrir la transacción: no debe gastar su tiempo.
    warehouse: { id: number; name: string },
  ) {
    const amount = round2(dto.amount);
    const record = await this.inventory.createSaleRecord(tx, {
      userId: sellerId,
      companyId: order.company_id,
      customerId: order.customer_user_id,
      counter: false,
      paymentMethod: dto.payment_method,
      subtotal: amount,
      discount: 0,
      total: amount,
      cashReceived: null,
      change: null,
      warehouse: { id: warehouse.id, name: warehouse.name },
      lines: [
        {
          itemId: null,
          title: `Anticipo ${order.public_code}`,
          variantId: 0,
          variantLabel: null,
          quantity: 1,
          price: amount,
        },
      ],
      extraMeta: {
        kind: 'anticipo',
        channel: 'marketplace',
        order_id: order.id,
        order_folio: order.public_code,
        pieces: 0,
      },
    });
    await tx.customerOrderPayment.create({
      data: {
        order_id: order.id,
        kind: 'anticipo',
        amount,
        payment_method: dto.payment_method,
        sale_id: record.id,
        status: 'paid',
        user_id: sellerId,
      },
    });
    return record;
  }

  private checkDeposit(amount: number, total: number, alreadyPaid: number) {
    if (!(amount > 0))
      throw new BadRequestException('Escribe el monto del anticipo');
    if (round2(alreadyPaid + amount) > total)
      throw new BadRequestException(
        `El anticipo no puede pasar del total: resta $${round2(total - alreadyPaid)}`,
      );
  }

  private checkDeadline(iso: string, now: Date) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime()))
      throw new BadRequestException('Fecha no válida');
    if (d.getTime() <= now.getTime())
      throw new BadRequestException('La fecha del apartado debe ser futura');
    if (d.getTime() > now.getTime() + MAX_HOLD_DAYS * 86400000)
      throw new BadRequestException(
        `El apartado puede durar hasta ${MAX_HOLD_DAYS} días`,
      );
    return d;
  }

  private async releaseLines(
    tx: Tx,
    order: OrderWithLines,
    warehouseId: number,
    actorId: number | null,
  ) {
    // Los movimientos se guardan juntos al final (una consulta en vez de una por producto)
    const movementRows: Prisma.InventoryMovementCreateManyInput[] = [];
    for (const l of order.lines) {
      if (!l.tracked || l.catalog_item_id == null) continue;
      const balance = await this.inventory.moveStock(
        tx,
        warehouseId,
        l.catalog_item_id,
        l.variant_id,
        num(l.quantity),
        {
          allowNegative: true,
          label: l.item_title,
        },
      );
      movementRows.push({
        warehouse_id: warehouseId,
        catalog_item_id: l.catalog_item_id,
        variant_id: l.variant_id,
        item_title: l.item_title,
        variant_label: l.variant_label,
        type: 'apartado_liberado',
        quantity: num(l.quantity),
        balance_after: balance,
        reason: `Se liberó el apartado ${order.public_code}`,
        user_id: actorId,
      });
    }
    if (movementRows.length)
      await tx.inventoryMovement.createMany({ data: movementRows });
  }

  /**
   * Líneas con precio del servidor (talla/color o producto, con la promoción vigente) y revisión de existencia. El
   * precio que manda la app no se usa.
   */
  private async priceLines(
    companyId: number,
    sellerId: number,
    input: CreateOrderDto['lines'],
  ) {
    const ids = [...new Set(input.map((l) => l.item_id))];
    const [items, variants, settings, stock, promotions] = await Promise.all([
      this.prisma.catalogItem.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          title: true,
          user_id: true,
          company_id: true,
          item_type: true,
          is_active: true,
          is_erp_synced: true,
          base_price: true,
          has_variable_price: true,
          category_id: true,
          main_image_url: true,
        },
      }),
      this.prisma.catalogItemVariant.findMany({
        where: { catalog_item_id: { in: ids }, is_active: true },
        select: {
          id: true,
          catalog_item_id: true,
          label: true,
          price: true,
          image_url: true,
        },
      }),
      this.prisma.inventoryItemSettings.findMany({
        where: { catalog_item_id: { in: ids } },
      }),
      this.prisma.inventoryStock.findMany({
        where: {
          catalog_item_id: { in: ids },
          warehouse: { company_id: companyId, is_active: true },
        },
        select: { catalog_item_id: true, variant_id: true, quantity: true },
      }),
      this.inventory.activePromotions(sellerId),
    ]);

    const merged = new Map<
      string,
      { item_id: number; variant_id: number; quantity: number }
    >();
    for (const l of input) {
      const key = `${l.item_id}:${l.variant_id ?? 0}`;
      const prev = merged.get(key);
      merged.set(key, {
        item_id: l.item_id,
        variant_id: l.variant_id ?? 0,
        quantity: (prev?.quantity ?? 0) + Number(l.quantity),
      });
    }

    return [...merged.values()].map((l) => {
      const item = items.find((x) => x.id === l.item_id);
      if (
        !item ||
        item.company_id !== companyId ||
        item.item_type !== 'article' ||
        !item.is_active
      )
        throw new BadRequestException(
          'Uno de los productos ya no está disponible en esta tienda',
        );
      if (item.is_erp_synced)
        throw new ConflictException(
          `"${item.title}" se pide por mensaje a la tienda`,
        );
      if (item.has_variable_price || num(item.base_price) <= 0)
        throw new ConflictException(
          `"${item.title}" tiene precio a convenir: pregúntale a la tienda`,
        );
      const vs = variants.filter((v) => v.catalog_item_id === item.id);
      const v = vs.find((x) => x.id === l.variant_id);
      if (vs.length > 0 && !v)
        throw new BadRequestException(
          `"${item.title}": elige la talla / color`,
        );
      if (vs.length === 0 && l.variant_id !== 0)
        throw new BadRequestException(
          `"${item.title}" no tiene tallas ni colores`,
        );

      const cfg = settings.find((x) => x.catalog_item_id === item.id);
      const rows = stock.filter((x) => x.catalog_item_id === item.id);
      const tracked = cfg ? cfg.track_inventory : rows.length > 0;
      const allowNegative = cfg?.allow_negative_stock ?? false;
      const available = rows
        .filter((r) => r.variant_id === l.variant_id)
        .reduce((n, r) => n + num(r.quantity), 0);
      const label = v ? `${item.title} (${v.label})` : `"${item.title}"`;
      if (tracked && !allowNegative && available < l.quantity) {
        throw new ConflictException(
          available <= 0
            ? `${label} se agotó`
            : `De ${label} solo quedan ${available}`,
        );
      }

      const original = v?.price != null ? num(v.price) : num(item.base_price);
      const promo = this.inventory.promoFor(promotions, item, original);
      const price = promo?.price ?? original;
      return {
        itemId: item.id,
        title: item.title,
        variantId: l.variant_id,
        variantLabel: v?.label ?? null,
        image: v?.image_url ?? item.main_image_url ?? null,
        quantity: l.quantity,
        price,
        original: promo ? original : null,
        promoName: promo?.name ?? null,
        lineTotal: round2(price * l.quantity),
        tracked,
      };
    });
  }

  private async allowNegativeMap(lines: { catalog_item_id: number | null }[]) {
    const ids = lines
      .map((l) => l.catalog_item_id)
      .filter((x): x is number => x != null);
    const rows = await this.prisma.inventoryItemSettings.findMany({
      where: { catalog_item_id: { in: ids } },
    });
    return new Map(
      rows.map((r) => [r.catalog_item_id, r.allow_negative_stock]),
    );
  }

  private async settingsOf(companyId: number) {
    const row = await this.prisma.customerOrderSettings.findUnique({
      where: { company_id: companyId },
    });
    return {
      hold_hours: row?.hold_hours ?? DEFAULT_HOLD_HOURS,
      accepts_orders: row?.accepts_orders ?? true,
      min_deposit_percent:
        row?.min_deposit_percent != null ? num(row.min_deposit_percent) : null,
      min_deposit_amount:
        row?.min_deposit_amount != null ? num(row.min_deposit_amount) : null,
      deposit_policy: policyOf(row?.deposit_policy),
    };
  }

  private async ownCompany(sellerId: number, companyId: number) {
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { owner_user_id: true },
    });
    if (!c) throw new NotFoundException('Tienda no encontrada');
    if (c.owner_user_id !== sellerId)
      throw new ForbiddenException('Esta tienda no es tuya');
  }

  private async load(orderId: number) {
    const order = await this.prisma.customerOrder.findUnique({
      where: { id: orderId },
      include: { lines: true, payments: true },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    return order;
  }

  private async ownOrder(sellerId: number, orderId: number) {
    const order = await this.load(orderId);
    if (order.seller_user_id !== sellerId)
      throw new NotFoundException('Pedido no encontrado');
    return order;
  }

  private statusWhere(
    status?: OrdersQueryDto['status'],
  ): Prisma.CustomerOrderWhereInput {
    if (!status) return {};
    if (status === 'open') return { status: { in: OPEN } };
    if (status === 'closed') return { status: { in: CLOSED } };
    return { status };
  }

  private fmtDate(d: Date) {
    return d.toLocaleString('es-MX', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Mexico_City',
    });
  }

  private async presentMany(
    rows: OrderWithLines[],
    viewer: 'customer' | 'seller',
  ) {
    const companyIds = [...new Set(rows.map((r) => r.company_id))];
    const userIds = [
      ...new Set(
        rows.map((r) =>
          viewer === 'seller' ? r.customer_user_id : r.seller_user_id,
        ),
      ),
    ];
    if (rows.length === 0) return [];
    const [companies, users] = await Promise.all([
      this.prisma.company.findMany({
        where: { id: { in: companyIds } },
        select: {
          id: true,
          trade_name: true,
          legal_name: true,
          logo_url: true,
        },
      }),
      this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: {
          id: true,
          first_name: true,
          first_surname: true,
          profilePhoto: true,
        },
      }),
    ]);
    const saleIds = [
      ...rows.map((r) => r.sale_id),
      ...rows.flatMap((r) => (r.payments ?? []).map((p) => p.sale_id)),
    ].filter((x): x is number => x != null);
    const sales = saleIds.length
      ? await this.prisma.sale.findMany({
          where: { id: { in: saleIds } },
          select: { id: true, public_code: true },
        })
      : [];
    return rows.map((r) => {
      const c = companies.find((x) => x.id === r.company_id);
      const other = users.find(
        (u) =>
          u.id ===
          (viewer === 'seller' ? r.customer_user_id : r.seller_user_id),
      );
      return {
        id: r.id,
        folio: r.public_code,
        status: r.status,
        status_label: ORDER_LABELS[r.status] ?? r.status,
        store: {
          id: r.company_id,
          name: c?.trade_name || c?.legal_name || 'Tienda',
          logo_url: c?.logo_url ?? null,
        },
        seller_user_id: r.seller_user_id,
        ...(viewer === 'seller'
          ? {
              customer: {
                id: r.customer_user_id,
                name: fullName(other),
                photo: other?.profilePhoto ?? null,
              },
            }
          : {}),
        note: r.note,
        reject_reason: r.reject_reason,
        cancel_reason: r.cancel_reason,
        hold_hours: r.hold_hours,
        subtotal: num(r.subtotal),
        total: num(r.total),
        pieces: num(r.pieces),
        sale_folio: sales.find((s) => s.id === r.sale_id)?.public_code ?? null,
        paid: paidOf(r),
        remaining: round2(Math.max(0, num(r.total) - paidOf(r))),
        payments: (r.payments ?? [])
          .filter((p) => p.kind === 'anticipo')
          .sort((a, b) => +a.created_at - +b.created_at)
          .map((p) => ({
            id: p.id,
            amount: num(p.amount),
            payment_method: p.payment_method,
            status: p.status,
            folio: sales.find((s) => s.id === p.sale_id)?.public_code ?? null,
            created_at: p.created_at,
          })),
        expires_at: r.expires_at,
        accepted_at: r.accepted_at,
        completed_at: r.completed_at,
        cancelled_at: r.cancelled_at,
        created_at: r.created_at,
        lines: r.lines.map((l) => ({
          id: l.id,
          item_id: l.catalog_item_id,
          variant_id: l.variant_id || null,
          title: l.item_title,
          variant_label: l.variant_label,
          image: l.image_url,
          quantity: num(l.quantity),
          unit_price: num(l.unit_price),
          original_price:
            l.original_price != null ? num(l.original_price) : null,
          promo_name: l.promo_name,
          line_total: num(l.line_total),
        })),
      };
    });
  }

  private async present(order: OrderWithLines, viewer: 'customer' | 'seller') {
    return (await this.presentMany([order], viewer))[0];
  }

  /** Aviso en Notificaciones (y en tiempo real si hay socket). Nunca rompe la operación. */
  private async notify(
    userId: number,
    fromUserId: number | null,
    title: string,
    message: string,
    order: OrderWithLines,
    audience: 'customer' | 'seller',
  ) {
    try {
      await this.prisma.notification.create({
        data: {
          user_id: userId,
          from_user_id: fromUserId,
          type: 'system',
          title,
          message,
          metadata: {
            kind: 'customer_order',
            audience,
            order_id: order.id,
            folio: order.public_code,
            status: order.status,
            company_id: order.company_id,
          } as Prisma.InputJsonValue,
        },
      });
    } catch (e) {
      this.logger.warn(`Aviso del pedido ${order.id} no enviado: ${String(e)}`);
    }
  }
}
