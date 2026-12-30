import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../../prisma/prisma.module';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { InventoryModule } from '../inventory/inventory.module';
import {
  CustomerOrdersController,
  CustomerOrdersPolicyController,
} from './customer-orders.controller';
import { CustomerOrdersService } from './customer-orders.service';

@Module({
  imports: [
    PrismaModule,
    InventoryModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'tu-secreto-super-secreto',
    }),
  ],
  controllers: [CustomerOrdersPolicyController, CustomerOrdersController],
  providers: [CustomerOrdersService, AppJwtGuard],
})
export class CustomerOrdersModule {}
