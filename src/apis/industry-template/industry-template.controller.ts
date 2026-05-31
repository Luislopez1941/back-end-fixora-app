import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { IndustryTemplateService } from './industry-template.service';
import { CreateIndustryTemplateDto } from './dto/create-industry-template.dto';
import { UpdateIndustryTemplateDto } from './dto/update-industry-template.dto';

@Controller('industry-template')
export class IndustryTemplateController {
  constructor(
    private readonly industryTemplateService: IndustryTemplateService,
  ) {}

  @Post()
  create(@Body() createIndustryTemplateDto: CreateIndustryTemplateDto) {
    return this.industryTemplateService.create(createIndustryTemplateDto);
  }

  @Get()
  findAll() {
    return this.industryTemplateService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.industryTemplateService.findOne(+id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateIndustryTemplateDto: UpdateIndustryTemplateDto,
  ) {
    return this.industryTemplateService.update(+id, updateIndustryTemplateDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.industryTemplateService.remove(+id);
  }
}
