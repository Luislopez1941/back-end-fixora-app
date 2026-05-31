import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ValidationPipe,
  Logger,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
  ApiParam,
} from '@nestjs/swagger';
import { ReservationService } from './reservation.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { UpdateReservationDto } from './dto/update-reservation.dto';
import { CreateSaleDto } from './dto/create-sale.dto';
import { ReportAttendanceDto } from './dto/report-attendance.dto';
import {
  RESERVATION_STATUS_LABELS,
  RESERVATION_STATUS_VALUES,
} from './constants/reservation-status';

@ApiTags('Reservaciones')
@Controller('reservation')
export class ReservationController {
  private readonly logger = new Logger(ReservationController.name);

  constructor(private readonly reservationService: ReservationService) {}

  @Get('statuses')
  @ApiOperation({
    summary: 'Estados válidos de cita',
    description:
      'Lista todos los valores de `appointment_status` / `status` aceptados por la API y Prisma.',
  })
  @ApiResponse({
    status: 200,
    description: 'Catálogo de estados de reservación',
    schema: {
      example: {
        statuses: [
          { value: 'pending', label: 'Pendiente' },
          { value: 'confirmed', label: 'Confirmada' },
          { value: 'in_progress', label: 'En curso' },
          { value: 'finished_work', label: 'Trabajo terminado' },
          { value: 'completed', label: 'Concluida / pagada' },
        ],
      },
    },
  })
  getStatuses() {
    return {
      statuses: RESERVATION_STATUS_VALUES.map((value) => ({
        value,
        label: RESERVATION_STATUS_LABELS[value],
      })),
    };
  }

  @Post('create')
  @ApiOperation({
    summary: 'Crear reservación',
    description: 'Crea una nueva reservación entre un cliente y un trabajador',
  })
  @ApiBody({ type: CreateReservationDto })
  @ApiResponse({ status: 201, description: 'Reservación creada exitosamente' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 404, description: 'Usuario no encontrado' })
  async create(
    @Body(ValidationPipe) createReservationDto: CreateReservationDto,
  ) {
    try {
      return await this.reservationService.create(createReservationDto);
    } catch (error) {
      this.logger.error(
        `Error creating reservation (issuer_id=${createReservationDto.issuer_id}, receiver_id=${createReservationDto.receiver_id})`,
        error?.stack,
      );
      throw error;
    }
  }

  @Get('upcoming/user/:id')
  @ApiOperation({
    summary: 'Citas próximas del usuario',
    description:
      'Devuelve citas activas (`pending`, `confirmed`) con fecha de hoy o futura.',
  })
  @ApiParam({ name: 'id', description: 'ID del usuario', type: Number })
  @ApiResponse({ status: 200, description: 'Citas próximas obtenidas' })
  async findUpcomingByUser(@Param('id', ParseIntPipe) id: number) {
    return this.reservationService.findUpcomingByUserId(id);
  }

  @Get('history/user/:id')
  @ApiOperation({
    summary: 'Historial de citas del usuario',
    description:
      'Devuelve citas concluidas, canceladas, rechazadas y citas activas vencidas.',
  })
  @ApiParam({ name: 'id', description: 'ID del usuario', type: Number })
  @ApiResponse({ status: 200, description: 'Historial obtenido' })
  async findHistoryByUser(@Param('id', ParseIntPipe) id: number) {
    return this.reservationService.findHistoryByUserId(id);
  }

  @Get('get/:type/:id')
  @ApiOperation({
    summary: 'Obtener reservaciones por tipo',
    description:
      'Obtiene reservaciones por `type`: `user`, `company` o `company_branch`.',
  })
  @ApiParam({
    name: 'type',
    description: 'Tipo de filtro',
    enum: ['user', 'company', 'company_branch'],
  })
  @ApiParam({
    name: 'id',
    description: 'ID según el tipo (usuario, empresa o sucursal)',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'Reservaciones obtenidas exitosamente',
  })
  @ApiResponse({ status: 404, description: 'Recurso no encontrado' })
  async findByTypeAndId(@Param('type') type: string, @Param('id') id: string) {
    return this.reservationService.findByTypeAndId(type, +id);
  }

  @Get('detail/:id')
  @ApiOperation({
    summary: 'Obtener detalle de reservación',
    description:
      'Devuelve el detalle de una cita, incluyendo ubicación del servicio y URL de mapa (en sitio usa work_location del profesional).',
  })
  @ApiParam({ name: 'id', description: 'ID de la reservación', type: Number })
  @ApiResponse({
    status: 200,
    description: 'Detalle de la reservación con ubicación y mapa',
  })
  @ApiResponse({ status: 404, description: 'Reservación no encontrada' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.reservationService.findOne(id);
  }

  @Post('attendance/:id')
  @ApiOperation({
    summary: 'Reportar asistencia de cita',
    description:
      'Cliente o profesional reporta llegada, retraso, inicio o finalización durante la ventana horaria de la cita.',
  })
  @ApiParam({ name: 'id', description: 'ID de la reservación', type: Number })
  @ApiBody({ type: ReportAttendanceDto })
  async reportAttendance(
    @Param('id', ParseIntPipe) id: number,
    @Body(ValidationPipe) body: ReportAttendanceDto,
  ) {
    return this.reservationService.reportAttendance(
      id,
      body.reporter_user_id,
      body,
    );
  }

  @Patch('update/:id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body(ValidationPipe) updateReservationDto: UpdateReservationDto,
  ) {
    return this.reservationService.update(+id, updateReservationDto);
  }

  @Post('create-sale/:reservationId')
  @ApiOperation({
    summary: 'Cerrar cita y crear venta',
    description:
      'Marca el estado de la cita, crea un registro de `Sale` con folio interno (`public_code` tipo INT-00000001) y una línea según el ítem de la cita.',
  })
  @ApiParam({ name: 'reservationId', type: Number })
  @ApiBody({ type: CreateSaleDto })
  @ApiResponse({ status: 201, description: 'Venta creada; cita actualizada' })
  @ApiResponse({ status: 400, description: 'Datos inválidos o cita sin ítem' })
  @ApiResponse({ status: 404, description: 'Cita no encontrada' })
  createSale(
    @Param('reservationId', ParseIntPipe) reservationId: number,
    @Body(ValidationPipe) createSaleDto: CreateSaleDto,
  ) {
    return this.reservationService.createSale(reservationId, createSaleDto);
  }
}
