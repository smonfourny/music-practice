// Lessons with a teacher: when they are, what to ask, and what was covered.
import { useState } from 'react'
import { GraduationCap, Plus } from 'lucide-react'
import { lessonToWriteUp, nextLesson, type Occurrence } from '../shared/lessons'
import { newId, useStore, useToday } from './store'
import { ConfirmButton, Dialog, Panel, relativeDay, showDate, useSubmit } from './ui'

/** In the browser's own style, like the field it was typed into. */
export const showTime = (time: string) => new Date(`2000-01-01T${time}:00`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export function LessonDialog({ lesson: l, date: day, onClose }: { lesson?: Occurrence; date?: string; onClose: () => void }) {
  const { data, saveLesson, saveLessonDay, changeLesson, removeLesson, say } = useStore(), today = useToday()
  const [id] = useState(newId), series = !!l && l.lesson.weeks !== 1
  // The next lesson is often at the same time as the last one that was written down.
  const [date, setDate] = useState(l?.date ?? day ?? today), [time, setTime] = useState(l ? l.time ?? '' : data.lessons.at(-1)?.time ?? '')
  const [weekly, setWeekly] = useState(false), [all, setAll] = useState(false)
  const [questions, setQuestions] = useState(l?.questions ?? ''), [covered, setCovered] = useState(l?.covered ?? '')
  const moved = !!l && (date !== l.date || time !== (l.time ?? '')), when = { date, time: time || undefined }

  const saveDay = (l: Occurrence, change: { cancelled?: boolean; move?: boolean } = {}) => {
    const before = l.lesson.days.find(d => d.n === l.n)
    return saveLessonDay(l.lesson.id, { n: l.n, cancelled: change.cancelled ?? l.cancelled, questions, covered, ...(change.move ? { movedTo: date, time: when.time } : { movedTo: before?.movedTo, time: before?.time }) })
  }
  const save = async () => {
    if (!l) return saveLesson(id, { ...when, weeks: weekly ? undefined : 1 })
    const onlyThis = series && moved && !all
    // The notes go first: when the usual time changes after that, they move along.
    if ((onlyThis || questions !== l.questions || covered !== l.covered) && !await saveDay(l, { move: onlyThis })) return
    if (!series && (moved || weekly)) return saveLesson(l.lesson.id, { ...when, weeks: weekly ? undefined : 1 })
    if (series && moved && all) return l.n ? changeLesson(l.lesson.id, { from: l.n, newId: id, ...when }) : saveLesson(l.lesson.id, { ...when, weeks: l.lesson.weeks })
    return true
  }
  const form = useSubmit(async () => { if (await save()) { say(l ? 'Lesson saved' : `Lesson added: ${showDate(date)}`); onClose() } })
  const cancel = useSubmit(async () => { if (l && await saveDay(l, { cancelled: !l.cancelled })) { say(l.cancelled ? 'The lesson is on again' : 'Lesson cancelled'); onClose() } })
  const remove = async () => { if (l && await removeLesson(l.lesson.id, l.n)) { say(series ? 'Lessons removed' : 'Lesson deleted'); onClose() } }

  return <Dialog title={l ? 'Lesson' : 'Add lesson'} onClose={onClose}><form onSubmit={form.onSubmit}>
    {l?.cancelled && <p className="notice">This lesson is cancelled.</p>}
    <div className="form-row">
      <label>Date<input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
      <label>Time<input type="time" value={time} onChange={e => setTime(e.target.value)} /></label>
    </div>
    {!series && <label className="checkbox-line"><input type="checkbox" checked={weekly} onChange={e => setWeekly(e.target.checked)} /> Repeat every week</label>}
    {series && moved && <fieldset><legend>What should change?</legend>
      <label className="checkbox-line"><input type="radio" name="scope" checked={!all} onChange={() => setAll(false)} /> Only this lesson</label>
      <label className="checkbox-line"><input type="radio" name="scope" checked={all} onChange={() => setAll(true)} /> This and all later lessons</label>
    </fieldset>}
    {l && <label>Questions for your teacher<textarea rows={3} maxLength={4000} value={questions} onChange={e => setQuestions(e.target.value)} /></label>}
    {l && (date <= today || covered) && <label>What you covered<textarea rows={4} maxLength={4000} value={covered} onChange={e => setCovered(e.target.value)} /></label>}
    <button className="primary full" disabled={form.busy}>{form.busy ? 'Saving…' : l ? 'Save' : 'Add lesson'}</button>
  </form>
    {l && <div className="actions lesson-foot">
      {series && <form onSubmit={cancel.onSubmit}><button className="subtle" disabled={cancel.busy}>{l.cancelled ? 'Put it back on' : 'Cancel this lesson'}</button></form>}
      <ConfirmButton confirm={series ? 'Remove this and all later lessons?' : 'Delete for good?'} onConfirm={() => void remove()}>{series ? 'Stop weekly lessons' : 'Delete lesson'}</ConfirmButton>
    </div>}
  </Dialog>
}

export function LessonRow({ lesson: l, title, action, onOpen }: { lesson: Occurrence; title?: string; action?: string; onOpen: () => void }) {
  return <div className="simple-row lesson-row"><GraduationCap size={20} aria-hidden="true" /><div className="grow">
    <button className="text-button" onClick={onOpen}>{title ?? ['Lesson', l.time && showTime(l.time)].filter(Boolean).join(', ')}</button>
    {l.questions && <p className="journal"><strong>Ask</strong> {l.questions}</p>}
    {l.covered && <p className="journal"><strong>Covered</strong> {l.covered}</p>}
  </div>{l.cancelled ? <span className="tag">Cancelled</span> : action && <button className="secondary small" onClick={onOpen}>{action}</button>}</div>
}

/** On Today: the next lesson, and the last one until something is written about it. */
export function LessonCard() {
  const { data } = useStore(), today = useToday(), [open, setOpen] = useState<Occurrence | 'new' | null>(null)
  const next = nextLesson(data.lessons, today), last = lessonToWriteUp(data.lessons, today)
  const day = next && relativeDay(next.date, today), title = next && [day![0].toUpperCase() + day!.slice(1), day !== showDate(next.date) && next.date !== today && showDate(next.date), next.time && showTime(next.time)].filter(Boolean).join(', ')
  return <>
    {next || last ? <Panel title="Lessons" side={<button className="subtle flush" onClick={() => setOpen('new')}><Plus size={15} /> Add lesson</button>}>
      {last && <LessonRow lesson={last} title={`Your lesson on ${showDate(last.date)}`} action="Write what you covered" onOpen={() => setOpen(last)} />}
      {next && <LessonRow lesson={next} title={title} action={next.date === today ? 'Open notes' : next.questions ? 'Edit questions' : 'Add a question'} onOpen={() => setOpen(next)} />}
    </Panel> : <div className="cta-row"><button className="secondary" onClick={() => setOpen('new')}><GraduationCap size={17} /> Add your next lesson</button></div>}
    {open && <LessonDialog lesson={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
  </>
}
