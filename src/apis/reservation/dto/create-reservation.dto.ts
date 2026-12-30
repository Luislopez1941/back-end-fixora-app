import {
  IsNotEmpty,
  IsInt,
  IsDateString,
  IsString,
  IsOptional,
  MinLength,
  MaxLength,
  ValidateIf,
  IsIn,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { INDIVIDUAL_SERVICE_DELIVERY_MODES } from '../../user/constants/individual-service-delivery-mode';
import { ServiceLocationSnapshotDto } from './service-location-snapshot.dto';
import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';

export class CreateReservationDto {
  @ApiProperty({
    description: 'ID del usuario que hace la reservación (cliente)',
    example: 1,
  })
  @IsInt({ message: 'El issuer_id debe ser un número entero' })
  @IsNotEmpty({ message: 'El issuer_id es requerido' })
  issuer_id: number;

  @ApiProperty({
    description: 'ID del usuario que recibe la reservación (trabajador)',
    example: 2,
  })
  @IsInt({ message: 'El receiver_id debe ser un número entero' })
  @IsNotEmpty({ message: 'El receiver_id es requerido' })
  receiver_id: number;

  @ApiProperty({
    description: 'Fecha de la reservación',
    example: '2024-11-15T00:00:00.000Z',
  })
  @IsDateString({}, { message: 'La fecha debe ser una fecha válida' })
  @IsNotEmpty({ message: 'La fecha es requerida' })
  date: string;

  @ApiProperty({
    description: 'Hora de inicio de la reservación',
    example: '09:00',
  })
  @IsString({ message: 'La hora de inicio debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'La hora de inicio es requerida' })
  @MinLength(5, { message: 'La hora de inicio debe tener el formato HH:MM' })
  @MaxLength(5, { message: 'La hora de inicio debe tener el formato HH:MM' })
  start_time: string;

  @ApiProperty({
    description: 'Hora de fin de la reservación',
    example: '10:00',
  })
  @IsString({ message: 'La hora de fin debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'La hora de fin es requerida' })
  @MinLength(5, { message: 'La hora de fin debe tener el formato HH:MM' })
  @MaxLength(5, { message: 'La hora de fin debe tener el formato HH:MM' })
  end_time: string;

  @ApiProperty({
    description: 'Notas adicionales de la reservación',
    example: 'Por favor llegar 10 minutos antes',
    required: false,
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((o) => o.notes !== null && o.notes !== undefined)
  @IsString({ message: 'Las notas deben ser una cadena de texto' })
  notes?: string | null;

  @ApiPropertyOptional({
    description: 'ID del personal asignado a la cita (opcional)',
    example: 3,
  })
  @IsOptional()
  @IsInt({ message: 'El personnel_id debe ser un número entero' })
  personnel_id?: number;

  @ApiPropertyOptional({
    description:
      'ID del servicio/producto seleccionado del catálogo (opcional)',
    example: 15,
  })
  @IsOptional()
  @IsInt({ message: 'El catalog_item_id debe ser un número entero' })
  catalog_item_id?: number;

  @ApiPropertyOptional({
    description:
      'Snapshot JSON del ítem seleccionado al agendar (ej: { id, name, price, currency }).',
    example: {
      id: 15,
      name: 'Cambio de bateria',
      price: 499.99,
      currency: 'MXN',
    },
  })
  @IsOptional()
  selected_item_snapshot?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'ID del tipo de pago configurado (opcional)',
    example: 2,
  })
  @IsOptional()
  @IsInt({ message: 'El payment_method_type_id debe ser un número entero' })
  payment_method_type_id?: number;

  @ApiPropertyOptional({
    description: 'Moneda de pago para esta cita (ej: MXN, USD).',
    example: 'MXN',
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(8)
  payment_currency?: string;

  @ApiPropertyOptional({
    description:
      'Snapshot JSON de pago (ej: { method_id, method_name, amount, currency, notes }).',
    example: {
      method_id: 2,
      method_name: 'transfer',
      amount: 499.99,
      currency: 'MXN',
    },
  })
  @IsOptional()
  payment_snapshot?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Código de cupón del profesional. Se valida y se canjea al crear la reserva (no se acumula con promociones).',
    example: 'CORTE20',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  coupon_code?: string;

  @ApiPropertyOptional({ description: 'Puntos de fidelidad del cliente con este profesional a canjear en esta reserva', example: 50 })
  @IsOptional()
  @IsInt()
  redeem_points?: number;

  @ApiPropertyOptional({
    description: 'Modo de prestación del servicio (home, on_site, both).',
    enum: INDIVIDUAL_SERVICE_DELIVERY_MODES,
    example: 'on_site',
  })
  @IsOptional()
  @IsIn([...INDIVIDUAL_SERVICE_DELIVERY_MODES], {
    message: `service_delivery_mode debe ser uno de: ${INDIVIDUAL_SERVICE_DELIVERY_MODES.join(', ')}`,
  })
  service_delivery_mode?: string;

  @ApiPropertyOptional({
    description:
      'Ubicación del domicilio al agendar (requerida cuando service_delivery_mode es home).',
    type: ServiceLocationSnapshotDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ServiceLocationSnapshotDto)
  service_location_snapshot?: ServiceLocationSnapshotDto;
}
