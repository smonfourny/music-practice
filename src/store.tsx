// The signed-in user's data: loaded from the Worker, changed through it, and refreshed when the tab comes back.
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { localDate, type Category, type ChordStatus, type CustomChord, type DayPlan, type Exercise, type Log, type Piece, type Settings } from '../shared/domain'
import type { Lesson, LessonDay } from '../shared/lessons'
import { countCalls, type NoteCall, type NoteCount } from '../shared/notes'
import { countPlays, type ScaleCount, type ScalePlay } from '../shared/scale-log'
import type { ExerciseInput, LogInput } from '../shared/schema'

export type Data = {
  user: { email: string; name: string }; settings: Settings
  categories: Category[]; pieces: Piece[]; exercises: Exercise[]; days: DayPlan[]; customChords: CustomChord[]; favorites: string[]; chordStatus: Record<string, ChordStatus>; lessons: Lesson[]; logs: Log[]; notes: NoteCount[]; scales: ScaleCount[]
  /** Only there for an account that may use the AI review. */
  aiReview?: true
}
export class ApiError extends Error { constructor(message: string, readonly status: number) { super(message) } }

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api' + path, { method, ...(body !== undefined && { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) })
  } catch { throw new ApiError('No connection. Nothing was saved. Try again when you are online.', 0) }
  const out = await res.json().catch(() => null)
  if (!res.ok || out === null) throw new ApiError(out?.error ?? 'The server did not answer properly. Try again.', res.status)
  return out
}

// Practice that is counted while playing waits in this browser until the account has it, so a lost connection loses none.
type Queue = { store: string; path: string; field: string }
const noteQueue: Queue = { store: 'practice-room-note-calls', path: '/notes', field: 'calls' }
const scaleQueue: Queue = { store: 'practice-room-scale-plays', path: '/scales', field: 'plays' }
function unsentIn<T>(q: Queue, user: string): T[] {
  try { const s = JSON.parse(localStorage.getItem(q.store) ?? 'null'); return s?.user === user ? s[q.field] : [] } catch { return [] }
}
const keepUnsent = (q: Queue, user: string, items: unknown[]) => { try { if (items.length) localStorage.setItem(q.store, JSON.stringify({ user, [q.field]: items.slice(-500) })); else localStorage.removeItem(q.store) } catch { /* They count until the page closes. */ } }
type Run = <T>(work: () => Promise<T>, quiet?: boolean) => Promise<T | undefined>
/** Returns how to add to a queue. What is added is sent a few seconds later, together, and again when that fails. */
function useQueue<T extends { at: number }>(q: Queue, user: string, run: Run) {
  const unsent = useRef<T[]>(null), sending = useRef<ReturnType<typeof setTimeout>>(undefined)
  unsent.current ??= unsentIn<T>(q, user)
  const send = useCallback((wait: number) => {
    clearTimeout(sending.current)
    sending.current = setTimeout(async () => {
      const items = unsent.current!.slice(0, 500)
      if (!items.length) return
      if (!await run(() => api('PUT', q.path, { [q.field]: items }), true)) return send(30_000)
      unsent.current = unsent.current!.filter(x => !items.includes(x)); keepUnsent(q, user, unsent.current)
      if (unsent.current.length) send(0)
    }, wait)
  }, [q, run, user])
  useEffect(() => { send(0); return () => clearTimeout(sending.current) }, [send])
  return useCallback((items: T[]) => {
    unsent.current = [...unsent.current!.filter(x => !items.some(n => n.at === x.at)), ...items]; keepUnsent(q, user, unsent.current)
    send(4000)
  }, [q, send, user])
}

async function loadAll(): Promise<Data> {
  const logs: Log[] = []
  const [data] = await Promise.all([
    api<Omit<Data, 'logs'>>('GET', '/data'),
    (async () => {
      for (let after: string | null = ''; after !== null;) {
        const page: { logs: Log[]; next: string | null } = await api('GET', '/logs?after=' + after)
        logs.push(...page.logs); after = page.next
      }
    })(),
  ])
  return { ...data, logs: sortLogs(logs), notes: countCalls(data.notes, unsentIn(noteQueue, data.user.email)), scales: countPlays(data.scales, unsentIn(scaleQueue, data.user.email)) }
}
const sortLogs = (logs: Log[]) => logs.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
const upsert = <T extends { id: string }>(list: T[], item: T) => (list.some(x => x.id === item.id) ? list.map(x => (x.id === item.id ? item : x)) : [...list, item])
export const newId = () => crypto.randomUUID()

type Kind = 'categories' | 'pieces' | 'custom-chords'
const field = { categories: 'categories', pieces: 'pieces', exercises: 'exercises', 'custom-chords': 'customChords' } as const
export type Toast = { text: string; error?: boolean }

