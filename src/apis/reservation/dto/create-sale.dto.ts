import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import {
  RESERVATION_STATUS_VALUES,
  ReservationStatusApi,
} from '../constants/reservation-status';

const SALE_STATUSES = [
  'draft',
  'pending',
  'paid',
  'cancelled',
  'refunded',
] as const;

export class CreateSaleDto {
  @ApiPropertyOptional({
    description:
      'Nuevo estado de la cita al cerrar la venta (por defecto `completed`)',
    enum: ReservationStatusApi,
    enumName: 'ReservationStatus',
    default: ReservationStatusApi.completed,
  })
  @IsOptional()
  @IsIn([...RESERVATION_STATUS_VALUES])
  appointment_status?: ReservationStatusApi;

  @ApiPropertyOptional({
    description: 'Estado de la venta (por defecto `paid` = cobrada)',
    enum: SALE_STATUSES,
    default: 'paid',
  })
  @IsOptional()
  @IsIn([...SALE_STATUSES])
  sale_status?: (typeof SALE_STATUSES)[number];

  @ApiPropertyOptional({ description: 'ID de la empresa (opcional)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  company_id?: number;

  @ApiPropertyOptional({ description: 'ID de la sucursal (opcional)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  branch_id?: number;

  @ApiPropertyOptional({ description: 'ID del método de pago (opcional)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  payment_method_type_id?: number;

  @ApiPropertyOptional({
    description: 'Monto total cobrado (opcional, usa precio del ítem si no se envía)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  total_amount?: number;

  @ApiPropertyOptional({ description: 'Total de impuestos', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  tax_total?: number;

  @ApiPropertyOptional({ description: 'Total de descuentos', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discount_total?: number;

  @ApiPropertyOptional({
    description: 'Si se debe generar factura borrador',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  factura?: boolean;

  @ApiPropertyOptional({ description: 'Notas de la venta' })
  @IsOptional()
  @IsString()
  notes?: string;
}
