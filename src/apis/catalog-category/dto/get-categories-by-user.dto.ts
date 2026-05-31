import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty } from 'class-validator';

export class GetCategoriesByUserDto {
  @ApiProperty({
    example: 1,
    description: 'ID del usuario',
  })
  @IsInt()
  @IsNotEmpty({ message: 'El user_id es requerido' })
  user_id: number;
}
