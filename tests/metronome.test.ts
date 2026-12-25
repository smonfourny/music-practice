// The metronome engine on a clock that the test moves by hand.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultConfig, drills, type RunStage } from '../src/metronome'

type Click = { time: number; hz: number; cancelled: boolean }
let clicks: Click[], ctx: { currentTime: number }, metronome: typeof import('../src/metronome').metronome

beforeEach(async () => {
  vi.useFakeTimers()
  clicks = []
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} })
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('document', { hidden: false, addEventListener() {} })
  vi.stubGlobal('AudioContext', class {
    currentTime = 0; outputLatency = 0; destination = {}
    constructor() { ctx = this }
    async resume() {}
    createGain() { return { gain: param(), connect: (x: unknown) => x } }
    createOscillator() {
      const click: Click = { time: 0, hz: 0, cancelled: false }, frequency = param()
      return { frequency, connect: (x: unknown) => x, start(t: number) { click.time = t; click.hz = frequency.value; clicks.push(click) }, stop() {}, disconnect() { click.cancelled = true } }
    }
  })
  vi.resetModules()
  metronome = (await import('../src/metronome')).metronome
})
afterEach(() => { metronome.stop(); vi.useRealTimers(); vi.unstubAllGlobals() })

/** Lets time pass. During a freeze the sound goes on, but the page does nothing. */
const pass = (ms: number) => { for (let t = 0; t < ms; t += 5) { ctx.currentTime += 0.005; vi.advanceTimersByTime(5) } }
const freeze = (ms: number) => { ctx.currentTime += ms / 1000; vi.setSystemTime(Date.now() + ms) }
const start = async (c: Partial<typeof defaultConfig>) => { metronome.configure({ ...defaultConfig, countInBars: 0, ...c }); await metronome.start() }
const heard = (hz?: number) => clicks.filter(c => !c.cancelled && (!hz || c.hz === hz)).map(c => c.time)
/** How far each time is from a grid that begins at 0.1 s. */
const offGrid = (times: number[], step: number) => Math.max(...times.map(t => Math.abs((t - 0.1) / step - Math.round((t - 0.1) / step)) * step))

it('does not pile up missed clicks after a freeze, and stays on the beat', async () => {
  await start({ bpm: 240, subdivision: 4 })
  pass(1000); freeze(700); pass(1000)
  const times = heard()
  expect(new Set(times.map(t => t.toFixed(4))).size).toBe(times.length)
  expect(offGrid(times, 0.0625)).toBeLessThan(0.006)
})

it('is silent as soon as it is stopped', async () => {
  await start({ bpm: 400, subdivision: 4 })
  pass(1000)
  const now = ctx.currentTime
  metronome.stop()
  expect(clicks.some(c => c.time > now)).toBe(true)
  expect(heard().every(t => t <= now)).toBe(true)
})

it.each([[4, 2], [2, 4], [3, 4], [4, 1], [6, 5]])('keeps the beat when the subdivision goes from %i to %i, at any moment', async (from, to) => {
  for (let wait = 1000; wait < 2000; wait += 90) {
    metronome.stop(); clicks = []; ctx.currentTime = 0
    await start({ bpm: 60, subdivision: from })
    pass(wait); metronome.configure({ subdivision: to }); pass(3000)
    const beats = [...heard(1500), ...heard(1000)].sort((a, b) => a - b)
    expect(offGrid(beats, 1)).toBeLessThan(1e-6)
    expect(beats.length).toBe(Math.floor(beats.at(-1)! - 0.1 + 1.001))
  }
})

it('goes to the next stage without a break in the pulse, and starts over with a count-in when asked to move', async () => {
  const stage = (drill: number): RunStage => ({ drill: drills[drill], bars: 1, bpm: 120, text: '', prompts: [] })
  metronome.startRun([stage(4), stage(0), stage(0)])
  await vi.advanceTimersByTimeAsync(0)
  pass(5900) // One bar of count-in, one of offbeats, and most of a plain one.
  const times = heard()
  expect(offGrid(times, 0.25)).toBeLessThan(1e-6)
  // The eighths that the offbeats needed do not stay on in the next stage.
  expect(times.filter(t => t > 4.05 && t < 5.9).length).toBe(4)
  const now = ctx.currentTime
  metronome.goTo(1); await vi.advanceTimersByTimeAsync(0); pass(400)
  expect(heard().filter(t => t > now)[0]).toBeCloseTo(now + 0.1, 6)
})
