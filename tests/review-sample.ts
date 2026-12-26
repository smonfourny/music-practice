// Made-up practice data for testing the review and for comparing models. Nobody's real practice.
import { defaultCategories, defaultSettings, plusDays, type Exercise, type Log, type Rating } from '../shared/domain'

export const sampleToday = '2026-12-20'
const exercise = (id: string, name: string, category: string, step: number, due: number, more: Partial<Exercise> = {}): Exercise =>
  ({ id, name, category, subcategory: '', objective: '', strategy: '', steps: '', scale: '', mode: 'spaced', chords: [], links: [], archived: false, skips: [], schedule: { step, due: plusDays(sampleToday, due) }, ...more })
let n = 0
const log = (exerciseId: string, name: string, category: string, ago: number, startRating: Rating | undefined, rating: Rating | undefined, more: Partial<Log> = {}): Log =>
  ({ id: 'l' + ++n, exerciseId, name, category, section: '', date: plusDays(sampleToday, -ago), minutes: 5, startRating, rating, affectsSchedule: true, goal: '', obstacle: '', strategy: '', nextFocus: '', notes: '', createdAt: n, ...more })
const S = 'struggled', N = 'needs-work', C = 'comfortable', X = 'solid'

export const sample = {
  categories: defaultCategories, settings: defaultSettings, pieces: [{ id: 'bossa', name: 'Blue Bossa', artist: '', notes: '', links: [], archived: false }],
  exercises: [
    exercise('six', 'Sixteenth-note rhythm', 'rhythm', 1, 1, { bpm: 62, targetBpm: 90 }), exercise('pulse', 'Internal pulse', 'rhythm', 0, 0, { mode: 'routine', bpm: 66 }),
    exercise('eight', 'Eighth-note rhythm', 'rhythm', 6, 3, { bpm: 92, targetBpm: 100 }), exercise('thirds', 'Major scale in thirds', 'scales', 3, 2, { bpm: 60 }),
    exercise('guide', 'Blues guide tones', 'improv', 2, 1), exercise('bridge', 'Blue Bossa: bars 9–12', 'repertoire', 4, 5, { pieceId: 'bossa', bpm: 120, targetBpm: 140 }),
    exercise('notes', 'Notes on the fretboard', 'reading', 3, -16),
  ],
  logs: [
    ...([[34, S, N, 60], [30, N, N, 60], [24, S, N, 62], [17, N, C, 62], [11, N, N, 62], [4, S, N, 62]] as const).map(([d, a, b, bpm], i) => log('six', 'Sixteenth-note rhythm', 'rhythm', d, a, b, { bpm, ...(i === 5 && { obstacle: 'The upstrokes come late when I leave out the e', nextFocus: 'Keep the hand moving on the missing strum' }), ...(i === 3 && { notes: 'Fine when muted, falls apart when I hold a chord' }) })),
    ...([[27, S, 80], [22, N, 76], [16, N, 72], [10, C, 70], [6, C, 68], [2, C, 66]] as const).map(([d, a, bpm], i) => log('pulse', 'Internal pulse', 'rhythm', d, a, undefined, { bpm, minutes: 4, ...(i === 5 && { notes: 'Downbeat only is steady now. Every other downbeat still drifts, I rush' }) })),
    ...([[33, N, C, 70], [26, C, C, 78], [18, C, X, 84], [9, X, X, 92]] as const).map(([d, a, b, bpm]) => log('eight', 'Eighth-note rhythm', 'rhythm', d, a, b, { bpm, minutes: 3 })),
    ...([[20, C, C], [13, C, C], [5, C, C]] as const).map(([d, a, b]) => log('thirds', 'Major scale in thirds', 'scales', d, a, b, { bpm: 60, minutes: 10 })),
    ...([[8, N, C], [3, C, C]] as const).map(([d, a, b]) => log('guide', 'Blues guide tones', 'improv', d, a, b, { minutes: 12 })),
    ...([[31, C, X, 120], [21, C, C, 120], [12, N, C, 120], [7, S, N, 120]] as const).map(([d, a, b, bpm], i) => log('bridge', 'Blue Bossa: bars 9–12', 'repertoire', d, a, b, { bpm, pieceId: 'bossa', minutes: 15, ...(i === 3 && { obstacle: 'The change to Dbmaj7 is late, my hand jumps' }) })),
    log('', 'Jam with a friend', 'improv', 15, undefined, undefined, { exerciseId: undefined, minutes: 40, notes: 'Fun. Lost the form twice in the bridge' }),
  ] as Log[],
}
