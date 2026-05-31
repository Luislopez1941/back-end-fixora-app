import { PartialType } from '@nestjs/swagger';
import { CreateWorkExtraItemDto } from './create-work-extra-item.dto';
import { OmitType } from '@nestjs/swagger';

export class UpdateWorkExtraItemDto extends PartialType(
  OmitType(CreateWorkExtraItemDto, ['created_by_user_id'] as const),
) {}
