import { Module } from '@nestjs/common';
import { CompanyService } from './company.service';
import { CompanyController } from './company.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { GoogleMapsModule } from '../google-maps/google-maps.module';
import { ValidationModule } from '../validation/validation.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  imports: [PrismaModule, GoogleMapsModule, ValidationModule, StorageModule],
  controllers: [CompanyController],
  providers: [CompanyService],
})
export class CompanyModule {}
