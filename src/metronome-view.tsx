import { useEffect, useRef, useState } from 'react'
import { Minus, Play, Plus, Square } from 'lucide-react'
import { accents, applyDrill, clampBpm, drillOf, drills, MAX_BPM, metronome, MIN_BPM, tapError, tapStats, tapTempo, useMetronome, type Accent, type MetronomeConfig, type Placement } from './metronome'
import { askNotes, barsAreOpen, isBars, isPlay, notesAsked, parseSteps, stageLines, stagesOf, type Line, unbroken } from './steps'
import { scaleKey, scaleLetter } from './scale-keys'
import { chordLabel } from '../shared/chords'
import { fretOf, noteOrder, placeAt, spotLabel, spotOf, spots, stringNames, type NoteCall, type NoteCount, type Spot } from '../shared/notes'
import { useStore } from './store'
import { PageHead, Panel, useAwake, useKeys } from './ui'

const accentName: Record<Accent, string> = { accent: 'accented', normal: 'normal', quiet: 'quiet', mute: 'muted' }

function TempoRow() {
  const { config } = useMetronome(), taps = useRef<number[]>([])
  const step = (n: number) => metronome.configure({ bpm: config.bpm + n })
  const tap = (at: number) => { taps.current = [...taps.current.slice(-8), at]; const bpm = tapTempo(taps.current); if (bpm) metronome.configure({ bpm }) }
  return <div className="tempo-row">
    <button className="icon ring" aria-label="Slower by 1" onClick={() => step(-1)}><Minus size={18} /></button>
    <input aria-label="Tempo in BPM" type="range" min={MIN_BPM} max={MAX_BPM} value={config.bpm} onChange={e => metronome.configure({ bpm: Number(e.target.value) })} />
    <button className="icon ring" aria-label="Faster by 1" onClick={() => step(1)}><Plus size={18} /></button>
    <button className="secondary" onPointerDown={e => tap(e.timeStamp)} onKeyDown={e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tap(e.timeStamp) } }}>Tap tempo</button>
  </div>
}

const BARS = 'practice-room-stage-bars'
const savedBars = () => { try { return Number(localStorage.getItem(BARS)) || 16 } catch { return 16 } }
/** Starts the exercise's own metronome run. False when its steps name no pattern. */
export function runExercise({ steps, bpm, scale }: { steps: string; bpm?: number; scale?: string }, notes: NoteCount[], stage = 0) {
  const stages = stagesOf(steps, { bpm: bpm ?? metronome.state.config.bpm, bars: savedBars(), scale, notes })
  if (stages.length) metronome.startRun(stages, stage)
  return stages.length > 0
}

/** How to do an exercise. The patterns named in the text are buttons: a stage starts the run there, others just play. */
export function Steps({ exercise: e }: { exercise: { steps: string; bpm?: number; scale?: string } }) {
  const { data } = useStore(), m = useMetronome(), lines = parseSteps(e.steps), stages = stageLines(lines), now = m.running ? drillOf(m.config) : undefined
  const show = (l: Line) => l.parts.map((p, i) => {
    if (!p.tag) return <span key={i}>{p.text}</span>
    const { drill, up = 0, bpm } = p.tag, stage = stages.indexOf(l), on = stage >= 0 ? m.run?.index === stage : !m.run && now === drill
    return <button key={i} type="button" className={'drill-link ' + (on ? 'on' : '')} aria-pressed={on} aria-label={`${on ? 'Stop' : 'Start'} the metronome: ${p.text}`} title={drill.how}
      onClick={() => (on ? metronome.stop() : stage >= 0 ? runExercise(e, data.notes, stage) : metronome.startDrill(drill.set, (bpm ?? e.bpm ?? m.config.bpm) + up))}>{on ? <Square size={12} /> : <Play size={12} />} {p.text}</button>
  })
  const steps = lines.filter(l => !l.label)
  const labels = lines.filter(l => l.label && !isBars(l)), numbered = steps.length > 0 && <ol>{steps.map((l, i) => { const below = lines[lines.indexOf(l) + 1]; return <li key={i}>{show(l)}{below && isBars(below) && <small>{below.parts[0]?.text.includes('|') ? 'Shown bar by bar.' : <>In each bar: {show(below)}</>}</small>}</li> })}</ol>
  // The name of a label is lower case in some older texts.
  const table = labels.length > 0 && <dl>{labels.map((l, i) => <div key={i}><dt>{l.label!.charAt(0).toUpperCase() + l.label!.slice(1)}</dt><dd>{show(l)}</dd></div>)}</dl>
  return <div className="steps">{lines.some(isPlay) ? <>{table}{numbered && <details><summary>Details</summary>{numbered}</details>}</> : <>{numbered}{table}</>}</div>
}

