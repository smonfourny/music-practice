// Pure practice logic shared by the browser and the Worker. No I/O here.
import { scaleExercise } from './scales'
import { jazzExercises } from './jazz'

export const ratings = ['struggled', 'needs-work', 'comfortable', 'solid'] as const
export type Rating = (typeof ratings)[number]
export const modes = ['spaced', 'routine', 'flexible'] as const
export type Mode = (typeof modes)[number]

export type Link = { label: string; url: string }
export type Category = { id: string; name: string; subcategories: string[]; color: string; position: number; archived: boolean }
export type Schedule = { step: number; due: string; lastPractice?: string }
export type Exercise = {
  id: string; name: string; category: string; subcategory: string; objective: string; strategy: string
  /** How to do it, one step on each line. */
  steps: string
  /** The key and scale whose shapes it shows, see shared/scales.ts. Empty for none. */
  scale: string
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
  category('scales', 'Scales', '#598775', ['Major scales', 'Minor scales', 'Blues scales', 'Exercises in thirds', 'Arpeggios', 'Pentatonic scales', 'Modes'], 3),
  category('improv', 'Improvisation', '#9275a4', ['Blues: following the chords (CAGED)', 'Blues: one scale along the whole neck', 'Targeting guide tones', 'Approach notes and enclosures', 'Phrasing'], 4),
  category('repertoire', 'Repertoire', '#ca826e', ['Learning a jazz standard', 'Songs', 'Riffs', 'Solos', 'Passages'], 5),
]

/**
 * How to do an exercise: one step on each line. A line that opens with a known label and a colon, such as `Harder:`,
 * stands apart from the numbered ones. A metronome pattern in brackets makes its line a stage that the metronome can
 * run, `[Backbeat, 8 bars, +5 BPM]`, and a `Bars:` line below it says what to play in each bar. See src/steps.ts.
 * Changing a text here does not reach copies that people already have. Migration 0005 brought these to them.
 */
