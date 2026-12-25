import { useCallback, useEffect, useState } from 'react'
import { ideas, MIN_DAYS, MIN_ENTRIES, REVIEW_DAYS, type Fact, type ReviewItem, type ReviewStats, type SavedReview } from '../shared/review'
import { api, useStore, useToday } from './store'
import { ConfirmButton, Panel, plural, showDate } from './ui'

type State = { enabled: boolean; stats: ReviewStats; sent: string; model: string; left: number; perDay: number; reviews: SavedReview[] }
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')

/** The app's own figures, and an AI reading of them that only runs when it is asked for. */
export function ReviewPanel() {
  const { data } = useStore(), today = useToday()
  const [state, setState] = useState<State | null>(null), [shown, setShown] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [note, setNote] = useState('')
  const load = useCallback(() => api<State>('GET', '/review?today=' + today).then(s => { setState(s); setProblem('') }, e => setProblem(message(e))), [today])
  // The figures follow what is logged while the page is open.
  useEffect(() => { void load() }, [load, data.logs, data.exercises])
  const act = async (work: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true); setProblem(''); setNote('')
    let failed = ''
    try { await work() } catch (e) { failed = message(e) }
    await load(); setProblem(failed); setBusy(false)
  }
  if (!state) return <Panel title="Practice review"><p className="pad" role="status">{problem || 'Looking at your practice…'}</p></Panel>

  const { enabled, stats, reviews, left } = state, review = reviews.find(r => r.id === shown) ?? reviews[0]
  const turn = (on: boolean) => act(() => api('PUT', '/review', { enabled: on }))
  const write = () => act(async () => {
    const r = await api<{ review: SavedReview; repeated: boolean }>('POST', '/review', { today })
    setShown(r.review.id)
    if (r.repeated) setNote('Nothing has changed since this review, so it is still the current one.')
  })
  return <Panel title="Practice review" sub="What is improving, what is stuck, and what to focus on next" side={enabled && stats.enough ? <button className="primary" onClick={write} disabled={busy || !left}>{busy ? 'Reading your practice…' : 'Review my practice'}</button> : undefined}>
    {!enabled && <div className="pad"><p>An AI model can read your recent practice and suggest what to work on. It is off until you turn it on, and then it runs only when you press the button.</p>
      <p className="hint">Each review sends your practice figures and journal notes from the list below to {state.model}, an open model that runs at Cloudflare, where this app is hosted. Your name and email are not sent. Cloudflare says it does not keep these texts or train AI on them. It is free.</p>
      <button className="primary" onClick={() => turn(true)} disabled={busy}>Turn on the AI review</button></div>}
    {problem && <p className="notice" role="alert">{problem}</p>}
    {note && <p className="notice" role="status">{note}</p>}
    {enabled && !stats.enough && <p className="pad">There is too little to go on yet. A review needs {MIN_ENTRIES} entries on {MIN_DAYS} different days in the last {REVIEW_DAYS}. You have {plural(stats.entries, 'entry', 'entries')} on {plural(stats.days, 'day')}.</p>}
    {enabled && !left && <p className="pad hint">That was the last review for today. You can ask for {state.perDay} a day.</p>}
    {review && <Review review={review} />}
    {review && <div className="pad actions">{reviews.length > 1 && <select aria-label="Earlier reviews" value={review.id} onChange={e => { setShown(e.target.value); setNote('') }}>{reviews.map(r => <option key={r.id} value={r.id}>{showDate(r.date, { month: 'long', day: 'numeric', year: 'numeric' })}, {new Date(r.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</option>)}</select>}
      <ConfirmButton key={review.id} confirm="Delete this review?" onConfirm={() => act(() => api('DELETE', '/review/' + review.id))}>Delete</ConfirmButton></div>}
    <details className="review-more"><summary>Your figures, worked out by the app</summary><ul>{stats.facts.filter(f => f.kind !== 'note').map(f => <li key={f.id}><FactText fact={f} /></li>)}</ul>
      <p className="hint">“Improving”, “stuck”, “slipping” and “steady” are this app's rule of thumb. They come from your ratings and tempo over the last eight weeks.</p></details>
    <details className="review-more"><summary>Exactly what {enabled ? 'is' : 'would be'} sent</summary><pre tabIndex={0}>{state.sent}</pre>
      <p className="hint">Fixed instructions for the AI go with it. Nothing else about you does.</p>
      {enabled && <button className="secondary small" onClick={() => turn(false)} disabled={busy}>Turn off the AI review</button>}</details>
  </Panel>
}

const FactText = ({ fact: f }: { fact: Fact }) => (f.exerciseId ? <><a href={'#/exercises/' + f.exerciseId}>{f.text.slice(0, end(f.text))}</a>{f.text.slice(end(f.text))}</> : <>{f.text}</>)
/** The name ends where its category starts. */
const end = (text: string) => Math.max(0, text.search(/ \([^()]*\)(:| has been ready)/))

function Review({ review: { review: r, facts, date, model } }: { review: SavedReview }) {
  // The figures of an exercise are written out once, where it comes up first.
  const above = new Set([...r.improving, ...r.stuck].flatMap(i => i.facts))
  const short = (f: Fact) => (end(f.text) ? <a href={'#/exercises/' + f.exerciseId}>{f.text.slice(0, end(f.text))}</a> : null)
  const items = (title: string, list: ReviewItem[]) => list.length > 0 && <><h3>{title}</h3><ul>{list.map((i, n) => <li key={n}>
    <p>{i.text}</p>{i.try && <p><strong>Try:</strong> {i.try}</p>}{i.idea && <p><strong>Idea:</strong> {ideas[i.idea]}</p>}
    {i.facts.flatMap(id => facts.find(f => f.id === id) ?? []).filter(f => list !== r.focus || f.kind !== 'note' || !above.has(f.id)).map(f => <p key={f.id} className="fact">{f.kind === 'note' ? f.text : list === r.focus && above.has(f.id) ? short(f) : <FactText fact={f} />}</p>)}</li>)}</ul></>
  return <article className="review pad">{r.summary && <p>{r.summary}</p>}
    {items('Improving', r.improving)}{items('Stuck', r.stuck)}{items('Focus next', r.focus)}
    <p className="hint review-meta">Written by {model} on {showDate(date, { month: 'long', day: 'numeric' })}. The gray lines are your own figures and notes. The rest is the AI's reading, which can be wrong. It changes nothing in your schedule. The ideas are inspired by Molly Gebrian's work, and she has not reviewed or endorsed any of this.</p></article>
}
