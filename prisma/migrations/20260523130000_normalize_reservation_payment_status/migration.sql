-- Citas con pago intermedio pasan a estado final `completed`
UPDATE "public"."reservations"
SET "status" = 'completed', "updated_at" = NOW()
WHERE "status" IN ('payment_pending', 'payment_completed');
