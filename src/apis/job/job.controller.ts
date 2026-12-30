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
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
  ApiQuery,
} from '@nestjs/swagger';
import { JobService } from './job.service';
import { CreateJobDto } from './dto/create-job.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { UpdateJobStatusDto } from './dto/update-job-status.dto';
import { SearchJobsDto } from './dto/search-jobs.dto';
import { SearchJobsByLocationDto } from './dto/search-jobs-location.dto';
import { SearchJobsByProfessionDto } from './dto/search-jobs-profession.dto';

@ApiTags('Trabajos')
@Controller('job')
export class JobController {
  constructor(private readonly jobService: JobService) {}

  @Post('create')
  @ApiOperation({
    summary: 'Crear trabajo',
    description: 'Crea un nuevo trabajo en el sistema',
  })
  @ApiBody({ type: CreateJobDto })
  @ApiResponse({ status: 201, description: 'Trabajo creado exitosamente' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  create(@Body() createJobDto: CreateJobDto) {
    return this.jobService.create(createJobDto);
  }

  @Get('debug/all')
  @ApiOperation({
    summary: 'Debug - Ver todos los trabajos',
    description: 'Endpoint temporal para debuggear datos',
  })
  async debugAllJobs() {
    return this.jobService.debugAllJobs();
  }

  @Get('user/:userId')
  @ApiOperation({
    summary: 'Obtener trabajos por usuario',
    description: 'Obtiene los trabajos creados/publicados por un usuario',
  })
  @ApiResponse({
    status: 200,
    description: 'Trabajos del usuario obtenidos exitosamente',
  })
  findByUser(
    @Param('userId') userId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.jobService.findByUser(
      +userId,
      page ? Number(page) : undefined,
      limit ? Number(limit) : undefined,
    );
  }

  @Get('professional/:professionalId')
  @ApiOperation({
    summary: 'Obtener trabajos asignados a un profesional',
    description: 'Obtiene los trabajos donde el profesional está asignado',
  })
  @ApiResponse({
    status: 200,
    description: 'Trabajos del profesional obtenidos exitosamente',
  })
  findByProfessional(@Param('professionalId') professionalId: string) {
    return this.jobService.findByProfessional(+professionalId);
  }

  @Post('search-jobs')
  @ApiOperation({
    summary: 'Buscar trabajos',
    description: 'Busca trabajos por título, descripción, categoría, etc.',
  })
  @ApiBody({ type: SearchJobsDto })
  @ApiResponse({
    status: 200,
    description: 'Trabajos encontrados exitosamente',
  })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  searchJobs(@Body() searchJobsDto: SearchJobsDto) {
    return this.jobService.searchJobs(searchJobsDto);
  }

  @Get('home-summary')
  @ApiOperation({
    summary: 'Resumen para el Inicio del profesional',
    description: 'Total de trabajos abiertos, los más recientes (sin imágenes) y cuántos hay por categoría.',
  })
  homeSummary(@Query('recent') recent?: string) {
    return this.jobService.homeSummary(recent ? Number(recent) : 5);
  }

  @Get('category')
  @ApiOperation({
    summary: 'Obtener trabajos por categoría',
    description: 'Obtiene trabajos filtrados por categoría',
  })
  @ApiQuery({
    name: 'category',
    description: 'Categoría a filtrar',
    required: true,
  })
  @ApiResponse({
    status: 200,
    description: 'Trabajos por categoría obtenidos exitosamente',
  })
  findByCategory(@Query('category') category: string) {
    return this.jobService.findByCategory(category);
  }

  @Get('get-job-by-id/:id')
  @ApiOperation({
    summary: 'Obtener trabajo por ID',
    description:
      'Obtiene un trabajo específico por su ID con información completa',
  })
  @ApiResponse({ status: 200, description: 'Trabajo obtenido exitosamente' })
  @ApiResponse({ status: 404, description: 'Trabajo no encontrado' })
  getJobById(@Param('id') id: string) {
    return this.jobService.findOne(+id);
  }

  @Patch('update-status/:id')
  @ApiOperation({
    summary: 'Actualizar estado del trabajo',
    description:
      'Actualiza el estado de un trabajo específico. Cuando el status es "accepted", se requiere el receiver_id para vincular el trabajo al usuario receptor.',
  })
  @ApiBody({ type: UpdateJobStatusDto })
  @ApiResponse({
    status: 200,
    description: 'Estado del trabajo actualizado exitosamente',
  })
  @ApiResponse({ status: 404, description: 'Trabajo no encontrado' })
  @ApiResponse({
    status: 400,
    description: 'Estado inválido o receiver_id requerido para status accepted',
  })
  updateStatus(
    @Param('id') id: string,
    @Body() updateJobStatusDto: UpdateJobStatusDto,
  ) {
    return this.jobService.updateStatus(
      +id,
      updateJobStatusDto.status,
      updateJobStatusDto.receiver_id,
    );
  }

  @Patch('update/:id')
  @ApiOperation({
    summary: 'Actualizar trabajo',
    description: 'Actualiza los datos de un trabajo existente',
  })
  @ApiBody({ type: UpdateJobDto })
  @ApiResponse({ status: 200, description: 'Trabajo actualizado exitosamente' })
  @ApiResponse({ status: 404, description: 'Trabajo no encontrado' })
  update(@Param('id') id: string, @Body() updateJobDto: UpdateJobDto) {
    return this.jobService.update(+id, updateJobDto);
  }

  @Put(':id/rating')
  updateRating(
    @Param('id') id: string,
    @Body() body: { rating: number; raterId: number; ratedUserId?: number },
  ) {
    return this.jobService.updateJobRating(+id, body.rating, body.raterId, body.ratedUserId);
  }

  @Delete('delete/:id')
  @ApiOperation({
    summary: 'Eliminar trabajo',
    description: 'Elimina un trabajo existente',
  })
  @ApiResponse({ status: 200, description: 'Trabajo eliminado exitosamente' })
  @ApiResponse({ status: 404, description: 'Trabajo no encontrado' })
  remove(@Param('id') id: string) {
    return this.jobService.remove(+id);
  }

  @Post('search/location')
  @ApiOperation({
    summary: 'Buscar trabajos por ubicación',
    description:
      'Busca trabajos filtrados por criterios de ubicación usando POST',
  })
  @ApiBody({ type: SearchJobsByLocationDto })
  @ApiResponse({
    status: 200,
    description: 'Trabajos filtrados por ubicación obtenidos exitosamente',
  })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  searchByLocation(@Body() searchParams: SearchJobsByLocationDto) {
    return this.jobService.searchJobsByLocation(searchParams);
  }

  @Post('search/profession')
  @ApiOperation({
    summary: 'Buscar trabajos por profesión',
    description:
      'Busca trabajos filtrados por criterios de profesión usando POST',
  })
  @ApiBody({ type: SearchJobsByProfessionDto })
  @ApiResponse({
    status: 200,
    description: 'Trabajos filtrados por profesión obtenidos exitosamente',
  })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  searchByProfession(@Body() searchParams: SearchJobsByProfessionDto) {
    return this.jobService.searchJobsByProfession(searchParams);
  }
}
