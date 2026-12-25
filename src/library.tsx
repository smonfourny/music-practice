import { useEffect, useState } from 'react'
import { Archive, ArchiveRestore, ExternalLink, Pause, Pencil, Play, Plus } from 'lucide-react'
import { isRestDay, isWhole, nextPracticeDay, phase, quietDay, readyMade, resumeDates, type Exercise, type Link, type Log, type Piece } from '../shared/domain'
import { metronome } from './metronome'
import { Runner, Steps } from './metronome-view'
import { TempoChart } from './charts'
import { ChordStrip } from './chords'
import { ExerciseDialog, LogDialog, PieceDialog } from './forms'
import { exerciseInput, newId, useStore, useToday } from './store'
import { Dialog, Dot, LogRow, minutesText, PageHead, Panel, ratingLabel, relativeDay, showDate, text, useSubmit } from './ui'

const Links = ({ links }: { links: Link[] }) => links.length ? <p className="links">{links.map((l, i) => <a key={i} href={l.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} /> {l.label || new URL(l.url).hostname}</a>)}</p> : null

export function useDueText() {
  const { data } = useStore(), today = useToday()
  const rest = (d: string) => isRestDay(d, data.settings, data.days.find(p => p.date === d))
  return (e: Exercise) => e.archived ? 'Archived' : data.pieces.some(p => p.id === e.pieceId && p.suspendedOn) ? 'Suspended' : e.mode === 'routine' ? 'Every practice day' : e.mode === 'flexible' ? 'When you choose' : e.schedule.due <= today ? 'Ready now' : `Back ${relativeDay(nextPracticeDay(e.schedule.due, rest), today)}`
}

export function ExercisesPage() {
  const { data } = useStore(), dueText = useDueText()
  const [query, setQuery] = useState(''), [cat, setCat] = useState(''), [archived, setArchived] = useState(false), [adding, setAdding] = useState<string | true | null>(null), [logging, setLogging] = useState<Exercise | null>(null), [browsing, setBrowsing] = useState(false)
  const q = query.trim().toLowerCase()
  const shown = data.exercises.filter(e => e.archived === archived && (!cat || e.category === cat) && [e.name, e.subcategory, e.objective].some(t => t.toLowerCase().includes(q)))
  const count = data.exercises.filter(e => e.archived).length
  return <><PageHead title="Exercises" sub="Each exercise has its own schedule."><button className="secondary" onClick={() => setBrowsing(true)}>Ready-made exercises</button><button className="primary" onClick={() => setAdding(true)}><Plus size={17} /> Add exercise</button></PageHead>
    <div className="filters"><input type="search" aria-label="Search exercises" placeholder="Search" value={query} onChange={e => setQuery(e.target.value)} />
      <select aria-label="Category" value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option>{data.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      {(count > 0 || archived) && <label className="checkbox-line"><input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} /> Archived ({count})</label>}</div>
    {data.categories.filter(c => (cat ? c.id === cat : !c.archived || shown.some(e => e.category === c.id))).map(c => {
      const list = shown.filter(e => e.category === c.id)
      if (!list.length && (q || archived)) return null
      return <Panel key={c.id} title={<><Dot category={c} /> {c.name}</>} side={!archived && <button className="icon" aria-label={`Add an exercise to ${c.name}`} onClick={() => setAdding(c.id)}><Plus size={18} /></button>}>
        {list.map(e => <div className="simple-row" key={e.id}><div className="grow"><a className="text-button" href={'#/exercises/' + e.id}>{e.name}</a><p>{[e.subcategory, e.mode === 'spaced' && phase(e.schedule.step), e.minutes && `${e.minutes} min`, !isWhole(e) && e.pieceId && data.pieces.find(p => p.id === e.pieceId)?.name].filter(Boolean).join(' · ')}</p></div>
          <span className="tag">{dueText(e)}</span>{!archived && <button className="secondary small hide-small" onClick={() => setLogging(e)}>Log</button>}</div>)}
        {!list.length && <p className="empty">Nothing here yet.</p>}</Panel>
    })}
    {!shown.length && (q || archived) && <Panel><p className="empty">No exercise matches.</p></Panel>}
    {browsing && <ReadyMadeDialog onClose={() => setBrowsing(false)} />}
    {adding && <ExerciseDialog category={adding === true ? undefined : adding} onClose={() => setAdding(null)} />}
    {logging && <LogDialog exercise={logging} onClose={() => setLogging(null)} />}</>
}

