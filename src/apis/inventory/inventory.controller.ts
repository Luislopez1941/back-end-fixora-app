import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { InventoryService } from './inventory.service';
import {
  CreateMovementDto,
  InventorySettingsDto,
  RegisterEntriesDto,
  RegisterSaleDto,
  CancelSaleDto,
  StoreItemsQueryDto,
  StoreMovementsQueryDto,
  MovementsQueryDto,
  SaveVariantsDto,
  SaveWarehouseDto,
  UpdateVariantDto,
} from './dto/inventory.dto';

type AuthedRequest = { user: { sub: number | string } };

/** Inventario de mis productos: almacenes, tallas/colores, existencias y movimientos (usuario del token). */
@ApiTags('my-inventory')
@ApiBearerAuth()
@UseGuards(AppJwtGuard)
@Controller('my-inventory')
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get('stores/:storeId/warehouses')
  @ApiOperation({
    summary:
      'Almacenes de la tienda (el "Principal" se crea solo) con sus piezas',
  })
  warehouses(
    @Req() req: AuthedRequest,
    @Param('storeId', ParseIntPipe) storeId: number,
  ) {
    return this.service.listWarehouses(Number(req.user.sub), storeId);
  }

  @Post('stores/:storeId/warehouses')
  @ApiOperation({ summary: 'Agregar almacén' })
  createWarehouse(
    @Req() req: AuthedRequest,
    @Param('storeId', ParseIntPipe) storeId: number,
    @Body() dto: SaveWarehouseDto,
  ) {
    return this.service.createWarehouse(Number(req.user.sub), storeId, dto);
  }

  @Get('stores/:storeId/items')
  @ApiOperation({
    summary:
      'Productos de la tienda con existencia (filtros: low, out, untracked, available)',
  })
  storeItems(
    @Req() req: AuthedRequest,
    @Param('storeId', ParseIntPipe) storeId: number,
    @Query() q: StoreItemsQueryDto,
  ) {
    return this.service.storeItems(Number(req.user.sub), storeId, q);
  }

  @Get('stores/:storeId/summary')
  @ApiOperation({
    summary:
      'Resumen: productos, piezas, agotados, con pocas piezas y valor aproximado',
  })
  storeSummary(
    @Req() req: AuthedRequest,
    @Param('storeId', ParseIntPipe) storeId: number,
    @Query('warehouse_id') warehouseId?: string,
  ) {
    return this.service.storeSummary(
      Number(req.user.sub),
      storeId,
      warehouseId ? Number(warehouseId) : undefined,
    );
  }

  @Get('stores/:storeId/movements')
  @ApiOperation({
    summary: 'Historial de toda la tienda (por tipo, fechas y almacén)',
  })
  storeMovements(
    @Req() req: AuthedRequest,
    @Param('storeId', ParseIntPipe) storeId: number,
    @Query() q: StoreMovementsQueryDto,
  ) {
    return this.service.storeMovements(Number(req.user.sub), storeId, q);
  }

  @Post('stores/:storeId/sales')
  @ApiOperation({
    summary:
      'Punto de venta: cobra varias líneas en una sola transacción (o no cobra nada)',
  })
  sale(
    @Req() req: AuthedRequest,
    @Param('storeId', ParseIntPipe) storeId: number,
    @Body() dto: RegisterSaleDto,
  ) {
    return this.service.registerSale(Number(req.user.sub), storeId, dto);
  }

  @Get('customers')
  @ApiOperation({
    summary:
      'Clientes que ya te reservaron o compraron (para asignar a una venta)',
  })
  customers(@Req() req: AuthedRequest, @Query('q') q?: string) {
    return this.service.myCustomers(Number(req.user.sub), q);
  }

  @Get('sales/:saleId')
  @ApiOperation({
    summary: 'Detalle de una venta propia (folio, líneas, pago)',
  })
  saleDetail(
    @Req() req: AuthedRequest,
    @Param('saleId', ParseIntPipe) saleId: number,
  ) {
    return this.service.saleDetail(Number(req.user.sub), saleId);
  }

  @Post('sales/:saleId/cancel')
  @ApiOperation({
    summary:
      'Cancela una venta de productos: sale de Ingresos y regresa las piezas',
  })
  cancelSale(
    @Req() req: AuthedRequest,
    @Param('saleId', ParseIntPipe) saleId: number,
    @Body() dto: CancelSaleDto,
  ) {
    return this.service.cancelSale(Number(req.user.sub), saleId, dto.reason);
  }

  @Post('stores/:storeId/entries')
  @ApiOperation({
    summary: 'Entrada múltiple: llegada de mercancía de varios productos',
  })
  entries(
    @Req() req: AuthedRequest,
    @Param('storeId', ParseIntPipe) storeId: number,
    @Body() dto: RegisterEntriesDto,
  ) {
    return this.service.registerEntries(Number(req.user.sub), storeId, dto);
  }

  @Patch('warehouses/:id')
  @ApiOperation({ summary: 'Renombrar o desactivar un almacén' })
  updateWarehouse(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveWarehouseDto,
  ) {
    return this.service.updateWarehouse(Number(req.user.sub), id, dto);
  }

  @Delete('warehouses/:id')
  @ApiOperation({ summary: 'Eliminar un almacén vacío (no el Principal)' })
  deleteWarehouse(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.deleteWarehouse(Number(req.user.sub), id);
  }

  @Get('items/:itemId')
  @ApiOperation({
    summary:
      'Inventario de un producto: tallas/colores, almacenes y existencias',
  })
  item(
    @Req() req: AuthedRequest,
    @Param('itemId', ParseIntPipe) itemId: number,
  ) {
    return this.service.itemInventory(Number(req.user.sub), itemId);
  }

  @Put('items/:itemId/variants')
  @ApiOperation({
    summary: 'Tallas y colores del producto (arma todas las combinaciones)',
  })
  variants(
    @Req() req: AuthedRequest,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: SaveVariantsDto,
  ) {
    return this.service.saveVariants(Number(req.user.sub), itemId, dto);
  }

  @Patch('variants/:id')
  @ApiOperation({
    summary: 'Precio propio, SKU o activar/desactivar una talla/color',
  })
  variant(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateVariantDto,
  ) {
    return this.service.updateVariant(Number(req.user.sub), id, dto);
  }

  @Patch('items/:itemId/settings')
  @ApiOperation({
    summary: 'Aviso de pocas piezas y permitir vender sin existencia',
  })
  settings(
    @Req() req: AuthedRequest,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: InventorySettingsDto,
  ) {
    return this.service.saveSettings(Number(req.user.sub), itemId, dto);
  }

  @Post('items/:itemId/movements')
  @ApiOperation({
    summary:
      'Entrada, venta (descuenta), ajuste (conteo), devolución o traspaso',
  })
  move(
    @Req() req: AuthedRequest,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: CreateMovementDto,
  ) {
    return this.service.createMovement(Number(req.user.sub), itemId, dto);
  }

  @Get('items/:itemId/movements')
  @ApiOperation({ summary: 'Historial de movimientos del producto' })
  movements(
    @Req() req: AuthedRequest,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Query() q: MovementsQueryDto,
  ) {
    return this.service.listMovements(
      Number(req.user.sub),
      itemId,
      q.page ?? 1,
    );
  }
}