type Tempo = { id: string; steps: string; bpm?: number; scale?: string }
/** The tempo of an exercise. A change is heard at once and kept for next time, unless the steps name a tempo of their own. */
function useTempo(e?: Tempo) {
  const m = useMetronome(), { tweakExercise } = useStore(), named = e && stageLines(parseSteps(e.steps))[0]?.parts.find(p => p.tag)?.tag?.bpm
  const kept = e?.bpm ?? m.config.bpm
  const step = (n: number) => {
    if (!e || named) return metronome.configure({ bpm: m.config.bpm + n })
    const bpm = clampBpm(kept + n)
    // A stage may be faster than the exercise itself, so it moves by the same amount.
    metronome.configure({ bpm: m.running ? m.config.bpm + bpm - kept : bpm })
    tweakExercise(e.id, { bpm })
  }
  return { bpm: m.running ? m.config.bpm : named || kept, step, adjustable: m.running || !named }
}
const RunTempo = ({ exercise }: { exercise: Tempo }) => {
  const { bpm, step, adjustable } = useTempo(exercise)
  return <div className="run-tempo" role="group" aria-label="Tempo">{adjustable && <button className="icon ring" aria-label="Slower" onClick={() => step(-2)}><Minus size={20} /></button>}
    <span><strong>{bpm}</strong> BPM</span>{adjustable && <button className="icon ring" aria-label="Faster" onClick={() => step(2)}><Plus size={20} /></button>}</div>
}
/** Natural notes come first. Sharps and flats join when the player says so, also in the middle of a run. */
function NoteChoice({ exercise: e }: { exercise: Tempo }) {
  const { data, tweakExercise } = useStore(), asked = notesAsked(e.steps)
  if (!asked) return null
  const change = () => {
    const { run, bar } = metronome.state, steps = askNotes(e.steps, asked === 'natural' ? 'all' : 'natural'), list = noteOrder(data.notes, asked !== 'natural').map(spotLabel)
    // The note that is being played stays until its bar is over.
    const now = run && bar >= 0 && run.stages[run.index].prompts[bar % run.stages[run.index].prompts.length]
    metronome.reprompt(now ? placeAt([now, ...list.filter(x => x !== now)], bar) : list)
    tweakExercise(e.id, { steps })
  }
  return <button className="secondary small note-choice" onClick={change}>{asked === 'natural' ? <><Plus size={15} /> Add sharps and flats</> : 'Natural notes only'}</button>
}

