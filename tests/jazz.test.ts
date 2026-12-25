import { describe, expect, it } from 'vitest'
import { jazzExercises } from '../shared/jazz'
import { exerciseSchema } from '../shared/schema'
import { parseSteps, stagesOf, unbroken } from '../src/steps'

const open: Record<string, number> = { 'low e': 40, a: 45, d: 50, g: 55, b: 59, 'high e': 64 }
const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
/** Reads "Low E 8, A 6 7" the way a player does, as pitches. */
const pitches = (bar: string) => [...bar.replace(/^\w+: /, '').matchAll(/(low E|high E|[ADGB])((?: \d+)+)/gi)].flatMap(([, s, frets]) => frets.trim().split(' ').map(f => open[s.toLowerCase()] + Number(f)))
const sounds = (bar: string) => pitches(bar).map(p => names[p % 12]).join(' ')
const stages = (name: string) => { const e = jazzExercises.find(x => x.name === name)!; return stagesOf(e.steps, { bpm: e.bpm }) }
const line = (name: string, stage: number) => stages(name)[stage].prompts.map(sounds)

describe('approach-note and enclosure exercises', () => {
  it('are valid, and every stage ends with a whole round of its bars', () => {
    for (const e of jazzExercises) {
      expect(exerciseSchema.parse(e).steps, e.name).toBe(e.steps)
      expect(parseSteps(e.steps).flatMap(l => l.parts).filter(p => !p.tag && /[[\]]/.test(p.text)), e.name).toEqual([])
      for (const s of stagesOf(e.steps, { bpm: e.bpm })) if (s.prompts.length) expect(s.bars % s.prompts.length, e.name).toBe(0)
    }
  })
  it('wrap between strings, not between a string and its frets', () =>
    expect(unbroken('C: D 10, then high E 7 6').split(' ')).toEqual(['C:', 'D\u00a010,', 'then', 'high\u00a0E\u00a07\u00a06']))
  it('approach every C7 chord tone from one fret below', () => {
    const slow = line('Approach notes on C7', 0), all = stages('Approach notes on C7')[0].prompts.flatMap(pitches)
    expect(slow).toEqual(['C D# E F#', 'G A A# B', 'C D# E F#', 'G A A# B', 'C A A# F#', 'G D# E B', 'C A A# F#', 'G D# E B'])
    for (let i = 1; i < all.length; i += 2) expect(all[(i + 1) % all.length] - all[i]).toBe(1)
    for (const s of [1, 2]) expect(stages('Approach notes on C7')[s].prompts.flatMap(pitches)).toEqual(all)
  })
  it('enclose every C7 chord tone with the scale note above and the fret below', () => {
    const bars = stages('Enclosures on C7')[1].prompts.map(pitches), all = bars.flat(), scale = [0, 2, 4, 5, 7, 9, 10]
    expect(bars.every(b => b.length === 6)).toBe(true)
    const targets = all.filter((_, i) => i % 3 === 0)
    expect(targets.map(p => names[p % 12]).join(' ')).toBe('C E G A# C E G A# C A# G E C A# G E')
    all.forEach((p, i) => {
      if (i % 3) return
      const target = all[(i + 3) % all.length], above = scale[(scale.indexOf(target % 12) + 1) % 7]
      expect(all[i + 1] % 12).toBe(above); expect(all[i + 1] - target).toBeGreaterThan(0); expect(all[i + 1] - target).toBeLessThan(3)
      expect(target - all[i + 2]).toBe(1)
    })
    expect(line('Enclosures on C7', 2)).toEqual(line('Enclosures on C7', 1))
  })
  it('close in on C and G with four notes', () => {
    for (const s of [0, 1]) expect(line('Longer enclosures', s)).toEqual(['C A G# F F#', 'G D C# A# B'])
    for (const [bar, next] of [[0, 1], [1, 0]]) { const p = stages('Longer enclosures')[0].prompts.map(pitches); expect(p[bar].slice(1).map(x => x - p[next][0])).toEqual([2, 1, -2, -1]) }
  })
  it('reach the third of each chord in a ii-V-I', () => {
    expect(line('Enclosures through a ii-V-I', 0)).toEqual(['F C A#', 'B F D#', 'E', 'G E'])
    expect(line('Enclosures through a ii-V-I', 1)).toEqual(['F D C A D C A#', 'B D F G D F D#', 'E C B G C', 'G E'])
  })
})
