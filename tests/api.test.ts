// Runs the real Worker code against a real local D1 database (workerd's SQLite) with the real migrations.
import { chordChanges, starterExercises, wholePieceSteps } from '../shared/domain'
import { countCalls, type NoteCount } from '../shared/notes'
import { countPlays, type ScaleCount } from '../shared/scale-log'
import { scaleShapesExercise } from '../shared/scales'
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import { lessonsBetween, type Lesson } from '../shared/lessons'
import type { ExerciseInput, LogInput } from '../shared/schema'
import { createSession, upsertUser } from '../worker/auth'
import app from '../worker/index'
import { LIMITS } from '../worker/review'
import { plusDays } from '../shared/domain'

const origin = 'https://practice.test'
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>, db: D1Database, env: any

beforeAll(async () => {
  proxy = await getPlatformProxy<{ DB: D1Database }>({ persist: false, remoteBindings: false })
  db = proxy.env.DB
  env = { DB: db, GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret' }
  const sql = readdirSync('migrations').sort().map(f => readFileSync('migrations/' + f, 'utf8')).join('\n').replace(/--.*$/gm, '')
  await db.batch(sql.split(';').map(s => s.trim()).filter(Boolean).map(s => db.prepare(s)))
}, 30_000)
afterAll(() => proxy?.dispose())

type Client = (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; body: any }>
const client = (token?: string): Client => async (method, path, body, headers = {}) => {
  const res = await app.request(origin + '/api' + path, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { origin, ...(token && { cookie: '__Host-session=' + token }), ...headers },
  }, env)
  return { status: res.status, body: await res.json() }
}
let n = 0
async function signIn() {
  const id = await upsertUser(db, { sub: 'google-' + ++n, email: `u${n}@example.com`, name: 'User ' + n })
  return { id, call: client(await createSession(db, id)) }
}
const exercise = (over: Partial<ExerciseInput> = {}): ExerciseInput => ({ name: 'Scale', category: 'scales', mode: 'spaced', startDue: '2026-01-01', ...over })
const log = (over: Partial<LogInput> = {}): LogInput => ({ name: 'Scale', date: '2026-01-01', exerciseId: 'e1', affectsSchedule: true, rating: 'solid', ...over })

let a: Client, b: Client
beforeEach(async () => { a = (await signIn()).call; b = (await signIn()).call })

describe('access', () => {
  it('refuses every data route without a session, or with an invalid one', async () => {
    for (const call of [client(), client('0'.repeat(64))])
      for (const [method, path] of [['GET', '/data'], ['GET', '/logs'], ['PUT', '/exercises/e1'], ['PUT', '/settings'], ['DELETE', '/logs/x'], ['DELETE', '/account']])
        expect((await call(method, path, method === 'PUT' ? {} : undefined)).status, method + path).toBe(401)
  })
  it('refuses an expired session', async () => {
    const id = await upsertUser(db, { sub: 'old' }), token = await createSession(db, id)
    await db.prepare('UPDATE sessions SET expires_at = 1 WHERE user_id = ?').bind(id).run()
    expect((await client(token)('GET', '/data')).status).toBe(401)
  })
  it('refuses writes from another site', async () => {
    expect((await a('PUT', '/exercises/e1', exercise(), { origin: 'https://evil.test' })).status).toBe(403)
    expect((await a('POST', '/auth/logout', undefined, { origin: 'https://evil.test' })).status).toBe(403)
  })
  it('ends the session on the server at sign-out', async () => {
    await a('POST', '/auth/logout')
    expect((await a('GET', '/data')).status).toBe(401)
  })
  it('stores only a hash of the session token', async () => {
    const token = await createSession(db, (await signIn()).id)
    expect(await db.prepare('SELECT 1 FROM sessions WHERE token_hash = ?').bind(token).first()).toBeNull()
  })
  it('limits how much one account can write in a day', async () => {
    const u = await signIn()
    await db.prepare('INSERT INTO usage VALUES (?, ?, 3000)').bind(u.id, new Date().toISOString().slice(0, 10)).run()
    expect((await u.call('PUT', '/exercises/e1', exercise())).status).toBe(429)
  })
})

describe('chords', () => {
  it('keeps what is being learned in the order it was chosen, and forgets what is taken off', async () => {
    const u = await signIn(), set = (chord: string, status: string | null) => u.call('PUT', '/chord-status', { chord, status })
    for (const c of ['z', 'a', 'm']) { expect((await set(c, 'learning')).status).toBe(200); await new Promise(r => setTimeout(r, 3)) }
    await set('z', 'learned'); await set('m', null)
    const { chordStatus } = (await u.call('GET', '/data')).body
    expect(Object.entries(chordStatus)).toEqual([['z', 'learned'], ['a', 'learning']])
    expect((await set('a', 'mastered')).status).toBe(400)
  })
})

