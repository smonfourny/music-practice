// Chord shapes and the checks that decide whether a shape is right and playable. Used to filter the imported
// database at build time, and in the browser to give feedback on custom voicings.

/** Low E to high E. `frets`: -1 muted, 0 open. `fingers`: 0 none, 1 index to 4 little finger. */
export type Voicing = { frets: number[]; fingers: number[] }
export const OPEN_STRINGS = [40, 45, 50, 55, 59, 64]
export const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

/** Semitones above the root, and the ones a voicing may leave out. */
type Quality = { suffix: string; label: string; name: string; tones: number[]; optional?: number[] }
const q = (suffix: string, label: string, name: string, tones: number[], optional: number[] = []): Quality => ({ suffix, label, name, tones, optional })
/**
 * Guitarists leave out the perfect fifth when there are not enough fingers. In 11th and 13th chords the inner
 * extensions may go too. The root, third, seventh, altered notes and the note that names the chord must sound.
 */
export const qualities: Quality[] = [
  q('major', '', 'major', [0, 4, 7]), q('minor', 'm', 'minor', [0, 3, 7]), q('7', '7', 'dominant 7th', [0, 4, 7, 10], [7]),
  q('maj7', 'maj7', 'major 7th', [0, 4, 7, 11], [7]), q('m7', 'm7', 'minor 7th', [0, 3, 7, 10], [7]),
  q('5', '5', 'power chord', [0, 7]), q('sus2', 'sus2', 'suspended 2nd', [0, 2, 7]), q('sus4', 'sus4', 'suspended 4th', [0, 5, 7]),
  q('sus2sus4', 'sus2sus4', 'suspended 2nd and 4th', [0, 2, 5, 7], [7]), q('7sus4', '7sus4', '7th suspended 4th', [0, 5, 7, 10], [7]),
  q('6', '6', 'major 6th', [0, 4, 7, 9], [7]), q('69', '6/9', '6th with 9th', [0, 2, 4, 7, 9], [7]), q('m6', 'm6', 'minor 6th', [0, 3, 7, 9], [7]), q('m69', 'm6/9', 'minor 6th with 9th', [0, 2, 3, 7, 9], [7]),
  q('add9', 'add9', 'added 9th', [0, 2, 4, 7], [7]), q('madd9', 'm(add9)', 'minor added 9th', [0, 2, 3, 7], [7]), q('add11', 'add11', 'added 11th', [0, 4, 5, 7], [7]),
  q('dim', 'dim', 'diminished', [0, 3, 6]), q('dim7', 'dim7', 'diminished 7th', [0, 3, 6, 9]), q('m7b5', 'm7♭5', 'half-diminished', [0, 3, 6, 10]), q('aug', 'aug', 'augmented', [0, 4, 8]),
  q('9', '9', 'dominant 9th', [0, 2, 4, 7, 10], [7]), q('maj9', 'maj9', 'major 9th', [0, 2, 4, 7, 11], [7]), q('m9', 'm9', 'minor 9th', [0, 2, 3, 7, 10], [7]),
  q('11', '11', 'dominant 11th', [0, 2, 4, 5, 7, 10], [2, 7]), q('m11', 'm11', 'minor 11th', [0, 2, 3, 5, 7, 10], [2, 7]), q('maj11', 'maj11', 'major 11th', [0, 2, 4, 5, 7, 11], [2, 7]),
  q('13', '13', 'dominant 13th', [0, 2, 4, 5, 7, 9, 10], [2, 5, 7]), q('maj13', 'maj13', 'major 13th', [0, 2, 4, 5, 7, 9, 11], [2, 5, 7]),
  q('7b5', '7♭5', '7th flat 5', [0, 4, 6, 10]), q('aug7', '7♯5', '7th sharp 5', [0, 4, 8, 10]), q('7b9', '7♭9', '7th flat 9', [0, 1, 4, 7, 10], [7]), q('7#9', '7♯9', '7th sharp 9', [0, 3, 4, 7, 10], [7]),
  q('9b5', '9♭5', '9th flat 5', [0, 2, 4, 6, 10]), q('aug9', '9♯5', '9th sharp 5', [0, 2, 4, 8, 10]), q('9#11', '9♯11', '9th sharp 11', [0, 2, 4, 6, 7, 10], [2, 7]),
  q('maj7b5', 'maj7♭5', 'major 7th flat 5', [0, 4, 6, 11]), q('maj7#5', 'maj7♯5', 'major 7th sharp 5', [0, 4, 8, 11]), q('maj7sus2', 'maj7sus2', 'major 7th suspended 2nd', [0, 2, 7, 11], [7]),
  q('mmaj7', 'm(maj7)', 'minor major 7th', [0, 3, 7, 11], [7]), q('mmaj7b5', 'm(maj7)♭5', 'minor major 7th flat 5', [0, 3, 6, 11]),
  q('mmaj9', 'm(maj9)', 'minor major 9th', [0, 2, 3, 7, 11], [7]), q('mmaj11', 'm(maj11)', 'minor major 11th', [0, 2, 3, 5, 7, 11], [2, 7]),
  q('alt', '(♭5)', 'major flat 5', [0, 4, 6]),
  q('m13', 'm13', 'minor 13th', [0, 2, 3, 5, 7, 9, 10], [2, 5, 7]), q('9sus4', '9sus4', '9th suspended 4th', [0, 2, 5, 7, 10], [7]), q('13sus4', '13sus4', '13th suspended 4th', [0, 2, 5, 7, 9, 10], [2, 7]),
  q('7b13', '7♭13', '7th flat 13', [0, 4, 7, 8, 10], [7]), q('13b9', '13♭9', '13th flat 9', [0, 1, 4, 7, 9, 10], [7]), q('7#11', '7♯11', '7th sharp 11', [0, 4, 6, 7, 10], [7]),
  q('7b9b13', '7♭9♭13', '7th flat 9 flat 13', [0, 1, 4, 8, 10]), q('7#9b13', '7♯9♭13', '7th sharp 9 flat 13', [0, 3, 4, 8, 10]), q('maj7#11', 'maj7♯11', 'major 7th sharp 11', [0, 4, 6, 7, 11], [7]),
]

