-- THE ALERTS' NOTES (2026-12-27; src/alerts-db.mjs, the only code that reads or writes them). Applied by the deploy (alerts-db-config.mjs).
-- `side`: 'mates' or 'coder'. Every row carries it, so the two never mix.

-- One alert. `next`: when the clock looks at it (null: never, such as a GitHub one, a paused one, or one a person's own computer looks at).
-- `claim`, `claim_by`: who is looking at it now, and until when that holds. `v` goes up with each write. `body`: the alert itself, as JSON.
CREATE TABLE alerts (
  id TEXT NOT NULL PRIMARY KEY,
  side TEXT NOT NULL,
  uid TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  next INTEGER,
  claim INTEGER NOT NULL DEFAULT 0,
  claim_by TEXT NOT NULL DEFAULT '',
  v INTEGER NOT NULL DEFAULT 1,
  body TEXT NOT NULL
);
CREATE INDEX alerts_due ON alerts (next) WHERE next IS NOT NULL;
CREATE INDEX alerts_owner ON alerts (side, uid);

-- Which repositories a GitHub alert is about, in small letters; '*' and the account's installations for "any of them" (gh_installs).
CREATE TABLE gh_alerts (
  repo TEXT NOT NULL,
  id TEXT NOT NULL,
  side TEXT NOT NULL,
  uid TEXT NOT NULL,
  PRIMARY KEY (repo, id)
) WITHOUT ROWID;
CREATE INDEX gh_alerts_owner ON gh_alerts (uid, side);
CREATE TABLE gh_installs (
  install INTEGER NOT NULL,
  uid TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (install, uid)
) WITHOUT ROWID;

-- One account on one side. It is there once its old files were taken in; `v` and `token` make a change of its list one step.
CREATE TABLE accounts (
  uid TEXT NOT NULL,
  side TEXT NOT NULL,
  v INTEGER NOT NULL DEFAULT 1,
  token TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL,
  PRIMARY KEY (uid, side)
) WITHOUT ROWID;

-- A page's words at its last look.
CREATE TABLE pages (
  id TEXT NOT NULL PRIMARY KEY,
  lines TEXT NOT NULL
);

-- What may happen only so often in a day: one row for each alert and kind ('read', 'job').
CREATE TABLE counters (
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  day INTEGER NOT NULL,
  n INTEGER NOT NULL,
  last TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (id, kind)
) WITHOUT ROWID;

-- What happened once and must not again: a GitHub delivery, a notification. Swept after some days.
CREATE TABLE marks (
  key TEXT NOT NULL PRIMARY KEY,
  who TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
) WITHOUT ROWID;

-- News whose work has not begun yet; gone as soon as it has. (Only a few at any time: no index.)
CREATE TABLE news (
  id TEXT NOT NULL PRIMARY KEY,
  side TEXT NOT NULL,
  uid TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  alert TEXT NOT NULL,
  at INTEGER NOT NULL,
  claim INTEGER NOT NULL DEFAULT 0,
  claim_by TEXT NOT NULL DEFAULT '',
  tries INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL
);
