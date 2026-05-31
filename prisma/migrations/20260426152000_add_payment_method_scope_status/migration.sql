CREATE TABLE IF NOT EXISTS "payment_method_type_scope_statuses" (
  "id" SERIAL PRIMARY KEY,
  "payment_method_type_id" INTEGER NOT NULL,
  "scope_type" VARCHAR(40) NOT NULL,
  "scope_id" INTEGER NOT NULL,
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_method_type_scope_statuses_payment_method_type_id_scope_ty_key"
    UNIQUE ("payment_method_type_id", "scope_type", "scope_id")
);

CREATE INDEX IF NOT EXISTS "payment_method_type_scope_statuses_scope_type_scope_id_is_enabled_idx"
  ON "payment_method_type_scope_statuses" ("scope_type", "scope_id", "is_enabled");
CREATE INDEX IF NOT EXISTS "payment_method_type_scope_statuses_payment_method_type_id_idx"
  ON "payment_method_type_scope_statuses" ("payment_method_type_id");

ALTER TABLE "payment_method_type_scope_statuses"
  ADD CONSTRAINT "payment_method_type_scope_statuses_payment_method_type_id_fkey"
  FOREIGN KEY ("payment_method_type_id") REFERENCES "payment_method_types"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
