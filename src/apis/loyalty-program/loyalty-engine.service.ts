import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma, WalletBucket, WalletTransactionKind } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { WalletService } from '../wallet/wallet.service';
import { SyncOutboxService } from '../sync-outbox/sync-outbox.service';

/** Configuración de fidelidad del profesional (tabla loyalty_configs); sin fila = modo visitas por defecto. */
export type LoyaltyConfigValue = {
  mode: 'visits' | 'points';
  points_per_amount: number;
  amount_per_points: number;
  point_value_cents: number;
  min_points_to_redeem: number;
  max_redeem_percent: number | null;
  visit_reward_points: number | null;
  points_expire_days: number | null;
  is_active: boolean;
};

export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfigValue = {
  mode: 'visits',
  points_per_amount: 1,
  amount_per_points: 10,
  point_value_cents: 100,
  min_points_to_redeem: 0,
  max_redeem_percent: null,
  visit_reward_points: null,
  points_expire_days: null,
  is_active: true,
};

/** Puntos que gana el cliente por un pago: X puntos por cada $Y (enteros, sin fracciones). */
export const pointsForPayment = (paidCents: number, cfg: Pick<LoyaltyConfigValue, 'points_per_amount' | 'amount_per_points'>) =>
  paidCents > 0 && cfg.amount_per_points > 0 && cfg.points_per_amount > 0
    ? Math.floor(paidCents / (cfg.amount_per_points * 100)) * cfg.points_per_amount
    : 0;

/**
 * Canje de puntos sobre lo que queda del precio: respeta el mínimo para canjear, el tope % del profesional y que el
 * precio no quede negativo. Devuelve centavos descontados y puntos usados (redondeo de puntos hacia arriba).
 */
export function pointsRedemption(
  requestedPoints: number,
  balance: number,
  remainingCents: number,
  originalCents: number,
  cfg: Pick<LoyaltyConfigValue, 'point_value_cents' | 'min_points_to_redeem' | 'max_redeem_percent'>,
) {
  const points = Math.min(Math.max(0, Math.floor(requestedPoints)), balance);
  if (points <= 0 || points < cfg.min_points_to_redeem || cfg.point_value_cents <= 0) return { cents: 0, points: 0 };
  const cap = cfg.max_redeem_percent ? Math.floor((originalCents * cfg.max_redeem_percent) / 100) : originalCents;
  const cents = Math.min(points * cfg.point_value_cents, remainingCents, cap);
  return { cents, points: cents > 0 ? Math.ceil(cents / cfg.point_value_cents) : 0 };
}

/**
 * Motor de fidelidad: cuenta visitas (una por cita), da puntos por monto pagado (al monedero del cliente, cubo
 * "points" con el profesional), los vence según la vigencia del profesional y calcula su canje al reservar.
 * Nunca hace fallar a quien lo llama (completar una cita no se cae por la fidelidad).
 */
@Injectable()
export class LoyaltyEngineService {
  private readonly logger = new Logger(LoyaltyEngineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly wallet: WalletService,
    @Optional() private readonly outbox?: SyncOutboxService,
  ) {}

  async getConfig(professionalId: number): Promise<LoyaltyConfigValue & { saved: boolean }> {
    try {
      const row = await this.prisma.loyaltyConfig.findUnique({ where: { user_id: professionalId } });
      if (!row) return { ...DEFAULT_LOYALTY_CONFIG, saved: false };
      return {
        mode: row.mode === 'points' ? 'points' : 'visits',
        points_per_amount: row.points_per_amount,
        amount_per_points: row.amount_per_points,
        point_value_cents: row.point_value_cents,
        min_points_to_redeem: row.min_points_to_redeem,
        max_redeem_percent: row.max_redeem_percent,
        visit_reward_points: row.visit_reward_points,
        points_expire_days: row.points_expire_days,
        is_active: row.is_active,
        saved: true,
      };
    } catch {
      return { ...DEFAULT_LOYALTY_CONFIG, saved: false };
    }
  }

