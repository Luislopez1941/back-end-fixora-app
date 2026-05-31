import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

const PURCHASERS = ['provider', 'client'] as const;

export class CreateWorkExtraItemDto {
  @ApiProperty({ example: 'Tubería PVC 2"' })
  @IsString()
  @MaxLength(255)
  title: string;

  @ApiPropertyOptional({ example: 'Material para reparación de fuga' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ example: 350.5 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unit_price: number;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.001)
  quantity?: number;

  @ApiPropertyOptional({ default: 'MXN' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string;

  @ApiPropertyOptional({ description: 'URL ya subida de la foto' })
  @IsOptional()
  @IsString()
  photo_url?: string;

  @ApiPropertyOptional({ description: 'Foto en base64 (se sube a storage)' })
  @IsOptional()
  @IsString()
  photo_base64?: string;

  @ApiProperty({
    enum: PURCHASERS,
    description: 'provider = lo compra el profesional; client = lo paga el cliente',
    example: 'client',
  })
  @IsIn([...PURCHASERS])
  purchased_by: (typeof PURCHASERS)[number];

  @ApiProperty({ description: 'Usuario que crea el requerimiento (profesional)' })
  @Type(() => Number)
  @IsInt()
  created_by_user_id: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sort_order?: number;
}
