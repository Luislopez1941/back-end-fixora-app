import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreatePaymentMethodTypeDto {
  @ApiProperty({ example: 'cash_mxn' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  code: string;

  @ApiProperty({ example: 'Efectivo - Peso mexicano (MXN)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional({ example: 'Pago en efectivo en peso mexicano (MXN).' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ example: false, default: false })
  @IsOptional()
  @IsBoolean()
  is_global_visible?: boolean;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  user_id?: number | null;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  company_id?: number | null;

  @ApiPropertyOptional({ example: 7 })
  @IsOptional()
  branch_id?: number | null;
}
