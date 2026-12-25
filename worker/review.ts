// The AI practice review, on Cloudflare Workers AI. Only accounts with a row in ai_access can use it, and only once they turn
// it on. To everyone else these routes do not exist.
import { Hono } from 'hono'
import { z } from 'zod'
import { plusDays } from '../shared/domain'
import { answerFormat, MIN_DAYS, MIN_ENTRIES, readAnswer, reviewStats, systemPrompt, TREND_DAYS, userPrompt, type SavedReview } from '../shared/review'
import { dateSchema, idSchema } from '../shared/schema'
import { sha256, type AppEnv, type User } from './auth'
import { settingsOf, toCategory, toExercise, toLog, toPiece, type Row } from './rows'

/** Price in neurons per million tokens: https://developers.cloudflare.com/workers-ai/platform/pricing/ */
const MODEL = { id: '@cf/google/gemma-4-26b-a4b-it', name: 'Gemma 4 26B', input: 9_091, output: 27_273 } as const
const MAX_OUTPUT = 1_500, MAX_PROMPT = 24_000, TIMEOUT = 60_000
/** The free plan gives the whole Cloudflare account 10,000 neurons a day. The app stops itself long before that. */
export const LIMITS = { perPersonDay: 5, neuronsDay: 1_000, neuronsMonth: 10_000 }

const neurons = (input: number, output: number) => Math.ceil((input * MODEL.input + output * MODEL.output) / 1e6)
const utcDay = () => new Date().toISOString().slice(0, 10)

const access = (db: D1Database, userId: string) => db.prepare('SELECT enabled FROM ai_access WHERE user_id = ?').bind(userId).first<{ enabled: number }>()

async function material(db: D1Database, user: User, today: string) {
  const of = (table: string) => db.prepare(`SELECT * FROM ${table} WHERE user_id = ?`).bind(user.id)
  const [logs, exercises, pieces, categories] = await db.batch<Row>([
    db.prepare('SELECT * FROM logs WHERE user_id = ? AND date > ? AND date <= ? ORDER BY date DESC LIMIT 1000').bind(user.id, plusDays(today, -TREND_DAYS), today),
    of('exercises'), of('pieces'), of('categories'),
  ])
  const stats = reviewStats({ logs: logs.results.map(toLog), exercises: exercises.results.map(toExercise), pieces: pieces.results.map(toPiece), categories: categories.results.map(toCategory), settings: settingsOf(user) }, today)
  return { stats, prompt: userPrompt(stats.facts, today) }
}

type Reply = { choices?: { message?: { content?: string | null } }[]; response?: unknown; usage?: { prompt_tokens?: number; completion_tokens?: number } }
type Vars = AppEnv & { Variables: { enabled: boolean } }

