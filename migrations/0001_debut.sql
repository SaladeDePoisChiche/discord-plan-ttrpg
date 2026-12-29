CREATE TABLE personnes (id TEXT PRIMARY KEY, nom TEXT NOT NULL);

-- jour : 0 (dimanche) à 6 pour une indispo de chaque semaine, NULL pour une période.
-- moment : soir, aprem ou journee. au : dernier jour compris, NULL = sans fin.
CREATE TABLE indispos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  personne TEXT NOT NULL REFERENCES personnes(id),
  jour INTEGER,
  moment TEXT NOT NULL,
  du TEXT NOT NULL,
  au TEXT
);

-- statut : ouverte, validation (ajout à l'agenda en cours), validee, arretee.
CREATE TABLE votes_session (
  id TEXT PRIMARY KEY,
  salon TEXT NOT NULL,
  message TEXT,
  tour INTEGER NOT NULL DEFAULT 1,
  statut TEXT NOT NULL DEFAULT 'ouverte',
  validation_le INTEGER,
  creneau INTEGER -- la date validée
);
-- Un seul vote en cours à la fois.
CREATE UNIQUE INDEX un_seul_vote ON votes_session ((1)) WHERE statut IN ('ouverte', 'validation');

CREATE TABLE creneaux (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session TEXT NOT NULL REFERENCES votes_session(id),
  tour INTEGER NOT NULL,
  date TEXT NOT NULL,
  moment TEXT NOT NULL,
  debut TEXT NOT NULL,
  fin TEXT NOT NULL,
  genes INTEGER NOT NULL
);
CREATE INDEX creneaux_session ON creneaux (session, tour);

CREATE TABLE reponses (
  creneau INTEGER NOT NULL REFERENCES creneaux(id),
  personne TEXT NOT NULL REFERENCES personnes(id),
  reponse TEXT NOT NULL,
  PRIMARY KEY (creneau, personne)
);
