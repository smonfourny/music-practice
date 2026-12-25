import { useId, useState } from 'react'
import { plusDays, weekday, type Category, type Log } from '../shared/domain'
import { Dot, minutesText, Panel, showDate } from './ui'

const W = 640, H = 200, L = 40, R = 16, T = 16, B = 28
const short = (d: string) => showDate(d, { month: 'short', day: 'numeric' })

/** Working tempo over time, with the target as a reference line. One axis, one series. */
export function TempoChart({ logs, target }: { logs: Log[]; target?: number }) {
  const [at, setAt] = useState<number | null>(null), id = useId()
  const points = logs.filter(l => l.bpm).reverse()
  if (points.length < 2) return null
  const values = [...points.map(p => p.bpm!), ...(target ? [target] : [])]
  const step = Math.max(...values) - Math.min(...values) > 80 ? 40 : Math.max(...values) - Math.min(...values) > 30 ? 20 : 10
  const lo = Math.max(0, Math.floor((Math.min(...values) - 1) / step) * step), hi = Math.ceil((Math.max(...values) + 1) / step) * step
  const t0 = Date.parse(points[0].date), t1 = Date.parse(points.at(-1)!.date)
  const x = (i: number) => L + (t1 === t0 ? i / (points.length - 1) : (Date.parse(points[i].date) - t0) / (t1 - t0)) * (W - L - R), y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const near = (clientX: number, box: DOMRect) => { const px = ((clientX - box.left) / box.width) * W; return points.reduce((b, _, i) => (Math.abs(x(i) - px) < Math.abs(x(b) - px) ? i : b), 0) }
  const p = at !== null ? points[at] : null
  return <Panel title="Tempo" sub={target ? 'Working tempo against your target' : 'Working tempo'}><figure className="chart" aria-labelledby={id}>
    <figcaption id={id} className="chart-tip">{p ? <><strong>{p.bpm} BPM</strong> on {short(p.date)}</> : <>From <strong>{points[0].bpm}</strong> to <strong>{points.at(-1)!.bpm} BPM</strong>{target && `. Target ${target}`}</>}</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Tempo by date. The same figures are in the history below." onPointerMove={e => setAt(near(e.clientX, e.currentTarget.getBoundingClientRect()))} onPointerLeave={() => setAt(null)}>
      {Array.from({ length: (hi - lo) / step + 1 }, (_, i) => lo + i * step).map(v => <g key={v}><line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
      {target && <><line className="target" x1={L} x2={W - R} y1={y(target)} y2={y(target)} /><text x={W - R} y={y(target) - 6} textAnchor="end">Target {target}</text></>}
      {at !== null && <line className="cross" x1={x(at)} x2={x(at)} y1={T} y2={H - B} />}
      <polyline className="series" points={points.map((q, i) => `${x(i)},${y(q.bpm!)}`).join(' ')} />
      {points.length <= 40 && points.map((q, i) => <circle key={q.id} className="point" cx={x(i)} cy={y(q.bpm!)} r={at === i ? 6 : 4} />)}
      <text x={L} y={H - 8}>{short(points[0].date)}</text><text x={W - R} y={H - 8} textAnchor="end">{short(points.at(-1)!.date)}</text>
    </svg></figure></Panel>
}

export function WeeksChart({ logs, today }: { logs: Log[]; today: string }) {
  const [at, setAt] = useState<number | null>(null)
  const monday = plusDays(today, -((weekday(today) + 6) % 7))
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const from = plusDays(monday, (i - 11) * 7), to = plusDays(from, 6)
    return { from, minutes: logs.reduce((n, l) => n + (l.date >= from && l.date <= to ? l.minutes ?? 0 : 0), 0) }
  })
  const max = Math.max(...weeks.map(w => w.minutes)), step = [10, 15, 30, 60, 120, 180, 300, 600, 1200].find(s => max / s <= 4) ?? 3000, top = Math.max(step, Math.ceil(max / step) * step)
  const slot = (W - L - R) / 12, y = (v: number) => T + (1 - v / top) * (H - T - B), w = at !== null ? weeks[at] : weeks[11]
  return <Panel title="Practice time by week"><figure className="chart"><figcaption className="chart-tip"><strong>{minutesText(w.minutes)}</strong> {at === null || at === 11 ? 'this week' : `in the week of ${short(w.from)}`}</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={weeks.map(k => `Week of ${short(k.from)}: ${k.minutes} minutes`).join('. ')} onPointerLeave={() => setAt(null)}>
      {Array.from({ length: top / step + 1 }, (_, i) => i * step).map(v => <g key={v}><line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
      {weeks.map((k, i) => { const cx = L + slot * (i + 0.5), h = H - B - y(k.minutes), r = Math.min(4, h)
        return <g key={k.from} onPointerEnter={() => setAt(i)}><rect x={cx - slot / 2} y={T} width={slot} height={H - T - B} className="hit" />
          {h > 0 && <path className={at === null || at === i ? 'bar' : 'bar dim'} d={`M${cx - 11} ${H - B}V${H - B - h + r}q0 ${-r} ${r} ${-r}h${22 - 2 * r}q${r} 0 ${r} ${r}V${H - B}z`} />}
          {(i % 3 === 2 || i === 0) && <text x={cx} y={H - 8} textAnchor="middle">{short(k.from)}</text>}</g> })}
    </svg></figure></Panel>
}

export function CategoryTime({ logs, categories, focus }: { logs: Log[]; categories: Category[]; focus: string }) {
  const by = new Map<string, number>()
  for (const l of logs) if (l.minutes) by.set(l.category ?? '', (by.get(l.category ?? '') ?? 0) + l.minutes)
  const list = [...by].sort((a, b) => b[1] - a[1]), max = Math.max(1, ...by.values()), all = [...by.values()].reduce((a, b) => a + b, 0)
  if (!list.length) return null
  return <Panel title="Where the time went" sub="Last 28 days"><table className="bars"><tbody>{list.map(([id, n]) => { const c = categories.find(x => x.id === id)
    return <tr key={id}><th scope="row"><Dot category={c} /> {c?.name ?? 'No category'}{id === focus && <span className="tag">Focus</span>}</th><td><progress value={n} max={max} aria-hidden="true" /></td><td className="nowrap">{minutesText(n)} · {Math.round((n / all) * 100)}%</td></tr> })}</tbody></table></Panel>
}