export const midi = (frets: number[]) => frets.flatMap((f, s) => (f < 0 ? [] : [OPEN_STRINGS[s] + f]))
const pc = (n: number) => ((n % 12) + 12) % 12

/** What is musically wrong with calling this voicing root + quality (over bass), or [] when it is right. */
export function harmonyProblems(frets: number[], root: number, quality: Quality, bass?: number): string[] {
  const notes = midi(frets), out: string[] = []
  if (notes.length < 2) return ['needs at least two notes']
  const sounding = new Set(notes.map(pc))
  const wanted = new Set(quality.tones.map(t => pc(root + t)))
  for (const n of sounding) if (!wanted.has(n) && n !== bass) out.push(`${NOTES[n]} is not in the chord`)
  for (const t of quality.tones) if (!quality.optional?.includes(t) && !sounding.has(pc(root + t))) out.push(`${NOTES[pc(root + t)]} is missing`)
  if (bass !== undefined && pc(Math.min(...notes)) !== bass) out.push(`${NOTES[bass]} is not the lowest note`)
  return out
}

/** Distance along the neck between two fretted positions on a 648 mm scale. */
const reachMm = (lo: number, hi: number) => 648 * (2 ** (-(lo - 0.5) / 12) - 2 ** (-(hi - 0.5) / 12))
export const MAX_REACH_MM = 110
export const HIGHEST_FRET = 15

