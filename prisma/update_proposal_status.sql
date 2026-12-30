-- Actualizar todos los estados de propuestas que ya no existen a 'accepted'
UPDATE "JobProposal"
SET status = 'accepted'
WHERE status IN ('finished_work', 'completed_work', 'payment_completed', 'confirmed_payment', 'payment_pending', 'payment_failed', 'payment_refunded', 'payment_expired', 'payment_cancelled');
