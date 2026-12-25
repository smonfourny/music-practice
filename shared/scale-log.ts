// Which scales have been practiced, shape by shape, and which shape to play next.
import { localDate } from './domain'
import { parseScale, scaleShapes } from './scales'

/** Time spent on one shape. `scale` is a reference without a shape, such as `A|blues`. */
export type ScalePlay = { scale: string; shape: string; seconds: number; /** When it ended, in ms. It also tells whether it was counted before. */ at: number }
export type ScaleCount = { scale: string; shape: string; seconds: number; lastAt: number }

/** Someone who looks through the shapes does not stay this long on one. */
export const MIN_STAY = 10
/** The longest time that is sent at once. A computer that slept in between does not add hours. */
export const MAX_PLAY = 60

const same = (a: { scale: string; shape: string }, b: { scale: string; shape: string }) => a.scale === b.scale && a.shape === b.shape
/** Counts time the way the database does. See PUT /scales. */
export function countPlays(counts: ScaleCount[], plays: ScalePlay[]): ScaleCount[] {
  const out = [...counts]
  for (const { scale, shape, seconds, at } of [...plays].sort((a, b) => a.at - b.at)) {
    const i = out.findIndex(c => same(c, { scale, shape }))
    if (i < 0) out.push({ scale, shape, seconds, lastAt: at })
    else if (at > out[i].lastAt) out[i] = { scale, shape, seconds: out[i].seconds + seconds, lastAt: at }
  }
  return out
}

const dayOf = (c?: ScaleCount) => (c ? localDate(new Date(c.lastAt)) : '')
/** The shape to play next: one that was never played, or else the one of the longest ago, by day. On the same day, the one with the least time. */
export function nextShape(counts: ScaleCount[], scales: string[]) {
  return scales.flatMap(scale => scaleShapes(scale).map(({ name: shape }) => ({ scale, shape, count: counts.find(c => same(c, { scale, shape })) })))
    .sort((a, b) => dayOf(a.count).localeCompare(dayOf(b.count)) || (a.count?.seconds ?? 0) - (b.count?.seconds ?? 0))[0]
}
/** Every scale that has been played, the latest first. */
export const playedScales = (counts: ScaleCount[]) => [...new Set([...counts].sort((a, b) => b.lastAt - a.lastAt).map(c => c.scale))].filter(parseScale)
