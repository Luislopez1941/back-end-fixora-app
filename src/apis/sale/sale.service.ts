import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SaleStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { UpdateSaleDto } from './dto/update-sale.dto';

const SALE_STATUSES = ['draft', 'pending', 'paid', 'cancelled', 'refunded'] as const;

@Injectable()
export class SaleService {
  constructor(private readonly prisma: PrismaService) {}

  create(createSaleDto: CreateSaleDto) {
    return 'This action adds a new sale';
  }

  private saleInclude = {
    customer: {
      select: {
        id: true,
        first_name: true,
        first_surname: true,
        email: true,
        phone: true,
      },
    },
    seller: {
      select: {
        id: true,
        first_name: true,
        first_surname: true,
        email: true,
        phone: true,
      },
    },
    lines: {
      include: {
        catalogItem: {
          select: {
            id: true,
            title: true,
            item_type: true,
            currency: true,
          },
        },
      },
      orderBy: { line_no: 'asc' as const },
    },
    reservation: { select: { id: true, status: true, date: true } },
    paymentMethodType: { select: { id: true, code: true, name: true } },
    invoice: true,
  } satisfies Prisma.SaleInclude;

  async findByTypeAndId(
    type: string,
    id: number,
    saleStatus?: string,
  ) {
    const normalized = (type || '').trim().toLowerCase();
    if (!['user', 'company', 'company_branch'].includes(normalized)) {
      throw new BadRequestException(
        'type inválido. Usa `user`, `company` o `company_branch`.',
      );
    }
    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestException('id inválido.');
    }

    let where: Prisma.SaleWhereInput;

    if (normalized === 'user') {
      const user = await this.prisma.user.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!user) {
        throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
      }
      where = {
        OR: [{ customer_user_id: id }, { seller_user_id: id }],
      };
    } else if (normalized === 'company') {
      const company = await this.prisma.company.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!company) {
        throw new NotFoundException(`Empresa con ID ${id} no encontrada`);
      }
      where = { company_id: id };
    } else {
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!branch) {
        throw new NotFoundException(`Sucursal con ID ${id} no encontrada`);
      }
      where = { branch_id: id };
    }

    if (saleStatus?.trim()) {
      const status = saleStatus.trim().toLowerCase();
      if (!SALE_STATUSES.includes(status as (typeof SALE_STATUSES)[number])) {
        throw new BadRequestException(
          `sale_status inválido. Usa: ${SALE_STATUSES.join(', ')}`,
        );
      }
      where = { ...where, status: status as SaleStatus };
    }

    // Tope de seguridad: las más recientes primero (índices seller/customer + created_at)
    const sales = await this.prisma.sale.findMany({
      where,
      include: this.saleInclude,
      orderBy: { created_at: 'desc' },
      take: 500,
    });

    const grouped = {
      paid: sales.filter((s) => s.status === 'paid'),
      pending: sales.filter((s) => s.status === 'pending' || s.status === 'draft'),
      cancelled: sales.filter(
        (s) => s.status === 'cancelled' || s.status === 'refunded',
      ),
    };

    return {
      status: 'success',
      message:
        sales.length === 0
          ? 'No hay ventas para este alcance'
          : `Se encontraron ${sales.length} venta(s)`,
      scope: { type: normalized, id, sale_status: saleStatus ?? 'all' },
      data: sales,
      count: sales.length,
      summary: {
        paid_count: grouped.paid.length,
        pending_count: grouped.pending.length,
        cancelled_count: grouped.cancelled.length,
      },
    };
  }

  async findOne(id: number) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: this.saleInclude,
    });
    if (!sale) {
      throw new NotFoundException(`Venta con ID ${id} no encontrada`);
    }
    return {
      status: 'success',
      message: 'Venta obtenida',
      data: sale,
    };
  }

  findAll() {
    return `This action returns all sale`;
  }

  update(id: number, updateSaleDto: UpdateSaleDto) {
    return `This action updates a #${id} sale`;
  }

  remove(id: number) {
    return `This action removes a #${id} sale`;
  }
}
