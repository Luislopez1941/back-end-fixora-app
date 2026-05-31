CREATE TABLE IF NOT EXISTS "payment_method_types" (
  "id" SERIAL PRIMARY KEY,
  "user_id" INTEGER,
  "company_id" INTEGER,
  "branch_id" INTEGER,
  "code" VARCHAR(120) NOT NULL,
  "name" VARCHAR(255) NOT NULL,
  "description" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_method_types_code_key" ON "payment_method_types" ("code");
CREATE INDEX IF NOT EXISTS "payment_method_types_user_id_is_active_idx" ON "payment_method_types" ("user_id", "is_active");
CREATE INDEX IF NOT EXISTS "payment_method_types_company_id_is_active_idx" ON "payment_method_types" ("company_id", "is_active");
CREATE INDEX IF NOT EXISTS "payment_method_types_branch_id_is_active_idx" ON "payment_method_types" ("branch_id", "is_active");

ALTER TABLE "payment_method_types"
  ADD CONSTRAINT "payment_method_types_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_method_types"
  ADD CONSTRAINT "payment_method_types_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_method_types"
  ADD CONSTRAINT "payment_method_types_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "reservations"
  ADD COLUMN IF NOT EXISTS "payment_method_type_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "payment_currency" VARCHAR(8),
  ADD COLUMN IF NOT EXISTS "payment_snapshot" JSONB;

CREATE INDEX IF NOT EXISTS "reservations_payment_method_type_id_idx" ON "reservations" ("payment_method_type_id");

ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_payment_method_type_id_fkey"
  FOREIGN KEY ("payment_method_type_id") REFERENCES "payment_method_types"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
