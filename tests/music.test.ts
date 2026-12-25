import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { allVoicings, barresMutedString, chordLabel, describe as describeChord, harmonyProblems, identify, isKind, midi, nextChord, NOTES, OPEN_STRINGS, playabilityProblems, qualities, ROOTLESS, searchChords, withoutRoot } from '../shared/chords'
import { jazzShapes } from '../scripts/jazz-shapes'
import { readyMade, wholePieceSteps } from '../shared/domain'
import { countCalls, fretOf, noteOrder, placeAt, spotLabel, spotOf, spots, type NoteCount } from '../shared/notes'
import { askNotes, barsAreOpen, notesAsked, parseSteps, stagesOf } from '../src/steps'
import { applyDrill, bpmAt, clickAt, defaultConfig, drillOf, drills, tapError, tapStats, tapTempo, type MetronomeConfig } from '../src/metronome'

const library: Record<string, Record<string, [string, string][]>> = JSON.parse(readFileSync('public/chords.json', 'utf8'))
const frets = (code: string) => code.split('-').map(f => (f === 'x' ? -1 : Number(f)))
const fingers = (code: string) => [...code].map(Number)

describe('chord library', () => {
  it('finds chords by typed name, with either spelling', () => {
    const find = (q: string) => searchChords(library, q).map(c => c.label)
    expect(new Set(find('G').slice(0, 3))).toEqual(new Set(['G']))
    for (const [typed, label] of [['bbm7', 'B♭m7'], ['A#m7', 'B♭m7'], ['db', 'C♯'], ['Cmaj', 'C'], ['b', 'B'], ['C/G', 'C/G'], [' f♯m ', 'F♯m']]) expect(find(typed)[0], typed).toBe(label)
    expect(find('')).toContain('Am')
    expect(find('H7')).toEqual([])
  })
  it('names a voicing by its lowest note, whatever name the source filed it under', () => {
    expect(describeChord('C', '7', frets('x-x-5-5-5-6'))).toMatchObject({ bass: 'G', label: 'C7/G' })
    expect(describeChord('C', '7', frets('x-3-2-3-1-0')).label).toBe('C7')
    expect(describeChord('C', '9_rootless', frets('x-7-8-7-8-x'))).toMatchObject({ rootless: true, label: 'C9 (rootless)' })
    expect(allVoicings(library).filter(v => !v.rootless && !v.label.includes('/') && v.bass !== v.root).map(v => v.label)).toEqual([])
  })
  it('has shells on two strings, movable jazz voicings and rootless ones in every key', () => {
    const all = allVoicings(library), of = (root: string, base: string, kind: 'shell' | 'grip' | 'rootless') => all.filter(v => v.root === root && v.base === base && isKind(v, kind))
    for (const root of NOTES) {
      for (const t of ['maj7', '7', 'm7', 'm7b5', '6', 'm6']) expect(of(root, t, 'shell').length, `${root}${t} shells`).toBeGreaterThanOrEqual(2)
      for (const t of ['maj7', '7', 'm7', 'm7b5', 'dim7', '9', '13', 'm13', '7b13', '13b9', '7b9', '7#9', '7#11', '9sus4', '13sus4']) expect(of(root, t, 'grip').length, `${root}${t} grips`).toBeGreaterThanOrEqual(1)
      for (const t of ['maj9', '69', '9', '13', 'm9', 'm11', '7b9', '7#9b13', '13b9']) expect(of(root, t, 'rootless').length, `${root}${t} rootless`).toBeGreaterThanOrEqual(1)
    }
    expect(of('G', '7', 'shell').map(v => v.frets.join())).toContain('3,-1,3,4,-1,-1')
    expect(all.filter(v => v.rootless && midi(v.frets).some(n => n % 12 === NOTES.indexOf(v.root)))).toEqual([])
    // A doubled note, or an open string, is not a jazz grip, and a fifth is not part of a shell.
    expect(of('C', '7', 'grip').map(v => v.frets.join())).not.toContain('-1,3,2,3,1,0')
    expect(of('G', '7', 'shell').map(v => v.frets.join())).not.toContain('3,-1,3,4,3,-1')
  })
  it('fingers its own jazz shapes so that no finger lies across a muted string', () => {
    expect(barresMutedString(frets('3-x-3-4-3-x'), fingers('101210'))).toBe(true)
    for (const { root, shapes } of jazzShapes) for (const [type, code, hand] of shapes) expect(barresMutedString(frets(code), fingers(hand)), `${root}${type} ${code}`).toBe(false)
    for (const [type, code, hand] of [['7', '3-x-3-4-3-x', '102430'], ['13b9', '3-x-3-4-5-4', '102343'], ['m13', '3-x-3-3-5-x', '102340'], ['13sus4', '3-x-3-5-5-x', '102340']]) expect(library.G[type], `G${type}`).toContainEqual([code, hand])
    for (const root of NOTES) expect(library[root].m13.some(v => /^x-\d+-x-/.test(v[0])), `${root}m13 with its root on the 5th string`).toBe(true)
  })
  it('corrects database fingerings that cross a muted string where a cleaner grip exists', () => {
    for (const [root, type, code, hand] of [['C', '7b9', '8-x-8-9-8-9', '201314'], ['G', '7b9', '3-x-3-4-3-4', '201314'], ['Bb', '7b9', '6-x-6-7-6-7', '201314'], ['B', '7b9', '7-x-7-8-7-8', '201314'], ['G', '13', '3-x-3-4-5-5', '102344'], ['Bb', 'aug9', '6-x-6-7-7-8', '102334']])
      expect(library[root][type], `${root}${type}`).toContainEqual([code, hand])
  })
  it('never changes to the chord that is already held', () => {
    for (const n of [2, 3, 7]) for (const r of [0, 0.5, 0.999]) for (let c = 0; c < n; c++) expect(nextChord(n, c, () => r)).not.toBe(c)
    expect(new Set([0, 0.4, 0.7].map(r => nextChord(4, 1, () => r)))).toEqual(new Set([2, 3, 0]))
  })
  it('has only voicings that are correct and playable', () => {
    let n = 0
    for (const [root, types] of Object.entries(library)) for (const [suffix, list] of Object.entries(types)) for (const [f, g] of list) {
      const rootless = suffix.endsWith(ROOTLESS), [base, bass] = suffix.replace(ROOTLESS, '').split('/'), quality = qualities.find(x => x.suffix === base)!
      expect(harmonyProblems(frets(f), NOTES.indexOf(root), rootless ? withoutRoot(quality) : quality, bass ? NOTES.indexOf(bass) : undefined), `${root}${suffix} ${f}`).toEqual([])
      expect(playabilityProblems({ frets: frets(f), fingers: fingers(g) }), `${root}${suffix} ${f}`).toEqual([])
      n++
    }
    expect(n).toBeGreaterThan(3800)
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

describe('exercise steps', () => {
  const steps = (name: string) => readyMade.find(e => e.name === name)!.steps
  const run = (name: string, bpm = 70) => stagesOf(steps(name), { bpm, bars: 16 })
  it('turns the lines that name a pattern into stages', () => {
    expect(run('Internal pulse').map(s => [s.drill.name, s.bars, s.bpm])).toEqual([['Steady click', 16, 70], ['Backbeat', 16, 70], ['Downbeat only', 16, 70], ['Every other downbeat', 16, 70]])
    expect(run('Chromatic warm-up', 60).map(s => [s.bars, s.bpm, s.prompts.length])).toEqual([[12, 60, 12], [12, 64, 12], [12, 68, 12]])
    expect(run('Eighth-note rhythm').map(s => [s.drill.name, s.bars, s.prompts.length])).toEqual([['Steady click', 2, 0], ['Steady click', 8, 0], ['Steady click', 8, 1], ['Steady click', 16, 2], ['Backbeat', 16, 2]])
    expect(run('Blues guide tones', 80).map(s => [s.bars, s.bpm])).toEqual([[12, 80], [24, 80], [24, 80]])
    expect([barsAreOpen(steps('Internal pulse')), barsAreOpen(steps('Scale shapes'))]).toEqual([true, false])
    expect(stagesOf(wholePieceSteps, { bpm: 80 })).toEqual([])
  })
  it('says what to play in a few labels, and what to do in each stage without its pattern', () => {
    for (const steps of [...readyMade.filter(e => e.steps.startsWith('Play: ')).map(e => e.steps), wholePieceSteps]) {
      const labels = parseSteps(steps).filter(l => l.label && l.label !== 'Bars').map(l => [l.label, l.parts.map(p => p.text).join('')])
      expect(labels.map(l => l[0])).toEqual(steps === wholePieceSteps ? ['Play', 'Goal'] : ['Play', 'Goal', 'Easier', 'Harder'])
      for (const [label, text] of labels) expect(text!.length, `${label}: ${text}`).toBeLessThanOrEqual(110)
    }
    expect(run('Internal pulse')[1].text).toBe('Clicks on 2 and 4 only. Keep strumming all four.')
    expect(stagesOf('Play it with the [Backbeat].', { bpm: 60 })[0].text).toBe('Play it with the backbeat.')
  })
  it('leaves no pattern misspelled in a supplied text, and keeps unknown brackets as text', () => {
    for (const e of readyMade) expect(parseSteps(e.steps).flatMap(l => l.parts).filter(p => !p.tag && /[[\]]/.test(p.text)), e.name).toEqual([])
    expect(parseSteps('Play [softly] with [Backbeat, 3 cats]')).toEqual([{ label: undefined, parts: [{ text: 'Play ' }, { text: '[softly]' }, { text: ' with ' }, { text: '[Backbeat, 3 cats]' }] }])
  })
  it('tells the truth about the notes', () => {
    const open: Record<string, number> = { 'low e': 40, a: 45, d: 50, g: 55, b: 59, 'high e': 64 }
    const played = (text: string) => [...text.toLowerCase().matchAll(/(low e|high e|[adgb])((?: \d+)+)/g)].flatMap(m => m[2].trim().split(' ').map(f => open[m[1]] + Number(f)))
    // Third and seventh of each chord, and a real 12-bar form.
    const tones: Record<string, number[]> = { A7: [7, 1], D7: [6, 0], E7: [8, 2] }, bars = run('Blues guide tones')[0].prompts
    for (const p of bars) expect(played(p.split(':')[1]).map(n => n % 12), p).toEqual(tones[p.split(':')[0]])
    expect(bars.map(p => p[0]).join('')).toBe('AAAADDAAEDAA')
    expect([8, 3, 10, 5, 1, 8].map((f, i) => (OPEN_STRINGS[i] + f) % 12)).toEqual([0, 0, 0, 0, 0, 0])
  })
  it('asks for every note once on every string', () => {
    const notes = noteOrder([], false).map(spotLabel)
    expect([notes.length, new Set(notes).size]).toEqual([72, 72])
    expect(new Set(notes.slice(0, 6).map(n => n.split(' on ')[0])).size).toBe(1)
  })
  it('starts with natural notes, and adds sharps and flats when asked', () => {
    const e = readyMade.find(e => e.name === 'Notes on the fretboard')!, prompts = (steps: string) => stagesOf(steps, { bpm: e.bpm! })[0].prompts
    expect([e.bpm, notesAsked(e.steps), prompts(e.steps).length, prompts(e.steps).some(p => /[♯♭]/.test(p))]).toEqual([30, 'natural', 42, false])
    const all = askNotes(e.steps, 'all')
    expect([notesAsked(all), prompts(all).length, askNotes(all, 'natural') === e.steps]).toEqual(['all', 72, true])
    expect(notesAsked(steps('Internal pulse'))).toBeUndefined()
  })
  it('asks first for missed notes, then for the ones practised least and longest ago', () => {
    const of = (list: [string, number, number, boolean?][]): NoteCount[] => list.map(([label, count, lastAt, missed = false]) => ({ ...spotOf(label)!, count, lastAt, missed }))
    const some = of([['C on the A string', 5, 9, true], ['D on the A string', 1, 3], ['D on the B string', 1, 4]]), order = noteOrder(some, true).map(spotLabel)
    expect(order).toHaveLength(42); expect(new Set(order).size).toBe(42)
    expect(order[0]).toBe('C on the A string')
    // The note that an earlier run left unfinished goes on with the strings that are left. What was practised comes last, the oldest first or together with its note.
    expect(order.slice(1, 5).every(x => x.startsWith('D '))).toBe(true); expect(order.slice(-2).every(x => /^D on the [AB] string/.test(x))).toBe(true)
    // Sharps and flats that join later come first, with a known note now and then.
    const known = spots(true).map((s, i) => ({ ...s, count: 6, lastAt: i + 1, missed: false })), all = noteOrder(known, false)
    expect(all).toHaveLength(72); expect(all.slice(0, 10).map(s => s.note.length > 1)).toEqual([true, true, true, true, false, true, true, true, true, false])
    expect(all[4]).toEqual(spots(true)[0])
  })
  it('counts a call once, however often it is sent', () => {
    const call = { note: 'C', string: 1, at: 100, missed: false }, once = countCalls([], [call])
    expect(countCalls(once, [call])).toEqual(once)
    expect(countCalls(once, [{ ...call, missed: true }])).toEqual([{ note: 'C', string: 1, count: 1, missed: true, lastAt: 100 }])
    expect(countCalls(once, [{ ...call, at: 200 }])[0].count).toBe(2)
  })
  it('knows where the notes are, and keeps the bar that is being played', () => {
    expect([0, 1, 2, 3, 4, 5].map(string => fretOf({ note: 'C', string }))).toEqual([8, 3, 10, 5, 1, 8])
    for (const bar of [0, 2, 7]) { const p = placeAt(['now', 'next', 'then'], bar); expect([p[bar % 3], p[(bar + 1) % 3]]).toEqual(['now', 'next']) }
  })
  it('recognises the drill that is set', () => {
    for (const d of drills) expect(drillOf(applyDrill(defaultConfig, d.set))?.name).toBe(d.name)
  })
})
