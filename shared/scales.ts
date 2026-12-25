// Scales in the five CAGED shapes. The frets are written out by hand for the scale in A, as published charts show them,
// and moved to other keys. Modes and major pentatonics reuse the shapes of the scale that has the same notes.
import type { Link } from './domain'
import { NOTES, OPEN_STRINGS } from './chords'

export const shapeNames = ['E', 'D', 'C', 'A', 'G'] as const
export type ShapeName = (typeof shapeNames)[number]
type Frets = Record<ShapeName, string>

/** Low E to high E, in A. Each shape is named after the open chord whose form it surrounds: a minor one in minor scales. */
const written = {
  major: {
    E: '5 7|4 5 7|4 6 7|4 6 7|5 7|4 5 7', D: '7 9 10|7 9|6 7 9|6 7 9|7 9 10|7 9 10', C: '9 10 12|9 11 12|9 11 12|9 11|9 10 12|9 10 12',
    A: '12 14|11 12 14|11 12 14|11 13 14|12 14 15|12 14', G: '2 4 5|2 4 5|2 4|1 2 4|2 3 5|2 4 5',
  },
  harmonic: {
    E: '5 7 8|5 7 8|6 7|4 5 7|5 6|4 5 7', D: '7 8 10|7 8|6 7 9 10|7 9 10|9 10|7 8 10', C: '10 12 13|11 12|9 10 12|9 10 13|10 12 13|10 12',
    A: '12 13|11 12 14 15|12 14 15|13 14|12 13 15|12 13', G: '4 5|2 3 5|2 3 6|2 4 5|3 5 6|4 5',
  },
  melodic: {
    E: '5 7 8|5 7|4 6 7|4 5 7|5 7|4 5 7', D: '7 8 10|7 9 11|7 9 10|7 9|7 9 10|7 8 10', C: '10 12|9 11 12|9 10 12|9 11 13|10 12 13|10 12',
    A: '12 14 16|12 14 15|12 14|11 13 14|12 13 15|12 14', G: '2 4 5|2 3 5|2 4 6|2 4 5|3 5|2 4 5',
  },
  pentatonic: {
    E: '5 8|5 7|5 7|5 7|5 8|5 8', D: '8 10|7 10|7 10|7 9|8 10|8 10', C: '10 12|10 12|10 12|9 12|10 13|10 12',
    A: '12 15|12 15|12 14|12 14|13 15|12 15', G: '3 5|3 5|2 5|2 5|3 5|3 5',
  },
  blues: {
    E: '5 8|5 6 7|5 7|5 7 8|5 8|5 8', D: '8 10 11|7 10|7 10|7 8 9|8 10|8 10 11', C: '10 11 12|10 12|10 12 13|9 12|10 13|10 11 12',
    A: '12 15|12 15|12 13 14|12 14|13 15 16|12 15', G: '3 5|3 5 6|2 5|2 5|3 4 5|3 5',
  },
} satisfies Record<string, Frets>

type Kind = { id: string; name: string; minor: boolean; degrees: string; from: keyof typeof written
  /** Semitones up to the root of the written scale with the same notes, and which of its shapes is E, D, C, A and G here. */
  up: number; as: string; subcategory: string }
