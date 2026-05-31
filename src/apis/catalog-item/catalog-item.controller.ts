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
  ValidationPipe,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CatalogItemService } from './catalog-item.service';
import { CreateCatalogItemDto } from './dto/create-catalog-item.dto';
import { GetCatalogItemsFilterDto } from './dto/get-catalog-items-filter.dto';
import { UpdateCatalogItemDto } from './dto/update-catalog-item.dto';
import { GetItemsByUserDto } from './dto/get-items-by-user.dto';
import { SearchItemsDto } from './dto/search-items.dto';

@ApiTags('Catálogo — Ítems')
@Controller('catalog-item')
export class CatalogItemController {
  constructor(private readonly catalogItemService: CatalogItemService) {}

  @Post('create')
  @ApiOperation({
    summary: 'Crear ítem de catálogo',
    description:
      '`POST /catalog-item/create`. Imágenes opcionales en base64 (`main_image_base64`, `gallery_images_base64`); se suben al bucket Supabase `catalog-item-images` (mismo formato data-URL que la foto de perfil).',
  })
  @ApiBody({ type: CreateCatalogItemDto })
  create(
    @Body(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    createCatalogItemDto: CreateCatalogItemDto,
  ) {
    return this.catalogItemService.create(createCatalogItemDto);
  }

  @Post('search-items')
  @ApiOperation({
    summary: 'Buscar ítems por usuario, categoría y nombre',
    description:
      '`POST /catalog-item/search-items`. Recibe user_id, category_id (0 = todas las categorías), name (opcional para filtrar por nombre) y page (opcional, default 1). Paginación fija de 10 en 10.',
  })
  @ApiBody({ type: SearchItemsDto })
  @ApiResponse({
    status: 200,
    description: 'Items encontrados con paginación',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        message: { type: 'string' },
        data: { type: 'array' },
        pagination: {
          type: 'object',
          properties: {
            page: { type: 'integer' },
            limit: { type: 'integer' },
            total: { type: 'integer' },
            totalPages: { type: 'integer' },
          },
        },
      },
    },
  })
  searchItems(@Body() searchItemsDto: SearchItemsDto) {
    return this.catalogItemService.searchItemsByUser(searchItemsDto);
  }

  @Post('get-articles-by-company/:companyId')
  @ApiOperation({
    summary: 'Artículos por empresa (POST, paginado)',
    description:
      '`POST /catalog-item/get-articles-by-company/:companyId`. Filtra ítems `article` activos por empresa. Body opcional: `search`, `page`, `pageSize`.',
  })
  @ApiBody({ type: GetCatalogItemsFilterDto })
  getArticlesByCompany(
    @Param('companyId', ParseIntPipe) companyId: number,
    @Body(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    filter: GetCatalogItemsFilterDto,
  ) {
    return this.catalogItemService.getArticlesByCompany(companyId, filter);
  }

  @Post('get-serices-by-branch/:branchId')
  @ApiOperation({
    summary: 'Servicios por sucursal (POST, paginado)',
    description:
      '`POST /catalog-item/get-serices-by-branch/:branchId`. Filtra ítems `service` activos por sucursal. Body opcional: `search`, `page`, `pageSize`.',
  })
  @ApiBody({ type: GetCatalogItemsFilterDto })
  getServicesByBranch(
    @Param('branchId', ParseIntPipe) branchId: number,
    @Body(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    filter: GetCatalogItemsFilterDto,
  ) {
    return this.catalogItemService.getServicesByBranch(branchId, filter);
  }

  @Get('get-items-by-category/:categoryId')
  getItemsByCategory(@Param('categoryId', ParseIntPipe) categoryId: number) {
    return this.catalogItemService.getItemsbyCategoryId(categoryId);
  }

  @Post('get-items-by-user')
  @ApiOperation({
    summary: 'Obtener items por usuario con filtros y paginación',
    description:
      '`POST /catalog-item/get-items-by-user`. Recibe user_id, category_id (opcional) y page (opcional, default 1). Paginación fija de 10 en 10.',
  })
  @ApiBody({ type: GetItemsByUserDto })
  @ApiResponse({
    status: 200,
    description: 'Items del usuario filtrados con paginación',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        message: { type: 'string' },
        data: { type: 'array' },
        pagination: {
          type: 'object',
          properties: {
            page: { type: 'integer' },
            limit: { type: 'integer' },
            total: { type: 'integer' },
            totalPages: { type: 'integer' },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Validación fallida',
  })
  getItemsByUser(@Body() getItemsByUserDto: GetItemsByUserDto) {
    return this.catalogItemService.getItemsByUserId(getItemsByUserDto);
  }

  @Patch('update/:id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateCatalogItemDto: UpdateCatalogItemDto,
  ) {
    return this.catalogItemService.update(id, updateCatalogItemDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.catalogItemService.remove(+id);
  }
}
