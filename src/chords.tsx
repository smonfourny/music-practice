import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Heart, Play, Plus } from 'lucide-react'
import { allVoicings, chordLabel, describe, identify, isKind, midi, nextChord, NOTES, parseRef, playabilityProblems, qualities, searchChords, shapeKinds, typeGroup, typeGroups, type Library, type ShapeKind, type Voicing } from '../shared/chords'
import { isChordWork, type CustomChord, type Exercise } from '../shared/domain'
import { metronome, useMetronome } from './metronome'
import { MiniMetronome } from './metronome-view'
import { exerciseInput, newId, useStore } from './store'
import { ConfirmButton, Dialog, PageHead, Panel, plural } from './ui'

let loading: Promise<Library> | undefined
const loadLibrary = () => (loading ??= fetch('/chords.json').then(r => { if (!r.ok) throw new Error(); return r.json() as Promise<Library> }).catch(e => { loading = undefined; throw e }))
function useLibrary() {
  const [library, setLibrary] = useState<Library | null>(null), [failed, setFailed] = useState(false)
  useEffect(() => { loadLibrary().then(setLibrary, () => setFailed(true)) }, [])
  return { library, failed }
}
const customRef = (id: string) => 'custom_' + id
type Named = Voicing & { ref: string; label: string }
function resolve(ref: string, library: Library | null, custom: CustomChord[]): Named | null {
  const own = custom.find(c => customRef(c.id) === ref)
  if (own) return { ref, label: own.name, frets: own.frets, fingers: own.fingers }
  const p = parseRef(ref)
  if (!p || p.frets.length !== 6) return null
  const code = p.frets.map(f => (f < 0 ? 'x' : f)).join('-'), found = library?.[p.root]?.[p.suffix]?.find(v => v[0] === code)
  return { ref, label: describe(p.root, p.suffix, p.frets).label, frets: p.frets, fingers: found ? [...found[1]].map(Number) : [0, 0, 0, 0, 0, 0] }
}

async function strum(frets: number[]) {
  const ctx = await metronome.context()
  midi(frets).forEach((note, i) => {
    const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime + 0.02 + i * 0.045
    osc.type = 'triangle'; osc.frequency.value = 440 * 2 ** ((note - 69) / 12)
    gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(0.16, t + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.8)
    osc.connect(gain).connect(ctx.destination); osc.start(t); osc.stop(t + 1.9)
  })
}

export function ChordDiagram({ frets, fingers, label }: Voicing & { label: string }) {
  const fretted = frets.filter(f => f > 0), high = Math.max(0, ...fretted), start = high <= 4 ? 1 : Math.min(...fretted), rows = Math.max(4, high - start + 1)
  const x = (s: number) => 22 + s * 16, y = (row: number) => 24 + row * 20
  const barres = [1, 2, 3, 4].flatMap(g => {
    const at = frets.flatMap((f, s) => (f > 0 && fingers[s] === g ? [s] : []))
    return at.length > 1 && at.every(s => frets[s] === frets[at[0]]) ? [{ g, from: at[0], to: at.at(-1)!, fret: frets[at[0]] }] : []
  })
  const spoken = frets.map((f, s) => `${['low E', 'A', 'D', 'G', 'B', 'high E'][s]} ${f < 0 ? 'muted' : f === 0 ? 'open' : `fret ${f}${fingers[s] ? ` finger ${fingers[s]}` : ''}`}`).join(', ')
  return <svg className="chord" viewBox={`0 0 124 ${y(rows) + 8}`} role="img" aria-label={`${label}: ${spoken}`}>
    {frets.map((_, s) => <line key={s} x1={x(s)} x2={x(s)} y1={y(0)} y2={y(rows)} className="string" />)}
    {Array.from({ length: rows + 1 }, (_, r) => <line key={r} x1={x(0)} x2={x(5)} y1={y(r)} y2={y(r)} className={r === 0 && start === 1 ? 'nut' : 'fret'} />)}
    {start > 1 && <text x="11" y={y(0) + 14} textAnchor="end" className="fret-no">{start}</text>}
    {frets.map((f, s) => f <= 0 && <text key={s} x={x(s)} y="17" textAnchor="middle" className="mark">{f < 0 ? '×' : '○'}</text>)}
    {barres.map(b => <line key={b.g} x1={x(b.from)} x2={x(b.to)} y1={y(b.fret - start) + 10} y2={y(b.fret - start) + 10} className="barre" />)}
    {frets.map((f, s) => f > 0 && <g key={s}><circle cx={x(s)} cy={y(f - start) + 10} r="7" />{!!fingers[s] && <text x={x(s)} y={y(f - start) + 13.5} textAnchor="middle" className="finger">{fingers[s]}</text>}</g>)}
  </svg>
}

