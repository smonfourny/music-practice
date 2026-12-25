// Guided and serial practice. The session lives in this browser until it ends; what was practised is saved to the account.
import { useEffect, useRef, useState } from 'react'
import { Pause, Play, SkipForward, X } from 'lucide-react'
import { agenda, buildSession, canVary, inRotation, SERIAL_GOAL, serialMark, serialNext, variations, type Block, type Exercise, type Rating } from '../shared/domain'
import { ChordStrip } from './chords'
import { metronome } from './metronome'
import { MiniMetronome } from './metronome-view'
import { go, newId, useStore, useToday } from './store'
import { ConfirmButton, Dot, minutesText, number, PageHead, Panel, plural, RatingPicker, ratingLabel, text, useSubmit } from './ui'

type Session = {
  user: string; blocks: Block[]; index: number
  /** Seconds spent in the current block before `since`, the time when the clock last started, or null when it is paused. */
  spent: number; since: number | null
  practised: Record<string, number>; first: Record<string, Rating>; logged: string[]
  /** The exercise whose last block has ended and that waits for its assessment. */
  assessing: string | null
}
const KEY = 'practice-room-session'
export function loadSession(user: string): Session | null {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null; return s?.user === user && s.index < s.blocks.length ? s : null } catch { return null }
}
const store = (s: Session | null) => { try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY) } catch { /* The session still works, but does not survive a reload. */ } }
export const clearSession = () => store(null)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function SessionPage() {
  const { data } = useStore()
  const [session, setSession] = useState(() => loadSession(data.user.email))
  const update = (s: Session | null) => { store(s); setSession(s) }
  return session ? <Running session={session} update={update} /> : <Setup start={blocks => update({ user: data.user.email, blocks, index: 0, spent: 0, since: Date.now(), practised: {}, first: {}, logged: [], assessing: null })} />
}

function Setup({ start }: { start: (b: Block[]) => void }) {
  const { data } = useStore(), today = useToday()
  const { items, done } = agenda(inRotation(data.exercises, data.pieces), data.logs, today, data.settings, data.days.find(d => d.date === today))
  const [interleaved, setInterleaved] = useState(true), [off, setOff] = useState<string[]>([])
  const left = items.filter(e => !done.has(e.id)), chosen = left.filter(e => !off.includes(e.id)), blocks = buildSession(chosen, data.settings, interleaved)
  const seconds = blocks.reduce((n, b) => n + b.seconds, 0)
  if (!left.length) return <><PageHead title="Timed session" /><Panel><p className="empty">Nothing is left for today. Add an exercise on the Today page to practice more.</p></Panel><a className="secondary" href="#/today">Back to Today</a></>
  return <><PageHead title="Timed session" sub="Choose what to include, then put the screen where you can see it. A sound tells you when to change, and the next exercise shows ahead of time." />
    <Panel title="Include">{left.map(e => <label className="simple-row checkbox-row" key={e.id}><input type="checkbox" checked={!off.includes(e.id)} onChange={() => setOff(o => (o.includes(e.id) ? o.filter(x => x !== e.id) : [...o, e.id]))} /><span className="grow">{e.name}</span><span className="muted">{e.minutes ?? 5} min</span></label>)}</Panel>
    <Panel title="Order"><div className="choices">
      <label className="choice"><input type="radio" name="order" checked={interleaved} onChange={() => setInterleaved(true)} /><span><strong>Interleaved</strong><br />Short blocks that rotate. You return to each exercise after contrasting work. It feels harder and tends to last better.</span></label>
      <label className="choice"><input type="radio" name="order" checked={!interleaved} onChange={() => setInterleaved(false)} /><span><strong>Fewer changes</strong><br />Each exercise in a single block. Easier to follow, and useful for a first encounter.</span></label>
    </div></Panel>
    {!!blocks.length && <Panel title="Plan" sub={`${minutesText(Math.round(seconds / 60))} with breaks, ${plural(blocks.filter(b => b.kind === 'work').length - 1, 'change')}`}><ol className="plan">{blocks.map((b, i) => <li key={i} className={b.kind === 'break' ? (b.long ? 'long-break' : 'micro') : ''}>
      <span>{b.kind === 'break' ? (b.long ? 'Break' : 'Short pause') : data.exercises.find(e => e.id === b.exerciseId)?.name}{b.kind === 'work' && b.parts > 1 && <small> {b.part} of {b.parts}</small>}</span><span className="muted">{clock(b.seconds)}</span></li>)}</ol></Panel>}
    <button className="primary full big" disabled={!blocks.length} onClick={() => { void metronome.context(); start(blocks) }}>Start</button></>
}

