-- The day an exercise was suspended, or NULL while it is in the plan. Skips are the days on which it was skipped, as a JSON list.
ALTER TABLE exercises ADD COLUMN suspended_on TEXT;
ALTER TABLE exercises ADD COLUMN skips TEXT NOT NULL DEFAULT '[]';
