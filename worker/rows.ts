// Database rows as the app's own types.
import { defaultSettings, type Category, type CustomChord, type DayPlan, type Exercise, type Log, type Piece, type Rating } from '../shared/domain'
import type { Lesson } from '../shared/lessons'
import type { NoteCount } from '../shared/notes'
import type { ScaleCount } from '../shared/scale-log'
import type { User } from './auth'

export type Row = Record<string, string | number | null>
export const opt = <T>(v: string | number | null) => (v === null ? undefined : (v as T))
export const json = <T>(v: string | number | null) => JSON.parse(String(v)) as T

export const toCategory = (r: Row): Category => ({ id: String(r.id), name: String(r.name), color: String(r.color), subcategories: json(r.subcategories), position: Number(r.position), archived: !!r.archived })
export const toPiece = (r: Row): Piece => ({ id: String(r.id), name: String(r.name), artist: String(r.artist), notes: String(r.notes), links: json(r.links), archived: !!r.archived, suspendedOn: opt(r.suspended_on) })
export const toExercise = (r: Row): Exercise => ({
  id: String(r.id), name: String(r.name), category: String(r.category), subcategory: String(r.subcategory), objective: String(r.objective), strategy: String(r.strategy), steps: String(r.steps), scale: String(r.scale),
  minutes: opt(r.minutes), bpm: opt(r.bpm), targetBpm: opt(r.target_bpm), mode: r.mode as Exercise['mode'], pieceId: opt(r.piece_id),
  chords: json(r.chords), links: json(r.links), archived: !!r.archived, schedule: { step: Number(r.step), due: String(r.due), lastPractice: opt(r.last_practice) },
  suspendedOn: opt(r.suspended_on), skips: json(r.skips),
})
export const toLog = (r: Row): Log => ({
  id: String(r.id), exerciseId: opt(r.exercise_id), pieceId: opt(r.piece_id), category: opt(r.category), name: String(r.name), section: String(r.section), date: String(r.date),
  minutes: opt(r.minutes), bpm: opt(r.bpm), startRating: opt<Rating>(r.start_rating), rating: opt<Rating>(r.rating), affectsSchedule: !!r.affects_schedule,
  goal: String(r.goal), obstacle: String(r.obstacle), strategy: String(r.strategy), nextFocus: String(r.next_focus), notes: String(r.notes), createdAt: Number(r.created_at),
})
export const toChord = (r: Row): CustomChord => ({ id: String(r.id), name: String(r.name), frets: json(r.frets), fingers: json(r.fingers) })
export const toNoteCount = (r: Row): NoteCount => ({ note: String(r.note), string: Number(r.string), count: Number(r.count), missed: !!r.missed, lastAt: Number(r.last_at) })
export const toScaleCount = (r: Row): ScaleCount => ({ scale: String(r.scale), shape: String(r.shape), seconds: Number(r.seconds), lastAt: Number(r.last_at) })
export const toDay = (r: Row): DayPlan => ({ ...json<Omit<DayPlan, 'date'>>(r.body), date: String(r.date) })
export const toLessons = (lessons: Row[], days: Row[]): Lesson[] => lessons.map(l => ({
  id: String(l.id), date: String(l.date), time: opt(l.time), weeks: opt(l.weeks),
  days: days.filter(d => d.lesson_id === l.id).map(d => ({ n: Number(d.n), movedTo: opt(d.moved_to), time: opt(d.time), cancelled: !!d.cancelled, questions: String(d.questions), covered: String(d.covered) })),
}))
export const settingsOf = (user: User) => ({ ...defaultSettings, ...JSON.parse(user.settings) })
