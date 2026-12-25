// Which notes on the fretboard have been practised, and which to ask for next.
import { chordLabel, NOTES, OPEN_STRINGS } from './chords'

/** One note on one string. String 0 is the low E. */
export type Spot = { note: string; string: number }
/** A note that was called. `at`, in ms, also tells whether it was counted before, so sending it twice does no harm. */
export type NoteCall = Spot & { at: number; missed: boolean }
export type NoteCount = Spot & { count: number; missed: boolean; lastAt: number }

export const stringNames = ['low E', 'A', 'D', 'G', 'B', 'high E']
export const spotLabel = ({ note, string }: Spot) => `${chordLabel(note, 'major')} on the ${stringNames[string]} string`
const key = (s: Spot) => `${s.note}|${s.string}`
const all: Spot[] = NOTES.flatMap(note => stringNames.map((_, string) => ({ note, string })))
const byLabel = new Map(all.map(s => [spotLabel(s), s]))
export const spotOf = (label: string) => byLabel.get(label)
export const spots = (naturals: boolean) => (naturals ? all.filter(s => s.note.length === 1) : all)
/** The one place below fret 12. */
export const fretOf = ({ note, string }: Spot) => (NOTES.indexOf(note) - OPEN_STRINGS[string] % 12 + 12) % 12

/** Counts calls the way the database does. See PUT /notes. */
export function countCalls(counts: NoteCount[], calls: NoteCall[]): NoteCount[] {
  const out = new Map(counts.map(c => [key(c), c]))
  for (const { at, missed, ...s } of [...calls].sort((a, b) => a.at - b.at)) {
    const old = out.get(key(s))
    if (!old) out.set(key(s), { ...s, count: 1, missed, lastAt: at })
    else if (at >= old.lastAt) out.set(key(s), { ...old, count: old.count + Number(at > old.lastAt), missed, lastAt: at })
  }
  return [...out.values()]
}

export function shuffle<T>(list: T[], random: () => number) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
const REVIEW_EVERY = 4
/**
 * Every spot once. First the ones that were missed last time, then the ones practised least, and among those the longest ago.
 * One note goes across its strings before the next note, starting with a note that an earlier run left unfinished.
 */
export function noteOrder(counts: NoteCount[], naturals: boolean, random: () => number = Math.random): Spot[] {
  const known = new Map(counts.map(c => [key(c), c])), count = (s: Spot) => known.get(key(s))?.count ?? 0, last = (s: Spot) => known.get(key(s))?.lastAt ?? 0
  const mixed = shuffle(spots(naturals), random), missed = mixed.filter(s => known.get(key(s))?.missed), rest = mixed.filter(s => !missed.includes(s))
  const least = Math.min(...rest.map(count))
  const byGroup = new Map<string, Spot[]>()
  for (const s of rest) { const k = `${count(s)}|${s.note}`; byGroup.set(k, [...byGroup.get(k) ?? [], s]) }
  const groups = [...byGroup.values()].map(g => ({ g, count: count(g[0]), last: Math.max(...g.map(last)) }))
    .sort((a, b) => a.count - b.count || a.g.length - b.g.length || a.last - b.last)
  // After sharps and flats join, they are far behind. The notes that are known already still come by now and then.
  const ahead = groups.filter(g => g.count > least + 1).flatMap(g => g.g).sort((a, b) => last(a) - last(b)), order = groups.filter(g => g.count <= least + 1).flatMap(g => g.g)
  const out: Spot[] = [...missed]
  order.forEach((s, i) => { out.push(s); if (i % REVIEW_EVERY === REVIEW_EVERY - 1 && ahead.length) out.push(ahead.shift()!) })
  return [...out, ...ahead]
}
/** Puts a list in place so that its first item is what bar `bar` asks for. */
export const placeAt = <T>(list: T[], bar: number) => { const n = list.length, by = bar % n; return list.map((_, i) => list[(i - by + n) % n]) }
