import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class SaveWarehouseDto {
  @ApiPropertyOptional({ example: 'Bodega' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class VariantColorDto {
  @ApiPropertyOptional({ example: 'Rojo' })
  @IsString()
  @MaxLength(60)
  name: string;

  @ApiPropertyOptional({ example: '#D32F2F' })
  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'hex debe ser #RRGGBB' })
  hex?: string;
}

/** Tallas y colores del producto: se arman todas las combinaciones (las que se quiten se desactivan). */
export class SaveVariantsDto {
  @ApiPropertyOptional({ example: 'Talla' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  option1_name?: string;

  @ApiPropertyOptional({ example: 'Color' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  option2_name?: string;

  @ApiPropertyOptional({ example: ['CH', 'M', 'G'] })
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  sizes: string[];

  @ApiPropertyOptional({ type: [VariantColorDto] })
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => VariantColorDto)
  colors: VariantColorDto[];
}

export class UpdateVariantDto {
  @ApiPropertyOptional({
    description: 'Precio propio (null = el del producto)',
    nullable: true,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  sku?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class InventorySettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  track_inventory?: boolean;

  @ApiPropertyOptional({
    description: 'Permitir vender sin existencia (queda en negativo)',
  })
  @IsOptional()
  @IsBoolean()
  allow_negative_stock?: boolean;

  @ApiPropertyOptional({
    description: 'Aviso de "quedan pocas" (null = sin aviso)',
    nullable: true,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  low_stock_threshold?: number | null;
}

export const MOVEMENT_TYPES = [
  'entrada',
  'venta',
  'ajuste',
  'devolucion',
  'traspaso',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/**
 * Movimiento de inventario. entrada/devolucion suman, venta resta, ajuste fija la existencia contada,
 * traspaso mueve de un almacén a otro. Sin warehouse_id se usa el almacén principal.
 */
export class CreateMovementDto {
  @ApiPropertyOptional({ enum: MOVEMENT_TYPES })
  @IsIn(MOVEMENT_TYPES as unknown as string[])
  type: MovementType;

  @ApiPropertyOptional({ description: '0 = producto sin tallas/colores' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  variant_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouse_id?: number;

  @ApiPropertyOptional({
    enum: ['efectivo', 'tarjeta', 'transferencia'],
    description: 'Venta: forma de pago (queda en Ingresos)',
  })
  @IsOptional()
  @IsIn(['efectivo', 'tarjeta', 'transferencia'])
  payment_method?: 'efectivo' | 'tarjeta' | 'transferencia';

  @ApiPropertyOptional({ description: 'Traspaso: almacén destino' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  to_warehouse_id?: number;

  @ApiPropertyOptional({
    description: 'Cantidad (en ajuste: la existencia contada)',
  })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  quantity: number;

  @ApiPropertyOptional({ description: 'Venta: precio unitario' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unit_price?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class MovementsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

export class TicketLineDto {
  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  item_id: number;

  @ApiPropertyOptional({ description: '0 = producto sin tallas/colores' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  variant_id?: number;

  @ApiPropertyOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.001)
  quantity: number;

  @ApiPropertyOptional({
    description:
      'Venta: precio por pieza (sin él, el de la talla/color o el del producto)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unit_price?: number;
}

export const PAYMENT_METHODS = [
  'efectivo',
  'tarjeta',
  'transferencia',
] as const;

/** Venta de mostrador (punto de venta): varias líneas que se cobran juntas o no se cobra nada. */
export class RegisterSaleDto {
  @ApiPropertyOptional({ type: [TicketLineDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => TicketLineDto)
  lines: TicketLineDto[];

  @ApiPropertyOptional({ description: 'Almacén (sin él, el Principal)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouse_id?: number;

  @ApiPropertyOptional({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS as unknown as string[])
  payment_method: (typeof PAYMENT_METHODS)[number];

  @ApiPropertyOptional({
    description: 'Descuento en pesos sobre el total del ticket',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discount?: number;

  @ApiPropertyOptional({
    description: 'Efectivo recibido (para calcular el cambio)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  cash_received?: number;

  @ApiPropertyOptional({
    description: 'Cliente (opcional). Sin él es venta de mostrador',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  customer_user_id?: number;
}

/** Llegada de mercancía de varios productos a la vez. */
export class RegisterEntriesDto {
  @ApiPropertyOptional({ type: [TicketLineDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => TicketLineDto)
  lines: TicketLineDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouse_id?: number;

  @ApiPropertyOptional({ example: 'Pedido del proveedor' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class StoreItemsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({
    enum: ['all', 'low', 'out', 'untracked', 'available'],
  })
  @IsOptional()
  @IsIn(['all', 'low', 'out', 'untracked', 'available'])
  filter?: 'all' | 'low' | 'out' | 'untracked' | 'available';

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouse_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

export class StoreMovementsQueryDto {
  @ApiPropertyOptional({
    description: 'entrada | venta | ajuste | devolucion | traspaso',
  })
  @IsOptional()
  @IsIn(['entrada', 'venta', 'ajuste', 'devolucion', 'traspaso'])
  type?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouse_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

export class CancelSaleDto {
  @ApiPropertyOptional({ description: 'Motivo (opcional)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
