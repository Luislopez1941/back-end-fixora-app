import { Module } from '@nestjs/common';
import { IndustryTemplateService } from './industry-template.service';
import { IndustryTemplateController } from './industry-template.controller';

@Module({
  controllers: [IndustryTemplateController],
  providers: [IndustryTemplateService],
})
export class IndustryTemplateModule {}
