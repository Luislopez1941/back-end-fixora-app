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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SessionGuard,
  AuthedRequest,
  assertSelf,
  assertOneOf,
} from '../../common/auth/session';
import {
  assertCompanyAccess,
  assertReservationAccess,
  branchCompanyId,
} from '../../common/auth/access';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
  ApiParam,
  ApiQuery,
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

  constructor(
    private readonly reservationService: ReservationService,
    private readonly prisma: PrismaService,
  ) {}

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
  @UseGuards(SessionGuard)
  async create(
    @Req() req: AuthedRequest,
    @Body(ValidationPipe) createReservationDto: CreateReservationDto,
  ) {
    // Quien agenda debe ser el cliente o el profesional de la cita
    assertOneOf(
      req,
      [createReservationDto.issuer_id, createReservationDto.receiver_id],
      'Solo puedes agendar citas tuyas',
    );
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

  @Get('busy/:professionalId')
  @ApiOperation({
    summary:
      'Horas ocupadas de un profesional (para elegir horario al reservar)',
    description:
      'Solo fecha y horas de las citas activas; sin datos de clientes. Rango opcional ?from=YYYY-MM-DD&to=YYYY-MM-DD.',
  })
  busySlots(
    @Param('professionalId', ParseIntPipe) professionalId: number,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reservationService.findBusySlots(professionalId, from, to);
  }

  @Get('upcoming/user/:id')
  @ApiOperation({
    summary: 'Citas próximas del usuario',
    description:
      'Devuelve citas activas (`pending`, `confirmed`) con fecha de hoy o futura.',
  })
  @ApiParam({ name: 'id', description: 'ID del usuario', type: Number })
  @ApiResponse({ status: 200, description: 'Citas próximas obtenidas' })
  @UseGuards(SessionGuard)
  async findUpcomingByUser(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    assertSelf(req, id, 'Solo puedes ver tus propias citas');
    return this.reservationService.findUpcomingByUserId(id);
  }

  @Get('history/user/:id')
  @ApiOperation({
    summary: 'Historial de citas del usuario',
    description:
      'Devuelve citas concluidas, canceladas, rechazadas y citas activas vencidas.',
  })
  @ApiParam({ name: 'id', description: 'ID del usuario', type: Number })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Máximo de citas (por defecto 100, tope 500)',
  })
  @ApiQuery({ name: 'page', required: false, description: 'Página (desde 1)' })
  @ApiResponse({ status: 200, description: 'Historial obtenido' })
  @UseGuards(SessionGuard)
  async findHistoryByUser(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Query('limit') limit?: string,
    @Query('page') page?: string,
  ) {
    assertSelf(req, id, 'Solo puedes ver tus propias citas');
    return this.reservationService.findHistoryByUserId(id, {
      limit: limit ? Number(limit) : undefined,
      page: page ? Number(page) : undefined,
    });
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
  @UseGuards(SessionGuard)
  async findByTypeAndId(
    @Req() req: AuthedRequest,
    @Param('type') type: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    // Mis citas, o la agenda de una empresa/sucursal donde soy dueño o miembro activo
    const t = (type ?? '').trim().toLowerCase();
    if (t === 'company') await assertCompanyAccess(this.prisma, req, id);
    else if (t === 'company_branch' || t === 'company-branch')
      await assertCompanyAccess(
        this.prisma,
        req,
        await branchCompanyId(this.prisma, id),
      );
    else assertSelf(req, id, 'Solo puedes ver tus propias citas');
    return this.reservationService.findByTypeAndId(type, id);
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
  @UseGuards(SessionGuard)
  async findOne(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await assertReservationAccess(this.prisma, req, id);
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
  @UseGuards(SessionGuard)
  async reportAttendance(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body(ValidationPipe) body: ReportAttendanceDto,
  ) {
    assertSelf(req, body.reporter_user_id, 'Solo puedes reportar a tu nombre');
    await assertReservationAccess(this.prisma, req, id);
    return this.reservationService.reportAttendance(
      id,
      body.reporter_user_id,
      body,
    );
  }

  @Patch('update/:id')
  @UseGuards(SessionGuard)
  async update(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body(ValidationPipe) updateReservationDto: UpdateReservationDto,
  ) {
    await assertReservationAccess(this.prisma, req, id);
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
  @UseGuards(SessionGuard)
  async createSale(
    @Req() req: AuthedRequest,
    @Param('reservationId', ParseIntPipe) reservationId: number,
    @Body(ValidationPipe) createSaleDto: CreateSaleDto,
  ) {
    await assertReservationAccess(this.prisma, req, reservationId);
    return this.reservationService.createSale(reservationId, createSaleDto);
  }

  @Post('complete/:id')
  @ApiOperation({
    summary: 'Completar trabajo',
    description:
      'Worker marca la cita como completada. Calcula el total (servicio + materiales) y cambia estado a finished_work. Notifica al cliente para que valore el servicio.',
  })
  @ApiParam({ name: 'id', description: 'ID de la reservación', type: Number })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        worker_id: { type: 'number', description: 'ID del worker' },
      },
      required: ['worker_id'],
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Trabajo completado, esperando valoración del cliente',
  })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 404, description: 'Reservación no encontrada' })
  @UseGuards(SessionGuard)
  async completeWork(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { worker_id: number },
  ) {
    assertSelf(req, body?.worker_id, 'Solo puedes completar a tu nombre');
    await assertReservationAccess(this.prisma, req, id);
    return this.reservationService.completeWork(id, body.worker_id);
  }

  @Post('review/:id')
  @ApiOperation({
    summary: 'Valorar servicio',
    description:
      'Cliente valora el servicio completado. Crea registro de valoración, procesa pago si hay monto, crea trabajo completado y registra ingreso. Cambia estado a completed.',
  })
  @ApiParam({ name: 'id', description: 'ID de la reservación', type: Number })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        client_id: { type: 'number', description: 'ID del cliente' },
        rating: {
          type: 'number',
          description: 'Calificación 1-5',
          minimum: 1,
          maximum: 5,
        },
        comment: { type: 'string', description: 'Comentario opcional' },
      },
      required: ['client_id', 'rating'],
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Servicio valorado, pago procesado, trabajo registrado',
  })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 404, description: 'Reservación no encontrada' })
  @UseGuards(SessionGuard)
  async reviewService(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      client_id: number;
      rating: number;
      comment?: string;
    },
  ) {
    // Solo el cliente de la cita la califica
    assertSelf(req, body?.client_id, 'Solo puedes calificar a tu nombre');
    const r = await assertReservationAccess(this.prisma, req, id);
    assertSelf(
      req,
      r.issuer_id,
      'Solo el cliente de la cita puede calificarla',
    );
    return this.reservationService.reviewService(
      id,
      body.client_id,
      body.rating,
      body.comment,
    );
  }

  @Post('report-problem/:id')
  @ApiOperation({
    summary: 'Reportar problema con cita',
    description:
      'Worker reporta que el cliente no llegó o que el servicio no se pudo realizar. No genera venta ni ingreso.',
  })
  @ApiParam({ name: 'id', description: 'ID de la reservación', type: Number })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        worker_id: { type: 'number', description: 'ID del worker' },
        problem_type: {
          type: 'string',
          enum: ['no_show', 'service_failed'],
          description: 'Tipo de problema',
        },
        notes: { type: 'string', description: 'Notas adicionales opcionales' },
      },
      required: ['worker_id', 'problem_type'],
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Problema reportado exitosamente',
  })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 404, description: 'Reservación no encontrada' })
  @UseGuards(SessionGuard)
  async reportProblem(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      worker_id: number;
      problem_type: 'no_show' | 'service_failed';
      notes?: string;
    },
  ) {
    assertSelf(req, body?.worker_id, 'Solo puedes reportar a tu nombre');
    await assertReservationAccess(this.prisma, req, id);
    return this.reservationService.reportProblem(
      id,
      body.worker_id,
      body.problem_type,
      body.notes,
    );
  }
}
