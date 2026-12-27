-- Phase 1 : conversion des tables MyISAM en InnoDB. Aucune ligne supprimee.
ALTER TABLE agent_case_documents ENGINE=InnoDB;
ALTER TABLE agent_etats_lieux ENGINE=InnoDB;
ALTER TABLE agent_notifications ENGINE=InnoDB;
ALTER TABLE agent_propositions_locaux ENGINE=InnoDB;
ALTER TABLE agent_propositions_resiliation ENGINE=InnoDB;
ALTER TABLE agent_signalements_locaux ENGINE=InnoDB;
ALTER TABLE avis_echeance ENGINE=InnoDB;
ALTER TABLE avis_instruction ENGINE=InnoDB;
ALTER TABLE baux ENGINE=InnoDB;
ALTER TABLE contrats_types ENGINE=InnoDB;
ALTER TABLE demande_notes_internes ENGINE=InnoDB;
ALTER TABLE demandes_locaux ENGINE=InnoDB;
ALTER TABLE locaux_municipaux ENGINE=InnoDB;
ALTER TABLE messages_municipaux ENGINE=InnoDB;
ALTER TABLE municipal_agent_audit_log ENGINE=InnoDB;
ALTER TABLE paiements_en_ligne ENGINE=InnoDB;
ALTER TABLE utilisateurs ENGINE=InnoDB;
