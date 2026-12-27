-- Lecture seule : affiche uniquement des compteurs.
SELECT * FROM (
SELECT 'baux.commercant_id' AS controle, COUNT(*) AS nb FROM baux x LEFT JOIN entites p ON p.id = x.commercant_id WHERE x.commercant_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'baux.local_id' AS controle, COUNT(*) AS nb FROM baux x LEFT JOIN locaux_municipaux p ON p.id = x.local_id WHERE x.local_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'baux.demande_local_id' AS controle, COUNT(*) AS nb FROM baux x LEFT JOIN demandes_locaux p ON p.id = x.demande_local_id WHERE x.demande_local_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'baux.created_by' AS controle, COUNT(*) AS nb FROM baux x LEFT JOIN entites p ON p.id = x.created_by WHERE x.created_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'baux.signature_admin_par' AS controle, COUNT(*) AS nb FROM baux x LEFT JOIN entites p ON p.id = x.signature_admin_par WHERE x.signature_admin_par IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'demandes_locaux.commercant_id' AS controle, COUNT(*) AS nb FROM demandes_locaux x LEFT JOIN entites p ON p.id = x.commercant_id WHERE x.commercant_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'demandes_locaux.local_id' AS controle, COUNT(*) AS nb FROM demandes_locaux x LEFT JOIN locaux_municipaux p ON p.id = x.local_id WHERE x.local_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'demandes_locaux.decided_by' AS controle, COUNT(*) AS nb FROM demandes_locaux x LEFT JOIN entites p ON p.id = x.decided_by WHERE x.decided_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'demandes_locaux.complement_requested_by' AS controle, COUNT(*) AS nb FROM demandes_locaux x LEFT JOIN entites p ON p.id = x.complement_requested_by WHERE x.complement_requested_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'locaux_municipaux.arrondissement_id' AS controle, COUNT(*) AS nb FROM locaux_municipaux x LEFT JOIN arrondissements p ON p.id = x.arrondissement_id WHERE x.arrondissement_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'avis_echeance.bail_id' AS controle, COUNT(*) AS nb FROM avis_echeance x LEFT JOIN baux p ON p.id = x.bail_id WHERE x.bail_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'avis_echeance.commercant_id' AS controle, COUNT(*) AS nb FROM avis_echeance x LEFT JOIN entites p ON p.id = x.commercant_id WHERE x.commercant_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'avis_echeance.emis_par' AS controle, COUNT(*) AS nb FROM avis_echeance x LEFT JOIN entites p ON p.id = x.emis_par WHERE x.emis_par IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'paiements_en_ligne.facture_id' AS controle, COUNT(*) AS nb FROM paiements_en_ligne x LEFT JOIN avis_echeance p ON p.id = x.facture_id WHERE x.facture_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'avis_instruction.demande_local_id' AS controle, COUNT(*) AS nb FROM avis_instruction x LEFT JOIN demandes_locaux p ON p.id = x.demande_local_id WHERE x.demande_local_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'avis_instruction.agent_id' AS controle, COUNT(*) AS nb FROM avis_instruction x LEFT JOIN entites p ON p.id = x.agent_id WHERE x.agent_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'demande_notes_internes.demande_local_id' AS controle, COUNT(*) AS nb FROM demande_notes_internes x LEFT JOIN demandes_locaux p ON p.id = x.demande_local_id WHERE x.demande_local_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'demande_notes_internes.agent_id' AS controle, COUNT(*) AS nb FROM demande_notes_internes x LEFT JOIN entites p ON p.id = x.agent_id WHERE x.agent_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_case_documents.demande_local_id' AS controle, COUNT(*) AS nb FROM agent_case_documents x LEFT JOIN demandes_locaux p ON p.id = x.demande_local_id WHERE x.demande_local_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_case_documents.bail_id' AS controle, COUNT(*) AS nb FROM agent_case_documents x LEFT JOIN baux p ON p.id = x.bail_id WHERE x.bail_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_case_documents.local_id' AS controle, COUNT(*) AS nb FROM agent_case_documents x LEFT JOIN locaux_municipaux p ON p.id = x.local_id WHERE x.local_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_case_documents.etat_lieux_id' AS controle, COUNT(*) AS nb FROM agent_case_documents x LEFT JOIN agent_etats_lieux p ON p.id = x.etat_lieux_id WHERE x.etat_lieux_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_case_documents.local_proposition_id' AS controle, COUNT(*) AS nb FROM agent_case_documents x LEFT JOIN agent_propositions_locaux p ON p.id = x.local_proposition_id WHERE x.local_proposition_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_case_documents.uploaded_by' AS controle, COUNT(*) AS nb FROM agent_case_documents x LEFT JOIN entites p ON p.id = x.uploaded_by WHERE x.uploaded_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_case_documents.verified_by' AS controle, COUNT(*) AS nb FROM agent_case_documents x LEFT JOIN entites p ON p.id = x.verified_by WHERE x.verified_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_etats_lieux.local_id' AS controle, COUNT(*) AS nb FROM agent_etats_lieux x LEFT JOIN locaux_municipaux p ON p.id = x.local_id WHERE x.local_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_etats_lieux.bail_id' AS controle, COUNT(*) AS nb FROM agent_etats_lieux x LEFT JOIN baux p ON p.id = x.bail_id WHERE x.bail_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_etats_lieux.agent_id' AS controle, COUNT(*) AS nb FROM agent_etats_lieux x LEFT JOIN entites p ON p.id = x.agent_id WHERE x.agent_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_notifications.recipient_id' AS controle, COUNT(*) AS nb FROM agent_notifications x LEFT JOIN entites p ON p.id = x.recipient_id WHERE x.recipient_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_notifications.sender_id' AS controle, COUNT(*) AS nb FROM agent_notifications x LEFT JOIN entites p ON p.id = x.sender_id WHERE x.sender_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_notifications.arrondissement_id' AS controle, COUNT(*) AS nb FROM agent_notifications x LEFT JOIN arrondissements p ON p.id = x.arrondissement_id WHERE x.arrondissement_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_propositions_locaux.local_id' AS controle, COUNT(*) AS nb FROM agent_propositions_locaux x LEFT JOIN locaux_municipaux p ON p.id = x.local_id WHERE x.local_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_propositions_locaux.agent_id' AS controle, COUNT(*) AS nb FROM agent_propositions_locaux x LEFT JOIN entites p ON p.id = x.agent_id WHERE x.agent_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_propositions_locaux.decided_by' AS controle, COUNT(*) AS nb FROM agent_propositions_locaux x LEFT JOIN entites p ON p.id = x.decided_by WHERE x.decided_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_propositions_resiliation.bail_id' AS controle, COUNT(*) AS nb FROM agent_propositions_resiliation x LEFT JOIN baux p ON p.id = x.bail_id WHERE x.bail_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_propositions_resiliation.agent_id' AS controle, COUNT(*) AS nb FROM agent_propositions_resiliation x LEFT JOIN entites p ON p.id = x.agent_id WHERE x.agent_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_propositions_resiliation.decided_by' AS controle, COUNT(*) AS nb FROM agent_propositions_resiliation x LEFT JOIN entites p ON p.id = x.decided_by WHERE x.decided_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_signalements_locaux.local_id' AS controle, COUNT(*) AS nb FROM agent_signalements_locaux x LEFT JOIN locaux_municipaux p ON p.id = x.local_id WHERE x.local_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'agent_signalements_locaux.agent_id' AS controle, COUNT(*) AS nb FROM agent_signalements_locaux x LEFT JOIN entites p ON p.id = x.agent_id WHERE x.agent_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'municipal_agent_audit_log.agent_id' AS controle, COUNT(*) AS nb FROM municipal_agent_audit_log x LEFT JOIN entites p ON p.id = x.agent_id WHERE x.agent_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'municipal_agent_audit_log.arrondissement_id' AS controle, COUNT(*) AS nb FROM municipal_agent_audit_log x LEFT JOIN arrondissements p ON p.id = x.arrondissement_id WHERE x.arrondissement_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'municipal_messages.sender_id' AS controle, COUNT(*) AS nb FROM municipal_messages x LEFT JOIN entites p ON p.id = x.sender_id WHERE x.sender_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'municipal_messages.bail_id' AS controle, COUNT(*) AS nb FROM municipal_messages x LEFT JOIN baux p ON p.id = x.bail_id WHERE x.bail_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'municipal_message_recipients.message_id' AS controle, COUNT(*) AS nb FROM municipal_message_recipients x LEFT JOIN municipal_messages p ON p.id = x.message_id WHERE x.message_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'municipal_message_recipients.recipient_id' AS controle, COUNT(*) AS nb FROM municipal_message_recipients x LEFT JOIN entites p ON p.id = x.recipient_id WHERE x.recipient_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'municipal_message_attachments.message_id' AS controle, COUNT(*) AS nb FROM municipal_message_attachments x LEFT JOIN municipal_messages p ON p.id = x.message_id WHERE x.message_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'bail_expiry_alerts.bail_id' AS controle, COUNT(*) AS nb FROM bail_expiry_alerts x LEFT JOIN baux p ON p.id = x.bail_id WHERE x.bail_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'bail_expiry_alerts.message_id' AS controle, COUNT(*) AS nb FROM bail_expiry_alerts x LEFT JOIN municipal_messages p ON p.id = x.message_id WHERE x.message_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'comptes sans role', COUNT(*) FROM entites e LEFT JOIN roles_geolocalises r ON r.utilisateur_id=e.id WHERE r.id IS NULL
UNION ALL
SELECT 'comptes avec plusieurs roles', COUNT(*) FROM (SELECT utilisateur_id FROM roles_geolocalises GROUP BY utilisateur_id HAVING COUNT(*)>1) z
UNION ALL
SELECT 'arrondissements en double', COUNT(*) FROM (SELECT nom FROM arrondissements GROUP BY nom HAVING COUNT(*)>1) z
UNION ALL
SELECT 'lignes dans utilisateurs', COUNT(*) FROM utilisateurs
UNION ALL
SELECT 'lignes dans parc_locaux', COUNT(*) FROM parc_locaux
UNION ALL
SELECT 'lignes dans dossiers_administratifs', COUNT(*) FROM dossiers_administratifs
UNION ALL
SELECT 'lignes dans factures', COUNT(*) FROM factures
UNION ALL
SELECT 'lignes dans paiements', COUNT(*) FROM paiements
UNION ALL
SELECT 'lignes dans signalements', COUNT(*) FROM signalements
UNION ALL
SELECT 'lignes dans messages_municipaux', COUNT(*) FROM messages_municipaux
) r WHERE nb > 0;
