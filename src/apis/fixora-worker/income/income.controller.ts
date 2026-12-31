import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Req,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiBody,
  ApiResponse,
  ApiTags,
  ApiQuery,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { AppJwtGuard } from '../../erp-integration/app-jwt.guard';
import { IncomeService } from './income.service';
import { CreateIncomeDto } from './dto/create-income.dto';
import { UpdateIncomeDto } from './dto/update-income.dto';
import { GetSalesTotalDto } from './dto/get-sales-total.dto';

type AuthedRequest = { user: { sub: number | string } };

/**
 * Los ingresos son privados: todas las rutas piden el token de la app y solo entregan los del usuario del token.
 * Las rutas conservan el id en la URL (o userId en el cuerpo) para no romper la app, pero debe ser el mismo del token.
 */
function ownId(req: AuthedRequest, id: number | string): number {
  const me = Number(req.user.sub);
  if (!Number.isFinite(me) || Number(id) !== me)
    throw new ForbiddenException('Solo puedes ver tus propios ingresos');
  return me;
}

@ApiTags('Income')
@ApiBearerAuth()
@UseGuards(AppJwtGuard)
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
  getSalesTotal(
    @Req() req: AuthedRequest,
    @Body() getSalesTotalDto: GetSalesTotalDto,
  ) {
    ownId(req, getSalesTotalDto.userId);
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

  @Get('professional/:professionalId/stats')
  @ApiOperation({
    summary: 'Obtener estadísticas de ingresos del profesional',
    description:
      'Retorna ingresos totales, trabajos completados, pendientes, promedio y transacciones recientes',
  })
  @ApiQuery({
    name: 'period',
    enum: ['day', 'week', 'month', 'year'],
    required: false,
  })
  @ApiResponse({
    status: 200,
    description: 'Estadísticas obtenidas exitosamente',
  })
  getProfessionalStats(
    @Req() req: AuthedRequest,
    @Param('professionalId') professionalId: string,
    @Query('period') period?: string,
  ) {
    return this.incomeService.getProfessionalStats(
      ownId(req, professionalId),
      period || 'month',
    );
  }

  @Get('professional/:professionalId/transactions')
  @ApiOperation({
    summary: 'Obtener transacciones recientes del profesional',
    description:
      'Retorna lista de transacciones/trabajos completados y pendientes',
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Transacciones obtenidas exitosamente',
  })
  getProfessionalTransactions(
    @Req() req: AuthedRequest,
    @Param('professionalId') professionalId: string,
    @Query('limit') limit?: string,
  ) {
    // Tope de 100 filas: antes no había límite máximo
    const take = Math.min(Math.max(Number(limit) || 10, 1), 100);
    return this.incomeService.getProfessionalTransactions(
      ownId(req, professionalId),
      take,
    );
  }
}
