import { PartialType } from '@nestjs/swagger';
import { CreatePaymentMethodTypeDto } from './create-payment-method-type.dto';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  Min,
  ValidateNested,
} from 'class-validator';

class UpdatePaymentMethodScopeStatusDto {
  @IsIn(['user', 'company', 'company_branch'])
  scope_type: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  scope_id: number;

  @IsBoolean()
  is_enabled: boolean;
}

export class UpdatePaymentMethodTypeDto extends PartialType(
  CreatePaymentMethodTypeDto,
) {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  payment_method_type_id?: number;

  // Campo calculado en respuestas; se permite en PATCH para evitar error de whitelist.
  @IsOptional()
  @IsBoolean()
  is_available?: boolean;

  // Objeto de override por scope en respuestas; se ignora al actualizar el tipo base.
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdatePaymentMethodScopeStatusDto)
  scope_status?: UpdatePaymentMethodScopeStatusDto | null;

  // Fallback para PATCH cuando frontend envía is_available sin scope_status.
  @IsOptional()
  @IsIn(['user', 'company', 'company_branch'])
  type?: 'user' | 'company' | 'company_branch';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  scope_id?: number;
}
