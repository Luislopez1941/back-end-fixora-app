DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CatalogItemType') THEN
    CREATE TYPE "CatalogItemType" AS ENUM ('service', 'product');
  END IF;
END
$$;

ALTER TABLE "catalog_items"
  ADD COLUMN IF NOT EXISTS "item_type" "CatalogItemType" NOT NULL DEFAULT 'service';
