// Scales on the fretboard: five CAGED shapes for each key, and the ways to move between them while playing.
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Play, Plus, Square } from 'lucide-react'
import { NOTES } from '../shared/chords'
import { localDate, type Exercise } from '../shared/domain'
import { fretRange, isFixedScale, keyName, mainKinds, needsSeven, parseScale, scaleExercise, scaleKinds, scaleLabel, scaleRef, scaleShapes, scaleTones, shapeLabel, type ScaleNote, type ScaleShape } from '../shared/scales'
import { MAX_PLAY, MIN_STAY, nextShape, playedScales, type ScaleCount } from '../shared/scale-log'
import { useAdd } from './add'
import { metronome, useMetronome } from './metronome'
import { MiniMetronome } from './metronome-view'
import { moveScale, scaleLetter, showScale } from './scale-keys'
import { exerciseInput, go, newId, useStore, useToday } from './store'
import { minutesText, PageHead, Panel, plural, useKeys } from './ui'

// ---------- What is remembered in this browser ----------

type Label = 'fingers' | 'notes' | 'degrees'
type Prefs = { label: Label; every: number; pedal: boolean; last: string; shape: string }
const STORE = 'practice-room-scales'
function prefs(): Prefs {
  const plain: Prefs = { label: 'fingers', every: 0, pedal: false, last: 'A|blues', shape: 'E' }
  try { return { ...plain, ...JSON.parse(localStorage.getItem(STORE) ?? '{}') } } catch { return plain }
}
const remember = (change: Partial<Prefs>) => { try { localStorage.setItem(STORE, JSON.stringify({ ...prefs(), ...change })) } catch { /* It lasts until the page closes. */ } }

// ---------- Drawing ----------

const CELL = 54, ROW = 30, LEFT = 30, TOP = 16
const said = ['low E', 'A', 'D', 'G', 'B', 'high E']
const textOf = (n: ScaleNote, label: Label) => (label === 'fingers' ? (n.fret ? String(n.finger) : '0') : label === 'notes' ? n.tone.name : n.tone.degree)

/** One shape, with the high E string on top as in tablature. */
export function Fretboard({ shape, label, name, playing }: { shape: ScaleShape; label: Label; name: string; playing?: number }) {
  const first = Math.max(1, shape.low - 1), last = Math.max(shape.high, first + 4) + (shape.low > 1 && shape.high < first + 6 ? 1 : 0), frets = last - first + 1, nut = first === 1
  const open = shape.low === 0 ? 26 : 0, x0 = LEFT + open, x = (fret: number) => (fret ? x0 + (fret - first + 0.5) * CELL : LEFT + 8), y = (string: number) => TOP + (5 - string) * ROW, end = x0 + frets * CELL
  const spoken = said.map((s, i) => `${s} ${shape.notes.filter(n => n.string === i).map(n => (n.fret ? `fret ${n.fret} finger ${n.finger}` : 'open')).join(', ')}`).join('; ')
  return <svg className="fretboard" viewBox={`0 0 ${end + 8} ${TOP + 5 * ROW + 40}`} role="img" aria-label={`${name}: ${spoken}`}>
    {Array.from({ length: frets + 1 }, (_, i) => <line key={i} x1={x0 + i * CELL} x2={x0 + i * CELL} y1={y(5)} y2={y(0)} className={i === 0 && nut ? 'nut' : 'fret'} />)}
    {said.map((_, s) => <g key={s}><line x1={x0} x2={end} y1={y(s)} y2={y(s)} className="string" strokeWidth={1 + (5 - s) * 0.3} /><text x="8" y={y(s) + 4} textAnchor="middle" className="fret-no">{'EADGBe'[s]}</text></g>)}
    {Array.from({ length: frets }, (_, i) => first + i).map(f => <text key={f} x={x(f)} y={TOP + 5 * ROW + 33} textAnchor="middle" className={[3, 5, 7, 9, 12, 15, 17].includes(f) ? 'fret-no marked' : 'fret-no'}>{f}</text>)}
    {shape.notes.map(n => <g key={n.midi} className={`tone ${n.tone.degree === '1' ? 'root' : n.tone.chord ? 'in-chord' : ''} ${playing === n.midi ? 'playing' : ''}`}><circle cx={x(n.fret)} cy={y(n.string)} r="12.5" /><text x={x(n.fret)} y={y(n.string) + 4.5} textAnchor="middle">{textOf(n, label)}</text></g>)}
  </svg>
}

