import { PartialType } from '@nestjs/swagger';
import { CreateIndustryTemplateDto } from './create-industry-template.dto';

export class UpdateIndustryTemplateDto extends PartialType(
  CreateIndustryTemplateDto,
) {}
