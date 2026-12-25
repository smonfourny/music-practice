// Pure practice logic shared by the browser and the Worker. No I/O here.

export const ratings = ['struggled', 'needs-work', 'comfortable', 'solid'] as const
export type Rating = (typeof ratings)[number]
export const modes = ['spaced', 'routine', 'flexible'] as const
export type Mode = (typeof modes)[number]

export type Link = { label: string; url: string }
export type Category = { id: string; name: string; subcategories: string[]; color: string; position: number; archived: boolean }
export type Schedule = { step: number; due: string; lastPractice?: string }
export type Exercise = {
  id: string; name: string; category: string; subcategory: string; objective: string; strategy: string
  minutes?: number; bpm?: number; targetBpm?: number; mode: Mode; pieceId?: string
  chords: string[]; links: Link[]; archived: boolean; schedule: Schedule
}
export type Piece = { id: string; name: string; artist: string; notes: string; links: Link[]; archived: boolean
  /** Set while the piece is suspended: its passages leave the plan, and nothing about them counts as late. */
  suspendedOn?: string }
export type Log = {
  id: string; exerciseId?: string; pieceId?: string; category?: string; name: string; section: string; date: string
  minutes?: number; bpm?: number
  /** How the first attempt went, before warming up on it: the retention signal. */
  startRating?: Rating
  /** How it went by the end of the session. */
  rating?: Rating
  affectsSchedule: boolean
  goal: string; obstacle: string; strategy: string; nextFocus: string; notes: string
  createdAt: number
}
export type DayPlan = { date: string; rest?: boolean; order: string[]; added: string[]; skipped: string[] }
export type ChordStatus = 'learning' | 'learned'
/** Chords are practised as a set, so one that is learned leaves the set but is not forgotten. */
export const isChordWork = (e: Pick<Exercise, 'name' | 'subcategory'>) => /chord/i.test(e.name + ' ' + e.subcategory)
export type CustomChord = { id: string; name: string; frets: number[]; fingers: number[] }
export type Settings = { restWeekdays: number[]; blockMinutes: number; microbreakSeconds: number; breakEveryMinutes: number; breakMinutes: number
  /** The category that comes early every day and is returned to more often. Empty for none. */
  focusCategory: string }
export const defaultSettings: Settings = { restWeekdays: [], blockMinutes: 5, microbreakSeconds: 20, breakEveryMinutes: 25, breakMinutes: 5, focusCategory: 'rhythm' }
export const DEFAULT_MINUTES = 5

// ---------- Dates: always the user's local calendar day, as YYYY-MM-DD ----------

