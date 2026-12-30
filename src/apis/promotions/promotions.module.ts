import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../../prisma/prisma.module';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { PromotionsController } from './promotions.controller';
import { PromotionsService } from './promotions.service';

@Module({
  imports: [
    PrismaModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'tu-secreto-super-secreto',
    }),
  ],
  controllers: [PromotionsController],
  providers: [PromotionsService, AppJwtGuard],
  exports: [PromotionsService],
})
export class PromotionsModule {}
