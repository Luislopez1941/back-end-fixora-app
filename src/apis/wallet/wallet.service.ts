import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma, WalletBucket, WalletTransactionKind } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { WALLET_RULES, walletKeys } from './wallet.rules';

type MoveInput = {
  userId: number;
  amountCents: number;
  kind: WalletTransactionKind;
  reason: string;
  idempotencyKey: string;
  bucket?: WalletBucket;
  referenceType?: string;
  referenceId?: number;
  metadata?: Prisma.InputJsonValue;
  createdBy?: number;
};

const BALANCE_FIELD: Record<'promotional' | 'withdrawable', 'promotional_balance_cents' | 'withdrawable_balance_cents'> = {
  promotional: 'promotional_balance_cents',
  withdrawable: 'withdrawable_balance_cents',
};

/**
 * Monedero. Cada movimiento se guarda en el libro (append-only) y actualiza el saldo del cubo en la MISMA
 * transacción; el saldo nunca queda negativo (la actualización es condicional y la tabla tiene CHECK). Las claves
 * de idempotencia evitan acreditar o cobrar dos veces el mismo evento.
 */
@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(private readonly prisma: PrismaService) {}

  private async ensureWallet(tx: Prisma.TransactionClient | PrismaService, userId: number) {
    return tx.wallet.upsert({ where: { user_id: userId }, update: {}, create: { user_id: userId } });
  }

  /**
   * Aplica un movimiento dentro de una transacción ya abierta: actualiza el saldo con condición (sin quedar negativo)
   * y escribe el movimiento. Puntos: saldo por profesional (scope_user_id) en wallet_scoped_balances.
   */
  async applyMoveInTx(tx: Prisma.TransactionClient, input: MoveInput & { expiresAt?: Date | null; scopeUserId?: number | null }) {
    const bucket = input.bucket ?? WalletBucket.promotional;
    const wallet = await this.ensureWallet(tx, input.userId);
    let balanceAfter: number;

    if (bucket === WalletBucket.points) {
      if (!input.scopeUserId) throw new BadRequestException('Los puntos necesitan el profesional al que pertenecen');
      const key = { wallet_id_bucket_scope_user_id: { wallet_id: wallet.id, bucket, scope_user_id: input.scopeUserId } };
      await tx.walletScopedBalance.upsert({ where: key, update: {}, create: { wallet_id: wallet.id, bucket, scope_user_id: input.scopeUserId } });
      const updated = await tx.walletScopedBalance.updateMany({
        where: {
          wallet_id: wallet.id,
          bucket,
          scope_user_id: input.scopeUserId,
          ...(input.amountCents < 0 ? { balance: { gte: -input.amountCents } } : {}),
        },
        data: { balance: { increment: input.amountCents } },
      });
      if (updated.count !== 1) throw new BadRequestException('Puntos insuficientes');
      balanceAfter = (await tx.walletScopedBalance.findUniqueOrThrow({ where: key })).balance;
    } else {
      const field = BALANCE_FIELD[bucket as 'promotional' | 'withdrawable'];
      // Actualización condicional y atómica: si el saldo no alcanza, no cambia nada
      const updated = await tx.wallet.updateMany({
        where: {
          id: wallet.id,
          ...(input.amountCents < 0 ? { [field]: { gte: -input.amountCents } } : {}),
        },
        data: { [field]: { increment: input.amountCents }, updated_at: new Date() },
      });
      if (updated.count !== 1) throw new BadRequestException('Saldo insuficiente');
      balanceAfter = (await tx.wallet.findUniqueOrThrow({ where: { id: wallet.id } }))[field];
    }

    return tx.walletTransaction.create({
      data: {
        wallet_id: wallet.id,
        bucket,
        kind: input.kind,
        amount_cents: input.amountCents,
        balance_after_cents: balanceAfter,
        reason: input.reason.slice(0, 255),
        reference_type: input.referenceType ?? null,
        reference_id: input.referenceId ?? null,
        idempotency_key: input.idempotencyKey,
        metadata: input.metadata ?? undefined,
        created_by: input.createdBy ?? null,
        scope_user_id: input.scopeUserId ?? null,
        expires_at: input.expiresAt ?? null,
      },
    });
  }

  /** Movimiento genérico: positivo acredita, negativo descuenta. Devuelve el movimiento (nuevo o el ya existente). */
  private async move(input: MoveInput & { expiresAt?: Date | null; scopeUserId?: number | null }) {
    const bucket = input.bucket ?? WalletBucket.promotional;
    if (!Number.isInteger(input.amountCents) || input.amountCents === 0) {
      throw new BadRequestException('El monto debe ser un número entero de centavos distinto de 0');
    }
    if (bucket === WalletBucket.withdrawable) {
      // Fase 1: no se mueve dinero real
      throw new BadRequestException('El saldo retirable no está disponible todavía');
    }

    const existing = await this.prisma.walletTransaction.findUnique({ where: { idempotency_key: input.idempotencyKey } });
    if (existing) return { transaction: existing, created: false };

    try {
      const transaction = await this.prisma.$transaction((tx) => this.applyMoveInTx(tx, input));
      return { transaction, created: true };
    } catch (error) {
      // Dos peticiones con la misma clave a la vez: gana una y la otra devuelve el movimiento ya guardado
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const again = await this.prisma.walletTransaction.findUnique({ where: { idempotency_key: input.idempotencyKey } });
        if (again) return { transaction: again, created: false };
      }
      throw error;
    }
  }

  credit(input: Omit<MoveInput, 'amountCents'> & { amountCents: number; expiresAt?: Date | null; scopeUserId?: number | null }) {
    if (input.amountCents <= 0) throw new BadRequestException('El monto a acreditar debe ser mayor a 0');
    return this.move(input);
  }

  debit(input: Omit<MoveInput, 'amountCents' | 'kind'> & { amountCents: number; kind?: WalletTransactionKind; scopeUserId?: number | null }) {
    if (input.amountCents <= 0) throw new BadRequestException('El monto a descontar debe ser mayor a 0');
    return this.move({ ...input, kind: input.kind ?? WalletTransactionKind.spend, amountCents: -input.amountCents });
  }

  /** Saldo, progreso de las reglas y últimos movimientos del usuario (evalúa antes las reglas pendientes). */
  async getSummary(userId: number) {
    await this.evaluateRules(userId);
    const [wallet, completed] = await Promise.all([
      this.ensureWallet(this.prisma, userId),
      this.countCompletedWorks(userId),
    ]);
    const every = WALLET_RULES.milestone.every;
    return {
      status: 'success',
      data: {
        currency: wallet.currency,
        promotional_balance_cents: wallet.promotional_balance_cents,
        withdrawable_balance_cents: wallet.withdrawable_balance_cents,
        completed_works: completed,
        next_milestone: { at: (Math.floor(completed / every) + 1) * every, amount_cents: WALLET_RULES.milestone.amountCents },
        rules: {
          profile_complete_cents: WALLET_RULES.profileComplete.amountCents,
          first_paid_job_cents: WALLET_RULES.firstPaidJob.amountCents,
          milestone_every: every,
          milestone_cents: WALLET_RULES.milestone.amountCents,
        },
        profile_complete: await this.isProfileComplete(userId),
      },
    };
  }

  async listTransactions(userId: number, opts: { page?: number; limit?: number; kind?: string; from?: string; to?: string }) {
    const wallet = await this.ensureWallet(this.prisma, userId);
    const limit = Math.min(Math.max(Number(opts.limit) || 20, 1), 100);
    const page = Math.max(Number(opts.page) || 1, 1);
    const kinds = Object.values(WalletTransactionKind) as string[];
    const where: Prisma.WalletTransactionWhereInput = {
      wallet_id: wallet.id,
      ...(opts.kind && kinds.includes(opts.kind) ? { kind: opts.kind as WalletTransactionKind } : {}),
      ...(opts.from || opts.to
        ? { created_at: { ...(opts.from ? { gte: new Date(opts.from) } : {}), ...(opts.to ? { lte: new Date(opts.to) } : {}) } }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.walletTransaction.findMany({ where, orderBy: { created_at: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.walletTransaction.count({ where }),
    ]);
    return {
      status: 'success',
      data: {
        items: items.map(({ metadata, created_by, ...rest }) => rest),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    };
  }

  /** Perfil completo: foto, descripción y al menos una especialidad. */
  private async isProfileComplete(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { profilePhoto: true, description: true, professions: true },
    });
    const professions = Array.isArray(user?.professions) ? user!.professions : [];
    return !!user?.profilePhoto && !!user?.description?.trim() && professions.length > 0;
  }

  /**
   * Trabajos completados del profesional, contando una sola vez cita + trabajo ligado: citas completadas + trabajos
   * pagados que NO vienen de una cita.
   */
  async countCompletedWorks(userId: number) {
    const [appointments, jobs] = await Promise.all([
      this.prisma.reservation.count({ where: { receiver_id: userId, status: 'completed' } }),
      this.prisma.job.findMany({
        where: { assigned_professional_id: userId, status: { in: ['confirmed_payment', 'payment_completed'] } },
        select: { requirements: true },
      }),
    ]);
    const standaloneJobs = jobs.filter(
      (j) => ((j.requirements ?? {}) as Record<string, unknown>).reservation_id == null,
    ).length;
    return appointments + standaloneJobs;
  }

  /**
   * Aplica las reglas automáticas (idempotentes). Se llama al ver el monedero y al completar/pagar un trabajo o una
   * cita; nunca hace fallar a quien la llama. Devuelve lo acreditado en esta llamada (para avisar en la app).
   */
  async evaluateRules(userId: number) {
    const earned: { amount_cents: number; reason: string }[] = [];
    try {
      const award = async (key: string, amountCents: number, reason: string, kind: WalletTransactionKind) => {
        const res = await this.credit({ userId, amountCents, kind, reason, idempotencyKey: key, referenceType: 'rule' });
        if (res.created) earned.push({ amount_cents: amountCents, reason });
      };

      if (await this.isProfileComplete(userId)) {
        const r = WALLET_RULES.profileComplete;
        await award(walletKeys.profileComplete(userId), r.amountCents, r.reason, WalletTransactionKind.bonus);
      }

      const completed = await this.countCompletedWorks(userId);
      if (completed >= 1) {
        const r = WALLET_RULES.firstPaidJob;
        await award(walletKeys.firstPaidJob(userId), r.amountCents, r.reason, WalletTransactionKind.reward);
      }
      const m = WALLET_RULES.milestone;
      for (let n = m.every; n <= completed; n += m.every) {
        await award(walletKeys.milestone(userId, n), m.amountCents, m.reason(n), WalletTransactionKind.reward);
      }
    } catch (error) {
      this.logger.warn(`No se pudieron evaluar las reglas del monedero (usuario ${userId}): ${(error as Error)?.message}`);
    }
    return earned;
  }
}