describe('lessons', () => {
  const lessons = async (u: Client) => (await u('GET', '/data')).body.lessons as Lesson[]
  const dates = async (u: Client) => lessonsBetween(await lessons(u), '2026-01-01', '2026-02-10').map(l => [l.date, l.time, l.questions])
  it('changes the usual time from one week on, and takes the later notes along', async () => {
    await a('PUT', '/lessons/l1', { date: '2026-01-05', time: '17:00' })
    await a('PUT', '/lessons/l1/days/0', { questions: 'first' })
    await a('PUT', '/lessons/l1/days/2', { questions: 'third', movedTo: '2026-01-20', time: '09:00' })
    await a('PUT', '/lessons/l1/days/3', { questions: 'fourth', movedTo: '2026-01-29' })
    const change = { from: 2, newId: 'l2', date: '2026-01-21', time: '18:30' }
    for (let i = 0; i < 2; i++) {
      expect((await a('POST', '/lessons/l1/change', change)).status).toBe(200)
      expect(await dates(a)).toEqual([['2026-01-05', '17:00', 'first'], ['2026-01-12', '17:00', ''], ['2026-01-21', '18:30', 'third'], ['2026-01-29', undefined, 'fourth'], ['2026-02-04', '18:30', '']])
    }
  })
  it('ends weekly lessons without losing the earlier ones, and deletes one with its notes', async () => {
    await a('PUT', '/lessons/l1', { date: '2026-01-05' })
    for (const n of [0, 1]) await a('PUT', '/lessons/l1/days/' + n, { covered: 'week ' + n })
    await a('DELETE', '/lessons/l1?from=1')
    expect(await lessons(a)).toEqual([{ id: 'l1', date: '2026-01-05', weeks: 1, days: [{ n: 0, cancelled: false, questions: '', covered: 'week 0' }] }])
    expect((await a('DELETE', '/lessons/l1')).body.lessons).toEqual([])
    expect((await a('DELETE', '/lessons/l1')).status).toBe(404)
  })
  it('refuses times and weeks that do not exist, and lessons that are not yours', async () => {
    expect((await a('PUT', '/lessons/l1', { date: '2026-01-05', time: '25:00' })).status).toBe(400)
    await a('PUT', '/lessons/l1', { date: '2026-01-05' })
    expect((await a('PUT', '/lessons/l1/days/-1', {})).status).toBe(400)
    const before = await lessons(a)
    expect((await b('PUT', '/lessons/l1/days/0', { questions: 'x' })).status).toBe(422)
    expect((await b('POST', '/lessons/l1/change', { from: 1, newId: 'l2', date: '2026-01-06' })).status).toBe(404)
    expect((await b('DELETE', '/lessons/l1')).status).toBe(404)
    expect(await lessons(b)).toEqual([]); expect(await lessons(a)).toEqual(before)
  })
})

describe('isolation between users', () => {
  it('never shows, changes or deletes another user\'s data, even when the ids are the same', async () => {
    await a('PUT', '/pieces/p1', { name: 'A piece' })
    await a('PUT', '/exercises/e1', exercise({ name: 'A secret', pieceId: 'p1' }))
    await a('PUT', '/logs/l1', log({ notes: 'private' }))
    await a('PUT', '/custom-chords/c1', { name: 'A chord', frets: [-1, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0] })
    await a('PUT', '/favorites', { chord: 'custom_c1', favorite: true })
    await a('PUT', '/chord-status', { chord: 'custom_c1', status: 'learning' })
    await a('PUT', '/days/2026-01-01', { rest: true })
    const before = (await a('GET', '/data')).body, logsBefore = (await a('GET', '/logs')).body

    const seen = (await b('GET', '/data')).body
    for (const k of ['pieces', 'exercises', 'days', 'customChords', 'favorites']) expect(seen[k], k).toEqual([])
    expect(seen.chordStatus).toEqual({})
    expect((await b('GET', '/logs')).body.logs).toEqual([])

    for (const path of ['/logs/l1', '/exercises/e1', '/pieces/p1', '/custom-chords/c1']) expect((await b('DELETE', path)).status, path).toBe(404)
    expect((await b('POST', '/exercises/e1/schedule', { due: '2030-01-01' })).status).toBe(404)
    await b('PUT', '/exercises/e1', exercise({ name: 'B version' }))
    await b('PUT', '/logs/l1', log({ notes: 'B notes', rating: 'struggled' }))
    await b('DELETE', '/account')

    expect((await a('GET', '/data')).body).toEqual(before)
    expect((await a('GET', '/logs')).body).toEqual(logsBefore)
  })
  it('refuses references to another user\'s rows', async () => {
    await a('PUT', '/pieces/pa', { name: 'A piece' })
    await a('PUT', '/exercises/ea', exercise())
    expect((await b('PUT', '/exercises/x', exercise({ pieceId: 'pa' }))).status).toBe(422)
    expect((await b('PUT', '/logs/x', log({ exerciseId: 'ea' }))).status).toBe(422)
    expect((await b('PUT', '/logs/x', log({ exerciseId: undefined, pieceId: 'pa' }))).status).toBe(422)
  })
})

