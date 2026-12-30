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
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import {
  CreateCouponDto,
  CreatePromotionDto,
  DiscountSettingsDto,
  UpdateCouponDto,
  UpdatePromotionDto,
  ValidateCouponDto,
} from './dto/promotion.dto';
import { PromotionsService } from './promotions.service';

/** Promociones y cupones. "mine" = del profesional autenticado (solo ve y edita lo suyo). */
@ApiTags('promotions')
@Controller('promotions')
export class PromotionsController {
  constructor(private readonly service: PromotionsService) {}

  // Públicos (app de clientes)
  @Get('active')
  @ApiOperation({
    summary:
      'Promociones vigentes de varios profesionales (?owners=1,2,3), en una sola petición',
  })
  activeFor(@Query('owners') owners?: string) {
    return this.service.listActivePromotionsFor(
      String(owners ?? '')
        .split(',')
        .map(Number),
    );
  }

  @Get('professional/:professionalId/active')
  @ApiOperation({ summary: 'Promociones vigentes de un profesional' })
  active(@Param('professionalId', ParseIntPipe) professionalId: number) {
    return this.service.listActivePromotions(professionalId);
  }

  @Post('coupons/validate')
  @ApiOperation({ summary: 'Valida un cupón para un servicio (no lo aplica)' })
  validate(@Body() dto: ValidateCouponDto) {
    return this.service.validateCoupon(
      dto.professional_id,
      dto.code,
      dto.catalog_item_id,
      dto.client_id,
    );
  }

  // Reglas de combinación del profesional
  @Get('settings/mine')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reglas de descuentos (combinaciones y tope)' })
  async getSettings(@Req() req: any) {
    return {
      status: 'success',
      data: await this.service.getDiscountSettings(Number(req.user.sub)),
    };
  }

  @Patch('settings/mine')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  saveSettings(@Req() req: any, @Body() dto: DiscountSettingsDto) {
    return this.service.saveDiscountSettings(Number(req.user.sub), dto);
  }

  // Del profesional
  @Get('mine')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  listMine(@Req() req: any) {
    return this.service.listMyPromotions(Number(req.user.sub));
  }

  @Post('mine')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  create(@Req() req: any, @Body() dto: CreatePromotionDto) {
    return this.service.createPromotion(Number(req.user.sub), dto);
  }

  @Patch('mine/:id')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  update(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePromotionDto,
  ) {
    return this.service.updatePromotion(Number(req.user.sub), id, dto);
  }

  @Delete('mine/:id')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  remove(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.deletePromotion(Number(req.user.sub), id);
  }

  @Get('coupons/mine')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  listCoupons(@Req() req: any) {
    return this.service.listMyCoupons(Number(req.user.sub));
  }

  @Post('coupons/mine')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  createCoupon(@Req() req: any, @Body() dto: CreateCouponDto) {
    return this.service.createCoupon(Number(req.user.sub), dto);
  }

  @Patch('coupons/mine/:id')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  updateCoupon(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCouponDto,
  ) {
    return this.service.updateCoupon(Number(req.user.sub), id, dto);
  }

  @Delete('coupons/mine/:id')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  removeCoupon(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.deleteCoupon(Number(req.user.sub), id);
  }

  @Get('coupons/mine/:id/redemptions')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  redemptions(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.listRedemptions(Number(req.user.sub), id);
  }
}