export function localDate(d = new Date()) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}
/** Calendar arithmetic in UTC, so the result never depends on time zone or daylight saving. */
export function plusDays(date: string, n: number) {
  return new Date(Date.parse(date + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
}
export const weekday = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay()

// ---------- Spaced schedule ----------

/**
 * Days until the next session after a successful session at each step.
 * The clusters follow the pattern Molly Gebrian describes for her own practice: three days in a row and a day off;
 * every other day three times and a week off; three days and two weeks off; three days, then maintenance.
 * How assessments move an exercise through them is this app's heuristic, not a method she has validated.
 */
export const gaps = [1, 1, 2, 2, 2, 8, 1, 1, 15, 1, 1, 22, 30] as const
export const phase = (step: number) =>
  step < 3 ? 'Acquisition' : step < 6 ? 'Developing' : step < 9 ? 'Consolidation' : step < 12 ? 'Long-term retention' : 'Maintenance'

export function advance(s: Schedule, date: string, rating?: Rating): Schedule {
  if (s.lastPractice && date <= s.lastPractice) return s
  if (!rating || rating === 'needs-work') return { step: s.step, due: plusDays(date, 1), lastPractice: date }
  if (rating === 'struggled') return { step: Math.max(0, s.step - 2), due: plusDays(date, 1), lastPractice: date }
  return { step: Math.min(s.step + 1, gaps.length - 1), due: plusDays(date, gaps[Math.min(s.step, gaps.length - 1)]), lastPractice: date }
}

type Assessed = Pick<Log, 'date' | 'startRating' | 'rating' | 'affectsSchedule' | 'createdAt'>

/**
 * Rebuilds a schedule from its baseline and the practice history, so that editing, deleting or back-dating a log
 * always gives the schedule that history would have produced. Each day counts once: its first assessed log decides.
 * The first attempt of the day (retention) outranks the end of the session, except on brand-new material.
 */
export function replay(base: Schedule, logs: Assessed[]): Schedule {
  const days = new Map<string, Assessed>()
  const ordered = logs.filter(l => l.affectsSchedule).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
  for (const l of ordered) {
    const first = days.get(l.date)
    if (!first || (!first.rating && !first.startRating && (l.rating || l.startRating))) days.set(l.date, l)
  }
  let s = base
  for (const [date, l] of days) s = advance(s, date, s.step === 0 ? l.rating ?? l.startRating : l.startRating ?? l.rating)
  return s
}

// ---------- Days ----------

export const isRestDay = (date: string, settings: Settings, plan?: DayPlan) => plan?.rest ?? settings.restWeekdays.includes(weekday(date))

/** The item that schedules a piece as a whole. It is an ordinary exercise, recognised by its id. */
export const wholeId = (pieceId: string) => 'whole_' + pieceId
export const isWhole = (e: Pick<Exercise, 'id'>) => e.id.startsWith('whole_')

/** What can be planned: not archived, and not part of a piece that is suspended or archived. */
export function inRotation(exercises: Exercise[], pieces: Piece[]) {
  const away = new Set(pieces.filter(p => p.suspendedOn || p.archived).map(p => p.id))
  return exercises.filter(e => !e.archived && !(e.pieceId && away.has(e.pieceId)))
}
/**
 * New dates for the passages of a piece that is being resumed. What came due while it was away returns two passages a
 * day instead of all at once. Stages do not change: the first try after the break shows what was kept.
 */
export function resumeDates(passages: Exercise[], today: string, rest: (d: string) => boolean): { id: string; due: string }[] {
  let day = nextPracticeDay(today, rest)
  return passages.filter(e => !e.archived && e.mode === 'spaced' && e.schedule.due <= today).sort((a, b) => a.schedule.due.localeCompare(b.schedule.due)).map((e, i) => {
    if (i && i % 2 === 0) day = nextPracticeDay(plusDays(day, 1), rest)
    return { id: e.id, due: day }
  })
}

/** The first day on or after `date` that is not a rest day. Gives up after two weeks, if every day is a rest day. */
export function nextPracticeDay(date: string, rest: (d: string) => boolean) {
  for (let i = 0; i < 14; i++) if (!rest(plusDays(date, i))) return plusDays(date, i)
  return date
}

export const due = (e: Exercise, date: string) =>
  !e.archived && e.mode !== 'flexible' && (e.mode === 'routine' || e.schedule.due <= date)

/** Future sessions. The first is what is scheduled; the later ones assume that every session goes comfortably. */
export function upcoming(e: Exercise, today: string, until: string, rest: (d: string) => boolean): { date: string; projected: boolean }[] {
  if (e.archived || e.mode !== 'spaced') return []
  const out: { date: string; projected: boolean }[] = []
  let s = e.schedule
  while (out.length < 60) {
    const date = nextPracticeDay(s.due < today ? today : s.due, rest)
    if (date > until) break
    out.push({ date, projected: out.length > 0 })
    const next = advance(s, date, 'comfortable')
    if (next === s) break
    s = next
  }
  return out
}

// ---------- Interleaving ----------

type Interleavable = Pick<Exercise, 'category' | 'subcategory' | 'pieceId' | 'schedule'>
const isNew = (e: Interleavable) => e.schedule.step < 3
/** How much two neighbours would interfere. New, similar material interferes most. */
function clash(a: Interleavable | undefined, b: Interleavable) {
  if (!a) return 0
  const similar = a.category === b.category || (!!a.pieceId && a.pieceId === b.pieceId)
  if (!similar) return 0
  return isNew(a) && isNew(b) && (a.subcategory === b.subcategory || a.pieceId === b.pieceId) ? 2 : 1
}

/** Alternates contrasting material, keeping the given order wherever it can. */
export function interleave<T extends Interleavable>(items: T[]): T[] {
  const left = [...items], out: T[] = []
  while (left.length) {
    const prev = out.at(-1)
    const count = new Map<string, number>()
    for (const e of left) count.set(e.category, (count.get(e.category) ?? 0) + 1)
    const [big, n] = [...count].sort((a, b) => b[1] - a[1])[0]
    // A category that fills over half of what is left has to go now, or its items end up side by side.
    const pool = n > left.length / 2 && prev?.category !== big ? left.filter(e => e.category === big) : left
    const pick = pool.reduce((best, e) => (clash(prev, e) < clash(prev, best) ? e : best))
    out.push(...left.splice(left.indexOf(pick), 1))
  }
  return out
}

/** Today's list: what is due, plus what was added or already practised, minus what was skipped, in the user's order. */
export function agenda(exercises: Exercise[], logs: Log[], date: string, settings: Settings, plan?: DayPlan) {
  const done = new Set(logs.filter(l => l.date === date && l.exerciseId).map(l => l.exerciseId!))
  const rest = isRestDay(date, settings, plan)
  const items = exercises.filter(e => {
    if (e.archived) return false
    if (done.has(e.id) || plan?.added.includes(e.id)) return true
    return !rest && due(e, date) && !plan?.skipped.includes(e.id)
  })
  const routine = items.filter(e => e.mode === 'routine')
  const isFocus = (e: Exercise) => e.category === settings.focusCategory
  // Focus work comes while attention is fresh: first among the routines, and first after them.
  const focusFirst = (list: Exercise[]) => [...list.filter(isFocus), ...list.filter(e => !isFocus(e))]
  const suggested = [...interleave(focusFirst(routine)), ...interleave(focusFirst(items.filter(e => e.mode !== 'routine')))]
  const rank = new Map((plan?.order ?? []).map((x, i) => [x, i]))
  // Items the user has not placed go after the ones that they have.
  const ordered = rank.size ? [...suggested].sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6)) : suggested
  return { items: ordered, done, rest }
}

