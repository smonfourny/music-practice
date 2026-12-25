-- How long someone has played each shape of each scale, while the metronome or a session was running.
CREATE TABLE scale_practice (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scale TEXT NOT NULL,
  shape TEXT NOT NULL,
  seconds INTEGER NOT NULL,
  last_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, scale, shape)
) WITHOUT ROWID;
