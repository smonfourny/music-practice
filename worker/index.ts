import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { localDate, replay, type Exercise, type Rating, type Schedule } from '../shared/domain'
import { categorySchema, chordRef, customChordSchema, dateSchema, daySchema, exerciseSchema, idSchema, lessonChangeSchema, lessonDaySchema, lessonSchema, logSchema, noteCallsSchema, scalePlaysSchema, pieceSchema, scheduleSchema, settingsSchema, skipsSchema, suspendSchema, weekSchema } from '../shared/schema'
import { review } from './review'
import { opt, settingsOf, toCategory, toChord, toDay, toExercise, toLessons, toLog, toNoteCount, toScaleCount, toPiece, type Row } from './rows'
import { auth, currentUser, requireUser, sameOrigin, type AppEnv } from './auth'

const rows = async (db: D1Database, sql: string, ...args: unknown[]) => (await db.prepare(sql).bind(...args).all<Row>()).results

class NotFound extends Error {}
class BadInput extends Error {}
async function body<T extends z.ZodType>(req: { json(): Promise<unknown> }, schema: T): Promise<z.output<T>> {
  return schema.parse(await req.json().catch(() => { throw new BadInput('The request is not valid JSON') }))
}

/** All of someone's lessons. Every change to one answers with this, because a change can touch two of them. */
async function lessonsOf(db: D1Database, userId: string) {
  const [lessons, days] = await db.batch<Row>(['lessons', 'lesson_days'].map(t => db.prepare(`SELECT * FROM ${t} WHERE user_id = ?`).bind(userId)))
  return { lessons: toLessons(lessons.results, days.results) }
}

/** Rebuilds an exercise's schedule from its practice history and returns the exercise. */
async function reschedule(db: D1Database, userId: string, id: string): Promise<Exercise | undefined> {
  const row = await db.prepare('SELECT * FROM exercises WHERE user_id = ? AND id = ?').bind(userId, id).first<Row>()
  if (!row) return
  const base: Schedule = { step: Number(row.base_step), due: String(row.base_due), lastPractice: opt(row.base_last) }
  const history = await rows(db, 'SELECT date, start_rating, rating, affects_schedule, created_at FROM logs WHERE user_id = ? AND exercise_id = ? AND date > ? AND affects_schedule = 1', userId, id, base.lastPractice ?? '')
  const s = replay(base, history.map(r => ({ date: String(r.date), startRating: opt<Rating>(r.start_rating), rating: opt<Rating>(r.rating), affectsSchedule: true, createdAt: Number(r.created_at) })))
  await db.prepare('UPDATE exercises SET step = ?, due = ?, last_practice = ? WHERE user_id = ? AND id = ?').bind(s.step, s.due, s.lastPractice ?? null, userId, id).run()
  return { ...toExercise(row), schedule: s }
}

const LOG_PAGE = 500

