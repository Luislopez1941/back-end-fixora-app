import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString, Matches, MaxLength, Min } from 'class-validator';

export class CreatePromotionDto {
  @ApiProperty({ example: '10% en cortes los martes' })
  @IsString()
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: ['all_catalog', 'category', 'item'] })
  @IsIn(['all_catalog', 'category', 'item'])
  scope: 'all_catalog' | 'category' | 'item';

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  category_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  catalog_item_id?: number;

  @ApiProperty({ enum: ['percentage', 'fixed_amount'] })
  @IsIn(['percentage', 'fixed_amount'])
  discount_type: 'percentage' | 'fixed_amount';

  @ApiProperty({ example: 10 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  discount_value: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  starts_at?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  ends_at?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  max_uses?: number;

  @ApiPropertyOptional({ enum: ['professional', 'ally', 'platform'], description: 'Quién paga el descuento (hoy: professional)' })
  @IsOptional()
  @IsIn(['professional', 'ally', 'platform'])
  funded_by?: 'professional' | 'ally' | 'platform';

  @ApiPropertyOptional({ description: 'Nombre del aliado que paga el descuento' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  ally_name?: string;
}

export class UpdatePromotionDto extends PartialType(CreatePromotionDto) {}

export class CreateCouponDto {
  @ApiProperty({ example: 'CORTE20' })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{3,40}$/, { message: 'El código solo lleva letras, números, - y _ (3 a 40)' })
  code: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'Promoción ligada (si no, usa su propio descuento)' })
  @IsOptional()
  @IsInt()
  promotion_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  category_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  catalog_item_id?: number;

  @ApiProperty({ enum: ['percentage', 'fixed_amount'] })
  @IsIn(['percentage', 'fixed_amount'])
  discount_type: 'percentage' | 'fixed_amount';

  @ApiProperty({ example: 20 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  discount_value: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  minimum_amount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  maximum_discount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  starts_at?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  ends_at?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  max_uses?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  max_uses_per_user?: number;

  @ApiPropertyOptional({ enum: ['professional', 'ally', 'platform'], description: 'Quién paga el descuento (hoy: professional)' })
  @IsOptional()
  @IsIn(['professional', 'ally', 'platform'])
  funded_by?: 'professional' | 'ally' | 'platform';

  @ApiPropertyOptional({ description: 'Nombre del aliado que paga el descuento' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  ally_name?: string;
}

export class UpdateCouponDto extends PartialType(CreateCouponDto) {}

export class ValidateCouponDto {
  @ApiProperty()
  @IsInt()
  professional_id: number;

  @ApiProperty()
  @IsString()
  code: string;

  @ApiProperty()
  @IsInt()
  catalog_item_id: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  client_id?: number;
}

export class DiscountSettingsDto {
  @ApiPropertyOptional({ description: 'Permitir promoción + cupón en la misma reserva' })
  @IsOptional()
  @IsBoolean()
  allow_promotion_with_coupon?: boolean;

  @ApiPropertyOptional({ description: 'Permitir canjear puntos de fidelidad junto con promoción o cupón' })
  @IsOptional()
  @IsBoolean()
  allow_points_with_discounts?: boolean;

  @ApiPropertyOptional({ description: 'Tope del descuento total en % (1-100); null = sin tope', nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  max_discount_percent?: number | null;
}