// ---------- Guided session ----------

export type Block =
  | { kind: 'work'; exerciseId: string; seconds: number; part: number; parts: number }
  | { kind: 'break'; long: boolean; seconds: number }

/** Pairs that are both new and alike. Gebrian advises leaving about six hours between practising such passages. */
export function similarNew(items: Exercise[]): [Exercise, Exercise][] {
  const fresh = items.filter(e => e.mode === 'spaced' && isNew(e) && !isWhole(e))
  return fresh.flatMap((a, i) => fresh.slice(i + 1).filter(b => clash(a, b) === 2).map((b): [Exercise, Exercise] => [a, b]))
}

/**
 * Splits exercises into short blocks and rotates through them, so that each one is returned to after contrasting work.
 * New material comes back at least twice, as Gebrian recommends for the first days. So does the focus category.
 * `interleaved: false` keeps each exercise in one block. Breaks go between blocks.
 */
export function buildSession(items: Exercise[], settings: Settings, interleaved: boolean): Block[] {
  const queue = items.map(e => {
    const minutes = e.minutes ?? DEFAULT_MINUTES
    const again = (e.mode === 'spaced' && isNew(e)) || e.category === settings.focusCategory
    const atLeast = again && minutes >= 3 ? 2 : 1
    const parts = interleaved && items.length > 1 ? Math.max(atLeast, Math.round(minutes / settings.blockMinutes)) : 1
    return { e, parts, seconds: Math.round((minutes * 60) / parts) }
  })
  const work: Extract<Block, { kind: 'work' }>[] = []
  for (let round = 1; queue.some(q => q.parts >= round); round++)
    for (const q of queue) if (q.parts >= round) work.push({ kind: 'work', exerciseId: q.e.id, seconds: q.seconds, part: round, parts: q.parts })
  // When one exercise is much longer than the rest, its last blocks would run back to back. Join them.
  const joined: typeof work = []
  for (const b of work) {
    const prev = joined.at(-1)
    if (prev?.exerciseId === b.exerciseId) prev.seconds += b.seconds
    else joined.push({ ...b })
  }
  const totals = new Map<string, number>(), seen = new Map<string, number>()
  for (const b of joined) totals.set(b.exerciseId, (totals.get(b.exerciseId) ?? 0) + 1)
  const out: Block[] = []
  let since = 0
  joined.forEach((b, i) => {
    seen.set(b.exerciseId, (seen.get(b.exerciseId) ?? 0) + 1)
    out.push({ ...b, part: seen.get(b.exerciseId)!, parts: totals.get(b.exerciseId)! })
    since += b.seconds
    if (i === joined.length - 1) return
    if (since >= settings.breakEveryMinutes * 60) {
      out.push({ kind: 'break', long: true, seconds: settings.breakMinutes * 60 })
      since = 0
    } else if (settings.microbreakSeconds) out.push({ kind: 'break', long: false, seconds: settings.microbreakSeconds })
  })
  return out
}

