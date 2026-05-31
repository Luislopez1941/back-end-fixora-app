import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * POST `get-categories-served`: al menos uno de `company_id` o `branch_id`.
 * Si van ambos, se valida que la sucursal pertenezca a esa empresa y el ámbito es el de sucursal.
 */
export class GetCategoriesServedDto {
  @ApiPropertyOptional({
    example: 2,
    description:
      'ID de la empresa (`companies.id`). Puedes enviar solo esto, solo `branch_id`, o ambos.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  company_id?: number;

  @ApiPropertyOptional({
    example: 7,
    description:
      'ID de la sucursal (`company_branches.id`). Si además envías `company_id`, deben coincidir (sucursal de esa empresa).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  branch_id?: number;

  @ApiPropertyOptional({
    example: 'teléfono',
    description:
      'Búsqueda por nombre de categoría (contiene, sin distinguir mayúsculas). Vacío u omitido = sin filtro (hasta `limit` resultados).',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === null || value === undefined) return undefined;
    const s = String(value).trim();
    return s === '' ? undefined : s;
  })
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({
    example: 15,
    description: 'Máximo de filas. Por defecto 15. Entre 1 y 100.',
    default: 15,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
