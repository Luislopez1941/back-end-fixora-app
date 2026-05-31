import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IndustryCode } from '@prisma/client';

/**
 * Campos escalares de `company_branches` tal como los devuelve Prisma en `findMany`
 * (sin relaciones anidadas).
 */
export class CompanyBranchRowDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 10, description: 'ID de la empresa' })
  company_id: number;

  @ApiPropertyOptional({
    enum: IndustryCode,
    description: 'Industria específica de la sucursal (opcional)',
  })
  industry_override?: IndustryCode | null;

  @ApiProperty({ example: 'Sucursal Centro' })
  name: string;

  @ApiPropertyOptional({
    example: 'CEN-01',
    description: 'Código único por empresa',
  })
  code?: string | null;

  @ApiPropertyOptional({ example: '+529981234567' })
  phone?: string | null;

  @ApiPropertyOptional({ example: 'sucursal@empresa.com' })
  email?: string | null;

  @ApiPropertyOptional({ example: 'Av. Principal 123' })
  address?: string | null;

  @ApiPropertyOptional({ description: 'Texto libre o comas para búsqueda' })
  search_tags?: string | null;

  @ApiPropertyOptional({
    description: 'Array JSON tipo `[{ id, name }]` (igual que usuarios)',
    example: [{ id: 2, name: 'Plomero' }],
    type: 'array',
    items: { type: 'object' },
  })
  professions?: unknown;

  @ApiPropertyOptional({ example: 21.161 })
  location_lat?: number | null;

  @ApiPropertyOptional({ example: -86.8515 })
  location_lng?: number | null;

  @ApiPropertyOptional({ example: 'ChIJ...' })
  location_place_id?: string | null;

  @ApiPropertyOptional({ description: 'Bounds de Google Maps (JSON)' })
  location_bounds?: unknown;

  @ApiPropertyOptional()
  location_street?: string | null;

  @ApiPropertyOptional()
  location_colony?: string | null;

  @ApiPropertyOptional()
  location_city?: string | null;

  @ApiPropertyOptional()
  location_state?: string | null;

  @ApiPropertyOptional()
  location_postal_code?: string | null;

  @ApiPropertyOptional()
  location_country?: string | null;

  @ApiProperty({
    example: true,
    description: 'Sucursal principal de la empresa',
  })
  is_main: boolean;

  @ApiProperty({ example: true })
  is_active: boolean;

  @ApiProperty({
    example: '2026-04-23T12:00:00.000Z',
    type: String,
    format: 'date-time',
  })
  created_at: Date;

  @ApiProperty({
    example: '2026-04-23T12:00:00.000Z',
    type: String,
    format: 'date-time',
  })
  updated_at: Date;
}