const howTo: Record<string, string> = {
  'Chromatic warm-up': `Put your index finger on fret 5 of the low E string and give each finger its own fret: index 5, middle 6, ring 7, little finger 8.
Start the [Steady click] and play 5, 6, 7, 8, one note on each click. Pick down, up, down, up. Take a new string in every bar, and come back playing 8, 7, 6, 5.
Bars: Low E: 5 6 7 8 | A: 5 6 7 8 | D: 5 6 7 8 | G: 5 6 7 8 | B: 5 6 7 8 | High E: 5 6 7 8 | High E: 8 7 6 5 | B: 8 7 6 5 | G: 8 7 6 5 | D: 8 7 6 5 | A: 8 7 6 5 | Low E: 8 7 6 5
Play a second round a little faster: [Steady click, +4 BPM].
Play a third round, if your hands are still loose: [Steady click, +8 BPM].
Keep your fingers close to the strings, and press only as hard as the note needs. If a hand or shoulder tightens, stop and shake it out.
Got it when: every note is equally loud and lasts until the next one, and your hands still feel loose.
Easier: start at fret 7 or 9, where the frets are closer together, or slow down.
Harder: play two notes on each click, or change the finger order to index, ring, middle, little.`,
  'A major scale': `Put your middle finger on fret 5 of the low E string. That is A, and your index finger covers fret 4.
Learn the frets without a click, from low to high: low E 5 7, A 4 5 7, D 4 6 7, G 4 6 7, B 5 7, high E 4 5.
Start the [Steady click, 16 bars] and play one note on each click, up and back down, twice. Pick strictly down, up, down, up, also when you change strings.
Bars: Low E 5 7, A 4 5 | A 7, D 4 6 7 | G 4 6 7, B 5 | B 7, high E 4 5 4 | B 7 5, G 7 6 | G 4, D 7 6 4 | A 7 5 4, low E 7 | Low E 5, then rest
Go up and down twice more, a little faster: [Steady click, 16 bars, +5 BPM].
And again: [Steady click, 16 bars, +10 BPM].
Got it when: you can go up and down twice without a stop, and nobody could hear where you change strings.
Easier: learn the lowest three strings first, then add one string at a time.
Harder: say each note name as you play it, or start from a note other than A.`,
  'Internal pulse': `Hold one easy chord, such as Em, or rest your left hand on the strings to mute them. You strum once on every beat, all the way through.
Start with the [Steady click]. Tap your foot and count "1, 2, 3, 4" aloud with it.
Then the [Backbeat]: you only hear beats 2 and 4. Keep your foot and your strumming on all four.
Next, the [Downbeat only]: one click at the start of each bar. You supply 2, 3 and 4.
Last, [Every other downbeat]: one click every two bars.
Got it when: each click lands exactly on your strum, and you never have to rush or wait for it. If you are early, you are rushing. If you are late, you are dragging.
If you lose it: go back one stage. A slower tempo makes this harder, because the gaps get longer.
Harder: try [Vanishing bars], [Random gaps] or [Offbeats].`,
  'Eighth-note rhythm': `Mute the strings with your left hand.
Count aloud before you play, with the [Steady click, 2 bars]: "1 and 2 and 3 and 4 and". Your foot goes down on the numbers and up on every "and".
Strum with the count for [Steady click, 8 bars]: down on the numbers, up on every "and". Your hand swings like your foot and never stops.
Leave some strums out for [Steady click, 8 bars], but keep the hand swinging past the strings. Play down, down up, up, down up.
Bars: 1, 2 and, (3) and, 4 and
Hold a chord and play the same pattern for [Steady click, 16 bars]. Change between two chords, one bar each.
Bars: First chord | Second chord
Keep going with the [Backbeat, 16 bars]: the click is now only on 2 and 4.
Got it when: you can count aloud while you play, and your hand never stops.
Easier: stay on the full pattern with nothing left out, or slow down.
Harder: make up a pattern of your own by leaving out other strums.`,
  'Notes on the fretboard': `Each note is once on every string within the first 12 frets. For C that is low E 8, A 3, D 10, G 5, B 1, high E 8.
Use landmarks instead of counting up. At fret 12 each string repeats its open note. From the low E or A string, the same note is two strings over and two frets up.
Start the [Steady click, 60 BPM]. Each bar names a note and a string. Find it, play it and say its name before the bar is over.
Bars: Random notes
Got it when: you find six in a row in time, without counting frets.
Easier: slow the metronome down, so that each bar lasts longer.
Harder: speed it up, or find the note in two places in each bar.`,
  'Blues guide tones': `Guide tones are the third and seventh of each chord, the two notes that tell the ear which chord it is. This is a 12-bar blues in A, on the D and G strings.
Learn the three shapes: A7 is D string 5 and G string 6. D7 is D string 4 and G string 5. E7 is D string 6 and G string 7.
Start the [Steady click, 12 bars, 80 BPM] and play both notes together on beat 1 of every bar.
Bars: A7: D 5, G 6 | A7: D 5, G 6 | A7: D 5, G 6 | A7: D 5, G 6 | D7: D 4, G 5 | D7: D 4, G 5 | A7: D 5, G 6 | A7: D 5, G 6 | E7: D 6, G 7 | D7: D 4, G 5 | A7: D 5, G 6 | A7: D 5, G 6
Play single notes for [Steady click, 24 bars, 80 BPM]. Do what you like in between, but land on a guide tone whenever the chord changes.
Improvise over the [Backbeat, 24 bars, 80 BPM], as if it were your drummer, and keep landing on those notes.
Got it when: you can hear the chords change in your solo, even without a backing track.
Easier: use only the note on the G string.
Harder: arrive half a beat early, find the same notes on other strings, or change key.`,
  'Major scale in thirds': `This uses the A major scale from fret 4 to 7. Low E 5 7, A 4 5 7, D 4 6 7, G 4 6 7, B 5 7, high E 4 5.
A third skips one scale note: A to C♯, B to D, C♯ to E. Say the note names as you play. Knowing them matters more than speed.
Play every third upward with the [Steady click, 16 bars]: two notes on each click, up through the scale and back down.
Bars: A C♯, B D, C♯ E, D F♯ | E G♯, F♯ A, G♯ B, A C♯ | B D, C♯ E, D F♯, E G♯ | F♯ A, then rest | A F♯, G♯ E, F♯ D, E C♯ | D B, C♯ A, B G♯, A F♯ | G♯ E, F♯ D, E C♯, D B | C♯ A, then rest
Turn each third around with the [Steady click, 16 bars], so that the higher note comes first on the way up.
Bars: C♯ A, D B, E C♯, F♯ D | G♯ E, A F♯, B G♯, C♯ A | D B, E C♯, F♯ D, G♯ E | A F♯, then rest | F♯ A, E G♯, D F♯, C♯ E | B D, A C♯, G♯ B, F♯ A | E G♯, D F♯, C♯ E, B D | A C♯, then A
Alternate, one third up and the next one down, with the [Steady click, 16 bars].
Bars: A C♯, D B, C♯ E, F♯ D | E G♯, A F♯, G♯ B, C♯ A | B D, E C♯, D F♯, G♯ E | F♯ A, then rest | A F♯, E G♯, F♯ D, C♯ E | D B, A C♯, B G♯, F♯ A | G♯ E, D F♯, E C♯, B D | C♯ A, then rest
Got it when: you can play all three versions without a stop, and you know which note comes next before you play it.
Easier: play one note on each click, stay on the first stage, or use only the lowest three strings.
Harder: play other scales or another position the same way, or make the thirds triplets.`,
  'Major scale in arpeggios': `Build a chord on every note of the scale by taking every other note, four in all. In A major that gives Amaj7, Bm7, C♯m7, Dmaj7, E7, F♯m7 and G♯m7♭5.
Stay in the A major position from fret 4 to 7. Low E 5 7, A 4 5 7, D 4 6 7, G 4 6 7, B 5 7, high E 4 5. Find each chord there slowly before you start the click.
Play each arpeggio upward with the [Steady click, 16 bars]: one note on each click, one chord in each bar.
Bars: Amaj7: A C♯ E G♯ | Bm7: B D F♯ A | C♯m7: C♯ E G♯ B | Dmaj7: D F♯ A C♯ | E7: E G♯ B D | F♯m7: F♯ A C♯ E | G♯m7♭5: G♯ B D F♯ | Amaj7: A C♯ E G♯
Play each one from the top down with the [Steady click, 16 bars].
Bars: Amaj7: G♯ E C♯ A | Bm7: A F♯ D B | C♯m7: B G♯ E C♯ | Dmaj7: C♯ A F♯ D | E7: D B G♯ E | F♯m7: E C♯ A F♯ | G♯m7♭5: F♯ D B G♯ | Amaj7: G♯ E C♯ A
Go up one chord and down the next with the [Steady click, 16 bars].
Bars: Amaj7: A C♯ E G♯ | Bm7: A F♯ D B | C♯m7: C♯ E G♯ B | Dmaj7: C♯ A F♯ D | E7: E G♯ B D | F♯m7: E C♯ A F♯ | G♯m7♭5: G♯ B D F♯ | Amaj7: G♯ E C♯ A
Got it when: the chords follow each other without a gap, and you can name each one as you play it.
Easier: play only the first three notes of each chord and rest on the fourth click.
Harder: play two notes on each click, change the order of the notes, or mix one arpeggio into a line of scale notes.`,
  'Sixteenth-note rhythm': `Mute the strings with your left hand.
Count aloud with the [Steady click, 2 bars]: "1 e and a, 2 e and a, 3 e and a, 4 e and a". That is four even parts in each beat.
Strum all of them for [Steady click, 8 bars]: down on the number, up on "e", down on "and", up on "a". Make small movements from the wrist.
Leave out every "e" for [Steady click, 16 bars], but keep the hand moving. You play down, down up on each beat.
Bars: 1 and a, 2 and a, 3 and a, 4 and a
Hold a chord and keep the pattern going over the [Backbeat, 16 bars].
Got it when: all the strums are evenly spaced, and your hand moves at the same speed when it misses the strings.
Easier: slow down until the count is comfortable to say.
Harder: change chords every bar, or leave out other strums.`,
  'Triplet rhythm': `Mute the strings with your left hand.
Count aloud with the [Steady click, 2 bars]: "1 and a, 2 and a, 3 and a, 4 and a", with three even parts in each beat.
Strum all of them for [Steady click, 16 bars]: down up down, up down up. The strum on the beat changes direction every time.
Make the strum on each click a little louder for [Steady click, 16 bars], also when it is an upstroke.
Hold a chord and keep going over the [Backbeat, 16 bars].
Got it when: the three parts are even, and you hear the beat clearly on the upstrokes too.
Easier: use only downstrokes at a slower tempo.
Harder: play one bar of eighth notes and one bar of triplets in turn.`,
  'Swing and the Charleston': `Swing eighth notes are long and short. Divide the beat into three, and play the first and the last part.
Mute the strings and strum them with the [Steady click, 8 bars]: down on the beat, up on the short note just before the next beat.
Now feel the click as a hi-hat on 2 and 4, with the [Backbeat, 16 bars]. Keep the same long and short strums.
Hold a jazz chord, such as Dm7, and play the Charleston over the [Backbeat, 16 bars]: a longer chord on beat 1, and a short one on the swung "and" of 2.
Bars: 1, (2) and
Do the same with two chords for [Backbeat, 16 bars], one bar each.
Bars: First chord: 1, (2) and | Second chord: 1, (2) and
Got it when: it feels relaxed, and the second chord does not come early.
Easier: tap your foot on all four beats, and say "1, and" aloud.
Harder: start the same figure on another beat of the bar.`,
}
export const wholePieceSteps = `Play the piece once from beginning to end without stopping, as if someone were listening. Leave the mistakes behind you.
Mark each spot that went wrong. In a session, use the button or press H.
Work on one or two of those spots, slowly and in small pieces.
Play the spot again with the bar before it and the bar after it, so that it joins up.
Finish with one more run through the piece.
Got it when: the first run of the day goes well, not just the last one.`

