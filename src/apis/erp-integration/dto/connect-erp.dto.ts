import { IsEmail, IsInt, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ConnectErpDto {
  @ApiProperty({ description: 'Correo con el que entras a Fixora ERP', example: 'dueno@negocio.com' })
  @IsEmail({}, { message: 'El correo no es válido' })
  email: string;

  @ApiProperty({ description: 'Contraseña de Fixora ERP (solo se usa para vincular, no se guarda)' })
  @IsString()
  @IsNotEmpty({ message: 'La contraseña es requerida' })
  password: string;

  @ApiProperty({ description: 'Empresa del ERP a vincular (si tienes más de una)', required: false })
  @IsOptional()
  @IsInt()
  erpCompanyId?: number;

  @ApiProperty({ description: 'Sucursal del ERP cuyo catálogo se publica (opcional)', required: false })
  @IsOptional()
  @IsInt()
  erpBranchId?: number;

  @ApiProperty({ description: 'Empresa de la app a la que se asigna el catálogo (opcional)', required: false })
  @IsOptional()
  @IsInt()
  companyId?: number;
}
