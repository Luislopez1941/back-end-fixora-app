-- Separar catalogos por usuario, empresa y sucursal.

ALTER TABLE "catalog_categories"
  ADD COLUMN IF NOT EXISTS "user_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "company_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "branch_id" INTEGER;

ALTER TABLE "catalog_promotions"
  ADD COLUMN IF NOT EXISTS "company_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "branch_id" INTEGER;

ALTER TABLE "catalog_coupons"
  ADD COLUMN IF NOT EXISTS "company_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "branch_id" INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'catalog_categories_user_id_fkey'
  ) THEN
    ALTER TABLE "catalog_categories"
      ADD CONSTRAINT "catalog_categories_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'catalog_categories_company_id_fkey'
  ) THEN
    ALTER TABLE "catalog_categories"
      ADD CONSTRAINT "catalog_categories_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'catalog_categories_branch_id_fkey'
  ) THEN
    ALTER TABLE "catalog_categories"
      ADD CONSTRAINT "catalog_categories_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'catalog_promotions_company_id_fkey'
  ) THEN
    ALTER TABLE "catalog_promotions"
      ADD CONSTRAINT "catalog_promotions_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'catalog_promotions_branch_id_fkey'
  ) THEN
    ALTER TABLE "catalog_promotions"
      ADD CONSTRAINT "catalog_promotions_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'catalog_coupons_company_id_fkey'
  ) THEN
    ALTER TABLE "catalog_coupons"
      ADD CONSTRAINT "catalog_coupons_company_id_fkey"
      FOREIGN KEY ("company_id") REFERENCES "companies"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'catalog_coupons_branch_id_fkey'
  ) THEN
    ALTER TABLE "catalog_coupons"
      ADD CONSTRAINT "catalog_coupons_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "catalog_categories_user_id_is_active_idx" ON "catalog_categories"("user_id", "is_active");
CREATE INDEX IF NOT EXISTS "catalog_categories_company_id_is_active_idx" ON "catalog_categories"("company_id", "is_active");
CREATE INDEX IF NOT EXISTS "catalog_categories_branch_id_is_active_idx" ON "catalog_categories"("branch_id", "is_active");
CREATE INDEX IF NOT EXISTS "catalog_promotions_company_id_is_active_idx" ON "catalog_promotions"("company_id", "is_active");
CREATE INDEX IF NOT EXISTS "catalog_promotions_branch_id_is_active_idx" ON "catalog_promotions"("branch_id", "is_active");
CREATE INDEX IF NOT EXISTS "catalog_coupons_company_id_is_active_idx" ON "catalog_coupons"("company_id", "is_active");
CREATE INDEX IF NOT EXISTS "catalog_coupons_branch_id_is_active_idx" ON "catalog_coupons"("branch_id", "is_active");
