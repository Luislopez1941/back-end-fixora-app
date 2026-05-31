import { Module } from '@nestjs/common';
import { CatalogItemService } from './catalog-item.service';
import { CatalogItemController } from './catalog-item.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  imports: [PrismaModule, StorageModule],
  controllers: [CatalogItemController],
  providers: [CatalogItemService],
})
export class CatalogItemModule {}
