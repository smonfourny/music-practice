// Guided and serial practice. The session lives in this browser until it ends; what was practised is saved to the account.
import { useEffect, useRef, useState } from 'react'
import { Flag, Pause, Play, Plus, SkipForward, X } from 'lucide-react'
import { agenda, buildSession, canVary, DEFAULT_MINUTES, drillDone, drillMark, drillNote, hardPart, inRotation, localDate, newDrill, plusDays, ratings, SERIAL_GOAL, serialMark, serialNext, variations, type Block, type Drill, type Exercise, type Rating } from '../shared/domain'
import { ChordStrip, LearningChords } from './chords'
import { applyDrill, metronome, useMetronome } from './metronome'
import { MiniMetronome, runExercise, runKey, runLetter, Runner, Steps } from './metronome-view'
import { go, useStore, useToday } from './store'
import { scaleKey, scaleLetter } from './scale-keys'
import { ExerciseScale } from './scales'
import { DrillView } from './spot'
import { ConfirmButton, Dot, minutesText, number, PageHead, Panel, plural, RatingPicker, text, useAwake, useKeys, useSubmit } from './ui'

type Session = {
  user: string; started: number; blocks: Block[]; index: number
  /** Seconds spent in the current block before `since`, the time when the clock last started, or null when it is paused. */
  spent: number; since: number | null
  /** Hold the clock before every exercise until the player is ready. */
  hold: boolean
  /** The clock is being held now: time to change sheets. */
  waiting: boolean
  /** Start the metronome with every exercise that has a tempo. */
  click: boolean
  /** Playing is over. What is left is to rate it. */
  reviewing: boolean
  practised: Record<string, number>; first: Record<string, Rating>; end: Record<string, Rating>; logged: string[]
  /** The hard-spot drill that is running now, and what earlier ones gave, by exercise. */
  drill?: Drill; drilled: Record<string, string[]>
  /** Hard spots marked while playing, then their names, by exercise. */
  marks: Record<string, number>; parts: Record<string, string[]>
  /** Saved hard parts, to drill after the session. */
  spots: string[]
}
const KEY = 'practice-room-session', PREFS = 'practice-room-session-options'
export function loadSession(user: string): Session | null {
  try {
    const found = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Session & { assessing?: string | null }) | null
    if (found?.user !== user) return null
    // Sessions that began before ratings moved to the end lack the newer fields.
    const { assessing, ...s } = { ...{ started: Date.now(), hold: true, waiting: false, click: false, reviewing: false, end: {}, drilled: {}, marks: {}, parts: {}, spots: [] }, ...found }
    if (assessing) Object.assign(s, { index: s.index + 1, spent: 0, since: null, waiting: true })
    if (s.index >= s.blocks.length) s.reviewing = true
    return s
  } catch { return null }
}
const store = (s: Session | null) => { try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY) } catch { /* The session still works, but does not survive a reload. */ } }
export const clearSession = () => store(null)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
/** What was played for long enough to log, or has a hard spot to name, and is not saved yet. */
const unsaved = (s: Session) => Object.entries(s.practised).filter(([id, sec]) => (sec >= 30 || s.marks[id]) && !s.logged.includes(id))

export function SessionPage() {
  const { data } = useStore()
  const [session, setSession] = useState(() => loadSession(data.user.email))
  const update = (s: Session | null) => { store(s); setSession(s) }
  if (!session) return <Setup start={update} />
  return session.reviewing ? <Review session={session} update={update} /> : <Running session={session} update={update} />
}

type Options = { interleaved: boolean; hold: boolean; click: boolean }
function savedOptions(): Options {
  const defaults = { interleaved: true, hold: true, click: false }
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') } } catch { return defaults }
}

