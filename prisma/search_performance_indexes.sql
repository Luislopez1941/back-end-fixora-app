-- Índices para búsqueda instantánea (aditivos e idempotentes; no cambian datos).
-- Ejecutar FUERA de una transacción en el editor SQL de Supabase (una sentencia a la vez si lo pide).
-- CONCURRENTLY no bloquea las tablas mientras se crean. Equivalen a los @@index nuevos de schema.prisma.

-- Búsqueda por texto parcial (ILIKE '%texto%') usa índices trigram
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Profesionales: tipo, place_id, profesión (JSON) y ciudad/estado/dirección
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_type_user_id_idx" ON "users" ("type_user", "id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_location_place_id_idx" ON "users" ("location_place_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_professions_idx" ON "users" USING GIN ("professions" jsonb_path_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_location_city_idx" ON "users" USING GIN ("location_city" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_location_state_idx" ON "users" USING GIN ("location_state" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "users_location_address_idx" ON "users" USING GIN ("location_address" gin_trgm_ops);

-- Trabajos: place_id, profesión (JSON), título, categoría y ciudad
CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_location_place_id_idx" ON "jobs" ("location_place_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_professions_idx" ON "jobs" USING GIN ("professions" jsonb_path_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_title_idx" ON "jobs" USING GIN ("title" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_category_idx" ON "jobs" USING GIN ("category" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_location_city_idx" ON "jobs" USING GIN ("location_city" gin_trgm_ops);

-- Empresas y sucursales por profesión
CREATE INDEX CONCURRENTLY IF NOT EXISTS "companies_professions_idx" ON "companies" USING GIN ("professions" jsonb_path_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "company_branches_location_place_id_idx" ON "company_branches" ("location_place_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "company_branches_professions_idx" ON "company_branches" USING GIN ("professions" jsonb_path_ops);

-- Citas por usuario y fecha (listas sin filtro de estado)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "reservations_receiver_id_date_idx" ON "reservations" ("receiver_id", "date");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "reservations_issuer_id_date_idx" ON "reservations" ("issuer_id", "date");

-- Ventas / ingresos por usuario ordenadas por fecha
CREATE INDEX CONCURRENTLY IF NOT EXISTS "sales_seller_user_id_created_at_idx" ON "sales" ("seller_user_id", "created_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "sales_customer_user_id_created_at_idx" ON "sales" ("customer_user_id", "created_at");

-- Ingresos del profesional por periodo (sumas en la base)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "JobProposal_receiver_id_status_updated_at_idx" ON "JobProposal" ("receiver_id", "status", "updated_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "sales_seller_user_id_status_created_at_idx" ON "sales" ("seller_user_id", "status", "created_at");

-- Actualiza estadísticas para que el planificador use los índices de inmediato
ANALYZE "users";
ANALYZE "jobs";
ANALYZE "reservations";
ANALYZE "sales";
ANALYZE "JobProposal";
ANALYZE "completed_works";
