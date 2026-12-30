import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

/** Configuración de fidelidad del profesional: por visitas o por puntos, premios y vigencia. */
export class LoyaltyConfigDto {
  @ApiPropertyOptional({ enum: ['visits', 'points'] })
  @IsOptional()
  @IsIn(['visits', 'points'])
  mode?: 'visits' | 'points';

  @ApiPropertyOptional({ description: 'Puntos que gana por cada `amount_per_points` pesos' })
  @IsOptional()
  @IsInt()
  @Min(1)
  points_per_amount?: number;

  @ApiPropertyOptional({ description: 'Cada cuántos pesos gana `points_per_amount` puntos' })
  @IsOptional()
  @IsInt()
  @Min(1)
  amount_per_points?: number;

  @ApiPropertyOptional({ description: 'Valor de 1 punto al canjear, en centavos (100 = $1)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  point_value_cents?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  min_points_to_redeem?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  max_redeem_percent?: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'Puntos de premio al completar las N visitas' })
  @IsOptional()
  @IsInt()
  @Min(1)
  visit_reward_points?: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'Días de vigencia de los puntos; null = nunca vencen' })
  @IsOptional()
  @IsInt()
  @Min(1)
  points_expire_days?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