const kind = (id: string, name: string, minor: boolean, degrees: string, from: keyof typeof written, up: number, as: string, subcategory: string): Kind => ({ id, name, minor, degrees, from, up, as, subcategory })
/** The first five are offered at once, the others behind "More". */
export const scaleKinds: readonly Kind[] = [
  kind('blues', 'minor blues', true, '1 ♭3 4 ♭5 5 ♭7', 'blues', 0, 'EDCAG', 'Blues scales'),
  kind('major-blues', 'major blues', false, '1 2 ♭3 3 5 6', 'blues', 9, 'DCAGE', 'Blues scales'),
  kind('major', 'major', false, '1 2 3 4 5 6 7', 'major', 0, 'EDCAG', 'Major scales'),
  kind('natural-minor', 'natural minor', true, '1 2 ♭3 4 5 ♭6 ♭7', 'major', 3, 'GEDCA', 'Minor scales'),
  kind('harmonic-minor', 'harmonic minor', true, '1 2 ♭3 4 5 ♭6 7', 'harmonic', 0, 'EDCAG', 'Minor scales'),
  kind('melodic-minor', 'melodic minor', true, '1 2 ♭3 4 5 6 7', 'melodic', 0, 'EDCAG', 'Minor scales'),
  kind('minor-pentatonic', 'minor pentatonic', true, '1 ♭3 4 5 ♭7', 'pentatonic', 0, 'EDCAG', 'Pentatonic scales'),
  kind('major-pentatonic', 'major pentatonic', false, '1 2 3 5 6', 'pentatonic', 9, 'DCAGE', 'Pentatonic scales'),
  kind('dorian', 'Dorian', true, '1 2 ♭3 4 5 6 ♭7', 'major', 10, 'DCAGE', 'Modes'),
  kind('mixolydian', 'Mixolydian', false, '1 2 3 4 5 6 ♭7', 'major', 5, 'AGEDC', 'Modes'),
]

export const mainKinds = scaleKinds.slice(0, 5)

/** A key and a scale, as an exercise stores them: `A|harmonic-minor`, or `A|harmonic-minor|E` for one shape alone. */
export const scaleRef = (root: string, kindId: string, shape?: string) => [root, kindId, ...(shape ? [shape] : [])].join('|')
export function parseScale(ref: string) {
  const [root, id, only, more] = ref.split('|'), found = scaleKinds.find(k => k.id === id), shape = shapeNames.find(n => n === only)
  return found && NOTES.includes(root) && more === undefined && (only === undefined || shape) ? { root, kind: found, shape } : null
}

const LETTERS = 'CDEFGAB', NATURAL = [0, 2, 4, 5, 7, 9, 11]
const steps = (degree: string) => NATURAL[Number(degree.at(-1)) - 1] - (degree.length - 1)
const glyph = (n: string) => n.replace('b', '♭').replace('#', '♯')
/** The key as it is usually written: D♭ major, but C♯ minor. */
export const keyName = (root: string, minor: boolean) => glyph(minor ? (root === 'Ab' ? 'G#' : root) : root === 'C#' ? 'Db' : root)
/** Named after the open chord: Em shape in minor scales, E shape in major ones. */
export const shapeLabel = (shape: string, minor: boolean) => `${shape}${minor ? 'm' : ''} shape`
export const scaleLabel = (ref: string) => { const s = parseScale(ref); return s ? `${keyName(s.root, s.kind.minor)} ${s.kind.name}${s.shape ? `, ${shapeLabel(s.shape, s.kind.minor)}` : ''}` : '' }

export type Tone = { degree: string; name: string; pitch: number; chord: boolean }
/** The notes of a scale, spelled with one letter for each degree. `chord` marks the root, third and fifth. */
export function scaleTones(ref: string): Tone[] {
  const s = parseScale(ref)
  if (!s) return []
  const key = keyName(s.root, s.kind.minor), root = NOTES.indexOf(s.root), third = s.kind.minor ? '♭3' : '3'
  return s.kind.degrees.split(' ').map(degree => {
    const letter = (LETTERS.indexOf(key[0]) + Number(degree.at(-1)) - 1) % 7, pitch = (root + steps(degree)) % 12
    const off = ((pitch - NATURAL[letter] + 18) % 12) - 6
    return { degree, name: LETTERS[letter] + (off < 0 ? '♭' : '♯').repeat(Math.abs(off)), pitch, chord: ['1', third, '5'].includes(degree) }
  })
}

export type ScaleNote = { string: number; fret: number; finger: number; midi: number; tone: Tone }
export type ScaleShape = { name: ShapeName; notes: ScaleNote[]; low: number; high: number }

