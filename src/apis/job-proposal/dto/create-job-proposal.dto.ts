import {
  IsInt,
  IsString,
  IsOptional,
  IsEnum,
  IsArray,
  IsNumber,
  Min,
  Max,
} from 'class-validator';

export class CreateJobProposalDto {
  @IsOptional()
  @IsInt({ message: 'El job_id debe ser un número entero' })
  job_id?: number;

  @IsInt({ message: 'El user_id debe ser un número entero' })
  user_id: number;

  @IsInt({ message: 'El issuer_id debe ser un número entero' })
  issuer_id: number;

  @IsInt({ message: 'El receiver_id debe ser un número entero' })
  receiver_id: number;

  @IsString({ message: 'El título debe ser un string' })
  title: string;

  @IsOptional()
  @IsString({ message: 'La descripción debe ser un string' })
  description?: string;

  @IsOptional()
  @IsArray({ message: 'Las imágenes deben ser un array' })
  @IsString({ each: true, message: 'Cada imagen debe ser un string base64' })
  images?: string[];

  @IsOptional()
  @IsEnum(
    [
      'active',
      'canceled',
      'accepted',
      'finished_work',
      'completed_work',
      'payment_completed',
      'confirmed_payment',
      'payment_pending',
      'payment_failed',
      'payment_refunded',
      'payment_expired',
      'payment_cancelled',
    ],
    {
      message:
        'El estado debe ser uno de los valores válidos del enum ProposalStatus',
    },
  )
  status?:
    | 'active'
    | 'canceled'
    | 'accepted'
    | 'finished_work'
    | 'completed_work'
    | 'payment_completed'
    | 'confirmed_payment'
    | 'payment_pending'
    | 'payment_failed'
    | 'payment_refunded'
    | 'payment_expired'
    | 'payment_cancelled';

  // Campos de precio
  @IsOptional()
  @IsInt({ message: 'El precio total debe ser un número entero' })
  @Min(0, { message: 'El precio total no puede ser negativo' })
  price_total?: number;

  @IsOptional()
  @IsString({ message: 'La moneda debe ser una cadena de texto' })
  currency?: string;

  @IsOptional()
  @IsArray({ message: 'Los métodos de pago deben ser un array' })
  @IsString({
    each: true,
    message: 'Cada método de pago debe ser una cadena de texto',
  })
  accepts_payment_methods?: string[];

  // Campos opcionales que el frontend puede enviar pero que ignoramos
  @IsOptional()
  @IsString()
  type_message?: string;

  @IsOptional()
  @IsString()
  last_message_sender?: string;

  @IsOptional()
  @IsString()
  message_status?: string;

  @IsOptional()
  @IsString()
  location_address?: string;

  @IsOptional()
  @IsNumber({}, { message: 'location_lat debe ser un número' })
  @Min(-90)
  @Max(90)
  location_lat?: number;

  @IsOptional()
  @IsNumber({}, { message: 'location_lng debe ser un número' })
  @Min(-180)
  @Max(180)
  location_lng?: number;

}
