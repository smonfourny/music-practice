-- The chords someone is learning now, and the ones they have learned.
CREATE TABLE chord_status (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chord TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('learning', 'learned')),
  added_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, chord)
) WITHOUT ROWID;
