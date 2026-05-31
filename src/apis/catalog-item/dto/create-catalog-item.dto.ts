import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CatalogDiscountType, CatalogItemType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class CreateCatalogItemDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  user_id: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  company_id?: number;

  @ApiPropertyOptional({ example: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  branch_id?: number;

  @ApiPropertyOptional({
    example: 1,
    description:
      'Plantilla de catálogo (opcional). Debe existir en `catalog_item_templates`.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  catalog_item_template_id?: number;

  @ApiProperty({ example: 3 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  category_id: number;

  @ApiPropertyOptional({
    enum: CatalogItemType,
    default: CatalogItemType.service,
  })
  @IsOptional()
  @IsEnum(CatalogItemType)
  item_type?: CatalogItemType;

  @ApiProperty({ example: 'Reparación de pantalla' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'Check para activar/desactivar duración estimada en el ítem.',
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  estimated_duration_enabled?: boolean;

  @ApiPropertyOptional({
    example: 60,
    description: 'Duración estimada del servicio en minutos (aproximada).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  estimated_duration_minutes?: number;

  @ApiPropertyOptional({
    description:
      'Valores extra del ítem (JSON). Puedes fusionarlos con `default_config` de la plantilla en la API o en el cliente.',
  })
  @IsOptional()
  template_data?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'Imagen principal en base64 con prefijo `data:image/jpeg;base64,...` (igual que `profilePhoto` en usuario).',
  })
  @IsOptional()
  @IsString()
  main_image_base64?: string;

  @ApiPropertyOptional({
    description: 'URL de la imagen principal (alternativa a main_image_base64)',
  })
  @IsOptional()
  @IsString()
  main_image_url?: string;

  @ApiPropertyOptional({
    description:
      'Lista de imágenes en base64 (mismo formato que la principal) para la galería.',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  gallery_images_base64?: string[];

  @ApiPropertyOptional({ example: 499.99 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  base_price?: number;

  @ApiPropertyOptional({ example: 'MXN', default: 'MXN' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  has_variable_price?: boolean;

  @ApiPropertyOptional({ enum: CatalogDiscountType })
  @IsOptional()
  @IsEnum(CatalogDiscountType)
  direct_discount_type?: CatalogDiscountType;

  @ApiPropertyOptional({ example: 10 })
  @ValidateIf((o) => o.direct_discount_type != null)
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  direct_discount_value?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  is_active?: boolean;
}
