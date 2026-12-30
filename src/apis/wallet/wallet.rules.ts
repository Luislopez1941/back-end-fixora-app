/**
 * Reglas de acreditación automática del monedero (fase 1: crédito promocional, no retirable). Montos en centavos:
 * cámbialos aquí. Cada regla tiene su clave de idempotencia, así que un mismo logro nunca acredita dos veces.
 */
export const WALLET_RULES = {
  /** Perfil completo: foto, descripción y al menos una especialidad */
  profileComplete: { amountCents: 5000, reason: 'Bono por completar tu perfil' },
  /** Primer trabajo o cita completada y pagada */
  firstPaidJob: { amountCents: 3000, reason: 'Bono por tu primer trabajo completado' },
  /** Cada 10 trabajos/citas completados */
  milestone: { every: 10, amountCents: 10000, reason: (n: number) => `Bono por ${n} trabajos completados` },
} as const;

export const walletKeys = {
  profileComplete: (userId: number) => `profile_complete:${userId}`,
  firstPaidJob: (userId: number) => `first_paid_job:${userId}`,
  milestone: (userId: number, n: number) => `milestone:${userId}:${n}`,
};
