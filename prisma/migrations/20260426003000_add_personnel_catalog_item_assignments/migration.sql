CREATE TABLE IF NOT EXISTS "personnel_catalog_items" (
  "id" SERIAL PRIMARY KEY,
  "personnel_id" INTEGER NOT NULL,
  "catalog_item_id" INTEGER NOT NULL,
  "custom_price" DECIMAL(10,2),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "personnel_catalog_items_personnel_id_catalog_item_id_key" UNIQUE ("personnel_id", "catalog_item_id")
);

ALTER TABLE "personnel_catalog_items"
  ADD CONSTRAINT "personnel_catalog_items_personnel_id_fkey"
  FOREIGN KEY ("personnel_id") REFERENCES "reservation_personnel"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "personnel_catalog_items"
  ADD CONSTRAINT "personnel_catalog_items_catalog_item_id_fkey"
  FOREIGN KEY ("catalog_item_id") REFERENCES "catalog_items"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "personnel_catalog_items_personnel_id_is_active_idx"
  ON "personnel_catalog_items" ("personnel_id", "is_active");

CREATE INDEX IF NOT EXISTS "personnel_catalog_items_catalog_item_id_is_active_idx"
  ON "personnel_catalog_items" ("catalog_item_id", "is_active");
