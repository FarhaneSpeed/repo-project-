-- Phase 1 : traces des baux disparus.
START TRANSACTION;

-- Les messages sont conserves, seul le lien vers le bail est retire.
UPDATE municipal_messages m
LEFT JOIN baux b ON b.id = m.bail_id
SET m.bail_id = NULL
WHERE m.bail_id IS NOT NULL AND b.id IS NULL;

DELETE a FROM bail_expiry_alerts a
LEFT JOIN baux b ON b.id = a.bail_id
WHERE b.id IS NULL;

COMMIT;
