-- The day a piece was suspended, or NULL while it is being practised.
ALTER TABLE pieces ADD COLUMN suspended_on TEXT;
