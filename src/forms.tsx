import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { isWhole, modes, strategies, wholeId, wholePieceSteps, type Exercise, type Link, type Log, type Mode, type Piece, type Rating } from '../shared/domain'
import { drills } from './metronome'
import { ScalePicker } from './scales'
import { exerciseInput, newId, useStore, useToday } from './store'
import { ConfirmButton, Dialog, number, RatingPicker, text, useSubmit } from './ui'

export const modeLabel: Record<Mode, string> = { spaced: 'Spaced: rests between sessions', routine: 'Routine: every practice day', flexible: 'Flexible: only when you choose it' }

function LinksField({ links, onChange }: { links: Link[]; onChange: (l: Link[]) => void }) {
  const set = (i: number, change: Partial<Link>) => onChange(links.map((l, j) => (j === i ? { ...l, ...change } : l)))
  return <fieldset className="plain"><legend>Links (optional)</legend>
    {links.map((l, i) => <div className="link-row" key={i}>
      <input aria-label={`Link ${i + 1} label`} placeholder="Label" value={l.label} maxLength={200} onChange={e => set(i, { label: e.target.value })} />
      <input aria-label={`Link ${i + 1} address`} type="url" required placeholder="https://" pattern="https?://.+" value={l.url} onChange={e => set(i, { url: e.target.value })} />
      <button type="button" className="icon" aria-label={`Remove link ${i + 1}`} onClick={() => onChange(links.filter((_, j) => j !== i))}><X size={16} /></button>
    </div>)}
    <button type="button" className="subtle flush" onClick={() => onChange([...links, { label: '', url: '' }])}><Plus size={15} /> Add link</button>
  </fieldset>
}