/** Below this fret, five frets are too far for one hand, so the index finger slides instead of stretching. */
const STRETCH_FROM = 4
/** The ways to finger one string: where the index finger is before and after it, and the finger for each note. */
function grips(frets: number[]): { from: number; to: number; fingers: number[]; cost: number }[] {
  const down = frets.filter(f => f > 0), lo = down[0], hi = down.at(-1)!, open = frets.length - down.length
  const give = (from: number, to: number, fingers: number[], cost = 0) => ({ from, to, fingers: [...Array<number>(open).fill(0), ...fingers], cost })
  if (!down.length) return []
  if (hi - lo <= 3) return Array.from({ length: lo - Math.max(1, hi - 3) + 1 }, (_, i) => lo - i).map(p => give(p, p, down.map(f => f - p + 1)))
  // Four notes, or a reach that is too wide this low: the index finger plays the first two, and the hand moves with it.
  if (down.length === 4 || lo < STRETCH_FROM) return [give(lo, down[1], [1, ...down.slice(1).map(f => f - down[1] + 1)], 1)]
  return [give(lo, lo, [1, down[1] - lo > 2 ? 3 : 2, 4], 1)]
}
/** One finger for each fret, with as little movement of the hand between strings as there can be. */
function fingering(strings: number[][]): number[][] {
  type Path = { at: number | null; cost: number; fingers: number[][] }
  let paths: Path[] = [{ at: null, cost: 0, fingers: [] }]
  for (const frets of strings) {
    const options = grips(frets)
    if (!options.length) { paths = paths.map(p => ({ ...p, fingers: [...p.fingers, frets.map(() => 0)] })); continue }
    paths = options.map(o => {
      const from = paths.map(p => ({ p, cost: p.cost + o.cost + (p.at === null ? 0 : Math.abs(o.from - p.at)) })).reduce((a, b) => (b.cost < a.cost ? b : a))
      return { at: o.to, cost: from.cost, fingers: [...from.p.fingers, o.fingers] }
    })
  }
  return paths.reduce((a, b) => (b.cost < a.cost ? b : a)).fingers
}

/** The five shapes of a scale, from the lowest place on the neck to the highest. */
export function scaleShapes(ref: string): ScaleShape[] {
  const s = parseScale(ref)
  if (!s) return []
  const tones = scaleTones(ref), move = (NOTES.indexOf(s.root) + s.kind.up - NOTES.indexOf('A') + 24) % 12
  return shapeNames.map((name, i) => {
    const inA = written[s.kind.from][s.kind.as[i] as ShapeName].split('|').map(x => x.split(' ').map(Number)), lowest = Math.min(...inA.flat())
    const by = ((lowest + move) % 12) - lowest, strings = inA.map(x => x.map(f => f + by)), fingers = fingering(strings), all = strings.flat()
    const notes = strings.flatMap((frets, string) => frets.map((fret, j) => {
      const midi = OPEN_STRINGS[string] + fret
      return { string, fret, finger: fingers[string][j], midi, tone: tones.find(t => t.pitch === midi % 12)! }
    }))
    return { name, notes, low: Math.min(...all), high: Math.max(...all) }
  }).sort((a, b) => a.low - b.low || a.high - b.high)
}
export const fretRange = (s: ScaleShape) => (s.low ? `frets ${s.low} to ${s.high}` : `open position, up to fret ${s.high}`)

const allShapes = `Play: lowest root, up, down, back to the root
[Steady click, 16 bars]: one note per click
[Steady click, 16 bars]: two notes per click
[Backbeat, 16 bars]: up one shape, down the next
Goal: no stop between shapes
Easier: the three highest strings only
Harder: change shape every 2 bars`
const oneShape = `Play: lowest root, up, down, back to the root
[Steady click, 16 bars]: one note per click
[Steady click, 16 bars]: two notes per click
[Backbeat, 16 bars]: the same, with the click on 2 and 4
Goal: start on any root, no stops
Easier: the three highest strings only
Harder: play it in thirds`
const exercise = (name: string, subcategory: string, steps: string, scale: string, bpm: number, links: Link[] = []) =>
  ({ name, category: 'scales', subcategory, objective: '', steps, minutes: 5, bpm, mode: 'spaced' as const, links, scale })
