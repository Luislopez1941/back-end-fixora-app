-- Usuario: más de una empresa como dueño.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "has_multiple_companies" BOOLEAN NOT NULL DEFAULT false;

-- Empresa: más de una sucursal.
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "has_multiple_branches" BOOLEAN NOT NULL DEFAULT false;

UPDATE "users" u
SET "has_multiple_companies" = s.cnt > 1
FROM (
  SELECT "owner_user_id" AS uid, COUNT(*)::int AS cnt
  FROM "companies"
  GROUP BY "owner_user_id"
) s
WHERE u.id = s.uid;

UPDATE "companies" c
SET "has_multiple_branches" = s.cnt > 1
FROM (
  SELECT "company_id" AS cid, COUNT(*)::int AS cnt
  FROM "company_branches"
  GROUP BY "company_id"
) s
WHERE c.id = s.cid;
