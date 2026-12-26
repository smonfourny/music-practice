import { useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, Check, ChevronRight, Clock3, Moon, Play, Plus, X } from 'lucide-react'
import { agenda, DEFAULT_MINUTES, inRotation, interleave, isWhole, phase, plusDays, ratings, isRestDay, nextPracticeDay, similarNew, starterExercises, type Exercise, type Rating } from '../shared/domain'
import { AddDialog, type AddView } from './add'
import { LogDialog } from './forms'
import { LessonCard } from './lessons'
import { drillOfTheDay, drills } from './metronome'
import { loadSession } from './session'
import { SkipNotice, SkippedOften, useSuspend } from './suspend'
import { go, logInput, newId, useStore, useToday } from './store'
import { Dialog, Dot, PageHead, Panel, plural, ratingLabel, relativeDay, showDate } from './ui'

export function Today() {
  const store = useStore(), { data, planDay, saveLog, saveExercise } = store, today = useToday()
  const plan = data.days.find(d => d.date === today)
  const active = inRotation(data.exercises, data.pieces)
  const { items, done, rest } = agenda(active, data.logs, today, data.settings, plan)
  const [logging, setLogging] = useState<Exercise | null>(null), [creating, setCreating] = useState<AddView | null>(null), [adding, setAdding] = useState(false), [busy, setBusy] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const left = items.filter(e => !done.has(e.id))
  const minutes = left.reduce((n, e) => n + (e.minutes ?? DEFAULT_MINUTES), 0)
  const onRest = (d: string) => isRestDay(d, data.settings, data.days.find(p => p.date === d))
  const resting = active.filter(e => e.mode === 'spaced' && e.schedule.due > today && !items.includes(e)).sort((a, b) => a.schedule.due.localeCompare(b.schedule.due))
  const addable = active.filter(e => !items.includes(e))
  const waiting = active.filter(e => !items.includes(e) && !plan?.skipped.includes(e.id) && (e.mode === 'routine' || (e.mode === 'spaced' && e.schedule.due <= today)))
  const similar = similarNew(left)
  const category = (id?: string) => data.categories.find(c => c.id === id)
  const session = loadSession(data.user.email)

  const place = (id: string, to: number) => {
    const order = items.map(e => e.id).filter(x => x !== id)
    order.splice(Math.max(0, to), 0, id)
    void planDay(today, { order })
  }
  const quick = async (e: Exercise) => {
    setBusy(e.id)
    await saveLog(newId(), { exerciseId: e.id, pieceId: e.pieceId, category: e.category, name: e.name, date: today, minutes: e.minutes, bpm: e.bpm, affectsSchedule: true })
    setBusy(null)
  }
  const rate = async (e: Exercise, rating: Rating) => {
    const log = data.logs.find(l => l.date === today && l.exerciseId === e.id)
    if (log) await saveLog(log.id, { ...logInput(log), rating, affectsSchedule: true })
  }

  const { countSkip, uncountSkip } = useSuspend(), [skipped, setSkipped] = useState<{ id: string; counted: boolean; added: boolean } | null>(null), skippedOne = data.exercises.find(e => e.id === skipped?.id)
  const skip = (e: Exercise) => {
    setSkipped({ id: e.id, counted: countSkip(e), added: !!plan?.added.includes(e.id) })
    void planDay(today, { skipped: [...(plan?.skipped ?? []), e.id], added: (plan?.added ?? []).filter(x => x !== e.id) })
  }
  const unskip = () => {
    if (!skipped || !skippedOne) return
    if (skipped.counted) uncountSkip(skippedOne)
    void planDay(today, { skipped: (plan?.skipped ?? []).filter(x => x !== skipped.id), ...(skipped.added && { added: [...(plan?.added ?? []), skipped.id] }) })
    setSkipped(null)
  }
  const add = (id: string) => void planDay(today, { added: [...(plan?.added ?? []), id], skipped: (plan?.skipped ?? []).filter(x => x !== id) })
  const dialogs = creating && <AddDialog start={creating} onClose={() => setCreating(null)} />

  if (!data.exercises.some(e => !e.archived)) return <>
    <PageHead title="Today" eyebrow={showDate(today, { weekday: 'long', month: 'long', day: 'numeric' })} sub="Add what you are working on, and Practice Room plans when to come back to it." />
    <Panel><div className="welcome">
      <h2>Your library is empty</h2><p>Add your own exercise, or start with six common ones that you can edit or archive later.</p>
      <div className="actions"><button className="primary" onClick={() => setCreating('menu')}><Plus size={17} /> Choose something to practice</button>
        <button className="secondary" disabled={busy === 'starter'} onClick={async () => {
          setBusy('starter')
          for (const e of starterExercises) if (data.categories.some(c => c.id === e.category)) await saveExercise(newId(), { ...e, startDue: today })
          setBusy(null)
        }}>Use the starter set</button></div>
    </div></Panel>
    <LessonCard />
    {dialogs}
  </>

  return <>
    <PageHead title={rest ? 'Rest day' : 'Today'} eyebrow={showDate(today, { weekday: 'long', month: 'long', day: 'numeric' })} sub={rest ? 'Rest is part of learning. Nothing is due, and nothing counts as missed.' : 'Start a timed session and just play: it counts down each exercise and tells you when to change.'}>
      {session ? <button className="primary" onClick={() => go('session')}>Resume session <ArrowRight size={17} /></button>
        : <button className="primary" disabled={!left.length} onClick={() => go('session')}><Play size={16} /> Start timed session</button>}
    </PageHead>
    <div className="metrics">
      <div className="metric"><span className="metric-label"><Check size={17} /> Practiced</span><strong>{done.size}<small> / {items.length}</small></strong><progress value={items.length ? done.size : 0} max={items.length || 1} aria-label="Practiced today" /></div>
      <div className="metric"><span className="metric-label"><Clock3 size={17} /> Left today</span><strong>{minutes}<small> min</small></strong><span className="muted">{minutes > 75 ? 'Over an hour: split it, with a long rest between.' : plural(left.length, 'exercise')}</span></div>
      <div className="metric"><span className="metric-label"><Moon size={17} /> Resting</span><strong>{resting.length}</strong><span className="muted">On planned days off</span></div>
    </div>
    <LessonCard />
    <Panel title="Today's practice" sub={plan?.order.length ? 'Your order' : 'Suggested order, alternating contrasting material'} side={plan?.order.length ?
      <button className="subtle flush" onClick={() => void planDay(today, { order: [] })}>Use suggested order</button> : left.length > 2 ?
      <button className="subtle flush" onClick={() => void planDay(today, { order: interleave([...items].sort(() => Math.random() - 0.5)).map(e => e.id) })}>Shuffle</button> : undefined}>
      {similar.length > 0 && !rest && <p className="notice"><strong>{similar[0][0].name}</strong> and <strong>{similar[0][1].name}</strong> are both new and alike, so they can blur together. Leave about six hours between them, or skip one today.</p>}
      {!items.length && <p className="empty">{rest ? 'Enjoy the day off.' : 'Nothing is due. Rest, or add something below.'}</p>}
      {skippedOne && <SkipNotice exercise={skippedOne} onUndo={unskip} />}
      <ul className="agenda">{items.map((e, i) => {
        const isDone = done.has(e.id), log = data.logs.find(l => l.date === today && l.exerciseId === e.id), next = data.logs.find(l => l.exerciseId === e.id && l.date < today && l.nextFocus)
        return <li key={e.id} className={dragging === e.id ? 'dragging' : ''} draggable onDragStart={ev => { setDragging(e.id); ev.dataTransfer.effectAllowed = 'move' }} onDragEnd={() => setDragging(null)}
          onDragOver={ev => { if (dragging) ev.preventDefault() }} onDrop={ev => { ev.preventDefault(); if (dragging && dragging !== e.id) place(dragging, i) }}>
          <button className={'check ' + (isDone ? 'checked' : '')} aria-label={isDone ? `${e.name} is done` : `Mark ${e.name} as practiced`} disabled={isDone || busy === e.id} onClick={() => quick(e)}>{isDone && <Check size={16} />}</button>
          <div className="grow">
            <a className="text-button" href={'#/exercises/' + e.id}>{e.name}</a>
            <p className="detail"><Dot category={category(e.category)} />{[category(e.category)?.name, e.subcategory, e.mode === 'spaced' ? phase(e.schedule.step) : e.mode === 'routine' ? 'Routine' : ''].filter(Boolean).join(' · ')}</p>
            {!isDone && (next ? <p className="objective"><strong>Next focus:</strong> {next.nextFocus}</p> : e.objective && <p className="objective">{e.objective}</p>)}
            {!isDone && <SkippedOften exercise={e} />}
            {isDone && log && !log.rating && !log.startRating && e.mode === 'spaced' && <div className="rate-now"><span>Rate it to move its schedule:</span>{ratings.map(r => <button key={r} className="tag button" onClick={() => rate(e, r)}>{ratingLabel[r]}</button>)}</div>}
            {isDone && (log?.rating || log?.startRating) && <p className="objective">{ratingLabel[(log.rating ?? log.startRating)!]}{e.mode === 'spaced' && `. Next session ${relativeDay(nextPracticeDay(e.schedule.due, onRest), today)}.`}</p>}
          </div>
          <div className="exercise-meta">{e.bpm && <span className="tag">{e.bpm} BPM</span>}<span className="nowrap">{e.minutes ? `${e.minutes} min` : ''}</span></div>
          <div className="row-actions">
            <button className="icon" aria-label={`Move ${e.name} up`} disabled={!i} onClick={() => place(e.id, i - 1)}><ArrowUp size={16} /></button>
            <button className="icon" aria-label={`Move ${e.name} down`} disabled={i === items.length - 1} onClick={() => place(e.id, i + 1)}><ArrowDown size={16} /></button>
            {!isDone && <button className="icon" aria-label={`Skip ${e.name} today`} onClick={() => skip(e)}><X size={16} /></button>}
            <button className="icon" aria-label={`Log details for ${e.name}`} onClick={() => setLogging(e)}><ChevronRight size={18} /></button>
          </div>
        </li>
      })}</ul>
      <div className="panel-foot">
        <button className="secondary small" onClick={() => setAdding(true)}><Plus size={15} /> Add to today</button>
        {!!plan?.skipped.length && <button className="subtle flush" onClick={() => { for (const e of active) if (plan.skipped.includes(e.id)) uncountSkip(e); setSkipped(null); void planDay(today, { skipped: [] }) }}>Bring back {plan.skipped.length} skipped</button>}
        <button className="subtle flush" onClick={() => void planDay(today, { rest: !rest })}>{rest ? 'Practice today after all' : 'Make today a rest day'}</button>
      </div>
      {rest && waiting.length > 0 && <p className="hint pad">{plural(waiting.length, 'exercise')} will be waiting on {showDate(nextPracticeDay(plusDays(today, 1), onRest))}.</p>}
    </Panel>
    {data.settings.focusCategory === 'rhythm' && !rest && <PulseCard today={today} />}
    <div className="cta-row"><a className="secondary" href="#/spot">Drill a hard spot</a><a className="secondary" href="#/serial">Serial practice: test your trouble spots</a></div>
    {resting.length > 0 && <Panel title="On a planned day off" sub="Time away is when spaced practice does its work">
      {resting.map(e => <div className="simple-row" key={e.id}><div className="grow"><a className="text-button" href={'#/exercises/' + e.id}>{e.name}</a><p>{phase(e.schedule.step)}</p></div><span className="tag">Back {relativeDay(nextPracticeDay(e.schedule.due, onRest), today)}</span></div>)}
    </Panel>}
    {dialogs}
    {adding && <Dialog title="Add to today" onClose={() => setAdding(false)}>
      {!addable.length && <p>Everything in your library is already in today's plan. Create something new, and it joins today.</p>}
      {([['Pieces', addable.filter(isWhole)], ['Exercises and passages', addable.filter(e => !isWhole(e))]] as const).map(([title, list]) => list.length > 0 && <div className="pick-list" key={title}><h3>{title}</h3>
        {list.map(e => <button key={e.id} className="secondary spread" onClick={() => add(e.id)}><span>{e.name}</span><Plus size={16} /></button>)}</div>)}
      <div className="actions pick-foot"><button className="primary" onClick={() => { setAdding(false); setCreating('menu') }}><Plus size={16} /> Something new</button></div>
    </Dialog>}
    {logging && <LogDialog exercise={logging} log={data.logs.find(l => l.date === today && l.exerciseId === logging.id)} onClose={() => setLogging(null)} />}
  </>
}

/** Rhythm gets a few minutes every day, even when no rhythm exercise is due. */
function PulseCard({ today }: { today: string }) {
  const { data, saveLog } = useStore(), [busy, setBusy] = useState(false)
  const i = drillOfTheDay(today), drill = drills[i], name = `Pulse drill: ${drill.name}`
  const done = data.logs.some(l => l.date === today && l.name === name), focus = data.categories.find(c => c.id === 'rhythm')
  return <Panel title="Rhythm focus" sub="A different pulse drill every day" side={done ? <span className="tag"><Check size={13} /> Done today</span> : undefined}>
    <div className="simple-row"><div className="grow"><strong>{drill.name}</strong><p>{drill.how} Strum one chord or muted strings on every beat.</p></div><div className="actions">
      <a className="secondary small" href={'#/metronome/' + i}>Open drill</a>
      {!done && <button className="secondary small" disabled={busy} onClick={async () => { setBusy(true); await saveLog(newId(), { name, category: focus?.id, date: today, minutes: 5 }); setBusy(false) }}>Log 5 min</button>}</div></div>
  </Panel>
}
