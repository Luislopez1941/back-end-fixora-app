import {
  Body,
  Delete,
  Query,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { MyStoresService } from './my-stores.service';
import {
  CreateStoreCategoryDto,
  DeleteCategoryDto,
  DeleteStoreDto,
  ItemPlacementDto,
  UpdateStoreCategoryDto,
  MyItemsQueryDto,
  SaveBranchDto,
  SaveStoreDto,
} from './dto/my-stores.dto';

type AuthedRequest = { user: { sub: number | string } };

/** "Mis tiendas" del profesional autenticado (app de profesionales). Siempre sobre el usuario del token. */
@ApiTags('my-stores')
@ApiBearerAuth()
@UseGuards(AppJwtGuard)
@Controller('my-stores')
export class MyStoresController {
  constructor(private readonly service: MyStoresService) {}

  @Get()
  @ApiOperation({
    summary:
      'Mis tiendas (con conteo de sucursales y artículos) y artículos sin tienda',
  })
  list(@Req() req: AuthedRequest) {
    return this.service.list(Number(req.user.sub));
  }

  @Post()
  @ApiOperation({
    summary:
      'Crear tienda (la primera recibe los artículos que no tenían tienda)',
  })
  create(@Req() req: AuthedRequest, @Body() dto: SaveStoreDto) {
    return this.service.create(Number(req.user.sub), dto);
  }

  @Patch('items/:itemId/placement')
  @ApiOperation({
    summary:
      'Asignar un artículo a una tienda y, opcionalmente, a una sola sucursal',
  })
  placeItem(
    @Req() req: AuthedRequest,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: ItemPlacementDto,
  ) {
    return this.service.placeItem(Number(req.user.sub), itemId, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Detalle de una de mis tiendas con sus sucursales y horarios',
  })
  detail(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.service.detail(Number(req.user.sub), id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Editar tienda (nombre, descripción, logo, activa)',
  })
  update(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveStoreDto,
  ) {
    return this.service.update(Number(req.user.sub), id, dto);
  }

  @Get(':id/delete-preview')
  @ApiOperation({
    summary:
      'Qué se borraría al eliminar la tienda y si se puede (sin historial de ventas)',
  })
  deletePreview(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.deletePreview(Number(req.user.sub), id);
  }

  @Delete(':id')
  @ApiOperation({
    summary:
      'Eliminar la tienda y todo lo suyo (pide escribir su nombre en confirm_name)',
  })
  deleteStore(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DeleteStoreDto,
  ) {
    return this.service.deleteStore(Number(req.user.sub), id, dto);
  }

  @Get(':id/items')
  @ApiOperation({
    summary:
      'Productos de una de mis tiendas (incluidos los ocultos), con búsqueda y paginación',
  })
  listItems(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Query() dto: MyItemsQueryDto,
  ) {
    return this.service.listItems(Number(req.user.sub), id, dto);
  }

  @Get(':id/categories')
  @ApiOperation({
    summary: 'Categorías y subcategorías de productos de una de mis tiendas',
  })
  listCategories(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.listCategories(Number(req.user.sub), id);
  }

  @Post(':id/categories')
  @ApiOperation({
    summary:
      'Crear categoría (o subcategoría con parent_id) de productos de la tienda',
  })
  createCategory(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateStoreCategoryDto,
  ) {
    return this.service.createCategory(Number(req.user.sub), id, dto);
  }

  @Patch(':id/categories/:categoryId')
  @ApiOperation({ summary: 'Renombrar u ocultar una categoría de la tienda' })
  updateCategory(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('categoryId', ParseIntPipe) categoryId: number,
    @Body() dto: UpdateStoreCategoryDto,
  ) {
    return this.service.updateCategory(
      Number(req.user.sub),
      id,
      categoryId,
      dto,
    );
  }

  @Delete(':id/categories/:categoryId')
  @ApiOperation({
    summary:
      'Eliminar categoría: productos sin categoría o movidos a otra; subcategorías eliminadas o subidas a principales',
  })
  deleteCategory(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('categoryId', ParseIntPipe) categoryId: number,
    @Body() dto: DeleteCategoryDto,
  ) {
    return this.service.deleteCategory(
      Number(req.user.sub),
      id,
      categoryId,
      dto,
    );
  }

  @Post(':id/adopt-loose-items')
  @ApiOperation({
    summary: 'Pasar a esta tienda mis artículos que no tienen tienda',
  })
  adoptLooseItems(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.adoptLooseItems(Number(req.user.sub), id);
  }

  @Post(':id/branches')
  @ApiOperation({
    summary: 'Crear sucursal (dirección, mapa, teléfono, horario, principal)',
  })
  createBranch(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveBranchDto,
  ) {
    return this.service.createBranch(Number(req.user.sub), id, dto);
  }

  @Patch(':id/branches/:branchId')
  @ApiOperation({
    summary: 'Editar sucursal (o desactivarla con is_active: false)',
  })
  updateBranch(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('branchId', ParseIntPipe) branchId: number,
    @Body() dto: SaveBranchDto,
  ) {
    return this.service.updateBranch(Number(req.user.sub), id, branchId, dto);
  }
}
