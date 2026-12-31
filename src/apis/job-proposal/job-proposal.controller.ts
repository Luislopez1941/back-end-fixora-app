import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Put,
  Query,
  Req,
  UseGuards,
  NotFoundException,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SessionGuard,
  AuthedRequest,
  assertSelf,
  assertOneOf,
} from '../../common/auth/session';
import { assertProposalAccess } from '../../common/auth/access';
import { JobProposalService } from './job-proposal.service';
import { CreateJobProposalDto } from './dto/create-job-proposal.dto';
import { UpdateJobProposalDto } from './dto/update-job-proposal.dto';

/** Propuestas: todas las rutas piden sesión; solo el emisor o el receptor de cada propuesta la ven o la cambian. */
@ApiBearerAuth()
@UseGuards(SessionGuard)
@Controller('job-proposal')
export class JobProposalController {
  constructor(
    private readonly jobProposalService: JobProposalService,
    private readonly prisma: PrismaService,
  ) {}

  private disabled(): never {
    throw new NotFoundException('Ruta desactivada');
  }

  @Post('create')
  create(
    @Req() req: AuthedRequest,
    @Body() createJobProposalDto: CreateJobProposalDto,
  ) {
    assertOneOf(
      req,
      [createJobProposalDto.issuer_id, createJobProposalDto.receiver_id],
      'Solo puedes crear propuestas tuyas',
    );
    return this.jobProposalService.create(createJobProposalDto);
  }

  @Get()
  findAll() {
    // Desactivada: listaba todas las propuestas y ninguna app la usa
    return this.disabled();
  }

  /** ?history_limit=20 → activas/canceladas completas + solo las 20 aceptadas más recientes. */
  @Get('user/:userId')
  getUserProposals(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
    @Query('history_limit') historyLimit?: string,
  ) {
    assertSelf(req, userId);
    return this.jobProposalService.getUserProposals(
      +userId,
      historyLimit ? Number(historyLimit) : undefined,
    );
  }

  /** Historial paginado del cliente: ?page=2&limit=20 */
  @Get('user/:userId/history')
  getUserProposalsHistory(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    assertSelf(req, userId);
    return this.jobProposalService.getUserProposalsHistory(
      +userId,
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  /** ?history_limit=20 → lo activo completo + solo los 20 más recientes del historial. */
  @Get('professional/:userId')
  getProfessionalProposals(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
    @Query('history_limit') historyLimit?: string,
  ) {
    assertSelf(req, userId);
    return this.jobProposalService.getProfessionalProposals(
      +userId,
      historyLimit ? Number(historyLimit) : undefined,
    );
  }

  /** Historial paginado: ?type=proposals|jobs&page=2&limit=20 */
  @Get('professional/:userId/history')
  getProfessionalHistory(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
    @Query('type') type?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    assertSelf(req, userId);
    return this.jobProposalService.getProfessionalHistory(
      +userId,
      type === 'jobs' ? 'jobs' : 'proposals',
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  @Get('check/:jobId/:professionalId')
  checkProposalExists(
    @Req() req: AuthedRequest,
    @Param('jobId') jobId: string,
    @Param('professionalId') professionalId: string,
  ) {
    assertSelf(req, professionalId);
    return this.jobProposalService.checkProposalExists(+jobId, +professionalId);
  }

  @Get('proposal-confirmed_payment/:userId')
  getProposalConfirmedPayment(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
  ) {
    assertSelf(req, userId);
    return this.jobProposalService.getProposalsByConfirmedPayment(+userId);
  }

  @Put(':id/status')
  async updateProposalStatus(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { status: string },
  ) {
    await assertProposalAccess(this.prisma, req, id);
    return this.jobProposalService.updateProposalStatus(+id, body.status);
  }

  @Post(':id/accept')
  async acceptProposal(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await assertProposalAccess(this.prisma, req, id);
    console.log('🔍 DEBUG CONTROLLER acceptProposal called with id:', id);
    return this.jobProposalService.acceptProposalAndCreateJob(+id);
  }

  @Put(':id/rating-status')
  async updateRatingStatus(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { rating: number; raterId: number; ratedUserId: number },
  ) {
    assertSelf(req, body?.raterId, 'Solo puedes calificar a tu nombre');
    const p = await assertProposalAccess(this.prisma, req, id);
    assertOneOf(req, [p.issuer_id, p.receiver_id]);
    if (![p.issuer_id, p.receiver_id].includes(Number(body.ratedUserId)))
      throw new NotFoundException(
        'Usuario calificado no pertenece a la propuesta',
      );
    console.log(
      `🔄 Rating Status Update - ID: ${id}, Rating: ${body.rating}, RaterId: ${body.raterId}, RatedUserId: ${body.ratedUserId}`,
    );
    return this.jobProposalService.updateProposalStatus(
      +id,
      'rating_status',
      body.rating,
      body.raterId,
      body.ratedUserId,
    );
  }

  @Put(':id/review-status')
  async updateReviewStatus(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await assertProposalAccess(this.prisma, req, id);
    return this.jobProposalService.updateReviewStatus(+id);
  }

  @Post(':id/images')
  async uploadImages(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { images: string[] },
  ) {
    await assertProposalAccess(this.prisma, req, id);
    return this.jobProposalService.uploadImages(+id, body.images);
  }

  @Put(':id/mark-read')
  async markAsRead(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { userId: number },
  ) {
    assertSelf(req, body?.userId);
    await assertProposalAccess(this.prisma, req, id);
    return this.jobProposalService.markProposalAsRead(+id, body.userId);
  }

  @Get(':id')
  async findOne(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await assertProposalAccess(this.prisma, req, id);
    return this.jobProposalService.findOne(+id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateJobProposalDto: UpdateJobProposalDto,
  ) {
    // Desactivada: permitía editar cualquier propuesta y ninguna app la usa
    void id;
    void updateJobProposalDto;
    return this.disabled();
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    // Desactivada: permitía borrar cualquier propuesta y ninguna app la usa
    void id;
    return this.disabled();
  }
}
