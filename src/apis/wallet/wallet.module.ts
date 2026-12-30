import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../../prisma/prisma.module';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

@Module({
  imports: [
    PrismaModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'tu-secreto-super-secreto',
    }),
  ],
  controllers: [WalletController],
  providers: [WalletService, AppJwtGuard],
  exports: [WalletService],
})
export class WalletModule {}
