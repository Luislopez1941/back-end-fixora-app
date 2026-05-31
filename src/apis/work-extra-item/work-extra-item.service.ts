import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  WorkExtraPurchaser,
  WorkExtraSourceType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SupabaseStorageService } from '../storage/supabase-storage.service';
import { CreateWorkExtraItemDto } from './dto/create-work-extra-item.dto';
import { UpdateWorkExtraItemDto } from './dto/update-work-extra-item.dto';

const SOURCE_TYPES = ['job', 'reservation', 'proposal'] as const;
type SourceType = (typeof SOURCE_TYPES)[number];

@Injectable()
export class WorkExtraItemService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: SupabaseStorageService,
  ) {}

  private normalizeSourceType(type: string): SourceType {
    const normalized = (type || '').trim().toLowerCase();
    if (!SOURCE_TYPES.includes(normalized as SourceType)) {
      throw new BadRequestException(
        'source_type inválido. Usa job, reservation o proposal.',
      );
    }
    return normalized as SourceType;
  }

  private sourceField(sourceType: SourceType) {
    return {
      job: 'job_id',
      reservation: 'reservation_id',
      proposal: 'proposal_id',
    }[sourceType] as 'job_id' | 'reservation_id' | 'proposal_id';
  }

  private async assertCanManageSource(
    sourceType: SourceType,
    sourceId: number,
    userId: number,
  ) {
    if (sourceType === 'reservation') {
      const reservation = await this.prisma.reservation.findUnique({
        where: { id: sourceId },
        select: { id: true, issuer_id: true, receiver_id: true },
      });
      if (!reservation) {
        throw new NotFoundException(`Cita con ID ${sourceId} no encontrada`);
      }
      if (userId !== reservation.receiver_id && userId !== reservation.issuer_id) {
        throw new ForbiddenException('No tienes acceso a esta cita');
      }
      return;
    }

    if (sourceType === 'job') {
      const job = await this.prisma.job.findUnique({
        where: { id: sourceId },
        select: { id: true, id_user: true, receiver_id: true, issuer_id: true },
      });
      if (!job) {
        throw new NotFoundException(`Trabajo con ID ${sourceId} no encontrado`);
      }
      const allowed = [job.id_user, job.receiver_id, job.issuer_id].filter(Boolean);
      if (!allowed.includes(userId)) {
        throw new ForbiddenException('No tienes acceso a este trabajo');
      }
      return;
    }

    const proposal = await this.prisma.jobProposal.findUnique({
      where: { id: sourceId },
      select: { id: true, issuer_id: true, receiver_id: true, user_id: true },
    });
    if (!proposal) {
      throw new NotFoundException(`Propuesta con ID ${sourceId} no encontrada`);
    }
    const allowed = [proposal.issuer_id, proposal.receiver_id, proposal.user_id];
    if (!allowed.includes(userId)) {
      throw new ForbiddenException('No tienes acceso a esta propuesta');
    }
  }

  private async resolvePhotoUrl(
    dto: CreateWorkExtraItemDto | UpdateWorkExtraItemDto,
    prefix: string,
    current?: string | null,
  ) {
    if (dto.photo_base64?.trim()) {
      return this.storage.uploadWorkExtraItemPhoto(
        dto.photo_base64.trim(),
        prefix,
      );
    }
    if (dto.photo_url?.trim()) {
      return dto.photo_url.trim();
    }
    return current ?? null;
  }

  private serializeItem(item: {
    id: number;
    source_type: WorkExtraSourceType;
    job_id: number | null;
    reservation_id: number | null;
    proposal_id: number | null;
    title: string;
    description: string | null;
    unit_price: Prisma.Decimal;
    quantity: Prisma.Decimal;
    currency: string;
    photo_url: string | null;
    purchased_by: WorkExtraPurchaser;
    created_by_user_id: number;
    sort_order: number;
    created_at: Date;
    updated_at: Date;
  }) {
    const unit = Number(item.unit_price);
    const qty = Number(item.quantity);
    return {
      ...item,
      unit_price: unit,
      quantity: qty,
      line_total: Number((unit * qty).toFixed(2)),
      purchased_by_label:
        item.purchased_by === 'provider'
          ? 'Lo compra el profesional'
          : 'Lo paga el cliente',
    };
  }

  async listBySource(sourceTypeRaw: string, sourceId: number) {
    const sourceType = this.normalizeSourceType(sourceTypeRaw);
    if (!Number.isInteger(sourceId) || sourceId <= 0) {
      throw new BadRequestException('sourceId inválido');
    }

    const field = this.sourceField(sourceType);
    const items = await this.prisma.workExtraItem.findMany({
      where: { [field]: sourceId, source_type: sourceType },
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
    });

    const serialized = items.map((item) => this.serializeItem(item));
    const clientTotal = serialized
      .filter((item) => item.purchased_by === 'client')
      .reduce((sum, item) => sum + item.line_total, 0);

    return {
      status: 'success',
      message: 'Materiales extra obtenidos',
      data: serialized,
      summary: {
        count: serialized.length,
        client_pay_total: Number(clientTotal.toFixed(2)),
      },
    };
  }

  async create(
    sourceTypeRaw: string,
    sourceId: number,
    dto: CreateWorkExtraItemDto,
  ) {
    const sourceType = this.normalizeSourceType(sourceTypeRaw);
    await this.assertCanManageSource(sourceType, sourceId, dto.created_by_user_id);

    const field = this.sourceField(sourceType);
    const prefix = `extra-${sourceType}-${sourceId}-${Date.now()}`;
    const photoUrl = await this.resolvePhotoUrl(dto, prefix);

    const item = await this.prisma.workExtraItem.create({
      data: {
        source_type: sourceType,
        [field]: sourceId,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        unit_price: new Prisma.Decimal(dto.unit_price),
        quantity: new Prisma.Decimal(dto.quantity ?? 1),
        currency: dto.currency?.trim() || 'MXN',
        photo_url: photoUrl,
        purchased_by: dto.purchased_by as WorkExtraPurchaser,
        created_by_user_id: dto.created_by_user_id,
        sort_order: dto.sort_order ?? 0,
      },
    });

    return {
      status: 'success',
      message: 'Material extra agregado',
      data: this.serializeItem(item),
    };
  }

  async update(id: number, userId: number, dto: UpdateWorkExtraItemDto) {
    const existing = await this.prisma.workExtraItem.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Material extra con ID ${id} no encontrado`);
    }

    const sourceId =
      existing.reservation_id ?? existing.job_id ?? existing.proposal_id;
    if (!sourceId) {
      throw new BadRequestException('Material extra sin origen válido');
    }

    await this.assertCanManageSource(existing.source_type, sourceId, userId);

    const prefix = `extra-${existing.source_type}-${sourceId}-${id}`;
    const photoUrl = await this.resolvePhotoUrl(dto, prefix, existing.photo_url);

    const item = await this.prisma.workExtraItem.update({
      where: { id },
      data: {
        ...(dto.title != null ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.unit_price != null
          ? { unit_price: new Prisma.Decimal(dto.unit_price) }
          : {}),
        ...(dto.quantity != null
          ? { quantity: new Prisma.Decimal(dto.quantity) }
          : {}),
        ...(dto.currency != null ? { currency: dto.currency.trim() } : {}),
        ...(dto.purchased_by != null
          ? { purchased_by: dto.purchased_by as WorkExtraPurchaser }
          : {}),
        ...(dto.sort_order != null ? { sort_order: dto.sort_order } : {}),
        ...(photoUrl !== existing.photo_url ? { photo_url: photoUrl } : {}),
        updated_at: new Date(),
      },
    });

    return {
      status: 'success',
      message: 'Material extra actualizado',
      data: this.serializeItem(item),
    };
  }

  async remove(id: number, userId: number) {
    const existing = await this.prisma.workExtraItem.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Material extra con ID ${id} no encontrado`);
    }

    const sourceId =
      existing.reservation_id ?? existing.job_id ?? existing.proposal_id;
    if (!sourceId) {
      throw new BadRequestException('Material extra sin origen válido');
    }

    await this.assertCanManageSource(existing.source_type, sourceId, userId);

    await this.prisma.workExtraItem.delete({ where: { id } });

    return {
      status: 'success',
      message: 'Material extra eliminado',
      data: { id },
    };
  }
}