/** The exercises that come with the app. A new one can join today, or wait for a day on which nothing else is new. */
function ReadyMadeDialog({ onClose }: { onClose: () => void }) {
  const { data, save, saveExercise, say } = useStore(), today = useToday(), [busy, setBusy] = useState('')
  // What is not in the library yet comes first. The order stays put while exercises are added.
  const [list] = useState(() => { const has = (e: { name: string }) => data.exercises.some(x => x.name === e.name); return [...readyMade.filter(e => !has(e)), ...readyMade.filter(has)] })
  const home = (id: string) => data.categories.find(c => c.id === id) ?? data.categories.find(c => !c.archived)
  const later = quietDay(data.exercises, today, d => isRestDay(d, data.settings, data.days.find(p => p.date === d)))
  const add = async (e: (typeof readyMade)[number], day: string) => {
    const category = home(e.category)
    if (!category) return
    setBusy(e.name)
    // A category from before this exercise existed may lack its subcategory.
    const known = category.id !== e.category || category.subcategories.includes(e.subcategory) || category.subcategories.length >= 60
    if ((known || await save('categories', category.id, { ...category, subcategories: [...category.subcategories, e.subcategory] }))
      && await saveExercise(newId(), { ...e, category: category.id, startDue: day })) say(day === today ? 'Added to today.' : `Added. First practice: ${showDate(day)}.`)
    setBusy('')
  }
  return <Dialog title="Ready-made exercises" onClose={onClose}><p>Each one comes with steps, and with a metronome that runs them. Start one today, or later, on the next day without other new material. Once added, an exercise is yours to edit.</p>
    <div className="ready">{list.map(e => { const own = data.exercises.find(x => x.name === e.name); return <div className="simple-row" key={e.name}><div className="grow"><strong>{e.name}</strong><p>{e.objective}</p><p className="detail"><Dot category={home(e.category)} />{[home(e.category)?.name, `${e.minutes} min`].filter(Boolean).join(' · ')}</p></div>
      {own ? <a className="secondary small" href={'#/exercises/' + own.id} aria-label={'Open ' + e.name}>Open</a> : <div className="actions"><button className="primary small" disabled={!!busy} aria-label={`Start ${e.name} today`} onClick={() => void add(e, today)}>Start today</button><button className="secondary small" disabled={!!busy} aria-label={`Start ${e.name} later`} onClick={() => void add(e, later)}>{showDate(later, { weekday: 'short', month: 'short', day: 'numeric' })}</button></div>}</div> })}</div></Dialog>
}

