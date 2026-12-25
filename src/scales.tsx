// Scales on the fretboard: five CAGED shapes for each key, and the ways to move between them while playing.
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Play, Square } from 'lucide-react'
import { NOTES } from '../shared/chords'
import type { Exercise } from '../shared/domain'
import { fretRange, keyName, parseScale, scaleExercise, scaleKinds, scaleLabel, scaleRef, scaleShapes, scaleTones, type ScaleNote, type ScaleShape } from '../shared/scales'
import { useAdd } from './add'
import { metronome, useMetronome } from './metronome'
import { MiniMetronome } from './metronome-view'
import { moveScale, scaleLetter, showScale } from './scale-keys'
import { isBars, parseSteps } from './steps'
import { exerciseInput, useStore } from './store'
import { PageHead, Panel, plural, useKeys } from './ui'

// ---------- What is remembered in this browser ----------

type Label = 'fingers' | 'notes' | 'degrees'
type Prefs = { label: Label; every: number; pedal: boolean; last: string; shapes: Record<string, string> }
const STORE = 'practice-room-scales'
function prefs(): Prefs {
  const plain: Prefs = { label: 'fingers', every: 0, pedal: false, last: 'A|major', shapes: {} }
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

// ---------- The view ----------

function FreeKeys() {
  useKeys({ forward: () => moveScale(1), back: () => moveScale(-1), other: scaleLetter })
  return null
}

/** One scale, a shape at a time. `keys` gives it the arrow keys and pedal while nothing else on the page needs them. */
export function ScaleView({ scale, keys, written }: { scale: string; keys?: boolean; written?: boolean }) {
  const shapes = scaleShapes(scale), m = useMetronome(), [saved] = useState(prefs)
  const [name, setName] = useState<string>(saved.shapes[scale] ?? 'E'), [label, setLabel] = useState(saved.label), [every, setEvery] = useState(saved.every), [usePedal, setUsePedal] = useState(saved.pedal)
  const at = Math.max(0, shapes.findIndex(s => s.name === name)), shape = shapes[at], next = shapes[(at + 1) % shapes.length], title = scaleLabel(scale), minor = parseScale(scale)!.kind.minor
  const pick = (to: string) => { setName(to); remember({ shapes: { ...prefs().shapes, [scale]: to } }) }
  const move = (by: 1 | -1) => pick(shapes[(at + by + shapes.length) % shapes.length].name)
  const latest = useRef(move); latest.current = move
  useEffect(() => {
    const go = (by: 1 | -1) => latest.current(by)
    return showScale(go, usePedal)
  }, [usePedal])
  // Bars since the shape last changed. Count-in bars are negative and do not count.
  const [bars, setBars] = useState(0), bar = useRef(-1)
  useEffect(() => {
    if (!m.running || m.bar < 0) { bar.current = -1; setBars(0); return }
    const started = bar.current >= 0 && bar.current !== m.bar
    bar.current = m.bar
    if (!started) return
    if (every && bars + 1 >= every) { latest.current(1); setBars(0) } else setBars(bars + 1)
  }, [m.running, m.bar])
  const choose = (to: string) => { setBars(0); pick(to) }
  const { playing, listening, toggle } = useListen(useStable(shape)), left = every - bars
  return <div className="scale-view">
    <div className="scale-now"><button className="secondary big" aria-label="Previous shape" onClick={() => { setBars(0); move(-1) }}><ChevronLeft size={22} /></button>
      <div aria-live="polite"><strong>{shape.name} shape</strong><span className="muted"><span className="nowrap">{title}</span>, <span className="nowrap">{fretRange(shape)}</span></span></div>
      <button className="primary big" aria-label="Next shape" onClick={() => { setBars(0); move(1) }}><span className="hide-small">Next shape</span><ChevronRight size={22} /></button></div>
    <div className="tabs center" role="group" aria-label="Shape, from low to high on the neck">{shapes.map(s => <button key={s.name} aria-pressed={s === shape} className={s === shape ? 'on' : ''} aria-label={`${s.name} shape, ${fretRange(s)}`} onClick={() => choose(s.name)}>{s.name}{minor && <small>m</small>}</button>)}</div>
    <Fretboard shape={shape} label={label} name={`${title}, ${shape.name} shape`} playing={playing} />
    <Neck scale={scale} shape={shape} />
    <p className="hint center">{every && m.running && m.bar >= 0 ? <strong>{next.name} shape in {plural(left, 'bar')}, {fretRange(next)}</strong> : <>Next: {next.name} shape, {fretRange(next)}</>}</p>
    {written && (shape.name !== 'E') && <p className="hint center">The bar-by-bar prompts begin on the lowest note of the E shape. In this shape, follow the fretboard.</p>}
    <div className="actions center"><label className="inline">Show<select aria-label="What the dots show" value={label} onChange={e => { const l = e.target.value as Label; setLabel(l); remember({ label: l }) }}><option value="fingers">fingers</option><option value="notes">note names</option><option value="degrees">scale degrees</option></select></label>
      <label className="inline">Change shape<select aria-label="When the metronome changes the shape" value={every} onChange={e => { const n = Number(e.target.value); setEvery(n); setBars(0); remember({ every: n }) }}><option value={0}>when I press Next</option>{[2, 4, 8, 16].map(n => <option key={n} value={n}>every {n} bars</option>)}</select></label>
      <button className="secondary" onClick={toggle}>{listening ? <><Square size={14} /> Stop</> : <><Play size={16} /> Hear it</>}</button></div>
    {!keys && <label className="checkbox-line center"><input type="checkbox" checked={usePedal} onChange={e => { setUsePedal(e.target.checked); remember({ pedal: e.target.checked }) }} /> The pedal and arrow keys change the shape</label>}
    <p className="hint center"><span className="key root" /> Root <span className="key in-chord" /> Third and fifth <span className="key" /> Other notes. {label === 'fingers' && '1 is your index finger. Where 1 comes twice on a string, slide it.'}</p>
    <p className="hint center hide-small">{keys ? 'The arrow keys, a pedal, or N and P change the shape.' : 'N and P change the shape too.'}</p>
    {keys && !m.run && <FreeKeys />}
  </div>
}
/** Shapes are worked out again on every render. This keeps the same object while the contents are the same. */
function useStable<T>(value: T): T {
  const ref = useRef(value)
  if (JSON.stringify(ref.current) !== JSON.stringify(value)) ref.current = value
  return ref.current
}

/** Key and scale, in two menus. */
export function ScalePicker({ value, onChange, none }: { value: string; onChange: (ref: string) => void; none?: boolean }) {
  const s = parseScale(value), root = s?.root ?? 'A'
  return <div className="form-row"><label>Key<select value={root} disabled={!s} onChange={e => onChange(scaleRef(e.target.value, s!.kind.id))}>{NOTES.map(n => <option key={n} value={n}>{keyName(n, !!s?.kind.minor)}</option>)}</select></label>
    <label>Scale<select value={s?.kind.id ?? ''} onChange={e => onChange(e.target.value && scaleRef(root, e.target.value))}>{none && <option value="">None</option>}{scaleKinds.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label></div>
}

/** The shapes that belong to an exercise. Scale exercises without a scale can be given one here. */
export function ExerciseScale({ exercise: e, keys }: { exercise: Exercise; keys?: boolean }) {
  const { saveExercise } = useStore(), [choice, setChoice] = useState('A|major')
  if (parseScale(e.scale)) return <ScaleView key={e.scale} scale={e.scale} keys={keys} written={parseSteps(e.steps).some(isBars)} />
  if (e.category !== 'scales') return null
  return <details className="learning"><summary>Show a scale on the fretboard</summary><ScalePicker value={choice} onChange={setChoice} /><button className="secondary" onClick={() => void saveExercise(e.id, { ...exerciseInput(e), scale: choice })}>Show {scaleLabel(choice)}</button></details>
}

export function ScalesPage() {
  const { data } = useStore(), { add } = useAdd(), [scale, setScale] = useState(() => (parseScale(prefs().last) ? prefs().last : 'A|major')), [busy, setBusy] = useState(false)
  const { root, kind } = parseScale(scale)!, own = data.exercises.find(e => !e.archived && e.name === scaleLabel(scale))
  const set = (ref: string) => { setScale(ref); remember({ last: ref }) }
  return <><PageHead title="Scales" sub="Every key in its five CAGED shapes. Move along the neck with Next shape, or let the metronome do it.">
    {own ? <a className="secondary" href={'#/exercises/' + own.id}>Open the exercise</a> : <button className="primary" disabled={busy} onClick={async () => { setBusy(true); await add(scaleExercise(root, kind.id)); setBusy(false) }}>Practice this today</button>}</PageHead>
    <Panel><div className="pad"><ScalePicker value={scale} onChange={set} /><p className="hint">{kind.about} Notes: {scaleTones(scale).map(t => t.name).join(' ')}.</p><ScaleView key={scale} scale={scale} keys /><MiniMetronome /></div></Panel></>
}
