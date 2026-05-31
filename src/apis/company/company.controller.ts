import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseIntPipe,
} from '@nestjs/common';
import { CompanyService } from './company.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Controller('company')
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @Post('create')
  create(@Body() createCompanyDto: CreateCompanyDto) {
    return this.companyService.create(createCompanyDto);
  }

  /** Empresas del usuario (dueño). Distinto de `get-by-id/:id` que es por id de empresa. */
  @Get('get-by-user-id/:userId')
  findByOwnerUserId(@Param('userId', ParseIntPipe) userId: number) {
    return this.companyService.findByOwnerUserId(userId);
  }

  @Get('get-by-id/:id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.companyService.findOne(id);
  }

  @Get('get-categories-by-company-id/:id')
  getCategoriesByCompanyId(@Param('id', ParseIntPipe) id: number) {
    return this.companyService.getCategoriesByCompanyId(id);
  }

  @Patch('update/:id')
  update(@Param('id') id: string, @Body() updateCompanyDto: UpdateCompanyDto) {
    return this.companyService.update(+id, updateCompanyDto);
  }

  @Delete('delete/:id')
  remove(@Param('id') id: string) {
    return this.companyService.remove(+id);
  }
}
