-- Precio numérico de trabajos. `jobs.price` es texto ("500" o "500-1500") y compararlo como texto ordena mal
-- ("900" > "1500"). Estas dos columnas guardan el mínimo y el máximo como número; un trigger las mantiene al día en
-- cada INSERT/UPDATE, sin importar qué parte del código guarde el trabajo.
-- Ejecutar en el editor SQL de Supabase (una vez). Es idempotente.

ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "price_min" DECIMAL(14, 2);
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "price_max" DECIMAL(14, 2);

CREATE OR REPLACE FUNCTION jobs_set_price_bounds() RETURNS trigger AS $$
DECLARE
  clean text;
BEGIN
  -- Sin separadores de miles ni símbolos: "$1,500 - $2,000" -> "1500 - 2000"
  clean := replace(coalesce(NEW.price, ''), ',', '');
  NEW.price_min := (regexp_match(clean, '(\d{1,12}(?:\.\d+)?)'))[1]::numeric;
  NEW.price_max := coalesce((regexp_match(clean, '(\d{1,12}(?:\.\d+)?)\D*$'))[1]::numeric, NEW.price_min);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS jobs_price_bounds ON "jobs";
CREATE TRIGGER jobs_price_bounds
  BEFORE INSERT OR UPDATE OF "price" ON "jobs"
  FOR EACH ROW EXECUTE FUNCTION jobs_set_price_bounds();

-- Llenar los trabajos que ya existen (el trigger calcula los valores)
UPDATE "jobs" SET "price" = "price" WHERE "price_min" IS NULL;

CREATE INDEX IF NOT EXISTS "jobs_price_min_idx" ON "jobs" ("price_min");
CREATE INDEX IF NOT EXISTS "jobs_price_max_idx" ON "jobs" ("price_max");
