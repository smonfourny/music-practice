// The metronome. Patterns are pure functions; the engine schedules them on the Web Audio clock, entirely in the browser.
import { useSyncExternalStore } from 'react'

export type Accent = 'accent' | 'normal' | 'quiet' | 'mute'
export const accents: Accent[] = ['accent', 'normal', 'quiet', 'mute']
export type Placement = 'beats' | 'offbeats' | 'backbeat' | 'downbeat'
export type MetronomeConfig = {
  bpm: number
  /** One entry for each beat of the bar. */
  beats: Accent[]
  subdivision: number
  placement: Placement
  /** Sound a bar only every n bars. */
  everyBars: number
  /** Play this many bars, then stay silent for that many. Zero silent bars turns this off. */
  playBars: number; silentBars: number
  /** Chance, in percent, that any click is left out. */
  randomMute: number
  countInBars: number
  /** Tempo ladder: add this many BPM every so many bars, up to a limit. Zero turns it off. */
  stepBpm: number; stepBars: number; maxBpm: number
  volume: number
}
export const MIN_BPM = 20, MAX_BPM = 400
export const defaultConfig: MetronomeConfig = {
  bpm: 80, beats: ['accent', 'normal', 'normal', 'normal'], subdivision: 1, placement: 'beats', everyBars: 1, playBars: 2, silentBars: 0,
  randomMute: 0, countInBars: 1, stepBpm: 0, stepBars: 4, maxBpm: 160, volume: 0.7,
}
export const clampBpm = (n: number) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(n) || MIN_BPM))

/** What sounds at one tick, or null for silence. `bar` counts from the end of the count-in, so count-in bars are negative. */
export function clickAt(c: MetronomeConfig, bar: number, beat: number, sub: number, random: () => number = Math.random): 'accent' | 'normal' | 'quiet' | null {
  if (bar < 0) return sub ? null : beat ? 'normal' : 'accent'
  if (c.everyBars > 1 && bar % c.everyBars) return null
  if (c.silentBars && bar % (c.playBars + c.silentBars) >= c.playBars) return null
  if (c.randomMute && random() * 100 < c.randomMute) return null
  if (c.placement === 'offbeats') return c.subdivision % 2 === 0 && sub === c.subdivision / 2 ? 'normal' : null
  if (c.placement === 'downbeat') return beat || sub ? null : 'accent'
  if (c.placement === 'backbeat') return beat % 2 && !sub ? 'normal' : null
  const accent = c.beats[beat]
  if (accent === 'mute') return null
  return sub ? 'quiet' : accent
}
/** An offbeat needs an even subdivision to fall on. */
export const normalise = (c: MetronomeConfig): MetronomeConfig => (c.placement === 'offbeats' && c.subdivision % 2 ? { ...c, subdivision: 2 } : c)
export const bpmAt = (c: MetronomeConfig, bar: number) =>
  c.stepBpm && bar > 0 ? Math.max(c.bpm, Math.min(c.maxBpm, c.bpm + Math.floor(bar / c.stepBars) * c.stepBpm)) : c.bpm

/** One pulse drill a day, in turn. The plain click is left out: it asks nothing of the player. */
export const drillOfTheDay = (date: string) => 1 + (Math.floor(Date.parse(date) / 86_400_000) % (drills.length - 1))

/** Tempo from tap times in ms. A pause of over two seconds starts again. */
export function tapTempo(taps: number[]): number | null {
  let start = taps.length - 1
  while (start > 0 && taps[start] - taps[start - 1] <= 2000 && taps.length - start < 8) start--
  if (start > 0 && taps[start] - taps[start - 1] > 2000 && start === taps.length - 1) return null
  const run = taps.slice(start)
  return run.length < 2 ? null : clampBpm(60_000 / ((run.at(-1)! - run[0]) / (run.length - 1)))
}

/** Signed distance in ms from a tap to the nearest beat: negative is early. */
export function tapError(tap: number, beatTimes: number[]): number | null {
  if (!beatTimes.length) return null
  return beatTimes.map(b => tap - b).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a))
}
export function tapStats(errors: number[]) {
  if (!errors.length) return null
  const mean = errors.reduce((a, b) => a + b, 0) / errors.length
  return { mean: Math.round(mean), spread: Math.round(Math.sqrt(errors.reduce((a, b) => a + (b - mean) ** 2, 0) / errors.length)) }
}

