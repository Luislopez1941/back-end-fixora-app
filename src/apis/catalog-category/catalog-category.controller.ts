import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiQuery, ApiTags, ApiOkResponse } from '@nestjs/swagger';
import { CatalogCategoryService } from './catalog-category.service';
import { CreateCatalogCategoryDto } from './dto/create-catalog-category.dto';
import { GetCategoriesServedDto } from './dto/get-categories-served.dto';
import { UpdateCatalogCategoryDto } from './dto/update-catalog-category.dto';
import { CreateCategoryChildrenDto } from './dto/create-category-children.dto';
import { GetCategoriesByUserDto } from './dto/get-categories-by-user.dto';

const catalogCategorySchema = {
  type: 'object',
  properties: {
    id: { type: 'integer', example: 1 },
    user_id: { type: 'integer', nullable: true, example: 2 },
    company_id: { type: 'integer', nullable: true, example: 2 },
    branch_id: { type: 'integer', nullable: true },
    name: { type: 'string', example: 'Electricidad' },
    slug: { type: 'string', example: 'electricidad' },
    description: { type: 'string', nullable: true },
    image_url: { type: 'string', nullable: true },
    parent_id: { type: 'integer', nullable: true },
    level: { type: 'integer', example: 0 },
    sort_order: { type: 'integer', example: 0 },
    is_active: { type: 'boolean', example: true },
    created_at: { type: 'string', format: 'date-time' },
    updated_at: { type: 'string', format: 'date-time' },
  },
};

@ApiTags('Catálogo — Categorías')
@Controller('catalog-category')
export class CatalogCategoryController {
  constructor(
    private readonly catalogCategoryService: CatalogCategoryService,
  ) {}

  @Post('create')
  @ApiOperation({
    summary: 'Crear categoría',
    description:
      '`POST /catalog-category/create`. Cuerpo: `CreateCatalogCategoryDto`. Persiste en `catalog_categories`.',
  })
  @ApiBody({ type: CreateCatalogCategoryDto })
  @ApiResponse({
    status: 201,
    description: 'Categoría creada',
    schema: catalogCategorySchema,
  })
  @ApiResponse({
    status: 400,
    description: 'Validación fallida o parent_id inválido',
  })
  @ApiResponse({ status: 409, description: 'Slug duplicado' })
  create(
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    createCatalogCategoryDto: CreateCatalogCategoryDto,
  ) {
    console.log('DEBUG: Llegó al endpoint POST /catalog-category/create', createCatalogCategoryDto);
    return this.catalogCategoryService.create(createCatalogCategoryDto);
  }

