import { Module } from '@nestjs/common';
import { ErpIntegrationController } from './erp-integration.controller';
import { ErpIntegrationService } from './erp-integration.service';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ErpIntegrationController],
  providers: [ErpIntegrationService],
})
export class ErpIntegrationModule {}
