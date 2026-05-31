-- Tipo de cuenta del usuario (texto libre).
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "account_type" VARCHAR(120);
