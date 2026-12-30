import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Crear o editar una de "Mis tiendas". Todo opcional: lo que no venga no se cambia. */
export class SaveStoreDto {
  @ApiPropertyOptional({
    example: 'Barbería Blessman',
    description: 'Vacío = usar el nombre de la persona',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  trade_name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;

  @ApiPropertyOptional({ description: 'Logo nuevo en base64 (data:image/...)' })
  @IsOptional()
  @IsString()
  logo_base64?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  remove_logo?: boolean;

  @ApiPropertyOptional({
    description: 'false = tienda desactivada (no aparece en el Marketplace)',
  })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({
    description: 'Ubicación de la tienda (tienda de persona: un solo local)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  location_lat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  location_lng?: number;

  @ApiPropertyOptional({ example: 'Local 5, Plaza Centro' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  location_address?: string;

  @ApiPropertyOptional({
    description:
      'true = quitar la ubicación propia (usa la de "Mi ubicación" del dueño)',
  })
  @IsOptional()
  @IsBoolean()
  clear_location?: boolean;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class BranchHourDto {
  @ApiPropertyOptional({ example: 1, description: '0 = domingo … 6 = sábado' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  day_of_week: number;

  @ApiPropertyOptional({ example: '09:00' })
  @Matches(HHMM, { message: 'open_time debe ser HH:mm' })
  open_time: string;

  @ApiPropertyOptional({ example: '19:00' })
  @Matches(HHMM, { message: 'close_time debe ser HH:mm' })
  close_time: string;
}

/** Crear o editar una sucursal. */
export class SaveBranchDto {
  @ApiPropertyOptional({ example: 'Sucursal Centro' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: 'Av. Tulum 100, Centro, Cancún' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  location_lat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  location_lng?: number;

  @ApiPropertyOptional({ example: '998 000 0000' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({
    description: 'true = sucursal principal (las demás dejan de serlo)',
  })
  @IsOptional()
  @IsBoolean()
  is_main?: boolean;

  @ApiPropertyOptional({
    type: [BranchHourDto],
    description: 'Reemplaza el horario completo; día ausente = cerrado',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(14)
  @ValidateNested({ each: true })
  @Type(() => BranchHourDto)
  hours?: BranchHourDto[];
}

/** Productos de una de mis tiendas, incluidos los ocultos. */
export class MyItemsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  category_id?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    description:
      'Sucursal: productos de "todas" y los exclusivos de esa sucursal',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  branch_id?: number;
}

/** A qué tienda (y sucursal) pertenece un artículo. null = sin tienda / en todas las sucursales. */
export class ItemPlacementDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  company_id?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  branch_id?: number | null;

  @ApiPropertyOptional({
    description: 'Categoría en la tienda destino (al mover de tienda)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  category_id?: number;
}

/** Crear categoría o subcategoría de productos de una tienda. */
export class CreateStoreCategoryDto {
  @ApiPropertyOptional({ example: 'Bebidas' })
  @IsString()
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional({
    description: 'Categoría padre (de esta tienda) para crear una subcategoría',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  parent_id?: number;
}

/** Renombrar u ocultar una categoría de la tienda. */
export class UpdateStoreCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

/** Qué hacer al eliminar una categoría: con sus productos y con sus subcategorías. Nunca se borran productos. */
export class DeleteCategoryDto {
  @ApiPropertyOptional({
    enum: ['uncategorize', 'move'],
    description: 'Productos: dejarlos sin categoría o moverlos',
  })
  @IsOptional()
  @IsIn(['uncategorize', 'move'])
  products?: 'uncategorize' | 'move';

  @ApiPropertyOptional({
    description: 'Con products = move: categoría destino (de la misma tienda)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  target_category_id?: number;

  @ApiPropertyOptional({
    enum: ['delete', 'promote'],
    description:
      'Subcategorías: eliminarlas (sus productos siguen la regla de arriba) o subirlas a categorías principales',
  })
  @IsOptional()
  @IsIn(['delete', 'promote'])
  subcategories?: 'delete' | 'promote';
}

/** Confirmación para eliminar una tienda: hay que escribir su nombre. */
export class DeleteStoreDto {
  @ApiPropertyOptional({
    example: 'Blessman',
    description: 'Nombre de la tienda tal como se muestra',
  })
  @IsString()
  @MaxLength(255)
  confirm_name: string;
}