export type Drill = { name: string; how: string; set: Partial<MetronomeConfig> }
export const drills: Drill[] = [
  { name: 'Steady click', how: 'Every beat sounds. Tap your foot and count aloud.', set: {} },
  { name: 'Backbeat', how: 'The click is on 2 and 4, like a snare. Step on 1 and 3.', set: { placement: 'backbeat' } },
  { name: 'Downbeat only', how: 'One click for each bar. Sway through the silent beats.', set: { placement: 'downbeat' } },
  { name: 'Every other downbeat', how: 'One click for two whole bars. Feel the long line between them.', set: { placement: 'downbeat', everyBars: 2 } },
  { name: 'Offbeats', how: 'Every click is an "and". Your foot marks the beat that you do not hear.', set: { placement: 'offbeats', subdivision: 2 } },
  { name: 'Vanishing bars', how: 'Two bars of click, two of silence. Keep moving, and meet the click when it returns.', set: { playBars: 2, silentBars: 2 } },
  { name: 'One bar in four', how: 'The click sounds for one bar, then leaves you alone for three.', set: { everyBars: 4 } },
  { name: 'Random gaps', how: 'About a third of the clicks go missing. Do not wait for them.', set: { randomMute: 35 } },
  { name: 'Tempo ladder', how: 'The tempo rises by 4 BPM every four bars. Stop when you tense up.', set: { stepBpm: 4, stepBars: 4 } },
]
const drillReset = { placement: 'beats', everyBars: 1, playBars: 2, silentBars: 0, randomMute: 0, stepBpm: 0, stepBars: 4 } as const
export const applyDrill = (c: MetronomeConfig, set: Partial<MetronomeConfig>) =>
  normalise({ ...c, ...drillReset, ...set, maxBpm: Math.max(c.maxBpm, clampBpm(c.bpm + 40)) })

const patternKeys = ['placement', 'everyBars', 'playBars', 'silentBars', 'randomMute', 'stepBpm', 'stepBars'] as const
/** The pulse drill that the pattern is set to now, if it is one of them. */
export const drillOf = (c: MetronomeConfig) => drills.find(d => { const want = { ...drillReset, ...d.set }; return patternKeys.every(k => c[k] === want[k]) })

// ---------- Engine ----------

type State = { running: boolean; config: MetronomeConfig; beat: number; bar: number; bpm: number; silent: boolean
  /** An exercise that the metronome is running, stage by stage. */
  run: { stages: RunStage[]; index: number; hold: boolean } | null }
export type RunStage = { drill: Drill; bars: number; bpm: number; text: string; prompts: string[] }
const STORE = 'practice-room-metronome'
function saved(): MetronomeConfig {
  try { return { ...defaultConfig, ...JSON.parse(localStorage.getItem(STORE) ?? '{}') } } catch { return defaultConfig }
}
const LOOKAHEAD = 0.2

class Engine {
  state: State
  /** Recent beats, sounding or not, on the audio clock. */
  private beats: number[] = []
  /** How far the page's clock is ahead of the audio clock, in seconds, measured again and again. */
  private leads: number[] = []
  private listeners = new Set<() => void>()
  private ctx?: AudioContext
  private out?: GainNode
  private timer?: ReturnType<typeof setInterval>
  private visuals = new Set<ReturnType<typeof setTimeout>>()
  /** Clicks that were handed to the browser and may not have sounded yet. */
  private queued: { osc: OscillatorNode; time: number }[] = []
  /** The settings from before a run, which come back when it stops. */
  private before?: MetronomeConfig
  private next = { time: 0, bar: 0, beat: 0, sub: 0 }

  constructor() { const config = saved(); this.state = { running: false, config, beat: -1, bar: 0, bpm: config.bpm, silent: false, run: null } }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  get = () => this.state
  private set(s: Partial<State>) { this.state = { ...this.state, ...s }; this.listeners.forEach(f => f()) }

