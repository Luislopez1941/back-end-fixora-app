-- Índices de rendimiento (aditivos e idempotentes). CONCURRENTLY no bloquea las tablas mientras se crean.
-- Ejecutar FUERA de una transacción (psql o el editor SQL de Supabase, una sentencia a la vez si lo pide).
-- Equivalen a los @@index nuevos de schema.prisma; no cambian datos.

-- Chats y mensajes: lista de conversaciones, mensajes de un chat en orden y contador de no leídos
CREATE INDEX CONCURRENTLY IF NOT EXISTS "chats_issuer_id_updated_at_idx" ON "chats" ("issuer_id", "updated_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "chats_receiver_id_updated_at_idx" ON "chats" ("receiver_id", "updated_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "messages_chat_id_created_at_idx" ON "messages" ("chat_id", "created_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "messages_receiver_id_message_status_idx" ON "messages" ("receiver_id", "message_status");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "messages_issuer_id_idx" ON "messages" ("issuer_id");

-- Trabajos y propuestas del profesional / cliente, y búsqueda de trabajos abiertos recientes
CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_assigned_professional_id_status_idx" ON "jobs" ("assigned_professional_id", "status");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_id_user_created_at_idx" ON "jobs" ("id_user", "created_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_issuer_id_idx" ON "jobs" ("issuer_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_status_created_at_idx" ON "jobs" ("status", "created_at");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "JobProposal_receiver_id_status_idx" ON "JobProposal" ("receiver_id", "status");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "JobProposal_issuer_id_status_idx" ON "JobProposal" ("issuer_id", "status");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "JobProposal_job_id_idx" ON "JobProposal" ("job_id");

-- Citas por profesional/cliente, estado y fecha (Próximas / Historial / disponibilidad)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "reservations_receiver_id_status_date_idx" ON "reservations" ("receiver_id", "status", "date");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "reservations_issuer_id_status_date_idx" ON "reservations" ("issuer_id", "status", "date");

-- Notificaciones: no leídas por usuario y paginación por cursor (id)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "notifications_user_id_is_read_idx" ON "notifications" ("user_id", "is_read");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "notifications_user_id_id_idx" ON "notifications" ("user_id", "id");

-- Reseñas hechas por un usuario
CREATE INDEX CONCURRENTLY IF NOT EXISTS "reviews_user_review_id_idx" ON "reviews" ("user_review_id");