function Setup({ start }: { start: (s: Session) => void }) {
  const { data } = useStore(), today = useToday()
  const { items, done } = agenda(inRotation(data.exercises, data.pieces), data.logs, today, data.settings, data.days.find(d => d.date === today))
  const [options, setOptions] = useState(savedOptions), [off, setOff] = useState<string[]>([])
  const set = (change: Partial<Options>) => { const next = { ...options, ...change }; setOptions(next); try { localStorage.setItem(PREFS, JSON.stringify(next)) } catch { /* Not remembered next time. */ } }
  const left = items.filter(e => !done.has(e.id)), chosen = left.filter(e => !off.includes(e.id))
  // While the clock waits between exercises, the change itself is the short pause.
  const blocks = buildSession(chosen, options.hold ? { ...data.settings, microbreakSeconds: 0 } : data.settings, options.interleaved)
  const seconds = blocks.reduce((n, b) => n + b.seconds, 0)
  if (!left.length) return <><PageHead title="Timed session" /><Panel><p className="empty">Nothing is left for today. Add an exercise on the Today page to practice more.</p></Panel><a className="secondary" href="#/today">Back to Today</a></>
  const begin = () => {
    void metronome.context().catch(() => {}) // A click has to unlock sound, or the cues stay silent.
    start({ user: data.user.email, started: Date.now(), blocks, index: 0, spent: 0, since: options.hold ? null : Date.now(), hold: options.hold, waiting: options.hold, click: options.click, reviewing: false, practised: {}, first: {}, end: {}, logged: [], drilled: {}, marks: {}, parts: {}, spots: [] })
  }
  return <><PageHead title="Timed session" sub="Choose what to include, then put the screen where you can see it. You rate everything together at the end." />
    <button className="primary full big start-top" disabled={!blocks.length} onClick={begin}>Start</button>
    <Panel title="Include">{left.map(e => <label className="simple-row checkbox-row" key={e.id}><input type="checkbox" checked={!off.includes(e.id)} onChange={() => setOff(o => (o.includes(e.id) ? o.filter(x => x !== e.id) : [...o, e.id]))} /><span className="grow">{e.name}</span><span className="muted">{e.minutes ?? DEFAULT_MINUTES} min</span></label>)}</Panel>
    <Panel title="Between exercises"><div className="choices">
      <label className="choice"><input type="radio" name="hold" checked={options.hold} onChange={() => set({ hold: true })} /><span><strong>Wait for me</strong><br />The clock holds while you change sheets, until you press Next.</span></label>
      <label className="choice"><input type="radio" name="hold" checked={!options.hold} onChange={() => set({ hold: false })} /><span><strong>Keep going</strong><br />A short pause, then the next exercise starts by itself.</span></label>
      <label className="choice"><input type="checkbox" checked={options.click} onChange={e => set({ click: e.target.checked })} /><span><strong>Start the metronome for me</strong><br />It plays the tempo, or runs the exercise stage by stage when its steps say how.</span></label>
    </div></Panel>
    <Panel title="Order"><div className="choices">
      <label className="choice"><input type="radio" name="order" checked={options.interleaved} onChange={() => set({ interleaved: true })} /><span><strong>Interleaved</strong><br />Short blocks that rotate. You return to each exercise after contrasting work. It feels harder and tends to last better.</span></label>
      <label className="choice"><input type="radio" name="order" checked={!options.interleaved} onChange={() => set({ interleaved: false })} /><span><strong>Fewer changes</strong><br />Each exercise in a single block. Easier to follow, and useful for a first encounter.</span></label>
    </div></Panel>
    {!!blocks.length && <Panel title="Plan" sub={`${minutesText(Math.round(seconds / 60))}${options.hold ? ' plus the time you take between' : ' with breaks'}, ${plural(blocks.filter(b => b.kind === 'work').length - 1, 'change')}`}><ol className="plan">{blocks.map((b, i) => <li key={i} className={b.kind === 'break' ? (b.long ? 'long-break' : 'micro') : ''}>
      <span>{b.kind === 'break' ? (b.long ? 'Break' : 'Short pause') : data.exercises.find(e => e.id === b.exerciseId)?.name}{b.kind === 'work' && b.parts > 1 && <small> {b.part} of {b.parts}</small>}</span><span className="muted">{clock(b.seconds)}</span></li>)}</ol></Panel>}</>
}

const HowTo = ({ exercise: e }: { exercise: Exercise }) => <details className="learning" open><summary>How to practice it</summary><Steps exercise={e} /></details>

/** A drill may run past the end of its block, but a forgotten screen should not log an hour. */
const DRILL_OVERTIME = 600