let markMissed: (() => void) | null = null
/** Counts each note once its bar is over. "Missed" is optional, and brings the note back a few bars later and first in the next run. */
function NoteTracker() {
  const m = useMetronome(), run = m.run!, { trackNotes } = useStore(), [, redraw] = useState(0)
  type Bar = { stage: number; bar: number; spot: Spot; missed: boolean; at?: number }
  const now = useRef<Bar>(undefined), before = useRef<Bar>(undefined)
  const call = (b: Bar): NoteCall => ({ ...b.spot, at: b.at!, missed: b.missed })
  useEffect(() => {
    const last = now.current, { prompts } = run.stages[run.index]
    if (last?.bar === m.bar && last.stage === run.index) return
    // Only a bar that was followed by the next one was played to its end.
    const over = last && (m.bar === last.bar + 1 && run.index === last.stage || m.bar === 0 && run.index === last.stage + 1)
    if (over) { last.at = Date.now(); trackNotes([call(last)]) }
    before.current = over ? last : undefined
    const spot = m.bar >= 0 ? spotOf(prompts[m.bar % prompts.length]) : undefined
    now.current = spot && { stage: run.index, bar: m.bar, spot, missed: false }
    redraw(n => n + 1)
  }, [m.bar, run.index])
  // On the first beat of a bar, a hand that reaches for the button is still thinking of the bar before.
  const target = m.beat === 0 && before.current ? before.current : now.current
  const mark = () => {
    if (!target) return
    target.missed = !target.missed
    if (target.at) trackNotes([call(target)])
    if (target.missed) {
      const { prompts } = run.stages[run.index], at = Math.max(0, m.bar) % prompts.length, ahead = [...prompts.slice(at), ...prompts.slice(0, at)]
      metronome.reprompt(placeAt([...ahead.slice(0, 4), spotLabel(target.spot), ...ahead.slice(4)], Math.max(0, m.bar)))
    }
    redraw(n => n + 1)
  }
  useEffect(() => { markMissed = mark; return () => { markMissed = null } })
  return <button className="secondary missed" aria-pressed={!!target?.missed} disabled={!target} title="Or press M" onClick={mark}>{target ? `${target.missed ? 'Marked as missed' : 'Missed'}: ${chordLabel(target.spot.note, 'major')} on ${stringNames[target.spot.string]}` : 'Missed it'}</button>
}

/** Where on the neck the notes of an exercise have been asked for. It shows places, not names, so it gives nothing away. */
export function NotesMap({ exercise: e }: { exercise: { steps: string } }) {
  const { data } = useStore(), asked = notesAsked(e.steps)
  if (!asked) return null
  const x = (f: number) => 24 + f * 30, y = (s: number) => 12 + (5 - s) * 17, list = spots(asked === 'natural').map(s => ({ s, c: data.notes.find(n => n.note === s.note && n.string === s.string) }))
  const done = list.filter(l => l.c).length, missed = list.filter(l => l.c?.missed).length
  return <figure className="notes-map"><figcaption><strong>{done} of {list.length} notes practiced</strong>{missed > 0 && ` · ${missed} missed last time`}</figcaption>
    <svg viewBox="0 0 372 122" role="img" aria-label={`Neck from the open strings to fret 11. ${done} of ${list.length} notes practiced, ${missed} missed last time.`}>
      {stringNames.map((n, s) => <line key={n} x1="39" x2="369" y1={y(s)} y2={y(s)} className="string" />)}
      {Array.from({ length: 12 }, (_, f) => <line key={f} x1={x(f) + 15} x2={x(f) + 15} y1={y(5)} y2={y(0)} className={f ? 'fret' : 'nut'} />)}
      {stringNames.map((n, s) => <text key={n} x="5" y={y(s) + 4} textAnchor="middle">{'EADGBe'[s]}</text>)}
      {[3, 5, 7, 9].map(f => <text key={f} x={x(f)} y="118" textAnchor="middle">{f}</text>)}
      {list.map(({ s, c }) => <g key={s.note + s.string} className={!c ? 'none' : c.missed ? 'miss' : c.count < 3 ? 'some' : 'many'}><title>{`${spotLabel(s)}: ${c ? `practiced ${c.count} ${c.count === 1 ? 'time' : 'times'}${c.missed ? ', missed last time' : ''}` : 'not yet'}`}</title>
        <circle cx={x(fretOf(s))} cy={y(s.string)} r="6.5" />{c?.missed && <text x={x(fretOf(s))} y={y(s.string) + 3.5} textAnchor="middle">!</text>}</g>)}</svg>
    <p className="legend"><i className="none" /> Not yet <i className="some" /> 1 or 2 times <i className="many" /> 3 or more <i className="miss" /> Missed</p></figure>
}

