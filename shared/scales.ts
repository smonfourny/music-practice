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
  up: number; as: string; subcategory: string; about: string }
const kind = (id: string, name: string, minor: boolean, degrees: string, from: keyof typeof written, up: number, as: string, subcategory: string, about: string): Kind => ({ id, name, minor, degrees, from, up, as, subcategory, about })
export const scaleKinds: readonly Kind[] = [
  kind('major', 'major', false, '1 2 3 4 5 6 7', 'major', 0, 'EDCAG', 'Major scales', 'The scale that the others are compared with.'),
  kind('natural-minor', 'natural minor', true, '1 2 ♭3 4 5 ♭6 ♭7', 'major', 3, 'GEDCA', 'Minor scales', 'The same notes as the major scale three frets higher.'),
  kind('harmonic-minor', 'harmonic minor', true, '1 2 ♭3 4 5 ♭6 7', 'harmonic', 0, 'EDCAG', 'Minor scales', 'Natural minor with a raised seventh, which pulls to the root. Jazz players use it over the V chord in minor.'),
  kind('melodic-minor', 'melodic minor', true, '1 2 ♭3 4 5 6 7', 'melodic', 0, 'EDCAG', 'Minor scales', 'The major scale with a flat third. Jazz players use it in this form both up and down.'),
  kind('major-pentatonic', 'major pentatonic', false, '1 2 3 5 6', 'pentatonic', 9, 'DCAGE', 'Pentatonic scales', 'The major scale without its fourth and seventh.'),
  kind('minor-pentatonic', 'minor pentatonic', true, '1 ♭3 4 5 ♭7', 'pentatonic', 0, 'EDCAG', 'Pentatonic scales', 'Natural minor without its second and sixth. The E shape is the well-known box.'),
  kind('blues', 'blues', true, '1 ♭3 4 ♭5 5 ♭7', 'blues', 0, 'EDCAG', 'Blues scales', 'Minor pentatonic with the flat fifth as a passing note.'),
  kind('major-blues', 'major blues', false, '1 2 ♭3 3 5 6', 'blues', 9, 'DCAGE', 'Blues scales', 'Major pentatonic with the flat third as a passing note.'),
  kind('dorian', 'Dorian', true, '1 2 ♭3 4 5 6 ♭7', 'major', 10, 'DCAGE', 'Modes', 'Natural minor with a raised sixth. It fits the ii chord, such as Dm7 in C.'),
  kind('mixolydian', 'Mixolydian', false, '1 2 3 4 5 6 ♭7', 'major', 5, 'AGEDC', 'Modes', 'The major scale with a flat seventh. It fits the V chord, such as G7 in C.'),
]

/** A key and a scale, as an exercise stores them: `A|harmonic-minor`. */
export const scaleRef = (root: string, kindId: string) => `${root}|${kindId}`
export function parseScale(ref: string) {
  const [root, id] = ref.split('|'), found = scaleKinds.find(k => k.id === id)
  return found && NOTES.includes(root) ? { root, kind: found } : null
}

const LETTERS = 'CDEFGAB', NATURAL = [0, 2, 4, 5, 7, 9, 11]
const steps = (degree: string) => NATURAL[Number(degree.at(-1)) - 1] - (degree.length - 1)
const glyph = (n: string) => n.replace('b', '♭').replace('#', '♯')
/** The key as it is usually written: D♭ major, but C♯ minor. */
export const keyName = (root: string, minor: boolean) => glyph(minor ? (root === 'Ab' ? 'G#' : root) : root === 'C#' ? 'Db' : root)
export const scaleLabel = (ref: string) => { const s = parseScale(ref); return s ? `${keyName(s.root, s.kind.minor)} ${s.kind.name}` : '' }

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

const scaleSteps = `The fretboard above shows this scale in five shapes, called CAGED after the open chords that they surround. The darkest dots are the root.
Choose one shape and learn it slowly without a click. Start on the lowest root, go up to the highest note, down to the lowest one, and back to the root.
Play it like that with the [Steady click, 16 bars], one note on each click. Pick strictly down, up, down, up.
Play two notes on each click for [Steady click, 16 bars]. Let your foot mark the click.
Join it to its neighbor with the [Backbeat, 16 bars]: go up in this shape, press Next shape, and come down in the new one.
Got it when: you can begin on any root in the shape, and move to the next shape without a stop.
Easier: use only the three highest strings, or stay with one shape for a few days.
Harder: let the metronome change the shape every two bars, or play in thirds.`
/** A complete exercise for one key and scale. It covers all five shapes, so none is chosen here. */
export function scaleExercise(root: string, kindId: string) {
  const scale = scaleRef(root, kindId), s = parseScale(scale)
  if (!s) throw new Error('Unknown scale: ' + scale)
  return { name: scaleLabel(scale), category: 'scales', subcategory: s.kind.subcategory, objective: 'Play it evenly in each of the five CAGED shapes, and move between them.',
    steps: scaleSteps, minutes: 5, bpm: 60, mode: 'spaced' as const, links: [] as Link[], scale }
}