function Running({ session: s, update }: { session: Session; update: (s: Session | null) => void }) {
  const { data } = useStore()
  const [, tick] = useState(0)
  const block = s.blocks[s.index], spent = Math.min(block.seconds + (s.drill ? DRILL_OVERTIME : 0), s.spent + (s.since ? (Date.now() - s.since) / 1000 : 0)), remaining = Math.ceil(block.seconds - spent)
  const exercise = (id: string) => data.exercises.find(e => e.id === id)
  const work = block.kind === 'work' ? exercise(block.exerciseId) : undefined
  const after = s.blocks.slice(s.index + 1).find(b => b.kind === 'work'), next = after?.kind === 'work' ? exercise(after.exerciseId) : undefined
  const tally = (): Record<string, number> => (block.kind === 'work' ? { ...s.practised, [block.exerciseId]: (s.practised[block.exerciseId] ?? 0) + spent } : s.practised)

  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 250); return () => clearInterval(t) }, [])
  useAwake()

  const { run } = useMetronome()
  /** The stage that a pause interrupted, to go on from there. */
  const paused = useRef<number | null>(null)
  const click = (b: Block, stage: number | null = null, plain = !!s.drill) => {
    const e = b.kind === 'work' ? exercise(b.exerciseId) : undefined
    if (!e || (!s.click && stage === null) || (e.steps && !plain && runExercise(e, stage ?? 0))) return
    if (s.click && e.bpm) { metronome.configure({ bpm: e.bpm }); void metronome.start().catch(() => {}) }
  }
  /** Stops the click, and takes back a pattern that belonged to this exercise's steps. */
  const quiet = () => { metronome.stop(); if (work?.steps) metronome.configure(applyDrill(metronome.state.config, {})) }
  const finish = (state: Session) => { quiet(); update(unsaved(state).length ? { ...state, since: null, waiting: false, reviewing: true } : null); if (!unsaved(state).length) go('today') }
  const moveTo = (state: Session, index: number, ready = false) => {
    quiet(); paused.current = null
    const b = state.blocks[index]
    if (!b) return finish({ ...state, index })
    const waiting = s.hold && b.kind === 'work' && !ready
    update({ ...state, index, spent: 0, since: waiting ? null : Date.now(), waiting })
    if (!waiting) click(b)
  }
  /** `ready` skips the wait: the player asked for the next exercise, so it can start at once. */
  const endBlock = (ready = false) => moveTo({ ...settled(), practised: tally() }, s.index + 1, ready)
  /** The session with a running drill closed and its result kept. */
  const settled = (): Session => (s.drill && work ? { ...s, drill: undefined, drilled: s.drill.tries ? { ...s.drilled, [work.id]: [...(s.drilled[work.id] ?? []), drillNote(s.drill)] } : s.drilled } : s)
  const endDrill = () => (remaining <= 0 ? endBlock() : update({ ...settled(), spent, since: s.since && Date.now() }))
  const setDrill = (drill: Drill) => {
    if (s.drill && drillDone(drill) && !drillDone(s.drill)) void metronome.cue('go').catch(() => {})
    if (!s.since) click(block, null, true) // Playing again ends a pause.
    update({ ...s, drill, since: s.since ?? Date.now() })
  }
  const flag = () => { if (work) update({ ...s, marks: { ...s.marks, [work.id]: (s.marks[work.id] ?? 0) + 1 } }) }
  const begin = () => { update({ ...s, waiting: false, since: Date.now() }); click(block) }
  const toggle = () => { if (s.since) { paused.current = metronome.state.run?.index ?? null; metronome.stop(); update({ ...s, spent, since: null }) } else { update({ ...s, since: Date.now() }); click(block, paused.current); paused.current = null } }
  const forward = () => (s.waiting ? begin() : endBlock(block.kind === 'break'))
  const rate = (r?: Rating) => { if (!work) return; const first = { ...s.first }; if (r) first[work.id] = r; else delete first[work.id]; update({ ...s, first }) }
  const asksFirst = !!work && block.kind === 'work' && block.part === 1 && !!work.schedule.lastPractice

  const ended = useRef(-1), warned = useRef(-1), soon = !s.waiting && !s.drill && remaining <= 10 && remaining > 0
  useEffect(() => {
    if (s.waiting || s.drill || remaining > 0 || ended.current === s.index) return
    ended.current = s.index
    void metronome.cue(block.kind === 'break' ? 'go' : 'rest').catch(() => {})
    endBlock()
  })
  useEffect(() => {
    if (!soon || !s.since || block.kind === 'break' || warned.current === s.index) return
    warned.current = s.index
    void metronome.cue('soon').catch(() => {})
  })
  useKeys({
    forward: () => { if (!s.drill) { if (!s.waiting && scaleKey(1)) return; if (!runKey(1)) forward() } else if (drillDone(s.drill)) endDrill(); else setDrill(drillMark(s.drill, true)) },
    back: () => { if (s.waiting) return; if (!s.drill) { if (scaleKey(-1)) return; if (!runKey(-1)) toggle() } else if (!drillDone(s.drill)) setDrill(drillMark(s.drill, false)) },
    space: () => (s.waiting ? begin() : toggle()),
    other: key => {
      if (s.waiting || !work) return false
      if (runLetter(key) || scaleLetter(key)) return true
      if (key.toLowerCase() === 'h') flag()
      else if (asksFirst && /^[1-4]$/.test(key)) rate(ratings[Number(key) - 1])
      else return false
      return true
    },
  })
  /** Leaves an exercise out of the rest of the session, together with the pauses that followed its blocks. */
  const drop = (id: string) => {
    const practised = s.waiting ? s.practised : tally(), rest: Block[] = []
    for (const b of s.blocks.slice(s.index + 1)) {
      const last = rest.at(-1)
      if (b.kind === 'work') { if (b.exerciseId !== id) rest.push(b) }
      else if (last?.kind === 'work') rest.push(b)
      else if (last && b.long) rest[rest.length - 1] = b
    }
    while (rest.at(-1)?.kind === 'break') rest.pop()
    moveTo({ ...settled(), practised, blocks: [...s.blocks.slice(0, s.index + 1), ...rest] }, s.index + 1)
  }
  const number = s.blocks.slice(0, s.index + 1).filter(b => b.kind === 'work').length, count = s.blocks.filter(b => b.kind === 'work').length
  const dot = <Dot category={data.categories.find(c => c.id === work?.category)} />
  return <div className="session">
    <div className="session-top"><span className="muted">{block.kind === 'break' ? 'Break' : `${number} of ${count}`}</span><ConfirmButton className="subtle flush" confirm={unsaved({ ...s, practised: s.waiting ? s.practised : tally() }).length ? 'Stop and rate what you played?' : 'End now?'} onConfirm={() => finish({ ...settled(), practised: s.waiting ? s.practised : tally() })}><X size={16} /> End session</ConfirmButton></div>
    <progress value={s.index + Math.min(1, spent / block.seconds)} max={s.blocks.length} aria-label="Session progress" />
    {s.waiting && block.kind === 'work' ? <Panel><div className="session-main" aria-live="polite">
      <div className="eyebrow">{number === 1 ? 'First up' : 'Change sheets. Next up'}</div><h1 className="huge">{work?.name ?? 'Removed exercise'}</h1>
      <p className="detail center">{dot}{[work?.subcategory, work?.bpm && `${work.bpm} BPM`, clock(block.seconds), block.parts > 1 && `turn ${block.part} of ${block.parts}`].filter(Boolean).join(' · ')}</p>
      {work?.objective && <p>{work.objective}</p>}
      <button className="primary next-button" onClick={begin}><Play size={30} /> {number === 1 ? 'Begin' : 'Next'}</button>
      <p className="hint">The clock is stopped. Press Space, the right arrow or a page-turner pedal when you are ready.</p>
      {next && <p className="hint">After this: {next.name}</p>}
    </div><div className="session-tools">{work?.steps && <HowTo exercise={work} />}<ChordStrip refs={work?.chords ?? []} /><button className="subtle flush" onClick={() => drop(block.exerciseId)}>Leave this exercise out</button></div></Panel>
    : s.drill && work ? <Panel><DrillView name={work.name} drill={s.drill} onChange={setDrill} onDone={endDrill} />
      <div className="session-tools"><p className="hint center">{remaining > 0 ? `${clock(remaining)} left for this exercise` : 'The time is up. Finish the drill, then the session goes on.'}</p>
        <div className="actions center"><button className="secondary" onClick={toggle}>{s.since ? <><Pause size={16} /> Pause</> : <><Play size={16} /> Resume</>}</button><button className="subtle flush" onClick={endDrill}>Stop the drill</button></div>
        <ChordStrip refs={work.chords} /><LearningChords exercise={work} /><MiniMetronome bpm={work.bpm} /></div></Panel>
    : <Panel>
      <div className={block.kind === 'break' ? 'session-main break-screen' : 'session-main'}>
        {block.kind === 'break' ? <><div className="eyebrow">{block.long ? 'Break' : 'Short pause'}</div><h1>{block.long ? 'Put the guitar down' : 'Let go for a moment'}</h1>
          <p>{block.long ? 'Stand up, move, look away from the screen.' : 'Hands still. Your brain replays what you just did.'}</p></>
          : <><div className="eyebrow">{block.parts > 1 ? `Turn ${block.part} of ${block.parts}` : 'Practice'}</div><h1>{work?.name ?? 'Removed exercise'}</h1>
            <p className="detail center">{dot}{work?.subcategory}</p>{work?.objective && <p>{work.objective}</p>}{work?.strategy && <p><strong>Strategy:</strong> {work.strategy}</p>}</>}
        {work?.steps && block.kind === 'work' && <Runner key={work.id} exercise={work} />}
        {work && block.kind === 'work' && <ExerciseScale key={'scale' + work.id} exercise={work} />}
        <div className="countdown" role="timer" aria-label={`${Math.ceil(remaining / 60)} minutes left`}>{clock(Math.max(0, remaining))}</div>
        <p className={soon ? 'next-up soon' : 'next-up'} aria-live="polite">{next ? <>{soon ? 'Get ready' : 'Up next'}: <strong>{next.name}</strong>{next.bpm ? ` at ${next.bpm} BPM` : ''}{block.kind === 'break' && next.objective && <><br />{next.objective}</>}</> : 'Last one. Then you rate the session.'}</p>
        <button className="primary next-button" onClick={forward}><SkipForward size={26} /> {run ? 'Next exercise' : 'Next'}</button>
        <div className="actions center"><button className="secondary big" onClick={toggle}>{s.since ? <><Pause size={18} /> Pause</> : <><Play size={18} /> Resume</>}</button>
          {work && <button className="secondary big" onClick={flag}><Flag size={18} /> Mark hard spot{s.marks[work.id] ? ` (${s.marks[work.id]})` : ''}</button>}</div>
        <p className="hint hide-small">{run ? 'While the metronome runs the exercise, the right arrow or pedal goes to the next stage and the left one goes back. R repeats, S stays, Space pauses.' : <>Space pauses. The right arrow or a page-turner pedal goes on; the left one pauses. H marks a hard spot, to name at the end.</>}</p>
      </div>
      {work && block.kind === 'work' && <div className="session-tools">
        {work.steps && <HowTo exercise={work} />}
        {asksFirst && <><RatingPicker label="Play it once, cold. How was that first try?" value={s.first[work.id]} onChange={rate} /><p className="hint hide-small">Or press 1 to 4. You can also fill it in at the end.</p></>}
        {canVary(work) && <p className="hint"><strong>Vary it:</strong> {variations[(s.index + work.name.length) % variations.length]}</p>}
        <ChordStrip refs={work.chords} />
        <LearningChords key={work.id} exercise={work} />
        <div className="drill"><div><strong>Drill a hard spot</strong><p>Count the tries until it is right, then lock it in with correct ones in a row.</p></div><button className="secondary small" onClick={() => { if (run) metronome.stop(); setDrill(newDrill) }}>Start drill</button></div>
        <Microbreaks key={s.index} />
        <MiniMetronome bpm={work.bpm} />
        <button className="subtle flush" onClick={() => drop(work.id)}>Leave this exercise out</button>
      </div>}
    </Panel>}
  </div>
}

