-- The key and scale that an exercise is about, such as 'A|harmonic-minor', to show its CAGED shapes. Empty for none.
-- The supplied A major exercises get theirs in the copies that people already have.
ALTER TABLE exercises ADD COLUMN scale TEXT NOT NULL DEFAULT '';
UPDATE exercises SET scale = 'A|major' WHERE category = 'scales' AND name IN ('A major scale', 'Major scale in thirds', 'Major scale in arpeggios');
