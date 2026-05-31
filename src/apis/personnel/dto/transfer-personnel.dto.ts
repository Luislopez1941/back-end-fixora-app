import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString } from 'class-validator';

export class TransferPersonnelDto {
  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  to_company_id?: number;

  @ApiPropertyOptional({ example: 4 })
  @IsOptional()
  @IsInt()
  to_branch_id?: number;

  @ApiPropertyOptional({
    example: 1,
    description: 'Usuario que realiza el traspaso',
  })
  @IsOptional()
  @IsInt()
  moved_by_user_id?: number;

  @ApiPropertyOptional({ example: 'Cambio temporal de sucursal' })
  @IsOptional()
  @IsString()
  reason?: string;
}
