import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

/** Configuración de "Mi tienda" (app de profesionales). Todo es opcional: lo que no venga no se cambia. */
export class SaveMyStoreDto {
  @ApiPropertyOptional({
    example: 'Barbería El Güero',
    description: 'Nombre comercial; vacío = usar el nombre de la persona',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  trade_name?: string;

  @ApiPropertyOptional({ example: 'Cortes clásicos y modernos' })
  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;

  @ApiPropertyOptional({
    example: 'data:image/jpeg;base64,/9j/4AAQ...',
    description: 'Logo nuevo en base64; se sube a Storage',
  })
  @IsOptional()
  @IsString()
  logo_base64?: string;

  @ApiPropertyOptional({ description: 'true = quitar el logo actual' })
  @IsOptional()
  @IsBoolean()
  remove_logo?: boolean;
}
