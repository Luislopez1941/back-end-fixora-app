import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MarketLocation } from '../location-match';

/** Filtros comunes de las listas del Marketplace (app de clientes, sin sesión). */
export class MarketplaceQueryDto {
  @ApiPropertyOptional({
    example: 'tenis',
    description: 'Texto: nombre de tienda o de artículo',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({
    description:
      'Zona como la manda la búsqueda del Inicio: { place_id, description, main_text }',
    example: {
      place_id: 'ChIJ…',
      description: 'Cancún, Q.R., México',
      main_text: 'Cancún',
    },
  })
  @IsOptional()
  @IsObject()
  location?: MarketLocation;

  @ApiPropertyOptional({
    description:
      'Coordenadas del cliente para ordenar por cercanía y elegir la sucursal más cercana',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lng?: number;

  @ApiPropertyOptional({
    example: 5,
    description:
      'Con lat/lng: solo tiendas y artículos a esta distancia o menos (km). Sin él se filtra por la zona (ciudad).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.5)
  @Max(200)
  radius_km?: number;

  @ApiPropertyOptional({
    description: 'Oficio (mismo id que profession/get-professions)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  profession_id?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

/** Artículos: además, se pueden pedir los de una tienda (y una sucursal) o los de un vendedor sin tienda. */
export class MarketplaceItemsDto extends MarketplaceQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  company_id?: number;

  @ApiPropertyOptional({
    description:
      'Con company_id: artículos de esa sucursal (incluye los de "todas las sucursales")',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  branch_id?: number;

  @ApiPropertyOptional({
    description:
      'Vendedor sin tienda: sus artículos que no pertenecen a ninguna tienda',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  seller_user_id?: number;

  @ApiPropertyOptional({
    description: 'Categoría de la tienda (incluye sus subcategorías)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  category_id?: number;
}
