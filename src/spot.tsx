// The hard-spot drill: on its own page, and inside a timed session.
import { useEffect, useRef, useState } from 'react'
import { drillDone, drillGoal, drillMark, drillNote, hardPart, inRotation, isWhole, newDrill, type Drill, type Rating } from '../shared/domain'
import { ChordStrip } from './chords'
import { metronome } from './metronome'
import { MiniMetronome } from './metronome-view'
import { go, newId, useStore, useToday } from './store'
import { PageHead, Panel, RatingPicker, text, useSubmit } from './ui'

/** Keeps a screen on a music stand from going dark. */
export function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined, gone = false
    const ask = () => { if (!document.hidden) navigator.wakeLock?.request('screen').then(l => { if (gone) void l.release(); else lock = l }).catch(() => {}) }
    ask(); document.addEventListener('visibilitychange', ask)
    return () => { gone = true; document.removeEventListener('visibilitychange', ask); void lock?.release() }
  }, [])
}

/** Forward and back are also what Bluetooth page-turner pedals send. `other` says whether it used the key. */
export function useKeys(on: { forward: () => void; back: () => void; space?: () => void; other?: (key: string) => boolean }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const at = e.target instanceof Element ? e.target : document.body
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || at.closest('input, textarea, select, dialog')) return
      if (e.key === 'PageDown' || e.key === 'ArrowRight') on.forward()
      else if (e.key === 'PageUp' || e.key === 'ArrowLeft') on.back()
      else if (e.key === ' ') { if (!on.space || at.closest('button, a, summary')) return; on.space() }
      else if (!on.other?.(e.key)) return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
}

export function DrillView({ name, drill: d, onChange, onDone, doneLabel = 'Done' }: { name: string; drill: Drill; onChange: (d: Drill) => void; onDone: () => void; doneLabel?: string }) {
  const goal = drillGoal(d), done = drillDone(d), more = drillGoal({ ...d, further: true })
  return <div className="session-main" aria-live="polite">
    <div className="eyebrow">Hard-spot drill</div><h1>{name}</h1>
    {done ? <p><strong>{d.streak} in a row.</strong> {d.first! > 1 ? `It took ${d.first} tries to get right, and now it is holding.` : 'It is holding.'}</p>
      : d.first ? <p><strong>{d.streak} of {goal} in a row.</strong> {d.streak ? 'Keep it exactly as it is.' : 'The row starts again. Slow down if you need to.'}</p>
      : d.tries >= 5 ? <p><strong>Try {d.tries + 1}.</strong> Make it smaller: fewer notes, one hand, or slower. Then start over.</p>
      : <p><strong>{d.tries ? `Try ${d.tries + 1}.` : 'What exactly goes wrong?'}</strong> {d.tries ? 'Change one thing before you play it again.' : 'Name it, pick the smallest piece that contains it, and play that.'}</p>}
    {!!d.first && <span className="ticks" role="img" aria-label={`${Math.min(d.streak, goal)} of ${goal} in a row`}>{Array.from({ length: goal }, (_, i) => <i key={i} className={i < d.streak ? 'on' : ''} />)}</span>}
    {done ? <><button className="primary next-button" onClick={onDone}>{doneLabel}</button>
      {more > d.streak && <button className="secondary big" onClick={() => onChange({ ...d, further: true })}>Keep going to {more} in a row</button>}</>
      : <><button className="primary next-button" onClick={() => onChange(drillMark(d, true))}>Correct</button>
        <button className="next-button error" onClick={() => onChange(drillMark(d, false))}>Not yet</button></>}
    {d.tries > 0 && <div className="actions center">{d.before && <button className="subtle flush" onClick={() => onChange(d.before!)}>Undo last</button>}<button className="subtle flush" onClick={() => onChange(newDrill)}>Start over</button></div>}
    <p className="hint hide-small">{done ? 'The right arrow or pedal goes on.' : 'Right arrow or pedal: correct. Left: not yet.'}</p>
  </div>
}

export function SpotPage({ ids }: { ids: string[] }) {
  const { data } = useStore()
  const spots = ids.filter(id => data.exercises.some(e => e.id === id))
  return spots.length ? <Drilling ids={spots} /> : <Choose />
}

