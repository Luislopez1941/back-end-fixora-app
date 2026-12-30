import { Body, Controller, Delete, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ErpIntegrationService } from './erp-integration.service';
import { AppJwtGuard } from './app-jwt.guard';
import { ConnectErpDto } from './dto/connect-erp.dto';

@ApiTags('erp-integration')
@ApiBearerAuth()
@UseGuards(AppJwtGuard)
@Controller('erp-integration')
export class ErpIntegrationController {
  constructor(private readonly erpIntegrationService: ErpIntegrationService) {}

  @Post('connect')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Vincular la cuenta con una empresa de Fixora ERP',
    description:
      'Valida el correo y contraseña del ERP. Si el usuario tiene varias empresas y no manda erpCompanyId, responde status "choose_company" con la lista.',
  })
  @ApiResponse({ status: 200, description: 'success | choose_company' })
  connect(@Req() req: any, @Body() dto: ConnectErpDto) {
    return this.erpIntegrationService.connect(Number(req.user.sub), dto);
  }

  @Get('connection')
  @ApiOperation({ summary: 'Vínculo actual con Fixora ERP (null si no hay)' })
  getConnection(@Req() req: any) {
    return this.erpIntegrationService.getConnection(Number(req.user.sub));
  }

  @Delete('connection')
  @ApiOperation({ summary: 'Desvincular de Fixora ERP (lo ya sincronizado se queda)' })
  disconnect(@Req() req: any) {
    return this.erpIntegrationService.disconnect(Number(req.user.sub));
  }

  @Post('sync')
  @HttpCode(200)
  @ApiOperation({ summary: 'Traer del ERP las categorías y productos publicados en la app' })
  @ApiResponse({ status: 200, description: 'Resultado: creados, actualizados y desactivados' })
  sync(@Req() req: any) {
    return this.erpIntegrationService.syncForUser(Number(req.user.sub));
  }
}
