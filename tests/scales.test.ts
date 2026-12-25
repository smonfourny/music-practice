import { nextShape, playedScales } from '../shared/scale-log'
import { describe, expect, it } from 'vitest'
import { NOTES, qualities } from '../shared/chords'
import { exerciseSchema } from '../shared/schema'
import { keyName, parseScale, scaleExercise, isFixedScale, needsSeven, scaleKinds, scaleLabel, scalePrompts, scaleRef, scaleShapes, scaleShapesExercise, scaleTones, scaleWork, type ShapeName } from '../shared/scales'
import { stagesOf } from '../src/steps'

const all = scaleKinds.flatMap(k => NOTES.map(root => scaleRef(root, k.id)))
/** The five shapes in C, low E to high E, as charted on fretshuffle.com/scales. Some outer strings there stop a note earlier. */
const published: Record<string, Record<ShapeName, string>> = {
  major: { E: '8 10|7 8 10|7 9 10|7 9 10|8 10|7 8 10', D: '10 12 13|10 12|9 10 12|9 10 12|10 12 13|10 12 13', C: '12 13 15|12 14 15|12 14 15|12 14|12 13 15|12 13 15', A: '15 17|14 15 17|14 15 17|14 16 17|15 17 18|15 17', G: '17 19 20|17 19 20|17 19|16 17 19|17 18 20|17 19 20' },
  'natural-minor': { E: '8 10 11|8 10 11|8 10|7 8 10|8 9 11|8 10 11', D: '11 13|10 11 13|10 12 13|10 12 13|11 13|10 11 13', C: '13 15 16|13 15|12 13 15|12 13 15|13 15 16|13 15 16', A: '15 16 18|15 17 18|15 17 18|15 17|15 16 18|15 16 18', G: '18 20|17 18 20|17 18 20|17 19 20|18 20 21|18 20' },
  'harmonic-minor': { E: '8 10 11|8 10 11|9 10|7 8 10|8 9|7 8 10', D: '10 11 13|10 11|9 10 12 13|10 12 13|12 13|10 11 13', C: '13 15 16|14 15|12 13 15|12 13 16|13 15 16|13 15', A: '15 16|14 15 17 18|15 17 18|16 17|15 16 18|15 16', G: '19 20|17 18 20|17 18 21|17 19 20|18 20 21|19 20' },
  'melodic-minor': { E: '8 10 11|8 10|7 9 10|7 8 10|8 10|7 8 10', D: '10 11 13|10 12 14|10 12 13|10 12|10 12 13|10 11 13', C: '13 15|12 14 15|12 13 15|12 14 16|13 15 16|13 15', A: '15 17 19|15 17 18|15 17|14 16 17|15 16 18|15 17', G: '17 19 20|17 18 20|17 19 21|17 19 20|18 20|17 19 20' },
  'major-pentatonic': { E: '8 10|7 10|7 10|7 9|8 10|8 10', D: '10 12|10 12|10 12|9 12|10 13|10 12', C: '15|12 15|12 14|12 14|13 15|12 15', A: '15 17|15 17|14 17|14 17|15 17|15 17', G: '17 20|17 19|17 19|17 19|17 20|17 20' },
  'minor-pentatonic': { E: '8 11|8 10|8 10|8 10|8 11|8 11', D: '11 13|10 13|10 13|10 12|11 13|11 13', C: '13 15|13 15|13 15|12 15|13 16|13 15', A: '15 18|15 18|15 17|15 17|16 18|15 18', G: '18 20|18 20|17 20|17 20|18 20|18 20' },
  blues: { E: '8 11|8 9 10|8 10|8 10 11|8 11|8 11', D: '11 13 14|10 13|10 13|10 11 12|11 13|11 13 14', C: '13 14 15|13 15|13 15 16|12 15|13 16|13 14 15', A: '15 18|15 18|15 16 17|15 17|16 18 19|15 18', G: '18 20|18 20 21|17 20|17 20|18 19 20|18 20' },
  dorian: { E: '8 10 11|8 10|7 8 10|7 8 10|8 10 11|8 10 11', D: '10 11 13|10 12 13|10 12 13|10 12|10 11 13|10 11 13', C: '13 15|12 13 15|12 13 15|12 14 15|13 15 16|13 15', A: '15 17 18|15 17 18|15 17|14 15 17|15 16 18|15 17 18', G: '18 20|17 18 20|17 19 20|17 19 20|18 20|17 18 20' },
  mixolydian: { E: '8 10|7 8 10|7 8 10|7 9 10|8 10 11|8 10', D: '10 12 13|10 12 13|10 12|9 10 12|10 11 13|10 12 13', C: '13 15|12 13 15|12 14 15|12 14 15|13 15|12 13 15', A: '15 17 18|15 17|14 15 17|14 15 17|15 17 18|15 17 18', G: '17 18 20|17 19 20|17 19 20|17 19|17 18 20|17 18 20' },
}