export function LogDialog({ log, exercise, pieceId, date, onClose }: { log?: Log; exercise?: Exercise; pieceId?: string; date?: string; onClose: () => void }) {
  const { data, saveLog, deleteLog, say } = useStore(), today = useToday()
  const [id] = useState(() => log?.id ?? newId())
  const [target, setTarget] = useState(() => {
    // A whole piece is picked as a piece, whether it was logged before or after it had an item in the plan.
    const id = log?.exerciseId ?? exercise?.id, whole = data.exercises.find(e => e.id === id && isWhole(e))?.pieceId ?? (id ? undefined : log?.pieceId ?? pieceId)
    return whole ? 'piece:' + whole : id ?? ''
  })
  const [section, setSection] = useState(log?.section ?? '')
  const [day, setDay] = useState(log?.date ?? date ?? today)
  const [rating, setRating] = useState<Rating | undefined>(log?.rating), [first, setFirst] = useState<Rating | undefined>(log?.startRating)
  const piece = data.pieces.find(p => 'piece:' + p.id === target), ex = data.exercises.find(e => e.id === (piece ? wholeId(piece.id) : target))
  // Practising something before it is due, or only a section of a piece, should not move its schedule unless the user says so.
  const [counts, setCounts] = useState<boolean | undefined>(log?.affectsSchedule)
  const affects = counts ?? (!!ex && ex.schedule.due <= day && !(piece && section.trim()))
  const last = ex && data.logs.find(l => l.exerciseId === ex.id && l.id !== id && l.nextFocus)
  const form = useSubmit(async f => {
    const saved = await saveLog(id, {
      exerciseId: ex?.id, pieceId: ex?.pieceId ?? piece?.id, category: ex?.category ?? (text(f, 'category') || undefined), name: piece?.name ?? ex?.name ?? text(f, 'name'),
      section: piece ? section : '', date: day, minutes: number(f, 'minutes'), bpm: number(f, 'bpm'), startRating: ex && first, rating, affectsSchedule: !!ex && affects,
      goal: text(f, 'goal'), obstacle: text(f, 'obstacle'), strategy: text(f, 'strategy'), nextFocus: text(f, 'nextFocus'), notes: text(f, 'notes'),
    })
    if (saved) { say(log ? 'Changes saved' : 'Practice logged'); onClose() }
  })
  const listed = (archived: boolean, current?: string) => (x: { id: string; archived: boolean }) => x.archived === archived || x.id === current
  return <Dialog title={log ? 'Edit practice' : 'Log practice'} onClose={onClose}><form onSubmit={form.onSubmit}>
    <label>Practice item<select value={target} onChange={e => { setTarget(e.target.value); setCounts(undefined) }}>
      <option value="">Something else (free text)</option>
      <optgroup label="Exercises and passages">{data.exercises.filter(e => !isWhole(e)).filter(listed(false, log?.exerciseId)).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup>
      <optgroup label="Whole pieces">{data.pieces.filter(listed(false, log?.pieceId)).map(p => <option key={p.id} value={'piece:' + p.id}>{p.name}</option>)}</optgroup>
    </select></label>
    {!ex && !piece && <label>What did you practice?<input name="name" required maxLength={200} defaultValue={log?.name} placeholder="e.g. Jazz chord voicings" /></label>}
    {piece && <label>Section (optional)<input maxLength={200} value={section} onChange={e => setSection(e.target.value)} placeholder="e.g. Bridge, or leave empty for the whole piece" /></label>}
    {!ex && <label>Category (optional)<select key={target} name="category" defaultValue={log?.category ?? (piece && data.categories.some(c => c.id === 'repertoire') ? 'repertoire' : '')}><option value="">None</option>{data.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
    {last && <p className="hint"><strong>Last time you wrote:</strong> {last.nextFocus}</p>}
    <div className="form-row">
      <label>Date<input type="date" required max={today} value={day} onChange={e => setDay(e.target.value)} /></label>
      <label>Minutes<input key={target} name="minutes" type="number" inputMode="numeric" min="1" max="1440" defaultValue={log?.minutes ?? ex?.minutes} /></label>
      <label>Working BPM<input key={target} name="bpm" type="number" inputMode="numeric" min="20" max="400" defaultValue={log ? log.bpm : ex?.bpm} /></label>
    </div>
    {ex && <RatingPicker label="First try, before warming up on it (optional)" value={first} onChange={setFirst} />}
    <RatingPicker label="By the end (optional)" value={rating} onChange={setRating} />
    {ex?.mode === 'spaced' && <label className="checkbox-line"><input type="checkbox" checked={affects} onChange={e => setCounts(e.target.checked)} /> Count this in the spaced schedule</label>}
    <label>What to work on next time<textarea name="nextFocus" rows={2} maxLength={4000} defaultValue={log?.nextFocus} /></label>
    <label>Notes<textarea name="notes" rows={2} maxLength={4000} defaultValue={log?.notes} /></label>
    <details open={!!(log?.goal || log?.obstacle || log?.strategy)}><summary>Journal: goal, obstacle, strategy</summary>
      <label>Goal<textarea name="goal" rows={2} maxLength={4000} defaultValue={log?.goal ?? ex?.objective} /></label>
      <label>Obstacle<textarea name="obstacle" rows={2} maxLength={4000} defaultValue={log?.obstacle} /></label>
      <label>Strategy<textarea name="strategy" rows={2} maxLength={4000} defaultValue={log?.strategy ?? ex?.strategy} /></label>
    </details>
    <button className="primary full" disabled={form.busy}>{form.busy ? 'Saving…' : 'Save practice'}</button>
    {log && <ConfirmButton confirm="Delete for good?" onConfirm={async () => { if (await deleteLog(log.id)) onClose() }}>Delete this entry</ConfirmButton>}
  </form></Dialog>
}

export function ExerciseDialog({ exercise, pieceId, category, onClose }: { exercise?: Exercise; pieceId?: string; category?: string; onClose: () => void }) {
  const { data, saveExercise, remove, say } = useStore(), today = useToday()
  const [id] = useState(() => exercise?.id ?? newId())
  const usable = data.categories.filter(c => !c.archived || c.id === exercise?.category)
  const [cat, setCat] = useState(exercise?.category ?? category ?? (pieceId && usable.some(c => c.id === 'repertoire') ? 'repertoire' : usable[0]?.id ?? ''))
  const [links, setLinks] = useState(exercise?.links ?? []), [strategy, setStrategy] = useState(exercise?.strategy ?? ''), [steps, setSteps] = useState(exercise?.steps ?? ''), [scale, setScale] = useState(exercise?.scale ?? '')
  const whole = !!exercise && isWhole(exercise)
  const subs = data.categories.find(c => c.id === cat)?.subcategories ?? []
  const form = useSubmit(async f => {
    const saved = await saveExercise(id, {
      name: text(f, 'name'), category: cat, subcategory: text(f, 'subcategory'), objective: text(f, 'objective'), strategy, steps, scale, links,
      minutes: number(f, 'minutes'), bpm: number(f, 'bpm'), targetBpm: number(f, 'targetBpm'), mode: text(f, 'mode') as Mode, pieceId: text(f, 'pieceId') || undefined,
      chords: exercise?.chords ?? [], archived: exercise?.archived ?? false, startDue: exercise ? undefined : text(f, 'startDue') || today,
    })
    if (saved) { say(exercise ? 'Changes saved' : 'Added to your library'); onClose() }
  })
  const current = exercise?.subcategory
  return <Dialog title={exercise ? 'Edit exercise' : pieceId ? 'Custom passage' : 'Custom exercise'} onClose={onClose}><form onSubmit={form.onSubmit}>
    <label>Name<input name="name" required maxLength={200} defaultValue={exercise?.name} readOnly={whole} autoFocus={!whole} /></label>
    <div className="form-row">
      <label>Category<select required value={cat} onChange={e => setCat(e.target.value)}>{usable.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Subcategory<select key={cat} name="subcategory" defaultValue={cat === exercise?.category ? current : subs[0]}><option value="">None</option>
        {(current && cat === exercise?.category && !subs.includes(current) ? [current, ...subs] : subs).map(s => <option key={s}>{s}</option>)}</select></label>
    </div>
    <label>Current objective (optional)<textarea name="objective" rows={2} maxLength={4000} defaultValue={exercise?.objective} /></label>
    <label>How to practice it (optional)<textarea rows={6} maxLength={4000} value={steps} onChange={e => setSteps(e.target.value)} placeholder={'Play: ...\nGoal: ...\nEasier: ...\nHarder: ...\nMore detail, one step on each line'} /></label>
    <details><summary>Let the metronome run it</summary><p className="hint">A step that names a metronome pattern, such as [Backbeat, 8 bars], becomes a stage the metronome can run. Add “+5 BPM” inside the brackets to speed up. Below it you can write what to play in each bar: Bars: Am | Dm | E7 | Am</p>
    <label>Add a metronome pattern<select value="" onChange={e => setSteps(v => `${v}${v && !/\s$/.test(v) ? ' ' : ''}[${e.target.value}]`)}><option value="">Choose a pattern…</option>{drills.map(d => <option key={d.name}>{d.name}</option>)}</select></label></details>
    {(cat === 'scales' || scale) && <><ScalePicker value={scale} onChange={setScale} none /><p className="hint">With a scale, the exercise shows its five CAGED shapes on the fretboard.</p></>}
    <label>Practice strategy (optional)<textarea rows={2} maxLength={4000} value={strategy} onChange={e => setStrategy(e.target.value)} /></label>
    <div className="chips tight">{strategies.map(s => <button type="button" className="tag button" key={s} onClick={() => setStrategy(v => (v ? v + ', ' + s.toLowerCase() : s))}>{s}</button>)}</div>
    <div className="form-row">
      <label>Minutes<input name="minutes" type="number" inputMode="numeric" min="1" max="240" defaultValue={exercise ? exercise.minutes : 5} /></label>
      <label>Working BPM<input name="bpm" type="number" inputMode="numeric" min="20" max="400" defaultValue={exercise?.bpm} /></label>
      <label>Target BPM<input name="targetBpm" type="number" inputMode="numeric" min="20" max="400" defaultValue={exercise?.targetBpm} /></label>
    </div>
    <label>Scheduling<select name="mode" defaultValue={exercise?.mode ?? 'spaced'}>{modes.map(m => <option key={m} value={m}>{modeLabel[m]}</option>)}</select></label>
    {!exercise && <label>First practice day<input name="startDue" type="date" min={today} defaultValue={today} /></label>}
    {whole ? <input type="hidden" name="pieceId" value={exercise.pieceId} /> : <label>Part of a piece (optional)<select name="pieceId" defaultValue={exercise?.pieceId ?? pieceId ?? ''}><option value="">No</option>{data.pieces.filter(p => !p.archived || p.id === exercise?.pieceId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    <LinksField links={links} onChange={setLinks} />
    <button className="primary full" disabled={form.busy}>{form.busy ? 'Saving…' : 'Save exercise'}</button>
    {exercise && !whole && !data.logs.some(l => l.exerciseId === exercise.id) && <ConfirmButton confirm="Delete for good?" onConfirm={async () => { if (await remove('exercises', id)) { onClose(); location.hash = '#/exercises' } }}>Delete exercise</ConfirmButton>}
  </form></Dialog>
}

export function PieceDialog({ piece, onClose }: { piece?: Piece; onClose: () => void }) {
  const { data, save, saveExercise, remove } = useStore(), today = useToday()
  const [id] = useState(() => piece?.id ?? newId()), [links, setLinks] = useState(piece?.links ?? [])
  const used = piece && (data.logs.some(l => l.pieceId === id) || data.exercises.some(e => e.pieceId === id && !isWhole(e)))
  const whole = data.exercises.find(e => e.id === wholeId(id)), home = data.categories.find(c => c.id === 'repertoire') ?? data.categories.find(c => !c.archived)
  const form = useSubmit(async f => {
    const name = text(f, 'name')
    if (!(await save('pieces', id, { name, artist: text(f, 'artist'), notes: text(f, 'notes'), links, archived: piece?.archived ?? false, suspendedOn: piece?.suspendedOn }))) return
    const plan = { name, mode: text(f, 'mode') as Mode, minutes: number(f, 'minutes'), pieceId: id }
    if (whole ? await saveExercise(whole.id, { ...exerciseInput(whole), ...plan }) : !home || await saveExercise(wholeId(id), { ...plan, category: home.id, subcategory: 'Whole piece', steps: wholePieceSteps, startDue: today })) onClose()
  })
  return <Dialog title={piece ? 'Edit piece' : 'Custom piece'} onClose={onClose}><form onSubmit={form.onSubmit}>
    <label>Title<input name="name" required maxLength={200} defaultValue={piece?.name} autoFocus /></label>
    <label>Artist or composer<input name="artist" maxLength={200} defaultValue={piece?.artist} /></label>
    <label>Notes<textarea name="notes" rows={3} maxLength={4000} defaultValue={piece?.notes} /></label>
    <div className="form-row"><label>Practice the whole piece<select name="mode" defaultValue={whole?.mode ?? 'spaced'}><option value="spaced">Spaced: rests between sessions</option><option value="routine">Every practice day</option><option value="flexible">Only when I add it</option></select></label>
      <label>Minutes<input name="minutes" type="number" inputMode="numeric" min="1" max="240" defaultValue={whole ? whole.minutes : 10} /></label></div>
    <LinksField links={links} onChange={setLinks} />
    <button className="primary full" disabled={form.busy}>Save piece</button>
    {piece && <button type="button" className="subtle" onClick={async () => { if (await save('pieces', id, { ...piece, archived: !piece.archived })) onClose() }}>{piece.archived ? 'Restore piece' : 'Archive piece'}</button>}
    {piece && !used && <ConfirmButton confirm="Delete for good?" onConfirm={async () => { if ((!whole || await remove('exercises', whole.id)) && await remove('pieces', id)) onClose() }}>Delete piece</ConfirmButton>}
  </form></Dialog>
}
