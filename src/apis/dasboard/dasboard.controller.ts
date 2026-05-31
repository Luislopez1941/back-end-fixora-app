import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { DasboardService } from './dasboard.service';
import { CreateDasboardDto } from './dto/create-dasboard.dto';
import { UpdateDasboardDto } from './dto/update-dasboard.dto';

@Controller('dasboard')
export class DasboardController {
  constructor(private readonly dasboardService: DasboardService) {}

  @Post()
  create(@Body() createDasboardDto: CreateDasboardDto) {
    return this.dasboardService.create(createDasboardDto);
  }

  @Get()
  findAll() {
    return this.dasboardService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.dasboardService.findOne(+id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateDasboardDto: UpdateDasboardDto,
  ) {
    return this.dasboardService.update(+id, updateDasboardDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.dasboardService.remove(+id);
  }
}
