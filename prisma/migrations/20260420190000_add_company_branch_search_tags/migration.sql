-- Palabras clave opcionales para que empresa y sucursal aparezcan en el buscador global.
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "search_tags" TEXT;
ALTER TABLE "company_branches" ADD COLUMN IF NOT EXISTS "search_tags" TEXT;
