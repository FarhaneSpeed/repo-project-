-- Phase 1 : cles etrangeres entre tables metier.
-- Les liens vers les comptes seront crees en phase 2, directement vers users.
ALTER TABLE locaux_municipaux ADD CONSTRAINT mt_01_arrondissement_id FOREIGN KEY (arrondissement_id) REFERENCES arrondissements(id) ON DELETE RESTRICT;
ALTER TABLE demandes_locaux ADD CONSTRAINT mt_02_local_id FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE RESTRICT;
ALTER TABLE baux ADD CONSTRAINT mt_03_local_id FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE RESTRICT;
ALTER TABLE baux ADD CONSTRAINT mt_04_demande_local_id FOREIGN KEY (demande_local_id) REFERENCES demandes_locaux(id) ON DELETE RESTRICT;
ALTER TABLE avis_echeance ADD CONSTRAINT mt_05_bail_id FOREIGN KEY (bail_id) REFERENCES baux(id) ON DELETE RESTRICT;
ALTER TABLE paiements_en_ligne ADD CONSTRAINT mt_06_facture_id FOREIGN KEY (facture_id) REFERENCES avis_echeance(id) ON DELETE RESTRICT;
ALTER TABLE avis_instruction ADD CONSTRAINT mt_07_demande_local_id FOREIGN KEY (demande_local_id) REFERENCES demandes_locaux(id) ON DELETE CASCADE;
ALTER TABLE demande_notes_internes ADD CONSTRAINT mt_08_demande_local_id FOREIGN KEY (demande_local_id) REFERENCES demandes_locaux(id) ON DELETE CASCADE;
ALTER TABLE agent_case_documents ADD CONSTRAINT mt_09_demande_local_id FOREIGN KEY (demande_local_id) REFERENCES demandes_locaux(id) ON DELETE SET NULL;
ALTER TABLE agent_case_documents ADD CONSTRAINT mt_10_bail_id FOREIGN KEY (bail_id) REFERENCES baux(id) ON DELETE SET NULL;
ALTER TABLE agent_case_documents ADD CONSTRAINT mt_11_local_id FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE SET NULL;
ALTER TABLE agent_case_documents ADD CONSTRAINT mt_12_etat_lieux_id FOREIGN KEY (etat_lieux_id) REFERENCES agent_etats_lieux(id) ON DELETE SET NULL;
ALTER TABLE agent_case_documents ADD CONSTRAINT mt_13_local_proposition_id FOREIGN KEY (local_proposition_id) REFERENCES agent_propositions_locaux(id) ON DELETE SET NULL;
ALTER TABLE agent_etats_lieux ADD CONSTRAINT mt_14_local_id FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE RESTRICT;
ALTER TABLE agent_etats_lieux ADD CONSTRAINT mt_15_bail_id FOREIGN KEY (bail_id) REFERENCES baux(id) ON DELETE SET NULL;
ALTER TABLE agent_notifications ADD CONSTRAINT mt_16_arrondissement_id FOREIGN KEY (arrondissement_id) REFERENCES arrondissements(id) ON DELETE RESTRICT;
ALTER TABLE municipal_agent_audit_log ADD CONSTRAINT mt_17_arrondissement_id FOREIGN KEY (arrondissement_id) REFERENCES arrondissements(id) ON DELETE RESTRICT;
ALTER TABLE agent_propositions_locaux ADD CONSTRAINT mt_18_local_id FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE RESTRICT;
ALTER TABLE agent_signalements_locaux ADD CONSTRAINT mt_19_local_id FOREIGN KEY (local_id) REFERENCES locaux_municipaux(id) ON DELETE RESTRICT;
ALTER TABLE agent_propositions_resiliation ADD CONSTRAINT mt_20_bail_id FOREIGN KEY (bail_id) REFERENCES baux(id) ON DELETE RESTRICT;
ALTER TABLE municipal_messages ADD CONSTRAINT mt_21_bail_id FOREIGN KEY (bail_id) REFERENCES baux(id) ON DELETE SET NULL;
ALTER TABLE municipal_message_recipients ADD CONSTRAINT mt_22_message_id FOREIGN KEY (message_id) REFERENCES municipal_messages(id) ON DELETE CASCADE;
ALTER TABLE municipal_message_attachments ADD CONSTRAINT mt_23_message_id FOREIGN KEY (message_id) REFERENCES municipal_messages(id) ON DELETE CASCADE;
ALTER TABLE bail_expiry_alerts ADD CONSTRAINT mt_24_bail_id FOREIGN KEY (bail_id) REFERENCES baux(id) ON DELETE CASCADE;
ALTER TABLE bail_expiry_alerts ADD CONSTRAINT mt_25_message_id FOREIGN KEY (message_id) REFERENCES municipal_messages(id) ON DELETE SET NULL;
