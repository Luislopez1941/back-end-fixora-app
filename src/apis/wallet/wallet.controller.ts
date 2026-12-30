import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { WalletService } from './wallet.service';

/**
 * Monedero del usuario autenticado (cada quien solo ve el suyo: el id sale del token). Fase 1: solo consulta;
 * no hay endpoints de recarga, pago ni retiro. Los bonos de admin se acreditan con scripts/wallet-credit.js.
 */
@ApiTags('wallet')
@ApiBearerAuth()
@UseGuards(AppJwtGuard)
@Controller('wallet')
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Get('me')
  @ApiOperation({ summary: 'Saldo del monedero, reglas y progreso' })
  getMine(@Req() req: any) {
    return this.walletService.getSummary(Number(req.user.sub));
  }

  @Get('me/transactions')
  @ApiOperation({ summary: 'Movimientos del monedero (paginado)' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'kind', required: false, enum: ['bonus', 'reward', 'refund', 'admin_adjustment', 'spend', 'expiration'] })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  getTransactions(
    @Req() req: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('kind') kind?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.walletService.listTransactions(Number(req.user.sub), { page: Number(page), limit: Number(limit), kind, from, to });
  }
}
