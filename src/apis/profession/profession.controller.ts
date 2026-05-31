import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  ValidationPipe,
  ParseIntPipe,
} from '@nestjs/common';
import { ProfessionService } from './profession.service';
import { CreateProfessionDto } from './dto/create-profession.dto';
import { UpdateProfessionDto } from './dto/update-profession.dto';

@Controller('profession')
export class ProfessionController {
  constructor(private readonly professionService: ProfessionService) {}

  @Get('get-professions')
  async findAll() {
    return this.professionService.findAll();
  }

  @Get('search-professions/:searchTerm')
  async searchProfessions(@Param('searchTerm') searchTerm: string) {
    return this.professionService.searchProfessions(searchTerm || '');
  }

  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.professionService.findOne(id);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body(ValidationPipe) updateProfessionDto: UpdateProfessionDto,
  ) {
    return this.professionService.update(id, updateProfessionDto);
  }

  @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    return this.professionService.remove(id);
  }
}
