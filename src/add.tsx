// Adding something to practice: say what it is, make one or two choices, and it starts today. Every field is in "Custom".
import { useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { chordChanges, DEFAULT_MINUTES, hardPart, isRestDay, quietDay, readyMade, wholeId, wholePieceSteps } from '../shared/domain'
import { parseScale, scaleExercise, scaleLabel } from '../shared/scales'
import type { ExerciseInput } from '../shared/schema'
import { ChordPicker, useChords } from './chords'
import { ExerciseDialog, PieceDialog } from './forms'
import { ScalePicker } from './scales'
import { go, newId, useStore, useToday } from './store'
import { Dialog, Dot, showDate, text, useSubmit } from './ui'

/** `category:<id>` lists what the app has for one category, and takes a name for something of your own. */
export type AddView = 'menu' | 'chords' | 'piece' | 'part' | 'ready' | 'other' | 'custom' | `category:${string}`
type Entry = ExerciseInput & { name: string; category: string }

/** Saves a new exercise. Its category gets the subcategory too, if it was made before that existed. */
export function useAdd() {
  const { data, save, saveExercise, say } = useStore(), today = useToday()
  const home = (id: string) => data.categories.find(c => c.id === id) ?? data.categories.find(c => !c.archived)
  const add = async (e: Entry, day = today, id: string = newId()) => {
    const category = home(e.category), sub = e.subcategory
    if (!category) return false
    const known = !sub || category.id !== e.category || category.subcategories.includes(sub) || category.subcategories.length >= 60
    if (!known && !await save('categories', category.id, { ...category, subcategories: [...category.subcategories, sub] })) return false
    if (!await saveExercise(id, { ...e, category: category.id, startDue: day })) return false
    say(day === today ? 'Added to today.' : `Added. First practice: ${showDate(day)}.`)
    return true
  }
  return { add, home }
}

/** Exercises that come with the app. A new one can join today, or wait for a day on which nothing else is new. */
function ReadyList({ category }: { category?: string }) {
  const { data } = useStore(), today = useToday(), { add, home } = useAdd(), [busy, setBusy] = useState('')
  // Plain scales are left out for one category, because the menus above the list make them. What is not in the library yet comes first. The order stays put while exercises are added.
  const [list] = useState(() => { const all = readyMade.filter(e => !category || (e.category === category && !('scale' in e && e.name === scaleLabel(e.scale ?? '')))), has = (e: { name: string }) => data.exercises.some(x => x.name === e.name); return [...all.filter(e => !has(e)), ...all.filter(has)] })
  const later = quietDay(data.exercises, today, d => isRestDay(d, data.settings, data.days.find(p => p.date === d)))
  const start = async (e: Entry, day: string) => { setBusy(e.name); await add(e, day); setBusy('') }
  return <div className="ready">{list.map(e => { const own = data.exercises.find(x => x.name === e.name); return <div className="simple-row" key={e.name}><div className="grow"><strong>{e.name}</strong><p>{e.objective}</p><p className="detail"><Dot category={home(e.category)} />{[home(e.category)?.name, `${e.minutes} min`].filter(Boolean).join(' · ')}</p></div>
    {own ? <a className="secondary small" href={'#/exercises/' + own.id} aria-label={'Open ' + e.name}>Open</a> : <div className="actions"><button className="primary small" disabled={!!busy} aria-label={`Start ${e.name} today`} onClick={() => void start(e, today)}>Start today</button><button className="secondary small" disabled={!!busy} aria-label={`Start ${e.name} later`} onClick={() => void start(e, later)}>{showDate(later, { weekday: 'short', month: 'short', day: 'numeric' })}</button></div>}</div> })}</div>
}

/** Something of your own needs only a name. */
function OwnForm({ category, onDone }: { category?: string; onDone: () => void }) {
  const { data } = useStore(), { add } = useAdd(), [id] = useState(newId), usable = data.categories.filter(c => !c.archived)
  const form = useSubmit(async f => { if (await add({ name: text(f, 'name'), category: category ?? text(f, 'category'), minutes: DEFAULT_MINUTES, mode: 'spaced' }, undefined, id)) onDone() })
  return <form onSubmit={form.onSubmit}><label>What is it called?<input name="name" required maxLength={200} autoFocus={!category} placeholder="e.g. Travis picking" /></label>
    {!category && <label>Where does it belong?<select name="category">{usable.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
    <button className={category ? 'secondary full' : 'primary full'} disabled={form.busy}>Add to today</button></form>
}

/** A key and a scale are enough: the exercise shows all five shapes. */
function ScaleForm({ onDone }: { onDone: () => void }) {
  const { data } = useStore(), { add } = useAdd(), [id] = useState(newId), [busy, setBusy] = useState(false), [scale, setScale] = useState('A|major')
  const { root, kind } = parseScale(scale)!, own = data.exercises.find(e => !e.archived && (e.scale === scale || e.name === scaleLabel(scale)))
  return <><ScalePicker value={scale} onChange={setScale} /><p className="hint">{kind.about} You get its five CAGED shapes on the fretboard.</p>
    {own ? <a className="secondary full" href={'#/exercises/' + own.id} onClick={onDone}>Open {own.name}</a> : <button className="primary full" disabled={busy} onClick={async () => { setBusy(true); if (await add(scaleExercise(root, kind.id), undefined, id)) onDone(); setBusy(false) }}>Add {scaleLabel(scale)} to today</button>}</>
}

function ChordsForm({ onDone }: { onDone: () => void }) {
  const { data } = useStore(), { add } = useAdd(), [id] = useState(newId), [busy, setBusy] = useState(false)
  // Usually these are the chords being learned, so they are chosen already.
  const [refs, setRefs] = useState(() => Object.keys(data.chordStatus).filter(r => data.chordStatus[r] === 'learning').slice(0, 8)), chords = useChords(refs)
  const toggle = (ref: string) => setRefs(r => (r.includes(ref) ? r.filter(x => x !== ref) : [...r, ref]))
  return <><p>Choose two or more. The metronome then tells you when to change.</p>
    {chords.length > 0 && <div className="chips" role="group" aria-label="Chosen chords">{chords.map(c => <button type="button" className="tag button" key={c.ref} aria-label={`Leave out ${c.label}`} onClick={() => toggle(c.ref)}>{c.label} ×</button>)}</div>}
    <button className="primary full" disabled={busy || chords.length < 2 || chords.length > 40} onClick={async () => { setBusy(true); if (await add(chordChanges(chords), undefined, id)) onDone(); setBusy(false) }}>{chords.length < 2 ? 'Choose at least two chords' : 'Add to today'}</button>
    <ChordPicker chosen={refs} onToggle={toggle} /></>
}

function PieceForm({ onDone }: { onDone: () => void }) {
  const { save } = useStore(), { add } = useAdd(), [id] = useState(newId)
  const form = useSubmit(async f => {
    const name = text(f, 'name')
    if (await save('pieces', id, { name, artist: '', notes: '', links: [], archived: false })
      && await add({ name, category: 'repertoire', subcategory: 'Whole piece', steps: wholePieceSteps, minutes: 10, mode: 'spaced', pieceId: id }, undefined, wholeId(id))) onDone()
  })
  return <form onSubmit={form.onSubmit}><label>Title<input name="name" required maxLength={200} autoFocus placeholder="e.g. Blue Bossa" /></label>
    <p className="hint">You start by playing it whole. Mark the hard spots while you play, and each one becomes a passage to practice.</p>
    <button className="primary full" disabled={form.busy}>Add to today</button></form>
}

function PartForm({ pieceId, onDone }: { pieceId?: string; onDone: () => void }) {
  const { data } = useStore(), { add } = useAdd(), [id] = useState(newId), pieces = data.pieces.filter(p => !p.archived && !p.suspendedOn || p.id === pieceId)
  const form = useSubmit(async f => {
    const piece = data.pieces.find(p => p.id === (pieceId ?? text(f, 'piece')))
    if (!piece) return
    const { existing, input } = hardPart(data, data.exercises.find(e => e.id === wholeId(piece.id)) ?? { id: wholeId(piece.id), name: piece.name, pieceId: piece.id, category: 'repertoire', subcategory: 'Whole piece' }, text(f, 'part'))
    if (existing) go('exercises/' + existing.id)
    if (existing || await add(input, undefined, id)) onDone()
  })
  return <form onSubmit={form.onSubmit}>{!pieceId && <label>Piece<select name="piece">{pieces.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    <label>Which part?<input name="part" required maxLength={100} autoFocus placeholder="e.g. bars 12–16, or the bridge" /></label>
    <button className="primary full" disabled={form.busy}>Add to today</button></form>
}

export function AddDialog({ start = 'menu', pieceId, onClose }: { start?: AddView; pieceId?: string; onClose: () => void }) {
  const { data } = useStore(), [view, setView] = useState<AddView>(start)
  const category = view.startsWith('category:') ? data.categories.find(c => c.id === view.slice(9)) : undefined
  if (view === 'custom') return start === 'piece' ? <PieceDialog onClose={onClose} /> : <ExerciseDialog pieceId={pieceId} category={start.startsWith('category:') ? start.slice(9) : undefined} onClose={onClose} />
  const has = (id: string) => data.categories.some(c => c.id === id && !c.archived)
  const tiles = ([['category:scales', 'A scale', 'Any key, in five CAGED shapes', has('scales')], ['chords', 'Chords', 'Changes between chords you choose', true], ['category:rhythm', 'A rhythm', 'Strumming and keeping time', has('rhythm')], ['piece', 'A piece', 'All you need is its title', true],
    ['part', 'Part of a piece', 'A hard spot or a section', data.pieces.some(p => !p.archived && !p.suspendedOn)], ['ready', 'Ready-made exercises', 'Everything the app has', true], ['other', 'Something else', 'Give it a name', true]] as const).filter(t => t[3])
  const views: Record<string, [string, ReactNode]> = {
    menu: ['What do you want to practice?', <div className="tiles">{tiles.map(([to, name, how]) => <button key={to} className="drill-card" onClick={() => setView(to)}><strong>{name}</strong><span>{how}</span></button>)}</div>],
    chords: ['Chord changes', <ChordsForm onDone={onClose} />], piece: ['Add a piece', <PieceForm onDone={onClose} />], part: ['Add part of a piece', <PartForm pieceId={pieceId} onDone={onClose} />],
    ready: ['Ready-made exercises', <><p>Each one comes with steps. Start one today, or later, on the next day without other new material. Once added, an exercise is yours to edit.</p><ReadyList /></>],
    other: ['Something else', <OwnForm onDone={onClose} />],
  }
  const [title, body] = category ? [`Add to ${category.name}`, <>{category.id === 'scales' && <><ScaleForm onDone={onClose} /><h3>Or a ready-made exercise</h3></>}<ReadyList category={category.id} /><h3>Or something of your own</h3><OwnForm category={category.id} onDone={onClose} /></>] : views[view] ?? views.menu
  return <Dialog title={title} onClose={onClose}>
    {start === 'menu' && view !== 'menu' && <button className="subtle flush" onClick={() => setView('menu')}><ChevronLeft size={16} /> Back</button>}
    <div key={view}>{body}</div>
    <button className="subtle flush" onClick={() => setView('custom')}>Custom: set every detail yourself <ChevronRight size={16} /></button></Dialog>
}