/** Why a hand could not play this fingering, or [] when it could. */
export function playabilityProblems({ frets, fingers }: Voicing): string[] {
  const out = new Set<string>()
  const held = new Map<number, { string: number; fret: number }[]>()
  frets.forEach((fret, string) => {
    if (fret > 0 && !fingers[string]) out.add('a fretted string has no finger')
    if (fret <= 0 && fingers[string]) out.add('a finger is on a string that is not fretted')
    if (fret > 0 && fingers[string]) held.set(fingers[string], [...(held.get(fingers[string]) ?? []), { string, fret }])
  })
  const fretted = frets.filter(f => f > 0)
  if (!fretted.length) return [...out]
  const lo = Math.min(...fretted), hi = Math.max(...fretted)
  if (hi > HIGHEST_FRET) out.add(`goes above fret ${HIGHEST_FRET}`)
  if (hi - lo > 4 || reachMm(lo, hi) > MAX_REACH_MM) out.add('the stretch is too wide')
  for (const [, spots] of held) {
    if (new Set(spots.map(s => s.fret)).size > 1) out.add('one finger is on two frets')
    else if (spots.length > 1) {
      // A barre presses every string between its ends, so nothing under it can ring lower or open.
      const [first, last] = [spots[0].string, spots.at(-1)!.string]
      if (frets.slice(first, last + 1).some(f => f >= 0 && f < spots[0].fret)) out.add('a barre covers a string that must ring lower')
      if (held.size === 4 && [...held.values()].filter(s => s.length > 1).length > 2) out.add('too many barres')
    }
  }
  const order = [...held].sort((a, b) => a[0] - b[0])
  for (let i = 1; i < order.length; i++) {
    const [fa, a] = order[i - 1], [fb, b] = order[i]
    const gap = b[0].fret - a[0].fret
    if (gap < 0) out.add('fingers cross')
    // Neighbouring fingers do not open much further than two frets; the index finger reaches a little more.
    else if (gap > fb - fa + (fa === 1 ? 2 : 1)) out.add('two fingers are too far apart')
  }
  return [...out]
}

/** Whether one finger lies across a string that must stay silent. Our own shapes avoid it; chords-db has some that need it. */
export const barresMutedString = (frets: number[], fingers: number[]) => [1, 2, 3, 4].some(g => fingers.includes(g) && frets.slice(fingers.indexOf(g), fingers.lastIndexOf(g)).includes(-1))