/** Runs the exercise: what to do now, bar by bar, and what comes next. `keys` lets the arrow keys or a pedal change stage. */
export function Runner({ exercise: e, keys }: { exercise: Tempo; keys?: boolean }) {
  const { data } = useStore(), m = useMetronome(), run = m.run, [bars, setBars] = useState(savedBars)
  const names = stageLines(parseSteps(e.steps)).map(l => l.parts.find(p => p.tag)!.text)
  if (!names.length) return null
  if (!run) return <div className="runner idle"><div><strong>Click</strong><p>{names.filter((n, i) => n !== names[i - 1]).join(', ')}</p></div>
    <div className="actions"><RunTempo exercise={e} /><NoteChoice exercise={e} />{barsAreOpen(e.steps) && <label className="inline">Each for<select aria-label="Bars in each stage" value={bars} onChange={x => { const n = Number(x.target.value); setBars(n); try { localStorage.setItem(BARS, String(n)) } catch { /* Not remembered next time. */ } }}>{[4, 8, 16, 32].map(n => <option key={n} value={n}>{n} bars</option>)}</select></label>}
      <button className="primary" onClick={() => runExercise(e, data.notes)}><Play size={16} /> Run it</button></div></div>
  const { stages, index, hold } = run, stage = stages[index], next = stages[index + 1], bar = Math.max(0, m.bar), prompts = stage.prompts
  return <div className="runner"><div className="runner-head"><span className="eyebrow">Stage {index + 1} of {stages.length}</span><span className="muted">{m.bar < 0 ? 'Count-in' : next && !hold ? `Bar ${Math.min(bar + 1, stage.bars)} of ${stage.bars}` : `Bar ${bar + 1}`}</span></div>
    <h2 aria-live="polite">{stage.drill.name}</h2><p>{stage.text}</p>
    {prompts.length > 0 && <div className="prompt"><strong>{unbroken(prompts[bar % prompts.length])}</strong>{prompts.length > 1 && <span className="muted">Next bar: {unbroken(prompts[(bar + (m.bar < 0 ? 0 : 1)) % prompts.length])}</span>}</div>}
    <div className="actions center"><RunTempo exercise={e} />{notesAsked(e.steps) && <NoteTracker />}<NoteChoice exercise={e} /></div>
    <p className="hint">{!next ? 'This is the last stage. It goes on until you stop.' : hold ? 'It stays on this stage until you let it go on.' : `Then: ${next.drill.name}${next.bpm !== stage.bpm ? ` at ${next.bpm} BPM` : ''}.`}</p>
    <div className="actions center"><button className="secondary" onClick={() => metronome.goTo(index - 1)} disabled={!index}>Back a stage</button><button className="secondary" onClick={() => metronome.goTo(index)}>Repeat</button>
      {next && <button className="secondary" aria-pressed={hold} onClick={() => metronome.holdStage(!hold)}>{hold ? 'Go on by itself' : 'Stay here'}</button>}{next && <button className="secondary" onClick={() => metronome.goTo(index + 1)}>Next stage</button>}
      <button className="primary" onClick={metronome.stop}><Square size={14} /> Stop the run</button></div>
    {keys && <RunKeys />}</div>
}
/** What the forward and back keys do during a run. False when there is nothing to do, so the caller can go on. */
export function runKey(direction: 1 | -1) {
  const run = metronome.state.run
  if (!run || (direction > 0 && !run.stages[run.index + 1])) return false
  metronome.goTo(run.index + direction)
  return true
}
/** R repeats the stage, S stays on it. M marks a note as missed. */
export function runLetter(key: string) {
  const run = metronome.state.run, k = key.toLowerCase()
  if (run && k === 'm' && markMissed) { markMissed(); return true }
  if (!run || (k !== 'r' && k !== 's')) return false
  if (k === 'r') metronome.goTo(run.index); else metronome.holdStage(!run.hold)
  return true
}
function RunKeys() {
  useAwake()
  useKeys({ forward: () => scaleKey(1) || runKey(1), back: () => scaleKey(-1) || runKey(-1), space: metronome.stop, other: key => runLetter(key) || scaleLetter(key) })
  return <p className="hint center hide-small">Right arrow or pedal: next stage. Left: back a stage. R repeats, S stays, Space stops.</p>
}

