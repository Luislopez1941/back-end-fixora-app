import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  appliesToItem,
  bestDiscount,
  fromCents,
  isActiveNow,
  toCents,
} from '../promotions/pricing';
import {
  CreateMovementDto,
  InventorySettingsDto,
  RegisterEntriesDto,
  RegisterSaleDto,
  StoreItemsQueryDto,
  StoreMovementsQueryDto,
  SaveVariantsDto,
  SaveWarehouseDto,
  UpdateVariantDto,
} from './dto/inventory.dto';

export type Tx = Prisma.TransactionClient;
/** La base está en Supabase (remota): cada consulta tarda; el límite de 5 s de Prisma no alcanza. */
export const TX_OPTIONS = { maxWait: 15_000, timeout: 45_000 };
export type PaymentMethod = 'efectivo' | 'tarjeta' | 'transferencia';
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
};

const num = (v: Prisma.Decimal | number | string | null | undefined) =>
  v == null ? 0 : Number(v);
/** "Quedan 2": se muestra el número cuando quedan pocas (o menos que el aviso del producto). */
const FEW_LEFT = 3;

/**
 * Inventario de productos (artículos) de las tiendas: almacenes, tallas/colores (variantes), existencias y
 * movimientos. Todo sobre el usuario del token y solo en sus tiendas. Los productos o tiendas sincronizados con
 * Navik ERP se ven pero no se modifican aquí. Producto sin tallas ni colores = variante implícita 0.
 */
