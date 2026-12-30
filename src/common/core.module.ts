import { Global, Module } from '@nestjs/common';
import { AppCacheService } from './cache/app-cache.service';
import { JobQueueService } from './jobs/job-queue.service';

/** Servicios de infraestructura disponibles en toda la app: caché (Redis/memoria) y cola de trabajos. */
@Global()
@Module({
  providers: [AppCacheService, JobQueueService],
  exports: [AppCacheService, JobQueueService],
})
export class CoreModule {}
