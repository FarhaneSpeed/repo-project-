-- Phase 4 : cles etrangeres des colonnes de personnes vers users.
-- Lancer d'abord : node scripts/check-user-refs.js
ALTER TABLE baux ADD CONSTRAINT mt_u01_commercant_id FOREIGN KEY (commercant_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE baux ADD CONSTRAINT mt_u02_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE baux ADD CONSTRAINT mt_u03_signature_admin_par FOREIGN KEY (signature_admin_par) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE demandes_locaux ADD CONSTRAINT mt_u04_commercant_id FOREIGN KEY (commercant_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE demandes_locaux ADD CONSTRAINT mt_u05_decided_by FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE demandes_locaux ADD CONSTRAINT mt_u06_complement_requested_by FOREIGN KEY (complement_requested_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE avis_echeance ADD CONSTRAINT mt_u07_commercant_id FOREIGN KEY (commercant_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE avis_echeance ADD CONSTRAINT mt_u08_emis_par FOREIGN KEY (emis_par) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE avis_instruction ADD CONSTRAINT mt_u09_agent_id FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE demande_notes_internes ADD CONSTRAINT mt_u10_agent_id FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE agent_case_documents ADD CONSTRAINT mt_u11_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE agent_case_documents ADD CONSTRAINT mt_u12_verified_by FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE agent_etats_lieux ADD CONSTRAINT mt_u13_agent_id FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE agent_notifications ADD CONSTRAINT mt_u14_recipient_id FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE agent_notifications ADD CONSTRAINT mt_u15_sender_id FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE agent_propositions_locaux ADD CONSTRAINT mt_u16_agent_id FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE agent_propositions_locaux ADD CONSTRAINT mt_u17_decided_by FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE agent_propositions_resiliation ADD CONSTRAINT mt_u18_agent_id FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE agent_propositions_resiliation ADD CONSTRAINT mt_u19_decided_by FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE agent_signalements_locaux ADD CONSTRAINT mt_u20_agent_id FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE municipal_agent_audit_log ADD CONSTRAINT mt_u21_agent_id FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE municipal_messages ADD CONSTRAINT mt_u22_sender_id FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE municipal_message_recipients ADD CONSTRAINT mt_u23_recipient_id FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE;
