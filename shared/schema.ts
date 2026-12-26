// Validation for everything a client can send. The Worker trusts nothing that has not been through here.
import { z } from 'zod'
import { NOTES } from './chords'
import { modes, ratings } from './domain'
import { MAX_PLAY } from './scale-log'
import { parseScale } from './scales'

export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
export const dateSchema = z.iso.date().refine(d => d >= '1950-01-01' && d <= '2200-01-01', 'Date out of range')
const text = (max: number) => z.string().trim().max(max)
const name = text(200).min(1)
const long = text(4000).default('')
const bpm = z.number().int().min(20).max(400).optional()
const minutes = z.number().int().min(1).max(1440).optional()
/** Only web links: a stored `javascript:` address would run in the page when it is clicked. */
const link = z.object({ label: text(200).default(''), url: z.url({ protocol: /^https?$/ }).max(2000) })
const links = z.array(link).max(20).default([])
const ids = z.array(idSchema).max(500).default([])
export const chordRef = z.string().regex(/^[A-Za-z0-9#|/_-]{1,80}$/)

export const categorySchema = z.object({
  name, color: z.string().regex(/^#[0-9a-f]{6}$/i), subcategories: z.array(text(120).min(1)).max(60),
  position: z.number().int().min(0).max(1000).default(0), archived: z.boolean().default(false),
})
export const pieceSchema = z.object({ name, artist: text(200).default(''), notes: long, links, archived: z.boolean().default(false), suspendedOn: dateSchema.optional() })
export const exerciseSchema = z.object({
  name, category: idSchema, subcategory: text(120).default(''), objective: long, strategy: long,
  /** Left out by pages that were open before this existed, and then what is stored stays. */
  steps: text(4000).optional(),
  scale: z.string().refine(s => !s || parseScale(s), 'Unknown scale').optional(),
  minutes: z.number().int().min(1).max(240).optional(), bpm, targetBpm: bpm, mode: z.enum(modes), pieceId: idSchema.optional(),
  chords: z.array(chordRef).max(40).default([]), links, archived: z.boolean().default(false),
  /** Used only when the exercise is created: the first day it is due. */
  startDue: dateSchema.optional(),
})
export const suspendSchema = z.object({ suspendedOn: dateSchema.nullable() })
export const skipsSchema = z.object({ skips: z.array(dateSchema).max(400) })
export const scheduleSchema = z.object({ due: dateSchema, step: z.number().int().min(0).max(12).optional() })
export const logSchema = z.object({
  exerciseId: idSchema.optional(), pieceId: idSchema.optional(), category: idSchema.optional(), name, section: text(200).default(''),
  date: dateSchema, minutes, bpm, startRating: z.enum(ratings).optional(), rating: z.enum(ratings).optional(),
  affectsSchedule: z.boolean().default(false), goal: long, obstacle: long, strategy: long, nextFocus: long, notes: long,
})
export const daySchema = z.object({ rest: z.boolean().optional(), order: ids, added: ids, skipped: ids })
export const settingsSchema = z.object({
  restWeekdays: z.array(z.number().int().min(0).max(6)).max(7), blockMinutes: z.number().int().min(1).max(30),
  microbreakSeconds: z.number().int().min(0).max(120), breakEveryMinutes: z.number().int().min(10).max(90), breakMinutes: z.number().int().min(1).max(30),
  focusCategory: z.union([idSchema, z.literal('')]).default(''),
})
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Not a time of day').optional()
export const weekSchema = z.coerce.number().int().min(0).max(5000)
export const lessonSchema = z.object({ date: dateSchema, time, weeks: z.number().int().min(1).max(5000).optional() })
export const lessonDaySchema = z.object({ movedTo: dateSchema.optional(), time, cancelled: z.boolean().default(false), questions: long, covered: long })
/** The usual day or time changes from week `from` on. Those weeks become a lesson of their own, with the id `newId`. */
export const lessonChangeSchema = z.object({ from: weekSchema.min(1), newId: idSchema, date: dateSchema, time })
export const customChordSchema = z.object({
  name: text(60).min(1), frets: z.array(z.number().int().min(-1).max(24)).length(6), fingers: z.array(z.number().int().min(0).max(4)).length(6),
}).refine(c => c.frets.some(f => f >= 0), 'Play at least one string')

export const noteCallsSchema = z.object({ calls: z.array(z.object({ note: z.enum(NOTES), string: z.number().int().min(0).max(5), at: z.number().int().min(1).max(5e12), missed: z.boolean() })).min(1).max(500) })
export const scalePlaysSchema = z.object({ plays: z.array(z.object({
  scale: z.string().refine(s => { const scale = parseScale(s); return scale && !scale.shape }, 'Unknown scale'), shape: z.enum(['C', 'A', 'G', 'E', 'D']),
  seconds: z.number().int().min(1).max(MAX_PLAY), at: z.number().int().min(1).max(5e12),
})).min(1).max(500) })

export type ExerciseInput = z.input<typeof exerciseSchema>
export type LogInput = z.input<typeof logSchema>
