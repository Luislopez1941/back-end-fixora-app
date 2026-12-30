-- Tabla erp_connections (modelo ErpConnection del schema.prisma): vínculo de un profesional con Fixora ERP.
-- Faltaba en las migraciones y en los SQL manuales; sin ella, "Conexión con ERP" de la app falla.
-- ADITIVO e idempotente: no borra ni modifica datos; se puede correr más de una vez.
-- Ejecutar en el editor SQL de Supabase (o psql) contra la base de la app.

CREATE TABLE IF NOT EXISTS "erp_connections" (
  "id" SERIAL PRIMARY KEY,
  "user_id" INTEGER NOT NULL,
  "company_id" INTEGER,
  "erp_client_user_id" INTEGER NOT NULL,
  "erp_company_id" INTEGER NOT NULL,
  "erp_company_name" VARCHAR(255),
  "erp_branch_id" INTEGER,
  "erp_branch_name" VARCHAR(255),
  "erp_email" VARCHAR(255) NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "last_synced_at" TIMESTAMP(3),
  "last_sync_result" JSONB,
  "last_sync_error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "erp_connections_user_id_key" ON "erp_connections"("user_id");
CREATE INDEX IF NOT EXISTS "erp_connections_company_id_idx" ON "erp_connections"("company_id");

DO $$ BEGIN
  ALTER TABLE "erp_connections"
    ADD CONSTRAINT "erp_connections_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
