-- Materiales / requerimientos extra en citas, trabajos y propuestas
CREATE TYPE "WorkExtraPurchaser" AS ENUM ('provider', 'client');
CREATE TYPE "WorkExtraSourceType" AS ENUM ('job', 'reservation', 'proposal');

CREATE TABLE "work_extra_items" (
  "id" SERIAL NOT NULL,
  "source_type" "WorkExtraSourceType" NOT NULL,
  "job_id" INTEGER,
  "reservation_id" INTEGER,
  "proposal_id" INTEGER,
  "title" VARCHAR(255) NOT NULL,
  "description" TEXT,
  "unit_price" DECIMAL(12,2) NOT NULL,
  "quantity" DECIMAL(10,3) NOT NULL DEFAULT 1,
  "currency" VARCHAR(8) NOT NULL DEFAULT 'MXN',
  "photo_url" TEXT,
  "purchased_by" "WorkExtraPurchaser" NOT NULL DEFAULT 'client',
  "created_by_user_id" INTEGER NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "work_extra_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "work_extra_items_job_id_sort_order_idx" ON "work_extra_items"("job_id", "sort_order");
CREATE INDEX "work_extra_items_reservation_id_sort_order_idx" ON "work_extra_items"("reservation_id", "sort_order");
CREATE INDEX "work_extra_items_proposal_id_sort_order_idx" ON "work_extra_items"("proposal_id", "sort_order");
CREATE INDEX "work_extra_items_source_type_idx" ON "work_extra_items"("source_type");

ALTER TABLE "work_extra_items"
  ADD CONSTRAINT "work_extra_items_job_id_fkey"
  FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "work_extra_items"
  ADD CONSTRAINT "work_extra_items_reservation_id_fkey"
  FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "work_extra_items"
  ADD CONSTRAINT "work_extra_items_proposal_id_fkey"
  FOREIGN KEY ("proposal_id") REFERENCES "JobProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "work_extra_items"
  ADD CONSTRAINT "work_extra_items_created_by_user_id_fkey"
  FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Una sola venta saldada por cita (idempotencia al pagar)
CREATE UNIQUE INDEX "sales_reservation_id_unique" ON "sales"("reservation_id") WHERE "reservation_id" IS NOT NULL;