describe('practice data', () => {
  const schedule = async () => (await a('GET', '/data')).body.exercises[0].schedule
  beforeEach(async () => { await a('PUT', '/exercises/e1', exercise({ bpm: 60 })) })

  it('starts an account with the default categories', async () => {
    const { categories } = (await a('GET', '/data')).body
    expect(categories).toHaveLength(6)
    expect(categories[2].subcategories).toContain('Sixteenth-note rhythms')
  })
  it('advances the schedule from practice, and takes it back when the log is deleted', async () => {
    const r = await a('PUT', '/logs/l1', log())
    expect(r.body.exercises[0].schedule).toEqual({ step: 1, due: '2026-01-02', lastPractice: '2026-01-01' })
    await a('DELETE', '/logs/l1')
    expect(await schedule()).toEqual({ step: 0, due: '2026-01-01' })
  })
  it('advances once a day, even when logs arrive together', async () => {
    await Promise.all(['l1', 'l2', 'l3'].map(id => a('PUT', '/logs/' + id, log())))
    expect((await schedule()).step).toBe(1)
  })
  it('gives the same schedule when history is entered out of order or saved twice', async () => {
    for (const [id, date] of [['l3', '2026-01-03'], ['l1', '2026-01-01'], ['l2', '2026-01-02'], ['l2', '2026-01-02']]) await a('PUT', '/logs/' + id, log({ date }))
    expect(await schedule()).toEqual({ step: 3, due: '2026-01-05', lastPractice: '2026-01-03' })
  })
  it('moves the schedule effect when a log is corrected to another exercise', async () => {
    await a('PUT', '/exercises/e2', exercise({ name: 'Other' }))
    await a('PUT', '/logs/l1', log())
    const r = await a('PUT', '/logs/l1', log({ exerciseId: 'e2' }))
    expect(Object.fromEntries(r.body.exercises.map((e: any) => [e.id, e.schedule.step]))).toEqual({ e1: 0, e2: 1 })
  })
  it('leaves the schedule alone unless the log opts in', async () => {
    await a('PUT', '/logs/l1', log({ affectsSchedule: undefined }))
    await a('PUT', '/logs/l2', { name: 'Just noodling', date: '2026-01-01', minutes: 10 })
    expect(await schedule()).toEqual({ step: 0, due: '2026-01-01' })
  })
  it('keeps a manual reschedule, and does not lose the schedule when the exercise is edited', async () => {
    await a('PUT', '/logs/l1', log())
    await a('POST', '/exercises/e1/schedule', { due: '2026-03-01' })
    await a('PUT', '/exercises/e1', exercise({ name: 'Renamed' }))
    await a('PUT', '/logs/l1', log({ notes: 'edited' }))
    expect(await schedule()).toEqual({ step: 1, due: '2026-03-01', lastPractice: '2026-01-01' })
    await a('PUT', '/logs/l2', log({ date: '2026-03-01' }))
    expect(await schedule()).toEqual({ step: 2, due: '2026-03-02', lastPractice: '2026-03-01' })
  })
  it('takes the working tempo from the latest practice only', async () => {
    await a('PUT', '/logs/l2', log({ date: '2026-01-05', bpm: 90 }))
    await a('PUT', '/logs/l1', log({ date: '2026-01-01', bpm: 50 }))
    expect((await a('GET', '/data')).body.exercises[0].bpm).toBe(90)
  })
  it('suspends and resumes an exercise, and counts its skips, whatever an older page saves', async () => {
    await a('PUT', '/exercises/e1', exercise())
    expect((await a('PUT', '/exercises/e1/skips', { skips: ['2026-01-03', '2026-01-04'] })).body.skips).toEqual(['2026-01-03', '2026-01-04'])
    expect((await a('PUT', '/exercises/e1/suspended', { suspendedOn: '2026-01-05' })).body).toMatchObject({ suspendedOn: '2026-01-05', skips: ['2026-01-03', '2026-01-04'] })
    expect((await a('PUT', '/exercises/e1', exercise({ name: 'Renamed' }))).body).toMatchObject({ name: 'Renamed', suspendedOn: '2026-01-05' })
    const back = (await a('PUT', '/exercises/e1/suspended', { suspendedOn: null })).body
    expect(back.skips).toEqual([]); expect(back).not.toHaveProperty('suspendedOn')
    const other = await signIn()
    expect([(await other.call('PUT', '/exercises/e1/suspended', { suspendedOn: '2026-01-05' })).status, (await other.call('PUT', '/exercises/e1/skips', { skips: [] })).status, (await a('PUT', '/exercises/e1/skips', { skips: ['soon'] })).status]).toEqual([404, 404, 400])
  })
  it('suspends and resumes a piece', async () => {
    await a('PUT', '/pieces/p1', { name: 'Blue Bossa', suspendedOn: '2026-01-05' })
    expect((await a('GET', '/data')).body.pieces[0].suspendedOn).toBe('2026-01-05')
    await a('PUT', '/pieces/p1', { name: 'Blue Bossa' })
    expect((await a('GET', '/data')).body.pieces[0]).not.toHaveProperty('suspendedOn')
  })
  it('keeps the steps when an older page saves an exercise without them', async () => {
    await a('PUT', '/exercises/e1', exercise({ steps: 'One\nTwo' }))
    expect((await a('PUT', '/exercises/e1', exercise({ name: 'Renamed' }))).body).toMatchObject({ name: 'Renamed', steps: 'One\nTwo' })
    expect((await a('PUT', '/exercises/e1', exercise({ steps: '' }))).body.steps).toBe('')
  })
  it('keeps the scale when an older page saves an exercise without it, and refuses one it does not know', async () => {
    expect((await a('PUT', '/exercises/e1', exercise({ scale: 'D|harmonic-minor' }))).body.scale).toBe('D|harmonic-minor')
    expect((await a('PUT', '/exercises/e1', exercise())).body.scale).toBe('D|harmonic-minor')
    expect((await a('PUT', '/exercises/e1', exercise({ scale: '' }))).body.scale).toBe('')
    expect((await a('PUT', '/exercises/e1', exercise({ scale: 'D|made-up' }))).status).toBe(400)
  })
  it('counts notes as the page does, once each, and for their owner only', async () => {
    const [u, other] = [await signIn(), await signIn()], call = (note: string, at: number, missed = false) => ({ note, string: 1, at, missed })
    const sent = [[call('C', 100), call('C#', 110), call('C', 120)], [call('C', 120)], [call('C', 120, true), call('C#', 90, true)]]
    for (const calls of sent) expect((await u.call('PUT', '/notes', { calls })).status).toBe(200)
    const sort = (n: any[]) => n.sort((a, b) => a.note.localeCompare(b.note)), notes = sort((await u.call('GET', '/data')).body.notes)
    expect(notes).toEqual([{ note: 'C', string: 1, count: 2, missed: true, lastAt: 120 }, { note: 'C#', string: 1, count: 1, missed: false, lastAt: 110 }])
    expect(sort(sent.reduce<NoteCount[]>(countCalls, []))).toEqual(notes)
    expect((await other.call('GET', '/data')).body.notes).toEqual([])
    for (const bad of [{ calls: [{ ...call('H', 1) }] }, { calls: [{ ...call('C', 1), string: 6 }] }, { calls: [] }]) expect((await u.call('PUT', '/notes', bad)).status).toBe(400)
  })
  it('adds up the time on each shape of a scale as the page does, once, and for its owner only', async () => {
    const [u, other] = [await signIn(), await signIn()], play = (shape: string, at: number, seconds = 10) => ({ scale: 'A|blues', shape, seconds, at })
    const sent = [[play('E', 100), play('D', 110), play('E', 120, 15)], [play('E', 120, 15)], [play('E', 130, 5)]]
    for (const plays of sent) expect((await u.call('PUT', '/scales', { plays })).status).toBe(200)
    const sort = (n: ScaleCount[]) => n.sort((a, b) => a.shape.localeCompare(b.shape)), scales = sort((await u.call('GET', '/data')).body.scales)
    expect(scales).toEqual([{ scale: 'A|blues', shape: 'D', seconds: 10, lastAt: 110 }, { scale: 'A|blues', shape: 'E', seconds: 30, lastAt: 130 }])
    expect(sort(sent.reduce<ScaleCount[]>(countPlays, []))).toEqual(scales)
    expect((await other.call('GET', '/data')).body.scales).toEqual([])
    for (const bad of [{ ...play('E', 1), scale: 'A|blues|E' }, { ...play('E', 1), scale: 'H|blues' }, play('B', 1), play('E', 1, 0), play('E', 1, 9999)]) expect((await u.call('PUT', '/scales', { plays: [bad] })).status).toBe(400)
  })
  it('gives the supplied exercises that people already have their steps, and leaves the rest alone', async () => {
    const u = await signIn()
    // Every migration that changes these texts, in order: what someone has from the first one ends up as the text of today.
    const sql = readdirSync('migrations').sort().flatMap(f => readFileSync('migrations/' + f, 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(s => s.startsWith('UPDATE exercises SET steps') && !s.includes('scales')))
    const kept = starterExercises.filter(e => e.category !== 'scales') // Migration 0010 renames the scale. See below.
    for (const [i, { steps: _, ...e }] of kept.entries()) await u.call('PUT', '/exercises/s' + i, { ...e, bpm: 99 })
    await u.call('PUT', '/exercises/own', exercise({ name: 'My own' }))
    await u.call('PUT', '/exercises/edited', exercise({ name: 'Internal pulse', steps: 'Mine' }))
    await u.call('PUT', '/pieces/p1', { name: 'Blue Bossa' }); await u.call('PUT', '/exercises/whole_p1', exercise({ name: 'Blue Bossa', category: 'repertoire', pieceId: 'p1' }))
    await db.batch(sql.map(s => db.prepare(s)))
    const steps = Object.fromEntries((await u.call('GET', '/data')).body.exercises.map((e: any) => [e.id, e.steps]))
    expect(steps).toEqual({ ...Object.fromEntries(kept.map((e, i) => ['s' + i, e.steps])), own: '', edited: 'Mine', whole_p1: wholePieceSteps })
    expect((await u.call('GET', '/data')).body.exercises.find((e: any) => e.id === 's0').bpm).toBe(99)
  })
  it('shortens chord changes without touching the chosen chords, and leaves edited texts alone', async () => {
    const u = await signIn(), sql = readFileSync('migrations/0009_short_steps.sql', 'utf8').replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)
    const now = chordChanges([{ ref: 'a', label: 'Am7' }, { ref: 'b', label: 'D7' }]), text = (s: string) => s.replaceAll('~', '\n').replaceAll("''", "'")
    const [from, to, end, endTo] = [...sql.at(-1)!.split('WHERE')[0].matchAll(/replace\('((?:[^']|'')*)', '~'/g)].map(m => text(m[1]))
    expect(from + 'Am7 | D7' + end).toMatch(/^Learn each shape first[^]*Bars: Am7 \| D7\n[^]*Got it when/)
    expect(to + 'Am7 | D7' + endTo).toBe(now.steps)
    await u.call('PUT', '/exercises/cc', exercise({ name: 'Mine', steps: from + 'Am7 | D7' + end })); await u.call('PUT', '/exercises/edited', exercise({ steps: from + 'Am7 | D7' + end + ' And more.' }))
    await db.batch(sql.map(s => db.prepare(s)))
    const steps = Object.fromEntries((await u.call('GET', '/data')).body.exercises.map((e: any) => [e.id, e.steps]))
    expect(steps).toEqual({ cc: now.steps, edited: from + 'Am7 | D7' + end + ' And more.' })
  })
  it('frees the supplied scale exercises from A major, unless someone has edited them', async () => {
    const u = await signIn(), read = (f: string) => readFileSync('migrations/' + f, 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(s => s.startsWith('UPDATE'))
    const old = { name: 'A major scale', category: 'scales', objective: 'Ascending and descending, with consistent alternate picking.', bpm: 88 }
    await u.call('PUT', '/exercises/old', exercise(old)); await u.call('PUT', '/exercises/mine', exercise({ ...old, objective: 'Mine' })); await u.call('PUT', '/exercises/blues', exercise({ name: 'E blues', category: 'scales', scale: 'E|blues' }))
    await u.call('PUT', '/logs/l1', log({ exerciseId: 'old' }))
    for (const f of ['0005_exercise_steps.sql', '0006_exercise_scale.sql', '0010_scale_shapes.sql']) await db.batch(read(f).map(s => db.prepare(s)))
    const get = async (id: string) => (await u.call('GET', '/data')).body.exercises.find((e: any) => e.id === id)
    expect(await get('old')).toMatchObject({ name: 'Scale shapes', steps: scaleShapesExercise.steps, scale: 'A|major', objective: '', bpm: 88, schedule: { step: 1 } })
    expect(await get('mine')).toMatchObject({ name: 'A major scale', objective: 'Mine' }); expect((await get('mine')).steps).toMatch(/^Put your middle finger/)
    expect((await get('blues')).name).toBe('E minor blues')
  })
  it('gives pieces that already existed an item in the plan, once', async () => {
    const u = await signIn(), sql = readFileSync('migrations/0003_whole_pieces.sql', 'utf8').replace(/--.*$/gm, '')
    await u.call('PUT', '/pieces/p1', { name: 'Blue Bossa' })
    for (let i = 0; i < 2; i++) await db.prepare(sql).run()
    const { exercises } = (await u.call('GET', '/data')).body
    expect(exercises.map((e: any) => [e.id, e.name, e.pieceId, e.mode, e.schedule.step])).toEqual([['whole_p1', 'Blue Bossa', 'p1', 'spaced', 0]])
  })
  it('protects history: an exercise with logs can be archived but not deleted', async () => {
    await a('PUT', '/logs/l1', log())
    expect((await a('DELETE', '/exercises/e1')).status).toBe(409)
    expect((await a('DELETE', '/categories/scales')).status).toBe(409)
    await a('PUT', '/exercises/e1', exercise({ archived: true }))
    expect((await a('GET', '/logs')).body.logs).toHaveLength(1)
    expect((await a('DELETE', '/categories/reading')).status).toBe(200)
  })
  it('pages through a long history without losing or repeating entries', async () => {
    const u = await signIn()
    const insert = db.prepare("INSERT INTO logs VALUES (?, ?, NULL, NULL, NULL, 'x', '', '2026-01-01', 1, NULL, NULL, NULL, 0, '', '', '', '', '', 1)")
    await db.batch(Array.from({ length: 1203 }, (_, i) => insert.bind(u.id, 'log' + i)))
    const seen = new Set<string>()
    let after = '', pages = 0
    do {
      const { body } = await u.call('GET', '/logs?after=' + after)
      body.logs.forEach((l: any) => seen.add(l.id)); after = body.next; pages++
    } while (after)
    expect([seen.size, pages]).toEqual([1203, 3])
  })
  it('deletes everything with the account', async () => {
    const u = await signIn()
    await u.call('PUT', '/pieces/p1', { name: 'P' })
    await u.call('PUT', '/exercises/e1', exercise({ pieceId: 'p1' }))
    await u.call('PUT', '/logs/l1', log({ pieceId: 'p1', category: 'scales' }))
    expect((await u.call('DELETE', '/account')).status).toBe(200)
    for (const t of ['categories', 'pieces', 'exercises', 'logs', 'sessions', 'usage'])
      expect((await db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).bind(u.id).first<{ n: number }>())!.n, t).toBe(0)
  })
})