/** The chords linked to an exercise. */
export function ChordStrip({ refs, onRemove }: { refs: string[]; onRemove?: (ref: string) => void }) {
  const { data } = useStore(), { library } = useLibrary()
  const list = refs.map(r => resolve(r, library, data.customChords)).filter(c => c !== null)
  if (!list.length) return null
  return <div className="chord-strip">{list.map(c => <figure key={c.ref}><button className="chord-play" aria-label={`Play ${c.label}`} onClick={() => void strum(c.frets)}><ChordDiagram {...c} /></button><figcaption>{c.label}{onRemove && <button className="subtle flush" aria-label={`Unlink ${c.label}`} onClick={() => onRemove(c.ref)}>Remove</button>}</figcaption></figure>)}</div>
}

/** Moves a voicing into the set that is being learned, on to the learned ones, or out of both. */
function StatusButtons({ chord: { ref, label } }: { chord: Named }) {
  const { data, setChordStatus } = useStore(), status = data.chordStatus[ref]
  return <div className="chord-status">
    {status === 'learning' ? <button className="secondary small" aria-label={`Learned ${label}`} onClick={() => void setChordStatus(ref, 'learned')}>Learned it</button>
      : <button className="secondary small" aria-label={`${status ? 'Learn again' : 'Learn'} ${label}`} onClick={() => void setChordStatus(ref, 'learning')}>{status ? 'Learn again' : 'Learn'}</button>}
    {status && <button className="subtle flush" aria-label={`Take ${label} off the list`} onClick={() => void setChordStatus(ref, null)}>Take off</button>}</div>
}

/** Finds chords by name. Each result has a button that belongs to where it is used. */
function ChordSearch({ children }: { children: (c: Named) => ReactNode }) {
  const { data } = useStore(), { library, failed } = useLibrary(), [query, setQuery] = useState('')
  const list = useMemo(() => (library ? searchChords(library, query) : []), [library, query])
  const own = data.customChords.filter(c => query && c.name.toLowerCase().startsWith(query.trim().toLowerCase())).flatMap(c => resolve(customRef(c.id), library, data.customChords) ?? [])
  return <><label>Chord name<input type="search" autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. Bm7, F#, Cadd9" autoCapitalize="off" autoCorrect="off" spellCheck={false} /></label>
    {failed && <p className="notice">The chord library did not load. Check your connection and try again.</p>}
    {library && !list.length && !own.length && <p className="empty">No chord starts with that name.</p>}
    <div className="chord-grid">{[...own, ...list].map(c => <article className="chord-card" key={c.ref}><header><strong>{c.label}</strong>{data.chordStatus[c.ref] && <span className="tag">{data.chordStatus[c.ref] === 'learning' ? 'Learning' : 'Learned'}</span>}</header><ChordDiagram {...c} />{children(c)}</article>)}</div></>
}
export const ChordPicker = ({ chosen, onToggle }: { chosen: string[]; onToggle: (ref: string) => void }) => <ChordSearch>{c => { const on = chosen.includes(c.ref); return <button type="button" className={on ? 'primary small' : 'secondary small'} aria-pressed={on} aria-label={`Use ${c.label}`} onClick={() => onToggle(c.ref)}>{on ? 'Chosen' : 'Choose'}</button> }}</ChordSearch>
/** Voicings by their stored names, in order. */
export function useChords(refs: string[]) {
  const { data } = useStore(), { library } = useLibrary()
  return refs.flatMap(r => resolve(r, library, data.customChords) ?? [])
}
const AddChordsDialog = ({ onClose }: { onClose: () => void }) => <Dialog title="Choose chords to learn" onClose={onClose}><ChordSearch>{c => <StatusButtons chord={c} />}</ChordSearch><button className="primary full" onClick={onClose}>Done</button></Dialog>

