ALTER TABLE "payment_method_type_scope_statuses"
  ADD COLUMN IF NOT EXISTS "user_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "company_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "branch_id" INTEGER;

UPDATE "payment_method_type_scope_statuses"
SET "user_id" = "scope_id"
WHERE "scope_type" = 'user' AND "user_id" IS NULL;

UPDATE "payment_method_type_scope_statuses"
SET "company_id" = "scope_id"
WHERE "scope_type" = 'company' AND "company_id" IS NULL;

UPDATE "payment_method_type_scope_statuses"
SET "branch_id" = "scope_id"
WHERE "scope_type" = 'company_branch' AND "branch_id" IS NULL;

CREATE INDEX IF NOT EXISTS "payment_method_type_scope_statuses_user_id_is_enabled_idx"
  ON "payment_method_type_scope_statuses" ("user_id", "is_enabled");
CREATE INDEX IF NOT EXISTS "payment_method_type_scope_statuses_company_id_is_enabled_idx"
  ON "payment_method_type_scope_statuses" ("company_id", "is_enabled");
CREATE INDEX IF NOT EXISTS "payment_method_type_scope_statuses_branch_id_is_enabled_idx"
  ON "payment_method_type_scope_statuses" ("branch_id", "is_enabled");

ALTER TABLE "payment_method_type_scope_statuses"
  ADD CONSTRAINT "payment_method_type_scope_statuses_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_method_type_scope_statuses"
  ADD CONSTRAINT "payment_method_type_scope_statuses_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_method_type_scope_statuses"
  ADD CONSTRAINT "payment_method_type_scope_statuses_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