describe('AI review', () => {
  const today = new Date().toISOString().slice(0, 10)
  const good = { summary: 'Rhythm needs care.', improving: [], stuck: [], focus: [{ facts: ['e1'], text: 'Slow it down.', idea: 'smaller' }] }
  const run = vi.fn()
  const answer = (o: unknown = good) => run.mockResolvedValue({ choices: [{ message: { content: typeof o === 'string' ? o : JSON.stringify(o) } }], usage: { prompt_tokens: 1600, completion_tokens: 350 } })
  const ledger = async (id: string) => (await db.prepare('SELECT * FROM ai_ledger WHERE user_id = ? ORDER BY created_at').bind(id).all<any>()).results
  async function owner({ on = true, entries = 6 } = {}) {
    const u = await signIn()
    await db.prepare('INSERT INTO ai_access (user_id) VALUES (?)').bind(u.id).run()
    if (on) await u.call('PUT', '/review', { enabled: true })
    await u.call('PUT', '/exercises/e1', exercise({ name: 'Backbeat', category: 'rhythm' }))
    for (let i = 0; i < entries; i++) await u.call('PUT', '/logs/l' + i, log({ name: 'Backbeat', date: plusDays(today, -i), rating: 'needs-work', category: 'rhythm', notes: 'private words' }))
    return u
  }
  beforeEach(async () => { env.AI = { run }; run.mockReset(); answer(); await db.prepare('DELETE FROM ai_ledger').run() })
  afterAll(() => { delete env.AI })

  it('does not exist for an account that was not given it, whatever it sends', async () => {
    await a('PUT', '/exercises/e1', exercise())
    for (const [method, path, body] of [['GET', '/review?today=' + today], ['PUT', '/review', { enabled: true }], ['POST', '/review', { today }], ['DELETE', '/review/x']] as const) expect((await a(method, path, body)).status, method).toBe(404)
    expect((await a('GET', '/data')).body).not.toHaveProperty('aiReview')
    expect((await client()('GET', '/review?today=' + today)).status).toBe(401)
    expect(await db.prepare('SELECT COUNT(*) AS n FROM ai_access').first('n')).toBe(0)
    expect(run).not.toHaveBeenCalled()
  })
  it('is off until it is turned on, and shows the figures without the AI', async () => {
    const u = await owner({ on: false }), r = (await u.call('GET', '/review?today=' + today)).body
    expect([r.enabled, r.stats.enough, r.reviews]).toEqual([false, true, []])
    expect((await u.call('GET', '/data')).body.aiReview).toBe(true)
    expect((await u.call('POST', '/review', { today })).status).toBe(403)
    expect(run).not.toHaveBeenCalled()
  })
  it('sends only what it shows, without the name or the email', async () => {
    const u = await owner(), { sent } = (await u.call('GET', '/review?today=' + today)).body
    const before = (await u.call('GET', '/data')).body
    expect((await u.call('POST', '/review', { today })).body.review.review).toEqual(good)
    const [, input] = run.mock.calls[0]
    expect(input.messages[1].content).toBe(sent)
    expect(JSON.stringify(input)).not.toMatch(/@example\.com|User \d/)
    expect(input.max_tokens).toBeLessThanOrEqual(1500)
    expect((await u.call('GET', '/data')).body, 'a review changes nothing').toEqual(before)
    expect(await ledger(u.id)).toMatchObject([{ status: 'ok', input_tokens: 1600, output_tokens: 350, neurons: 25 }])
  })
  it('does not pay twice for the same question', async () => {
    const u = await owner(); await u.call('POST', '/review', { today })
    expect((await u.call('POST', '/review', { today })).body.repeated).toBe(true)
    expect(run).toHaveBeenCalledTimes(1)
  })
  it('makes no call when there is too little practice, or for another day', async () => {
    expect((await (await owner({ entries: 2 })).call('POST', '/review', { today })).status).toBe(422)
    expect((await (await owner()).call('POST', '/review', { today: '2020-01-01' })).status).toBe(400)
    expect(run).not.toHaveBeenCalled()
  })
  it('counts calls that fail or give nonsense, and shows nothing of them', async () => {
    const u = await owner(); const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    run.mockRejectedValue(new Error('private words')); expect((await u.call('POST', '/review', { today })).status).toBe(502)
    expect(JSON.stringify(quiet.mock.calls)).not.toContain('private words'); quiet.mockRestore()
    answer('Sorry'); expect((await u.call('POST', '/review', { today })).status).toBe(502)
    expect((await ledger(u.id)).map(r => r.status).sort()).toEqual(['failed', 'unusable'])
    expect((await u.call('GET', '/review?today=' + today)).body).toMatchObject({ reviews: [], left: LIMITS.perPersonDay - 2 })
  })
  it('stops at the daily limit of a person, also when the calls come together', async () => {
    const u = await owner(); answer('Sorry')
    const all = await Promise.all(Array.from({ length: LIMITS.perPersonDay + 4 }, () => u.call('POST', '/review', { today })))
    expect(all.filter(r => r.status === 429)).toHaveLength(4)
    expect(run).toHaveBeenCalledTimes(LIMITS.perPersonDay)
  })
  it.each([['day', today, LIMITS.neuronsDay], ['month', today.slice(0, 8) + '01', LIMITS.neuronsMonth]])('stops the whole app at the limit for the %s', async (_, day, most) => {
    const u = await owner()
    await db.prepare("INSERT INTO ai_ledger (id, user_id, day, model, neurons, status, created_at) VALUES ('old', NULL, ?, 'm', ?, 'ok', 1)").bind(day, most - 10).run()
    expect((await u.call('POST', '/review', { today })).status).toBe(429)
    expect(run).not.toHaveBeenCalled()
  })
  it('keeps reviews private, and deletes them with the account but not the ledger', async () => {
    const u = await owner(), v = await owner(); const { id } = (await u.call('POST', '/review', { today })).body.review
    expect((await v.call('DELETE', '/review/' + id)).status).toBe(404)
    expect((await v.call('GET', '/review?today=' + today)).body.reviews).toEqual([])
    await u.call('DELETE', '/account')
    expect(await db.prepare('SELECT COUNT(*) AS n FROM ai_reviews WHERE id = ?').bind(id).first('n')).toBe(0)
    expect(await db.prepare('SELECT user_id, neurons FROM ai_ledger').first()).toEqual({ user_id: null, neurons: 25 })
  })
})

