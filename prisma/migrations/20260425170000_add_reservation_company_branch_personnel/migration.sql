CREATE TABLE IF NOT EXISTS "reservation_personnel" (
  "id" SERIAL PRIMARY KEY,
  "user_id" INTEGER NULL,
  "company_id" INTEGER NULL,
  "branch_id" INTEGER NULL,
  "full_name" VARCHAR(255) NOT NULL,
  "type" VARCHAR(120) NOT NULL,
  "role" VARCHAR(120),
  "phone" VARCHAR(120),
  "calendar" JSONB,
  "calendar_enabled" BOOLEAN NOT NULL DEFAULT false,
  "salary_enabled" BOOLEAN NOT NULL DEFAULT false,
  "salary" DOUBLE PRECISION,
  "notes" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "reservation_personnel"
  ADD CONSTRAINT "reservation_personnel_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reservation_personnel"
  ADD CONSTRAINT "reservation_personnel_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reservation_personnel"
  ADD CONSTRAINT "reservation_personnel_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS "reservation_personnel_user_id_idx" ON "reservation_personnel" ("user_id");
CREATE INDEX IF NOT EXISTS "reservation_personnel_company_id_idx" ON "reservation_personnel" ("company_id");
CREATE INDEX IF NOT EXISTS "reservation_personnel_branch_id_idx" ON "reservation_personnel" ("branch_id");
CREATE INDEX IF NOT EXISTS "reservation_personnel_salary_enabled_idx" ON "reservation_personnel" ("salary_enabled");
CREATE INDEX IF NOT EXISTS "reservation_personnel_is_active_idx" ON "reservation_personnel" ("is_active");

CREATE TABLE IF NOT EXISTS "personnel_transfers" (
  "id" SERIAL PRIMARY KEY,
  "personnel_id" INTEGER NOT NULL,
  "from_company_id" INTEGER NULL,
  "from_branch_id" INTEGER NULL,
  "to_company_id" INTEGER NULL,
  "to_branch_id" INTEGER NULL,
  "moved_by_user_id" INTEGER NULL,
  "reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "personnel_transfers"
  ADD CONSTRAINT "personnel_transfers_personnel_id_fkey"
  FOREIGN KEY ("personnel_id") REFERENCES "reservation_personnel"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "personnel_transfers"
  ADD CONSTRAINT "personnel_transfers_from_company_id_fkey"
  FOREIGN KEY ("from_company_id") REFERENCES "companies"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "personnel_transfers"
  ADD CONSTRAINT "personnel_transfers_to_company_id_fkey"
  FOREIGN KEY ("to_company_id") REFERENCES "companies"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "personnel_transfers"
  ADD CONSTRAINT "personnel_transfers_from_branch_id_fkey"
  FOREIGN KEY ("from_branch_id") REFERENCES "company_branches"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "personnel_transfers"
  ADD CONSTRAINT "personnel_transfers_to_branch_id_fkey"
  FOREIGN KEY ("to_branch_id") REFERENCES "company_branches"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "personnel_transfers"
  ADD CONSTRAINT "personnel_transfers_moved_by_user_id_fkey"
  FOREIGN KEY ("moved_by_user_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS "personnel_transfers_personnel_id_idx" ON "personnel_transfers" ("personnel_id");
CREATE INDEX IF NOT EXISTS "personnel_transfers_created_at_idx" ON "personnel_transfers" ("created_at");

ALTER TABLE "reservations"
  ADD COLUMN IF NOT EXISTS "personnel_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "service_delivery_mode" VARCHAR(100);

ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_personnel_id_fkey"
  FOREIGN KEY ("personnel_id") REFERENCES "reservation_personnel"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "reservations_personnel_id_idx" ON "reservations" ("personnel_id");