/** Stable name for a voicing, so favorites and links survive an update of the database. */
export const voicingRef = (root: string, suffix: string, frets: number[]) => `${root}|${suffix}|${frets.map(f => (f < 0 ? 'x' : f)).join('-')}`
/** Slash chords are written `major/G` and `minor/G`. */
export function chordLabel(root: string, suffix: string) {
  const [base, bass] = suffix.split('/')
  const label = root + (qualities.find(x => x.suffix === base)?.label ?? base) + (bass ? '/' + bass : '')
  return label.replace(/([A-G])b/g, '$1♭').replace(/([A-G])#/g, '$1♯')
}
export function parseRef(ref: string) {
  const [root, suffix, frets] = ref.split('|')
  return frets ? { root, suffix, frets: frets.split('-').map(f => (f === 'x' ? -1 : Number(f))) } : null
}

/** Names the chords that a set of frets could be, simplest first. */
export function identify(frets: number[]): string[] {
  const notes = midi(frets)
  if (notes.length < 2) return []
  const bass = pc(Math.min(...notes)), sounding = new Set(notes.map(pc))
  const found: { label: string; score: number }[] = []
  for (const root of sounding)
    for (const [i, x] of qualities.entries())
      if (!harmonyProblems(frets, root, x).length) {
        const missing = x.tones.filter(t => !sounding.has(pc(root + t))).length
        found.push({ label: chordLabel(NOTES[root], x.suffix + (root === bass ? '' : '/' + NOTES[bass])), score: (root === bass ? 0 : 100) + missing * 20 + i })
      }
  return found.sort((a, b) => a.score - b.score).slice(0, 4).map(f => f.label)
}

/** Rootless voicings are filed apart, because the bass player has the root: their lowest note does not make a slash chord. */
export const ROOTLESS = '_rootless'
/** The same type without its root, for checking a rootless voicing. */
export const withoutRoot = (x: Quality): Quality => ({ ...x, tones: x.tones.filter(t => t) })

/** What a stored voicing is, by the notes that sound. chords-db files many inversions under the plain name. */
export function describe(root: string, suffix: string, frets: number[]) {
  const rootless = suffix.endsWith(ROOTLESS), base = rootless ? suffix.slice(0, -ROOTLESS.length) : suffix.split('/')[0]
  const bass = NOTES[pc(Math.min(...midi(frets)))]
  return { base, bass, rootless, label: rootless ? chordLabel(root, base) + ' (rootless)' : chordLabel(root, bass === root ? base : `${base}/${bass}`) }
}
export type Library = Record<string, Record<string, [string, string][]>>
export type Found = Voicing & ReturnType<typeof describe> & { ref: string; root: string }
const parsed = new WeakMap<Library, Found[]>()
/** Every voicing in the library, once each. */
export function allVoicings(library: Library): Found[] {
  let list = parsed.get(library)
  if (!list) {
    const seen = new Set<string>()
    list = Object.entries(library).flatMap(([root, types]) => Object.entries(types).flatMap(([suffix, shapes]) => shapes.flatMap(([code, fingers]) => {
      const frets = code.split('-').map(f => (f === 'x' ? -1 : Number(f))), d = describe(root, suffix, frets), key = `${d.label} ${root} ${code}`
      if (seen.has(key)) return []
      seen.add(key)
      return [{ ...d, root, ref: voicingRef(root, suffix, frets), frets, fingers: [...fingers].map(Number) }]
    })))
    parsed.set(library, list)
  }
  return list
}

export const shapeKinds = ['all', 'shell', 'grip', 'rootless'] as const
export type ShapeKind = (typeof shapeKinds)[number]
/**
 * Shell: root in the bass, then only the third and the sixth or seventh, plus a flat fifth where the type needs it.
 * Grip: a movable chord of four notes or more with nothing doubled, as jazz players voice them.
 */
export function isKind(v: Found, kind: ShapeKind): boolean {
  if (kind === 'all') return !v.rootless
  if (kind === 'rootless' || v.rootless) return kind === 'rootless' && v.rootless
  const notes = midi(v.frets).map(n => pc(n - NOTES.indexOf(v.root))), once = new Set(notes).size === notes.length, type = qualities.find(x => x.suffix === v.base)!
  if (!once) return false
  if (kind === 'grip') return notes.length >= 4 && !v.frets.includes(0)
  const has = (...tones: number[]) => tones.some(t => notes.includes(t)), fifth = type.tones.includes(6) && !type.tones.includes(7)
  return v.bass === v.root && has(3, 4) && has(9, 10, 11) && notes.length === (fifth ? 4 : 3) && (!fifth || has(6))
}
/** Groups for the menu of types. */
export function typeGroup({ suffix, label }: Quality) {
  if (/b5|#5|b9|#9|#11|b13|aug./.test(suffix) && suffix !== 'm7b5') return 'Altered'
  if (/add/.test(suffix)) return 'Triads and simple chords'
  if (/9|11|13/.test(label) && !/^m?69$/.test(suffix)) return 'Extended'
  return /6|7/.test(label) ? 'Sixths and sevenths' : 'Triads and simple chords'
}
export const typeGroups = ['Triads and simple chords', 'Sixths and sevenths', 'Extended', 'Altered']

const plain = (s: string) => s.replace(/♯/g, '#').replace(/♭/g, 'b').replace(/[\s()]/g, '')
const SAME: Record<string, string> = { Db: 'C#', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb' }
const COMMON = ['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm', 'F', 'Bm']
/** Finds chords by typed name: all voicings of an exact match, then one of each longer name. An empty query gives common chords. */
export function searchChords(library: Library, query: string, max = 12): Found[] {
  const all = allVoicings(library), typed = plain(query)
  if (!typed) return COMMON.flatMap(l => all.find(v => v.label === l) ?? [])
  const name = (typed[0].toUpperCase() + typed.slice(1)).replace(/^([A-G][#b])/, r => SAME[r] ?? r).replace(/maj$/, ''), firsts = new Set<string>()
  return all.map(v => ({ v, label: plain(v.label) })).filter(x => x.label.startsWith(name)).sort((a, b) => a.label.length - b.label.length)
    .filter(({ label }) => { if (label === name) return true; if (firsts.has(label)) return false; firsts.add(label); return true }).slice(0, max).map(x => x.v)
}
/** The next chord to change to: any but the one that is held now. */
export const nextChord = (count: number, current: number, random: () => number = Math.random) => (count < 2 ? 0 : (current + 1 + Math.floor(random() * (count - 1))) % count)