const data = new Hono<AppEnv>()
  .use(sameOrigin, requireUser)
  .route('/review', review)
  .get('/data', async c => {
    const db = c.env.DB, user = c.get('user')
    const of = (table: string) => db.prepare(`SELECT * FROM ${table} WHERE user_id = ?`).bind(user.id)
    const [categories, pieces, exercises, days, chords, favorites, statuses, lessons, lessonDays, access, notes, scales] = await db.batch<Row>([
      of('categories'), of('pieces'), of('exercises'),
      db.prepare('SELECT * FROM day_plans WHERE user_id = ? AND date >= ?').bind(user.id, localDate(new Date(Date.now() - 400 * 86_400_000))),
      of('custom_chords'), of('favorite_chords'), db.prepare('SELECT chord, status FROM chord_status WHERE user_id = ? ORDER BY added_at, chord').bind(user.id),
      of('lessons'), of('lesson_days'), of('ai_access'), of('note_practice'), of('scale_practice'),
    ])
    return c.json({
      user: { email: user.email, name: user.name }, settings: settingsOf(user),
      categories: categories.results.map(toCategory).sort((a, b) => a.position - b.position),
      pieces: pieces.results.map(toPiece), exercises: exercises.results.map(toExercise), days: days.results.map(toDay),
      customChords: chords.results.map(toChord), favorites: favorites.results.map(r => String(r.chord)),
      chordStatus: Object.fromEntries(statuses.results.map(r => [r.chord, r.status])),
      lessons: toLessons(lessons.results, lessonDays.results),
      notes: notes.results.map(toNoteCount), scales: scales.results.map(toScaleCount),
      // Left out for everyone who cannot use it.
      ...(access.results.length && { aiReview: true }),
    })
  })
  .get('/logs', async c => {
    const found = await rows(c.env.DB, 'SELECT * FROM logs WHERE user_id = ? AND id > ? ORDER BY id LIMIT ?', c.get('user').id, c.req.query('after') ?? '', LOG_PAGE)
    return c.json({ logs: found.map(toLog), next: found.length === LOG_PAGE ? String(found.at(-1)!.id) : null })
  })

  .put('/categories/:id', async c => {
    const id = idSchema.parse(c.req.param('id')), v = await body(c.req, categorySchema)
    await c.env.DB.prepare(
      `INSERT INTO categories (user_id, id, name, color, subcategories, position, archived) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET name = excluded.name, color = excluded.color, subcategories = excluded.subcategories, position = excluded.position, archived = excluded.archived`,
    ).bind(c.get('user').id, id, v.name, v.color, JSON.stringify(v.subcategories), v.position, +v.archived).run()
    return c.json({ id, ...v })
  })
  .put('/pieces/:id', async c => {
    const id = idSchema.parse(c.req.param('id')), v = await body(c.req, pieceSchema)
    await c.env.DB.prepare(
      `INSERT INTO pieces (user_id, id, name, artist, notes, links, archived, suspended_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET name = excluded.name, artist = excluded.artist, notes = excluded.notes, links = excluded.links, archived = excluded.archived, suspended_on = excluded.suspended_on`,
    ).bind(c.get('user').id, id, v.name, v.artist, v.notes, JSON.stringify(v.links), +v.archived, v.suspendedOn ?? null).run()
    return c.json({ id, ...v })
  })
  .put('/exercises/:id', async c => {
    const id = idSchema.parse(c.req.param('id')), v = await body(c.req, exerciseSchema)
    const start = v.startDue ?? localDate()
    // Editing never touches the schedule columns: those only come from practice or from /schedule.
    const row = await c.env.DB.prepare(
      `INSERT INTO exercises (user_id, id, name, category, subcategory, objective, strategy, minutes, bpm, target_bpm, mode, piece_id, chords, links, archived, steps, scale, base_step, base_due, step, due)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ifnull(?, ''), ifnull(?, ''), 0, ?, 0, ?)
       ON CONFLICT DO UPDATE SET name = excluded.name, category = excluded.category, subcategory = excluded.subcategory, objective = excluded.objective,
         strategy = excluded.strategy, minutes = excluded.minutes, bpm = excluded.bpm, target_bpm = excluded.target_bpm, mode = excluded.mode,
         piece_id = excluded.piece_id, chords = excluded.chords, links = excluded.links, archived = excluded.archived, steps = ifnull(?, steps), scale = ifnull(?, scale)
       RETURNING *`,
    ).bind(c.get('user').id, id, v.name, v.category, v.subcategory, v.objective, v.strategy, v.minutes ?? null, v.bpm ?? null, v.targetBpm ?? null, v.mode,
      v.pieceId ?? null, JSON.stringify(v.chords), JSON.stringify(v.links), +v.archived, v.steps ?? null, v.scale ?? null, start, start, v.steps ?? null, v.scale ?? null).first<Row>()
    return c.json(toExercise(row!))
  })
  .put('/exercises/:id/suspended', async c => {
    const id = idSchema.parse(c.req.param('id')), { suspendedOn } = await body(c.req, suspendSchema)
    // Coming back is a fresh start, so older skips no longer count.
    const row = await c.env.DB.prepare("UPDATE exercises SET suspended_on = ?1, skips = iif(?1 IS NULL, '[]', skips) WHERE user_id = ?2 AND id = ?3 RETURNING *").bind(suspendedOn, c.get('user').id, id).first<Row>()
    if (!row) throw new NotFound()
    return c.json(toExercise(row))
  })
  .put('/exercises/:id/skips', async c => {
    const id = idSchema.parse(c.req.param('id')), { skips } = await body(c.req, skipsSchema)
    const row = await c.env.DB.prepare('UPDATE exercises SET skips = ? WHERE user_id = ? AND id = ? RETURNING *').bind(JSON.stringify(skips.slice(-20)), c.get('user').id, id).first<Row>()
    if (!row) throw new NotFound()
    return c.json(toExercise(row))
  })
  .post('/exercises/:id/schedule', async c => {
    const id = idSchema.parse(c.req.param('id')), v = await body(c.req, scheduleSchema)
    // The new baseline starts after the last practice that already counted, so that practice is not counted twice.
    const row = await c.env.DB.prepare(
      `UPDATE exercises SET base_step = COALESCE(?1, step), base_due = ?2, base_last = last_practice, step = COALESCE(?1, step), due = ?2
       WHERE user_id = ?3 AND id = ?4 RETURNING *`,
    ).bind(v.step ?? null, v.due, c.get('user').id, id).first<Row>()
    if (!row) throw new NotFound()
    return c.json(toExercise(row))
  })

  .put('/logs/:id', async c => {
    const db = c.env.DB, userId = c.get('user').id
    const id = idSchema.parse(c.req.param('id')), v = await body(c.req, logSchema)
    const before = await db.prepare('SELECT exercise_id FROM logs WHERE user_id = ? AND id = ?').bind(userId, id).first<Row>()
    const affects = v.affectsSchedule && !!v.exerciseId
    const row = await db.prepare(
      `INSERT INTO logs (user_id, id, exercise_id, piece_id, category, name, section, date, minutes, bpm, start_rating, rating, affects_schedule, goal, obstacle, strategy, next_focus, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET exercise_id = excluded.exercise_id, piece_id = excluded.piece_id, category = excluded.category, name = excluded.name, section = excluded.section,
         date = excluded.date, minutes = excluded.minutes, bpm = excluded.bpm, start_rating = excluded.start_rating, rating = excluded.rating,
         affects_schedule = excluded.affects_schedule, goal = excluded.goal, obstacle = excluded.obstacle, strategy = excluded.strategy, next_focus = excluded.next_focus, notes = excluded.notes
       RETURNING *`,
    ).bind(userId, id, v.exerciseId ?? null, v.pieceId ?? null, v.category ?? null, v.name, v.section, v.date, v.minutes ?? null, v.bpm ?? null, v.startRating ?? null, v.rating ?? null,
      +affects, v.goal, v.obstacle, v.strategy, v.nextFocus, v.notes, Date.now()).first<Row>()
    if (v.exerciseId && v.bpm)
      // The exercise's working tempo follows its most recent practice, not a back-dated entry.
      await db.prepare(
        `UPDATE exercises SET bpm = ?1 WHERE user_id = ?2 AND id = ?3
         AND NOT EXISTS (SELECT 1 FROM logs WHERE user_id = ?2 AND exercise_id = ?3 AND date > ?4)`,
      ).bind(v.bpm, userId, v.exerciseId, v.date).run()
    const touched = new Set([opt<string>(before?.exercise_id ?? null), v.exerciseId].filter(x => x !== undefined))
    const exercises = await Promise.all([...touched].map(x => reschedule(db, userId, x)))
    return c.json({ log: toLog(row!), exercises: exercises.filter(Boolean) })
  })
  .delete('/logs/:id', async c => {
    const db = c.env.DB, userId = c.get('user').id
    const row = await db.prepare('DELETE FROM logs WHERE user_id = ? AND id = ? RETURNING exercise_id').bind(userId, c.req.param('id')).first<Row>()
    if (!row) throw new NotFound()
    const exercise = row.exercise_id ? await reschedule(db, userId, String(row.exercise_id)) : undefined
    return c.json({ exercises: exercise ? [exercise] : [] })
  })

  .put('/days/:date', async c => {
    const date = dateSchema.parse(c.req.param('date')), v = await body(c.req, daySchema)
    await c.env.DB.prepare('INSERT INTO day_plans (user_id, date, body) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET body = excluded.body').bind(c.get('user').id, date, JSON.stringify(v)).run()
    return c.json({ date, ...v })
  })

  .put('/lessons/:id', async c => {
    const db = c.env.DB, user = c.get('user').id, id = idSchema.parse(c.req.param('id')), v = await body(c.req, lessonSchema)
    await db.batch([
      db.prepare('INSERT INTO lessons (user_id, id, date, time, weeks) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET date = excluded.date, time = excluded.time, weeks = excluded.weeks')
        .bind(user, id, v.date, v.time ?? null, v.weeks ?? null),
      // The new date is that of the first lesson, so an earlier move of that one no longer applies.
      db.prepare('UPDATE lesson_days SET moved_to = NULL, time = NULL WHERE user_id = ? AND lesson_id = ? AND n = 0').bind(user, id),
    ])
    return c.json(await lessonsOf(db, user))
  })
  .put('/lessons/:id/days/:n', async c => {
    const db = c.env.DB, user = c.get('user').id, v = await body(c.req, lessonDaySchema)
    await db.prepare(
      `INSERT INTO lesson_days (user_id, lesson_id, n, moved_to, time, cancelled, questions, covered) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET moved_to = excluded.moved_to, time = excluded.time, cancelled = excluded.cancelled, questions = excluded.questions, covered = excluded.covered`,
    ).bind(user, idSchema.parse(c.req.param('id')), weekSchema.parse(c.req.param('n')), v.movedTo ?? null, v.time ?? null, +v.cancelled, v.questions, v.covered).run()
    return c.json(await lessonsOf(db, user))
  })
  .post('/lessons/:id/change', async c => {
    const db = c.env.DB, user = c.get('user').id, id = idSchema.parse(c.req.param('id')), v = await body(c.req, lessonChangeSchema)
    // Safe to repeat, in case the answer to the first try got lost.
    const [added] = await db.batch([
      db.prepare(`INSERT INTO lessons (user_id, id, date, time, weeks) SELECT user_id, ?1, ?2, ?3, weeks - ?4 FROM lessons WHERE user_id = ?5 AND id = ?6
        ON CONFLICT DO UPDATE SET date = excluded.date, time = excluded.time`).bind(v.newId, v.date, v.time ?? null, v.from, user, id),
      db.prepare('UPDATE lessons SET weeks = ? WHERE user_id = ? AND id = ?').bind(v.from, user, id),
      db.prepare(`UPDATE OR REPLACE lesson_days SET lesson_id = ?1, n = n - ?2, moved_to = CASE WHEN n = ?2 THEN NULL ELSE moved_to END, time = CASE WHEN n = ?2 THEN NULL ELSE time END
        WHERE user_id = ?3 AND lesson_id = ?4 AND n >= ?2`).bind(v.newId, v.from, user, id),
    ])
    if (!added.meta.changes) throw new NotFound()
    return c.json(await lessonsOf(db, user))
  })
  /** Removes a lesson, or with `from` only that week and the later ones. */
  .delete('/lessons/:id', async c => {
    const db = c.env.DB, user = c.get('user').id, id = c.req.param('id'), from = weekSchema.parse(c.req.query('from') ?? 0)
    const [changed] = await db.batch(from
      ? [db.prepare('UPDATE lessons SET weeks = ? WHERE user_id = ? AND id = ?').bind(from, user, id), db.prepare('DELETE FROM lesson_days WHERE user_id = ? AND lesson_id = ? AND n >= ?').bind(user, id, from)]
      : [db.prepare('DELETE FROM lessons WHERE user_id = ? AND id = ?').bind(user, id)])
    if (!changed.meta.changes) throw new NotFound()
    return c.json(await lessonsOf(db, user))
  })

  .put('/settings', async c => {
    const v = await body(c.req, settingsSchema)
    await c.env.DB.prepare('UPDATE users SET settings = ? WHERE id = ?').bind(JSON.stringify(v), c.get('user').id).run()
    return c.json(v)
  })

  .put('/custom-chords/:id', async c => {
    const id = idSchema.parse(c.req.param('id')), v = await body(c.req, customChordSchema)
    await c.env.DB.prepare('INSERT INTO custom_chords (user_id, id, name, frets, fingers) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET name = excluded.name, frets = excluded.frets, fingers = excluded.fingers')
      .bind(c.get('user').id, id, v.name, JSON.stringify(v.frets), JSON.stringify(v.fingers)).run()
    return c.json({ id, ...v })
  })
  .put('/favorites', async c => {
    const v = await body(c.req, z.object({ chord: chordRef, favorite: z.boolean() }))
    await c.env.DB.prepare(v.favorite ? 'INSERT OR IGNORE INTO favorite_chords (user_id, chord) VALUES (?, ?)' : 'DELETE FROM favorite_chords WHERE user_id = ? AND chord = ?')
      .bind(c.get('user').id, v.chord).run()
    return c.json(v)
  })
  .put('/chord-status', async c => {
    const v = await body(c.req, z.object({ chord: chordRef, status: z.enum(['learning', 'learned']).nullable() })), db = c.env.DB, user = c.get('user').id
    await (v.status ? db.prepare('INSERT INTO chord_status (user_id, chord, status, added_at) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET status = excluded.status').bind(user, v.chord, v.status, Date.now())
      : db.prepare('DELETE FROM chord_status WHERE user_id = ? AND chord = ?').bind(user, v.chord)).run()
    return c.json(v)
  })
  .put('/notes', async c => {
    const { calls } = await body(c.req, noteCallsSchema)
    // One statement for all of them. A call that was counted before has the same time, so it can only change whether it was missed.
    await c.env.DB.prepare(
      `INSERT INTO note_practice (user_id, note, string, count, missed, last_at)
       SELECT ?1, value ->> 'note', value ->> 'string', 1, value ->> 'missed', value ->> 'at' FROM json_each(?2) WHERE true ORDER BY value ->> 'at'
       ON CONFLICT DO UPDATE SET count = count + (excluded.last_at > last_at), missed = iif(excluded.last_at >= last_at, excluded.missed, missed), last_at = max(last_at, excluded.last_at)`,
    ).bind(c.get('user').id, JSON.stringify(calls)).run()
    return c.json({ ok: true })
  })
  .put('/scales', async c => {
    const { plays } = await body(c.req, scalePlaysSchema)
    // Time that was counted before has the same end, so sending it twice does no harm.
    await c.env.DB.prepare(
      `INSERT INTO scale_practice (user_id, scale, shape, seconds, last_at)
       SELECT ?1, value ->> 'scale', value ->> 'shape', value ->> 'seconds', value ->> 'at' FROM json_each(?2) WHERE true ORDER BY value ->> 'at'
       ON CONFLICT DO UPDATE SET seconds = seconds + iif(excluded.last_at > last_at, excluded.seconds, 0), last_at = max(last_at, excluded.last_at)`,
    ).bind(c.get('user').id, JSON.stringify(plays)).run()
    return c.json({ ok: true })
  })
  // A piece, category or exercise that has history is protected by its foreign keys: see the 409 below.
  .delete('/:kind{categories|pieces|exercises|custom-chords}/:id', async c => {
    const table = { categories: 'categories', pieces: 'pieces', exercises: 'exercises', 'custom-chords': 'custom_chords' }[c.req.param('kind')]
    const { meta } = await c.env.DB.prepare(`DELETE FROM ${table} WHERE user_id = ? AND id = ?`).bind(c.get('user').id, c.req.param('id')).run()
    if (!meta.changes) throw new NotFound()
    return c.json({ ok: true })
  })
  .delete('/account', async c => {
    await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(c.get('user').id).run()
    return c.json({ ok: true })
  })

const app = new Hono<AppEnv>()
app.use('/api/*', bodyLimit({ maxSize: 64 * 1024, onError: c => c.json({ error: 'That is too much text for one entry' }, 413) }), async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store')
  c.header('X-Content-Type-Options', 'nosniff')
})
app.route('/api/auth', auth)
app.get('/api/me', async c => c.json({ signedIn: !!(await currentUser(c)) }))
app.route('/api', data)
app.notFound(c => c.json({ error: 'Not found' }, 404))
app.onError((e, c) => {
  if (e instanceof z.ZodError) return c.json({ error: e.issues.map(i => [i.path.join('.'), i.message].filter(Boolean).join(': ')).join('; ') }, 400)
  if (e instanceof BadInput) return c.json({ error: e.message }, 400)
  if (e instanceof NotFound) return c.json({ error: 'Not found' }, 404)
  if (/FOREIGN KEY/.test(e.message))
    return c.req.method === 'DELETE'
      ? c.json({ error: 'This is still in use, so it cannot be deleted. Archive it to keep its history.' }, 409)
      : c.json({ error: 'That refers to something that is not in your library.' }, 422)
  console.error(e)
  return c.json({ error: 'Something went wrong on the server' }, 500)
})
export default app
