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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { SaveMyStoreDto } from './dto/save-my-store.dto';
import { CompanyService } from './company.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Controller('company')
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @Post('create')
  create(@Body() createCompanyDto: CreateCompanyDto) {
    return this.companyService.create(createCompanyDto);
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
  findByOwnerUserId(@Param('userId', ParseIntPipe) userId: number) {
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
  update(@Param('id') id: string, @Body() updateCompanyDto: UpdateCompanyDto) {
    return this.companyService.update(+id, updateCompanyDto);
  }

  @Delete('delete/:id')
  remove(@Param('id') id: string) {
    return this.companyService.remove(+id);
  }
}
