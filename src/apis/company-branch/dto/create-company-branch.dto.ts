import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IndustryCode } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateCompanyBranchDto {
  @ApiProperty({
    example: 1,
    description: 'ID de la empresa a la que pertenece la sucursal',
  })
  @IsInt()
  company_id: number;

  @ApiProperty({
    example: 'Sucursal Centro',
    description: 'Nombre de la sucursal',
  })
  @IsString()
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional({
    enum: IndustryCode,
    example: IndustryCode.home_services,
    description:
      'Código de industria específico para esta sucursal (sobrescribe el de la empresa)',
  })
  @IsOptional()
  @IsEnum(IndustryCode)
  industry_override?: IndustryCode;

  @ApiPropertyOptional({
    example: 'SUC-001',
    description: 'Código único de la sucursal',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  code?: string;

  @ApiPropertyOptional({
    example: '+52 998 123 4567',
    description: 'Teléfono de contacto',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  phone?: string;

  @ApiPropertyOptional({
    example: 'sucursal.centro@empresa.com',
    description: 'Email de contacto',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({
    example: 'Av. Tulum 100, Centro, Cancún, Q.R., México',
    description: 'Dirección completa de la sucursal',
  })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({
    example:
      'https://supabase.co/storage/v1/object/public/branch-photos/branch-1.jpg',
    description: 'URL de la foto de perfil de la sucursal',
  })
  @IsOptional()
  @IsString()
  photo_url?: string;

  @ApiPropertyOptional({
    example: 'data:image/png;base64,iVBORw0KGgo...',
    description:
      'Foto de perfil de la sucursal en formato base64. Si se proporciona, se sube a Supabase Storage y se actualiza photo_url automáticamente.',
  })
  @IsOptional()
  @IsString()
  photo_base64?: string;

  @ApiPropertyOptional({
    example: 'plomeria, electricista, mantenimiento, zona centro',
    description:
      'Etiquetas de búsqueda para la sucursal (sinónimos, zona, servicios, etc.)',
  })
  @IsOptional()
  @IsString()
  search_tags?: string;

  @ApiPropertyOptional({
    example: [{ id: 2, name: 'Plomería' }],
    description:
      'Profesiones/servicios de esta sucursal (mismo formato que professions del usuario)',
  })
  @IsOptional()
  @IsArray()
  professions?: any[];

  @ApiPropertyOptional({
    example: 21.1619,
    description: 'Latitud de la ubicación',
  })
  @IsOptional()
  @IsNumber()
  location_lat?: number;

  @ApiPropertyOptional({
    example: -86.8515,
    description: 'Longitud de la ubicación',
  })
  @IsOptional()
  @IsNumber()
  location_lng?: number;

  @ApiPropertyOptional({
    example: 'ChIJ8VQyqQqG1o8RqJzQzQzQzQzQ',
    description: 'Google Place ID',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  location_place_id?: string;

  @ApiPropertyOptional({ description: 'Google bounds JSON' })
  @IsOptional()
  location_bounds?: any;

  @ApiPropertyOptional({
    example: 'Av. Tulum 100',
    description: 'Calle y número',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  location_street?: string;

  @ApiPropertyOptional({ example: 'Centro', description: 'Colonia o barrio' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  location_colony?: string;

  @ApiPropertyOptional({ example: 'Cancún', description: 'Ciudad' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  location_city?: string;

  @ApiPropertyOptional({
    example: 'Quintana Roo',
    description: 'Estado o provincia',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  location_state?: string;

  @ApiPropertyOptional({ example: '77500', description: 'Código postal' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  location_postal_code?: string;

  @ApiPropertyOptional({ example: 'México', description: 'País' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  location_country?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'Indica si es la sucursal principal',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  is_main?: boolean;

  @ApiPropertyOptional({
    example: true,
    description: 'Indica si la sucursal está activa',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