function Running({ session: s, update }: { session: Session; update: (s: Session | null) => void }) {
  const { data, saveLog, say } = useStore(), today = useToday()
  const [, tick] = useState(0)
  const block = s.blocks[s.index], spent = Math.min(block.seconds, s.spent + (s.since ? (Date.now() - s.since) / 1000 : 0)), remaining = Math.ceil(block.seconds - spent)
  const exercise = (id: string) => data.exercises.find(e => e.id === id)
  const work = block.kind === 'work' ? exercise(block.exerciseId) : undefined
  const upcoming = s.blocks.slice(s.index + 1).find(b => b.kind === 'work')
  const unsaved = (x: Session) => Object.entries(x.practised).filter(([id, sec]) => sec >= 30 && !x.logged.includes(id))
  const tally = (): Record<string, number> => (block.kind === 'work' && !s.assessing ? { ...s.practised, [block.exerciseId]: (s.practised[block.exerciseId] ?? 0) + spent } : s.practised)

  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 250); return () => clearInterval(t) }, [])
  // Keeps a phone on a music stand from going dark.
  useEffect(() => {
    let lock: WakeLockSentinel | undefined, gone = false
    const ask = () => { if (!document.hidden) navigator.wakeLock?.request('screen').then(l => { if (gone) void l.release(); else lock = l }).catch(() => {}) }
    ask(); document.addEventListener('visibilitychange', ask)
    return () => { gone = true; document.removeEventListener('visibilitychange', ask); void lock?.release() }
  }, [])

  const moveTo = (next: Session, index: number) => {
    if (index >= next.blocks.length) { update(null); metronome.stop(); say('Session finished. Well done.'); go('today') } else update({ ...next, index, spent: 0, since: Date.now(), assessing: null })
  }
  const endBlock = () => {
    const practised = tally()
    metronome.stop()
    if (block.kind === 'work' && block.part === block.parts && work) { update({ ...s, practised, spent, since: null, assessing: block.exerciseId }) } else moveTo({ ...s, practised }, s.index + 1)
  }
  const ended = useRef(-1)
  useEffect(() => {
    if (remaining > 0 || s.assessing || ended.current === s.index) return
    ended.current = s.index
    void metronome.cue(block.kind === 'break' ? 'go' : 'rest').catch(() => {})
    endBlock()
  })
  const soon = !s.assessing && remaining <= 10 && remaining > 0, warned = useRef(-1)
  useEffect(() => {
    if (!soon || !s.since || block.kind === 'break' || warned.current === s.index) return
    warned.current = s.index
    void metronome.cue('soon').catch(() => {})
  })
  const toggle = () => update(s.since ? { ...s, spent, since: null } : { ...s, since: Date.now() })
  // Space, and the keys that Bluetooth page-turner pedals send, work without putting the guitar down.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (s.assessing || e.repeat || (e.target instanceof Element && e.target.closest('input, textarea, select, button, a, dialog'))) return
      if (e.key === ' ') toggle(); else if (e.key === 'PageDown' || e.key === 'ArrowRight') endBlock(); else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const next = upcoming?.kind === 'work' ? exercise(upcoming.exerciseId) : undefined
  /** Leaves an exercise out of the rest of the session, together with the pauses that followed its blocks. */
  const drop = (id: string) => {
    const practised = tally(), rest: Block[] = []
    for (const b of s.blocks.slice(s.index + 1)) {
      const last = rest.at(-1)
      if (b.kind === 'work') { if (b.exerciseId !== id) rest.push(b) }
      else if (last?.kind === 'work') rest.push(b)
      else if (last && b.long) rest[rest.length - 1] = b
    }
    while (rest.at(-1)?.kind === 'break') rest.pop()
    moveTo({ ...s, practised, blocks: [...s.blocks.slice(0, s.index + 1), ...rest] }, s.index + 1)
  }
  const saveEntry = (id: string, seconds: number, extra: { rating?: Rating; bpm?: number; nextFocus?: string; notes?: string } = {}) => {
    const e = exercise(id)!
    return saveLog(newId(), { exerciseId: id, pieceId: e.pieceId, category: e.category, name: e.name, date: today, minutes: Math.max(1, Math.round(seconds / 60)), bpm: extra.bpm ?? e.bpm, startRating: s.first[id], affectsSchedule: true, ...extra })
  }
  const stop = async () => {
    let state = { ...s, practised: tally() }
    for (const [id, sec] of unsaved(state)) if (exercise(id)) { if (!(await saveEntry(id, sec))) return update({ ...state, spent, since: null }); state = { ...state, logged: [...state.logged, id] } }
    metronome.stop(); update(null); go('today')
  }
  const assessed = s.assessing ? exercise(s.assessing) : undefined
  const paused = !s.since && !s.assessing
  return <div className="session">
    <div className="session-top"><span className="muted">Block {s.index + 1} of {s.blocks.length}</span><ConfirmButton className="subtle flush" confirm={unsaved({ ...s, practised: tally() }).length ? 'Save the time and end?' : 'End now?'} onConfirm={stop}><X size={16} /> End session</ConfirmButton></div>
    <progress value={s.index + (s.assessing ? 1 : spent / block.seconds)} max={s.blocks.length} aria-label="Session progress" />
    {assessed ? <Assess key={assessed.id + s.index} exercise={assessed} first={s.first[assessed.id]} save={async v => {
      if (await saveEntry(assessed.id, s.practised[assessed.id] ?? 60, v)) moveTo({ ...s, logged: [...s.logged, assessed.id] }, s.index + 1)
    }} /> : <Panel>
      <div className={block.kind === 'break' ? 'session-main break-screen' : 'session-main'}>
        {block.kind === 'break' ? <><div className="eyebrow">{block.long ? 'Break' : 'Short pause'}</div><h1>{block.long ? 'Put the guitar down' : 'Let go for a moment'}</h1>
          <p>{block.long ? 'Stand up, move, look away from the screen.' : 'Hands still. Your brain replays what you just did.'}</p></>
          : <><div className="eyebrow">{block.parts > 1 ? `Visit ${block.part} of ${block.parts}` : 'Practice'}</div><h1>{work?.name ?? 'Removed exercise'}</h1>
            <p className="detail center"><Dot category={data.categories.find(c => c.id === work?.category)} />{work?.subcategory}</p>{work?.objective && <p>{work.objective}</p>}{work?.strategy && <p><strong>Strategy:</strong> {work.strategy}</p>}</>}
        <div className="countdown" role="timer" aria-label={`${Math.ceil(remaining / 60)} minutes left`}>{clock(Math.max(0, remaining))}</div>
        <p className={soon ? 'next-up soon' : 'next-up'} aria-live="polite">{next ? <>{soon ? 'Get ready' : 'Up next'}: <strong>{next.name}</strong>{next.bpm ? ` at ${next.bpm} BPM` : ''}{block.kind === 'break' && next.objective && <><br />{next.objective}</>}</> : 'Last one. Then you are done.'}</p>
        <div className="actions center"><button className="primary big" onClick={toggle}>{paused ? <><Play size={18} /> Resume</> : <><Pause size={18} /> Pause</>}</button>
          <button className="secondary big" onClick={endBlock}><SkipForward size={18} /> {block.kind === 'break' ? 'Skip the break' : block.part === block.parts ? 'Done' : 'Next block'}</button></div>
        <p className="hint hide-small">Space pauses. The right arrow, or a page-turner pedal, moves on.</p>
      </div>
      {work && block.kind === 'work' && <div className="session-tools">
        {block.part === 1 && !!work.schedule.lastPractice && <RatingPicker label="Play it once, cold. How was that first try?" value={s.first[work.id]} onChange={r => { const first = { ...s.first }; if (r) first[work.id] = r; else delete first[work.id]; update({ ...s, first }) }} />}
        {canVary(work) && <p className="hint"><strong>Vary it:</strong> {variations[(s.index + work.name.length) % variations.length]}</p>}
        <ChordStrip refs={work.chords} />
        <Microbreaks key={s.index} />
        <MiniMetronome bpm={work.bpm} />
        <button className="subtle flush" onClick={() => drop(work.id)}>Leave this exercise out</button>
      </div>}
      {!work && block.kind === 'work' && <button className="secondary full" onClick={() => drop(block.exerciseId)}>Continue</button>}
    </Panel>}
  </div>
}

