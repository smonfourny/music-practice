-- Lessons with a teacher. `weeks` is how many weeks in a row the lesson takes place: 1 for a single lesson, NULL for one
-- that repeats every week until further notice. Dates and times are the user's local ones.
CREATE TABLE lessons (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT,
  weeks INTEGER,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;

-- What is particular to one lesson. `n` counts the weeks from the first one, which is 0. When `moved_to` is set, that
-- date and `time` replace the usual ones.
CREATE TABLE lesson_days (
  user_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  moved_to TEXT,
  time TEXT,
  cancelled INTEGER NOT NULL DEFAULT 0,
  questions TEXT NOT NULL,
  covered TEXT NOT NULL,
  PRIMARY KEY (user_id, lesson_id, n),
  FOREIGN KEY (user_id, lesson_id) REFERENCES lessons(user_id, id) ON DELETE CASCADE
) WITHOUT ROWID;
