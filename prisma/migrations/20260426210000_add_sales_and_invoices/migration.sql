-- Ventas, líneas y factura fiscal (1:1 con venta)

CREATE TYPE "SaleStatus" AS ENUM ('draft', 'pending', 'paid', 'cancelled', 'refunded');
CREATE TYPE "InvoiceFiscalStatus" AS ENUM ('draft', 'issued', 'cancelled');

CREATE TABLE "sales" (
  "id" SERIAL PRIMARY KEY,
  "public_code" VARCHAR(64) UNIQUE,
  "customer_user_id" INTEGER NOT NULL,
  "seller_user_id" INTEGER,
  "company_id" INTEGER,
  "branch_id" INTEGER,
  "reservation_id" INTEGER,
  "status" "SaleStatus" NOT NULL DEFAULT 'draft',
  "currency" VARCHAR(8) NOT NULL DEFAULT 'MXN',
  "subtotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "tax_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "discount_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "payment_method_type_id" INTEGER,
  "notes" TEXT,
  "metadata" JSONB,
  "paid_at" TIMESTAMP(3),
  "cancelled_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "sales_customer_user_id_status_idx" ON "sales" ("customer_user_id", "status");
CREATE INDEX "sales_seller_user_id_status_idx" ON "sales" ("seller_user_id", "status");
CREATE INDEX "sales_company_id_status_idx" ON "sales" ("company_id", "status");
CREATE INDEX "sales_branch_id_status_idx" ON "sales" ("branch_id", "status");
CREATE INDEX "sales_reservation_id_idx" ON "sales" ("reservation_id");
CREATE INDEX "sales_status_created_at_idx" ON "sales" ("status", "created_at");

ALTER TABLE "sales"
  ADD CONSTRAINT "sales_customer_user_id_fkey"
  FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sales"
  ADD CONSTRAINT "sales_seller_user_id_fkey"
  FOREIGN KEY ("seller_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sales"
  ADD CONSTRAINT "sales_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sales"
  ADD CONSTRAINT "sales_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sales"
  ADD CONSTRAINT "sales_reservation_id_fkey"
  FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sales"
  ADD CONSTRAINT "sales_payment_method_type_id_fkey"
  FOREIGN KEY ("payment_method_type_id") REFERENCES "payment_method_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "sale_lines" (
  "id" SERIAL PRIMARY KEY,
  "sale_id" INTEGER NOT NULL,
  "catalog_item_id" INTEGER,
  "line_no" INTEGER NOT NULL DEFAULT 1,
  "title" VARCHAR(500) NOT NULL,
  "item_type" "CatalogItemType",
  "quantity" DECIMAL(10,3) NOT NULL DEFAULT 1,
  "unit_price" DECIMAL(12,2) NOT NULL,
  "line_subtotal" DECIMAL(12,2) NOT NULL,
  "line_total" DECIMAL(12,2) NOT NULL,
  "item_snapshot" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "sale_lines_sale_id_line_no_idx" ON "sale_lines" ("sale_id", "line_no");
CREATE INDEX "sale_lines_catalog_item_id_idx" ON "sale_lines" ("catalog_item_id");

ALTER TABLE "sale_lines"
  ADD CONSTRAINT "sale_lines_sale_id_fkey"
  FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sale_lines"
  ADD CONSTRAINT "sale_lines_catalog_item_id_fkey"
  FOREIGN KEY ("catalog_item_id") REFERENCES "catalog_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "invoices" (
  "id" SERIAL PRIMARY KEY,
  "sale_id" INTEGER NOT NULL UNIQUE,
  "status" "InvoiceFiscalStatus" NOT NULL DEFAULT 'draft',
  "series" VARCHAR(20),
  "folio" VARCHAR(40),
  "external_uuid" VARCHAR(100),
  "issued_at" TIMESTAMP(3),
  "cancelled_at" TIMESTAMP(3),
  "document_snapshot" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "invoices_status_issued_at_idx" ON "invoices" ("status", "issued_at");
CREATE INDEX "invoices_series_folio_idx" ON "invoices" ("series", "folio");

ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_sale_id_fkey"
  FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;
