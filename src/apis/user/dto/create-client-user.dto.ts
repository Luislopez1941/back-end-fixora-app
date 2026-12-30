import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MinLength,
  IsOptional,
  IsEnum,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserType } from '@prisma/client';

export class CreateClientUserDto {
  @ApiProperty({
    description: 'Nombre del usuario',
    example: 'Juan',
  })
  @IsString({ message: 'El nombre debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El nombre es requerido' })
  first_name: string;

  @ApiPropertyOptional({
    description: 'Segundo nombre del usuario',
    example: 'Carlos',
  })
  @IsString({ message: 'El segundo nombre debe ser una cadena de texto' })
  @IsOptional()
  second_name?: string;

  @ApiProperty({
    description: 'Primer apellido del usuario',
    example: 'Pérez',
  })
  @IsString({ message: 'El primer apellido debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El primer apellido es requerido' })
  first_surname: string;

  @ApiPropertyOptional({
    description: 'Segundo apellido del usuario',
    example: 'García',
  })
  @IsString({ message: 'El segundo apellido debe ser una cadena de texto' })
  @IsOptional()
  second_last_name?: string;

  @ApiPropertyOptional({
    description: 'País del usuario',
    example: 'México',
  })
  @IsString({ message: 'El país debe ser una cadena de texto' })
  @IsOptional()
  country?: string;

  @ApiProperty({
    description: 'Email del usuario',
    example: 'juan.perez@email.com',
  })
  @IsEmail({}, { message: 'El email debe tener un formato válido' })
  @IsNotEmpty({ message: 'El email es requerido' })
  email: string;

  @ApiProperty({
    description: 'Contraseña del usuario',
    example: 'miPassword123',
  })
  @IsString({ message: 'La contraseña debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'La contraseña es requerida' })
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  password: string;

  @ApiProperty({
    description: 'Número de teléfono del usuario',
    example: '+52 55 1234 5678',
  })
  @IsString({ message: 'El teléfono debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El teléfono es requerido' })
  phone: string;

  @ApiPropertyOptional({
    description: 'Tipo de usuario',
    enum: UserType,
    example: 'client',
  })
  @IsEnum(UserType, { message: 'El tipo de usuario debe ser client o worker' })
  @IsOptional()
  type_user?: UserType;

  @ApiPropertyOptional({
    description: 'Fecha de nacimiento del usuario',
    example: '1995-08-20T00:00:00.000Z',
  })
  @IsOptional()
  birthdate?: string | Date;
}