/** One screen for all the ratings, so that nothing interrupts the playing. */
function Review({ session: s, update }: { session: Session; update: (s: Session | null) => void }) {
  const { data, saveLog, saveExercise, say } = useStore(), today = useToday()
  const drillNow = useRef(false)
  const list = unsaved(s).flatMap(([id, seconds]) => { const e = data.exercises.find(x => x.id === id); return e ? [{ e, seconds }] : [] })
  const form = useSubmit(async f => {
    let state = s
    for (const { e, seconds } of list) {
      const spots: string[] = []
      for (const [i, part] of parts(e.id).entries()) {
        if (!part.trim()) continue
        const { existing, input } = hardPart(data, e, part), id = existing?.id ?? `${s.started.toString(36)}_${i}_${e.id}`.slice(0, 64)
        // One that is left for later starts tomorrow, not on a day that is already done.
        if (!existing && !(await saveExercise(id, { ...input, startDue: drillNow.current ? today : plusDays(today, 1) }))) return
        spots.push(id)
      }
      // The id depends only on the session, so trying again after a lost connection cannot log anything twice.
      const saved = await saveLog(`${s.started.toString(36)}_${e.id}`.slice(0, 64), {
        exerciseId: e.id, pieceId: e.pieceId, category: e.category, name: e.name, date: localDate(new Date(s.started)), minutes: Math.max(1, Math.round(seconds / 60)), affectsSchedule: true,
        bpm: number(f, 'bpm ' + e.id), startRating: s.first[e.id], rating: s.end[e.id], nextFocus: text(f, 'next ' + e.id), notes: text(f, 'notes ' + e.id),
      })
      if (!saved) return
      state = { ...state, logged: [...state.logged, e.id], spots: [...new Set([...state.spots, ...spots])] }
      store(state)
    }
    update(null); say('Session saved. Well done.'); go(drillNow.current && state.spots.length ? 'spot/' + state.spots.join(',') : 'today')
  })
  const parts = (id: string) => s.parts[id] ?? Array<string>(s.marks[id] ?? 0).fill('')
  const setParts = (id: string, next: string[]) => update({ ...s, parts: { ...s.parts, [id]: next } })
  const named = s.spots.length > 0 || list.some(({ e }) => parts(e.id).some(p => p.trim()))
  const pick = (kind: 'first' | 'end', id: string, r?: Rating) => { const next = { ...s[kind] }; if (r) next[id] = r; else delete next[id]; update({ ...s, [kind]: next }) }
  return <div className="session"><PageHead title="How did it go?" sub={`${minutesText(Math.round(list.reduce((n, x) => n + x.seconds, 0) / 60))} of practice. Your ratings decide when each exercise comes back.`} />
    <form onSubmit={form.onSubmit}>
      {list.map(({ e, seconds }) => <Panel key={e.id} title={e.name} side={<span className="muted">{minutesText(Math.max(1, Math.round(seconds / 60)))}</span>}><div className="pad">
        {!!e.schedule.lastPractice && <RatingPicker label="First try, cold" value={s.first[e.id]} onChange={r => pick('first', e.id, r)} />}
        <RatingPicker label="By the end" value={s.end[e.id]} onChange={r => pick('end', e.id, r)} />
        <div className="hard-parts">{parts(e.id).map((part, i) => <label key={i}>Hard part {parts(e.id).length > 1 ? i + 1 : ''}<input maxLength={100} value={part} onChange={x => setParts(e.id, parts(e.id).map((p, k) => (k === i ? x.target.value : p)))} onKeyDown={x => { if (x.key === 'Enter') x.preventDefault() }} placeholder={e.pieceId ? 'e.g. bars 12–16' : 'e.g. the F chord change'} /></label>)}
          <button type="button" className="subtle flush" onClick={() => setParts(e.id, [...parts(e.id), ''])}><Plus size={15} /> {parts(e.id).length ? 'Add another' : 'Add a hard part'}</button></div>
        <details><summary>Tempo and notes</summary><label>Working BPM<input name={'bpm ' + e.id} type="number" inputMode="numeric" min="20" max="400" defaultValue={e.bpm} /></label>
          <label>What to work on next time<textarea name={'next ' + e.id} rows={2} maxLength={4000} /></label><label>Notes<textarea name={'notes ' + e.id} rows={2} maxLength={4000} defaultValue={s.drilled[e.id]?.join('\n')} /></label></details>
      </div></Panel>)}
      <p className="hint">Anything without a rating comes back tomorrow at the same stage. When there are two, the first try decides, because it shows what lasted.</p>
      {named && <><p className="hint">Each hard part is saved with a schedule of its own{list.some(({ e }) => e.pieceId) ? ', as a passage when it belongs to a piece' : ''}. Drill them now, or let them come back tomorrow.</p>
        <button className="primary full big" disabled={form.busy} onClick={() => { drillNow.current = true }}>Save and drill the hard parts</button></>}
      <button className={named ? 'secondary full big' : 'primary full big'} disabled={form.busy} onClick={() => { drillNow.current = false }}>{form.busy ? 'Saving…' : 'Save session'}</button>
      <div className="actions center"><ConfirmButton confirm="Throw this session away?" onConfirm={() => { update(null); go('today') }}>Discard</ConfirmButton></div>
    </form></div>
}

