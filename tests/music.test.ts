import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { chordLabel, harmonyProblems, identify, nextChord, NOTES, playabilityProblems, qualities, searchChords } from '../shared/chords'
import { applyDrill, bpmAt, clickAt, defaultConfig, drills, tapError, tapStats, tapTempo, type MetronomeConfig } from '../src/metronome'

const library: Record<string, Record<string, [string, string][]>> = JSON.parse(readFileSync('public/chords.json', 'utf8'))
const frets = (code: string) => code.split('-').map(f => (f === 'x' ? -1 : Number(f)))
const fingers = (code: string) => [...code].map(Number)

describe('chord library', () => {
  it('finds chords by typed name, with either spelling', () => {
    const find = (q: string) => searchChords(library, q).map(c => chordLabel(c.root, c.suffix))
    expect(new Set(find('G').slice(0, library.G.major.length))).toEqual(new Set(['G']))
    for (const [typed, label] of [['bbm7', 'B♭m7'], ['A#m7', 'B♭m7'], ['db', 'C♯'], ['Cmaj', 'C'], ['b', 'B'], ['C/G', 'C/G'], [' f♯m ', 'F♯m']]) expect(find(typed)[0], typed).toBe(label)
    expect(find('')).toContain('Am')
    expect(find('H7')).toEqual([])
  })
  it('never changes to the chord that is already held', () => {
    for (const n of [2, 3, 7]) for (const r of [0, 0.5, 0.999]) for (let c = 0; c < n; c++) expect(nextChord(n, c, () => r)).not.toBe(c)
    expect(new Set([0, 0.4, 0.7].map(r => nextChord(4, 1, () => r)))).toEqual(new Set([2, 3, 0]))
  })
  it('has only voicings that are correct and playable', () => {
    let n = 0
    for (const [root, types] of Object.entries(library)) for (const [suffix, list] of Object.entries(types)) for (const [f, g] of list) {
      const [base, bass] = suffix.split('/'), quality = qualities.find(x => x.suffix === base)!
      expect(harmonyProblems(frets(f), NOTES.indexOf(root), quality, bass ? NOTES.indexOf(bass) : undefined), `${root}${suffix} ${f}`).toEqual([])
      expect(playabilityProblems({ frets: frets(f), fingers: fingers(g) }), `${root}${suffix} ${f}`).toEqual([])
      n++
    }
    expect(n).toBeGreaterThan(3000)
  })
  it.each([['C', 'major', 'x-3-2-0-1-0'], ['G', 'major', '3-2-0-0-0-3'], ['D', 'major', 'x-x-0-2-3-2'], ['A', 'minor', 'x-0-2-2-1-0'], ['E', 'minor', '0-2-2-0-0-0'], ['F', 'major', '1-3-3-2-1-1'], ['B', '7', 'x-2-1-2-0-2']])(
    'includes the everyday %s %s shape', (root, suffix, code) => expect(library[root][suffix].map(v => v[0])).toContain(code))
  it('has several voicings of every common chord in every key', () => {
    for (const root of NOTES) for (const s of ['major', 'minor', '7', 'maj7', 'm7', 'sus2', 'sus4']) expect(library[root][s].length, root + s).toBeGreaterThan(1)
  })
})

describe('chord checks', () => {
  const v = (f: string, g: string) => playabilityProblems({ frets: frets(f), fingers: fingers(g) })
  it('accepts normal shapes, barres included', () => {
    expect(v('1-3-3-2-1-1', '134211')).toEqual([])
    expect(v('x-3-5-5-5-3', '013331')).toEqual([])
  })
  it('refuses what a hand cannot do', () => {
    expect(v('1-3-6-2-1-1', '134211')).toContain('the stretch is too wide')
    expect(v('2-0-2-x-x-x', '101000')).toContain('a barre covers a string that must ring lower')
    expect(v('x-3-2-x-x-x', '012000')).toContain('fingers cross')
    expect(v('3-2-0-0-0-3', '110002')).toContain('one finger is on two frets')
    expect(v('3-2-0-0-0-3', '210000')).toContain('a fretted string has no finger')
  })
  it('names custom voicings', () => {
    expect(identify(frets('x-3-2-0-1-0'))[0]).toBe('C')
    expect(identify(frets('3-3-2-0-1-0'))[0]).toBe('C/G')
    expect(identify(frets('x-0-2-0-1-0'))[0]).toBe('Am7')
    expect(chordLabel('Bb', 'minor/F')).toBe('B♭m/F')
  })
})

describe('metronome patterns', () => {
  const bar = (over: Partial<MetronomeConfig>, n = 0, random?: () => number) => {
    const c = { ...defaultConfig, ...over }
    return c.beats.flatMap((_, b) => Array.from({ length: c.subdivision }, (_, s) => clickAt(c, n, b, s, random)?.[0] ?? '-')).join('')
  }
  it('plays accents, subdivisions and muted beats', () => {
    expect(bar({})).toBe('annn')
    expect(bar({ subdivision: 2, beats: ['accent', 'mute', 'quiet'] })).toBe('aq--qq')
  })
  it('places clicks on the backbeat, the downbeat or the offbeats', () => {
    expect(bar({ placement: 'backbeat' })).toBe('-n-n')
    expect(bar({ placement: 'downbeat' })).toBe('a---')
    expect(bar({ placement: 'offbeats', subdivision: 2 })).toBe('-n-n-n-n')
    expect(bar({ placement: 'offbeats', subdivision: 4 })).toBe('--n---n---n---n-')
  })
  it('leaves bars out, but always sounds the count-in', () => {
    expect([0, 1, 2, 3, 4].map(n => bar({ playBars: 2, silentBars: 2 }, n) === '----')).toEqual([false, false, true, true, false])
    expect([0, 1, 4].map(n => bar({ everyBars: 4 }, n) === '----')).toEqual([false, true, false])
    expect(bar({ placement: 'backbeat', everyBars: 4 }, -1)).toBe('annn')
  })
  it('drops clicks at random at the requested rate', () => {
    expect(bar({ randomMute: 35 }, 0, () => 0.34)).toBe('----')
    expect(bar({ randomMute: 35 }, 0, () => 0.36)).toBe('annn')
  })
  it('climbs the tempo ladder up to its limit', () => {
    const c = { ...defaultConfig, bpm: 80, stepBpm: 5, stepBars: 4, maxBpm: 90 }
    expect([-1, 0, 3, 4, 8, 40].map(n => bpmAt(c, n))).toEqual([80, 80, 80, 85, 90, 90])
  })
  it('clears the previous drill when another one starts', () => {
    const c = applyDrill(applyDrill(defaultConfig, drills.find(d => d.name === 'Vanishing bars')!.set), drills[1].set)
    expect([c.silentBars, c.placement]).toEqual([0, 'backbeat'])
  })
  it('measures taps', () => {
    expect(tapTempo([0, 500, 1000, 1500])).toBe(120)
    expect(tapTempo([0, 500, 9000])).toBeNull()
    expect(tapTempo([0, 500, 9000, 10000])).toBe(60)
    expect(tapError(1010, [500, 1000, 1500])).toBe(10)
    expect(tapStats([10, -10, 10, -10])).toEqual({ mean: 0, spread: 10 })
  })
})