/** The small one that sits inside a guided session. It shares its settings with the full page. */
export function MiniMetronome({ exercise }: { exercise?: Tempo }) {
  const m = useMetronome(), drill = drillOf(m.config), { step } = useTempo(exercise), bpm = exercise?.bpm, running = !!m.run
  useEffect(() => { if (bpm && !running && metronome.state.config.bpm !== bpm) metronome.configure({ bpm }) }, [bpm, running])
  return <div className="drill"><div><strong>Metronome</strong><p>{m.running ? `${m.bpm} BPM${m.silent ? ', silent beat' : ''}` : `${m.config.bpm} BPM`}{drill && drill !== drills[0] && ` · ${drill.name}`}</p></div><div className="actions">
    <button className="icon ring" aria-label="Slower by 2" onClick={() => step(-2)}><Minus size={16} /></button>
    <button className="icon ring" aria-label="Faster by 2" onClick={() => step(2)}><Plus size={16} /></button>
    <button className="secondary small" onClick={metronome.toggle}>{m.running ? 'Stop' : 'Start'}</button></div></div>
}

const pulseSteps = `Play: strum one chord on every beat, whatever the click does.
Goal: eight bars with every click exactly on your strum.
Easier: another drill, or a faster tempo. Shorter gaps are easier.
Pick a drill below and press Start. One bar of count-in shows you where beat 1 is.
Tap your foot on every beat and count aloud, also when nothing sounds.`

