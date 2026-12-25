import { describe, expect, it } from 'vitest'
import { keepTrue, readAnswer, reviewStats, trendOf, userPrompt, type Fact } from '../shared/review'
import { sample, sampleToday } from './review-sample'

const { facts, enough } = reviewStats(sample, sampleToday)
const of = (name: string) => facts.find(f => f.kind === 'exercise' && f.text.startsWith(name))!

describe('the figures', () => {
  it('says what is improving, stuck and slipping by a fixed rule', () => {
    expect([trendOf([0, 1, 2, 3]), trendOf([1, 1, 0, 1]), trendOf([3, 2, 1, 0]), trendOf([2, 2, 2]), trendOf([0, 3])]).toEqual(['improving', 'stuck', 'slipping', 'steady', 'too early'])
    expect([trendOf([], [60, 66, 72]), trendOf([2, 2, 2], [60, 63, 66]), trendOf([1, 1, 1], [60, 70, 80])]).toEqual(['improving', 'improving', 'stuck'])
  })
  it('finds them in a practice history', () => {
    expect(enough).toBe(true)
    expect(['Sixteenth', 'Internal', 'Eighth', 'Blue Bossa', 'Major scale', 'Blues'].map(n => of(n).trend)).toEqual(['stuck', 'improving', 'improving', 'slipping', 'steady', 'too early'])
    expect(of('Sixteenth').text).toContain('Tempo from 60 to 62 BPM, target 90 not reached yet.')
    expect(facts.find(f => f.kind === 'waiting')!.text).toBe('Notes on the fretboard (Reading) has been ready to come back since Dec 4.')
  })
  it('puts the main focus first', () => expect(facts.filter(f => f.kind === 'exercise').slice(0, 3).every(f => f.focus)).toBe(true))
  it('leaves out archived exercises, suspended pieces and what is dated ahead', () => {
    const changed = { ...sample, pieces: sample.pieces.map(p => ({ ...p, suspendedOn: '2026-12-15' })), exercises: sample.exercises.map(e => (e.id === 'six' ? { ...e, archived: true } : e)), logs: [...sample.logs, { ...sample.logs[0], id: 'later', date: '2026-12-25', name: 'Later', exerciseId: undefined }] }
    const after = reviewStats(changed, sampleToday)
    expect(after.facts.filter(f => f.kind === 'exercise').map(f => f.exerciseId)).not.toEqual(expect.arrayContaining(['six']))
    expect(after.facts.some(f => f.kind === 'exercise' && f.exerciseId === 'bridge')).toBe(false)
    expect(after.entries).toBe(reviewStats(sample, sampleToday).entries)
  })
  it('asks for enough practice first', () => {
    const none = reviewStats({ ...sample, logs: [] }, sampleToday)
    expect([none.enough, none.entries]).toEqual([false, 0])
    expect(reviewStats({ ...sample, logs: Array.from({ length: 9 }, (_, i) => ({ ...sample.logs[5], id: 'x' + i })) }, sampleToday).enough).toBe(false)
  })
  it('stays bounded, whatever was written', () => {
    const logs = Array.from({ length: 900 }, (_, i) => ({ ...sample.logs[5], id: 'x' + i, notes: 'n'.repeat(4000), goal: 'g'.repeat(4000) }))
    expect(userPrompt(reviewStats({ ...sample, logs }, sampleToday).facts, sampleToday).length).toBeLessThan(12_000)
  })
})

describe('checking the answer', () => {
  const six = of('Sixteenth'), pulse = of('Internal'), note = facts.find(f => f.kind === 'note' && f.exerciseId === 'six')!, other = facts.find(f => f.kind === 'note' && f.exerciseId === 'pulse')!
  const read = (o: object) => readAnswer(JSON.stringify({ summary: 'Fine.', improving: [], stuck: [], focus: [], ...o }), facts)
  it('drops sentences with a figure that the facts do not have', () => {
    const f: Fact[] = [{ id: 'e1', kind: 'exercise', text: 'Tempo from 60 to 62 BPM.' }]
    expect(keepTrue('You reached 62 BPM. You gained 15 percent. Keep going.', f)).toBe('You reached 62 BPM. Keep going.')
    expect(keepTrue('You played it seven times. It doubled. Up 5%. Good.', f)).toBe('Good.')
    expect(keepTrue('You rush the second and fourth downbeats. Play it in thirds, then a fourth higher.', f)).toBe('Play it in thirds, then a fourth higher.')
  })
  it('leaves chord names, note values and beats alone', () => {
    for (const s of ['Land on C7 and Dm7 together.', 'The sixteenth-note pattern drags.', 'Hear the click on 2 and 4.', 'Clap on beats 2 and 4.']) expect(keepTrue(s, [])).toBe(s)
  })
  it('removes ids from sentences, and never speaks for Gebrian', () => {
    expect(keepTrue('the upstrokes are late (e1, n2). Slow down e1 n3', [])).toBe('The upstrokes are late. Slow down.')
    expect(keepTrue('Gebrian says so. Slow down.', [])).toBe('Slow down.')
  })
  it('keeps an item only when the app agrees about the trend', () => {
    const r = read({ improving: [{ facts: [pulse.id], text: 'Steadier.' }, { facts: [six.id], text: 'Wrong.' }, { facts: ['e99'], text: 'Unknown.' }, { facts: [], text: 'No source.' }], stuck: [{ facts: [six.id, note.id], text: 'Late upstrokes.', try: 'Mute the strings.' }, { facts: [six.id], text: 'Again.' }] })!
    expect(r.improving.map(i => i.text)).toEqual(['Steadier.'])
    expect(r.stuck).toEqual([{ facts: [six.id, note.id], text: 'Late upstrokes.', try: 'Mute the strings.' }])
  })
  it('refuses a note about another exercise as a reason', () => expect(read({ stuck: [{ facts: [six.id, other.id], text: 'Rushing.' }] })).toBeNull())
  it('drops an idea it does not know, and copes with text around the JSON', () => {
    const raw = 'Here you go:\n```json\n' + JSON.stringify({ focus: [{ facts: [six.id], text: 'Start here.', idea: 'magic' }] }) + '\n```'
    expect(readAnswer(raw, facts)!.focus).toEqual([{ facts: [six.id], text: 'Start here.' }])
  })
  it('gives nothing when nothing is usable', () => { for (const raw of ['', 'Sorry', '{"summary": "Hi"}', '[]', '{"focus": 3}']) expect(readAnswer(raw, facts)).toBeNull() })
})
