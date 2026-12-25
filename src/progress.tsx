import { useState } from 'react'
import { plusDays, type Log } from '../shared/domain'
import { CategoryTime, WeeksChart } from './charts'
import { LogDialog } from './forms'
import { ReviewPanel } from './review'
import { ScaleGrid } from './scales'
import { useStore, useToday } from './store'
import { LogRow, minutesText, PageHead, Panel, showDate } from './ui'

export function ProgressPage() {
  const { data } = useStore(), today = useToday()
  const [query, setQuery] = useState(''), [cat, setCat] = useState(''), [shown, setShown] = useState(40), [log, setLog] = useState<Log | null>(null)
  const recent = data.logs.filter(l => l.date > plusDays(today, -28) && l.date <= today), days = new Set(recent.map(l => l.date)).size
  const q = query.trim().toLowerCase()
  const found = data.logs.filter(l => (!cat || l.category === cat) && [l.name, l.section, l.notes, l.goal, l.obstacle, l.strategy, l.nextFocus].some(t => t.toLowerCase().includes(q)))
  const tempo = data.exercises.filter(e => !e.archived && e.bpm && e.targetBpm).map(e => ({ e, first: data.logs.findLast(l => l.exerciseId === e.id && l.bpm)?.bpm })).sort((a, b) => b.e.bpm! / b.e.targetBpm! - a.e.bpm! / a.e.targetBpm!)
  return <><PageHead title="Progress" sub="Days off are part of the plan, so there is no streak to protect." />
    <div className="metrics"><div className="metric"><span className="metric-label">Last 28 days</span><strong className="words">{minutesText(recent.reduce((n, l) => n + (l.minutes ?? 0), 0))}</strong></div><div className="metric"><span className="metric-label">Days practiced</span><strong>{days}<small> / 28</small></strong></div><div className="metric"><span className="metric-label">All entries</span><strong>{data.logs.length}</strong></div></div>
    {data.aiReview && <ReviewPanel />}
    <WeeksChart logs={data.logs} today={today} />
    <CategoryTime logs={recent} categories={data.categories} focus={data.settings.focusCategory} />
    {data.scales.length > 0 && <ScaleGrid />}
    {tempo.length > 0 && <Panel title="Tempo against target"><table className="bars"><tbody>{tempo.map(({ e, first }) => <tr key={e.id}><th scope="row"><a href={'#/exercises/' + e.id}>{e.name}</a></th><td><progress value={Math.min(e.bpm!, e.targetBpm!)} max={e.targetBpm} aria-hidden="true" /></td><td className="nowrap">{e.bpm} / {e.targetBpm} BPM{first && first !== e.bpm ? `, from ${first}` : ''}</td></tr>)}</tbody></table></Panel>}
    <Panel title="Journal"><div className="filters pad"><input type="search" aria-label="Search the journal" placeholder="Search notes, goals, obstacles…" value={query} onChange={e => { setQuery(e.target.value); setShown(40) }} /><select aria-label="Category" value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option>{data.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      {found.slice(0, shown).map((l, i) => <div key={l.id}>{found[i - 1]?.date !== l.date && <h3 className="day-head">{showDate(l.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</h3>}<LogRow log={l} category={data.categories.find(c => c.id === l.category)} onEdit={() => setLog(l)} /></div>)}
      {!found.length && <p className="empty">{data.logs.length ? 'No entry matches.' : 'What you log will show here.'}</p>}
      {found.length > shown && <button className="subtle" onClick={() => setShown(n => n + 40)}>Show more</button>}</Panel>
    {log && <LogDialog log={log} onClose={() => setLog(null)} />}</>
}
