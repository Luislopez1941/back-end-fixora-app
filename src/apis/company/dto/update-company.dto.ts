import { ApiPropertyOptional } from '@nestjs/swagger';
import { CompanyType, IndustryCode } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateCompanyDto {
  @ApiPropertyOptional({ example: 'Servicios del Norte SA de CV' })
  @IsOptional()
  @IsString()
  legal_name?: string;

  @ApiPropertyOptional({ example: 'Servicios del Norte' })
  @IsOptional()
  @IsString()
  trade_name?: string;

  @ApiPropertyOptional({ enum: CompanyType, example: CompanyType.business })
  @IsOptional()
  @IsEnum(CompanyType)
  type?: CompanyType;

  @ApiPropertyOptional({
    enum: IndustryCode,
    example: IndustryCode.home_services,
  })
  @IsOptional()
  @IsEnum(IndustryCode)
  industry?: IndustryCode;

  @ApiPropertyOptional({ example: 'RFC123456789' })
  @IsOptional()
  @IsString()
  tax_id?: string;

  @ApiPropertyOptional({ example: 'contacto@empresa.com' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional({ example: '+52 998 000 0000' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    example: 'plomeria, electricista, mantenimiento',
    description: 'Etiquetas de busqueda para el buscador',
  })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  search_tags?: string;

  @ApiPropertyOptional({
    example: [{ id: 2, name: 'Plomeria' }],
    description: 'Mismo formato JSON que professions del usuario',
  })
  @IsOptional()
  @IsArray()
  professions?: any[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  logo_url?: string;

  @ApiPropertyOptional({
    example: 'data:image/png;base64,iVBORw0KGgo...',
    description:
      'Logo de la empresa en formato base64. Si se proporciona, se sube a Supabase Storage y se actualiza logo_url automáticamente.',
  })
  @IsOptional()
  @IsString()
  logo_base64?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  website_url?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({
    example: 'Av. Tulum 100, Centro, Cancun, Q.R., Mexico',
  })
  @IsOptional()
  @IsString()
  location_address?: string;

  @ApiPropertyOptional({ example: 21.1619 })
  @IsOptional()
  location_lat?: number;

  @ApiPropertyOptional({ example: -86.8515 })
  @IsOptional()
  location_lng?: number;

  @ApiPropertyOptional({ example: 'ChIJ8VQyqQqG1o8RqJzQzQzQzQzQ' })
  @IsOptional()
  @IsString()
  location_place_id?: string;

  @ApiPropertyOptional({ description: 'Google bounds JSON' })
  @IsOptional()
  location_bounds?: any;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  location_street?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  location_colony?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  location_city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  location_state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  location_postal_code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  location_country?: string;

  @ApiPropertyOptional({
    description: 'Agenda/calendario de la empresa (similar a users.calendar)',
    example: { version: 2, schedules: [] },
  })
  @IsOptional()
  calendar?: any;

  @ApiPropertyOptional({
    example: false,
    description: 'Habilita agenda/citas de empresa',
  })
  @IsOptional()
  @IsBoolean()
  calendar_enabled?: boolean;

  @ApiPropertyOptional({
    example: false,
    description: 'Habilita el mapa de empresa',
  })
  @IsOptional()
  @IsBoolean()
  map_enabled?: boolean;

  @ApiPropertyOptional({
    example: false,
    description: 'Activa catalogos de la empresa',
  })
  @IsOptional()
  @IsBoolean()
  catalog_enabled?: boolean;
}
