-- Índices para las consultas más comunes que aún no tenían uno (aditivos e idempotentes; no cambian datos).
-- Ejecutar FUERA de una transacción en el editor SQL de Supabase (una sentencia a la vez si lo pide).
-- CONCURRENTLY no bloquea las tablas mientras se crean. Equivalen a los @@index nuevos del schema.prisma.
-- Requiere haber corrido antes performance_indexes.sql y search_performance_indexes.sql.

-- Historial de propuestas ENVIADAS por el profesional, más recientes primero
-- (job-proposal/professional/:id?history_limit y /history). El de recibidas ya existía.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "JobProposal_issuer_id_status_updated_at_idx"
  ON "JobProposal" ("issuer_id", "status", "updated_at");

-- Trabajos donde el profesional es el receptor (pestaña Trabajos de fixora_worker)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_receiver_id_idx"
  ON "jobs" ("receiver_id");

-- Categorías globales de nivel 0 (catálogo: se piden cada vez que se abre)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "catalog_categories_is_global_level_idx"
  ON "catalog_categories" ("is_global", "level");

-- Cupones del profesional ("Mis cupones")
CREATE INDEX CONCURRENTLY IF NOT EXISTS "catalog_coupons_user_id_is_active_idx"
  ON "catalog_coupons" ("user_id", "is_active");

-- Actualiza estadísticas para que Postgres use los índices de inmediato
ANALYZE "JobProposal";
ANALYZE "jobs";
ANALYZE "catalog_categories";
ANALYZE "catalog_coupons";
