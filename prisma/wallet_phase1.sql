-- Monedero fase 1 (crédito promocional, no retirable). ADITIVO e idempotente: se puede correr más de una vez.
-- Equivale a `npx prisma db push` con el schema.prisma actual (tablas wallets y wallet_transactions).

DO $$ BEGIN
  CREATE TYPE "WalletBucket" AS ENUM ('promotional', 'withdrawable');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "WalletTransactionKind" AS ENUM ('bonus', 'reward', 'refund', 'admin_adjustment', 'spend', 'expiration');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "wallets" (
  "id" SERIAL PRIMARY KEY,
  "user_id" INTEGER NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'MXN',
  "promotional_balance_cents" INTEGER NOT NULL DEFAULT 0,
  "withdrawable_balance_cents" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "wallets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  -- Nunca saldo negativo, aunque falle la aplicación
  CONSTRAINT "wallets_promotional_non_negative" CHECK ("promotional_balance_cents" >= 0),
  CONSTRAINT "wallets_withdrawable_non_negative" CHECK ("withdrawable_balance_cents" >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS "wallets_user_id_key" ON "wallets"("user_id");

CREATE TABLE IF NOT EXISTS "wallet_transactions" (
  "id" SERIAL PRIMARY KEY,
  "wallet_id" INTEGER NOT NULL,
  "bucket" "WalletBucket" NOT NULL DEFAULT 'promotional',
  "kind" "WalletTransactionKind" NOT NULL,
  "amount_cents" INTEGER NOT NULL,
  "balance_after_cents" INTEGER NOT NULL,
  "reason" VARCHAR(255) NOT NULL,
  "reference_type" VARCHAR(50),
  "reference_id" INTEGER,
  "idempotency_key" VARCHAR(191) NOT NULL,
  "metadata" JSONB,
  "created_by" INTEGER,
  "expires_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "wallet_transactions_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "wallet_transactions_idempotency_key_key" ON "wallet_transactions"("idempotency_key");
CREATE INDEX IF NOT EXISTS "wallet_transactions_wallet_id_created_at_idx" ON "wallet_transactions"("wallet_id", "created_at");
CREATE INDEX IF NOT EXISTS "wallet_transactions_kind_idx" ON "wallet_transactions"("kind");