function Choose() {
  const { data, saveExercise } = useStore(), today = useToday(), [id] = useState(newId)
  const active = inRotation(data.exercises, data.pieces), spots = active.filter(e => !isWhole(e))
  const form = useSubmit(async f => {
    const parent = active.find(e => e.id === text(f, 'parent'))
    if (!parent) return
    const { existing, input } = hardPart(data, parent, text(f, 'part'))
    if (existing || await saveExercise(id, { ...input, startDue: today })) go('spot/' + (existing?.id ?? id))
  })
  return <><PageHead title="Drill a hard spot" sub="Get it right once, then play it correctly several times in a row, so that the correct version is the one you keep." />
    {active.length > 0 && <Panel title="A new hard spot" sub="It gets a schedule of its own, so it comes back by itself"><form className="pad" onSubmit={form.onSubmit}>
      <label>In<select name="parent">{[...active].sort((a, b) => Number(isWhole(b)) - Number(isWhole(a))).map(e => <option key={e.id} value={e.id}>{e.name}{isWhole(e) ? ' (piece)' : ''}</option>)}</select></label>
      <label>Which part?<input name="part" required maxLength={100} placeholder="e.g. bars 12–16" /></label>
      <button className="primary full" disabled={form.busy}>Save and drill</button></form></Panel>}
    <Panel title="Or something you already have">{spots.map(e => <div className="simple-row" key={e.id}><span className="grow">{e.name}</span><a className="secondary small" aria-label={'Drill ' + e.name} href={'#/spot/' + e.id}>Drill</a></div>)}
      {!spots.length && <p className="empty">Add an exercise or a piece first.</p>}</Panel></>
}

function Drilling({ ids }: { ids: string[] }) {
  const { data, saveLog, say } = useStore(), today = useToday()
  const [at, setAt] = useState(0), [drills, setDrills] = useState<Drill[]>(() => ids.map(() => newDrill))
  const [seconds, setSeconds] = useState<number[]>(() => ids.map(() => 0)), [rated, setRated] = useState<Record<string, Rating | undefined>>({})
  const [run] = useState(() => Date.now().toString(36)), since = useRef(Date.now())
  useAwake()
  useEffect(() => () => metronome.stop(), [])
  const spot = (id: string) => data.exercises.find(e => e.id === id)!
  const drill = drills[at], played = ids.flatMap((id, i) => (drills[i].tries ? [{ e: spot(id), drill: drills[i], minutes: Math.max(1, Math.round(seconds[i] / 60)) }] : []))
  const change = (d: Drill) => {
    if (drillDone(d) && !drillDone(drill)) void metronome.cue('go').catch(() => {})
    setDrills(drills.map((x, i) => (i === at ? d : x)))
  }
  const next = () => {
    metronome.stop()
    const spent = Math.min(3600, (Date.now() - since.current) / 1000)
    setSeconds(seconds.map((x, i) => (i === at ? spent : x))); since.current = Date.now()
    if (at + 1 === ids.length && !drills.some(d => d.tries)) go('today'); else setAt(at + 1)
  }
  useKeys({
    forward: () => { if (!drill) return; if (drillDone(drill)) next(); else change(drillMark(drill, true)) },
    back: () => { if (drill && !drillDone(drill)) change(drillMark(drill, false)) },
  })
  const form = useSubmit(async () => {
    for (const { e, drill, minutes } of played) {
      // The id stays the same when a save is tried again, so nothing is logged twice.
      const last = e.schedule.lastPractice, early = !!last && last !== today && e.schedule.due > today
      if (!(await saveLog(`${run}_${e.id}`.slice(0, 64), { exerciseId: e.id, pieceId: e.pieceId, category: e.category, name: e.name, date: today, minutes, bpm: e.bpm, rating: rated[e.id], affectsSchedule: !early, notes: drillNote(drill) }))) return
    }
    say('Drill saved. Well done.'); go('today')
  })
  if (!drill) return <div className="session"><PageHead title="How did it end?" sub="Your rating decides when each spot comes back." /><form onSubmit={form.onSubmit}>
    {played.map(({ e, drill, minutes }) => <Panel key={e.id} title={e.name} side={<span className="muted">{minutes} min</span>}><div className="pad"><p className="hint">{drillNote(drill)}</p>
      <RatingPicker label="By the end" value={rated[e.id]} onChange={r => setRated({ ...rated, [e.id]: r })} /></div></Panel>)}
    <button className="primary full big" disabled={form.busy}>{form.busy ? 'Saving…' : 'Save'}</button></form></div>
  const e = spot(ids[at]), after = ids[at + 1]
  return <div className="session"><div className="session-top"><span className="muted">{ids.length > 1 ? `Spot ${at + 1} of ${ids.length}` : ''}</span><button className="subtle flush" onClick={next}>{after ? 'Go to the next spot' : 'Finish'}</button></div>
    <Panel><DrillView name={e.name} drill={drill} onChange={change} onDone={next} doneLabel={after ? 'Next spot' : 'Done'} />
      <div className="session-tools">{after && <p className="hint center">After this: {spot(after).name}</p>}<ChordStrip refs={e.chords} /><MiniMetronome key={e.id} bpm={e.bpm} /></div></Panel></div>
}
