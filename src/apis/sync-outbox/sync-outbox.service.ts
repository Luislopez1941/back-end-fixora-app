import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type OutboxEntity = 'promotion' | 'coupon' | 'discount_settings' | 'loyalty_config';
export type OutboxOperation = 'create' | 'update' | 'delete';

/**
 * Cambios pendientes de enviar al ERP (patrón outbox, compatible con el SyncOutbox del ERP).
 * Hoy solo se registran; el envío se hará cuando exista la conexión. Nunca rompe la operación principal:
 * si la tabla aún no existe o falla la escritura, solo se registra en el log.
 * Canjes de cupón, movimientos del monedero y visitas son de solo-agregar y se sincronizan leyendo sus tablas.
 */
@Injectable()
export class SyncOutboxService {
  private readonly logger = new Logger(SyncOutboxService.name);

  constructor(private readonly prisma: PrismaService) {}

  async enqueue(input: { entity: OutboxEntity; operation: OutboxOperation; localId: number; ownerUserId: number; payload: unknown }) {
    try {
      await this.prisma.syncOutbox.create({
        data: {
          entity: input.entity,
          operation: input.operation,
          local_id: input.localId,
          owner_user_id: input.ownerUserId,
          payload: JSON.parse(JSON.stringify(input.payload ?? null)) as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021') return;
      this.logger.warn(`No se pudo registrar ${input.entity}:${input.localId} en sync_outbox: ${(error as Error).message}`);
    }
  }
}
