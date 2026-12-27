-- Phase 1 : retire les lignes rattachees a un commercant ou a un local disparu.
START TRANSACTION;

DELETE b FROM baux b
LEFT JOIN entites e ON e.id = b.commercant_id
WHERE e.id IS NULL;

DELETE d FROM demandes_locaux d
LEFT JOIN entites e ON e.id = d.commercant_id
LEFT JOIN locaux_municipaux l ON l.id = d.local_id
WHERE e.id IS NULL OR l.id IS NULL;

DELETE r FROM municipal_message_recipients r
LEFT JOIN entites e ON e.id = r.recipient_id
WHERE e.id IS NULL;

COMMIT;
