import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, GraduationCap, Moon, Plus } from 'lucide-react'
import { inRotation, isRestDay, plusDays, upcoming, weekday, type Exercise, type Log } from '../shared/domain'
import { lessonsBetween, type Occurrence } from '../shared/lessons'
import { LogDialog } from './forms'
import { LessonDialog, LessonRow, showTime } from './lessons'
import { go, useStore, useToday } from './store'
import { Dot, LogRow, minutesText, PageHead, Panel, plural, showDate } from './ui'

const isDate = (s?: string): s is string => !!s && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s))

export function CalendarPage({ date }: { date?: string }) {
  const { data, planDay } = useStore(), today = useToday()
  const selected = isDate(date) ? date : today
  const [month, setMonth] = useState(selected.slice(0, 7)), [cat, setCat] = useState(''), [log, setLog] = useState<Log | 'new' | null>(null), [lesson, setLesson] = useState<Occurrence | 'new' | null>(null)
  const start = plusDays(month + '-01', -((weekday(month + '-01') + 6) % 7)), days = Array.from({ length: 42 }, (_, i) => plusDays(start, i))
  const shift = (n: number) => { const [y, m] = month.split('-').map(Number); setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)) }
  const plans = useMemo(() => new Map(data.days.map(d => [d.date, d])), [data.days])
  const rest = (d: string) => isRestDay(d, data.settings, plans.get(d))
  const logs = useMemo(() => { const m = new Map<string, Log[]>(); for (const l of data.logs) if (!cat || l.category === cat) m.set(l.date, [...(m.get(l.date) ?? []), l]); return m }, [data.logs, cat])
  const until = days[41] > selected ? days[41] : selected
  const active = useMemo(() => inRotation(data.exercises, data.pieces), [data.exercises, data.pieces])
  const planned = useMemo(() => {
    const m = new Map<string, { e: Exercise; projected: boolean }[]>()
    for (const e of active) if (!cat || e.category === cat) for (const u of upcoming(e, today, until, rest)) m.set(u.date, [...(m.get(u.date) ?? []), { e, projected: u.projected }])
    return m
  }, [active, data.settings, plans, cat, today, until])
  const lessons = useMemo(() => lessonsBetween(data.lessons, start, days[41]), [data.lessons, start]), dayLessons = lessonsBetween(data.lessons, selected, selected)
  const category = (id?: string) => data.categories.find(c => c.id === id)
  const dayLogs = logs.get(selected) ?? [], doneToday = new Set(dayLogs.map(l => l.exerciseId)), dayPlan = (planned.get(selected) ?? []).filter(p => !(selected === today && doneToday.has(p.e.id)))
  const routine = active.filter(e => e.mode === 'routine' && (!cat || e.category === cat))
  return <><PageHead title="Calendar" sub="What you did, and what comes next."><select aria-label="Category" value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option>{data.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></PageHead>
    <Panel title={showDate(month + '-01', { month: 'long', year: 'numeric' })} side={<div className="actions"><button className="subtle flush" onClick={() => { setMonth(today.slice(0, 7)); go('calendar/' + today) }}>Today</button><button className="icon" aria-label="Previous month" onClick={() => shift(-1)}><ArrowLeft size={18} /></button><button className="icon" aria-label="Next month" onClick={() => shift(1)}><ArrowRight size={18} /></button></div>}>
      <div className="calendar">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div className="dayname" key={d}>{d}</div>)}
        {days.map(d => { const done = logs.get(d) ?? [], next = d >= today ? planned.get(d) ?? [] : [], firm = next.filter(n => !n.projected).length, off = rest(d), taught = lessons.filter(l => l.date === d && !l.cancelled), cats = [...new Set(done.map(l => l.category ?? ''))].slice(0, 5)
          const label = [showDate(d), ...taught.map(l => l.time ? `lesson at ${showTime(l.time)}` : 'lesson'), done.length && `${done.length} practiced`, firm && `${firm} planned`, next.length > firm && `${next.length - firm} projected`, off && 'rest day'].filter(Boolean).join(', ')
          return <button key={d} aria-label={label} aria-pressed={d === selected} aria-current={d === today ? 'date' : undefined} className={['day', d.slice(0, 7) !== month && 'outside', d === selected && 'selected', d === today && 'today', done.length && 'logged'].filter(Boolean).join(' ')} onClick={() => go('calendar/' + d)}>
            <span className="num">{Number(d.slice(8))}{off && <Moon size={11} />}</span><span className="dots">{cats.map(c => <Dot key={c} category={category(c)} />)}</span>
            {taught.length > 0 && <small className="lesson"><GraduationCap size={14} /><i>{taught[0].time && showTime(taught[0].time)}</i></small>}
            {next.length > 0 && <small className={firm ? '' : 'projected'}>{firm || next.length}<i> {firm ? 'planned' : 'likely'}</i></small>}</button> })}</div>
      <p className="hint pad">Dots are what you practiced. “Planned” sessions are scheduled; “likely” ones assume that every session until then goes comfortably. A moon is a rest day, and a graduation cap is a lesson.</p>
    </Panel>
    <Panel title={showDate(selected, { weekday: 'long', month: 'long', day: 'numeric' })} sub={dayLogs.length ? `${plural(dayLogs.length, 'entry', 'entries')}, ${minutesText(dayLogs.reduce((n, l) => n + (l.minutes ?? 0), 0))}` : rest(selected) ? 'Rest day' : undefined}
      side={<div className="actions"><button className="secondary small" onClick={() => setLesson('new')}><Plus size={14} /> Lesson</button>{selected >= today && <button className="secondary small" onClick={() => void planDay(selected, { rest: !rest(selected) })}>{rest(selected) ? 'Make it a practice day' : 'Make it a rest day'}</button>}{selected <= today && <button className="secondary small" onClick={() => setLog('new')}><Plus size={14} /> Log</button>}</div>}>
      {dayLessons.map(l => <LessonRow key={l.lesson.id + l.n} lesson={l} onOpen={() => setLesson(l)} />)}
      {dayLogs.map(l => <LogRow key={l.id} log={l} category={category(l.category)} onEdit={() => setLog(l)} />)}
      {selected >= today && dayPlan.map(({ e, projected }) => <div className="simple-row" key={e.id}><div className="grow"><a className="text-button" href={'#/exercises/' + e.id}>{e.name}</a><p className="detail"><Dot category={category(e.category)} />{e.subcategory}</p></div><span className="tag">{projected ? 'Likely' : 'Planned'}</span></div>)}
      {selected >= today && !rest(selected) && routine.filter(e => !doneToday.has(e.id)).map(e => <div className="simple-row" key={e.id}><div className="grow"><a className="text-button" href={'#/exercises/' + e.id}>{e.name}</a><p className="detail"><Dot category={category(e.category)} />{e.subcategory}</p></div><span className="tag">Routine</span></div>)}
      {!dayLogs.length && !dayLessons.length && (selected < today || (!dayPlan.length && (rest(selected) || !routine.length))) && <p className="empty">{selected < today ? 'Nothing logged on this day.' : rest(selected) ? 'Nothing planned. Rest well.' : 'Nothing planned.'}</p>}
    </Panel>
    {log && <LogDialog log={log === 'new' ? undefined : log} date={selected} onClose={() => setLog(null)} />}
    {lesson && <LessonDialog lesson={lesson === 'new' ? undefined : lesson} date={selected} onClose={() => setLesson(null)} />}</>
}
