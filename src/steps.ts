// Reads the steps of an exercise: what is numbered, what stands apart, and what the metronome can run by itself.
import { chordLabel, NOTES } from '../shared/chords'
import { scalePrompts } from '../shared/scales'
import { clampBpm, drills, type Drill } from './metronome'

export type Tag = { drill: Drill; bars?: number; up?: number; bpm?: number }
export type Part = { text: string; tag?: Tag }
export type Line = { label?: string; parts: Part[] }
/** A stretch of the exercise with one metronome pattern. `prompts` has one entry for each bar, and starts over at its end. */
export type Stage = { drill: Drill; text: string; bars: number; bpm: number; prompts: string[] }

const LABEL = /^(play|bars|got it when|easier|harder|if you lose it|tip|goal|note):\s+/i
function tagOf(inside: string): Tag | undefined {
  const [name, ...options] = inside.split(',').map(x => x.trim()), drill = drills.find(d => d.name.toLowerCase() === name.toLowerCase())
  if (!drill) return
  const tag: Tag = { drill }
  for (const o of options) {
    const bars = /^(\d{1,3}) bars?$/i.exec(o), bpm = /^(\+?)(\d{1,3}) bpm$/i.exec(o)
    if (bars && Number(bars[1])) tag.bars = Number(bars[1])
    else if (bpm) tag[bpm[1] ? 'up' : 'bpm'] = Number(bpm[2])
    else return // Not something we know, so it stays ordinary text.
  }
  return tag
}
export const parseSteps = (steps: string): Line[] => steps.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
  const label = LABEL.exec(line)
  return { label: label?.[1], parts: line.slice(label?.[0].length ?? 0).split(/(\[[^\]]+\])/).filter(Boolean).map(text => {
    const tag = text.startsWith('[') ? tagOf(text.slice(1, -1)) : undefined
    return tag ? { text: [tag.drill.name, tag.up && `+${tag.up} BPM`].filter(Boolean).join(' '), tag } : { text }
  }) }
})
/** Keeps a string and its frets, such as "Low E 8 10", on one line when a prompt wraps. */
export const unbroken = (prompt: string) => prompt.replace(/\b(low|high) (?=E\b)/gi, '$1\u00a0').replace(/ (?=\d)/g, '\u00a0')
/** What to play, in a few words. An exercise that says this keeps its numbered steps out of the way. */
export const isPlay = (l: Line) => l.label?.toLowerCase() === 'play'
export const isBars = (l: Line) => l.label?.toLowerCase() === 'bars'
/** The numbered lines that name a pattern. Their order is the order of the stages. */
export const stageLines = (lines: Line[]) => lines.filter(l => !l.label && l.parts.some(p => p.tag))

/** What to do in a stage. The pattern has its own heading, so a line that opens with it goes on after it. */
function stageText({ parts }: Line) {
  const text = (parts[0].tag ? parts.slice(1) : parts).map(p => p.tag ? p.tag.drill.name.toLowerCase() : p.text).join('').replace(/^[\s:.]+/, '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const NOTE_BARS = /^(natural|random) notes$/i
const plain = (l: Line) => l.parts.map(p => p.text).join('').trim()
/** For an exercise that asks for notes: only the natural ones, or sharps and flats as well. */
export const notesAsked = (steps: string) => { const l = parseSteps(steps).find(l => isBars(l) && NOTE_BARS.test(plain(l))); return l && (/^natural/i.test(plain(l)) ? 'natural' : 'all') }
export const askNotes = (steps: string, which: 'natural' | 'all') => steps.replace(/^(\s*bars:\s+)(?:natural|random) notes\s*$/gim, `$1${which === 'natural' ? 'Natural' : 'Random'} notes`)

function shuffle<T>(list: T[], random: () => number) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
/** One note after another, each on all six strings in a mixed order. */
export const randomNotes = (random: () => number = Math.random, naturals = false) => shuffle(naturals ? NOTES.filter(n => n.length === 1) : NOTES, random).flatMap(n => shuffle(['low E', 'A', 'D', 'G', 'B', 'high E'], random).map(s => `${chordLabel(n, 'major')} on the ${s} string`))

export function stagesOf(steps: string, { bpm, bars = 8, scale }: { bpm: number; bars?: number; scale?: string }, random?: () => number): Stage[] {
  const lines = parseSteps(steps), out: Stage[] = []
  let prompts: string[] = []
  lines.forEach((line, i) => {
    const tag = !line.label && line.parts.find(p => p.tag)?.tag
    if (!tag) return
    const below = lines[i + 1]
    if (below && isBars(below)) { const all = below.parts.map(p => p.text).join(''); prompts = NOTE_BARS.test(plain(below)) ? randomNotes(random, /natural/i.test(all)) : scalePrompts(all, scale) ?? all.split('|').map(x => x.trim()).filter(Boolean) }
    out.push({ drill: tag.drill, text: stageText(line), prompts, bars: tag.bars ?? (prompts.length > 1 ? prompts.length : bars), bpm: clampBpm((tag.bpm ?? bpm) + (tag.up ?? 0)) })
  })
  return out
}
/** Whether the reader may choose how long the stages last: some stage does not say it itself. */
export const barsAreOpen = (steps: string) => stagesOf(steps, { bpm: 60, bars: -1 }).some(s => s.bars === -1)
