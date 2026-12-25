import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { ratings, type Category, type Log, type Rating } from '../shared/domain'

export const ratingLabel: Record<Rating, string> = { struggled: 'Struggled', 'needs-work': 'Needs work', comfortable: 'Comfortable', solid: 'Solid' }
export const showDate = (date: string, options: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
export function relativeDay(date: string, today: string) {
  const n = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000)
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 1 && n < 14 ? `in ${n} days` : showDate(date)
}
export const minutesText = (n: number) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}`)
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} className="dialog" aria-label={title} onCancel={e => { e.preventDefault(); onClose() }}>
    <div className="dialog-head"><h2>{title}</h2><button type="button" className="icon" aria-label="Close" onClick={onClose}><X /></button></div>
    {children}
  </dialog>
}

export function PageHead({ title, sub, eyebrow, children }: { title: string; sub?: string; eyebrow?: string; children?: ReactNode }) {
  return <div className="headline"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="actions">{children}</div>}</div>
}
export function Panel({ title, sub, side, children }: { title?: ReactNode; sub?: string; side?: ReactNode; children?: ReactNode }) {
  return <section className="panel">{title && <div className="panel-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{side}</div>}{children}</section>
}
export const Dot = ({ category }: { category?: Category }) => <svg className="dot" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="4" fill={category?.color ?? '#a5ada5'} /></svg>

export function RatingPicker({ label, value, onChange }: { label: string; value?: Rating; onChange: (r?: Rating) => void }) {
  return <fieldset className="ratings"><legend>{label}</legend><div className="rating-grid">
    {ratings.map(r => <button type="button" key={r} aria-pressed={value === r} className={value === r ? 'primary small' : 'secondary small'} onClick={() => onChange(value === r ? undefined : r)}>{ratingLabel[r]}</button>)}
  </div></fieldset>
}

/** Asks for a second click instead of opening a dialog. */
export function ConfirmButton({ children, confirm, onConfirm, className = 'subtle danger' }: { children: ReactNode; confirm: string; onConfirm: () => void; className?: string }) {
  const [asking, setAsking] = useState(false)
  // Touching elsewhere does not blur a button on an iPhone, and a question that stays open could be answered by accident.
  useEffect(() => { if (!asking) return; const t = setTimeout(() => setAsking(false), 5000); return () => clearTimeout(t) }, [asking])
  return <button type="button" className={className} onBlur={() => setAsking(false)} onClick={() => (asking ? onConfirm() : setAsking(true))}>{asking ? confirm : children}</button>
}

/** Submits once at a time. */
export function useSubmit(work: (form: FormData) => Promise<unknown>) {
  const [busy, setBusy] = useState(false)
  return { busy, onSubmit: async (e: { preventDefault(): void; currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    setBusy(true)
    try { await work(form) } finally { setBusy(false) }
  } }
}
export const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
export const number = (f: FormData, k: string) => { const v = text(f, k); return v ? Math.round(Number(v)) : undefined }

export function LogRow({ log: l, category, onEdit, showDay }: { log: Log; category?: Category; onEdit: () => void; showDay?: boolean }) {
  const journal = [['Goal', l.goal], ['Obstacle', l.obstacle], ['Strategy', l.strategy], ['Next', l.nextFocus], ['Notes', l.notes]].filter(([, v]) => v)
  return <div className="simple-row log-row"><div className="grow">
    <button className="text-button" onClick={onEdit}>{l.name}{l.section && ` (${l.section})`}</button>
    <p className="detail"><Dot category={category} />{[showDay && showDate(l.date), category?.name, l.startRating && `First try: ${ratingLabel[l.startRating].toLowerCase()}`, l.rating && ratingLabel[l.rating]].filter(Boolean).join(' · ') || 'Free practice'}</p>
    {journal.map(([k, v]) => <p key={k} className="journal"><strong>{k}</strong> {v}</p>)}
  </div><span className="muted nowrap">{[l.minutes && minutesText(l.minutes), l.bpm && `${l.bpm} BPM`].filter(Boolean).join(' · ')}</span></div>
}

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
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || at.closest('textarea, dialog')) return
      // A menu or checkbox keeps the focus after it was used, and the pedal still has to work then.
      if (at.closest('input, select') && !(/^Page/.test(e.key) && at.matches('select, [type=checkbox], [type=radio], [type=range]'))) return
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
