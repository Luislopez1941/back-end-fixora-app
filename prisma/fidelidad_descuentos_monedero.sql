-- Fidelidad, descuentos, cupones, monedero y preparación ERP — TODO en un archivo.
-- ADITIVO e idempotente: solo crea tipos, tablas, columnas e índices que falten; no borra ni modifica datos.
-- Se puede correr más de una vez. Incluye y reemplaza a wallet_phase1.sql.
-- Equivale a lo nuevo de schema.prisma (Wallet, WalletTransaction, WalletScopedBalance, DiscountSettings,
-- DiscountMeta, LoyaltyConfig, LoyaltyVisit, SyncOutbox).
-- Los índices de rendimiento van aparte en performance_indexes.sql (usan CONCURRENTLY y no pueden ir en transacción).

-- ───────── Tipos ─────────
DO $$ BEGIN
  CREATE TYPE "WalletBucket" AS ENUM ('promotional', 'withdrawable', 'points');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- Si el tipo ya existía de la fase 1 (sin 'points'), se agrega el valor
ALTER TYPE "WalletBucket" ADD VALUE IF NOT EXISTS 'points';

DO $$ BEGIN
  CREATE TYPE "WalletTransactionKind" AS ENUM ('bonus', 'reward', 'refund', 'admin_adjustment', 'spend', 'expiration');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiscountFundedBy" AS ENUM ('professional', 'ally', 'platform');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ───────── Monedero ─────────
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
-- Puntos: profesional con el que son válidos (columna nueva si la tabla ya existía de la fase 1)
ALTER TABLE "wallet_transactions" ADD COLUMN IF NOT EXISTS "scope_user_id" INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS "wallet_transactions_idempotency_key_key" ON "wallet_transactions"("idempotency_key");
CREATE INDEX IF NOT EXISTS "wallet_transactions_wallet_id_created_at_idx" ON "wallet_transactions"("wallet_id", "created_at");
CREATE INDEX IF NOT EXISTS "wallet_transactions_wallet_id_bucket_scope_user_id_expires__idx" ON "wallet_transactions"("wallet_id", "bucket", "scope_user_id", "expires_at");
CREATE INDEX IF NOT EXISTS "wallet_transactions_kind_idx" ON "wallet_transactions"("kind");

-- Saldo de puntos de un cliente con cada profesional
CREATE TABLE IF NOT EXISTS "wallet_scoped_balances" (
  "id" SERIAL PRIMARY KEY,
  "wallet_id" INTEGER NOT NULL,
  "bucket" "WalletBucket" NOT NULL,
  "scope_user_id" INTEGER NOT NULL,
  "balance" INTEGER NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "wallet_scoped_balances_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "wallet_scoped_balances_non_negative" CHECK ("balance" >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS "wallet_scoped_balances_wallet_id_bucket_scope_user_id_key" ON "wallet_scoped_balances"("wallet_id", "bucket", "scope_user_id");
CREATE INDEX IF NOT EXISTS "wallet_scoped_balances_scope_user_id_idx" ON "wallet_scoped_balances"("scope_user_id");

-- ───────── Descuentos y cupones ─────────
-- Reglas de cada profesional (por defecto no se acumulan)
CREATE TABLE IF NOT EXISTS "discount_settings" (
  "id" SERIAL PRIMARY KEY,
  "user_id" INTEGER NOT NULL,
  "allow_promotion_with_coupon" BOOLEAN NOT NULL DEFAULT false,
  "allow_points_with_discounts" BOOLEAN NOT NULL DEFAULT false,
  "max_discount_percent" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "discount_settings_user_id_key" ON "discount_settings"("user_id");

-- Quién paga cada promoción/cupón + columnas de sincronización con el ERP
CREATE TABLE IF NOT EXISTS "discount_meta" (
  "id" SERIAL PRIMARY KEY,
  "target_type" VARCHAR(20) NOT NULL,
  "target_id" INTEGER NOT NULL,
  "funded_by" "DiscountFundedBy" NOT NULL DEFAULT 'professional',
  "ally_id" INTEGER,
  "ally_name" VARCHAR(255),
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
  "source_system" VARCHAR(10) NOT NULL DEFAULT 'app',
  "external_id" VARCHAR(100),
  "version" INTEGER NOT NULL DEFAULT 1,
  "deleted_at" TIMESTAMP(3),
  "synced_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "discount_meta_uuid_key" ON "discount_meta"("uuid");
CREATE UNIQUE INDEX IF NOT EXISTS "discount_meta_target_type_target_id_key" ON "discount_meta"("target_type", "target_id");
CREATE INDEX IF NOT EXISTS "discount_meta_external_id_idx" ON "discount_meta"("external_id");

-- ───────── Fidelidad ─────────
CREATE TABLE IF NOT EXISTS "loyalty_configs" (
  "id" SERIAL PRIMARY KEY,
  "user_id" INTEGER NOT NULL,
  "mode" VARCHAR(10) NOT NULL DEFAULT 'visits',
  "points_per_amount" INTEGER NOT NULL DEFAULT 1,
  "amount_per_points" INTEGER NOT NULL DEFAULT 10,
  "point_value_cents" INTEGER NOT NULL DEFAULT 100,
  "min_points_to_redeem" INTEGER NOT NULL DEFAULT 0,
  "max_redeem_percent" INTEGER,
  "visit_reward_points" INTEGER,
  "points_expire_days" INTEGER,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "loyalty_configs_user_id_key" ON "loyalty_configs"("user_id");

-- Una visita por cita completada (evita contar dos veces)
CREATE TABLE IF NOT EXISTS "loyalty_visits" (
  "id" SERIAL PRIMARY KEY,
  "reservation_id" INTEGER NOT NULL,
  "professional_id" INTEGER NOT NULL,
  "client_id" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "loyalty_visits_reservation_id_key" ON "loyalty_visits"("reservation_id");
CREATE INDEX IF NOT EXISTS "loyalty_visits_professional_id_client_id_idx" ON "loyalty_visits"("professional_id", "client_id");

-- ───────── Preparación ERP: cambios pendientes de enviar (outbox) ─────────
CREATE TABLE IF NOT EXISTS "sync_outbox" (
  "id" SERIAL PRIMARY KEY,
  "event_id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "entity" VARCHAR(40) NOT NULL,
  "operation" VARCHAR(10) NOT NULL,
  "local_id" INTEGER NOT NULL,
  "owner_user_id" INTEGER NOT NULL,
  "payload" JSONB NOT NULL,
  "status" VARCHAR(10) NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sent_at" TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS "sync_outbox_event_id_key" ON "sync_outbox"("event_id");
CREATE INDEX IF NOT EXISTS "sync_outbox_status_created_at_idx" ON "sync_outbox"("status", "created_at");
CREATE INDEX IF NOT EXISTS "sync_outbox_entity_local_id_idx" ON "sync_outbox"("entity", "local_id");