/** Prompts changes between the chords in the set. While the metronome runs, they follow its bars. */
function ChordChanges({ chords }: { chords: Named[] }) {
  const m = useMetronome(), [bars, setBars] = useState(2), [[now, next], setPair] = useState<[number, number]>([0, 1])
  const at = useRef({ bar: -1, count: 0 }), size = chords.length
  const move = () => setPair(([, n]) => [n % size, nextChord(size, n % size)])
  useEffect(() => {
    // Count-in bars are negative, and the first bar after them belongs to the chord on screen.
    if (!m.running || m.bar < 0) { at.current = { bar: -1, count: 0 }; return }
    if (at.current.bar >= 0 && at.current.bar !== m.bar && ++at.current.count % bars === 0) move()
    at.current.bar = m.bar
  }, [m.running, m.bar])
  const a = chords[now % size], b = chords[next % size]
  return <div className="changes"><div className="changes-pair"><figure><figcaption>Now</figcaption><strong className="now">{a.label}</strong><ChordDiagram {...a} /></figure><figure className="coming"><figcaption>Next</figcaption><strong>{b.label}</strong><ChordDiagram {...b} /></figure></div>
    <div className="actions center"><button className="primary" onClick={metronome.toggle}>{m.running ? 'Stop' : 'Change in time'}</button><button className="secondary" onClick={move}>Change now</button>
      <label className="inline">Every<select aria-label="Bars for each chord" value={bars} onChange={e => { setBars(Number(e.target.value)); at.current.count = 0 }}>{[1, 2, 4].map(n => <option key={n} value={n}>{plural(n, 'bar')}</option>)}</select></label></div></div>
}

function useLearning() {
  const { data } = useStore()
  return useChords(Object.keys(data.chordStatus).filter(r => data.chordStatus[r] === 'learning'))
}

/** The learning set inside a session: open for chord work, folded away for anything else. */
export function LearningChords({ exercise }: { exercise: Exercise }) {
  const chords = useLearning(), work = isChordWork(exercise), [adding, setAdding] = useState(false), [changing, setChanging] = useState(false)
  if (!chords.length && !work) return null
  return <details className="learning" open={work && !exercise.chords.length}><summary>Chords you are learning ({chords.length})</summary>
    {changing && chords.length > 1 ? <ChordChanges chords={chords} />
      : chords.length ? <div className="chord-strip">{chords.map(c => <figure key={c.ref}><button className="chord-play" aria-label={`Play ${c.label}`} onClick={() => void strum(c.frets)}><ChordDiagram {...c} /></button><figcaption>{c.label}</figcaption><StatusButtons chord={c} /></figure>)}</div>
      : <p className="hint">Choose a few chords, and they will show here whenever you practice chords.</p>}
    <div className="actions">{chords.length > 1 && <button className="secondary small" onClick={() => setChanging(!changing)}>{changing ? 'Show all of them' : 'Practice changes'}</button>}<button className="secondary small" onClick={() => setAdding(true)}><Plus size={15} /> Choose chords</button></div>
    {adding && <AddChordsDialog onClose={() => setAdding(false)} />}</details>
}

const kindName: Record<ShapeKind, string> = { all: 'All, with the root', shell: 'Shells', grip: 'Jazz voicings', rootless: 'Rootless' }
const kindHint: Record<Exclude<ShapeKind, 'all'>, string> = {
  shell: 'The root, the third and the sixth or seventh, and nothing else. Half-diminished and diminished chords keep their flat fifth.',
  grip: 'Four notes or more, none doubled and no open strings, so the shape moves to any key.',
  rootless: 'For playing with a bassist, who has the root. The name is that of the whole chord, whatever note is lowest here.',
}

