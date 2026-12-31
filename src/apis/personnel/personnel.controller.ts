import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseIntPipe,
  Req,
  UseGuards,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SessionGuard,
  AuthedRequest,
  assertSelf,
  me,
} from '../../common/auth/session';
import {
  assertCompanyAccess,
  branchCompanyId,
  hasCompanyAccess,
} from '../../common/auth/access';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PersonnelService } from './personnel.service';
import { CreatePersonnelDto } from './dto/create-personnel.dto';
import { UpdatePersonnelDto } from './dto/update-personnel.dto';
import { TransferPersonnelDto } from './dto/transfer-personnel.dto';

@ApiTags('Personal')
@Controller('personnel')
export class PersonnelController {
  constructor(
    private readonly personnelService: PersonnelService,
    private readonly prisma: PrismaService,
  ) {}

  /** Personal: lo administra quien tiene acceso a su empresa, o el usuario dueño del registro. */
  private async assertPersonnelAccess(req: AuthedRequest, id: number) {
    const p = await this.prisma.personnel.findUnique({
      where: { id },
      select: { user_id: true, company_id: true },
    });
    if (!p) throw new NotFoundException('Personal no encontrado');
    if (p.user_id === me(req)) return;
    if (await hasCompanyAccess(this.prisma, me(req), p.company_id)) return;
    throw new ForbiddenException('No tienes acceso a este personal');
  }

  @Post('create')
  @ApiOperation({
    summary: 'Crear personal',
    description:
      'Crea un registro de personal y lo puede vincular opcionalmente a usuario, empresa y sucursal.',
  })
  @ApiBody({ type: CreatePersonnelDto })
  @ApiResponse({ status: 201, description: 'Personal creado exitosamente' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({
    status: 404,
    description: 'Usuario, empresa o sucursal no encontrados',
  })
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  async create(
    @Req() req: AuthedRequest,
    @Body() createPersonnelDto: CreatePersonnelDto,
  ) {
    const companyId =
      createPersonnelDto.company_id ??
      (createPersonnelDto.branch_id
        ? await branchCompanyId(this.prisma, createPersonnelDto.branch_id)
        : null);
    if (companyId) await assertCompanyAccess(this.prisma, req, companyId);
    else
      assertSelf(
        req,
        createPersonnelDto.user_id,
        'Solo puedes crear personal tuyo',
      );
    return this.personnelService.create(createPersonnelDto);
  }

  @Get('get/:type/:id')
  @ApiOperation({
    summary: 'Obtener personal por tipo',
    description:
      'Filtra por `type`: `user` (user_id), `company` (company_id) o `company_branch` (branch_id).',
  })
  @ApiResponse({ status: 200, description: 'Personal obtenido exitosamente' })
  @ApiResponse({ status: 400, description: 'Tipo inválido' })
  @ApiResponse({
    status: 404,
    description: 'Usuario, empresa o sucursal no encontrados',
  })
  @ApiParam({
    name: 'type',
    enum: ['user', 'company', 'company_branch'],
    description: 'Ámbito del listado',
  })
  @ApiParam({
    name: 'id',
    description: 'ID según el tipo (usuario, empresa o sucursal)',
    example: 1,
  })
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  async findByTypeAndId(
    @Req() req: AuthedRequest,
    @Param('type') type: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const t = (type ?? '').trim().toLowerCase();
    if (t === 'company') await assertCompanyAccess(this.prisma, req, id);
    else if (t === 'company_branch' || t === 'company-branch')
      await assertCompanyAccess(
        this.prisma,
        req,
        await branchCompanyId(this.prisma, id),
      );
    else assertSelf(req, id);
    return this.personnelService.findByTypeAndId(type, id);
  }

  @Get('get-by-id/:id')
  @ApiOperation({ summary: 'Obtener personal por ID' })
  @ApiParam({ name: 'id', description: 'ID del personal', example: 1 })
  @ApiResponse({ status: 200, description: 'Personal obtenido exitosamente' })
  @ApiResponse({ status: 404, description: 'Personal no encontrado' })
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  async getById(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.assertPersonnelAccess(req, id);
    return this.personnelService.findOne(id);
  }

  @Patch('update/:id')
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  async update(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() updatePersonnelDto: UpdatePersonnelDto,
  ) {
    await this.assertPersonnelAccess(req, id);
    return this.personnelService.update(+id, updatePersonnelDto);
  }

  @Patch(':id/transfer')
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  async transfer(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() transferDto: TransferPersonnelDto,
  ) {
    await this.assertPersonnelAccess(req, id);
    // Solo se puede mover a una empresa propia, y queda registrado quién lo movió de verdad
    if (transferDto.to_company_id)
      await assertCompanyAccess(this.prisma, req, transferDto.to_company_id);
    transferDto.moved_by_user_id = me(req);
    return this.personnelService.transfer(+id, transferDto);
  }

  @Get(':id/transfers')
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  async getTransfers(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.assertPersonnelAccess(req, id);
    return this.personnelService.getTransfers(+id);
  }

  @Delete(':id')
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  async remove(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.assertPersonnelAccess(req, id);
    return this.personnelService.remove(+id);
  }

  @Get('get-by-catalog-item/:catalogItemId')
  @ApiOperation({ summary: 'Obtener personal por servicio/producto' })
  @ApiParam({
    name: 'catalogItemId',
    description: 'ID del catálogo (servicio/producto)',
    example: 15,
  })
  @ApiResponse({
    status: 200,
    description: 'Personal asociado obtenido exitosamente',
  })
  @ApiResponse({ status: 404, description: 'Ítem de catálogo no encontrado' })
  getPersonnelByCatalogItemId(
    @Param('catalogItemId', ParseIntPipe) catalogItemId: number,
  ) {
    return this.personnelService.getPersonnelByCatalogItemId(catalogItemId);
  }
}
