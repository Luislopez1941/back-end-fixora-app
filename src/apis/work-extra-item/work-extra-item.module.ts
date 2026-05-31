import { Module } from '@nestjs/common';
import { WorkExtraItemService } from './work-extra-item.service';
import { WorkExtraItemController } from './work-extra-item.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  imports: [PrismaModule, StorageModule],
  controllers: [WorkExtraItemController],
  providers: [WorkExtraItemService],
  exports: [WorkExtraItemService],
})
export class WorkExtraItemModule {}