function Assess({ exercise: e, first, save }: { exercise: Exercise; first?: Rating; save: (v: { rating?: Rating; bpm?: number; nextFocus: string; notes: string }) => Promise<void> }) {
  const [rating, setRating] = useState<Rating>()
  const form = useSubmit(f => save({ rating, bpm: number(f, 'bpm'), nextFocus: text(f, 'nextFocus'), notes: text(f, 'notes') }))
  return <Panel title={e.name} sub="How did it end up?"><form className="pad" onSubmit={form.onSubmit}>
    <RatingPicker label="By the end" value={rating} onChange={setRating} />
    {first && e.mode === 'spaced' && e.schedule.step > 0 && <p className="hint">Your first try ({ratingLabel[first].toLowerCase()}) decides when this comes back, because it shows what lasted since the previous session.</p>}
    <div className="form-row"><label>Working BPM<input name="bpm" type="number" inputMode="numeric" min="20" max="400" defaultValue={e.bpm} /></label></div>
    <label>What to work on next time<textarea name="nextFocus" rows={2} maxLength={4000} /></label>
    <label>Notes<textarea name="notes" rows={2} maxLength={4000} /></label>
    <button className="primary full big" disabled={form.busy}>{rating || first ? 'Save and continue' : 'Save without a rating'}</button>
    {!rating && !first && e.mode === 'spaced' && <p className="hint">Without a rating, this comes back tomorrow at the same stage.</p>}
  </form></Panel>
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