/** The whole neck, to see where the shape sits and how the next one joins it. */
function Neck({ scale, shape }: { scale: string; shape: ScaleShape }) {
  const roots = scaleTones(scale), x = (f: number) => 8 + f * 20, y = (s: number) => 8 + (5 - s) * 9, here = new Set(shape.notes.map(n => n.midi))
  return <svg className="neck" viewBox="0 0 364 74" aria-hidden="true">
    <rect x={x(shape.low) - 9} y="1" width={(shape.high - shape.low) * 20 + 18} height="59" rx="5" className="here" />
    {Array.from({ length: 18 }, (_, f) => <line key={f} x1={x(f) + 10} x2={x(f) + 10} y1="8" y2="53" className={f ? 'fret' : 'nut'} />)}
    {[0, 1, 2, 3, 4, 5].map(s => <g key={s}><line x1="18" x2="358" y1={y(s)} y2={y(s)} className="string" />
      {Array.from({ length: 18 }, (_, f) => { const midi = [40, 45, 50, 55, 59, 64][s] + f, tone = roots.find(t => t.pitch === midi % 12), on = here.has(midi) && shape.notes.some(n => n.string === s && n.fret === f); return tone && <circle key={f} cx={x(f)} cy={y(s)} r={on ? 3.6 : 2.2} className={(on ? 'on ' : '') + (tone.degree === '1' ? 'root' : '')} /> })}</g>)}
    {[3, 5, 7, 9, 12, 15, 17].map(f => <text key={f} x={x(f)} y="71" textAnchor="middle" className="fret-no">{f}</text>)}
  </svg>
}

/** Plays the shape up and down, two notes on a beat, and shows which note sounds. */
function useListen(shape: ScaleShape) {
  const [playing, setPlaying] = useState<number>(), stop = useRef<(() => void) | null>(null)
  const halt = () => { stop.current?.(); stop.current = null; setPlaying(undefined) }
  useEffect(() => halt, [shape])
  const play = async () => {
    halt()
    let live = true
    const parts: (() => void)[] = []
    stop.current = () => { live = false; parts.forEach(p => p()) }
    const ctx = await metronome.context()
    if (!live) return
    const up = shape.notes.map(n => n.midi), line = [...up, ...up.slice(0, -1).reverse()], gap = 30 / Math.min(140, Math.max(60, metronome.state.config.bpm)), start = ctx.currentTime + 0.05
    line.forEach((note, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain(), t = start + i * gap
      osc.type = 'triangle'; osc.frequency.value = 440 * 2 ** ((note - 69) / 12)
      gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(0.25, t + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, t + gap * 1.4)
      osc.connect(gain).connect(ctx.destination); osc.start(t); osc.stop(t + gap * 1.5)
      const show = setTimeout(() => setPlaying(note), (t - ctx.currentTime) * 1000)
      parts.push(() => { clearTimeout(show); osc.stop() })
    })
    const done = setTimeout(halt, (start + line.length * gap - ctx.currentTime) * 1000)
    parts.push(() => clearTimeout(done))
  }
  return { playing, listening: playing !== undefined, toggle: () => { if (stop.current) halt(); else void play().catch(halt) } }
}

// ---------- What was practiced ----------

