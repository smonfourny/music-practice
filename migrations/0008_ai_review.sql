-- Who may use the AI practice review. The app cannot add a row here: the owner does it in the database.
CREATE TABLE ai_access (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  -- Off until the person turns it on.
  enabled INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TABLE ai_reviews (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  -- What was sent, so that the same question is never paid for twice.
  sent_hash TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;

-- Every AI call, with its cost. A row is written before the call, so a call that fails still counts.
-- It outlives the account, without the name, because the limits are for the whole app.
CREATE TABLE ai_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  day TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  neurons INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX ai_ledger_day ON ai_ledger(day);
