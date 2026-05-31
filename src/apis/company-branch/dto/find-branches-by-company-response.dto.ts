import { ApiProperty } from '@nestjs/swagger';
import { CompanyBranchRowDto } from './company-branch-row.dto';

/** Cuerpo de `GET .../get-by-company/:companyId` */
export class FindBranchesByCompanyResponseDto {
  @ApiProperty({ example: 'success', enum: ['success', 'warning'] })
  status: string;

  @ApiProperty({ example: 'Se encontraron 2 sucursal(es)' })
  message: string;

  @ApiProperty({
    type: [CompanyBranchRowDto],
    description:
      'Filas de `company_branches`; vacío si no hay sucursales o empresa inexistente',
  })
  data: CompanyBranchRowDto[];
}
