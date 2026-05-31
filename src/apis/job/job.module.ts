import { Module } from '@nestjs/common';
import { JobService } from './job.service';
import { JobController } from './job.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { GoogleMapsModule } from '../google-maps/google-maps.module';

@Module({
  imports: [PrismaModule, GoogleMapsModule],
  controllers: [JobController],
  providers: [JobService],
  exports: [JobService],
})
export class JobModule {}
