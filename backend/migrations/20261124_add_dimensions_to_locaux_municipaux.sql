ALTER TABLE locaux_municipaux
ADD COLUMN longueur DECIMAL(10,2) NULL AFTER loyer,
ADD COLUMN largeur DECIMAL(10,2) NULL AFTER longueur,
ADD COLUMN superficie DECIMAL(10,2) NULL AFTER largeur;
