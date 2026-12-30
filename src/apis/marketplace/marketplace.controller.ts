import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { MarketplaceService } from './marketplace.service';
import {
  MarketplaceItemsDto,
  MarketplaceQueryDto,
} from './dto/marketplace.dto';

/** Marketplace de la app de clientes: público y de solo lectura. */
@ApiTags('marketplace')
@Controller('marketplace')
export class MarketplaceController {
  constructor(private readonly service: MarketplaceService) {}

  @Post('stores')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Tiendas y vendedores (una tarjeta por tienda, con su sucursal más cercana), paginado de 10',
  })
  stores(@Body() dto: MarketplaceQueryDto) {
    return this.service.stores(dto);
  }

  @Post('items')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Artículos de tiendas y vendedores en la zona, o de una tienda/sucursal/vendedor, paginado de 10',
  })
  items(@Body() dto: MarketplaceItemsDto) {
    return this.service.items(dto);
  }

  @Get('stores/:companyId/categories')
  @ApiOperation({
    summary: 'Categorías de la tienda con productos visibles (chips)',
  })
  storeCategories(@Param('companyId', ParseIntPipe) companyId: number) {
    return this.service.storeCategories(companyId);
  }

  @Get('stores/:companyId')
  @ApiOperation({
    summary: 'Página pública de una tienda con sus sucursales y horarios',
  })
  store(@Param('companyId', ParseIntPipe) companyId: number) {
    return this.service.storeDetail(companyId);
  }

  @Get('sellers/:userId')
  @ApiOperation({
    summary: 'Vendedor sin tienda (persona con artículos sueltos)',
  })
  seller(@Param('userId', ParseIntPipe) userId: number) {
    return this.service.sellerDetail(userId);
  }
}
