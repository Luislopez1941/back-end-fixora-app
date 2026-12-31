import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { IncomeService } from './income.service';
import { IncomeController } from './income.controller';
import { PrismaService } from '../../../prisma/prisma.service';
import { AppJwtGuard } from '../../erp-integration/app-jwt.guard';

@Module({
  imports: [
    // Mismo secreto con el que /auth firma el token de la app (igual que inventario, pedidos y tiendas)
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'tu-secreto-super-secreto',
    }),
  ],
  controllers: [IncomeController],
  providers: [IncomeService, PrismaService, AppJwtGuard],
})
export class IncomeModule {}
