-- Pieces are practised as a whole too. Each one gets an item of its own in the plan, with the id `whole_<piece id>`.
-- New pieces get theirs from the app; this adds it to the pieces that already exist.
INSERT OR IGNORE INTO exercises (user_id, id, name, category, subcategory, objective, strategy, minutes, mode, piece_id, chords, links, base_step, base_due, step, due)
SELECT p.user_id, 'whole_' || p.id, p.name, c.id, 'Whole piece', '', '', 10, 'spaced', p.id, '[]', '[]', 0, date('now', '-12 hours'), 0, date('now', '-12 hours')
FROM pieces p JOIN categories c ON c.user_id = p.user_id AND c.id = 'repertoire';
