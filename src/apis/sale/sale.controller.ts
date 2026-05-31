import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SaleService } from './sale.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { UpdateSaleDto } from './dto/update-sale.dto';

@ApiTags('Ventas')
@Controller('sale')
export class SaleController {
  constructor(private readonly saleService: SaleService) {}

  @Post()
  create(@Body() createSaleDto: CreateSaleDto) {
    return this.saleService.create(createSaleDto);
  }

  @Get('statuses')
  @ApiOperation({ summary: 'Estados válidos de venta' })
  getStatuses() {
    return {
      statuses: [
        { value: 'draft', label: 'Borrador' },
        { value: 'pending', label: 'Pendiente de cobro' },
        { value: 'paid', label: 'Saldada / cobrada' },
        { value: 'cancelled', label: 'Cancelada' },
        { value: 'refunded', label: 'Reembolsada' },
      ],
    };
  }

  @Get('get/:type/:id')
  @ApiOperation({
    summary: 'Listar ventas por alcance',
    description:
      '`type`: `user`, `company` o `company_branch`. Filtra con `sale_status` (paid, cancelled, pending, draft, refunded).',
  })
  @ApiParam({ name: 'type', enum: ['user', 'company', 'company_branch'] })
  @ApiParam({ name: 'id', type: Number, description: 'ID según el tipo' })
  @ApiQuery({
    name: 'sale_status',
    required: false,
    enum: ['draft', 'pending', 'paid', 'cancelled', 'refunded'],
  })
  @ApiResponse({ status: 200, description: 'Ventas obtenidas' })
  @ApiResponse({ status: 400, description: 'type inválido' })
  @ApiResponse({ status: 404, description: 'Recurso no encontrado' })
  getSalesByTypeAndId(
    @Param('type') type: string,
    @Param('id', ParseIntPipe) id: number,
    @Query('sale_status') saleStatus?: string,
  ) {
    return this.saleService.findByTypeAndId(type, id, saleStatus);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de venta con líneas y folio interno' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.saleService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateSaleDto: UpdateSaleDto) {
    return this.saleService.update(+id, updateSaleDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.saleService.remove(+id);
  }
}
