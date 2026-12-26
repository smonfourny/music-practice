// Skipping an exercise for now, and suspending it until it is wanted again.
import { isRestDay, isWhole, OFTEN, resumeDates, skippedDays, type Exercise, type Piece } from '../shared/domain'
import { useStore, useToday } from './store'

export function useSuspend() {
  const { data, save, setSkips, suspendExercise, reschedule, say } = useStore(), today = useToday()
  const pieceOf = (e: Exercise) => (isWhole(e) ? data.pieces.find(p => p.id === e.pieceId) : undefined)
  const suspendPiece = async (p: Piece) => { if (await save('pieces', p.id, { ...p, suspendedOn: today })) say(`${p.name} is suspended. Bring it back from Repertoire.`) }
  const resumePiece = async (p: Piece) => {
    const rest = (d: string) => isRestDay(d, data.settings, data.days.find(x => x.date === d))
    if (!(await save('pieces', p.id, { ...p, suspendedOn: undefined }))) return
    const back = resumeDates(data.exercises.filter(e => e.pieceId === p.id && !e.suspendedOn), today, rest)
    for (const x of back) await reschedule(x.id, x.due)
    say(back.length > 2 ? `Welcome back to ${p.name}. Its passages return two a day.` : `Welcome back to ${p.name}.`)
  }
  return {
    suspendPiece, resumePiece,
    /** A whole piece goes away together with its passages. */
    suspend: async (e: Exercise) => { const p = pieceOf(e); if (p) await suspendPiece(p); else if (await suspendExercise(e.id, today)) say(`${e.name} is suspended. Bring it back from Exercises.`) },
    resume: async (e: Exercise) => { const p = pieceOf(e); if (p?.suspendedOn) await resumePiece(p); else if (await suspendExercise(e.id, null)) say(`Welcome back to ${e.name}.`) },
    isSuspended: (e: Exercise) => !!(e.suspendedOn || pieceOf(e)?.suspendedOn),
    /** Counts a day once. False when this day was counted already. */
    countSkip: (e: Exercise) => { if (e.skips.includes(today)) return false; void setSkips(e.id, [...e.skips, today]); return true },
    uncountSkip: (e: Exercise) => void setSkips(e.id, e.skips.filter(d => d !== today)),
    keep: (e: Exercise) => void setSkips(e.id, []),
    /** Days on which it was skipped since it was last practised. */
    days: (e: Exercise) => skippedDays(e, data.logs),
  }
}

export function SkipNotice({ exercise: e, onUndo }: { exercise: Exercise; onUndo: () => void }) {
  const { suspend, resume, isSuspended, days } = useSuspend(), away = isSuspended(e), n = days(e)
  return <div className="skipped" role="status"><span>{away ? `${e.name} is suspended.` : `Skipped ${e.name}.${n >= OFTEN ? ` You have skipped it on ${n} days since you last played it.` : ''}`}</span>
    <button className="secondary small" onClick={async () => { if (away) await resume(e); onUndo() }}>Undo</button>{!away && <button className={n >= OFTEN ? 'primary small' : 'secondary small'} onClick={() => void suspend(e)}>Suspend it</button>}</div>
}
/** Asks once an exercise keeps being skipped. */
export function SkippedOften({ exercise: e }: { exercise: Exercise }) {
  const { suspend, keep, days } = useSuspend(), n = days(e)
  return n >= OFTEN && <div className="rate-now"><span>Skipped on {n} days. Suspend it for now?</span><button className="tag button" onClick={() => void suspend(e)}>Suspend</button><button className="tag button" onClick={() => keep(e)}>Keep it</button></div>
}
