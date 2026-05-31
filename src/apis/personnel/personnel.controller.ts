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
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { PersonnelService } from './personnel.service';
import { CreatePersonnelDto } from './dto/create-personnel.dto';
import { UpdatePersonnelDto } from './dto/update-personnel.dto';
import { TransferPersonnelDto } from './dto/transfer-personnel.dto';

@ApiTags('Personal')
@Controller('personnel')
export class PersonnelController {
  constructor(private readonly personnelService: PersonnelService) {}

  @Post('create')
  @ApiOperation({
    summary: 'Crear personal',
    description:
      'Crea un registro de personal y lo puede vincular opcionalmente a usuario, empresa y sucursal.',
  })
  @ApiBody({ type: CreatePersonnelDto })
  @ApiResponse({ status: 201, description: 'Personal creado exitosamente' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({
    status: 404,
    description: 'Usuario, empresa o sucursal no encontrados',
  })
  create(@Body() createPersonnelDto: CreatePersonnelDto) {
    return this.personnelService.create(createPersonnelDto);
  }

  @Get('get/:type/:id')
  @ApiOperation({
    summary: 'Obtener personal por tipo',
    description:
      'Filtra por `type`: `user` (user_id), `company` (company_id) o `company_branch` (branch_id).',
  })
  @ApiResponse({ status: 200, description: 'Personal obtenido exitosamente' })
  @ApiResponse({ status: 400, description: 'Tipo inválido' })
  @ApiResponse({
    status: 404,
    description: 'Usuario, empresa o sucursal no encontrados',
  })
  @ApiParam({
    name: 'type',
    enum: ['user', 'company', 'company_branch'],
    description: 'Ámbito del listado',
  })
  @ApiParam({
    name: 'id',
    description: 'ID según el tipo (usuario, empresa o sucursal)',
    example: 1,
  })
  findByTypeAndId(@Param('type') type: string, @Param('id') id: string) {
    return this.personnelService.findByTypeAndId(type, +id);
  }

  @Get('get-by-id/:id')
  @ApiOperation({ summary: 'Obtener personal por ID' })
  @ApiParam({ name: 'id', description: 'ID del personal', example: 1 })
  @ApiResponse({ status: 200, description: 'Personal obtenido exitosamente' })
  @ApiResponse({ status: 404, description: 'Personal no encontrado' })
  getById(@Param('id', ParseIntPipe) id: number) {
    return this.personnelService.findOne(id);
  }

  @Patch('update/:id')
  update(
    @Param('id') id: string,
    @Body() updatePersonnelDto: UpdatePersonnelDto,
  ) {
    return this.personnelService.update(+id, updatePersonnelDto);
  }

  @Patch(':id/transfer')
  transfer(@Param('id') id: string, @Body() transferDto: TransferPersonnelDto) {
    return this.personnelService.transfer(+id, transferDto);
  }

  @Get(':id/transfers')
  getTransfers(@Param('id') id: string) {
    return this.personnelService.getTransfers(+id);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.personnelService.remove(+id);
  }

  @Get('get-by-catalog-item/:catalogItemId')
  @ApiOperation({ summary: 'Obtener personal por servicio/producto' })
  @ApiParam({
    name: 'catalogItemId',
    description: 'ID del catálogo (servicio/producto)',
    example: 15,
  })
  @ApiResponse({
    status: 200,
    description: 'Personal asociado obtenido exitosamente',
  })
  @ApiResponse({ status: 404, description: 'Ítem de catálogo no encontrado' })
  getPersonnelByCatalogItemId(
    @Param('catalogItemId', ParseIntPipe) catalogItemId: number,
  ) {
    return this.personnelService.getPersonnelByCatalogItemId(catalogItemId);
  }
}