  configure(change: Partial<MetronomeConfig>) {
    const old = this.state.config, config = normalise({ ...old, ...change })
    config.bpm = clampBpm(config.bpm)
    if (config.subdivision !== old.subdivision) this.resubdivide(old, config.subdivision)
    this.set({ config, ...(!this.state.running && { bpm: config.bpm }) })
    if (this.out) this.out.gain.value = config.volume
    if (this.next.beat >= config.beats.length) Object.assign(this.next, { beat: 0, sub: 0, bar: this.next.bar + 1 })
    // A new tempo restarts the ladder, so that the number on screen is what sounds.
    if (change.bpm !== undefined && config.stepBpm && this.next.bar > 0) this.next.bar = 0
    // During a run the pattern is the exercise's, so only a change of tempo is kept: it moves the stages that follow too.
    if (this.state.run) { this.shiftRun(change.bpm); return }
    try { localStorage.setItem(STORE, JSON.stringify(config)) } catch { /* Private browsing: the settings last until the page closes. */ }
  }
  /** Goes to the first click of the new subdivision that is not earlier than the one planned next, so the beat stays where it was. */
  private resubdivide(old: MetronomeConfig, subdivision: number) {
    const n = this.next, sub = Math.ceil((n.sub * subdivision) / old.subdivision)
    n.time += (sub / subdivision - n.sub / old.subdivision) * (60 / bpmAt(old, n.bar))
    n.sub = sub
    if (sub === subdivision) this.nextBeat(old)
  }
  private nextBeat(c: MetronomeConfig) {
    this.next.sub = 0
    if (++this.next.beat >= c.beats.length) { this.next.beat = 0; this.next.bar++; this.nextStage() }
  }
  private shiftRun(bpm?: number) {
    const run = this.state.run
    if (!run || bpm === undefined) return
    const by = clampBpm(bpm) - run.stages[this.playing].bpm
    this.set({ run: { ...run, stages: run.stages.map(s => ({ ...s, bpm: clampBpm(s.bpm + by) })) } })
  }
  async context() {
    if (!this.ctx) {
      // An iPhone's silent switch mutes web audio, unless the page says that sound is what it is for.
      const { audioSession } = navigator as { audioSession?: { type: string } }
      if (audioSession) audioSession.type = 'playback'
      // A phone call or a locked screen can suspend the sound, and nothing else would bring it back.
      document.addEventListener('visibilitychange', () => { if (!document.hidden && this.state.running) void this.ctx?.resume().catch(() => {}) })
      this.ctx = new AudioContext({ latencyHint: 'interactive' })
      this.out = this.ctx.createGain()
      this.out.gain.value = this.state.config.volume
      this.out.connect(this.ctx.destination)
    }
    await this.ctx.resume()
    return this.ctx
  }
  async start() {
    if (this.state.running) return
    // Waiting for sound can take a moment. A stop or another start in between makes this one void.
    const mine = ++this.starts, ctx = await this.context()
    if (mine !== this.starts) return
    this.next = { time: ctx.currentTime + 0.1, bar: -this.state.config.countInBars, beat: 0, sub: 0 }
    this.beats = []; this.leads = []
    this.set({ running: true, beat: -1, bar: this.next.bar })
    // Browsers slow timers down in hidden tabs, so look further ahead there.
    this.timer = setInterval(() => this.schedule(document.hidden ? 1.5 : LOOKAHEAD), 25)
    this.schedule(LOOKAHEAD)
  }
  /** Runs an exercise from one of its stages. It counts in, goes from stage to stage, and stays on the last one. */
  startRun(stages: RunStage[], index = 0) {
    if (!stages[index]) return
    const hold = this.state.run?.hold ?? false
    this.stop()
    this.before = this.state.config
    this.playing = index
    this.set({ run: { stages, index, hold }, config: this.stageConfig(stages[index]), bpm: stages[index].bpm })
    void this.start().catch(() => this.stop())
  }
  /** Which stage the scheduler is in. It is slightly ahead of what is heard and shown. */
  private playing = 0
  private stageConfig = (s: RunStage) => ({ ...applyDrill({ ...this.state.config, subdivision: (this.before ?? this.state.config).subdivision }, s.drill.set), bpm: s.bpm })
  goTo = (index: number) => { const run = this.state.run; if (run) this.startRun(run.stages, Math.max(0, Math.min(run.stages.length - 1, index))) }
  /** New bar prompts for the run that is going on, wherever the stage's present ones are used. The click does not stop for them. */
  reprompt = (prompts: string[]) => {
    const run = this.state.run, old = run?.stages[run.index].prompts
    if (run) this.set({ run: { ...run, stages: run.stages.map(s => (s.prompts === old ? { ...s, prompts } : s)) } })
  }
  holdStage = (hold: boolean) => { const run = this.state.run; if (run) this.set({ run: { ...run, hold } }) }
  /** At the end of a bar: moves on when the stage has lasted long enough. */
  private nextStage() {
    const run = this.state.run
    if (!run || run.hold || this.next.bar < run.stages[this.playing].bars || !run.stages[this.playing + 1]) return
    this.playing++
    this.next.bar = 0
    this.set({ config: this.stageConfig(run.stages[this.playing]) })
  }
  private starts = 0
  stop = () => {
    this.starts++
    if (this.state.run) { this.set({ run: null, config: this.before ?? this.state.config }) }
    clearInterval(this.timer)
    for (const { osc, time } of this.queued) if (time > this.ctx!.currentTime) osc.disconnect()
    this.queued = []
    this.visuals.forEach(clearTimeout); this.visuals.clear()
    this.set({ running: false, beat: -1, bpm: this.state.config.bpm, silent: false })
  }
  /** Starts a pulse drill from its count-in, also when something else was running. */
  startDrill(set: Partial<MetronomeConfig>, bpm = this.state.config.bpm) { this.stop(); this.configure({ ...applyDrill({ ...this.state.config, bpm }, set) }); void this.start() }
  toggle = () => (this.state.running ? this.stop() : void this.start())