/** Gebrian's microbreak drill: three correct repetitions, ten seconds of rest, three more. An error starts it over. */
function Microbreaks() {
  const [n, setN] = useState(0), [restUntil, setRest] = useState(0), [, tick] = useState(0)
  const resting = restUntil > Date.now()
  useEffect(() => { if (!resting) return; const t = setTimeout(() => tick(x => x + 1), 250); return () => clearTimeout(t) })
  return <div className="drill"><div><strong>Microbreak drill</strong><p>{n >= 6 ? 'Done: six correct, with a rest in the middle.' : resting ? `Rest ${Math.ceil((restUntil - Date.now()) / 1000)} s` : n < 3 ? `Play it correctly 3 times, rest 10 s, then 3 more. ${n} of 3` : `Now 3 more. ${n - 3} of 3`}</p></div>
    <div className="actions">{n >= 6 ? <button className="secondary small" onClick={() => setN(0)}>Again</button> : <>
      <button className="secondary small" disabled={resting} onClick={() => { setN(n + 1); if (n === 2) setRest(Date.now() + 10_000) }}>Correct</button>
      <button className="secondary small" disabled={resting || !n} onClick={() => setN(0)}>Error</button></>}</div></div>
}

export function SerialPage() {
  const { data } = useStore()
  const [chosen, setChosen] = useState<string[]>([]), [ticks, setTicks] = useState<number[] | null>(null), [spot, setSpot] = useState(0)
  const active = inRotation(data.exercises, data.pieces), name = (id: string) => data.exercises.find(e => e.id === id)?.name
  if (!ticks) return <><PageHead title="Serial practice" sub="A test for spots you can already play. Perform each one once, in turn. A clean try earns a tick; a mistake erases that spot's ticks. Finish with five on each." />
    <Panel title="Choose 3 to 10 spots" sub="Five works well">{active.map(e => <label className="simple-row checkbox-row" key={e.id}><input type="checkbox" checked={chosen.includes(e.id)} disabled={!chosen.includes(e.id) && chosen.length >= 10} onChange={() => setChosen(c => (c.includes(e.id) ? c.filter(x => x !== e.id) : [...c, e.id]))} /><span className="grow">{e.name}</span></label>)}
      {active.length < 3 && <p className="empty">Add at least three exercises or passages first.</p>}</Panel>
    <button className="primary full big" disabled={chosen.length < 3} onClick={() => { setTicks(chosen.map(() => 0)); setSpot(0) }}>Start with {plural(chosen.length, 'spot')}</button></>
  const finished = spot < 0
  const mark = (clean: boolean) => { const t = serialMark(ticks, spot, clean); setTicks(t); setSpot(serialNext(t, spot)) }
  return <><PageHead title="Serial practice"><button className="subtle" onClick={() => setTicks(null)}>Stop</button></PageHead>
    <Panel><div className="session-main" aria-live="polite">{finished ? <><h1>Five ticks on every spot</h1><p>Log it from Today if you want it to count towards a schedule.</p></> : <><div className="eyebrow">Play it once, as in a performance</div><h1>{name(chosen[spot])}</h1>
      <div className="actions center"><button className="primary big" onClick={() => mark(true)}>Clean</button><button className="secondary big" onClick={() => mark(false)}>Not clean</button></div></>}</div></Panel>
    <Panel>{chosen.map((id, i) => <div className={'simple-row ' + (i === spot ? 'current' : '')} key={id}><span className="grow">{name(id)}</span><span className="ticks" role="img" aria-label={`${ticks[i]} of ${SERIAL_GOAL} ticks`}>{Array.from({ length: SERIAL_GOAL }, (_, k) => <i key={k} className={k < ticks[i] ? 'on' : ''} />)}</span></div>)}</Panel></>
}
