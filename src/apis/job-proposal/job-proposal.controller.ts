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
} from '@nestjs/common';
import { JobProposalService } from './job-proposal.service';
import { CreateJobProposalDto } from './dto/create-job-proposal.dto';
import { UpdateJobProposalDto } from './dto/update-job-proposal.dto';

@Controller('job-proposal')
export class JobProposalController {
  constructor(private readonly jobProposalService: JobProposalService) {}

  @Post('create')
  create(@Body() createJobProposalDto: CreateJobProposalDto) {
    return this.jobProposalService.create(createJobProposalDto);
  }

  @Get()
  findAll() {
    return this.jobProposalService.findAll();
  }

  /** ?history_limit=20 → activas/canceladas completas + solo las 20 aceptadas más recientes. */
  @Get('user/:userId')
  getUserProposals(
    @Param('userId') userId: string,
    @Query('history_limit') historyLimit?: string,
  ) {
    return this.jobProposalService.getUserProposals(
      +userId,
      historyLimit ? Number(historyLimit) : undefined,
    );
  }

  /** Historial paginado del cliente: ?page=2&limit=20 */
  @Get('user/:userId/history')
  getUserProposalsHistory(
    @Param('userId') userId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.jobProposalService.getUserProposalsHistory(
      +userId,
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  /** ?history_limit=20 → lo activo completo + solo los 20 más recientes del historial. */
  @Get('professional/:userId')
  getProfessionalProposals(
    @Param('userId') userId: string,
    @Query('history_limit') historyLimit?: string,
  ) {
    return this.jobProposalService.getProfessionalProposals(
      +userId,
      historyLimit ? Number(historyLimit) : undefined,
    );
  }

  /** Historial paginado: ?type=proposals|jobs&page=2&limit=20 */
  @Get('professional/:userId/history')
  getProfessionalHistory(
    @Param('userId') userId: string,
    @Query('type') type?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.jobProposalService.getProfessionalHistory(
      +userId,
      type === 'jobs' ? 'jobs' : 'proposals',
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  @Get('check/:jobId/:professionalId')
  checkProposalExists(
    @Param('jobId') jobId: string,
    @Param('professionalId') professionalId: string,
  ) {
    return this.jobProposalService.checkProposalExists(+jobId, +professionalId);
  }

  @Get('proposal-confirmed_payment/:userId')
  getProposalConfirmedPayment(@Param('userId') userId: string) {
    return this.jobProposalService.getProposalsByConfirmedPayment(+userId);
  }

  @Put(':id/status')
  updateProposalStatus(
    @Param('id') id: string,
    @Body() body: { status: string },
  ) {
    return this.jobProposalService.updateProposalStatus(+id, body.status);
  }

  @Post(':id/accept')
  acceptProposal(@Param('id') id: string) {
    console.log('🔍 DEBUG CONTROLLER acceptProposal called with id:', id);
    return this.jobProposalService.acceptProposalAndCreateJob(+id);
  }

  @Put(':id/rating-status')
  updateRatingStatus(
    @Param('id') id: string,
    @Body() body: { rating: number; raterId: number; ratedUserId: number },
  ) {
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
  updateReviewStatus(@Param('id') id: string) {
    return this.jobProposalService.updateReviewStatus(+id);
  }

  @Post(':id/images')
  uploadImages(@Param('id') id: string, @Body() body: { images: string[] }) {
    return this.jobProposalService.uploadImages(+id, body.images);
  }

  @Put(':id/mark-read')
  markAsRead(@Param('id') id: string, @Body() body: { userId: number }) {
    return this.jobProposalService.markProposalAsRead(+id, body.userId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.jobProposalService.findOne(+id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateJobProposalDto: UpdateJobProposalDto,
  ) {
    return this.jobProposalService.update(+id, updateJobProposalDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.jobProposalService.remove(+id);
  }
}