  @Post('create-children')
  @ApiOperation({
    summary: 'Crear varios hijos de una categoría',
    description:
      'Crea múltiples categorías hijas bajo un mismo `parent_id` en una sola petición.',
  })
  @ApiBody({ type: CreateCategoryChildrenDto })
  @ApiResponse({ status: 201, description: 'Hijos creados exitosamente' })
  @ApiResponse({
    status: 400,
    description: 'parent_id inválido o payload incorrecto',
  })
  @ApiResponse({
    status: 409,
    description: 'Slug duplicado en alguno de los hijos',
  })
  createChildren(
    @Body(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    body: CreateCategoryChildrenDto,
  ) {
    return this.catalogCategoryService.createChildren(body);
  }

  @Post('get-categories-served')
  @ApiOperation({
    summary: 'getCategoriesServed — buscar categorías por empresa y/o sucursal',
    description:
      '`POST /catalog-category/get-categories-served`. ' +
      'JSON: al menos uno de `company_id` o `branch_id`; opcional `search` (nombre, contiene, case-insensitive); `limit` (defecto 15). ' +
      'Si envías ambos, `branch_id` debe ser sucursal de `company_id`; el resultado es el ámbito sucursal. ' +
      'Solo empresa: mismas reglas que `get-by-company`. Solo sucursal: categorías con esa sucursal o ítems de esa sucursal.',
  })
  @ApiBody({ type: GetCategoriesServedDto })
  @ApiResponse({
    status: 200,
    description: '{ status, message, data[], meta }',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        message: { type: 'string' },
        data: { type: 'array', items: catalogCategorySchema },
        meta: {
          type: 'object',
          properties: {
            scope: { type: 'string', enum: ['company', 'branch'] },
            branch_id: { type: 'integer', nullable: true },
            company_id: { type: 'integer', nullable: true },
            limit: { type: 'integer' },
            search: { type: 'string', nullable: true },
            count: { type: 'integer' },
          },
        },
      },
    },
  })
  getCategoriesServed(
    @Body(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    body: GetCategoriesServedDto,
  ) {
    return this.catalogCategoryService.getCategoriesServed(body);
  }

  @Get('get-by-user/:userId')
  @ApiOperation({
    summary: 'Listar categorías por usuario con paginación',
    description:
      '`GET /catalog-category/get-by-user/:userId?page=1`. Filas con `user_id` = userId y `is_active: true`. Paginación fija de 10 en 10.',
  })
  @ApiParam({ name: 'userId', type: 'integer', example: 2 })
  @ApiQuery({ name: 'page', required: false, type: 'integer', example: 1, description: 'Número de página (default: 1)' })
  @ApiResponse({
    status: 200,
    description: 'Lista de categorías del usuario con paginación',
    schema: {
      type: 'object',
      properties: {
        data: { type: 'array', items: catalogCategorySchema },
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
  findByUserId(
    @Param('userId', ParseIntPipe) userId: number,
    @Query('page', new ParseIntPipe({ optional: true })) page: number = 1,
  ) {
    console.log('DEBUG: Llegó al endpoint GET /catalog-category/get-by-user/:userId', { userId, page });
    return this.catalogCategoryService.findByUserId(userId, page);
  }

/////////////////////////////////////////// users  ////////////////////////////////////////////////

@Get('get-categories-level-0/:userId')
@ApiOperation({
  summary: 'Categorías level 0 (globales + del usuario)',
  description:
    '`GET /catalog-category/get-categories-level-0/:userId`. ' +
    'Retorna categorías globales level 0 + categorías del usuario level 0.',
})
@ApiParam({ name: 'userId', type: 'integer', example: 1 })
@ApiOkResponse({
  description: 'Categorías level 0',
  schema: {
    type: 'array',
    items: catalogCategorySchema,
  },
})
async getCategoriesLevel0(@Param('userId', ParseIntPipe) userId: number) {
  return this.catalogCategoryService.getCategoriesLevel0(userId);
}

@Get('get-categories-options-level-0/:userId')
@ApiOperation({
  summary: 'Opciones de categorías level 0 (simplificado)',
  description:
    '`GET /catalog-category/get-categories-options-level-0/:userId`. ' +
    'Retorna solo id, name e is_global de categorías level 0 (globales + del usuario).',
})
@ApiParam({ name: 'userId', type: 'integer', example: 1 })
@ApiOkResponse({
  description: 'Opciones de categorías level 0',
  schema: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'integer' },
        name: { type: 'string' },
        is_global: { type: 'boolean' },
      },
    },
  },
})
async getCategoriesOptionsLevel0(@Param('userId', ParseIntPipe) userId: number) {
  return this.catalogCategoryService.getCategoriesOptionsLevel0(userId);
}

@Get('get-catagories-level/:categoryId/:userId')
@ApiOperation({
  summary: 'Categorías hijas de categoryId (cualquier nivel)',
  description:
    '`GET /catalog-category/get-catagories-level/:categoryId/:userId`. ' +
    'Retorna categorías hijas de la categoryId especificada (globales + del usuario), sin filtrar por nivel.',
})
@ApiParam({ name: 'categoryId', type: 'integer', example: 1 })
@ApiParam({ name: 'userId', type: 'integer', example: 1 })
@ApiOkResponse({
  description: 'Categorías hijas',
  schema: {
    type: 'array',
    items: catalogCategorySchema,
  },
})
async getCategoriesLevel1(
  @Param('categoryId', ParseIntPipe) categoryId: number,
  @Param('userId', ParseIntPipe) userId: number,
) {
  return this.catalogCategoryService.getCategoriesLevel1(categoryId, userId);
}

@Get('get-category-global-by-user/:userId')
@ApiOperation({
  summary: 'Categorías globales + del usuario (legacy endpoint)',
  description:
    '`GET /catalog-category/get-category-global-by-user/:userId`. ' +
    'Alias para `get-category-global/:userId`.',
})
@ApiParam({ name: 'userId', type: 'integer', example: 1 })
@ApiOkResponse({
  description: 'Categorías globales y del usuario',
  schema: {
    type: 'object',
    properties: {
      global: { type: 'array', items: catalogCategorySchema },
      user: { type: 'array', items: catalogCategorySchema },
      all: { type: 'array', items: catalogCategorySchema },
    },
  },
})
async getCategoriesGlobalByUser(@Param('userId', ParseIntPipe) userId: number) {
  return this.catalogCategoryService.getCategoriesByUser({ user_id: userId });
}





  @Get('get-options-by-user/:categoryId/:userId')
  @ApiOperation({
    summary: 'Opciones de categorías hijas por categoryId y userId',
    description:
      '`GET /catalog-category/get-options-by-user/:categoryId/:userId`. ' +
      'Retorna categorías hijas de la categoryId especificada que estén activas y pertenezcan al usuario.',
  })
  @ApiParam({ name: 'categoryId', type: 'integer', example: 1 })
  @ApiParam({ name: 'userId', type: 'integer', example: 1 })
  @ApiOkResponse({
    description: 'Opciones de categorías filtradas',
    schema: {
      type: 'array',
      items: catalogCategorySchema,
    },
  })
  async getOptionsByUser(
    @Param('categoryId', ParseIntPipe) categoryId: number,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.catalogCategoryService.getOptionsByUser(categoryId, userId);
  }




  @Get('get-catagories/:categoryId/:userId')
  @ApiOperation({
    summary: 'Listar categorías activas (globales)',
    description:
      '`GET /catalog-category`. Filas con `is_active: true` sin filtrar por usuario/empresa/sucursal.',
  })
  @ApiResponse({
    status: 200,
    description: 'Lista de categorías',
    schema: { type: 'array', items: catalogCategorySchema },
  })
  findAll() {
    return this.catalogCategoryService.findAll();
  }



  @Get('get-by-company/:companyId')
  @ApiOperation({
    summary: 'Categorías de catálogo por empresa',
    description:
      '`GET /catalog-category/get-by-company/:companyId`. ' +
      'Incluye: categorías con `company_id` = empresa; sucursales de esa empresa (`branch_id`); ' +
      'categorías del dueño con `user_id` = `owner_user_id` y sin `company_id`/`branch_id`; ' +
      'y categorías usadas en `catalog_items` de esa empresa. ' +
      'Solo ítems por empresa (sin deduplicar otra lógica): `GET .../for-company/:companyId`.',
  })
  @ApiParam({ name: 'companyId', type: 'integer', example: 2 })
  @ApiResponse({
    status: 200,
    description: '{ status, message, data[] }',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', example: 'success' },
        message: { type: 'string' },
        data: { type: 'array', items: catalogCategorySchema },
      },
    },
  })
  findByCompanyId(@Param('companyId', ParseIntPipe) companyId: number) {
    return this.catalogCategoryService.findByCompanyId(companyId);
  }
  @Get('for-owner/:userId')
  @ApiOperation({
    summary: 'Categorías usadas en el catálogo de un usuario',
    description:
      '`GET /catalog-category/for-owner/:userId`. ' +
      'Devuelve categorías distintas que aparecen en `catalog_items` con ese `user_id` (dueño del ítem). ' +
      'Para empresa/sucursal también existen `GET .../for-company/:companyId` y `GET .../for-branch/:branchId`.',
  })
  @ApiParam({ name: 'userId', type: 'integer', example: 12 })
  @ApiResponse({
    status: 200,
    description: 'Categorías que ese dueño usa en su catálogo',
    schema: { type: 'array', items: catalogCategorySchema },
  })
  findForCatalogOwner(@Param('userId', ParseIntPipe) userId: number) {
    return this.catalogCategoryService.findForCatalogOwner(userId);
  }

  @Get('for-company/:companyId')
  @ApiOperation({
    summary: 'Categorías usadas en el catálogo de una empresa',
    description:
      '`GET /catalog-category/for-company/:companyId`. Ítems con `company_id` igual al parámetro (activos).',
  })
  @ApiParam({ name: 'companyId', type: 'integer', example: 3 })
  @ApiResponse({
    status: 200,
    description: 'Categorías usadas en el catálogo de esa empresa',
    schema: { type: 'array', items: catalogCategorySchema },
  })
  findForCompany(@Param('companyId', ParseIntPipe) companyId: number) {
    return this.catalogCategoryService.findForCompany(companyId);
  }

  @Get('for-branch/:branchId')
  @ApiOperation({
    summary: 'Categorías usadas en el catálogo de una sucursal',
    description:
      '`GET /catalog-category/for-branch/:branchId`. Ítems con `branch_id` igual al parámetro (activos).',
  })
  @ApiParam({ name: 'branchId', type: 'integer', example: 7 })
  @ApiResponse({
    status: 200,
    description: 'Categorías usadas en el catálogo de esa sucursal',
    schema: { type: 'array', items: catalogCategorySchema },
  })
  findForBranch(@Param('branchId', ParseIntPipe) branchId: number) {
    return this.catalogCategoryService.findForBranch(branchId);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obtener categoría por ID',
    description: '`GET /catalog-category/:id`',
  })
  @ApiParam({ name: 'id', type: 'integer', example: 1 })
  @ApiResponse({
    status: 200,
    description: 'Categoría encontrada',
    schema: catalogCategorySchema,
  })
  @ApiResponse({ status: 404, description: 'No encontrada' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.catalogCategoryService.findOne(id);
  }

  @Patch('update/:id')
  @ApiOperation({
    summary: 'Actualizar categoría',
    description:
      '`PATCH /catalog-category/update/:id` con `UpdateCatalogCategoryDto` (campos opcionales).',
  })
  @ApiParam({ name: 'id', type: 'integer', example: 1 })
  @ApiBody({ type: UpdateCatalogCategoryDto })
  @ApiResponse({
    status: 200,
    description: 'Categoría actualizada',
    schema: catalogCategorySchema,
  })
  @ApiResponse({ status: 400, description: 'Validación fallida' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    updateCatalogCategoryDto: UpdateCatalogCategoryDto,
  ) {
    return this.catalogCategoryService.update(id, updateCatalogCategoryDto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar categoría',
    description: '`DELETE /catalog-category/:id`',
  })
  @ApiParam({ name: 'id', type: 'integer', example: 1 })
  @ApiResponse({ status: 200, description: 'Eliminada' })
  @ApiResponse({ status: 404, description: 'No encontrada' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.catalogCategoryService.remove(id);
  }
}
