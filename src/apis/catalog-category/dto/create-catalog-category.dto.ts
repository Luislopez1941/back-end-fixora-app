import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCatalogCategoryDto {
  @ApiProperty({
    example: 'Electricidad',
    description: 'Nombre visible de la categoría',
  })
  @IsString()
  @IsNotEmpty({ message: 'El nombre es requerido' })
  @MaxLength(255)
  name: string;

  @ApiProperty({
    example: 'electricidad',
    description:
      'Identificador único en URL (minúsculas, sin espacios recomendado)',
  })
  @IsString()
  @IsNotEmpty({ message: 'El slug es requerido' })
  @MaxLength(255)
  slug: string;

  @ApiPropertyOptional({
    example: 'Servicios relacionados con instalaciones eléctricas',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    example: 'https://cdn.example.com/cats/electricidad.png',
  })
  @IsOptional()
  @IsString()
  image_url?: string;

  @ApiPropertyOptional({
    example: null,
    description: 'ID de categoría padre para jerarquía (null = raíz)',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  parent_id?: number | null;

  @ApiPropertyOptional({
    example: 0,
    description: 'Profundidad en el árbol (0 = raíz)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  level?: number;

  @ApiPropertyOptional({
    example: 0,
    description: 'Orden dentro del mismo nivel',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  sort_order?: number;

  @ApiPropertyOptional({
    example: true,
    description: 'Si la categoría se muestra en catálogo',
  })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({
    example: 2,
    description:
      'Ámbito usuario: asocia la categoría al catálogo de ese `users.id` (`catalog_categories.user_id`).',
  })
  @IsOptional()
  @IsInt()
  user_id?: number;

  @ApiPropertyOptional({
    example: 2,
    description: 'Ámbito empresa: `catalog_categories.company_id`.',
  })
  @IsOptional()
  @IsInt()
  company_id?: number;

  @ApiPropertyOptional({
    example: 1,
    description: 'Ámbito sucursal: `catalog_categories.branch_id`.',
  })
  @IsOptional()
  @IsInt()
  branch_id?: number;
}
