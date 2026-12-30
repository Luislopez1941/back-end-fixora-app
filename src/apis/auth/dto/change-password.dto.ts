import { IsInt, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ChangePasswordDto {
  @ApiProperty({ description: 'ID del usuario', example: 1 })
  @IsInt({ message: 'El ID debe ser un número entero' })
  userId: number;

  @ApiProperty({ description: 'Contraseña actual', example: 'contraseñaActual123' })
  @IsString({ message: 'La contraseña actual debe ser una cadena de texto' })
  currentPassword: string;

  @ApiProperty({ description: 'Contraseña nueva', example: 'nuevaContraseña456' })
  @IsString({ message: 'La nueva contraseña debe ser una cadena de texto' })
  @MinLength(6, { message: 'La nueva contraseña debe tener al menos 6 caracteres' })
  newPassword: string;
}