/** Serial practice, as in Gebrian's handout: a clean performance earns a spot a tick, a mistake erases its ticks. */
export const SERIAL_GOAL = 5
export const serialMark = (ticks: number[], spot: number, clean: boolean) => ticks.map((t, i) => (i === spot ? (clean ? Math.min(SERIAL_GOAL, t + 1) : 0) : t))
/** The next spot in the round that still needs ticks, or -1 when all of them are done. */
export function serialNext(ticks: number[], spot: number) {
  for (let i = 1; i <= ticks.length; i++) if (ticks[(spot + i) % ticks.length] < SERIAL_GOAL) return (spot + i) % ticks.length
  return -1
}

/** Ways to vary material that is already comfortable. Varying earlier gets in the way of learning it. */
export const variations = [
  'Change the rhythm: play it dotted, then in triplets.',
  'Play it in another position or on other strings.',
  'Move it to another key.',
  'Start from the middle, or from the last bar.',
  'Play it clearly slower or faster than usual.',
  'Swap the dynamics or the articulation for their opposites.',
  'Play it with a different character: angry, tender, joking.',
  'Alternate bars: one played, one only imagined.',
  'Play it with your eyes closed, or while walking in place.',
  'Play it once, cold, as if it were a performance.',
]
export const canVary = (e: Exercise) => e.mode === 'spaced' && e.schedule.step >= 3
export const strategies = ['Slow practice', 'Chunking', 'Rhythmic variation', 'Metronome ladder', 'Hands separately', 'Mental practice', 'Add a note at a time', 'Record and listen']

// ---------- Defaults for a new account ----------

const category = (id: string, name: string, color: string, subcategories: string[], position: number): Category => ({ id, name, color, subcategories, position, archived: false })
export const defaultCategories: Category[] = [
  category('warmup', 'Warm-up', '#b77952', ['Chromatic exercises', 'Hammer-ons and pull-offs', 'Alternate picking', 'Finger independence'], 0),
  category('reading', 'Reading', '#507b9b', ['Sight-reading', 'Notes on the fretboard'], 1),
  category('rhythm', 'Chords and Rhythm', '#a98b43', ['New chords', 'Eighth-note rhythms', 'Sixteenth-note rhythms', 'Chord transitions', 'Internal pulse'], 2),
  category('scales', 'Scales', '#598775', ['Major scales', 'Blues scales', 'Exercises in thirds', 'Arpeggios', 'Pentatonic scales'], 3),
  category('improv', 'Improvisation', '#9275a4', ['Blues: following the chords (CAGED)', 'Blues: one scale along the whole neck', 'Targeting guide tones', 'Phrasing'], 4),
  category('repertoire', 'Repertoire', '#ca826e', ['Learning a jazz standard', 'Songs', 'Riffs', 'Solos', 'Passages'], 5),
]