describe('scales', () => {
  it('spells every scale with the right notes', () => {
    const spell = (ref: string) => scaleTones(ref).map(t => t.name).join(' ')
    expect(spell('A|harmonic-minor')).toBe('A B C D E F G♯')
    expect(spell('C#|major')).toBe('D♭ E♭ F G♭ A♭ B♭ C')
    expect(spell('Ab|harmonic-minor')).toBe('G♯ A♯ B C♯ D♯ E F♯♯')
    expect(spell('F|blues')).toBe('F A♭ B♭ C♭ C E♭')
    expect(spell('C|major-blues')).toBe('C D E♭ E G A')
    expect(spell('F#|major')).toBe('F♯ G♯ A♯ B C♯ D♯ E♯')
  })
  it('agrees with published charts', () => {
    for (const [id, shapes] of Object.entries(published)) for (const [name, chart] of Object.entries(shapes)) {
      const shape = scaleShapes(scaleRef('C', id)).find(s => s.name === name)!, theirs = chart.split('|').map(x => x.split(' ').map(Number))
      const ours = theirs.map((_, s) => shape.notes.filter(n => n.string === s).map(n => n.fret)), octave = ours[2][0] - theirs[2][0]
      expect(Math.abs(octave) % 12, `${id} ${name}`).toBe(0)
      theirs.forEach((frets, s) => { const there = frets.map(f => f + octave); expect(s % 5 ? ours[s] : ours[s].filter(f => there.includes(f)), `${id} ${name}, string ${s}`).toEqual(there) })
    }
  })
  it('has five gapless shapes in every key, together covering the neck', () => {
    for (const ref of all) {
      const shapes = scaleShapes(ref), pitches = new Set(scaleTones(ref).map(t => t.pitch))
      expect(shapes.map(s => s.name).sort().join(''), ref).toBe('ACDEG')
      for (const s of shapes) {
        const midi = s.notes.map(n => n.midi)
        expect(s.notes.every(n => n.tone), ref).toBe(true)
        // Each note is the next one of the scale: none is missing, and none comes twice.
        for (let i = 1; i < midi.length; i++) { expect(midi[i], `${ref} ${s.name}`).toBeGreaterThan(midi[i - 1]); for (let x = midi[i - 1] + 1; x < midi[i]; x++) expect(pitches.has(x % 12), `${ref} ${s.name}: ${x}`).toBe(false) }
        expect(s.low).toBeGreaterThanOrEqual(0); expect(s.high).toBeLessThanOrEqual(17); expect(s.high - s.low).toBeLessThanOrEqual(5)
      }
    }
  })
  it('puts the root where the chord form of that name has it', () => {
    // String and distance of the root from the lowest root on the low E string, for each form: Em or E, Dm or D, and so on.
    const rootString: Record<ShapeName, number> = { E: 0, D: 2, C: 1, A: 1, G: 0 }
    for (const ref of all) for (const s of scaleShapes(ref)) expect(s.notes.some(n => n.string === rootString[s.name] && n.tone.degree === '1'), `${ref} ${s.name}`).toBe(true)
  })
  it('can be fingered by one hand', () => {
    for (const ref of all) for (const s of scaleShapes(ref)) for (let string = 0; string < 6; string++) {
      const on = s.notes.filter(n => n.string === string), what = `${ref} ${s.name} ${string}`
      for (const n of on) expect(n.fret === 0 ? n.finger === 0 : n.finger >= 1 && n.finger <= 4, what).toBe(true)
      const down = on.filter(n => n.fret)
      down.slice(1).forEach((n, i) => {
        const before = down[i], gap = n.fret - before.fret, slide = before.finger === 1 && n.finger === 1
        if (slide) expect(gap, what).toBeLessThanOrEqual(2)
        else { expect(n.finger, what).toBeGreaterThan(before.finger); expect(gap - (n.finger - before.finger), what).toBeLessThanOrEqual(1) }
      })
    }
    const fingers = (ref: string, name: string) => { const s = scaleShapes(ref).find(x => x.name === name)!; return [0, 1, 2, 3, 4, 5].map(i => s.notes.filter(n => n.string === i).map(n => n.finger).join('')).join(' ') }
    expect(fingers('A|major', 'E')).toBe('24 124 134 134 24 124')
    expect(fingers('A|minor-pentatonic', 'E')).toBe('14 13 13 13 14 14')
    expect(fingers('A|harmonic-minor', 'E')).toBe('134 134 23 124 23 124')
  })
  it('writes thirds that fit every scale, in every shape', () => {
    expect(scalePrompts('Scale thirds', 'A|major')).toEqual(['A C♯, B D, C♯ E, D F♯', 'E G♯, F♯ A, G♯ B, A C♯', 'C♯ A, B G♯, A F♯, G♯ E', 'F♯ D, E C♯, D B, C♯ A'])
    expect(scalePrompts('Scale thirds', 'A|blues')).toEqual(['A D, C E♭, D E, E♭ G', 'E A, G C, A D, then rest', 'D A, C G, A E, G E♭', 'E D, E♭ C, D A, then rest'])
    expect(scalePrompts('Scale thirds turned', 'C|major')!.slice(0, 2)).toEqual(['E C, F D, G E, A F', 'B G, C A, D B, E C'])
    expect(scalePrompts('Scale thirds alternating', 'C|major')).toEqual(['C E, F D, E G, A F', 'G B, C A, B D, E C', 'C E, D B, A C, B G', 'F A, G E, D F, E C'])
    // They climb an octave and a third from the lowest root, so each shape needs that many notes above it.
    for (const ref of all) for (const s of scaleShapes(ref)) expect(s.notes.length - s.notes.findIndex(n => n.tone.degree === '1'), `${ref} ${s.name}`).toBeGreaterThanOrEqual(scaleTones(ref).length + 3)
  })
  it('names the seventh chords of every seven-note scale', () => {
    const chords = (ref: string) => scalePrompts('Scale arpeggios', ref)!.map(p => p.split(':')[0]).join(' ')
    expect(chords('A|major')).toBe('Amaj7 Bm7 C♯m7 Dmaj7 E7 F♯m7 G♯m7♭5 Amaj7')
    expect(chords('A|harmonic-minor')).toBe('Am(maj7) Bm7♭5 Cmaj7♯5 Dm7 E7 Fmaj7 G♯dim7 Am(maj7)')
    expect(chords('A|melodic-minor')).toBe('Am(maj7) Bm7 Cmaj7♯5 D7 E7 F♯m7♭5 G♯m7♭5 Am(maj7)')
    for (const ref of all.filter(r => scaleTones(r).length === 7)) {
      const pitch = Object.fromEntries(scaleTones(ref).map(t => [t.name, t.pitch]))
      for (const p of scalePrompts('Scale arpeggios', ref)!) {
        const [chord, notes] = p.split(': '), heard = notes.split(' '), type = qualities.find(q => q.label === chord.slice(heard[0].length))!
        expect(heard.map(n => (pitch[n] - pitch[heard[0]] + 12) % 12), `${ref} ${p}`).toEqual(type.tones)
      }
    }
    expect(scalePrompts('Scale arpeggios down', 'C|major')![0]).toBe('Cmaj7: B G E C')
    expect([scalePrompts('Random notes', 'A|major'), scalePrompts('Scale thirds'), scalePrompts('Scale arpeggios', 'A|blues')]).toEqual([null, [], []])
  })
  it('tells an exercise for one scale from one that takes any', () => {
    expect([scaleShapesExercise, ...scaleWork].map(isFixedScale)).toEqual([false, false, false])
    expect([scaleExercise('A', 'major'), scaleExercise('A', 'major', 'E')].map(isFixedScale)).toEqual([true, true])
    expect(scaleWork.map(e => needsSeven(e.steps))).toEqual([false, true])
    for (const e of scaleWork) for (const s of stagesOf(e.steps, { bpm: e.bpm, scale: 'D|harmonic-minor' })) { expect(s.prompts.length).toBeGreaterThan(0); expect(s.bars % s.prompts.length).toBe(0) }
  })
  it('makes a valid exercise with a name of its own', () => {
    const made = scaleKinds.flatMap(k => NOTES.flatMap(r => [undefined, 'C', 'A', 'G', 'E', 'D'].map(shape => scaleExercise(r, k.id, shape))))
    expect(new Set(made.map(e => e.name)).size).toBe(made.length)
    for (const e of made) { expect(exerciseSchema.parse(e)).toMatchObject({ name: e.name, scale: e.scale }); expect(stagesOf(e.steps, { bpm: e.bpm })).toHaveLength(3) }
    expect([scaleLabel('Bb|dorian'), scaleLabel('A|blues|E'), scaleLabel('A|major|E'), scaleLabel('nonsense'), parseScale('H|major'), parseScale('A|major|X'), keyName('Ab', true)]).toEqual(['B♭ Dorian', 'A minor blues, Em shape', 'A major, E shape', '', null, null, 'G♯'])
  })
})

describe('what to practice next', () => {
  const day = (n: number) => new Date(2026, 0, n, 12).getTime(), c = (shape: string, lastAt: number, seconds = 60) => ({ scale: 'A|blues', shape, seconds, lastAt })
  it('names a shape that was never played, then the longest ago, then the least time', () => {
    const four = [c('G', day(1)), c('E', day(2)), c('D', day(2)), c('C', day(3))]
    expect(nextShape(four, ['A|blues']).shape).toBe('A')
    expect(nextShape([...four, c('A', day(3))], ['A|blues']).shape).toBe('G')
    expect(nextShape([c('G', day(3), 50), c('E', day(3), 20), c('D', day(3) + 5, 10), c('C', day(3)), c('A', day(3))], ['A|blues']).shape).toBe('D')
  })
  it('lists the scales that were played, the latest first', () => {
    expect(playedScales([c('G', 1), { ...c('E', 5), scale: 'E|major' }, c('D', 3)])).toEqual(['E|major', 'A|blues'])
  })
})