  private schedule(ahead: number) {
    const ctx = this.ctx!
    this.leads = [...this.leads.slice(-80), performance.now() / 1000 - ctx.currentTime]
    this.queued = this.queued.filter(q => q.time > ctx.currentTime)
    // After a short freeze the beat goes on where it would have been. After a long one, carry on from now.
    if (this.next.time < ctx.currentTime - 5) this.next.time = ctx.currentTime + 0.05
    while (this.next.time < ctx.currentTime + ahead) {
      const { time, bar, beat, sub } = this.next, c = this.state.config, playing = this.playing
      const bpm = bpmAt(c, bar), click = clickAt(c, bar, beat, sub)
      // A click that is too late stays silent: played now, it would be off the beat.
      if (click && time > ctx.currentTime - 0.005) this.click(Math.max(time, ctx.currentTime), click)
      if (!sub) {
        const delay = (time - ctx.currentTime + (ctx.outputLatency || 0)) * 1000
        this.beats.push(time)
        if (this.beats.length > 64) this.beats.shift()
        const t = setTimeout(() => { this.visuals.delete(t); const run = this.state.run; this.set({ beat, bar, bpm, silent: !click, ...(run && run.index !== playing && { run: { ...run, index: playing } }) }) }, Math.max(0, delay))
        this.visuals.add(t)
      }
      this.next.time += 60 / bpm / c.subdivision
      if (++this.next.sub >= c.subdivision) this.nextBeat(c)
    }
  }
  /** Beat times in performance.now() ms, sounding or not, for the timing check. */
  get beatTimes() {
    // The audio clock moves in small jumps, so one reading can lag by several ms. The smallest lead is the one read right after a jump.
    const lead = Math.min(...this.leads) + (this.ctx?.outputLatency || 0)
    return this.beats.map(t => (t + lead) * 1000)
  }
  private click(time: number, kind: 'accent' | 'normal' | 'quiet') {
    const ctx = this.ctx!, osc = ctx.createOscillator(), gain = ctx.createGain()
    osc.frequency.value = { accent: 1500, normal: 1000, quiet: 750 }[kind]
    gain.gain.setValueAtTime({ accent: 0.9, normal: 0.55, quiet: 0.2 }[kind], time)
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05)
    osc.connect(gain).connect(this.out!)
    osc.start(time); osc.stop(time + 0.06)
    this.queued.push({ osc, time })
  }
  /** Cues that need no look at the screen: `soon` before a change, `rest` when a block ends, `go` when one begins. */
  async cue(kind: 'soon' | 'rest' | 'go') {
    const asked = performance.now(), ctx = await this.context()
    // After a reload, sound waits for a touch. A cue from before that touch means nothing any more.
    if (performance.now() - asked > 1000) return
    for (const [i, f] of { soon: [659], rest: [880, 659], go: [659, 880] }[kind].entries()) {
      const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime + i * 0.18
      osc.frequency.value = f
      gain.gain.setValueAtTime(0.25, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7)
      osc.connect(gain).connect(ctx.destination); osc.start(t); osc.stop(t + 0.75)
    }
  }
}
export const metronome = new Engine()
export const useMetronome = () => useSyncExternalStore(metronome.subscribe, metronome.get)