export function ExercisePage({ id }: { id: string }) {
  const { data, saveExercise, reschedule, say } = useStore(), today = useToday(), dueText = useDueText()
  const [editing, setEditing] = useState(false), [log, setLog] = useState<Log | 'new' | null>(null)
  const e = data.exercises.find(x => x.id === id), category = data.categories.find(c => c.id === e?.category)
  useEffect(() => () => { if (metronome.state.run) metronome.stop() }, [])
  const move = useSubmit(async f => { if (e && await reschedule(e.id, text(f, 'due'), text(f, 'step') === '' ? undefined : Number(text(f, 'step')))) say('Schedule changed') })
  if (!e) return <><PageHead title="Exercise not found" /><a className="secondary" href="#/exercises">Back to exercises</a></>
  const logs = data.logs.filter(l => l.exerciseId === id), total = logs.reduce((n, l) => n + (l.minutes ?? 0), 0), piece = data.pieces.find(p => p.id === e.pieceId)
  const rated = [...logs].reverse().filter(l => l.startRating ?? l.rating).slice(-14)
  return <><a className="back" href="#/exercises">← Exercises</a>
    <PageHead title={e.name} sub={[category?.name, e.subcategory, !isWhole(e) && piece?.name].filter(Boolean).join(' · ')}>
      <button className="primary" onClick={() => setLog('new')}><Plus size={17} /> Log practice</button>{!isWhole(e) && !e.archived && <a className="secondary" href={'#/spot/' + e.id}>Drill it</a>}<button className="secondary" onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>
      <button className="secondary" onClick={async () => { if (await saveExercise(e.id, { ...exerciseInput(e), archived: !e.archived })) say(e.archived ? 'Restored' : 'Archived. Its history is kept.') }}>{e.archived ? <><ArchiveRestore size={15} /> Restore</> : <><Archive size={15} /> Archive</>}</button></PageHead>
    <div className="metrics"><div className="metric"><span className="metric-label">Next session</span><strong className="words">{dueText(e)}</strong><span className="muted">{e.mode === 'spaced' ? phase(e.schedule.step) : ''}</span></div>
      <div className="metric"><span className="metric-label">Tempo</span><strong>{e.bpm ?? '–'}<small> {e.targetBpm ? `/ ${e.targetBpm} BPM` : 'BPM'}</small></strong>{e.bpm && e.targetBpm ? <progress value={Math.min(e.bpm, e.targetBpm)} max={e.targetBpm} aria-label="Tempo against target" /> : <span className="muted">No target set</span>}</div>
      <div className="metric"><span className="metric-label">Practiced</span><strong>{logs.length}<small> {logs.length === 1 ? 'time' : 'times'}</small></strong><span className="muted">{minutesText(total)} in all</span></div></div>
    {(e.objective || e.strategy || e.links.length > 0 || e.chords.length > 0) && <Panel><div className="pad stack">{e.objective && <p><strong>Objective:</strong> {e.objective}</p>}{e.strategy && <p><strong>Strategy:</strong> {e.strategy}</p>}<Links links={e.links} />
      <ChordStrip refs={e.chords} onRemove={ref => void saveExercise(e.id, { ...exerciseInput(e), chords: e.chords.filter(x => x !== ref) })} /></div></Panel>}
    <Panel title="How to practice it" side={<button className="subtle" onClick={() => setEditing(true)}>{e.steps ? 'Edit' : 'Add steps'}</button>}><div className="pad">{e.steps ? <><Runner exercise={e} keys /><Steps exercise={e} /></> : <p className="hint">Nothing here yet. Write down what to play, how to know that you have it, and how to make it easier or harder.</p>}</div></Panel>
    <TempoChart logs={logs} target={e.targetBpm} />
    {rated.length > 0 && <Panel title="What lasted" sub="First-try rating of each session, or the final one when there was no first try"><ol className="retention">{rated.map(l => { const r = (l.startRating ?? l.rating)!; return <li key={l.id} className={r}><span>{ratingLabel[r]}</span><small>{showDate(l.date, { month: 'short', day: 'numeric' })}</small></li> })}</ol></Panel>}
    <Panel title="History">{logs.map(l => <LogRow key={l.id} log={l} category={category} showDay onEdit={() => setLog(l)} />)}{!logs.length && <p className="empty">No practice logged yet.</p>}</Panel>
    {e.mode === 'spaced' && !e.archived && <Panel><details className="pad"><summary>Change the schedule by hand</summary><p className="hint">For a concert, a holiday, or something you already know well. Later practice continues from here.</p>
      <form className="form-row" onSubmit={move.onSubmit}><label>Next session<input name="due" type="date" required min={today} defaultValue={e.schedule.due < today ? today : e.schedule.due} key={e.schedule.due} /></label>
        <label>Stage<select name="step" defaultValue=""><option value="">Keep ({phase(e.schedule.step)})</option>{[0, 3, 6, 9, 12].map(s => <option key={s} value={s}>{phase(s)}</option>)}</select></label><button className="secondary" disabled={move.busy}>Change</button></form></details></Panel>}
    {editing && <ExerciseDialog exercise={e} onClose={() => setEditing(false)} />}
    {log && <LogDialog exercise={e} log={log === 'new' ? undefined : log} onClose={() => setLog(null)} />}</>
}

