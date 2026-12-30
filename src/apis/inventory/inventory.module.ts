import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../../prisma/prisma.module';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

@Module({
  imports: [
    PrismaModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'tu-secreto-super-secreto',
    }),
  ],
  controllers: [InventoryController],
  providers: [InventoryService, AppJwtGuard],
  exports: [InventoryService],
})
export class InventoryModule {}
