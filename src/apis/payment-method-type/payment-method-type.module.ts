import { Module } from '@nestjs/common';
import { PaymentMethodTypeService } from './payment-method-type.service';
import { PaymentMethodTypeController } from './payment-method-type.controller';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [PaymentMethodTypeController],
  providers: [PaymentMethodTypeService],
})
export class PaymentMethodTypeModule {}
