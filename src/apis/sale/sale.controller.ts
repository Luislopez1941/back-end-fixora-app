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
  Req,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SessionGuard,
  AuthedRequest,
  assertSelf,
  assertOneOf,
} from '../../common/auth/session';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SaleService } from './sale.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { UpdateSaleDto } from './dto/update-sale.dto';

@ApiTags('Ventas')
@ApiBearerAuth()
@Controller('sale')
export class SaleController {
  constructor(
    private readonly saleService: SaleService,
    private readonly prisma: PrismaService,
  ) {}

  private disabled(): never {
    throw new NotFoundException('Ruta desactivada');
  }

  /** Dueño de la empresa (o de la empresa de la sucursal). */
  private async companyOwner(companyId: number | null | undefined) {
    if (!companyId) return null;
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { owner_user_id: true },
    });
    return c?.owner_user_id ?? null;
  }

  @Post()
  create(@Body() createSaleDto: CreateSaleDto) {
    // Desactivada: las ventas las crean las citas, el punto de venta y los pedidos; ninguna app la usa
    void createSaleDto;
    return this.disabled();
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
  @UseGuards(SessionGuard)
  async getSalesByTypeAndId(
    @Req() req: AuthedRequest,
    @Param('type') type: string,
    @Param('id', ParseIntPipe) id: number,
    @Query('sale_status') saleStatus?: string,
  ) {
    // Mis ventas y compras, o las de una empresa / sucursal de la que soy dueño
    const t = (type ?? '').trim().toLowerCase();
    if (t === 'company') {
      assertSelf(
        req,
        await this.companyOwner(id),
        'Solo el dueño ve las ventas de la empresa',
      );
    } else if (t === 'company_branch') {
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id },
        select: { company_id: true },
      });
      assertSelf(
        req,
        await this.companyOwner(branch?.company_id),
        'Solo el dueño ve las ventas de la sucursal',
      );
    } else {
      assertSelf(req, id, 'Solo puedes ver tus propias ventas');
    }
    return this.saleService.findByTypeAndId(type, id, saleStatus);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de venta con líneas y folio interno' })
  @UseGuards(SessionGuard)
  async findOne(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    // Cliente, vendedor o dueño de la empresa de la venta
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      select: {
        customer_user_id: true,
        seller_user_id: true,
        company_id: true,
      },
    });
    if (!sale) throw new NotFoundException('Venta no encontrada');
    assertOneOf(
      req,
      [
        sale.customer_user_id,
        sale.seller_user_id,
        await this.companyOwner(sale.company_id),
      ],
      'No tienes acceso a esta venta',
    );
    return this.saleService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateSaleDto: UpdateSaleDto) {
    // Desactivada: cualquiera podía editar ventas ajenas; las cancelaciones van por el inventario
    void id;
    void updateSaleDto;
    return this.disabled();
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    // Desactivada: cualquiera podía borrar ventas
    void id;
    return this.disabled();
  }
}
