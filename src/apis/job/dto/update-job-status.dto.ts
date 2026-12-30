import { IsEnum, IsOptional, IsInt } from 'class-validator';

export class UpdateJobStatusDto {
  @IsEnum([
    'open',
    'in_progress',
    'completed',
    'cancelled',
    'accepted',
    'completed_work',
    'payment_pending',
    'payment_completed',
    'confirmed_payment',
  ], {
    message:
      'El estado debe ser uno de: open, in_progress, completed, cancelled, accepted, completed_work, payment_pending, payment_completed, confirmed_payment',
  })
  status:
    | 'open'
    | 'in_progress'
    | 'completed'
    | 'cancelled'
    | 'accepted'
    | 'completed_work'
    | 'payment_pending'
    | 'payment_completed'
    | 'confirmed_payment';

  @IsOptional()
  @IsInt({ message: 'El receiver_id debe ser un número entero' })
  receiver_id?: number;
}
