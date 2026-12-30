import {
  Body,
  Controller,
  Delete,
  Param,
  ParseIntPipe,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { MyStoresService } from './my-stores.service';
import { DeleteCategoryDto } from './dto/my-stores.dto';

type AuthedRequest = { user: { sub: number | string } };

/** Categorías de servicios de la persona (Mis servicios). Siempre sobre el usuario del token. */
@ApiTags('my-categories')
@ApiBearerAuth()
@UseGuards(AppJwtGuard)
@Controller('my-categories')
export class MyCategoriesController {
  constructor(private readonly service: MyStoresService) {}

  @Delete(':categoryId')
  @ApiOperation({
    summary:
      'Eliminar una categoría de servicios: servicios sin categoría o movidos; subcategorías eliminadas o subidas',
  })
  remove(
    @Req() req: AuthedRequest,
    @Param('categoryId', ParseIntPipe) categoryId: number,
    @Body() dto: DeleteCategoryDto,
  ) {
    return this.service.deleteServiceCategory(
      Number(req.user.sub),
      categoryId,
      dto,
    );
  }
}
