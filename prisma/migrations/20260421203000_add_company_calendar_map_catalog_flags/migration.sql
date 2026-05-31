-- Campos tipo usuario para empresa: calendario, switch de mapa y catalogos.
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "calendar" JSONB;
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "calendar_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "map_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "catalog_enabled" BOOLEAN NOT NULL DEFAULT false;
