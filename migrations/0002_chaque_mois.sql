-- Pour « le premier samedi du mois » : rang 1 à 4, ou 5 pour le dernier. NULL = pas mensuel. Va avec jour.
ALTER TABLE indispos ADD COLUMN rang INTEGER;
