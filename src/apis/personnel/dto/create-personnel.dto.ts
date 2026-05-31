import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreatePersonnelDto {
  @ApiProperty({ example: 'Juan Perez' })
  @IsString()
  @MaxLength(255)
  full_name: string;

  @ApiProperty({ example: 'tecnico' })
  @IsString()
  @MaxLength(120)
  type: string;

  @ApiPropertyOptional({ example: 'Instalador' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  role?: string;

  @ApiPropertyOptional({ example: '+52 998 123 4567' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  phone?: string;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'Si el empleado aparece en listados públicos',
  })
  @IsOptional()
  @IsBoolean()
  public_visible?: boolean;

  @ApiPropertyOptional({
    description: 'Foto de perfil (URL o base64)',
    example: 'https://example.com/photo.jpg',
  })
  @IsOptional()
  @IsString()
  profile_photo?: string;

  @ApiPropertyOptional({
    description: 'Calendario de citas del empleado (JSON libre)',
    example: { monday: [{ start: '09:00', end: '17:00' }] },
  })
  @IsOptional()
  calendar?: any;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'Activa/desactiva la agenda del empleado para recibir citas',
  })
  @IsOptional()
  @IsBoolean()
  calendar_enabled?: boolean;

  @ApiPropertyOptional({ example: false, default: false })
  @IsOptional()
  @IsBoolean()
  salary_enabled?: boolean;

  @ApiPropertyOptional({ example: 8500 })
  @IsOptional()
  @IsNumber()
  salary?: number;

  @ApiPropertyOptional({ example: 'Turno matutino' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @IsInt()
  user_id?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  company_id?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  branch_id?: number;

  @ApiPropertyOptional({
    description: 'Servicios/productos del catálogo asignados al personal',
    type: [Number],
    example: [15, 18, 22],
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  catalog_item_ids?: number[];
}
