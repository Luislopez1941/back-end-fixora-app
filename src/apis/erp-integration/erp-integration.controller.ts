import { Controller, Post, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ErpIntegrationService } from './erp-integration.service';

@ApiTags('erp-integration')
@Controller('erp-integration')
export class ErpIntegrationController {
  constructor(private readonly erpIntegrationService: ErpIntegrationService) {}

  @Post('sync/:companyId')
  @ApiOperation({ summary: 'Sync catalog from ERP to app (manual trigger)' })
  @ApiResponse({ status: 200, description: 'Sync completed successfully' })
  @ApiResponse({ status: 400, description: 'ERP integration not configured' })
  async syncCatalog(
    @Param('companyId') companyId: string,
    @Query('branchId') branchId?: string,
  ) {
    const parsedBranchId = branchId ? parseInt(branchId, 10) : undefined;
    const result = await this.erpIntegrationService.syncCatalogFromErp(
      +companyId,
      parsedBranchId,
    );
    return {
      success: true,
      message: 'Catalog synced from ERP',
      result,
    };
  }

  @Post('push/:companyId')
  @ApiOperation({ summary: 'Push app catalog to ERP (scale up)' })
  @ApiResponse({ status: 200, description: 'Catalog pushed to ERP successfully' })
  @ApiResponse({ status: 400, description: 'ERP integration not configured' })
  async pushCatalog(
    @Param('companyId') companyId: string,
  ) {
    const result = await this.erpIntegrationService.pushCatalogToErp(+companyId);
    return {
      success: true,
      message: 'Catalog pushed to ERP',
      result,
    };
  }
}
