import { Injectable } from '@nestjs/common';
import { CreateIncomeDto } from './dto/create-income.dto';
import { UpdateIncomeDto } from './dto/update-income.dto';
import { GetSalesTotalDto, PeriodType } from './dto/get-sales-total.dto';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class IncomeService {
  constructor(private readonly prisma: PrismaService) {}

  create(createIncomeDto: CreateIncomeDto) {
    return 'This action adds a new income';
  }

  findAll() {
    return `This action returns all income`;
  }

  findOne(id: number) {
    return `This action returns a #${id} income`;
  }

  update(id: number, updateIncomeDto: UpdateIncomeDto) {
    return `This action updates a #${id} income`;
  }

  remove(id: number) {
    return `This action removes a #${id} income`;
  }

  async getSalesTotal(dto: GetSalesTotalDto) {
    const { userId, period } = dto;
    const now = new Date();
    let startDate: Date;

    switch (period) {
      case PeriodType.DAY:
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        break;
      case PeriodType.WEEK:
        const dayOfWeek = now.getDay();
        const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        startDate = new Date(now);
        startDate.setDate(now.getDate() - diff);
        startDate.setHours(0, 0, 0, 0);
        break;
      case PeriodType.MONTH:
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case PeriodType.YEAR:
        startDate = new Date(now.getFullYear(), 0, 1);
        break;
      default:
        throw new Error('Invalid period type');
    }

    const sales = await this.prisma.sale.findMany({
      where: {
        seller_user_id: userId,
        status: 'paid',
        created_at: {
          gte: startDate,
          lte: now,
        },
      },
      select: {
        total: true,
      },
    });

    const totalSales = sales.reduce(
      (sum, sale) => sum + Number(sale.total),
      0,
    );

    return {
      userId,
      period,
      startDate,
      endDate: now,
      totalSales,
      salesCount: sales.length,
    };
  }
}
