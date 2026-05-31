-- Ampliar enum ReservationStatus con estados del flujo de citas (workflow)
ALTER TYPE "public"."ReservationStatus" ADD VALUE IF NOT EXISTS 'in_progress';
ALTER TYPE "public"."ReservationStatus" ADD VALUE IF NOT EXISTS 'finished_work';
ALTER TYPE "public"."ReservationStatus" ADD VALUE IF NOT EXISTS 'completed_work';
ALTER TYPE "public"."ReservationStatus" ADD VALUE IF NOT EXISTS 'payment_pending';
ALTER TYPE "public"."ReservationStatus" ADD VALUE IF NOT EXISTS 'payment_completed';

-- Snapshot de asistencia / acciones durante la ventana horaria de la cita
ALTER TABLE "public"."reservations"
ADD COLUMN IF NOT EXISTS "attendance_snapshot" JSONB;
