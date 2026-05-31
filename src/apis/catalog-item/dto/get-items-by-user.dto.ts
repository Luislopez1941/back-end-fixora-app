import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsNotEmpty } from 'class-validator';

export class GetItemsByUserDto {
  @ApiProperty({
    example: 1,
    description: 'ID del usuario',
  })
  @IsInt()
  @IsNotEmpty({ message: 'El user_id es requerido' })
  user_id: number;

  @ApiPropertyOptional({
    example: 2,
    description: 'ID de la categoría (opcional). Si no se envía, filtra por todas las categorías del usuario',
  })
  @IsOptional()
  @IsInt()
  category_id?: number;

  @ApiPropertyOptional({
    example: 1,
    description: 'Número de página (default: 1)',
  })
  @IsOptional()
  @IsInt()
  page?: number;
}
