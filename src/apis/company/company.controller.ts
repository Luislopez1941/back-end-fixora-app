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
import {
  SessionGuard,
  AuthedRequest,
  assertSelf,
  me,
} from '../../common/auth/session';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { SaveMyStoreDto } from './dto/save-my-store.dto';
import { CompanyService } from './company.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Controller('company')
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  // El dueño sale de la sesión: antes cualquiera podía crear empresas a nombre de otro usuario
  @Post('create')
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  create(
    @Req() req: AuthedRequest,
    @Body() createCompanyDto: CreateCompanyDto,
  ) {
    if (
      createCompanyDto.owner_user_id !== undefined &&
      createCompanyDto.owner_user_id !== null &&
      Number(createCompanyDto.owner_user_id) !== me(req)
    )
      throw new ForbiddenException('Solo puedes crear empresas a tu nombre');
    return this.companyService.create({
      ...createCompanyDto,
      owner_user_id: me(req),
    });
  }

  /** Solo el dueño puede editar o borrar su empresa. */
  private async assertOwner(req: AuthedRequest, id: number) {
    const owner = await this.companyService.ownerOf(id);
    if (owner === null) throw new NotFoundException('Empresa no encontrada');
    assertSelf(req, owner, 'Solo el dueño puede modificar esta empresa');
  }

  /** "Mi tienda" del profesional autenticado (usa el usuario del token, nunca un id de la URL). */
  @Get('my-store')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Mi tienda: nombre comercial, descripción y logo (null si aún no existe)',
  })
  getMyStore(@Req() req: any) {
    return this.companyService.getMyStore(Number(req.user.sub));
  }

  @Patch('my-store')
  @UseGuards(AppJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Crea o edita mi tienda (nombre comercial opcional, descripción y logo en base64)',
  })
  saveMyStore(@Req() req: any, @Body() dto: SaveMyStoreDto) {
    return this.companyService.saveMyStore(Number(req.user.sub), dto);
  }

  /** Empresas del usuario (dueño). Distinto de `get-by-id/:id` que es por id de empresa. */
  @Get('get-by-user-id/:userId')
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  findByOwnerUserId(
    @Req() req: AuthedRequest,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    assertSelf(req, userId);
    return this.companyService.findByOwnerUserId(userId);
  }

  @Get('get-by-id/:id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.companyService.findOne(id);
  }

  @Get('get-categories-by-company-id/:id')
  getCategoriesByCompanyId(@Param('id', ParseIntPipe) id: number) {
    return this.companyService.getCategoriesByCompanyId(id);
  }

  @Patch('update/:id')
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  async update(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() updateCompanyDto: UpdateCompanyDto,
  ) {
    await this.assertOwner(req, id);
    // Nadie puede pasarle su empresa a otro usuario con este endpoint
    const dto = { ...updateCompanyDto } as UpdateCompanyDto & {
      owner_user_id?: number;
    };
    if (
      dto.owner_user_id !== undefined &&
      Number(dto.owner_user_id) !== me(req)
    )
      throw new ForbiddenException('No puedes cambiar el dueño de la empresa');
    return this.companyService.update(id, dto);
  }

  @Delete('delete/:id')
  @UseGuards(SessionGuard)
  @ApiBearerAuth()
  async remove(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.assertOwner(req, id);
    return this.companyService.remove(id);
  }
}