function useStoreValue(initial: Data, onSignedOut: () => void) {
  const [data, setData] = useState(initial)
  const [toast, setToast] = useState<Toast | null>(null)
  const latest = useRef(data)
  latest.current = data
  const changes = useRef(0), loadedAt = useRef(Date.now())

  /** Runs a change. Reports failure in a toast and returns undefined, so that a form can stay open with its text. `quiet` leaves the failure to the caller, who tries again. */
  const run = useCallback(async <T,>(work: () => Promise<T>, quiet = false): Promise<T | undefined> => {
    changes.current++
    try { return await work() } catch (e) {
      if (quiet) return
      if (e instanceof ApiError && e.status === 401) onSignedOut()
      else setToast({ text: e instanceof Error ? e.message : 'Something went wrong', error: true })
    }
  }, [onSignedOut])

  const refresh = useCallback(async () => {
    const before = changes.current
    try {
      const fresh = await loadAll()
      // Something was saved while this was loading, so what came back may be older than what is on screen.
      if (before === changes.current) { setData(fresh); loadedAt.current = Date.now() }
    } catch (e) { if (e instanceof ApiError && e.status === 401) onSignedOut() }
  }, [onSignedOut])
  useEffect(() => {
    const check = () => { if (!document.hidden && Date.now() - loadedAt.current > 30_000) void refresh() }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => { document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check) }
  }, [refresh])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.error ? 8000 : 4000)
    return () => clearTimeout(t)
  }, [toast])

  /** Changes to exercises that wait a moment, so that a row of quick ones is saved once. */
  const waiting = useRef(new Map<string, { change: Partial<ExerciseInput>; timer: ReturnType<typeof setTimeout> }>())

  const user = initial.user.email, queueNotes = useQueue<NoteCall>(noteQueue, user, run), queueScales = useQueue<ScalePlay>(scaleQueue, user, run)

  const actions = useMemo(() => {
    const mergeExercises = (d: Data, changed: Exercise[]) => ({ ...d, exercises: changed.reduce(upsert, d.exercises) })
    const day = (date: string): DayPlan => latest.current.days.find(p => p.date === date) ?? { date, order: [], added: [], skipped: [] }
    const lessonChange = (method: string, path: string, body?: object) => run(async () => {
      const { lessons } = await api<{ lessons: Lesson[] }>(method, '/lessons/' + path, body)
      setData(d => ({ ...d, lessons }))
      return true
    })
    return {
      say: (text: string) => setToast({ text }), dismiss: () => setToast(null), refresh,
      save: (kind: Kind, id: string, value: object) => run(async () => {
        const saved = await api<{ id: string }>('PUT', `/${kind}/${id}`, value)
        setData(d => ({ ...d, [field[kind]]: upsert(d[field[kind]] as { id: string }[], saved) }))
        return saved
      }),
      remove: (kind: Kind | 'exercises', id: string) => run(async () => {
        await api('DELETE', `/${kind}/${id}`)
        setData(d => ({ ...d, [field[kind]]: (d[field[kind]] as { id: string }[]).filter(x => x.id !== id) }))
        return true
      }),
      saveExercise: (id: string, value: ExerciseInput) => run(async () => {
        const saved = await api<Exercise>('PUT', `/exercises/${id}`, value)
        setData(d => mergeExercises(d, [saved]))
        return saved
      }),
      /** Counts notes that an exercise called. They are sent a few seconds later, together. */
      trackNotes: (calls: NoteCall[]) => {
        queueNotes(calls)
        setData(d => ({ ...d, notes: countCalls(d.notes, calls) }))
      },
      /** Counts time that a shape of a scale was played. */
      trackScale: (play: ScalePlay) => { queueScales([play]); setData(d => ({ ...d, scales: countPlays(d.scales, [play]) })) },
      /** Shows a small change at once and saves it shortly after, for a button that is pressed again and again. */
      tweakExercise: (id: string, change: Pick<Partial<ExerciseInput>, 'bpm' | 'steps'>) => {
        const show = (d: Data): Data => ({ ...d, exercises: d.exercises.map(e => (e.id === id ? { ...e, ...change } as Exercise : e)) })
        changes.current++
        latest.current = show(latest.current); setData(show)
        const before = waiting.current.get(id), all = { ...before?.change, ...change }
        clearTimeout(before?.timer)
        waiting.current.set(id, { change: all, timer: setTimeout(() => {
          waiting.current.delete(id)
          const e = latest.current.exercises.find(x => x.id === id)
          if (e) void run(() => api('PUT', `/exercises/${id}`, { ...exerciseInput(e), ...all }))
        }, 500) })
      },
      suspendExercise: (id: string, suspendedOn: string | null) => run(async () => {
        const saved = await api<Exercise>('PUT', `/exercises/${id}/suspended`, { suspendedOn })
        setData(d => mergeExercises(d, [saved]))
        return saved
      }),
      /** Counting skips is a side matter, so a failure is not worth a message. */
      setSkips: (id: string, skips: string[]) => {
        const show = (d: Data): Data => ({ ...d, exercises: d.exercises.map(e => (e.id === id ? { ...e, skips } : e)) })
        latest.current = show(latest.current); setData(show)
        return run(() => api('PUT', `/exercises/${id}/skips`, { skips }), true)
      },
      reschedule: (id: string, due: string, step?: number) => run(async () => {
        const saved = await api<Exercise>('POST', `/exercises/${id}/schedule`, { due, step })
        setData(d => mergeExercises(d, [saved]))
        return saved
      }),
      saveLog: (id: string, value: LogInput, quiet = false) => run(async () => {
        const r = await api<{ log: Log; exercises: Exercise[] }>('PUT', `/logs/${id}`, value)
        setData(d => mergeExercises({ ...d, logs: sortLogs(upsert(d.logs, r.log)) }, r.exercises))
        return r.log
      }, quiet),
      deleteLog: (id: string) => run(async () => {
        const r = await api<{ exercises: Exercise[] }>('DELETE', `/logs/${id}`)
        setData(d => mergeExercises({ ...d, logs: d.logs.filter(l => l.id !== id) }, r.exercises))
        return true
      }),
      planDay: (date: string, change: Partial<DayPlan>) => {
        const before = day(date), plan = { ...before, ...change }
        const put = (p: DayPlan) => {
          // Only the days change here, so that this cannot undo something else that was saved a moment ago.
          const show = (d: Data): Data => ({ ...d, days: [...d.days.filter(x => x.date !== date), p] })
          latest.current = show(latest.current); setData(show)
        }
        put(plan)
        return run(async () => {
          try { await api('PUT', '/days/' + date, { rest: plan.rest, order: plan.order, added: plan.added, skipped: plan.skipped }) } catch (e) { put(before); throw e }
        })
      },
      saveLesson: (id: string, value: Omit<Lesson, 'id' | 'days'>) => lessonChange('PUT', id, value),
      saveLessonDay: (id: string, { n, ...value }: LessonDay) => lessonChange('PUT', `${id}/days/${n}`, value),
      /** Gives the lesson another usual day or time from week `from` on. */
      changeLesson: (id: string, value: { from: number; newId: string; date: string; time?: string }) => lessonChange('POST', id + '/change', value),
      removeLesson: (id: string, from = 0) => lessonChange('DELETE', `${id}?from=${from}`),
      saveSettings: (settings: Settings) => run(async () => { await api('PUT', '/settings', settings); setData(d => ({ ...d, settings })); return true }),
      favorite: (chord: string, favorite: boolean) => {
        const set = (on: boolean) => setData(d => ({ ...d, favorites: on ? [...new Set([...d.favorites, chord])] : d.favorites.filter(x => x !== chord) }))
        set(favorite)
        return run(async () => { try { await api('PUT', '/favorites', { chord, favorite }) } catch (e) { set(!favorite); throw e } })
      },
      setChordStatus: (chord: string, status: ChordStatus | null) => {
        const set = (to: ChordStatus | null) => setData(d => { const { [chord]: _, ...rest } = d.chordStatus; return { ...d, chordStatus: to ? (d.chordStatus[chord] ? { ...d.chordStatus, [chord]: to } : { ...rest, [chord]: to }) : rest } })
        const before = latest.current.chordStatus[chord] ?? null
        set(status)
        return run(async () => { try { await api('PUT', '/chord-status', { chord, status }) } catch (e) { set(before); throw e } })
      },
      signOut: () => run(async () => { await api('POST', '/auth/logout'); onSignedOut() }),
      deleteAccount: () => run(async () => { await api('DELETE', '/account'); onSignedOut() }),
    }
  }, [run, refresh, onSignedOut, queueNotes, queueScales])
  return { data, toast, ...actions }
}

type Store = ReturnType<typeof useStoreValue>
const StoreContext = createContext<Store | null>(null)
export function StoreProvider({ initial, onSignedOut, children }: { initial: Data; onSignedOut: () => void; children: ReactNode }) {
  return <StoreContext value={useStoreValue(initial, onSignedOut)}>{children}</StoreContext>
}
export function useStore() {
  const s = use(StoreContext)
  if (!s) throw new Error('useStore needs a StoreProvider')
  return s
}
export { loadAll }

/** Today's date, which also changes when the page stays open past midnight. */
export function useToday() {
  const [today, setToday] = useState(localDate)
  useEffect(() => {
    const t = setInterval(() => setToday(localDate()), 20_000)
    return () => clearInterval(t)
  }, [])
  return today
}

export function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent)
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const on = () => { setRoute(read()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}
export const go = (path: string) => { location.hash = '#/' + path }
/** An exercise as the API wants it, for changing one field. */
export const exerciseInput = ({ id: _, schedule: _s, suspendedOn: _o, skips: _k, ...e }: Exercise): ExerciseInput => e
export const logInput = ({ id: _, createdAt: _c, ...l }: Log): LogInput => l
