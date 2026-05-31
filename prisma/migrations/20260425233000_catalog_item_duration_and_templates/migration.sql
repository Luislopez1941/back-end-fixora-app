-- Plantillas reutilizables para ítems de catálogo (campos extra vía JSON).
CREATE TABLE IF NOT EXISTS "catalog_item_templates" (
  "id" SERIAL PRIMARY KEY,
  "user_id" INTEGER,
  "company_id" INTEGER,
  "branch_id" INTEGER,
  "code" VARCHAR(120) NOT NULL,
  "name" VARCHAR(255) NOT NULL,
  "description" TEXT,
  "industry" "IndustryCode",
  "default_config" JSONB,
  "extensions_schema" JSONB,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "catalog_item_templates_code_key"
  ON "catalog_item_templates" ("code");

ALTER TABLE "catalog_item_templates"
  ADD CONSTRAINT "catalog_item_templates_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "catalog_item_templates"
  ADD CONSTRAINT "catalog_item_templates_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "catalog_item_templates"
  ADD CONSTRAINT "catalog_item_templates_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "catalog_item_templates_user_id_is_active_idx"
  ON "catalog_item_templates" ("user_id", "is_active");
CREATE INDEX IF NOT EXISTS "catalog_item_templates_company_id_is_active_idx"
  ON "catalog_item_templates" ("company_id", "is_active");
CREATE INDEX IF NOT EXISTS "catalog_item_templates_branch_id_is_active_idx"
  ON "catalog_item_templates" ("branch_id", "is_active");
CREATE INDEX IF NOT EXISTS "catalog_item_templates_industry_idx"
  ON "catalog_item_templates" ("industry");

-- Ítem: duración aproximada y vínculo opcional a plantilla + datos extra.
ALTER TABLE "catalog_items"
  ADD COLUMN IF NOT EXISTS "estimated_duration_minutes" INTEGER,
  ADD COLUMN IF NOT EXISTS "catalog_item_template_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "template_data" JSONB;

CREATE INDEX IF NOT EXISTS "catalog_items_catalog_item_template_id_idx"
  ON "catalog_items" ("catalog_item_template_id");

ALTER TABLE "catalog_items"
  ADD CONSTRAINT "catalog_items_catalog_item_template_id_fkey"
  FOREIGN KEY ("catalog_item_template_id") REFERENCES "catalog_item_templates"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
