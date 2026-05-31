ALTER TABLE "catalog_items"
  ADD COLUMN IF NOT EXISTS "estimated_duration_enabled" BOOLEAN NOT NULL DEFAULT false;
