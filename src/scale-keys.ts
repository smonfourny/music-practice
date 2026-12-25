// Keys and pedal for the scale that is on screen. Apart from the view, because sessions and metronome runs ask here first.
type Move = (by: 1 | -1) => void
let shown: { move: Move; pedal: boolean } | null = null

/** Registers the scale on screen, and returns how to take it away. `pedal`: the player wants the pedal to change its shape. */
export function showScale(move: Move, pedal: boolean) {
  const mine = (shown = { move, pedal })
  return () => { if (shown === mine) shown = null }
}
export const moveScale = (by: 1 | -1) => { shown?.move(by); return !!shown }
/** For the pedal and arrow keys. False when they are not set to change the shape, so the caller can go on. */
export const scaleKey = (by: 1 | -1) => !!shown?.pedal && moveScale(by)
/** N and P change the shape wherever a scale is on screen. */
export function scaleLetter(key: string) {
  const k = key.toLowerCase()
  return (k === 'n' || k === 'p') && moveScale(k === 'n' ? 1 : -1)
}
