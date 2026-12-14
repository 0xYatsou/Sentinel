-- Règles et réglages partagés entre les appareils, chacun avec son numéro de version.
-- La ligne « alerts » ne porte que la version de l'historique.
CREATE TABLE documents (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  revision INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- Historique commun des alertes, deux cents au plus.
CREATE TABLE alerts (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  record TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0
) STRICT, WITHOUT ROWID;

-- Mémoire, dernier état et échéance de chaque règle surveillée par le serveur.
CREATE TABLE rule_checks (
  rule_id TEXT PRIMARY KEY,
  runtime TEXT NOT NULL,
  status TEXT NOT NULL,
  checked_at INTEGER NOT NULL,
  next_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- Relevés utiles à plusieurs contrôles : bougies, calendrier macro, Open Interest.
CREATE TABLE feeds (
  id TEXT PRIMARY KEY,
  value TEXT,
  at INTEGER NOT NULL,
  next_at INTEGER NOT NULL,
  error TEXT
) STRICT, WITHOUT ROWID;

-- Une seule ligne : dernier passage, interruptions et consommation du jour.
CREATE TABLE watch (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at INTEGER NOT NULL DEFAULT 0,
  checked_at INTEGER,
  failing INTEGER NOT NULL DEFAULT 0,
  gaps TEXT NOT NULL DEFAULT '[]',
  usage TEXT NOT NULL DEFAULT '{}'
) STRICT;
INSERT INTO watch (id) VALUES (1);
