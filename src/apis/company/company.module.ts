import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { CompanyService } from './company.service';
import { CompanyController } from './company.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { GoogleMapsModule } from '../google-maps/google-maps.module';
import { ValidationModule } from '../validation/validation.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  imports: [
    PrismaModule,
    GoogleMapsModule,
    ValidationModule,
    StorageModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'tu-secreto-super-secreto',
    }),
  ],
  controllers: [CompanyController],
  providers: [CompanyService, AppJwtGuard],
})
export class CompanyModule {}
