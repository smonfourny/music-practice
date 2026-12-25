-- Every practice row is keyed by its owner first. Foreign keys include user_id too, so the database itself
-- refuses a row that points at another user's exercise, piece or category.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  settings TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

-- Only a hash of the session token is stored, so a copy of the database cannot be used to sign in.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  writes INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
) WITHOUT ROWID;

CREATE TABLE categories (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  subcategories TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;

CREATE TABLE pieces (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  artist TEXT NOT NULL,
  notes TEXT NOT NULL,
  links TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;

CREATE TABLE exercises (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  subcategory TEXT NOT NULL,
  objective TEXT NOT NULL,
  strategy TEXT NOT NULL,
  minutes INTEGER,
  bpm INTEGER,
  target_bpm INTEGER,
  mode TEXT NOT NULL CHECK (mode IN ('spaced', 'routine', 'flexible')),
  piece_id TEXT,
  chords TEXT NOT NULL,
  links TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  -- Where the schedule starts from: creation, or the last manual reschedule. Logs are replayed on top of it.
  base_step INTEGER NOT NULL,
  base_due TEXT NOT NULL,
  base_last TEXT,
  -- The replayed result.
  step INTEGER NOT NULL,
  due TEXT NOT NULL,
  last_practice TEXT,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, category) REFERENCES categories(user_id, id),
  FOREIGN KEY (user_id, piece_id) REFERENCES pieces(user_id, id)
) WITHOUT ROWID;
CREATE INDEX exercises_category ON exercises(user_id, category);
CREATE INDEX exercises_piece ON exercises(user_id, piece_id);

CREATE TABLE logs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  exercise_id TEXT,
  piece_id TEXT,
  category TEXT,
  name TEXT NOT NULL,
  section TEXT NOT NULL,
  date TEXT NOT NULL,
  minutes INTEGER,
  bpm INTEGER,
  start_rating TEXT,
  rating TEXT,
  affects_schedule INTEGER NOT NULL,
  goal TEXT NOT NULL,
  obstacle TEXT NOT NULL,
  strategy TEXT NOT NULL,
  next_focus TEXT NOT NULL,
  notes TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, exercise_id) REFERENCES exercises(user_id, id),
  FOREIGN KEY (user_id, piece_id) REFERENCES pieces(user_id, id),
  FOREIGN KEY (user_id, category) REFERENCES categories(user_id, id)
) WITHOUT ROWID;
CREATE INDEX logs_exercise ON logs(user_id, exercise_id, date);
CREATE INDEX logs_piece ON logs(user_id, piece_id);
CREATE INDEX logs_category ON logs(user_id, category);

CREATE TABLE day_plans (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  body TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
) WITHOUT ROWID;

CREATE TABLE custom_chords (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  frets TEXT NOT NULL,
  fingers TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;

CREATE TABLE favorite_chords (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chord TEXT NOT NULL,
  PRIMARY KEY (user_id, chord)
) WITHOUT ROWID;