type Tab = 'learning' | 'learned' | 'browse' | 'favorites' | 'mine'
export function ChordsPage() {
  const { data, favorite, saveExercise, say } = useStore(), { library, failed } = useLibrary()
  const [root, setRoot] = useState('C'), [type, setType] = useState('major'), [bass, setBass] = useState(''), [kind, setKind] = useState<ShapeKind>('all'), [tab, setTab] = useState<Tab>(() => (Object.values(data.chordStatus).includes('learning') ? 'learning' : 'browse'))
  const learning = useLearning(), [adding, setAdding] = useState(false)
  const [linking, setLinking] = useState<Named | null>(null), [editing, setEditing] = useState<CustomChord | 'new' | null>(null)
  // The types and basses to choose from are the ones that have a voicing of the chosen kind.
  const ofKind = useMemo(() => (library ? allVoicings(library).filter(v => v.root === root && isKind(v, kind)) : []), [library, root, kind])
  const ofType = ofKind.filter(v => v.base === type), basses = NOTES.filter(n => n !== root && ofType.some(v => v.bass === n))
  const low = kind === 'rootless' ? 'any' : bass === 'any' || basses.includes(bass) ? bass : root
  const list: Named[] = useMemo(() => tab === 'browse'
    ? ofKind.filter(v => v.base === type && (low === 'any' || v.bass === low))
    : (tab === 'learning' || tab === 'learned' ? Object.keys(data.chordStatus).filter(r => data.chordStatus[r] === tab) : tab === 'favorites' ? data.favorites : data.customChords.map(c => customRef(c.id))).map(r => resolve(r, library, data.customChords)).filter(c => c !== null), [tab, library, ofKind, type, low, data.favorites, data.customChords, data.chordStatus])
  return <><PageHead title="Chords" sub="Voicings from a hand-made database, each checked for right notes and a playable fingering."><button className="secondary" onClick={() => setAdding(true)}>Choose chords to learn</button><button className="primary" onClick={() => setEditing('new')}><Plus size={17} /> Custom voicing</button></PageHead>
    <div className="tabs" role="group" aria-label="Show">{([['learning', `Learning (${learning.length})`], ['learned', `Learned (${Object.values(data.chordStatus).filter(s => s === 'learned').length})`], ['browse', 'Browse'], ['favorites', `Favorites (${data.favorites.length})`], ['mine', `My voicings (${data.customChords.length})`]] as const).map(([k, l]) => <button key={k} aria-pressed={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'browse' && <><div className="roots" role="group" aria-label="Root note">{NOTES.map(n => <button key={n} aria-pressed={root === n} className={root === n ? 'on' : ''} onClick={() => setRoot(n)}>{chordLabel(n, 'major')}</button>)}</div>
      <div className="form-row"><label>Type<select value={type} onChange={e => setType(e.target.value)}>{typeGroups.map(g => { const some = qualities.filter(q => typeGroup(q) === g && (q.suffix === type || ofKind.some(v => v.base === q.suffix))); return some.length > 0 && <optgroup key={g} label={g}>{some.map(q => <option key={q.suffix} value={q.suffix}>{chordLabel(root, q.suffix)} – {q.name}</option>)}</optgroup> })}</select></label>
        <label>Voicing<select value={kind} onChange={e => setKind(e.target.value as ShapeKind)}>{shapeKinds.map(k => <option key={k} value={k}>{kindName[k]}</option>)}</select></label>
        <label>Bass note<select value={low} disabled={kind === 'rootless'} onChange={e => setBass(e.target.value)}>{kind === 'rootless' ? <option value="any">Left to the bass player</option> : <><option value={root}>{chordLabel(root, 'major')} (the root)</option>{basses.map(b => <option key={b} value={b}>{chordLabel(b, 'major')}, as in {chordLabel(root, `${type}/${b}`)}</option>)}{basses.length > 0 && <option value="any">Any bass note</option>}</>}</select></label></div>
      {kind !== 'all' && <p className="hint">{kindHint[kind]}</p>}</>}
    {tab === 'learning' && learning.length > 1 && <Panel title="Practice changes" sub="Move between the chords you are learning, in time"><ChordChanges chords={learning} /><div className="pad"><MiniMetronome /></div></Panel>}
    {failed && <p className="notice">The chord library did not load. Check your connection and reload the page.</p>}
    {library && !list.length && <Panel><p className="empty">{tab === 'browse' ? ofType.length ? 'No voicing has that bass note.' : ofKind.length ? <>There is no voicing of this kind for {chordLabel(root, type)}. Try {[...new Set(ofKind.map(v => v.base))].slice(0, 12).map(b => <button key={b} className="tag button" onClick={() => setType(b)}>{chordLabel(root, b)}</button>)}</> : 'The library has no voicing of this kind.' : tab === 'learning' ? 'Choose the chords you are working on now. They show up whenever you practice chords.' : tab === 'learned' ? 'Chords you mark as learned are kept here.' : tab === 'favorites' ? 'Select the heart on a voicing to keep it here.' : 'Make a voicing of your own and it will show here.'}</p></Panel>}
    <div className="chord-grid">{list.map(c => {
      const own = data.customChords.find(x => customRef(x.id) === c.ref), loved = data.favorites.includes(c.ref)
      return <article className="chord-card" key={c.ref}><header><strong>{c.label}</strong><button className={'icon ' + (loved ? 'loved' : '')} aria-pressed={loved} aria-label={`Favorite ${c.label}`} onClick={() => void favorite(c.ref, !loved)}><Heart size={17} fill={loved ? 'currentColor' : 'none'} /></button></header>
        <ChordDiagram {...c} /><StatusButtons chord={c} />
        <footer><button className="icon" aria-label={`Play ${c.label}`} onClick={() => void strum(c.frets)}><Play size={16} /></button><button className="subtle flush" onClick={() => setLinking(c)}>Link to exercise</button>{own && <button className="subtle flush" onClick={() => setEditing(own)}>Edit</button>}</footer></article>
    })}</div>
    <p className="hint">Numbers are fingers: 1 index to 4 little finger. Data from <a href="https://github.com/tombatossals/chords-db" target="_blank" rel="noreferrer">chords-db</a> (MIT), with standard jazz shapes added for this app.</p>
    {linking && <Dialog title={`Link ${linking.label}`} onClose={() => setLinking(null)}><p>Choose the exercise that uses this voicing.</p><div className="pick-list">{data.exercises.filter(e => !e.archived).map(e => { const has = e.chords.includes(linking.ref); return <button key={e.id} className="secondary full" disabled={has || e.chords.length >= 40} onClick={async () => { if (await saveExercise(e.id, { ...exerciseInput(e), chords: [...e.chords, linking.ref] })) { say(`Linked to ${e.name}`); setLinking(null) } }}>{e.name}{has && ' (linked)'}</button> })}</div></Dialog>}
    {adding && <AddChordsDialog onClose={() => { setAdding(false); if (learning.length) setTab('learning') }} />}
    {editing && <CustomChordDialog chord={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}</>
}

function CustomChordDialog({ chord, onClose }: { chord?: CustomChord; onClose: () => void }) {
  const { data, save, remove, favorite, setChordStatus, saveExercise } = useStore()
  const [id] = useState(() => chord?.id ?? newId()), [name, setName] = useState(chord?.name ?? ''), [busy, setBusy] = useState(false)
  const [frets, setFrets] = useState(chord?.frets ?? [-1, 3, 2, 0, 1, 0]), [fingers, setFingers] = useState(chord?.fingers ?? [0, 3, 2, 0, 1, 0])
  const problems = playabilityProblems({ frets, fingers }), names = identify(frets), ref = customRef(id)
  const setAt = (list: number[], i: number, v: number) => list.map((x, j) => (j === i ? v : x))
  return <Dialog title={chord ? 'Edit voicing' : 'Custom voicing'} onClose={onClose}><form onSubmit={async e => { e.preventDefault(); setBusy(true); const ok = await save('custom-chords', id, { name, frets, fingers }); setBusy(false); if (ok) onClose() }}>
    <div className="chord-edit"><ChordDiagram frets={frets} fingers={fingers} label={name || 'New voicing'} />
      <table><thead><tr><th>String</th><th>Fret</th><th>Finger</th></tr></thead><tbody>{['E', 'A', 'D', 'G', 'B', 'e'].map((s, i) => <tr key={s}><th>{s}</th>
        <td><select aria-label={`${s} string fret`} value={frets[i]} onChange={e => { const f = Number(e.target.value); setFrets(setAt(frets, i, f)); if (f <= 0) setFingers(setAt(fingers, i, 0)) }}><option value={-1}>Muted</option><option value={0}>Open</option>{Array.from({ length: 24 }, (_, f) => <option key={f} value={f + 1}>{f + 1}</option>)}</select></td>
        <td><select aria-label={`${s} string finger`} value={fingers[i]} disabled={frets[i] <= 0} onChange={e => setFingers(setAt(fingers, i, Number(e.target.value)))}>{['–', 1, 2, 3, 4].map((f, n) => <option key={n} value={n}>{f}</option>)}</select></td></tr>)}</tbody></table></div>
    <p className="hint">Notes: {midi(frets).map(n => NOTES[n % 12]).join(' ') || 'none'}. {names.length ? `Could be ${names.join(', ')}.` : 'No common chord name fits.'}</p>
    {problems.length > 0 && <p className="notice">Hard to play as written: {problems.join('; ')}. You can still save it.</p>}
    <label>Name<input required maxLength={60} value={name} placeholder={names[0]} onChange={e => setName(e.target.value)} /></label>
    {!name && names[0] && <button type="button" className="subtle flush" onClick={() => setName(names[0])}>Use “{names[0]}”</button>}
    <button className="primary full" disabled={busy || frets.every(f => f < 0)}>Save voicing</button>
    {chord && <ConfirmButton confirm="Delete for good?" onConfirm={async () => {
      for (const e of data.exercises.filter(x => x.chords.includes(ref))) await saveExercise(e.id, { ...exerciseInput(e), chords: e.chords.filter(x => x !== ref) })
      if (data.favorites.includes(ref)) await favorite(ref, false)
      if (data.chordStatus[ref]) await setChordStatus(ref, null)
      if (await remove('custom-chords', id)) onClose()
    }}>Delete voicing{data.exercises.some(x => x.chords.includes(ref)) && ` (linked to ${plural(data.exercises.filter(x => x.chords.includes(ref)).length, 'exercise')})`}</ConfirmButton>}
  </form></Dialog>
}
