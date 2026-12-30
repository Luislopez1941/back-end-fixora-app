import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsBoolean,
  IsEnum,
  IsNumber,
  Min,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { LoyaltyRewardType } from '@prisma/client';

export class CreateLoyaltyProgramDto {
  @ApiProperty({
    description: 'ID del profesional dueño del programa',
    example: 1,
  })
  @IsInt({ message: 'El professional_id debe ser un número entero' })
  @IsNotEmpty({ message: 'El professional_id es requerido' })
  professional_id: number;

  @ApiProperty({
    description: 'Nombre del programa',
    example: 'Programa de fidelidad',
    required: false,
  })
  @IsOptional()
  @IsString({ message: 'El nombre debe ser una cadena de texto' })
  name?: string;

  @ApiProperty({
    description: 'Visitas completadas necesarias para ganar el premio',
    example: 3,
    required: false,
  })
  @IsOptional()
  @IsInt({ message: 'required_visits debe ser un número entero' })
  @Min(1, { message: 'required_visits debe ser al menos 1' })
  required_visits?: number;

  @ApiProperty({
    description: 'Tipo de premio',
    enum: LoyaltyRewardType,
    example: 'free_visit',
    required: false,
  })
  @IsOptional()
  @IsEnum(LoyaltyRewardType, { message: 'El tipo de premio no es válido' })
  reward_type?: LoyaltyRewardType;

  @ApiProperty({
    description: 'Valor del premio (% o monto fijo según reward_type)',
    example: 0,
    required: false,
  })
  @IsOptional()
  @IsNumber({}, { message: 'reward_value debe ser un número' })
  @Min(0, { message: 'reward_value no puede ser negativo' })
  reward_value?: number;

  @ApiProperty({
    description: 'Si el programa está activo',
    example: false,
    required: false,
  })
  @IsOptional()
  @IsBoolean({ message: 'is_active debe ser un booleano' })
  is_active?: boolean;
}