describe('validation', () => {
  it.each([
    ['an impossible date', '/logs/l', log({ exerciseId: undefined, date: '2026-02-30' })],
    ['a tempo out of range', '/logs/l', log({ bpm: 9999 })],
    ['a script link', '/pieces/p', { name: 'x', links: [{ label: 'x', url: 'javascript:alert(1)' }] }],
    ['an empty name', '/exercises/e', exercise({ name: '  ' })],
    ['a chord with five strings', '/custom-chords/c', { name: 'x', frets: [0, 0, 0, 0, 0], fingers: [0, 0, 0, 0, 0] }],
    ['a bad id', '/pieces/a%20b', { name: 'x' }],
  ])('refuses %s', async (_, path, body) => expect((await a('PUT', path, body)).status).toBe(400))
  it('refuses a body that is too large or is not JSON', async () => {
    expect((await a('PUT', '/pieces/p', { name: 'x', notes: 'y'.repeat(70_000) })).status).toBe(413)
    const res = await app.request(origin + '/api/pieces/p', { method: 'PUT', body: '{', headers: { origin, cookie: '__Host-session=' + await createSession(db, (await signIn()).id) } }, env)
    expect(res.status).toBe(400)
  })
})

describe('Google sign-in', () => {
  const idToken = (over = {}) => ['{"alg":"RS256"}', JSON.stringify({ iat: Math.floor(Date.now() / 1000), iss: 'https://accounts.google.com', aud: 'client', exp: Math.floor(Date.now() / 1000) + 600, sub: 'g-1', email: 'g@example.com', name: 'G', ...over }), 'sig']
    .map(p => Buffer.from(p).toString('base64url')).join('.')
  async function flow({ claims = {}, state }: { claims?: object; state?: string } = {}) {
    const start = await app.request(origin + '/api/auth/google', {}, env)
    const url = new URL(start.headers.get('location')!), cookie = start.headers.get('set-cookie')!.split(';')[0]
    const google = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ access_token: 'x', token_type: 'Bearer', expires_in: 60, id_token: idToken({ nonce: url.searchParams.get('nonce'), ...claims }) }))
    const res = await app.request(`${origin}/api/auth/google/callback?code=abc&state=${state ?? url.searchParams.get('state')}`, { headers: { cookie } }, env)
    const calls = google.mock.calls.length
    google.mockRestore()
    return { url, res, calls, session: res.headers.get('set-cookie')?.match(/__Host-session=(\w+)/)?.[1] }
  }
  it('sends the browser to Google with state and PKCE', async () => {
    const { url } = await flow()
    expect(url.origin).toBe('https://accounts.google.com')
    expect(url.searchParams.get('redirect_uri')).toBe(origin + '/api/auth/google/callback')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  })
  it('creates one account per Google identity and signs it in', async () => {
    const first = await flow(), second = await flow({ claims: { email: 'renamed@example.com' } })
    expect(first.res.headers.get('location')).toBe('/')
    expect(first.res.headers.get('set-cookie')).toMatch(/HttpOnly; Secure; SameSite=Lax/)
    await client(first.session)('PUT', '/pieces/p1', { name: 'Mine' })
    const data = (await client(second.session)('GET', '/data')).body
    expect([data.user.email, data.pieces.length]).toEqual(['renamed@example.com', 1])
  })
  it.each([
    ['a wrong state', { state: 'forged' }], ['another app\'s token', { claims: { aud: 'other' } }],
    ['another issuer', { claims: { iss: 'https://evil.test' } }], ['an expired token', { claims: { exp: 1 } }], ['a replayed token', { claims: { nonce: 'old' } }],
  ])('refuses %s', async (_, opts) => {
    const { res, session } = await flow(opts)
    expect([res.headers.get('location'), session]).toEqual(['/?auth=failed', undefined])
  })
  it('says so when the credentials are not configured', async () => {
    const res = await app.request(origin + '/api/auth/google', {}, { DB: db })
    expect(res.headers.get('location')).toBe('/?auth=unconfigured')
  })
})
