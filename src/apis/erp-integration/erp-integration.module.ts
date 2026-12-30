import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ErpIntegrationController } from './erp-integration.controller';
import { ErpIntegrationService } from './erp-integration.service';
import { AppJwtGuard } from './app-jwt.guard';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'tu-secreto-super-secreto',
    }),
  ],
  controllers: [ErpIntegrationController],
  providers: [ErpIntegrationService, AppJwtGuard],
})
export class ErpIntegrationModule {}
