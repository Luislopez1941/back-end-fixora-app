import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { SyncOutboxService } from './sync-outbox.service';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [SyncOutboxService],
  exports: [SyncOutboxService],
})
export class SyncOutboxModule {}
