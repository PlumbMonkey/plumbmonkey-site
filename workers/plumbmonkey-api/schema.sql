-- Plumbmonkey API schema. Idempotent: safe to re-run with `npm run db:local`
-- or `npm run db:remote`.

-- One row per submitted arcade score. Duplicate initials are allowed, the way
-- a real cabinet allows them.
CREATE TABLE IF NOT EXISTS scores (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  game       TEXT    NOT NULL,
  initials   TEXT    NOT NULL,
  score      INTEGER NOT NULL,
  created_at INTEGER NOT NULL,           -- unix ms
  ip_hash    TEXT    NOT NULL,           -- daily-salted hash, for rate limiting only
  run        TEXT    NOT NULL UNIQUE     -- the single-use run token, so a run can't be replayed
);
CREATE INDEX IF NOT EXISTS scores_by_game ON scores (game, score DESC, created_at);
CREATE INDEX IF NOT EXISTS scores_by_ip   ON scores (ip_hash, created_at);

-- Private visit counts, rolled up per day. No raw events, no IPs, no cookies:
-- a click on the same button on the same page adds 1 to one row.
--   kind = view | click | finish | reject
CREATE TABLE IF NOT EXISTS events (
  day   TEXT    NOT NULL,                -- YYYY-MM-DD (UTC)
  kind  TEXT    NOT NULL,
  path  TEXT    NOT NULL,
  label TEXT    NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, path, label)
);

-- Unique visitors per day. The hash is salted with the day, so the same person
-- cannot be linked from one day to the next.
CREATE TABLE IF NOT EXISTS visitors (
  day  TEXT NOT NULL,
  hash TEXT NOT NULL,
  PRIMARY KEY (day, hash)
);

-- Unique people who clicked something, per day. Same daily-salted hash as
-- `visitors`, so it holds no IPs and can't be linked from one day to the next.
CREATE TABLE IF NOT EXISTS click_visitors (
  day  TEXT NOT NULL,
  hash TEXT NOT NULL,
  PRIMARY KEY (day, hash)
);

-- Wrong dashboard passwords, per visitor (the same daily-salted hash, never an
-- IP). Enough misses in a row locks that visitor out of /admin for a while.
CREATE TABLE IF NOT EXISTS admin_failures (
  hash         TEXT    PRIMARY KEY,
  fails        INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,  -- unix ms
  updated_at   INTEGER NOT NULL             -- unix ms, for clearing old rows
);

-- Each player's best score per game: the public boards read this, not
-- `scores`. Every run is kept in `scores`, so building a board from it meant
-- scanning every run of that game on each read, and D1 bills rows read. This
-- table holds one row per player, kept current on each submit, so a top 10
-- reads about ten rows however many runs pile up.
CREATE TABLE IF NOT EXISTS best_scores (
  game       TEXT    NOT NULL,
  initials   TEXT    NOT NULL,
  score      INTEGER NOT NULL,
  created_at INTEGER NOT NULL,           -- when this best was set, unix ms
  PRIMARY KEY (game, initials)
);
CREATE INDEX IF NOT EXISTS best_by_game ON best_scores (game, score DESC, created_at);

-- Running totals per game, so "N runs by M players" costs one row read.
CREATE TABLE IF NOT EXISTS game_stats (
  game    TEXT    PRIMARY KEY,
  runs    INTEGER NOT NULL DEFAULT 0,
  players INTEGER NOT NULL DEFAULT 0
);

-- Lets the dashboard's delete recompute one player's best without a scan.
CREATE INDEX IF NOT EXISTS scores_by_player ON scores (game, initials, score DESC);

-- Backfill from the runs already stored. OR IGNORE keeps this file safe to
-- re-run: rows the Worker has kept current since are left alone.
INSERT OR IGNORE INTO best_scores (game, initials, score, created_at)
  SELECT game, initials, MAX(score), created_at FROM scores GROUP BY game, initials;
INSERT OR IGNORE INTO game_stats (game, runs, players)
  SELECT game, COUNT(*), COUNT(DISTINCT initials) FROM scores GROUP BY game;
