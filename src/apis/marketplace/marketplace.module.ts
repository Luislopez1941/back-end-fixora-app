import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { GoogleMapsModule } from '../google-maps/google-maps.module';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { MarketplaceController } from './marketplace.controller';
import { MarketplaceService } from './marketplace.service';
import { MyStoresController } from './my-stores.controller';
import { MyStoresService } from './my-stores.service';
import { InventoryModule } from '../inventory/inventory.module';
import { MyCategoriesController } from './my-categories.controller';

@Module({
  imports: [
    PrismaModule,
    StorageModule,
    GoogleMapsModule,
    InventoryModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'tu-secreto-super-secreto',
    }),
  ],
  controllers: [
    MarketplaceController,
    MyStoresController,
    MyCategoriesController,
  ],
  providers: [MarketplaceService, MyStoresService, AppJwtGuard],
})
export class MarketplaceModule {}
