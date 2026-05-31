import { Injectable } from '@nestjs/common';
import { CreateIndustryTemplateDto } from './dto/create-industry-template.dto';
import { UpdateIndustryTemplateDto } from './dto/update-industry-template.dto';

@Injectable()
export class IndustryTemplateService {
  create(createIndustryTemplateDto: CreateIndustryTemplateDto) {
    return 'This action adds a new industryTemplate';
  }

  findAll() {
    return `This action returns all industryTemplate`;
  }

  findOne(id: number) {
    return `This action returns a #${id} industryTemplate`;
  }

  update(id: number, updateIndustryTemplateDto: UpdateIndustryTemplateDto) {
    return `This action updates a #${id} industryTemplate`;
  }

  remove(id: number) {
    return `This action removes a #${id} industryTemplate`;
  }
}
