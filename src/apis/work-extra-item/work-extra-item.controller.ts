import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { WorkExtraItemService } from './work-extra-item.service';
import { CreateWorkExtraItemDto } from './dto/create-work-extra-item.dto';
import { UpdateWorkExtraItemDto } from './dto/update-work-extra-item.dto';

@ApiTags('Materiales extra')
@Controller('work-extra-item')
export class WorkExtraItemController {
  constructor(private readonly workExtraItemService: WorkExtraItemService) {}

  @Get(':sourceType/:sourceId')
  @ApiOperation({
    summary: 'Listar materiales extra',
    description:
      'Lista materiales/requerimientos de una cita (`reservation`), trabajo (`job`) o propuesta (`proposal`).',
  })
  @ApiParam({ name: 'sourceType', enum: ['job', 'reservation', 'proposal'] })
  @ApiParam({ name: 'sourceId', type: Number })
  list(
    @Param('sourceType') sourceType: string,
    @Param('sourceId', ParseIntPipe) sourceId: number,
  ) {
    return this.workExtraItemService.listBySource(sourceType, sourceId);
  }

  @Post(':sourceType/:sourceId')
  @ApiOperation({ summary: 'Agregar material extra con foto, precio y quién lo compra' })
  @ApiBody({ type: CreateWorkExtraItemDto })
  create(
    @Param('sourceType') sourceType: string,
    @Param('sourceId', ParseIntPipe) sourceId: number,
    @Body(ValidationPipe) dto: CreateWorkExtraItemDto,
  ) {
    return this.workExtraItemService.create(sourceType, sourceId, dto);
  }

  @Patch('item/:id')
  @ApiOperation({ summary: 'Actualizar material extra' })
  @ApiQuery({ name: 'user_id', required: true, type: Number })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Query('user_id', ParseIntPipe) userId: number,
    @Body(ValidationPipe) dto: UpdateWorkExtraItemDto,
  ) {
    return this.workExtraItemService.update(id, userId, dto);
  }

  @Delete('item/:id')
  @ApiOperation({ summary: 'Eliminar material extra' })
  @ApiQuery({ name: 'user_id', required: true, type: Number })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @Query('user_id', ParseIntPipe) userId: number,
  ) {
    return this.workExtraItemService.remove(id, userId);
  }
}
