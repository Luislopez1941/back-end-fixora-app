import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsNotEmpty, IsString } from 'class-validator';

export class SearchItemsDto {
  @ApiProperty({
    example: 1,
    description: 'ID del usuario',
  })
  @IsInt()
  @IsNotEmpty({ message: 'El user_id es requerido' })
  user_id: number;

  @ApiProperty({
    example: 0,
    description: 'ID de la categoría. Si es 0, busca en todas las categorías del usuario',
  })
  @IsInt()
  @IsNotEmpty({ message: 'El category_id es requerido' })
  category_id: number;

  @ApiPropertyOptional({
    example: 'corte de cabello',
    description: 'Nombre o texto para buscar en el título del ítem (opcional)',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    example: 1,
    description: 'Número de página (default: 1)',
  })
  @IsOptional()
  @IsInt()
  page?: number;
}