const SEND_EVERY = 15
/** Counts the time on a shape while it is being played. Returns a mark for a change of shape by the metronome: then the shape counts, however short. */
function usePlayed(scale: string, shape: string, playing: boolean) {
  const { trackScale } = useStore(), byMetronome = useRef(false)
  useEffect(() => {
    byMetronome.current = false
    if (!playing) return
    let from = performance.now(), counted = false
    const time = () => Math.round((performance.now() - from) / 1000)
    const count = () => { const seconds = Math.min(time(), MAX_PLAY); if (seconds < 1) return; from = performance.now(); counted = true; trackScale({ scale, shape, seconds, at: Date.now() }) }
    const timer = setInterval(() => { if (time() >= (counted ? SEND_EVERY : MIN_STAY)) count() }, 1000)
    return () => { clearInterval(timer); if (counted || byMetronome.current) count() }
  }, [scale, shape, playing])
  return byMetronome
}
const daysAgo = (c: ScaleCount, today: string) => Math.max(0, Math.round((Date.parse(today) - Date.parse(localDate(new Date(c.lastAt)))) / 86_400_000))
const agoShort = (n: number) => (n === 0 ? 'today' : n < 14 ? `${n} d` : n < 60 ? `${Math.floor(n / 7)} wk` : `${Math.floor(n / 30)} mo`)
const agoSpoken = (n: number) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`)
/** When each shape of each scale was last played. A tap opens it. */
export function ScaleGrid({ onOpen }: { onOpen?: (scale: string, shape: string) => void }) {
  const { data } = useStore(), today = useToday(), scales = playedScales(data.scales), next = scales.length > 0 && nextShape(data.scales, scales)
  const open = onOpen ?? ((scale: string, shape: string) => { remember({ last: scale, shape }); go('scales') })
  const name = (scale: string, shape: string) => `${scaleLabel(scale)}, ${shapeLabel(shape, parseScale(scale)!.kind.minor)}`
  return <Panel title="Scales practiced">{next ? <div className="pad"><table className="scale-grid"><thead><tr><th scope="col">Shape</th>{[...'CAGED'].map(n => <th key={n} scope="col">{n}</th>)}</tr></thead>
    <tbody>{scales.map(scale => <tr key={scale}><th scope="row">{scaleLabel(scale)}<small>{minutesText(Math.max(1, Math.round(data.scales.filter(c => c.scale === scale).reduce((n, c) => n + c.seconds, 0) / 60)))}</small></th>
      {[...'CAGED'].map(shape => { const c = data.scales.find(x => x.scale === scale && x.shape === shape), ago = c && daysAgo(c, today)
        return <td key={shape}><button className={ago === undefined ? '' : ago < 7 ? 'fresh' : 'old'} aria-label={`${name(scale, shape)}: ${ago === undefined ? 'not yet' : agoSpoken(ago)}`} onClick={() => open(scale, shape)}>{ago === undefined ? '–' : agoShort(ago)}</button></td> })}</tr>)}</tbody></table>
    <button className="secondary" onClick={() => open(next.scale, next.shape)}>Next: {name(next.scale, next.shape)}</button></div>
    : <p className="empty">Play a scale with the metronome or in a session, and it shows here.</p>}</Panel>
}

// ---------- The view ----------

function FreeKeys() {
  useKeys({ forward: () => moveScale(1), back: () => moveScale(-1), other: scaleLetter })
  return null
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** The key in a menu and the usual scales as buttons, with the rest behind "More". `seven` leaves out scales that have no seventh chords. */
export function ScalePicker({ value, onChange, none, seven }: { value: string; onChange: (ref: string) => void; none?: boolean; seven?: boolean }) {
  const s = parseScale(value), root = s?.root ?? 'A', fits = scaleKinds.filter(k => !seven || k.degrees.split(' ').length === 7), main = fits.filter(k => mainKinds.includes(k)), more = fits.filter(k => !main.includes(k))
  const set = (id: string) => onChange(id && scaleRef(root, id)), other = !!s && !main.includes(s.kind)
  return <div className="scale-pick" role="group" aria-label="Scale">
    <select aria-label="Key" value={root} disabled={!s} onChange={e => onChange(scaleRef(e.target.value, s!.kind.id))}>{NOTES.map(n => <option key={n} value={n}>{keyName(n, !!s?.kind.minor)}</option>)}</select>
    {none && <button type="button" className={s ? '' : 'on'} aria-pressed={!s} onClick={() => set('')}>None</button>}
    {main.map(k => <button type="button" key={k.id} className={s?.kind === k ? 'on' : ''} aria-pressed={s?.kind === k} onClick={() => set(k.id)}>{cap(k.name)}</button>)}
    <select aria-label="More scales" className={other ? 'on' : ''} value={other ? s.kind.id : ''} onChange={e => { if (e.target.value) set(e.target.value) }}><option value="">More…</option>{more.map(k => <option key={k.id} value={k.id}>{cap(k.name)}</option>)}</select></div>
}

/** Adds one shape or all five to today's practice, or opens what is there already. */
function AddScale({ scale, shape }: { scale: string; shape: ScaleShape }) {
  const { data } = useStore(), { add } = useAdd(), [busy, setBusy] = useState(false), { root, kind } = parseScale(scale)!
  const button = (label: string, only?: string) => {
    const made = scaleExercise(root, kind.id, only), own = data.exercises.find(e => !e.archived && e.name === made.name)
    return own ? <a className="secondary small" href={'#/exercises/' + own.id} aria-label={`Open ${made.name}`}><Check size={15} /> {label}</a>
      : <button className="secondary small" disabled={busy} aria-label={`Add ${made.name}${only ? '' : ', all five shapes'}`} onClick={async () => { setBusy(true); await add(made); setBusy(false) }}><Plus size={15} /> {label}</button>
  }
  return <div className="actions center"><span className="muted">Add to today</span>{button(shapeLabel(shape.name, kind.minor), shape.name)}{button('All 5 shapes')}</div>
}

/** One scale, a shape at a time. `keys` gives it the arrow keys and pedal while nothing else on the page needs them. */
export function ScaleView({ scale: ref, keys, onChange, seven, adding, playing: inSession = false }: { scale: string; keys?: boolean; /** The clock of a session is running, also without a click. */ playing?: boolean; onChange: (ref: string) => void; seven?: boolean; adding?: boolean }) {
  const { root, kind, shape: only } = parseScale(ref)!, scale = scaleRef(root, kind.id), shapes = scaleShapes(scale), m = useMetronome(), [saved] = useState(prefs)
  const [name, setName] = useState<string>(only ?? saved.shape), [label, setLabel] = useState(saved.label), [every, setEvery] = useState(saved.every), [usePedal, setUsePedal] = useState(saved.pedal)
  const at = Math.max(0, shapes.findIndex(s => s.name === name)), shape = shapes[at], next = shapes[(at + 1) % shapes.length], title = scaleLabel(scale), called = (s: ScaleShape) => shapeLabel(s.name, kind.minor)
  const pick = (to: string) => { setName(to); if (!only) remember({ shape: to }) }
  const move = (by: 1 | -1) => pick(shapes[(at + by + shapes.length) % shapes.length].name)
  const latest = useRef(move); latest.current = move
  const { data } = useStore(), today = useToday(), due = nextShape(data.scales, [scale]), dueShape = !only && due.shape !== shape.name ? shapes.find(s => s.name === due.shape) : undefined
  const byMetronome = usePlayed(scale, shape.name, inSession || (m.running && m.bar >= 0))
  useEffect(() => showScale(by => latest.current(by), usePedal), [usePedal])
  // Bars since the shape last changed. Count-in bars are negative and do not count.
  const [bars, setBars] = useState(0), bar = useRef(-1)
  useEffect(() => {
    if (!m.running || m.bar < 0) { bar.current = -1; setBars(0); return }
    const started = bar.current >= 0 && bar.current !== m.bar
    bar.current = m.bar
    if (!started) return
    if (every && bars + 1 >= every) { byMetronome.current = true; latest.current(1); setBars(0) } else setBars(bars + 1)
  }, [m.running, m.bar])
  const choose = (to: string) => { setBars(0); pick(to) }
  const { playing, listening, toggle } = useListen(useStable(shape)), left = every - bars
  // A run that names the notes of each bar was written for one scale, so it does not go on with another.
  const change = (to: string) => { if (m.run?.stages.some(x => x.prompts.length)) metronome.stop(); onChange(to) }
  return <div className="scale-view">
    <ScalePicker value={scale} onChange={change} seven={seven} />
    <div className="scale-now"><button className="secondary big" aria-label="Previous shape" onClick={() => { setBars(0); move(-1) }}><ChevronLeft size={22} /></button>
      <div aria-live="polite"><strong>{called(shape)}</strong><span className="muted"><span className="nowrap">{title}</span>, <span className="nowrap">{fretRange(shape)}</span></span></div>
      <button className="primary big" aria-label="Next shape" onClick={() => { setBars(0); move(1) }}><span className="hide-small">Next shape</span><ChevronRight size={22} /></button></div>
    <div className="tabs center" role="group" aria-label="Shape, from low to high on the neck">{shapes.map(s => { const c = data.scales.find(x => x.scale === scale && x.shape === s.name), ago = c && daysAgo(c, today)
      return <button key={s.name} aria-pressed={s === shape} className={s === shape ? 'on' : ''} aria-label={`${called(s)}, ${fretRange(s)}, ${ago === undefined ? 'not practiced yet' : `practiced ${agoSpoken(ago)}`}`} onClick={() => choose(s.name)}>{s.name}{kind.minor && <small>m</small>}<span className="ago">{ago === undefined ? 'new' : agoShort(ago)}</span></button> })}</div>
    {!only && <p className="next-shape">{dueShape && <button className="subtle" onClick={() => choose(dueShape.name)}>Practice next: {called(dueShape)}</button>}</p>}
    <Fretboard shape={shape} label={label} name={`${title}, ${called(shape)}`} playing={playing} />
    <p className="hint center"><span className="key root" /> Root <span className="key in-chord" /> 3rd, 5th{every > 0 && m.running && m.bar >= 0 && <strong> · {called(next)} in {plural(left, 'bar')}</strong>}</p>
    <Neck scale={scale} shape={shape} />
    <div className="actions center"><label className="inline">Show<select value={label} onChange={e => { const l = e.target.value as Label; setLabel(l); remember({ label: l }) }}><option value="fingers">Fingers</option><option value="notes">Notes</option><option value="degrees">Degrees</option></select></label>
      <label className="inline">Next shape<select aria-label="When the metronome changes the shape" value={every} onChange={e => { const n = Number(e.target.value); setEvery(n); setBars(0); remember({ every: n }) }}><option value={0}>By hand</option>{[2, 4, 8, 16].map(n => <option key={n} value={n}>Every {n} bars</option>)}</select></label>
      <button className="secondary" onClick={toggle}>{listening ? <><Square size={14} /> Stop</> : <><Play size={16} /> Hear it</>}</button></div>
    {adding && <AddScale scale={scale} shape={shape} />}
    {!keys && <label className="checkbox-line center"><input type="checkbox" checked={usePedal} onChange={e => { setUsePedal(e.target.checked); remember({ pedal: e.target.checked }) }} /> Pedal changes the shape</label>}
    {keys && !m.run && <FreeKeys />}
  </div>
}
/** Shapes are worked out again on every render. This keeps the same object while the contents are the same. */
function useStable<T>(value: T): T {
  const ref = useRef(value)
  if (JSON.stringify(ref.current) !== JSON.stringify(value)) ref.current = value
  return ref.current
}

/**
 * The scale of an exercise. An exercise that is named after one scale keeps it: other scales can be looked at, and added.
 * Any other exercise remembers what is chosen here. Scale exercises without a scale can be given one.
 */
export function ExerciseScale({ exercise: e, keys, playing }: { exercise: Exercise; keys?: boolean; playing?: boolean }) {
  const { saveExercise } = useStore(), [scale, setScale] = useState(e.scale), saving = useRef(Promise.resolve())
  if (!parseScale(scale)) return e.category !== 'scales' ? null : <ScalePicker value="" none onChange={ref => { setScale(ref); void saveExercise(e.id, { ...exerciseInput(e), scale: ref }) }} />
  const change = (ref: string) => {
    setScale(ref)
    // One after the other, so that the last choice is the one that stays.
    if (!isFixedScale(e)) saving.current = saving.current.then(async () => { await saveExercise(e.id, { ...exerciseInput(e), scale: ref }) })
  }
  return <ScaleView scale={scale} keys={keys} playing={playing} onChange={change} seven={needsSeven(e.steps)} adding={keys} />
}

/** For adding: a scale, then all five shapes or one of them. */
export function ScaleForm({ onDone }: { onDone: () => void }) {
  const { data } = useStore(), { add } = useAdd(), [id] = useState(newId), [busy, setBusy] = useState(false), [scale, setScale] = useState('A|blues'), [only, setOnly] = useState<string>()
  const { root, kind } = parseScale(scale)!, made = scaleExercise(root, kind.id, only), own = data.exercises.find(e => !e.archived && e.name === made.name)
  return <><ScalePicker value={scale} onChange={setScale} />
    <div className="tabs" role="group" aria-label="Shape"><button type="button" className={only ? '' : 'on'} aria-pressed={!only} onClick={() => setOnly(undefined)}>All 5 shapes</button>{[...'CAGED'].map(n => <button type="button" key={n} aria-pressed={only === n} aria-label={shapeLabel(n, kind.minor)} className={only === n ? 'on' : ''} onClick={() => setOnly(n)}>{n}{kind.minor && <small>m</small>}</button>)}</div>
    {own ? <a className="secondary full" href={'#/exercises/' + own.id} onClick={onDone}>Open {own.name}</a> : <button className="primary full" disabled={busy} onClick={async () => { setBusy(true); if (await add(made, undefined, id)) onDone(); setBusy(false) }}>Add {made.name}</button>}</>
}

export function ScalesPage() {
  const [scale, setScale] = useState(() => (parseScale(prefs().last) ? prefs().last : 'A|blues')), [opened, setOpened] = useState(0)
  const show = (ref: string) => { setScale(ref); remember({ last: ref }) }
  const open = (ref: string, shape: string) => { remember({ shape }); show(ref); setOpened(n => n + 1); scrollTo({ top: 0, behavior: 'smooth' }) }
  return <><PageHead title="Scales" />
    <Panel><div className="pad"><ScaleView key={opened} scale={scale} keys adding onChange={show} /><MiniMetronome /></div></Panel>
    <ScaleGrid onOpen={open} /></>
}
