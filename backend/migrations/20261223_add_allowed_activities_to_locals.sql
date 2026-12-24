ALTER TABLE locaux_municipaux
    ADD COLUMN activites_autorisees_json LONGTEXT NULL AFTER type_local;
