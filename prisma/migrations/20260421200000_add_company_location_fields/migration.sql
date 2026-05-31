-- Ubicacion propia para companies, similar a users para filtros por place_id y mapa.
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_address" TEXT;
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_lat" DOUBLE PRECISION;
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_lng" DOUBLE PRECISION;
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_place_id" VARCHAR(255);
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_bounds" JSONB;
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_street" VARCHAR(255);
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_colony" VARCHAR(255);
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_city" VARCHAR(255);
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_state" VARCHAR(255);
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_postal_code" VARCHAR(10);
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "location_country" VARCHAR(255);

CREATE INDEX IF NOT EXISTS "companies_location_place_id_idx" ON "companies"("location_place_id");