export const review = new Hono<Vars>()
  .use(async (c, next) => {
    const row = await access(c.env.DB, c.get('user').id)
    if (!row) return c.json({ error: 'Not found' }, 404)
    c.set('enabled', !!row.enabled)
    await next()
  })
  .get('/', async c => {
    const db = c.env.DB, user = c.get('user'), today = dayOf(c.req.query('today'))
    const [{ stats, prompt }, saved, used] = await Promise.all([
      material(db, user, today),
      db.prepare('SELECT id, date, body, created_at FROM ai_reviews WHERE user_id = ? ORDER BY created_at DESC LIMIT 12').bind(user.id).all<Row>(),
      db.prepare('SELECT COUNT(*) AS n FROM ai_ledger WHERE user_id = ? AND day = ?').bind(user.id, utcDay()).first<{ n: number }>(),
    ])
    return c.json({
      enabled: c.get('enabled'), stats, sent: prompt, model: MODEL.name, left: Math.max(0, LIMITS.perPersonDay - used!.n), perDay: LIMITS.perPersonDay,
      reviews: saved.results.map(toReview),
    })
  })
  .put('/', async c => {
    const { enabled } = z.object({ enabled: z.boolean() }).parse(await c.req.json().catch(() => null))
    await c.env.DB.prepare('UPDATE ai_access SET enabled = ? WHERE user_id = ?').bind(+enabled, c.get('user').id).run()
    return c.json({ enabled })
  })
  .post('/', async c => {
    const db = c.env.DB, user = c.get('user')
    if (!c.get('enabled')) return c.json({ error: 'Turn the AI review on first.' }, 403)
    if (!c.env.AI) return c.json({ error: 'The AI review is not available on this server.' }, 503)
    const { today } = z.object({ today: dateSchema }).parse(await c.req.json().catch(() => null))
    const { stats, prompt } = await material(db, user, dayOf(today))
    if (!stats.enough) return c.json({ error: `There is too little to go on yet. It takes ${MIN_ENTRIES} entries on ${MIN_DAYS} different days.` }, 422)

    const content = prompt.slice(0, MAX_PROMPT), hash = await sha256([MODEL.id, systemPrompt, content].join('\n'))
    const same = await db.prepare('SELECT id, date, body, created_at FROM ai_reviews WHERE user_id = ? AND sent_hash = ? LIMIT 1').bind(user.id, hash).first<Row>()
    if (same) return c.json({ review: toReview(same), repeated: true })

    // Books the highest possible cost first, in one statement, so that calls at the same moment cannot pass a limit together.
    const call = crypto.randomUUID(), day = utcDay(), most = neurons((systemPrompt.length + content.length) / 2, MAX_OUTPUT)
    const booked = await db.prepare(
      `INSERT INTO ai_ledger (id, user_id, day, model, neurons, status, created_at) SELECT ?1, ?2, ?3, ?4, ?5, 'started', ?6
       WHERE (SELECT COUNT(*) FROM ai_ledger WHERE user_id = ?2 AND day = ?3) < ?7
         AND (SELECT COALESCE(SUM(neurons), 0) FROM ai_ledger WHERE day = ?3) + ?5 <= ?8
         AND (SELECT COALESCE(SUM(neurons), 0) FROM ai_ledger WHERE day >= ?9) + ?5 <= ?10`,
    ).bind(call, user.id, day, MODEL.id, most, Date.now(), LIMITS.perPersonDay, LIMITS.neuronsDay, day.slice(0, 8) + '01', LIMITS.neuronsMonth).run()
    if (!booked.meta.changes) return c.json({ error: 'The limit for AI reviews is reached. Try again tomorrow. Your own figures are always here.' }, 429)

    const settle = (status: string, u?: Reply['usage']) => db.prepare('UPDATE ai_ledger SET status = ?, input_tokens = ?, output_tokens = ?, neurons = ? WHERE id = ?')
      .bind(status, u?.prompt_tokens ?? null, u?.completion_tokens ?? null, u?.prompt_tokens !== undefined && u.completion_tokens !== undefined ? neurons(u.prompt_tokens, u.completion_tokens) : most, call)
    let reply: Reply
    try {
      reply = await (c.env.AI.run as (model: string, input: object, options: AiOptions) => Promise<Reply>)(MODEL.id, {
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content }],
        max_tokens: MAX_OUTPUT, temperature: 0.3, response_format: answerFormat, chat_template_kwargs: { enable_thinking: false },
      }, { signal: AbortSignal.timeout(TIMEOUT) })
    } catch (e) {
      // The name only: a message could quote what was sent.
      console.error('AI review failed:', (e as Error).name)
      await settle('failed').run()
      return c.json({ error: 'The AI service did not answer. It may be busy, or the free allowance for today may be used up. Try again later.' }, 502)
    }
    const raw = reply.choices?.[0]?.message?.content ?? reply.response ?? ''
    const text = readAnswer(typeof raw === 'string' ? raw : JSON.stringify(raw), stats.facts)
    if (!text) {
      await settle('unusable', reply.usage).run()
      return c.json({ error: 'The AI gave an answer that did not match your figures, so it is not shown. You can try once more.' }, 502)
    }
    const saved: SavedReview = { id: crypto.randomUUID(), date: today, model: MODEL.name, createdAt: Date.now(), facts: stats.facts, review: text }
    const { id, date, createdAt, ...body } = saved
    await db.batch([settle('ok', reply.usage), db.prepare('INSERT INTO ai_reviews (user_id, id, date, sent_hash, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(user.id, id, date, hash, JSON.stringify(body), createdAt)])
    return c.json({ review: saved, repeated: false })
  })
  .delete('/:id', async c => {
    const { meta } = await c.env.DB.prepare('DELETE FROM ai_reviews WHERE user_id = ? AND id = ?').bind(c.get('user').id, idSchema.parse(c.req.param('id'))).run()
    return meta.changes ? c.json({ ok: true }) : c.json({ error: 'Not found' }, 404)
  })

const toReview = (r: Row): SavedReview => ({ ...JSON.parse(String(r.body)), id: String(r.id), date: String(r.date), createdAt: Number(r.created_at) })
/** The player's own calendar day, which can be one off from the server's. */
function dayOf(value: string | undefined) {
  const now = utcDay()
  return dateSchema.refine(d => d >= plusDays(now, -1) && d <= plusDays(now, 1), 'Date is not today').parse(value)
}
