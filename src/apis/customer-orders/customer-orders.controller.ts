import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { CustomerOrdersService } from './customer-orders.service';
import {
  AcceptOrderDto,
  CompleteOrderDto,
  CreateOrderDto,
  DepositDto,
  ExtendOrderDto,
  RejectOrderDto,
  OrderReasonDto,
  OrderSettingsDto,
  OrdersQueryDto,
} from './dto/customer-orders.dto';

type AuthedRequest = { user: { sub: number | string } };
const uid = (req: AuthedRequest) => Number(req.user.sub);

/** Público: cuánto dura el apartado de una tienda y si recibe pedidos (para explicarlo en el carrito). */
@ApiTags('orders')
@Controller('orders/policy')
export class CustomerOrdersPolicyController {
  constructor(private readonly service: CustomerOrdersService) {}

  @Get(':companyId')
  @ApiOperation({ summary: 'Plazo del apartado de la tienda (público)' })
  policy(@Param('companyId', ParseIntPipe) companyId: number) {
    return this.service.publicPolicy(companyId);
  }
}

/** Pedidos del Marketplace: el cliente pide, la tienda aparta y al entregar se cobra (venta con folio). */
@ApiTags('orders')
@ApiBearerAuth()
@UseGuards(AppJwtGuard)
@Controller('orders')
export class CustomerOrdersController {
  constructor(private readonly service: CustomerOrdersService) {}

  // Cliente
  @Post()
  @ApiOperation({
    summary:
      'Pedir el carrito de una tienda (queda esperando que la tienda acepte)',
  })
  create(@Req() req: AuthedRequest, @Body() dto: CreateOrderDto) {
    return this.service.create(uid(req), dto);
  }

  @Get('mine')
  @ApiOperation({
    summary: 'Mis pedidos (status: open | closed | pending | accepted | …)',
  })
  mine(@Req() req: AuthedRequest, @Query() dto: OrdersQueryDto) {
    return this.service.listMine(uid(req), dto);
  }

  @Get('mine/:id')
  mineOne(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.service.getMine(uid(req), id);
  }

  @Post('mine/:id/cancel')
  @ApiOperation({
    summary: 'Cancelar mi pedido (si estaba apartado, las piezas regresan)',
  })
  cancelMine(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: OrderReasonDto,
  ) {
    return this.service.cancelMine(uid(req), id, dto.reason);
  }

  // Vendedor
  @Get('incoming')
  @ApiOperation({ summary: 'Pedidos que me hicieron (con contadores)' })
  incoming(@Req() req: AuthedRequest, @Query() dto: OrdersQueryDto) {
    return this.service.listIncoming(uid(req), dto);
  }

  @Get('incoming/count')
  @ApiOperation({ summary: 'Pedidos por aceptar (para el menú)' })
  incomingCount(@Req() req: AuthedRequest) {
    return this.service.pendingCount(uid(req));
  }

  @Get('incoming/:id')
  incomingOne(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.getIncoming(uid(req), id);
  }

  @Post('incoming/:id/accept')
  @ApiOperation({ summary: 'Aceptar y apartar las piezas (todo o nada)' })
  accept(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AcceptOrderDto,
  ) {
    return this.service.accept(uid(req), id, dto);
  }

  @Post('incoming/:id/reject')
  reject(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectOrderDto,
  ) {
    return this.service.reject(uid(req), id, dto);
  }

  @Post('incoming/:id/deposits')
  @ApiOperation({
    summary:
      'Registrar un abono (anticipo) al apartado: entra a Ingresos con su folio',
  })
  deposit(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DepositDto,
  ) {
    return this.service.addDeposit(uid(req), id, dto);
  }

  @Post('incoming/:id/extend')
  @ApiOperation({ summary: 'Cambiar la fecha límite del apartado' })
  extend(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ExtendOrderDto,
  ) {
    return this.service.extend(uid(req), id, dto);
  }

  @Post('incoming/:id/complete')
  @ApiOperation({
    summary: 'Entregar y cobrar: se vuelve venta con folio (Ingresos)',
  })
  complete(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CompleteOrderDto,
  ) {
    return this.service.complete(uid(req), id, dto);
  }

  @Get('settings/:companyId')
  settings(
    @Req() req: AuthedRequest,
    @Param('companyId', ParseIntPipe) companyId: number,
  ) {
    return this.service.getSettings(uid(req), companyId);
  }

  @Put('settings/:companyId')
  @ApiOperation({
    summary: 'Plazo del apartado (horas) y si la tienda recibe pedidos',
  })
  saveSettings(
    @Req() req: AuthedRequest,
    @Param('companyId', ParseIntPipe) companyId: number,
    @Body() dto: OrderSettingsDto,
  ) {
    return this.service.saveSettings(uid(req), companyId, dto);
  }
}
