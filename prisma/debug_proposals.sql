-- Ver todas las propuestas del profesional logueado
-- Reemplaza X con tu userId
SELECT 
  id,
  title,
  status,
  issuer_id,
  receiver_id,
  user_id,
  job_id,
  created_at
FROM "JobProposal"
WHERE issuer_id = X OR receiver_id = X
ORDER BY created_at DESC;

-- Ver quién es issuer y quién es receiver
SELECT 
  jp.id,
  jp.title,
  issuer.first_name as issuer_name,
  issuer.type_user as issuer_type,
  receiver.first_name as receiver_name,
  receiver.type_user as receiver_type,
  jp.status
FROM "JobProposal" jp
JOIN "users" issuer ON jp.issuer_id = issuer.id
JOIN "users" receiver ON jp.receiver_id = receiver.id
WHERE jp.issuer_id = X OR jp.receiver_id = X
ORDER BY jp.created_at DESC;
