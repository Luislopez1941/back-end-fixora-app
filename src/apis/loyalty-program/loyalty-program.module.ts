import { Module } from '@nestjs/common';
import { LoyaltyProgramService } from './loyalty-program.service';
import { LoyaltyProgramController } from './loyalty-program.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { JwtModule } from '@nestjs/jwt';
import { WalletModule } from '../wallet/wallet.module';
import { AppJwtGuard } from '../erp-integration/app-jwt.guard';
import { LoyaltyEngineService } from './loyalty-engine.service';

@Module({
  imports: [PrismaModule, WalletModule, JwtModule.register({ secret: process.env.JWT_SECRET || 'tu-secreto-super-secreto' })],
  controllers: [LoyaltyProgramController],
  providers: [LoyaltyProgramService, LoyaltyEngineService, AppJwtGuard],
  exports: [LoyaltyProgramService, LoyaltyEngineService],
})
export class LoyaltyProgramModule {}
