import { useEffect, useRef, useState } from 'react'
import { Minus, Play, Plus, Square } from 'lucide-react'
import { accents, applyDrill, drills, MAX_BPM, metronome, MIN_BPM, tapError, tapStats, tapTempo, useMetronome, type Accent, type MetronomeConfig, type Placement } from './metronome'
import { PageHead, Panel } from './ui'

const accentName: Record<Accent, string> = { accent: 'accented', normal: 'normal', quiet: 'quiet', mute: 'muted' }

function TempoRow() {
  const { config } = useMetronome(), taps = useRef<number[]>([])
  const step = (n: number) => metronome.configure({ bpm: config.bpm + n })
  return <div className="tempo-row">
    <button className="icon ring" aria-label="Slower by 1" onClick={() => step(-1)}><Minus size={18} /></button>
    <input aria-label="Tempo in BPM" type="range" min={MIN_BPM} max={MAX_BPM} value={config.bpm} onChange={e => metronome.configure({ bpm: Number(e.target.value) })} />
    <button className="icon ring" aria-label="Faster by 1" onClick={() => step(1)}><Plus size={18} /></button>
    <button className="secondary" onClick={() => { taps.current = [...taps.current.slice(-8), performance.now()]; const bpm = tapTempo(taps.current); if (bpm) metronome.configure({ bpm }) }}>Tap tempo</button>
  </div>
}

/** The small one that sits inside a guided session. It shares its settings with the full page. */
export function MiniMetronome({ bpm }: { bpm?: number }) {
  const m = useMetronome()
  useEffect(() => { if (bpm) metronome.configure({ bpm }) }, [bpm])
  return <div className="drill"><div><strong>Metronome</strong><p>{m.running ? `${m.bpm} BPM${m.silent ? ', silent beat' : ''}` : `${m.config.bpm} BPM`}</p></div><div className="actions">
    <button className="icon ring" aria-label="Slower by 2" onClick={() => metronome.configure({ bpm: m.config.bpm - 2 })}><Minus size={16} /></button>
    <button className="icon ring" aria-label="Faster by 2" onClick={() => metronome.configure({ bpm: m.config.bpm + 2 })}><Plus size={16} /></button>
    <button className="secondary small" onClick={metronome.toggle}>{m.running ? 'Stop' : 'Start'}</button></div></div>
}

export function MetronomePage({ start }: { start?: number }) {
  const m = useMetronome(), c = m.config
  const set = (change: Partial<MetronomeConfig>) => metronome.configure(change)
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
    <Panel title="Pulse drills" sub="Move while you play: tap a foot, sway, or walk in place"><div className="drills">{drills.map((d, i) => <button key={d.name} className={'drill-card ' + (drill === i ? 'on' : '')} aria-pressed={drill === i} onClick={() => { setDrill(i); metronome.configure(applyDrill(c, d.set)) }}><strong>{d.name}</strong><span>{d.how}</span></button>)}</div></Panel>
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
  const tap = () => { const e = tapError(performance.now(), metronome.beatTimes); if (e !== null) setErrors(x => [...x.slice(-31), e]) }
  const last = errors.at(-1), stats = tapStats(errors)
  return <Panel title="Timing check" sub="Tap along, silent beats included"><div className="metro-main">
    <button className="secondary big wide tap" disabled={!m.running} onPointerDown={e => { e.preventDefault(); tap() }} onKeyDown={e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tap() } }}>{m.running ? 'Tap on each beat' : 'Start the metronome first'}</button>
    <svg className="timing" viewBox="-160 0 320 36" role="img" aria-label="Recent taps, from early on the left to late on the right"><line x1="-150" x2="150" y1="18" y2="18" /><line x1="0" x2="0" y1="4" y2="32" className="zero" />{errors.slice(-12).map((e, i, a) => <circle key={i} cx={Math.max(-150, Math.min(150, e))} cy="18" r="5" opacity={(i + 1) / a.length} />)}</svg>
    <p className="hint center">{stats && last !== undefined ? <>Last tap {Math.abs(Math.round(last))} ms {last < 0 ? 'early' : 'late'}. {errors.length >= 8 && <>Steadiness: ±{stats.spread} ms.</>}</> : 'Early taps show on the left, late ones on the right.'}</p>
    <p className="hint center">Wireless headphones add a delay, so trust the steadiness figure more than early or late.</p>
  </div></Panel>
}