/** An exercise for one key and scale: all five shapes, or a single one. */
export function scaleExercise(root: string, kindId: string, shape?: string) {
  const scale = scaleRef(root, kindId, shape), s = parseScale(scale)
  if (!s) throw new Error('Unknown scale: ' + scale)
  return exercise(scaleLabel(scale), s.kind.subcategory, shape ? oneShape : allShapes, scale, 60)
}

/** These are not named after a scale: the player changes the key, scale and shape on the exercise itself. */
export const scaleShapesExercise = exercise('Scale shapes', '', allShapes, 'A|major', 60)
const howToPractice: Link = { label: 'Jens Larsen: How to practice your scales and why', url: 'https://jenslarsen.nl/how-to-practice-your-scales-and-why/' }
export const scaleWork = [
  exercise('Scale in thirds', 'Exercises in thirds', `Play: skip one scale note each time
[Steady click, 16 bars]: two notes per click, lower one first
Bars: Scale thirds
[Steady click, 16 bars]: higher one first
Bars: Scale thirds turned
[Steady click, 16 bars]: one pair up, the next one down
Bars: Scale thirds alternating
Goal: know the next note before you play it
Easier: one note per click
Harder: triplets, or another shape`, 'A|major', 60, [howToPractice]),
  exercise('Scale in arpeggios', 'Arpeggios', `Play: a seventh chord on every scale note
[Steady click, 16 bars]: up, one note per click
Bars: Scale arpeggios
[Steady click, 16 bars]: down
Bars: Scale arpeggios down
[Steady click, 16 bars]: one chord up, the next one down
Bars: Scale arpeggios alternating
Goal: name each chord as you play it
Easier: three notes of each chord, then rest
Harder: two notes per click`, 'A|major', 80, [{ label: 'Jens Larsen: Diatonic arpeggios', url: 'https://jenslarsen.nl/diatonic-arpeggios-use-practice/' }, howToPractice]),
]
/** An exercise made for one scale keeps it. The others take whatever scale the player chooses. */
export const isFixedScale = (e: { name: string; scale: string }) => !!e.scale && e.name === scaleLabel(e.scale)
export const needsSeven = (steps: string) => /^Bars: Scale arpeggios/im.test(steps)

const sevenths: Record<string, string> = { '4 7 11': 'maj7', '4 7 10': '7', '3 7 10': 'm7', '3 6 10': 'm7♭5', '3 6 9': 'dim7', '3 7 11': 'm(maj7)', '4 8 11': 'maj7♯5' }
/** What to play in each bar, for a `Bars:` line that names one of these. Null when it names none, or no scale is known. */
export function scalePrompts(name: string, ref = ''): string[] | null {
  const m = /^scale (thirds|arpeggios)(?: (turned|down|alternating))?$/i.exec(name.trim()), tones = scaleTones(ref), n = tones.length
  if (!m || !n) return m ? [] : null
  const how = m[2]?.toLowerCase(), note = (i: number) => tones[i % n].name, flip = (i: number) => how === 'alternating' ? i % 2 === 1 : !!how
  if (m[1].toLowerCase() === 'arpeggios') return n !== 7 ? [] : Array.from({ length: 8 }, (_, i) => {
    const chord = [0, 2, 4, 6].map(x => tones[(i + x) % 7]), type = sevenths[chord.slice(1).map(t => (t.pitch - chord[0].pitch + 12) % 12).join(' ')]
    return `${chord[0].name}${type}: ${(flip(i) ? [...chord].reverse() : chord).map(t => t.name).join(' ')}`
  })
  // Two bars up from the root and two back down. Scales with fewer notes end each half with a rest.
  const half = (list: number[], down: boolean) => {
    const pairs = list.map(i => ((down !== flip(i)) ? [i + 2, i] : [i, i + 2]).map(note).join(' ')), first = pairs.slice(0, 4), second = pairs.slice(4)
    return [first.join(', '), [...second, ...(second.length < 4 ? ['then rest'] : [])].join(', ')]
  }
  const up = Array.from({ length: n + 1 }, (_, i) => i)
  return [...half(up, false), ...half([...up].reverse(), true)]
}