const starter = (name: string, categoryId: string, subcategory: string, objective: string, minutes: number, bpm?: number, mode: Mode = 'spaced', links: Link[] = [], scale = '') =>
  ({ name, category: categoryId, subcategory, objective, steps: howTo[name], minutes, bpm, mode, links, scale })
/** The six that a new account can start with. */
export const starterExercises = [
  starter('Chromatic warm-up', 'warmup', 'Chromatic exercises', 'Keep both hands relaxed; focus on even articulation.', 3, 60, 'routine'),
  starter('A major scale', 'scales', 'Major scales', 'Ascending and descending, with consistent alternate picking.', 4, 80, 'spaced', [], 'A|major'),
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
export function hardPart(data: { exercises: Exercise[]; pieces: Piece[]; categories: Category[] }, parent: Pick<Exercise, 'id' | 'name' | 'pieceId' | 'category' | 'subcategory' | 'bpm'>, part: string) {
  const name = `${(data.pieces.find(p => p.id === parent.pieceId)?.name ?? parent.name).slice(0, 90)}: ${part.trim().slice(0, 100)}`
  const same = (x: string) => [name, part.trim()].some(n => n.toLowerCase() === x.trim().toLowerCase())
  const existing = data.exercises.find(e => !e.archived && !isWhole(e) && e.id !== parent.id && e.pieceId === parent.pieceId && (parent.pieceId ? same(e.name) : e.name.toLowerCase() === name.toLowerCase()))
  const subcategory = isWhole(parent) ? data.categories.find(c => c.id === parent.category)?.subcategories.find(x => /passage|spot|section/i.test(x)) ?? '' : parent.subcategory
  return { existing, input: { name, category: parent.category, subcategory, pieceId: parent.pieceId, minutes: DEFAULT_MINUTES, bpm: parent.bpm, mode: 'spaced' as const } }
}

const larsen = (label: string, url: string): Link => ({ label: 'Jens Larsen: ' + label, url })
/** Everything the app can offer, in the order it is shown. The texts are our own. The links are what they are based on, and where to learn more. */
export const readyMade = [
  ...starterExercises,
  starter('Sixteenth-note rhythm', 'rhythm', 'Sixteenth-note rhythms', 'Strum four even parts in each beat, and leave some out.', 5, 60),
  starter('Triplet rhythm', 'rhythm', 'Triplet rhythms', 'Strum three even parts in each beat.', 5, 60),
  starter('Swing and the Charleston', 'rhythm', 'Swing rhythms', 'Feel swing eighths, and play the most common comping rhythm.', 5, 100),
  starter('Major scale in thirds', 'scales', 'Exercises in thirds', 'Hear and play the scale in thirds, the building blocks of its chords.', 5, 60, 'spaced', [
    larsen('How to practice your scales and why', 'https://jenslarsen.nl/how-to-practice-your-scales-and-why/')], 'A|major'),
  starter('Major scale in arpeggios', 'scales', 'Arpeggios', 'Play the seventh chord that belongs to each note of the scale.', 5, 80, 'spaced', [
    larsen('Diatonic arpeggios', 'https://jenslarsen.nl/diatonic-arpeggios-use-practice/'), larsen('How to practice your scales and why', 'https://jenslarsen.nl/how-to-practice-your-scales-and-why/')], 'A|major'),
  scaleExercise('A', 'harmonic-minor'),
  ...jazzExercises,
]
/** The first practice day after today on which nothing else is started, so that new material arrives one at a time. */
export function quietDay(exercises: Exercise[], today: string, rest: (d: string) => boolean): string {
  const taken = new Set(exercises.filter(e => !e.archived && e.mode === 'spaced' && e.schedule.step === 0 && !e.schedule.lastPractice).map(e => e.schedule.due))
  let day = nextPracticeDay(plusDays(today, 1), rest)
  for (let i = 0; i < 60 && taken.has(day); i++) day = nextPracticeDay(plusDays(day, 1), rest)
  return day
}

/** An exercise for changing between chosen voicings, in time. */
export const chordChanges = (chords: { ref: string; label: string }[]) => ({
  name: `Chord changes: ${chords.map(c => c.label).join(', ')}`.slice(0, 200), category: 'rhythm', subcategory: 'Chord transitions', objective: 'Change on the beat without a gap.', minutes: DEFAULT_MINUTES, bpm: 60, mode: 'spaced' as const, chords: chords.map(c => c.ref),
  steps: `Learn each shape first. Put all the fingers down together, strum once, and check that every string sounds.
Change with the [Steady click, 16 bars], one chord in each bar. Strum on beat 1, and use the rest of the bar to move.
Bars: ${chords.map(c => c.label).join(' | ')}
Now strum on every beat for [Steady click, 16 bars], and still change on time.
Keep going over the [Backbeat, 16 bars].
Got it when: every new chord lands on beat 1, and your strumming hand never stops.
Easier: slow down, or practice only the change that holds you up.
Harder: change twice in each bar, or use the chords in another order.`,
})
