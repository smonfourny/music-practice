// When lessons take place. Pure logic, no I/O.
import { plusDays } from './domain'

/** What is particular to one lesson. `n` counts the weeks from the first one. `movedTo` replaces the usual date, and then `time` the usual time. */
export type LessonDay = { n: number; movedTo?: string; time?: string; cancelled: boolean; questions: string; covered: string }
/** `weeks` is 1 for a single lesson, and missing for one that repeats every week until further notice. */
export type Lesson = { id: string; date: string; time?: string; weeks?: number; days: LessonDay[] }
/** One lesson on one day. */
export type Occurrence = { lesson: Lesson; n: number; date: string; time?: string; cancelled: boolean; questions: string; covered: string }

const WEEK = 7 * 86_400_000

/** Every lesson from one date to another, both included, in order. Cancelled ones are in the list and marked. */
export function lessonsBetween(lessons: Lesson[], from: string, to: string): Occurrence[] {
  const out: Occurrence[] = []
  for (const lesson of lessons) {
    const last = (lesson.weeks ?? Infinity) - 1, start = Date.parse(lesson.date)
    // One that was moved can be in the range although its usual day is not.
    const weeks = new Set(lesson.days.filter(d => d.movedTo && d.n <= last).map(d => d.n))
    for (let n = Math.max(0, Math.ceil((Date.parse(from) - start) / WEEK)); n <= last && plusDays(lesson.date, 7 * n) <= to; n++) weeks.add(n)
    for (const n of weeks) {
      const day = lesson.days.find(d => d.n === n), date = day?.movedTo ?? plusDays(lesson.date, 7 * n)
      if (date >= from && date <= to)
        out.push({ lesson, n, date, time: day?.movedTo ? day.time : lesson.time, cancelled: !!day?.cancelled, questions: day?.questions ?? '', covered: day?.covered ?? '' })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''))
}

/** The next lesson that takes place, today's included. */
export const nextLesson = (lessons: Lesson[], today: string) => lessonsBetween(lessons, today, plusDays(today, 400)).find(l => !l.cancelled)
/** The latest lesson of the past week, while nothing has been written about it. */
export function lessonToWriteUp(lessons: Lesson[], today: string) {
  const last = lessonsBetween(lessons, plusDays(today, -7), plusDays(today, -1)).filter(l => !l.cancelled).at(-1)
  return last?.covered ? undefined : last
}
