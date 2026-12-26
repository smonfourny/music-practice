import { exerciseSchema } from '../shared/schema'
import { describe, expect, it } from 'vitest'
import { advance, agenda, buildSession, defaultSettings, drillDone, drillGoal, drillMark, drillNote, due, hardPart, inRotation, skippedDays, interleave, newDrill, nextPracticeDay, plusDays, quietDay, readyMade, replay, resumeDates, serialMark, serialNext, similarNew, upcoming, wholeId, type Exercise, type Log, type Schedule } from '../shared/domain'

const ex = (id: string, category: string, over: Partial<Exercise> = {}): Exercise => ({
  id, name: id, category, subcategory: category + '-sub', objective: '', strategy: '', steps: '', scale: '', minutes: 5, mode: 'spaced', chords: [], links: [], archived: false, skips: [],
  schedule: { step: 0, due: '2026-01-01' }, ...over,
})
const log = (date: string, over: Partial<Log> = {}): Log => ({
  id: date, name: 'x', section: '', date, affectsSchedule: true, goal: '', obstacle: '', strategy: '', nextFocus: '', notes: '', createdAt: 0, ...over,
})

describe('spaced scheduling', () => {
  it('uses practice clusters with week and two-week breaks', () => {
    let s: Schedule = { step: 0, due: '2026-01-01' }
    const dates: string[] = []
    for (let i = 0; i < 11; i++) { dates.push(s.due); s = advance(s, s.due, 'comfortable') }
    expect(dates).toEqual(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-05', '2026-01-07', '2026-01-09', '2026-01-17', '2026-01-18', '2026-01-19', '2026-02-03', '2026-02-04'])
  })
  it('shortens spacing after struggle', () =>
    expect(advance({ step: 9, due: '2026-01-01' }, '2026-01-03', 'struggled')).toEqual({ step: 7, due: '2026-01-04', lastPractice: '2026-01-03' }))
  it('does not advance twice on the same date or retroactively', () => {
    const s = advance({ step: 0, due: '2026-01-01' }, '2026-01-01', 'solid')
    expect(advance(s, '2026-01-01', 'solid')).toEqual(s)
    expect(advance(s, '2025-12-30', 'solid')).toEqual(s)
  })
  it('uses actual practice date when overdue', () => expect(advance({ step: 2, due: '2026-01-01' }, '2026-01-09', 'solid').due).toBe('2026-01-11'))
  it('does not advance an unassessed practice', () => expect(advance({ step: 5, due: '2026-01-01' }, '2026-01-01').step).toBe(5))
  it('handles month, year and daylight-saving rollovers', () => {
    expect(plusDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(plusDays('2026-03-07', 2)).toBe('2026-03-09')
    expect(plusDays('2028-02-28', 1)).toBe('2028-02-29')
  })
  it('does not include future, flexible or archived items', () => {
    expect(due(ex('a', 'x', { schedule: { step: 0, due: '2030-01-01' } }), '2026-01-01')).toBe(false)
    expect(due(ex('a', 'x', { mode: 'flexible' }), '2026-01-01')).toBe(false)
    expect(due(ex('a', 'x', { archived: true }), '2026-01-01')).toBe(false)
  })
})

describe('replaying history', () => {
  const base: Schedule = { step: 0, due: '2026-01-01' }
  it('gives the same result whatever order the logs were entered in', () => {
    const logs = [log('2026-01-03', { rating: 'solid' }), log('2026-01-01', { rating: 'solid' }), log('2026-01-02', { rating: 'solid' })]
    expect(replay(base, logs)).toEqual({ step: 3, due: '2026-01-05', lastPractice: '2026-01-03' })
  })
  it('ignores logs that did not opt in', () => expect(replay(base, [log('2026-01-01', { rating: 'solid', affectsSchedule: false })])).toEqual(base))
  it('counts one assessment per day: the first', () =>
    expect(replay(base, [log('2026-01-01', { rating: 'solid', createdAt: 2 }), log('2026-01-01', { rating: 'needs-work', createdAt: 1 })]).step).toBe(0))
  it('lets an assessment replace a quick completion on the same day', () =>
    expect(replay(base, [log('2026-01-01', { createdAt: 1 }), log('2026-01-01', { rating: 'solid', createdAt: 2 })]).step).toBe(1))
  it('trusts retention at the start over the end of the session, except on new material', () => {
    const mixed = { startRating: 'struggled', rating: 'solid' } as const
    expect(replay({ step: 6, due: '2026-01-01' }, [log('2026-01-01', mixed)]).step).toBe(4)
    expect(replay(base, [log('2026-01-01', mixed)]).step).toBe(1)
  })
  it('ignores practice that a manual reschedule already took into account', () =>
    expect(replay({ step: 4, due: '2026-02-01', lastPractice: '2026-01-10' }, [log('2026-01-10', { rating: 'solid' })]).due).toBe('2026-02-01'))
})

describe('interleaving', () => {
  const cats = (xs: Exercise[]) => xs.map(e => e.category)
  it('alternates categories where possible', () =>
    expect(cats(interleave([ex('1', 'scales'), ex('2', 'scales'), ex('3', 'rhythm')]))).toEqual(['scales', 'rhythm', 'scales']))
  it('does not leave a large category bunched at the end', () => {
    const out = cats(interleave([ex('1', 'a'), ex('2', 'b'), ex('3', 'c'), ex('4', 'c'), ex('5', 'c')]))
    expect(out).toEqual(['c', 'a', 'c', 'b', 'c'])
  })
  it('keeps two new passages of the same piece apart', () => {
    const p = (id: string, category: string) => ex(id, category, { pieceId: 'p' })
    expect(interleave([p('1', 'a'), p('2', 'b'), ex('3', 'c')]).map(e => e.id)).toEqual(['1', '3', '2'])
  })
})

describe('daily agenda', () => {
  const list = [ex('a', 'x'), ex('b', 'y'), ex('r', 'z', { mode: 'routine' }), ex('later', 'x', { schedule: { step: 3, due: '2026-02-01' } })]
  const ids = (a: ReturnType<typeof agenda>) => a.items.map(e => e.id)
  const plan = (over = {}) => ({ date: '2026-01-05', order: [], added: [], skipped: [], ...over })
  it('shows everything due with routines first', () => expect(ids(agenda(list, [], '2026-01-05', defaultSettings))).toEqual(['r', 'a', 'b']))
  it('follows manual order, additions and skips', () =>
    expect(ids(agenda(list, [], '2026-01-05', defaultSettings, plan({ order: ['b', 'later'], added: ['later'], skipped: ['r'] })))).toEqual(['b', 'later', 'a']))
  it('asks for nothing on a rest day, but still shows what was practised', () => {
    const settings = { ...defaultSettings, restWeekdays: [1] } // 5 January 2026 is a Monday
    expect(ids(agenda(list, [], '2026-01-05', settings))).toEqual([])
    expect(ids(agenda(list, [log('2026-01-05', { exerciseId: 'a' })], '2026-01-05', settings))).toEqual(['a'])
    expect(ids(agenda(list, [], '2026-01-05', settings, plan({ rest: false })))).toHaveLength(3)
  })
  it('moves planned sessions off rest days', () => {
    const rest = (d: string) => d === '2026-01-06'
    expect(nextPracticeDay('2026-01-06', rest)).toBe('2026-01-07')
    const next = upcoming(ex('a', 'x', { schedule: { step: 0, due: '2026-01-05' } }), '2026-01-05', '2026-01-09', rest)
    expect(next).toEqual([{ date: '2026-01-05', projected: false }, { date: '2026-01-07', projected: true }, { date: '2026-01-08', projected: true }])
  })
})

describe('skipping', () => {
  it('counts each day once, and only since the last practice', () => {
    const logs = [{ exerciseId: 'a', date: '2026-01-04' }, { exerciseId: 'b', date: '2026-01-09' }] as Log[]
    expect(skippedDays({ id: 'a', skips: ['2026-01-02', '2026-01-04', '2026-01-05', '2026-01-05', '2026-01-07'] }, logs)).toBe(2)
    expect(skippedDays({ id: 'c', skips: ['2026-01-02'] }, logs)).toBe(1)
  })
})
describe('suspended pieces', () => {
  const piece = (over = {}) => ({ id: 'p', name: 'P', artist: '', notes: '', links: [], archived: false, ...over })
  it('takes a suspended exercise out of the plan', () => expect(inRotation([ex('x', 'scales', { suspendedOn: '2026-01-01' }), ex('y', 'scales')], []).map(e => e.id)).toEqual(['y']))
  it('takes the passages of a suspended piece out of the plan', () => {
    const list = [ex('passage', 'x', { pieceId: 'p' }), ex('other', 'y')]
    expect(inRotation(list, [piece()])).toHaveLength(2)
    expect(inRotation(list, [piece({ suspendedOn: '2026-01-01' })]).map(e => e.id)).toEqual(['other'])
  })
  it('brings overdue passages back two a day, around rest days', () => {
    const list = ['a', 'b', 'c'].map(x => ex(x, 'x')).concat(ex('later', 'x', { schedule: { step: 9, due: '2026-05-01' } }))
    expect(resumeDates(list, '2026-03-01', d => d === '2026-03-02')).toEqual([{ id: 'a', due: '2026-03-01' }, { id: 'b', due: '2026-03-01' }, { id: 'c', due: '2026-03-03' }])
  })
})

describe('guided session', () => {
  const total = (s: ReturnType<typeof buildSession>, id: string) => s.reduce((n, b) => n + (b.kind === 'work' && b.exerciseId === id ? b.seconds : 0), 0)
  it('rotates between exercises and keeps their total time', () => {
    const s = buildSession([ex('a', 'x', { minutes: 10 }), ex('b', 'y', { minutes: 10 })], defaultSettings, true)
    expect(s.filter(b => b.kind === 'work').map(b => b.exerciseId)).toEqual(['a', 'b', 'a', 'b'])
    expect(total(s, 'a')).toBe(600)
  })
  it('never puts two blocks of one exercise next to each other', () => {
    const work = buildSession([ex('a', 'x', { minutes: 25 }), ex('b', 'y')], defaultSettings, true).filter(b => b.kind === 'work')
    expect(work.map(b => [b.exerciseId, b.part, b.parts])).toEqual([['a', 1, 3], ['b', 1, 2], ['a', 2, 3], ['b', 2, 2], ['a', 3, 3]])
    expect(total(work, 'a')).toBe(1500)
  })
  it('returns to new material twice, but not to material that is already known', () => {
    const work = buildSession([ex('new', 'x'), ex('known', 'y', { schedule: { step: 4, due: '2026-01-01' } })], defaultSettings, true).filter(b => b.kind === 'work')
    expect(work.map(b => b.exerciseId)).toEqual(['new', 'known', 'new'])
    expect(total(work, 'new')).toBe(300)
  })
  it('puts the focus category first and returns to it', () => {
    const known = { schedule: { step: 5, due: '2026-01-01' } }
    const list = [ex('a', 'x', known), ex('r', 'rhythm', known), ex('b', 'y', known)]
    expect(agenda(list, [], '2026-01-05', defaultSettings).items.map(e => e.id)).toEqual(['r', 'a', 'b'])
    expect(agenda(list, [], '2026-01-05', { ...defaultSettings, focusCategory: '' }).items[0].id).toBe('a')
    expect(buildSession(list, defaultSettings, true).filter(b => b.kind === 'work' && b.exerciseId === 'r')).toHaveLength(2)
  })
  it('warns about similar passages that are both new', () => {
    const [a, b, c] = [ex('a', 'x'), ex('b', 'x'), ex('c', 'x', { schedule: { step: 5, due: '2026-01-01' } })]
    expect(similarNew([a, b, c, ex('d', 'y')]).map(p => p.map(e => e.id))).toEqual([['a', 'b']])
  })
  it('does not call two whole pieces alike', () =>
    expect(similarNew(['p', 'q'].map(p => ex(wholeId(p), 'repertoire', { pieceId: p, subcategory: 'Whole piece' })))).toEqual([]))
  it('counts serial practice: a mistake erases the ticks of that spot only', () => {
    expect(serialMark([4, 2], 0, true)).toEqual([5, 2])
    expect(serialMark([4, 2], 0, false)).toEqual([0, 2])
    expect([serialNext([5, 2, 5], 1), serialNext([1, 2, 0], 2), serialNext([5, 5], 0)]).toEqual([1, 0, -1])
  })
  it('starts new material on days of its own, after today', () => {
    const fresh = (due: string) => ex(due, 'x', { schedule: { step: 0, due } }), rest = (d: string) => d === '2026-01-03'
    expect(quietDay([], '2026-01-01', () => false)).toBe('2026-01-02')
    expect(quietDay([fresh('2026-01-02')], '2026-01-01', rest)).toBe('2026-01-04')
    expect(quietDay([{ ...fresh('2026-01-02'), archived: true }], '2026-01-01', rest)).toBe('2026-01-02')
  })
  it('supplies exercises that can be saved as they are', () => {
    for (const e of readyMade) expect(exerciseSchema.safeParse(e).success, e.name).toBe(true)
    expect(new Set(readyMade.map(e => e.name)).size).toBe(readyMade.length)
  })
  it('drills a hard spot: half as many again as it took, at least five, and a mistake restarts the row', () => {
    const play = (marks: string) => [...marks].reduce((d, m) => drillMark(d, m === '+'), newDrill)
    expect([play('+'), play('----+'), play('---------+')].map(drillGoal)).toEqual([5, 5, 6])
    expect(drillGoal({ ...play('---------+'), further: true })).toBe(11)
    expect(play('--++-+')).toMatchObject({ tries: 6, first: 3, streak: 1 })
    expect([drillDone(play('++++')), drillDone(play('+++++')), drillDone(play('---------+++++')), drillDone(play('---------++++++'))]).toEqual([false, true, false, true])
    expect(play('++-').before).toMatchObject({ tries: 2, streak: 2 })
    expect(play('++-').before?.before).toBeUndefined()
    expect(drillNote(play('--+++'))).toBe('Hard-spot drill: first correct on try 3, ended with 3 in a row (5 tries).')
  })
  it('turns a hard part into a passage of the piece, and reuses one that exists', () => {
    const whole = ex(wholeId('p'), 'repertoire', { name: 'Blackbird', pieceId: 'p', subcategory: 'Whole piece', bpm: 80 })
    const pieces = [{ id: 'p', name: 'Blackbird', artist: '', notes: '', links: [], archived: false }]
    const categories = [{ id: 'repertoire', name: 'Repertoire', color: '#000000', subcategories: ['Songs', 'Passages'], position: 0, archived: false }]
    const make = (exercises: Exercise[], parent: Exercise, part: string) => hardPart({ exercises, pieces, categories }, parent, part)
    expect(make([whole], whole, ' bars 12–16 ')).toEqual({ existing: undefined, input: { name: 'Blackbird: bars 12–16', category: 'repertoire', subcategory: 'Passages', pieceId: 'p', minutes: 5, bpm: 80, mode: 'spaced' } })
    const intro = ex('i', 'repertoire', { name: 'Intro', pieceId: 'p' }), loose = ex('l', 'technique', { name: 'Chord changes' })
    expect(make([whole, intro], whole, 'intro').existing).toBe(intro)
    expect(make([whole, intro], intro, 'bar 2').input.name).toBe('Blackbird: bar 2')
    expect(make([whole, intro, loose], loose, 'Intro')).toMatchObject({ existing: undefined, input: { name: 'Chord changes: Intro', pieceId: undefined } })
  })
  it('puts a long break after about 25 minutes, and never ends on a break', () => {
    const s = buildSession(['a', 'b', 'c', 'd', 'e', 'f'].map(x => ex(x, x, { schedule: { step: 4, due: '2026-01-01' } })), defaultSettings, true)
    expect(s.findIndex(b => b.kind === 'break' && b.long)).toBe(9)
    expect(s.at(-1)!.kind).toBe('work')
  })
})
