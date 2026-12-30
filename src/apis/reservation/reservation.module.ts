import { Module } from '@nestjs/common';
import { ReservationService } from './reservation.service';
import { ReservationController } from './reservation.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { GoogleMapsModule } from '../google-maps/google-maps.module';
import { NotificationModule } from '../notification/notification.module';
import { SocketModule } from '../socket/socket.module';
import { WalletModule } from '../wallet/wallet.module';
import { PromotionsModule } from '../promotions/promotions.module';
import { LoyaltyProgramModule } from '../loyalty-program/loyalty-program.module';

@Module({
  imports: [PrismaModule, GoogleMapsModule, NotificationModule, SocketModule, WalletModule, PromotionsModule, LoyaltyProgramModule],
  controllers: [ReservationController],
  providers: [ReservationService],
  exports: [ReservationService],
})
export class ReservationModule {}