export function RepertoirePage() {
  const { data, save, reschedule, say } = useStore(), dueText = useDueText(), today = useToday()
  const [piece, setPiece] = useState<Piece | 'new' | null>(null), [passage, setPassage] = useState<string | null>(null), [logging, setLogging] = useState<string | null>(null), [archived, setArchived] = useState(false)
  const count = data.pieces.filter(p => p.archived).length
  const suspend = async (p: Piece) => { if (await save('pieces', p.id, { ...p, suspendedOn: today })) say(`${p.name} is suspended. Its history is kept.`) }
  const resume = async (p: Piece) => {
    const rest = (d: string) => isRestDay(d, data.settings, data.days.find(x => x.date === d))
    if (!(await save('pieces', p.id, { ...p, suspendedOn: undefined }))) return
    const back = resumeDates(data.exercises.filter(e => e.pieceId === p.id), today, rest)
    for (const x of back) await reschedule(x.id, x.due)
    say(back.length > 2 ? `Welcome back to ${p.name}. Its passages return two a day.` : `Welcome back to ${p.name}.`)
  }
  const visible = data.pieces.filter(p => p.archived === archived).sort((a, b) => +!!a.suspendedOn - +!!b.suspendedOn)
  return <><PageHead title="Repertoire" sub="Each piece is part of your plan. Give its hard passages a schedule of their own."><button className="primary" onClick={() => setPiece('new')}><Plus size={17} /> Add piece</button></PageHead>
    {(count > 0 || archived) && <div className="filters"><label className="checkbox-line"><input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} /> Archived ({count})</label></div>}
    {visible.map(p => {
      const passages = data.exercises.filter(e => e.pieceId === p.id && !e.archived).sort((a, b) => +isWhole(b) - +isWhole(a)), last = data.logs.find(l => l.pieceId === p.id)
      return <Panel key={p.id} title={p.name} sub={[p.artist, p.suspendedOn && `suspended since ${showDate(p.suspendedOn, { month: 'short', day: 'numeric' })}`, last && `last practiced ${showDate(last.date)}`].filter(Boolean).join(' · ')} side={<div className="actions">{!p.archived && (p.suspendedOn ? <button className="primary small" onClick={() => void resume(p)}><Play size={14} /> Resume</button> : <button className="secondary small" onClick={() => void suspend(p)}><Pause size={14} /> Suspend</button>)}<button className="secondary small" onClick={() => setLogging(p.id)}>Log piece</button><button className="icon" aria-label={`Edit ${p.name}`} onClick={() => setPiece(p)}><Pencil size={16} /></button></div>}>
        {(p.notes || p.links.length > 0) && <div className="pad stack">{p.notes && <p>{p.notes}</p>}<Links links={p.links} /></div>}
        {passages.map(e => <div className="simple-row" key={e.id}><div className="grow"><a className="text-button" href={'#/exercises/' + e.id}>{isWhole(e) ? 'Whole piece' : e.name}</a><p>{e.objective}</p></div><span className="tag">{dueText(e)}</span></div>)}
        <button className="subtle" onClick={() => setPassage(p.id)}><Plus size={16} /> Add passage</button></Panel>
    })}
    {!data.pieces.some(p => p.archived === archived) && <Panel><p className="empty">{archived ? 'No archived pieces.' : 'Add a piece that you are learning.'}</p></Panel>}
    {piece && <PieceDialog piece={piece === 'new' ? undefined : piece} onClose={() => setPiece(null)} />}
    {passage && <ExerciseDialog pieceId={passage} onClose={() => setPassage(null)} />}
    {logging && <LogDialog pieceId={logging} onClose={() => setLogging(null)} />}</>
}