  async saveConfig(professionalId: number, dto: Partial<LoyaltyConfigValue>) {
    const ints: (keyof LoyaltyConfigValue)[] = ['points_per_amount', 'amount_per_points', 'point_value_cents', 'min_points_to_redeem'];
    for (const k of ints) {
      const v = dto[k];
      if (v != null && (!Number.isInteger(v) || (v as number) < 0)) throw new BadRequestException(`Valor no válido: ${k}`);
    }
    if (dto.max_redeem_percent != null && (dto.max_redeem_percent < 1 || dto.max_redeem_percent > 100)) {
      throw new BadRequestException('El tope de canje debe ser de 1 a 100%');
    }
    if (dto.points_expire_days != null && dto.points_expire_days < 1) {
      throw new BadRequestException('La vigencia debe ser de al menos 1 día (o sin vencimiento)');
    }
    const data: Prisma.LoyaltyConfigUncheckedCreateInput = { user_id: professionalId };
    (Object.keys(DEFAULT_LOYALTY_CONFIG) as (keyof LoyaltyConfigValue)[]).forEach((k) => {
      if (dto[k] !== undefined) (data as any)[k] = dto[k];
    });
    try {
      const { user_id, ...update } = data;
      const row = await this.prisma.loyaltyConfig.upsert({ where: { user_id: professionalId }, update, create: data });
      await this.outbox?.enqueue({ entity: 'loyalty_config', operation: 'update', localId: row.id, ownerUserId: professionalId, payload: row });
      return { status: 'success', data: row };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021') {
        throw new BadRequestException('Falta aplicar la migración de fidelidad en la base de datos');
      }
      throw error;
    }
  }

  /** Cita completada y cobrada: suma la visita (una vez por cita) y/o los puntos por el monto pagado. */
  async onReservationCompleted(input: { reservationId: number; professionalId: number; clientId: number; paidCents: number }) {
    try {
      const cfg = await this.getConfig(input.professionalId);
      if (!cfg.is_active) return;

      if (cfg.mode === 'points') {
        const points = pointsForPayment(input.paidCents, cfg);
        if (points > 0) {
          await this.wallet.credit({
            userId: input.clientId,
            amountCents: points,
            bucket: WalletBucket.points,
            scopeUserId: input.professionalId,
            kind: WalletTransactionKind.reward,
            reason: `Puntos por tu cita (${points} pts)`,
            idempotencyKey: `loyalty_points:${input.reservationId}`,
            referenceType: 'reservation',
            referenceId: input.reservationId,
            expiresAt: cfg.points_expire_days ? new Date(Date.now() + cfg.points_expire_days * 86_400_000) : null,
          });
        }
        return;
      }

      // Modo visitas: una visita por cita (la tabla loyalty_visits no deja contar dos veces la misma)
      const program = await this.prisma.loyaltyProgram.findUnique({ where: { professional_id: input.professionalId } });
      if (!program?.is_active) return;
      try {
        await this.prisma.loyaltyVisit.create({
          data: { reservation_id: input.reservationId, professional_id: input.professionalId, client_id: input.clientId },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return; // ya contada
        throw error;
      }
      const progress = await this.prisma.loyaltyProgress.upsert({
        where: { program_id_client_id: { program_id: program.id, client_id: input.clientId } },
        update: { visits_count: { increment: 1 }, updated_at: new Date() },
        create: { program_id: program.id, client_id: input.clientId, visits_count: 1 },
      });
      const required = Math.max(program.required_visits, 1);
      if (progress.visits_count % required === 0) {
        await this.prisma.loyaltyProgress.update({
          where: { id: progress.id },
          data: { rewards_available: { increment: 1 }, updated_at: new Date() },
        });
        if (cfg.visit_reward_points) {
          await this.wallet.credit({
            userId: input.clientId,
            amountCents: cfg.visit_reward_points,
            bucket: WalletBucket.points,
            scopeUserId: input.professionalId,
            kind: WalletTransactionKind.reward,
            reason: `Premio por ${progress.visits_count} visitas`,
            idempotencyKey: `loyalty_visit_reward:${program.id}:${input.clientId}:${progress.visits_count}`,
            referenceType: 'loyalty_program',
            referenceId: program.id,
            expiresAt: cfg.points_expire_days ? new Date(Date.now() + cfg.points_expire_days * 86_400_000) : null,
          });
        }
      }
    } catch (error) {
      this.logger.warn(`Fidelidad no aplicada (cita ${input.reservationId}): ${(error as Error)?.message}`);
    }
  }

  /**
   * Vence los puntos ganados cuya vigencia pasó (se consumen primero los más viejos): lo vencido que todavía quede en
   * el saldo sale con un movimiento "expiration" idempotente.
   */
  async expirePoints(clientId: number, professionalId: number) {
    try {
      const wallet = await this.prisma.wallet.findUnique({ where: { user_id: clientId } });
      if (!wallet) return;
      const balanceRow = await this.prisma.walletScopedBalance.findUnique({
        where: { wallet_id_bucket_scope_user_id: { wallet_id: wallet.id, bucket: WalletBucket.points, scope_user_id: professionalId } },
      });
      const balance = balanceRow?.balance ?? 0;
      if (balance <= 0) return;
      const now = new Date();
      const [stillValid, lastExpired] = await Promise.all([
        this.prisma.walletTransaction.aggregate({
          where: {
            wallet_id: wallet.id,
            bucket: WalletBucket.points,
            scope_user_id: professionalId,
            amount_cents: { gt: 0 },
            OR: [{ expires_at: null }, { expires_at: { gt: now } }],
          },
          _sum: { amount_cents: true },
        }),
        this.prisma.walletTransaction.findFirst({
          where: { wallet_id: wallet.id, bucket: WalletBucket.points, scope_user_id: professionalId, amount_cents: { gt: 0 }, expires_at: { lte: now } },
          orderBy: { id: 'desc' },
          select: { id: true },
        }),
      ]);
      const expired = balance - (stillValid._sum.amount_cents ?? 0);
      if (expired > 0 && lastExpired) {
        await this.wallet.debit({
          userId: clientId,
          amountCents: expired,
          bucket: WalletBucket.points,
          scopeUserId: professionalId,
          kind: WalletTransactionKind.expiration,
          reason: `Vencieron ${expired} puntos`,
          idempotencyKey: `loyalty_expire:${wallet.id}:${professionalId}:${lastExpired.id}`,
        });
      }
    } catch (error) {
      this.logger.warn(`No se pudieron vencer puntos: ${(error as Error)?.message}`);
    }
  }

  /** Puntos de un cliente con un profesional (vence primero lo que corresponda). */
  async getClientPoints(clientId: number, professionalId: number) {
    const cfg = await this.getConfig(professionalId);
    await this.expirePoints(clientId, professionalId);
    let balance = 0;
    let expiringSoon = 0;
    try {
      const wallet = await this.prisma.wallet.findUnique({ where: { user_id: clientId } });
      if (wallet) {
        const row = await this.prisma.walletScopedBalance.findUnique({
          where: { wallet_id_bucket_scope_user_id: { wallet_id: wallet.id, bucket: WalletBucket.points, scope_user_id: professionalId } },
        });
        balance = row?.balance ?? 0;
        const soon = await this.prisma.walletTransaction.aggregate({
          where: {
            wallet_id: wallet.id,
            bucket: WalletBucket.points,
            scope_user_id: professionalId,
            amount_cents: { gt: 0 },
            expires_at: { gt: new Date(), lte: new Date(Date.now() + 7 * 86_400_000) },
          },
          _sum: { amount_cents: true },
        });
        expiringSoon = Math.min(balance, soon._sum.amount_cents ?? 0);
      }
    } catch {
      // Tablas del monedero aún sin crear: 0 puntos
    }
    return {
      status: 'success',
      data: {
        mode: cfg.mode,
        is_active: cfg.is_active,
        points: balance,
        value_cents: balance * cfg.point_value_cents,
        point_value_cents: cfg.point_value_cents,
        min_points_to_redeem: cfg.min_points_to_redeem,
        max_redeem_percent: cfg.max_redeem_percent,
        points_expire_days: cfg.points_expire_days,
        expiring_in_7_days: expiringSoon,
        earn_rule: cfg.mode === 'points' ? { points: cfg.points_per_amount, per_amount: cfg.amount_per_points } : null,
      },
    };
  }
}
