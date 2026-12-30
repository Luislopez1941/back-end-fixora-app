/**
 * Acredita (o descuenta) crédito promocional del monedero a un usuario — uso de administración, con motivo
 * obligatorio. El movimiento queda en el libro con created_by y la clave de idempotencia dada (correrlo dos veces con
 * la misma clave no acredita dos veces). Requiere haber compilado (npm run build / nest start).
 *
 * Uso: node scripts/wallet-credit.js <userId> <pesos> "<motivo>" <clave-unica> [adminUserId]
 *   pesos negativo = ajuste a la baja (no deja saldo negativo)
 * Ejemplo: node scripts/wallet-credit.js 1 50 "Bono de bienvenida campaña noviembre" promo-nov-2026-u1
 */
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/src/app.module');
const { WalletService } = require('../dist/src/apis/wallet/wallet.service');

(async () => {
  const [userId, pesos, reason, key, adminId] = process.argv.slice(2);
  const cents = Math.round(Number(pesos) * 100);
  if (!userId || !Number.isFinite(cents) || cents === 0 || !reason?.trim() || !key) {
    console.error('Uso: node scripts/wallet-credit.js <userId> <pesos> "<motivo>" <clave-unica> [adminUserId]');
    process.exit(1);
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const wallet = app.get(WalletService);
  const common = {
    userId: Number(userId),
    amountCents: Math.abs(cents),
    reason: reason.trim(),
    idempotencyKey: `admin:${key}`,
    referenceType: 'admin',
    createdBy: adminId ? Number(adminId) : undefined,
  };
  const res = cents > 0 ? await wallet.credit({ ...common, kind: 'admin_adjustment' }) : await wallet.debit({ ...common, kind: 'admin_adjustment' });
  console.log(res.created ? `Listo: movimiento ${res.transaction.id}, saldo ${res.transaction.balance_after_cents / 100} MXN` : 'Ya existía un movimiento con esa clave; no se repitió.');
  await app.close();
  process.exit(0);
})().catch((error) => {
  console.error(error?.message || error);
  process.exit(1);
});
