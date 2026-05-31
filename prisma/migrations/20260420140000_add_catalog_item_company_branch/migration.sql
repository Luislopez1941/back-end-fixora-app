-- Columnas para catálogo por empresa/sucursal (FK opcionales: añadir cuando existan `companies` y `company_branches`).

-- AlterTable
ALTER TABLE "catalog_items" ADD COLUMN IF NOT EXISTS "company_id" INTEGER,
ADD COLUMN IF NOT EXISTS "branch_id" INTEGER;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "catalog_items_company_id_is_active_idx" ON "catalog_items"("company_id", "is_active");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "catalog_items_branch_id_is_active_idx" ON "catalog_items"("branch_id", "is_active");
