import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class ServiceLocationSnapshotDto {
  @ApiProperty({ description: 'Latitud del domicilio', example: 19.4326 })
  @IsNumber({}, { message: 'latitude debe ser un número' })
  latitude: number;

  @ApiProperty({ description: 'Longitud del domicilio', example: -99.1332 })
  @IsNumber({}, { message: 'longitude debe ser un número' })
  longitude: number;

  @ApiPropertyOptional({
    description: 'Dirección legible (opcional; el backend puede completarla)',
    example: 'Av. Insurgentes Sur 123, Ciudad de México',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @ApiPropertyOptional({
    description: 'Referencias adicionales (ej. color de fachada, entre calles)',
    example: 'Casa blanca, portón negro',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
