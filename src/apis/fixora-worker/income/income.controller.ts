import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { ApiOperation, ApiBody, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IncomeService } from './income.service';
import { CreateIncomeDto } from './dto/create-income.dto';
import { UpdateIncomeDto } from './dto/update-income.dto';
import { GetSalesTotalDto } from './dto/get-sales-total.dto';

@ApiTags('Income')
@Controller('income')
export class IncomeController {
  constructor(private readonly incomeService: IncomeService) {}

  @Post('get-by-user')
  create(@Body() createIncomeDto: CreateIncomeDto) {
    return this.incomeService.create(createIncomeDto);
  }

  @Post('sales-total')
  @ApiOperation({
    summary: 'Obtener total de ventas por período',
    description:
      '`POST /income/sales-total`. Cuerpo: `GetSalesTotalDto`. Retorna el total de ventas del vendedor según el período (day, week, month, year).',
  })
  @ApiBody({ type: GetSalesTotalDto })
  @ApiResponse({
    status: 200,
    description: 'Total de ventas calculado',
  })
  @ApiResponse({
    status: 400,
    description: 'Validación fallida',
  })
  getSalesTotal(@Body() getSalesTotalDto: GetSalesTotalDto) {
    return this.incomeService.getSalesTotal(getSalesTotalDto);
  }

  @Get()
  findAll() {
    return this.incomeService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.incomeService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateIncomeDto: UpdateIncomeDto) {
    return this.incomeService.update(+id, updateIncomeDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.incomeService.remove(+id);
  }
}
