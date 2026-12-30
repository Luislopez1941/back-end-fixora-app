import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const ORDER_STATUSES = [
  'pending',
  'accepted',
  'completed',
  'rejected',
  'cancelled',
  'expired',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export class OrderLineDto {
  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  item_id: number;

  @ApiPropertyOptional({
    description: 'Talla/color (sin él, producto sin variantes)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  variant_id?: number;

  @ApiPropertyOptional({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999)
  quantity: number;
}

export class CreateOrderDto {
  @ApiPropertyOptional({ description: 'Tienda (company) a la que se pide' })
  @Type(() => Number)
  @IsInt()
  company_id: number;

  @ApiPropertyOptional({ type: [OrderLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  lines: OrderLineDto[];

  @ApiPropertyOptional({ description: 'Nota para la tienda' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class OrdersQueryDto {
  @ApiPropertyOptional({ enum: ['open', ...ORDER_STATUSES] })
  @IsOptional()
  @IsIn(['open', 'closed', ...ORDER_STATUSES])
  status?: 'open' | 'closed' | OrderStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  company_id?: number;
}

export class OrderReasonDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class DepositDto {
  @ApiPropertyOptional({
    description: 'Monto del anticipo en pesos',
    example: 200,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  @ApiPropertyOptional({ enum: ['efectivo', 'tarjeta', 'transferencia'] })
  @IsIn(['efectivo', 'tarjeta', 'transferencia'])
  payment_method: 'efectivo' | 'tarjeta' | 'transferencia';
}

export class AcceptOrderDto {
  @ApiPropertyOptional({
    description: 'Almacén de donde se apartan (sin él, el Principal)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouse_id?: number;

  @ApiPropertyOptional({
    description:
      'Fecha límite del apartado (ISO). Sin ella, el plazo de la tienda',
  })
  @IsOptional()
  @IsISO8601()
  expires_at?: string;

  @ApiPropertyOptional({
    type: () => DepositDto,
    description: 'Anticipo que dejó el cliente (opcional)',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => DepositDto)
  deposit?: DepositDto;
}

export class ExtendOrderDto {
  @ApiPropertyOptional({ description: 'Nueva fecha límite del apartado (ISO)' })
  @IsISO8601()
  expires_at: string;
}

export class RejectOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional({
    description: 'Conservar el anticipo (por defecto se devuelve)',
  })
  @IsOptional()
  @IsBoolean()
  keep_deposit?: boolean;
}

export class CompleteOrderDto {
  @ApiPropertyOptional({ enum: ['efectivo', 'tarjeta', 'transferencia'] })
  @IsIn(['efectivo', 'tarjeta', 'transferencia'])
  payment_method: 'efectivo' | 'tarjeta' | 'transferencia';

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  cash_received?: number;
}

export class OrderSettingsDto {
  @ApiPropertyOptional({
    description: 'Horas que dura el apartado',
    example: 48,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(720)
  hold_hours?: number;

  @ApiPropertyOptional({ description: 'Recibir pedidos del Marketplace' })
  @IsOptional()
  @IsBoolean()
  accepts_orders?: boolean;

  @ApiPropertyOptional({
    description: 'Anticipo mínimo en % del total (null = sin mínimo)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  min_deposit_percent?: number | null;

  @ApiPropertyOptional({
    description: 'Anticipo mínimo en pesos (null = sin mínimo)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  min_deposit_amount?: number | null;

  @ApiPropertyOptional({
    enum: ['refund', 'keep'],
    description:
      'Si el cliente cancela o vence: devolver o conservar el anticipo',
  })
  @IsOptional()
  @IsIn(['refund', 'keep'])
  deposit_policy?: 'refund' | 'keep';
}
