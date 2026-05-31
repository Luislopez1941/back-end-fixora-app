-- Profesiones asociadas (mismo patrón JSON que `users.professions`).
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "professions" JSONB;
ALTER TABLE "company_branches" ADD COLUMN IF NOT EXISTS "professions" JSONB;
