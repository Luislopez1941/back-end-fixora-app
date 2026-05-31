ALTER TABLE "reservations"
  ADD COLUMN IF NOT EXISTS "catalog_item_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "selected_item_snapshot" JSONB;

CREATE INDEX IF NOT EXISTS "reservations_catalog_item_id_idx"
  ON "reservations" ("catalog_item_id");

ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_catalog_item_id_fkey"
  FOREIGN KEY ("catalog_item_id") REFERENCES "catalog_items"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
