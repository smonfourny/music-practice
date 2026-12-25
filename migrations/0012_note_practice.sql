-- Which notes someone has been asked for on each string, by exercises that call notes. `missed` is about the last time only.
CREATE TABLE note_practice (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  string INTEGER NOT NULL,
  count INTEGER NOT NULL,
  missed INTEGER NOT NULL,
  last_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, note, string)
) WITHOUT ROWID;