export function MetronomePage({ start }: { start?: number }) {
  const m = useMetronome(), c = m.config
  const set = (change: Partial<MetronomeConfig>) => metronome.configure(change)
  // A run belongs to its exercise. Here the settings are the player's own.
  useEffect(() => { if (metronome.state.run) metronome.stop() }, [])
  const [drill, setDrill] = useState<number | null>(start !== undefined && drills[start] ? start : null)
  useEffect(() => { if (start !== undefined && drills[start]) metronome.configure(applyDrill(metronome.state.config, drills[start].set)) }, [start])
  const beats = (n: number) => set({ beats: Array.from({ length: n }, (_, i) => c.beats[i] ?? 'normal') })
  const plain = c.placement === 'beats'
  const Num = ({ label, k, min, max }: { label: string; k: 'everyBars' | 'playBars' | 'silentBars' | 'randomMute' | 'countInBars' | 'stepBpm' | 'stepBars' | 'maxBpm'; min: number; max: number }) =>
    <label>{label}<input key={c[k]} type="number" inputMode="numeric" min={min} max={max} defaultValue={c[k]} onBlur={e => set({ [k]: Math.min(max, Math.max(min, Math.round(Number(e.target.value)) || min)) })} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
  return <><PageHead title="Metronome" sub="Start with every beat, then take clicks away so that the pulse has to come from you." />
    <Panel><div className="metro-main">
      <div className="tempo" aria-live="off">{m.running ? m.bpm : c.bpm}<small>BPM</small></div>
      <TempoRow />
      <div className="beats" role="group" aria-label="Beats. Select one to change its accent.">{c.beats.map((a, i) => <button key={i} disabled={!plain} className={`beat ${plain ? a : 'normal'} ${m.running && m.beat === i ? 'on' : ''}`} aria-label={`Beat ${i + 1}: ${accentName[a]}`}
        onClick={() => set({ beats: c.beats.map((x, j) => (j === i ? accents[(accents.indexOf(x) + 1) % accents.length] : x)) })}><span>{i + 1}</span></button>)}</div>
      <p className="hint center">{m.running ? (m.bar < 0 ? 'Count-in' : m.silent ? `Bar ${m.bar + 1}: keep the pulse yourself` : `Bar ${m.bar + 1}`) : plain ? 'Select a beat to accent, soften or mute it.' : 'This drill decides which beats sound.'}</p>
      <button className="primary big wide" onClick={metronome.toggle}>{m.running ? <><Square size={18} /> Stop</> : <><Play size={18} /> Start</>}</button>
    </div>
      <div className="form-row pad">
        <label>Beats in a bar<select value={c.beats.length} onChange={e => beats(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
        <label>Subdivision<select value={c.subdivision} onChange={e => set({ subdivision: Number(e.target.value) })}>{['None', 'Eighths', 'Triplets', 'Sixteenths', 'Quintuplets', 'Sextuplets'].map((x, i) => <option key={x} value={i + 1}>{x}</option>)}</select></label>
        <label>Volume<input type="range" min="0" max="1" step="0.05" value={c.volume} onChange={e => set({ volume: Number(e.target.value) })} /></label>
      </div>
    </Panel>
    <Panel title="Pulse drills" sub="Move while you play: tap a foot, sway, or walk in place"><div className="pad"><Steps exercise={{ steps: pulseSteps }} /></div><div className="drills">{drills.map((d, i) => <button key={d.name} className={'drill-card ' + (drill === i ? 'on' : '')} aria-pressed={drill === i} onClick={() => { setDrill(i); metronome.configure(applyDrill(c, d.set)) }}><strong>{d.name}</strong><span>{d.how}</span></button>)}</div></Panel>
    <TimingCheck />
    <Panel><details className="pad"><summary>All pattern settings</summary>
      <div className="form-row"><label>Clicks fall on<select value={c.placement} onChange={e => set({ placement: e.target.value as Placement })}><option value="beats">Every beat</option><option value="offbeats">Offbeats</option><option value="backbeat">Beats 2 and 4</option><option value="downbeat">Downbeats only</option></select></label>
        <Num label="Sound one bar in every" k="everyBars" min={1} max={16} /><Num label="Count-in bars" k="countInBars" min={0} max={4} /></div>
      <div className="form-row"><Num label="Bars with click" k="playBars" min={1} max={32} /><Num label="Then silent bars" k="silentBars" min={0} max={32} /><Num label="Random gaps (%)" k="randomMute" min={0} max={90} /></div>
      <div className="form-row"><Num label="Ladder: add BPM" k="stepBpm" min={0} max={20} /><Num label="Every … bars" k="stepBars" min={1} max={64} /><Num label="Up to BPM" k="maxBpm" min={MIN_BPM} max={MAX_BPM} /></div>
    </details></Panel></>
}

function TimingCheck() {
  const m = useMetronome(), [errors, setErrors] = useState<number[]>([])
  useEffect(() => { if (m.running) setErrors([]) }, [m.running])
  const tap = (at: number) => { const e = tapError(at, metronome.beatTimes); if (e !== null) setErrors(x => [...x.slice(-31), e]) }
  const last = errors.at(-1), stats = tapStats(errors)
  return <Panel title="Timing check" sub="Tap along, silent beats included"><div className="metro-main">
    <button className="secondary big wide tap" disabled={!m.running} onPointerDown={e => { e.preventDefault(); tap(e.timeStamp) }} onKeyDown={e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tap(e.timeStamp) } }}>{m.running ? 'Tap on each beat' : 'Start the metronome first'}</button>
    <svg className="timing" viewBox="-160 0 320 36" role="img" aria-label="Recent taps, from early on the left to late on the right"><line x1="-150" x2="150" y1="18" y2="18" /><line x1="0" x2="0" y1="4" y2="32" className="zero" />{errors.slice(-12).map((e, i, a) => <circle key={i} cx={Math.max(-150, Math.min(150, e))} cy="18" r="5" opacity={(i + 1) / a.length} />)}</svg>
    <p className="hint center">{stats && last !== undefined ? <>Last tap {Math.abs(Math.round(last))} ms {last < 0 ? 'early' : 'late'}. {errors.length >= 8 && <>Steadiness: ±{stats.spread} ms.</>}</> : 'Early taps show on the left, late ones on the right.'}</p>
    <p className="hint center">Wireless headphones add a delay, so trust the steadiness figure more than early or late.</p>
  </div></Panel>
}