const starter = (name: string, categoryId: string, subcategory: string, objective: string, minutes: number, bpm?: number, mode: Mode = 'spaced') =>
  ({ name, category: categoryId, subcategory, objective, minutes, bpm, mode })
export const starterExercises = [
  starter('Chromatic warm-up', 'warmup', 'Chromatic exercises', 'Keep both hands relaxed; focus on even articulation.', 3, 60, 'routine'),
  starter('A major scale', 'scales', 'Major scales', 'Ascending and descending, with consistent alternate picking.', 4, 80),
  starter('Internal pulse', 'rhythm', 'Internal pulse', 'Keep the beat while the metronome gives fewer clicks. Move: tap, sway or walk.', 4, 70, 'routine'),
  starter('Eighth-note rhythm', 'rhythm', 'Eighth-note rhythms', 'Count aloud and feel the downbeat before playing.', 3, 70),
  starter('Notes on the fretboard', 'reading', 'Notes on the fretboard', 'Find notes without counting frets.', 4),
  starter('Blues guide tones', 'improv', 'Targeting guide tones', 'Target thirds and sevenths.', 5),
]

/**
 * Drilling one hard spot. Gebrian: five correct in a row, or at least half as many again as it took to get it right,
 * and better the same number again. `first` is the try that was the first correct one. An error ends the row.
 */
export type Drill = { tries: number; streak: number; first?: number; further?: boolean; before?: Drill }
export const newDrill: Drill = { tries: 0, streak: 0 }
export function drillMark(d: Drill, correct: boolean): Drill {
  const { before: _, ...before } = d, tries = d.tries + 1
  return { ...before, tries, streak: correct ? d.streak + 1 : 0, first: d.first ?? (correct ? tries : undefined), before }
}
/** How many in a row to aim for. The first correct one opens the row, and the extra ones come after it. */
export const drillGoal = ({ first = 1, further }: Drill) => Math.max(5, (further ? first : Math.ceil(first / 2)) + 1)
export const drillDone = (d: Drill) => d.streak >= drillGoal(d)
export const drillNote = (d: Drill) => `Hard-spot drill: ${d.first ? `first correct on try ${d.first}, ended with ${d.streak} in a row` : 'not correct yet'} (${d.tries} ${d.tries === 1 ? 'try' : 'tries'}).`

/** A hard part of a piece or an exercise, as an exercise of its own. An existing one with the same name is reused. */
export function hardPart(data: { exercises: Exercise[]; pieces: Piece[]; categories: Category[] }, parent: Exercise, part: string) {
  const name = `${(data.pieces.find(p => p.id === parent.pieceId)?.name ?? parent.name).slice(0, 90)}: ${part.trim().slice(0, 100)}`
  const same = (x: string) => [name, part.trim()].some(n => n.toLowerCase() === x.trim().toLowerCase())
  const existing = data.exercises.find(e => !e.archived && !isWhole(e) && e.id !== parent.id && e.pieceId === parent.pieceId && (parent.pieceId ? same(e.name) : e.name.toLowerCase() === name.toLowerCase()))
  const subcategory = isWhole(parent) ? data.categories.find(c => c.id === parent.category)?.subcategories.find(x => /passage|spot|section/i.test(x)) ?? '' : parent.subcategory
  return { existing, input: { name, category: parent.category, subcategory, pieceId: parent.pieceId, minutes: DEFAULT_MINUTES, bpm: parent.bpm, mode: 'spaced' as const } }
}