@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  // ───────────────────────── Acceso ─────────────────────────

  async erpCompanyId(userId: number) {
    const conn = await this.prisma.erpConnection.findUnique({
      where: { user_id: userId },
      select: { company_id: true, is_active: true },
    });
    return conn?.is_active ? (conn.company_id ?? null) : null;
  }

  private async ownStore(userId: number, companyId: number) {
    const store = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, owner_user_id: true },
    });
    if (!store) throw new NotFoundException('Tienda no encontrada');
    if (store.owner_user_id !== userId)
      throw new ForbiddenException('Esta tienda no es tuya');
    return store;
  }

  /** Producto propio y en una tienda propia. `readOnly` = viene del ERP. */
  private async ownItem(userId: number, itemId: number) {
    const item = await this.prisma.catalogItem.findUnique({
      where: { id: itemId },
      select: {
        id: true,
        title: true,
        user_id: true,
        company_id: true,
        is_erp_synced: true,
        base_price: true,
        has_variable_price: true,
      },
    });
    if (!item) throw new NotFoundException('Producto no encontrado');
    if (item.user_id !== userId)
      throw new ForbiddenException('Este producto no es tuyo');
    if (item.company_id == null)
      throw new BadRequestException(
        'Primero pon el producto en una de tus tiendas',
      );
    const erpId = await this.erpCompanyId(userId);
    return {
      ...item,
      company_id: item.company_id,
      readOnly: item.is_erp_synced || item.company_id === erpId,
    };
  }

  private assertWritable(readOnly: boolean) {
    if (readOnly)
      throw new ConflictException(
        'El inventario de este producto se administra desde Navik ERP',
      );
  }

  // ───────────────────────── Almacenes ─────────────────────────

  /**
   * Cada tienda tiene al menos su almacén "Principal" (se crea solo). En una empresa, además uno por sucursal activa.
   * La persona solo ve "almacenes" cuando tiene 2 o más.
   */
  async ensureWarehouses(
    companyId: number,
    db: Tx | PrismaService = this.prisma,
  ) {
    const existing = await db.inventoryWarehouse.findMany({
      where: { company_id: companyId },
      select: { id: true, branch_id: true, is_default: true },
    });
    if (!existing.some((w) => w.is_default)) {
      await db.inventoryWarehouse.create({
        data: { company_id: companyId, name: 'Principal', is_default: true },
      });
    }
    const branches = await db.companyBranch.findMany({
      where: { company_id: companyId, is_active: true },
      select: { id: true, name: true },
    });
    for (const b of branches) {
      if (!existing.some((w) => w.branch_id === b.id)) {
        await db.inventoryWarehouse.create({
          data: { company_id: companyId, branch_id: b.id, name: b.name },
        });
      }
    }
  }

  private async warehousesOf(companyId: number) {
    await this.ensureWarehouses(companyId);
    return this.prisma.inventoryWarehouse.findMany({
      where: { company_id: companyId, is_active: true },
      orderBy: [{ is_default: 'desc' }, { id: 'asc' }],
      select: { id: true, name: true, branch_id: true, is_default: true },
    });
  }

  async listWarehouses(userId: number, companyId: number) {
    await this.ownStore(userId, companyId);
    const warehouses = await this.warehousesOf(companyId);
    const totals = await this.prisma.inventoryStock.groupBy({
      by: ['warehouse_id'],
      where: { warehouse_id: { in: warehouses.map((w) => w.id) } },
      _sum: { quantity: true },
    });
    return {
      status: 'success',
      data: warehouses.map((w) => ({
        ...w,
        units: num(totals.find((t) => t.warehouse_id === w.id)?._sum.quantity),
      })),
    };
  }

  async createWarehouse(
    userId: number,
    companyId: number,
    dto: SaveWarehouseDto,
  ) {
    await this.ownStore(userId, companyId);
    const name = dto.name?.trim();
    if (!name) throw new BadRequestException('Escribe el nombre del almacén');
    await this.ensureWarehouses(companyId);
    const w = await this.prisma.inventoryWarehouse.create({
      data: { company_id: companyId, name },
      select: { id: true, name: true, branch_id: true, is_default: true },
    });
    return { status: 'success', message: 'Almacén creado', data: w };
  }

  private async ownWarehouse(userId: number, warehouseId: number) {
    const w = await this.prisma.inventoryWarehouse.findUnique({
      where: { id: warehouseId },
      select: {
        id: true,
        company_id: true,
        is_default: true,
        is_active: true,
        name: true,
      },
    });
    if (!w) throw new NotFoundException('Almacén no encontrado');
    await this.ownStore(userId, w.company_id);
    return w;
  }

  async updateWarehouse(
    userId: number,
    warehouseId: number,
    dto: SaveWarehouseDto,
  ) {
    const w = await this.ownWarehouse(userId, warehouseId);
    const data: Prisma.InventoryWarehouseUpdateInput = {
      updated_at: new Date(),
    };
    if (dto.name !== undefined) {
      if (!dto.name.trim())
        throw new BadRequestException('Escribe el nombre del almacén');
      data.name = dto.name.trim();
    }
    if (dto.is_active === false && w.is_default)
      throw new ConflictException(
        'El almacén Principal no se puede desactivar',
      );
    if (dto.is_active !== undefined) data.is_active = dto.is_active;
    const updated = await this.prisma.inventoryWarehouse.update({
      where: { id: warehouseId },
      data,
      select: {
        id: true,
        name: true,
        branch_id: true,
        is_default: true,
        is_active: true,
      },
    });
    return { status: 'success', data: updated };
  }

  /** Solo se borra un almacén vacío que no sea el Principal (si tiene piezas, primero se traspasan). */
  async deleteWarehouse(userId: number, warehouseId: number) {
    const w = await this.ownWarehouse(userId, warehouseId);
    if (w.is_default)
      throw new ConflictException('El almacén Principal no se puede eliminar');
    const stock = await this.prisma.inventoryStock.aggregate({
      where: { warehouse_id: warehouseId, quantity: { not: 0 } },
      _count: { _all: true },
    });
    if (stock._count._all > 0) {
      throw new ConflictException(
        'Este almacén tiene existencias. Traspásalas a otro almacén antes de eliminarlo.',
      );
    }
    await this.prisma.inventoryWarehouse.delete({ where: { id: warehouseId } });
    return { status: 'success', message: 'Almacén eliminado' };
  }

  // ───────────────────────── Producto ─────────────────────────

  /** Todo el inventario de un producto: ajustes, tallas/colores, almacenes y existencias. */
  async itemInventory(userId: number, itemId: number) {
    const item = await this.ownItem(userId, itemId);
    const [settings, variants, warehouses, stock] = await Promise.all([
      this.prisma.inventoryItemSettings.findUnique({
        where: { catalog_item_id: itemId },
      }),
      this.prisma.catalogItemVariant.findMany({
        where: { catalog_item_id: itemId },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          option1: true,
          option2: true,
          color_hex: true,
          label: true,
          sku: true,
          price: true,
          is_active: true,
        },
      }),
      this.warehousesOf(item.company_id),
      this.prisma.inventoryStock.findMany({
        where: { catalog_item_id: itemId },
        select: { warehouse_id: true, variant_id: true, quantity: true },
      }),
    ]);
    const activeVariants = variants.filter((v) => v.is_active);
    const units = (variantId: number) =>
      stock
        .filter((s) => s.variant_id === variantId)
        .reduce((n, s) => n + num(s.quantity), 0);
    const total = stock
      .filter(
        (s) =>
          s.variant_id === 0 ||
          activeVariants.some((v) => v.id === s.variant_id),
      )
      .reduce((n, s) => n + num(s.quantity), 0);
    const threshold =
      settings?.low_stock_threshold != null
        ? num(settings.low_stock_threshold)
        : null;
    return {
      status: 'success',
      data: {
        item: {
          id: item.id,
          title: item.title,
          base_price: num(item.base_price),
          read_only: item.readOnly,
        },
        settings: {
          track_inventory: settings?.track_inventory ?? true,
          allow_negative_stock: settings?.allow_negative_stock ?? false,
          low_stock_threshold: threshold,
          option1_name: settings?.option1_name ?? 'Talla',
          option2_name: settings?.option2_name ?? 'Color',
        },
        warehouses,
        variants: variants.map((v) => ({
          ...v,
          price: v.price != null ? num(v.price) : null,
          quantity: units(v.id),
        })),
        stock: stock.map((s) => ({ ...s, quantity: num(s.quantity) })),
        total,
        low: threshold != null && total <= threshold,
      },
    };
  }

  /** Tallas × colores: se crean las combinaciones nuevas, se reactivan las que vuelven y se apagan las que se quitan. */
  async saveVariants(userId: number, itemId: number, dto: SaveVariantsDto) {
    const item = await this.ownItem(userId, itemId);
    this.assertWritable(item.readOnly);
    const clean = (xs: string[]) =>
      xs
        .map((x) => x.trim())
        .filter(
          (x, k, arr) =>
            x &&
            arr.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === k,
        );
    const sizes = clean(dto.sizes);
    const colors = dto.colors
      .map((c) => ({ name: c.name.trim(), hex: c.hex ?? null }))
      .filter(
        (c, i, arr) =>
          c.name &&
          arr.findIndex(
            (x) => x.name.toLowerCase() === c.name.toLowerCase(),
          ) === i,
      );
    const combos: {
      option1: string | null;
      option2: string | null;
      hex: string | null;
    }[] = [];
    if (sizes.length && colors.length) {
      for (const s of sizes)
        for (const c of colors)
          combos.push({ option1: s, option2: c.name, hex: c.hex });
    } else if (sizes.length) {
      for (const s of sizes)
        combos.push({ option1: s, option2: null, hex: null });
    } else {
      for (const c of colors)
        combos.push({ option1: null, option2: c.name, hex: c.hex });
    }
    if (combos.length > 200)
      throw new BadRequestException('Demasiadas combinaciones (máximo 200)');

    await this.prisma.$transaction(async (tx) => {
      await tx.inventoryItemSettings.upsert({
        where: { catalog_item_id: itemId },
        create: {
          catalog_item_id: itemId,
          option1_name: dto.option1_name?.trim() || 'Talla',
          option2_name: dto.option2_name?.trim() || 'Color',
        },
        update: {
          ...(dto.option1_name !== undefined
            ? { option1_name: dto.option1_name.trim() || 'Talla' }
            : {}),
          ...(dto.option2_name !== undefined
            ? { option2_name: dto.option2_name.trim() || 'Color' }
            : {}),
          updated_at: new Date(),
        },
      });
      const existing = await tx.catalogItemVariant.findMany({
        where: { catalog_item_id: itemId },
        select: { id: true, option1: true, option2: true },
      });
      const key = (a: string | null, b: string | null) =>
        `${(a ?? '').toLowerCase()}|${(b ?? '').toLowerCase()}`;
      const wanted = new Map(combos.map((c) => [key(c.option1, c.option2), c]));
      // Se agrupan por cambio (activa/apagada y color) para hacer una consulta por grupo y no una por talla/color
      const groups = new Map<
        string,
        { active: boolean; hex: string | null; ids: number[] }
      >();
      for (const v of existing) {
        const c = wanted.get(key(v.option1, v.option2));
        const hex = c?.hex ?? null;
        const g = `${!!c}|${hex ?? ''}`;
        if (!groups.has(g)) groups.set(g, { active: !!c, hex, ids: [] });
        groups.get(g)!.ids.push(v.id);
        if (c) wanted.delete(key(v.option1, v.option2));
      }
      const now = new Date();
      for (const g of groups.values()) {
        await tx.catalogItemVariant.updateMany({
          where: { id: { in: g.ids } },
          data: {
            is_active: g.active,
            ...(g.hex ? { color_hex: g.hex } : {}),
            updated_at: now,
          },
        });
      }
      if (wanted.size)
        await tx.catalogItemVariant.createMany({
          data: [...wanted.values()].map((c) => ({
            catalog_item_id: itemId,
            option1: c.option1,
            option2: c.option2,
            color_hex: c.hex,
            label: [c.option1, c.option2].filter(Boolean).join(' / '),
          })),
        });
    }, TX_OPTIONS);
    return this.itemInventory(userId, itemId);
  }

  async updateVariant(
    userId: number,
    variantId: number,
    dto: UpdateVariantDto,
  ) {
    const v = await this.prisma.catalogItemVariant.findUnique({
      where: { id: variantId },
      select: { catalog_item_id: true },
    });
    if (!v) throw new NotFoundException('Variante no encontrada');
    const item = await this.ownItem(userId, v.catalog_item_id);
    this.assertWritable(item.readOnly);
    const updated = await this.prisma.catalogItemVariant.update({
      where: { id: variantId },
      data: {
        ...(dto.price !== undefined ? { price: dto.price } : {}),
        ...(dto.sku !== undefined ? { sku: dto.sku.trim() || null } : {}),
        ...(dto.is_active !== undefined ? { is_active: dto.is_active } : {}),
        updated_at: new Date(),
      },
      select: {
        id: true,
        label: true,
        price: true,
        sku: true,
        is_active: true,
      },
    });
    return {
      status: 'success',
      data: {
        ...updated,
        price: updated.price != null ? num(updated.price) : null,
      },
    };
  }

  async saveSettings(
    userId: number,
    itemId: number,
    dto: InventorySettingsDto,
  ) {
    const item = await this.ownItem(userId, itemId);
    this.assertWritable(item.readOnly);
    await this.prisma.inventoryItemSettings.upsert({
      where: { catalog_item_id: itemId },
      create: {
        catalog_item_id: itemId,
        track_inventory: dto.track_inventory ?? true,
        allow_negative_stock: dto.allow_negative_stock ?? false,
        low_stock_threshold: dto.low_stock_threshold ?? null,
      },
      update: {
        ...(dto.track_inventory !== undefined
          ? { track_inventory: dto.track_inventory }
          : {}),
        ...(dto.allow_negative_stock !== undefined
          ? { allow_negative_stock: dto.allow_negative_stock }
          : {}),
        ...(dto.low_stock_threshold !== undefined
          ? { low_stock_threshold: dto.low_stock_threshold }
          : {}),
        updated_at: new Date(),
      },
    });
    return this.itemInventory(userId, itemId);
  }

  // ───────────────────────── Movimientos ─────────────────────────

  /**
   * Entrada, venta, ajuste, devolución o traspaso, en una sola transacción. La venta descuenta solo si hay
   * existencia (salvo que el producto permita vender sin existencia); el descuento es atómico (no se vende dos veces
   * la misma pieza aunque lleguen dos ventas a la vez).
   */
  async createMovement(userId: number, itemId: number, dto: CreateMovementDto) {
    const item = await this.ownItem(userId, itemId);
    this.assertWritable(item.readOnly);
    const quantity = Number(dto.quantity);
    if (dto.type !== 'ajuste' && !(quantity > 0))
      throw new BadRequestException('La cantidad debe ser mayor a 0');

    // Variante: con tallas/colores activas hay que elegir una; sin ellas, la implícita 0
    const variants = await this.prisma.catalogItemVariant.findMany({
      where: { catalog_item_id: itemId, is_active: true },
      select: { id: true, label: true, price: true },
    });
    const variantId = dto.variant_id ?? 0;
    let variantLabel: string | null = null;
    let variantPrice: number | null = null;
    if (variants.length > 0) {
      const v = variants.find((x) => x.id === variantId);
      if (!v) throw new BadRequestException('Elige la talla / color');
      variantLabel = v.label;
      variantPrice = v.price != null ? num(v.price) : null;
    } else if (variantId !== 0) {
      throw new BadRequestException('Este producto no tiene tallas ni colores');
    }

    const warehouses = await this.warehousesOf(item.company_id);
    const from =
      dto.warehouse_id != null
        ? warehouses.find((w) => w.id === dto.warehouse_id)
        : warehouses.find((w) => w.is_default);
    if (!from) throw new BadRequestException('Almacén no válido');
    let to: (typeof warehouses)[number] | undefined;
    if (dto.type === 'traspaso') {
      to = warehouses.find((w) => w.id === dto.to_warehouse_id);
      if (!to || to.id === from.id)
        throw new BadRequestException('Elige el almacén destino');
    }
    const settings = await this.prisma.inventoryItemSettings.findUnique({
      where: { catalog_item_id: itemId },
    });
    const allowNegative = settings?.allow_negative_stock ?? false;
    const unitPrice =
      dto.type === 'venta'
        ? (dto.unit_price ?? variantPrice ?? num(item.base_price))
        : null;

    const result = await this.prisma.$transaction(async (tx) => {
      const keyOf = (warehouseId: number) => ({
        warehouse_id_catalog_item_id_variant_id: {
          warehouse_id: warehouseId,
          catalog_item_id: itemId,
          variant_id: variantId,
        },
      });
      const ensureRow = (warehouseId: number) =>
        tx.inventoryStock.upsert({
          where: keyOf(warehouseId),
          create: {
            warehouse_id: warehouseId,
            catalog_item_id: itemId,
            variant_id: variantId,
            quantity: 0,
          },
          update: {},
          select: { id: true, quantity: true },
        });
      const add = async (warehouseId: number, delta: number) => {
        const row = await ensureRow(warehouseId);
        const updated = await tx.inventoryStock.update({
          where: { id: row.id },
          data: { quantity: { increment: delta }, updated_at: new Date() },
          select: { quantity: true },
        });
        return num(updated.quantity);
      };
      /** Resta solo si alcanza (atómico); con "vender sin existencia" puede quedar en negativo. */
      const take = async (
        warehouseId: number,
        q: number,
        canGoNegative: boolean,
      ) => {
        const row = await ensureRow(warehouseId);
        if (!canGoNegative) {
          const res = await tx.inventoryStock.updateMany({
            where: { id: row.id, quantity: { gte: q } },
            data: { quantity: { decrement: q }, updated_at: new Date() },
          });
          if (res.count === 0) {
            const now = await tx.inventoryStock.findUnique({
              where: { id: row.id },
              select: { quantity: true },
            });
            throw new ConflictException(
              `No hay existencia suficiente${variantLabel ? ` de ${variantLabel}` : ''}: quedan ${num(now?.quantity)}.`,
            );
          }
          const after = await tx.inventoryStock.findUnique({
            where: { id: row.id },
            select: { quantity: true },
          });
          return num(after?.quantity);
        }
        return add(warehouseId, -q);
      };
      const log = (
        warehouseId: number,
        type: string,
        delta: number,
        balance: number,
        extra: Partial<Prisma.InventoryMovementUncheckedCreateInput> = {},
      ) =>
        tx.inventoryMovement.create({
          data: {
            warehouse_id: warehouseId,
            catalog_item_id: itemId,
            variant_id: variantId,
            item_title: item.title,
            variant_label: variantLabel,
            type,
            quantity: delta,
            balance_after: balance,
            reason: dto.reason?.trim() || null,
            user_id: userId,
            ...extra,
          },
          select: {
            id: true,
            type: true,
            quantity: true,
            balance_after: true,
            warehouse_id: true,
          },
        });

      if (dto.type === 'entrada' || dto.type === 'devolucion') {
        const bal = await add(from.id, quantity);
        return [await log(from.id, dto.type, quantity, bal)];
      }
      if (dto.type === 'venta') {
        const bal = await take(from.id, quantity, allowNegative);
        const price = unitPrice ?? 0;
        const amount = Math.round(price * quantity * 100) / 100;
        const record = await this.createSaleRecord(tx, {
          userId,
          companyId: item.company_id,
          customerId: userId,
          counter: true,
          paymentMethod: dto.payment_method ?? null,
          subtotal: amount,
          discount: 0,
          total: amount,
          cashReceived: null,
          change: null,
          warehouse: { id: from.id, name: from.name },
          lines: [
            {
              itemId,
              title: item.title,
              variantId,
              variantLabel,
              quantity,
              price,
            },
          ],
        });
        return [
          await log(from.id, 'venta', -quantity, bal, {
            unit_price: unitPrice,
            sale_id: record.id,
            reason: [
              `Venta ${record.folio}`,
              dto.payment_method ? PAYMENT_LABELS[dto.payment_method] : null,
              dto.reason?.trim() || null,
            ]
              .filter(Boolean)
              .join(' · '),
          }),
        ];
      }
      if (dto.type === 'ajuste') {
        // La cantidad es lo que se contó: se registra la diferencia
        const row = await ensureRow(from.id);
        const delta = quantity - num(row.quantity);
        const bal = await add(from.id, delta);
        return [await log(from.id, 'ajuste', delta, bal)];
      }
      // Traspaso: sale de uno y entra al otro (nunca deja negativo el de origen)
      const balFrom = await take(from.id, quantity, false);
      const balTo = await add(to!.id, quantity);
      return [
        await log(from.id, 'traspaso_salida', -quantity, balFrom, {
          related_warehouse_id: to!.id,
        }),
        await log(to!.id, 'traspaso_entrada', quantity, balTo, {
          related_warehouse_id: from.id,
        }),
      ];
    }, TX_OPTIONS);

    const inventory = (await this.itemInventory(userId, itemId)).data;
    return {
      status: 'success',
      message: 'Movimiento registrado',
      data: {
        movements: result.map((m) => ({
          ...m,
          quantity: num(m.quantity),
          balance_after: num(m.balance_after),
        })),
        inventory,
      },
    };
  }

  async listMovements(userId: number, itemId: number, page = 1) {
    await this.ownItem(userId, itemId);
    const take = 20;
    const [rows, total] = await Promise.all([
      this.prisma.inventoryMovement.findMany({
        where: { catalog_item_id: itemId },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * take,
        take,
        select: {
          id: true,
          type: true,
          quantity: true,
          balance_after: true,
          unit_price: true,
          variant_label: true,
          reason: true,
          created_at: true,
          warehouse: { select: { id: true, name: true } },
          relatedWarehouse: { select: { id: true, name: true } },
        },
      }),
      this.prisma.inventoryMovement.count({
        where: { catalog_item_id: itemId },
      }),
    ]);
    return {
      status: 'success',
      data: rows.map((r) => ({
        ...r,
        quantity: num(r.quantity),
        balance_after: num(r.balance_after),
        unit_price: r.unit_price != null ? num(r.unit_price) : null,
      })),
      pagination: {
        page,
        limit: take,
        total,
        totalPages: Math.ceil(total / take),
      },
    };
  }

  // ───────────────────────── Tienda completa (sección Inventario y punto de venta) ─────────────────────────

  /** Tienda propia + si es del ERP (solo lectura). */
  private async storeAccess(userId: number, companyId: number) {
    await this.ownStore(userId, companyId);
    const erpId = await this.erpCompanyId(userId);
    return { readOnly: companyId === erpId };
  }

  /** Almacén elegido (si es de la tienda) o el Principal. */
  async pickWarehouse(companyId: number, warehouseId?: number) {
    const warehouses = await this.warehousesOf(companyId);
    const w =
      warehouseId != null
        ? warehouses.find((x) => x.id === warehouseId)
        : warehouses.find((x) => x.is_default);
    if (!w) throw new BadRequestException('Almacén no válido');
    return w;
  }

  /**
   * Productos de la tienda con su existencia (total o del almacén elegido) y desglose por talla/color.
   * filter: low (pocas), out (agotados), untracked (sin inventario), available (con existencia: punto de venta).
   */
  private async storeRows(
    userId: number,
    companyId: number,
    dto: { q?: string; warehouse_id?: number },
  ) {
    const { readOnly } = await this.storeAccess(userId, companyId);
    const q = dto.q?.trim();
    const items = await this.prisma.catalogItem.findMany({
      where: {
        user_id: userId,
        company_id: companyId,
        item_type: 'article',
        ...(q ? { title: { contains: q, mode: 'insensitive' } } : {}),
      },
      orderBy: [{ title: 'asc' }],
      select: {
        id: true,
        title: true,
        main_image_url: true,
        base_price: true,
        has_variable_price: true,
        is_active: true,
        is_erp_synced: true,
        category_id: true,
      },
    });
    const ids = items.map((i) => i.id);
    const promotions = ids.length ? await this.activePromotions(userId) : [];
    const [settings, variants, stock] = ids.length
      ? await Promise.all([
          this.prisma.inventoryItemSettings.findMany({
            where: { catalog_item_id: { in: ids } },
          }),
          this.prisma.catalogItemVariant.findMany({
            where: { catalog_item_id: { in: ids }, is_active: true },
            orderBy: { id: 'asc' },
            select: {
              id: true,
              catalog_item_id: true,
              label: true,
              option1: true,
              option2: true,
              color_hex: true,
              price: true,
            },
          }),
          this.prisma.inventoryStock.findMany({
            where: {
              catalog_item_id: { in: ids },
              ...(dto.warehouse_id != null
                ? { warehouse_id: dto.warehouse_id }
                : {}),
              warehouse: { company_id: companyId, is_active: true },
            },
            select: { catalog_item_id: true, variant_id: true, quantity: true },
          }),
        ])
      : [[], [], []];

    const rows = items.map((it) => {
      const cfg = settings.find((x) => x.catalog_item_id === it.id);
      const vs = variants.filter((v) => v.catalog_item_id === it.id);
      const st = stock.filter((x) => x.catalog_item_id === it.id);
      const qty = (variantId: number) =>
        st
          .filter((x) => x.variant_id === variantId)
          .reduce((n, x) => n + num(x.quantity), 0);
      const tracked = cfg
        ? cfg.track_inventory
        : st.length > 0 || vs.length > 0;
      const total = vs.length ? vs.reduce((n, v) => n + qty(v.id), 0) : qty(0);
      const threshold =
        cfg?.low_stock_threshold != null ? num(cfg.low_stock_threshold) : null;
      const price = num(it.base_price);
      const promo = (base: number) =>
        it.has_variable_price ? null : this.promoFor(promotions, it, base);
      const itemPromo = promo(price);
      return {
        id: it.id,
        title: it.title,
        image: it.main_image_url,
        base_price: price,
        /** Precio con la promoción vigente (null si no hay). */
        sale_price: itemPromo?.price ?? null,
        promo_name: itemPromo?.name ?? null,
        has_variable_price: it.has_variable_price,
        is_active: it.is_active,
        read_only: readOnly || it.is_erp_synced,
        tracked,
        allow_negative_stock: cfg?.allow_negative_stock ?? false,
        total,
        low: tracked && total > 0 && threshold != null && total <= threshold,
        out: tracked && total <= 0,
        variants: vs.map((v) => ({
          id: v.id,
          label: v.label,
          option1: v.option1,
          option2: v.option2,
          color_hex: v.color_hex,
          price: v.price != null ? num(v.price) : null,
          sale_price:
            v.price != null
              ? (promo(num(v.price))?.price ?? null)
              : (itemPromo?.price ?? null),
          quantity: qty(v.id),
        })),
      };
    });
    return rows;
  }

  /** Promociones vigentes del vendedor (mismas reglas que en la app de clientes). */
  async activePromotions(userId: number) {
    const now = new Date();
    const rows = await this.prisma.catalogPromotion.findMany({
      where: { user_id: userId, is_active: true },
    });
    return rows.filter(
      (p) =>
        isActiveNow(p, now) &&
        (p.max_uses == null || p.used_count < p.max_uses),
    );
  }

  /** La promoción que más descuenta a ese precio (sin acumular), o null. */
  promoFor(
    promotions: Awaited<ReturnType<InventoryService['activePromotions']>>,
    item: { id: number; category_id: number | null },
    base: number,
  ) {
    const cents = toCents(base);
    if (cents <= 0) return null;
    const best = bestDiscount(
      cents,
      promotions
        .filter((p) => appliesToItem(p, item))
        .map((p) => ({
          item: p,
          type: p.discount_type,
          value: p.discount_value,
        })),
    );
    return best
      ? { price: fromCents(cents - best.cents), name: best.item.name }
      : null;
  }

  async storeItems(userId: number, companyId: number, dto: StoreItemsQueryDto) {
    const rows = await this.storeRows(userId, companyId, dto);
    const filter = dto.filter ?? 'all';
    const filtered = rows.filter((r) =>
      filter === 'low'
        ? r.low
        : filter === 'out'
          ? r.out
          : filter === 'untracked'
            ? !r.tracked
            : filter === 'available'
              ? r.is_active &&
                (!r.tracked || r.total > 0 || r.allow_negative_stock)
              : true,
    );
    const page = dto.page ?? 1;
    const take = 30;
    return {
      status: 'success',
      data: filtered.slice((page - 1) * take, page * take),
      pagination: {
        page,
        limit: take,
        total: filtered.length,
        totalPages: Math.ceil(filtered.length / take),
      },
    };
  }

  /** Resumen de la tienda: productos, piezas, agotados, con pocas piezas y valor aproximado (piezas × precio). */
  async storeSummary(userId: number, companyId: number, warehouseId?: number) {
    const rows = await this.storeRows(userId, companyId, {
      warehouse_id: warehouseId,
    });
    const tracked = rows.filter((r) => r.tracked);
    const value = tracked.reduce(
      (n, r) =>
        n +
        (r.variants.length
          ? r.variants.reduce(
              (m: number, v) =>
                m + Math.max(0, v.quantity) * (v.price ?? r.base_price),
              0,
            )
          : Math.max(0, r.total) * r.base_price),
      0,
    );
    return {
      status: 'success',
      data: {
        products: rows.length,
        tracked: tracked.length,
        units: tracked.reduce((n, r) => n + Math.max(0, r.total), 0),
        out_of_stock: tracked.filter((r) => r.out).length,
        low: tracked.filter((r) => r.low).length,
        untracked: rows.length - tracked.length,
        value: Math.round(value * 100) / 100,
      },
    };
  }

  /** Historial de toda la tienda, filtrable por tipo, fechas y almacén. */
  async storeMovements(
    userId: number,
    companyId: number,
    dto: StoreMovementsQueryDto,
  ) {
    await this.ownStore(userId, companyId);
    const page = dto.page ?? 1;
    const take = 30;
    const where: Prisma.InventoryMovementWhereInput = {
      warehouse: { company_id: companyId },
      ...(dto.warehouse_id != null ? { warehouse_id: dto.warehouse_id } : {}),
      ...(dto.type
        ? dto.type === 'traspaso'
          ? { type: { in: ['traspaso_salida', 'traspaso_entrada'] } }
          : { type: dto.type }
        : {}),
      ...(dto.from || dto.to
        ? {
            created_at: {
              ...(dto.from ? { gte: new Date(`${dto.from}T00:00:00`) } : {}),
              ...(dto.to ? { lte: new Date(`${dto.to}T23:59:59.999`) } : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.inventoryMovement.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * take,
        take,
        select: {
          id: true,
          type: true,
          quantity: true,
          balance_after: true,
          unit_price: true,
          item_title: true,
          variant_label: true,
          reason: true,
          created_at: true,
          catalog_item_id: true,
          warehouse: { select: { id: true, name: true } },
        },
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);
    return {
      status: 'success',
      data: rows.map((r) => ({
        ...r,
        quantity: num(r.quantity),
        balance_after: num(r.balance_after),
        unit_price: r.unit_price != null ? num(r.unit_price) : null,
      })),
      pagination: {
        page,
        limit: take,
        total,
        totalPages: Math.ceil(total / take),
      },
    };
  }

  /** Valida las líneas (productos de esta tienda, talla/color correcta) y prepara lo necesario para moverlas. */
  private async prepareLines(
    userId: number,
    companyId: number,
    lines: RegisterSaleDto['lines'],
  ) {
    if (!lines?.length)
      throw new BadRequestException('Agrega al menos un producto');
    const ids = [...new Set(lines.map((l) => l.item_id))];
    const [items, variants, settings] = await Promise.all([
      this.prisma.catalogItem.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          title: true,
          user_id: true,
          company_id: true,
          is_erp_synced: true,
          base_price: true,
        },
      }),
      this.prisma.catalogItemVariant.findMany({
        where: { catalog_item_id: { in: ids }, is_active: true },
        select: { id: true, catalog_item_id: true, label: true, price: true },
      }),
      this.prisma.inventoryItemSettings.findMany({
        where: { catalog_item_id: { in: ids } },
      }),
    ]);
    return lines.map((l, i) => {
      const item = items.find((x) => x.id === l.item_id);
      if (!item || item.user_id !== userId || item.company_id !== companyId) {
        throw new BadRequestException(
          `Línea ${i + 1}: el producto no es de esta tienda`,
        );
      }
      if (item.is_erp_synced)
        throw new ConflictException(
          `"${item.title}" se administra desde Navik ERP`,
        );
      const vs = variants.filter((v) => v.catalog_item_id === item.id);
      const variantId = l.variant_id ?? 0;
      const v = vs.find((x) => x.id === variantId);
      if (vs.length > 0 && !v)
        throw new BadRequestException(
          `"${item.title}": elige la talla / color`,
        );
      if (vs.length === 0 && variantId !== 0)
        throw new BadRequestException(
          `"${item.title}" no tiene tallas ni colores`,
        );
      const cfg = settings.find((x) => x.catalog_item_id === item.id);
      return {
        itemId: item.id,
        title: item.title,
        variantId,
        variantLabel: v?.label ?? null,
        quantity: Number(l.quantity),
        defaultPrice: v?.price != null ? num(v.price) : num(item.base_price),
        unitPrice: l.unit_price,
        allowNegative: cfg?.allow_negative_stock ?? false,
      };
    });
  }

  /**
   * Suma o resta existencia dentro de una transacción, en UNA consulta. Restar sin permiso de negativo es atómico:
   * solo descuenta si alcanza (la condición va en el mismo UPDATE) y, si no, falla sin tocar nada.
   */
  async moveStock(
    tx: Tx,
    warehouseId: number,
    itemId: number,
    variantId: number,
    delta: number,
    opts: { allowNegative: boolean; label: string },
  ) {
    const key = {
      warehouse_id_catalog_item_id_variant_id: {
        warehouse_id: warehouseId,
        catalog_item_id: itemId,
        variant_id: variantId,
      },
    };
    if (delta < 0 && !opts.allowNegative) {
      try {
        const row = await tx.inventoryStock.update({
          where: { ...key, quantity: { gte: -delta } },
          data: { quantity: { decrement: -delta }, updated_at: new Date() },
          select: { quantity: true },
        });
        return num(row.quantity);
      } catch (e) {
        // P2025: no existe el renglón o no alcanza la existencia
        if ((e as { code?: string })?.code !== 'P2025') throw e;
        const now = await tx.inventoryStock.findUnique({
          where: key,
          select: { quantity: true },
        });
        throw new ConflictException(
          `No hay existencia suficiente de ${opts.label}: quedan ${num(now?.quantity)}.`,
        );
      }
    }
    const row = await tx.inventoryStock.upsert({
      where: key,
      create: {
        warehouse_id: warehouseId,
        catalog_item_id: itemId,
        variant_id: variantId,
        quantity: delta,
      },
      update: { quantity: { increment: delta }, updated_at: new Date() },
      select: { quantity: true },
    });
    return num(row.quantity);
  }

  /** Cliente de la venta: el indicado (debe existir) o, en venta de mostrador, el mismo vendedor. */
  private async saleCustomer(userId: number, customerUserId?: number) {
    if (customerUserId == null || customerUserId === userId)
      return { customerId: userId, counter: customerUserId == null };
    const u = await this.prisma.user.findUnique({
      where: { id: customerUserId },
      select: { id: true },
    });
    if (!u) throw new BadRequestException('Cliente no encontrado');
    return { customerId: u.id, counter: false };
  }

  /**
   * Registra la venta de productos igual que la de un servicio: una venta (`sales`) cobrada con su folio
   * INT-00000000 y sus líneas (`sale_lines`). Así aparece en Ingresos, en los totales y en reportes.
   */
  async createSaleRecord(
    tx: Tx,
    input: {
      userId: number;
      companyId: number;
      customerId: number;
      counter: boolean;
      paymentMethod: PaymentMethod | null;
      subtotal: number;
      discount: number;
      total: number;
      cashReceived: number | null;
      change: number | null;
      warehouse: { id: number; name: string };
      lines: {
        /** null si el producto ya se borró (pedido viejo). */
        itemId: number | null;
        title: string;
        variantId: number;
        variantLabel: string | null;
        quantity: number;
        price: number;
      }[];
      /** Datos extra en metadata (p. ej. el pedido del Marketplace de donde viene). */
      extraMeta?: Record<string, unknown>;
    },
  ) {
    const sale = await tx.sale.create({
      data: {
        public_code: null,
        customer_user_id: input.customerId,
        seller_user_id: input.userId,
        company_id: input.companyId,
        status: 'paid',
        currency: 'MXN',
        subtotal: input.subtotal,
        tax_total: 0,
        discount_total: input.discount,
        total: input.total,
        paid_at: new Date(),
        metadata: {
          source: 'pos',
          counter_sale: input.counter,
          payment_method: input.paymentMethod,
          payment_label: input.paymentMethod
            ? PAYMENT_LABELS[input.paymentMethod]
            : null,
          cash_received: input.cashReceived,
          change: input.change,
          warehouse_id: input.warehouse.id,
          warehouse_name: input.warehouse.name,
          pieces: input.lines.reduce((n, l) => n + l.quantity, 0),
          ...(input.extraMeta ?? {}),
        } as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    // Mismo folio que las ventas de servicios
    const folio = `INT-${String(sale.id).padStart(8, '0')}`;
    await tx.sale.update({
      where: { id: sale.id },
      data: { public_code: folio, updated_at: new Date() },
    });
    await tx.saleLine.createMany({
      data: input.lines.map((l, i) => {
        const lineTotal = Math.round(l.price * l.quantity * 100) / 100;
        return {
          sale_id: sale.id,
          catalog_item_id: l.itemId,
          line_no: i + 1,
          title: l.variantLabel ? `${l.title} (${l.variantLabel})` : l.title,
          item_type: 'article' as const,
          quantity: l.quantity,
          unit_price: l.price,
          line_subtotal: lineTotal,
          line_total: lineTotal,
          item_snapshot: {
            source: 'pos',
            title: l.title,
            variant_id: l.variantId || null,
            variant_label: l.variantLabel,
          } as Prisma.InputJsonValue,
        };
      }),
    });
    return { id: sale.id, folio };
  }

  /**
   * Clientes para asignar a una venta: quienes ya te reservaron o te compraron (los más recientes primero).
   * Sin datos de contacto: solo id y nombre.
   */
  async myCustomers(userId: number, q?: string) {
    const [reservations, sales] = await Promise.all([
      this.prisma.reservation.findMany({
        where: { receiver_id: userId, issuer_id: { not: userId } },
        select: { issuer_id: true },
        orderBy: { id: 'desc' },
        take: 500,
      }),
      this.prisma.sale.findMany({
        where: { seller_user_id: userId, customer_user_id: { not: userId } },
        select: { customer_user_id: true },
        orderBy: { id: 'desc' },
        take: 500,
      }),
    ]);
    const ids = [
      ...new Set([
        ...sales.map((s) => s.customer_user_id),
        ...reservations.map((r) => r.issuer_id),
      ]),
    ];
    if (ids.length === 0) return { status: 'success', data: [] };
    const term = q?.trim();
    const users = await this.prisma.user.findMany({
      where: {
        id: { in: ids },
        ...(term
          ? {
              OR: [
                { first_name: { contains: term, mode: 'insensitive' } },
                { second_name: { contains: term, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: { id: true, first_name: true, second_name: true },
    });
    const order = new Map(ids.map((id, i) => [id, i]));
    return {
      status: 'success',
      data: users
        .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
        .slice(0, 30)
        .map((u) => ({
          id: u.id,
          name: `${u.first_name} ${u.second_name ?? ''}`.trim(),
        })),
    };
  }

  /** Detalle de una venta propia (de productos o de servicio) para Ingresos. */
  async saleDetail(userId: number, saleId: number) {
    const sale = await this.prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        lines: { orderBy: { line_no: 'asc' } },
        customer: { select: { id: true, first_name: true, second_name: true } },
        company: { select: { id: true, legal_name: true, trade_name: true } },
      },
    });
    if (!sale || sale.seller_user_id !== userId)
      throw new NotFoundException('Venta no encontrada');
    const meta = (sale.metadata ?? {}) as Record<string, any>;
    const isProduct = meta.source === 'pos';
    return {
      status: 'success',
      data: {
        id: sale.id,
        folio: sale.public_code,
        kind: isProduct ? 'product' : 'service',
        status: sale.status,
        created_at: sale.created_at,
        cancelled_at: sale.cancelled_at,
        client:
          isProduct && meta.counter_sale
            ? 'Venta de mostrador'
            : `${sale.customer?.first_name ?? ''} ${sale.customer?.second_name ?? ''}`.trim() ||
              'Cliente',
        store: sale.company
          ? {
              id: sale.company.id,
              name: sale.company.trade_name || sale.company.legal_name,
            }
          : null,
        warehouse: meta.warehouse_name ?? null,
        payment_method: meta.payment_label ?? null,
        cash_received: meta.cash_received ?? null,
        change: meta.change ?? null,
        pieces: isProduct
          ? sale.lines.reduce((n, l) => n + num(l.quantity), 0)
          : null,
        subtotal: num(sale.subtotal),
        discount: num(sale.discount_total),
        /** "Anticipos" cuando la venta liquida un apartado con abonos. */
        discount_label: meta.applied_deposits ? 'Anticipos' : 'Descuento',
        order_folio: meta.order_folio ?? null,
        is_deposit: meta.kind === 'anticipo',
        total: num(sale.total),
        lines: sale.lines.map((l) => ({
          title: l.title,
          item_type: l.item_type,
          quantity: num(l.quantity),
          unit_price: num(l.unit_price),
          total: num(l.line_total),
        })),
        can_cancel:
          isProduct && sale.status === 'paid' && meta.order_id == null,
      },
    };
  }

  /**
   * Cancela una venta de productos: deja de contar en Ingresos y regresa las piezas al almacén de donde salieron
   * (movimiento "devolución" con el folio). Todo junto; una venta ya cancelada no se cancela dos veces.
   */
  async cancelSale(userId: number, saleId: number, reason?: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id: saleId },
      select: {
        id: true,
        seller_user_id: true,
        status: true,
        public_code: true,
        metadata: true,
      },
    });
    if (!sale || sale.seller_user_id !== userId)
      throw new NotFoundException('Venta no encontrada');
    if (((sale.metadata ?? {}) as Record<string, any>).source !== 'pos')
      throw new BadRequestException(
        'Las ventas de servicios se cancelan desde la cita',
      );
    if (sale.status !== 'paid')
      throw new ConflictException('Esta venta ya está cancelada');
    if (((sale.metadata ?? {}) as Record<string, any>).order_id != null)
      throw new ConflictException(
        'Esta venta es de un pedido del Marketplace: se administra desde Pedidos',
      );
    const note = `Cancelación ${sale.public_code}${reason?.trim() ? ` · ${reason.trim()}` : ''}`;
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.sale.updateMany({
        where: { id: sale.id, status: 'paid' },
        data: {
          status: 'cancelled',
          cancelled_at: new Date(),
          updated_at: new Date(),
        },
      });
      if (res.count === 0)
        throw new ConflictException('Esta venta ya está cancelada');
      const movements = await tx.inventoryMovement.findMany({
        where: { sale_id: sale.id, type: 'venta' },
        select: {
          warehouse_id: true,
          catalog_item_id: true,
          variant_id: true,
          item_title: true,
          variant_label: true,
          quantity: true,
          unit_price: true,
        },
      });
      // Los movimientos se guardan juntos al final (una consulta en vez de una por producto)
      const movementRows: Prisma.InventoryMovementCreateManyInput[] = [];
      for (const m of movements) {
        // Producto ya borrado del catálogo: no hay a dónde regresar la pieza
        if (m.catalog_item_id == null) continue;
        const back = Math.abs(num(m.quantity));
        const balance = await this.moveStock(
          tx,
          m.warehouse_id,
          m.catalog_item_id,
          m.variant_id,
          back,
          { allowNegative: true, label: m.item_title },
        );
        movementRows.push({
          warehouse_id: m.warehouse_id,
          catalog_item_id: m.catalog_item_id,
          variant_id: m.variant_id,
          item_title: m.item_title,
          variant_label: m.variant_label,
          type: 'devolucion',
          quantity: back,
          balance_after: balance,
          unit_price: m.unit_price,
          reason: note,
          user_id: userId,
          sale_id: sale.id,
        });
      }
      if (movementRows.length)
        await tx.inventoryMovement.createMany({ data: movementRows });
    }, TX_OPTIONS);
    return {
      status: 'success',
      message: 'Venta cancelada: las piezas regresaron al almacén',
      data: (await this.saleDetail(userId, sale.id)).data,
    };
  }

  /**
   * Punto de venta: cobra todas las líneas juntas en UNA transacción. Si a una le falta existencia no se cobra nada
   * y se dice cuál. Cada línea queda en el historial como "venta" con el folio del ticket y el método de pago.
   */
  async registerSale(userId: number, companyId: number, dto: RegisterSaleDto) {
    const { readOnly } = await this.storeAccess(userId, companyId);
    if (readOnly)
      throw new ConflictException(
        'El inventario de esta tienda se administra desde Navik ERP',
      );
    const lines = await this.prepareLines(userId, companyId, dto.lines);
    const warehouse = await this.pickWarehouse(companyId, dto.warehouse_id);
    const priced = lines.map((l) => ({
      ...l,
      price: l.unitPrice ?? l.defaultPrice,
    }));
    const subtotal =
      Math.round(priced.reduce((n, l) => n + l.price * l.quantity, 0) * 100) /
      100;
    const discount = Math.min(dto.discount ?? 0, subtotal);
    const total = Math.round((subtotal - discount) * 100) / 100;
    if (
      dto.payment_method === 'efectivo' &&
      dto.cash_received != null &&
      dto.cash_received < total
    ) {
      throw new BadRequestException(
        'El efectivo recibido no alcanza para el total',
      );
    }
    const { customerId, counter } = await this.saleCustomer(
      userId,
      dto.customer_user_id,
    );
    const cashReceived =
      dto.payment_method === 'efectivo' ? (dto.cash_received ?? null) : null;
    const change =
      cashReceived != null
        ? Math.round((cashReceived - total) * 100) / 100
        : null;

    const { movements, ticket } = await this.prisma.$transaction(async (tx) => {
      const record = await this.createSaleRecord(tx, {
        userId,
        companyId,
        customerId,
        counter,
        paymentMethod: dto.payment_method,
        subtotal,
        discount,
        total,
        cashReceived,
        change,
        warehouse: { id: warehouse.id, name: warehouse.name },
        lines: priced,
      });
      const note = `Venta ${record.folio} · ${PAYMENT_LABELS[dto.payment_method]}${discount > 0 ? ` · descuento $${discount}` : ''}`;
      const out: {
        item_id: number;
        title: string;
        variant_label: string | null;
        quantity: number;
        unit_price: number;
        balance_after: number;
      }[] = [];
      // Los movimientos se guardan juntos al final (una consulta en vez de una por producto)
      const movementRows: Prisma.InventoryMovementCreateManyInput[] = [];
      for (const l of priced) {
        const label = l.variantLabel
          ? `${l.title} (${l.variantLabel})`
          : `"${l.title}"`;
        const balance = await this.moveStock(
          tx,
          warehouse.id,
          l.itemId,
          l.variantId,
          -l.quantity,
          { allowNegative: l.allowNegative, label },
        );
        movementRows.push({
          warehouse_id: warehouse.id,
          catalog_item_id: l.itemId,
          variant_id: l.variantId,
          item_title: l.title,
          variant_label: l.variantLabel,
          type: 'venta',
          quantity: -l.quantity,
          balance_after: balance,
          unit_price: l.price,
          reason: note,
          user_id: userId,
          sale_id: record.id,
        });
        out.push({
          item_id: l.itemId,
          title: l.title,
          variant_label: l.variantLabel,
          quantity: l.quantity,
          unit_price: l.price,
          balance_after: balance,
        });
      }
      if (movementRows.length)
        await tx.inventoryMovement.createMany({ data: movementRows });
      return { movements: out, ticket: record.folio, saleId: record.id };
    }, TX_OPTIONS);
    return {
      status: 'success',
      message: 'Venta registrada',
      data: {
        ticket,
        folio: ticket,
        warehouse: { id: warehouse.id, name: warehouse.name },
        payment_method: dto.payment_method,
        subtotal,
        discount,
        total,
        cash_received: cashReceived,
        change,
        lines: movements,
      },
    };
  }

  /** Entrada múltiple: llegada de mercancía de varios productos a la vez, en una sola transacción. */
  async registerEntries(
    userId: number,
    companyId: number,
    dto: RegisterEntriesDto,
  ) {
    const { readOnly } = await this.storeAccess(userId, companyId);
    if (readOnly)
      throw new ConflictException(
        'El inventario de esta tienda se administra desde Navik ERP',
      );
    const lines = await this.prepareLines(userId, companyId, dto.lines);
    const warehouse = await this.pickWarehouse(companyId, dto.warehouse_id);
    const reason = dto.reason?.trim() || null;
    const result = await this.prisma.$transaction(async (tx) => {
      const out: {
        item_id: number;
        title: string;
        variant_label: string | null;
        quantity: number;
        balance_after: number;
      }[] = [];
      // Los movimientos se guardan juntos al final (una consulta en vez de una por producto)
      const movementRows: Prisma.InventoryMovementCreateManyInput[] = [];
      for (const l of lines) {
        const balance = await this.moveStock(
          tx,
          warehouse.id,
          l.itemId,
          l.variantId,
          l.quantity,
          { allowNegative: true, label: l.title },
        );
        movementRows.push({
          warehouse_id: warehouse.id,
          catalog_item_id: l.itemId,
          variant_id: l.variantId,
          item_title: l.title,
          variant_label: l.variantLabel,
          type: 'entrada',
          quantity: l.quantity,
          balance_after: balance,
          reason,
          user_id: userId,
        });
        out.push({
          item_id: l.itemId,
          title: l.title,
          variant_label: l.variantLabel,
          quantity: l.quantity,
          balance_after: balance,
        });
      }
      if (movementRows.length)
        await tx.inventoryMovement.createMany({ data: movementRows });
      return out;
    }, TX_OPTIONS);
    return {
      status: 'success',
      message: 'Entrada registrada',
      data: {
        warehouse: { id: warehouse.id, name: warehouse.name },
        lines: result,
      },
    };
  }

  // ───────────────────────── Público (Marketplace) ─────────────────────────

  /**
   * Disponibilidad pública de varios productos: sin cantidades exactas salvo cuando quedan pocas ("Quedan 2").
   * Productos sin inventario (sin ajustes ni existencias registradas) no muestran nada.
   */
  async publicAvailability(itemIds: number[]) {
    const out = new Map<number, PublicAvailability>();
    if (itemIds.length === 0) return out;
    const [settings, variants, stock] = await Promise.all([
      this.prisma.inventoryItemSettings.findMany({
        where: { catalog_item_id: { in: itemIds } },
      }),
      this.prisma.catalogItemVariant.findMany({
        where: { catalog_item_id: { in: itemIds }, is_active: true },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          catalog_item_id: true,
          option1: true,
          option2: true,
          color_hex: true,
          label: true,
          price: true,
        },
      }),
      this.prisma.inventoryStock.findMany({
        where: {
          catalog_item_id: { in: itemIds },
          warehouse: { is_active: true },
        },
        select: { catalog_item_id: true, variant_id: true, quantity: true },
      }),
    ]);
    for (const id of itemIds) {
      const s = settings.find((x) => x.catalog_item_id === id);
      const rows = stock.filter((x) => x.catalog_item_id === id);
      const vs = variants.filter((v) => v.catalog_item_id === id);
      const tracked = s ? s.track_inventory : rows.length > 0;
      if (!tracked && vs.length === 0) continue;
      const qty = (variantId: number) =>
        rows
          .filter((r) => r.variant_id === variantId)
          .reduce((n, r) => n + num(r.quantity), 0);
      const threshold =
        s?.low_stock_threshold != null ? num(s.low_stock_threshold) : FEW_LEFT;
      const left = (n: number) =>
        tracked && n > 0 && n <= Math.max(threshold, 1) ? n : null;
      const variantsOut = vs.map((v) => {
        const n = qty(v.id);
        return {
          id: v.id,
          label: v.label,
          option1: v.option1,
          option2: v.option2,
          color_hex: v.color_hex,
          price: v.price != null ? num(v.price) : null,
          available: !tracked || n > 0 || !!s?.allow_negative_stock,
          left: left(n),
          image: null,
        };
      });
      const total =
        vs.length > 0
          ? vs.reduce((n, v) => n + Math.max(0, qty(v.id)), 0)
          : Math.max(0, qty(0));
      out.set(id, {
        tracked,
        available: !tracked || total > 0 || !!s?.allow_negative_stock,
        left: left(total),
        option1_name: s?.option1_name ?? 'Talla',
        option2_name: s?.option2_name ?? 'Color',
        variants: variantsOut,
      });
    }
    return out;
  }
}

export interface PublicAvailability {
  tracked: boolean;
  available: boolean;
  /** Piezas que quedan cuando son pocas ("Quedan 2"); null si hay suficientes o no se lleva inventario. */
  left: number | null;
  option1_name: string;
  option2_name: string;
  variants: {
    id: number;
    label: string;
    option1: string | null;
    option2: string | null;
    color_hex: string | null;
    price: number | null;
    available: boolean;
    left: number | null;
    /** Foto propia de la variante (productos del ERP); null = usar la del producto. */
    image: string | null;
  }[];
}
