import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

const ATTENDANCE_ACTORS = ['client', 'provider'] as const;
const ATTENDANCE_ACTIONS = [
  'arrived',
  'delayed',
  'not_attending',
  'checked_in',
  'en_route',
  'complete_service',
  'mark_payment_sent',
] as const;

export class ReportAttendanceDto {
  @ApiProperty({
    description: 'ID del usuario que reporta (debe coincidir con actor)',
    example: 12,
  })
  @Type(() => Number)
  @IsInt()
  reporter_user_id: number;

  @ApiProperty({
    description: 'Quién reporta: client (issuer) o provider (receiver)',
    enum: ATTENDANCE_ACTORS,
    example: 'client',
  })
  @IsIn([...ATTENDANCE_ACTORS])
  actor: (typeof ATTENDANCE_ACTORS)[number];

  @ApiProperty({
    description: 'Acción de asistencia',
    enum: ATTENDANCE_ACTIONS,
    example: 'arrived',
  })
  @IsIn([...ATTENDANCE_ACTIONS])
  action: (typeof ATTENDANCE_ACTIONS)[number];

  @ApiPropertyOptional({
    description: 'Minutos de retraso estimados',
    example: 15,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(240)
  delay_minutes?: number;

  @ApiPropertyOptional({
    description: 'Nota breve opcional',
    example: 'Hay tráfico en la zona',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
