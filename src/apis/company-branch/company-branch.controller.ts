import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiParam,
  ApiOkResponse,
} from '@nestjs/swagger';
import { CompanyBranchService } from './company-branch.service';
import { CreateCompanyBranchDto } from './dto/create-company-branch.dto';
import { UpdateCompanyBranchDto } from './dto/update-company-branch.dto';
import { FindBranchesByCompanyResponseDto } from './dto/find-branches-by-company-response.dto';

@ApiTags('Sucursales (company-branch)')
@Controller('company-branch')
export class CompanyBranchController {
  constructor(private readonly companyBranchService: CompanyBranchService) {}

  @Post()
  create(@Body() createCompanyBranchDto: CreateCompanyBranchDto) {
    return this.companyBranchService.create(createCompanyBranchDto);
  }

  @Get('get-by-company/:companyId')
  @ApiOperation({
    summary: 'Listar sucursales por empresa',
    description:
      'Devuelve todas las sucursales (`company_branches`) cuyo `company_id` coincide. Orden: sucursal principal primero (`is_main`), luego por `id`. Si la empresa no existe, `data` es array vacío y `status` es `warning`.',
  })
  @ApiParam({
    name: 'companyId',
    type: Number,
    description: 'ID de la empresa (`companies.id`)',
  })
  @ApiOkResponse({
    description:
      'Cada elemento de `data` incluye todos los campos escalares de la sucursal (ver esquema).',
    type: FindBranchesByCompanyResponseDto,
  })
  findByCompanyId(@Param('companyId', ParseIntPipe) companyId: number) {
    return this.companyBranchService.findByCompanyId(companyId);
  }
}
