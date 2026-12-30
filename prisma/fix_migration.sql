-- Paso 1: Actualizar TODOS los estados que ya no existen en el enum a 'accepted'
UPDATE "JobProposal"
SET status = 'accepted'
WHERE status NOT IN ('active', 'accepted', 'canceled');

-- Paso 2: Limpiar las columnas que se van a eliminar (ponerlas en null)
UPDATE "JobProposal"
SET accepts_payment_methods = NULL,
    rating_receiver = NULL,
    rating_status_receiver = NULL,
    rating_status_reviwer = NULL,
    review_status_receiver = NULL,
    review_status_reviewer = NULL;

-- Paso 3: Verificar que no quedan valores inválidos
SELECT status, COUNT(*) FROM "JobProposal" GROUP BY status;
