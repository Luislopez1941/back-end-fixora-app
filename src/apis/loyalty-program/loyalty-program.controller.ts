import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  ParseIntPipe,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { LoyaltyEngineService } from './loyalty-engine.service';
import { LoyaltyConfigDto } from './dto/loyalty-config.dto';
import { LoyaltyProgramService } from './loyalty-program.service';
import { CreateLoyaltyProgramDto } from './dto/create-loyalty-program.dto';
import { UpdateLoyaltyProgramDto } from './dto/update-loyalty-program.dto';

@ApiTags('Programa de Fidelidad')
@Controller('loyalty-program')
export class LoyaltyProgramController {
  constructor(
    private readonly loyaltyProgramService: LoyaltyProgramService,
    private readonly loyaltyEngine: LoyaltyEngineService,
  ) {}

  @Get('config/mine')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Configuración de fidelidad del profesional (visitas o puntos, premios y vigencia)' })
  async getMyConfig(@Req() req: any) {
    return { status: 'success', data: await this.loyaltyEngine.getConfig(Number(req.user.sub)) };
  }

  @Patch('config/mine')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  saveMyConfig(@Req() req: any, @Body() dto: LoyaltyConfigDto) {
    return this.loyaltyEngine.saveConfig(Number(req.user.sub), dto);
  }

  @Get('points/professional/:professionalId')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Puntos del cliente autenticado con un profesional (vence lo que corresponda)' })
  myPoints(@Req() req: any, @Param('professionalId', ParseIntPipe) professionalId: number) {
    return this.loyaltyEngine.getClientPoints(Number(req.user.sub), professionalId);
  }

  @Post('upsert')
  @ApiOperation({
    summary: 'Crear o actualizar programa de fidelidad',
    description:
      'Crea el programa de fidelidad del profesional o lo actualiza si ya existe (un programa por profesional)',
  })
  @ApiBody({ type: CreateLoyaltyProgramDto })
  @ApiResponse({ status: 201, description: 'Programa guardado exitosamente' })
  @ApiResponse({ status: 404, description: 'Profesional no encontrado' })
  upsert(@Body() dto: CreateLoyaltyProgramDto) {
    return this.loyaltyProgramService.upsertByProfessional(dto);
  }

  @Get('professional/:professionalId')
  @ApiOperation({
    summary: 'Obtener programa de fidelidad del profesional',
    description:
      'Devuelve el programa de fidelidad del profesional o null si no lo ha configurado',
  })
  @ApiParam({
    name: 'professionalId',
    description: 'ID del profesional',
    type: Number,
    example: 1,
  })
  @ApiResponse({ status: 200, description: 'Programa obtenido exitosamente' })
  findByProfessional(@Param('professionalId') professionalId: string) {
    return this.loyaltyProgramService.findByProfessional(+professionalId);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Actualizar programa de fidelidad',
    description: 'Actualiza un programa de fidelidad existente por su ID',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del programa de fidelidad',
    type: Number,
    example: 1,
  })
  @ApiBody({ type: UpdateLoyaltyProgramDto })
  @ApiResponse({ status: 200, description: 'Programa actualizado exitosamente' })
  @ApiResponse({ status: 404, description: 'Programa no encontrado' })
  update(@Param('id') id: string, @Body() dto: UpdateLoyaltyProgramDto) {
    return this.loyaltyProgramService.update(+id, dto);
  }

  @Get('progress/client/:clientId')
  @ApiOperation({
    summary: 'Progreso de fidelidad del cliente',
    description:
      'Devuelve el progreso del cliente en todos los programas de fidelidad activos',
  })
  @ApiParam({
    name: 'clientId',
    description: 'ID del cliente',
    type: Number,
    example: 2,
  })
  @ApiResponse({ status: 200, description: 'Progreso obtenido exitosamente' })
  getProgressByClient(@Param('clientId') clientId: string) {
    return this.loyaltyProgramService.getProgressByClient(+clientId);
  }

  @Get('progress/client/:clientId/professional/:professionalId')
  @ApiOperation({
    summary: 'Progreso de fidelidad del cliente con un profesional',
    description:
      'Devuelve el progreso del cliente en el programa de fidelidad de un profesional específico',
  })
  @ApiParam({
    name: 'clientId',
    description: 'ID del cliente',
    type: Number,
    example: 2,
  })
  @ApiParam({
    name: 'professionalId',
    description: 'ID del profesional',
    type: Number,
    example: 1,
  })
  @ApiResponse({ status: 200, description: 'Progreso obtenido exitosamente' })
  getProgressByClientAndProfessional(
    @Param('clientId') clientId: string,
    @Param('professionalId') professionalId: string,
  ) {
    return this.loyaltyProgramService.getProgressByClientAndProfessional(
      +clientId,
      +professionalId,
    );
  }
}
