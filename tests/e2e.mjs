// Browser test of the built app against the real Worker and a throwaway local D1 database.
// Needs `npm run build` first, and Playwright with Chromium on the machine. Usage: npm run test:e2e [screenshot folder]
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const shots = process.argv[2], port = 8791, base = `http://localhost:${port}`, state = mkdtempSync(join(tmpdir(), 'practice-room-'))
if (shots) mkdirSync(shots, { recursive: true })
const wrangler = args => execFileSync('npx', ['wrangler', ...args], { stdio: 'pipe', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } })

// Sign-in itself is covered by tests/api.test.ts. Here two people are already signed in.
const users = ['Ada', 'Ben'].map(name => ({ name, token: randomBytes(32).toString('hex') }))
wrangler(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state])
const seed = join(state, 'seed.sql')
writeFileSync(seed, users.map(({ name, token }) => `
  INSERT INTO users (id, google_sub, email, name, created_at) VALUES ('${name}', '${name}', '${name.toLowerCase()}@example.com', '${name}', 1);
  INSERT INTO sessions VALUES ('${createHash('sha256').update(token).digest('hex')}', '${name}', 4102444800000);
  INSERT INTO categories (user_id, id, name, color, subcategories, position) VALUES ('${name}', 'warmup', 'Warm-up', '#b77952', '["Chromatic exercises"]', 0), ('${name}', 'rhythm', 'Chords and Rhythm', '#a98b43', '["Eighth-note rhythms","Internal pulse"]', 2),
    ('${name}', 'scales', 'Scales', '#598775', '["Major scales"]', 3), ('${name}', 'reading', 'Reading', '#507b9b', '["Notes on the fretboard"]', 1), ('${name}', 'improv', 'Improvisation', '#9275a4', '["Targeting guide tones"]', 4), ('${name}', 'repertoire', 'Repertoire', '#ca826e', '["Passages"]', 5);`).join(''))
// Ada may use the AI review, and has one from before. No AI runs here.
const savedReview = { model: 'Test model', facts: [{ id: 'e1', kind: 'exercise', trend: 'stuck', exerciseId: 'x', text: 'Backbeat (Chords and Rhythm): stuck. Tempo 60 BPM.' }],
  review: { summary: 'The backbeat needs care.', improving: [], stuck: [{ facts: ['e1'], text: 'The strum comes early.', try: 'Count aloud.' }], focus: [{ facts: ['e1'], text: 'Mute the strings and listen.', idea: 'pulse' }] } }
writeFileSync(seed, `INSERT INTO ai_access (user_id) VALUES ('Ada'); INSERT INTO ai_reviews VALUES ('Ada', 'r1', '2026-12-01', 'x', '${JSON.stringify(savedReview)}', 1);`, { flag: 'a' })
wrangler(['d1', 'execute', 'DB', '--local', '--persist-to', state, '--file', seed])
const server = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(port), '--persist-to', state], { stdio: 'ignore', detached: true })
const browser = await chromium.launch()
const errors = []

async function open(user, options = {}) {
  const context = await browser.newContext({ timezoneId: 'America/Montreal', ...options })
  if (user) await context.addCookies([{ name: '__Host-session', value: user.token, domain: 'localhost', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }])
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.goto(base)
  return page
}
const shot = (page, name) => shots && page.screenshot({ path: join(shots, name + '.png'), fullPage: true })
const go = (page, path) => page.evaluate(p => { location.hash = '#/' + p }, path)
const step = async (name, run) => { const t = Date.now(); await run(); console.log(`✓ ${name} (${Date.now() - t} ms)`) }

try {
  for (let i = 0; ; i++) { if (await fetch(base + '/api/me').then(r => r.ok, () => false)) break; assert(i < 100, 'the server did not start'); await new Promise(r => setTimeout(r, 200)) }
  let page
  await step('signed-out visitors see only the sign-in page', async () => {
    const p = await open(null)
    await p.getByRole('link', { name: 'Sign in with Google' }).waitFor()
    await shot(p, 'sign-in'); await p.context().close()
  })
  await step('starter set fills the day, rhythm first', async () => {
    page = await open(users[0], { viewport: { width: 1280, height: 900 } })
    await page.getByRole('button', { name: 'Use the starter set' }).click()
    await page.getByRole('link', { name: 'Blues guide tones' }).waitFor()
    assert.equal(await page.locator('.agenda li').count(), 6)
    assert.equal(await page.locator('.agenda li a').first().innerText(), 'Internal pulse')
    await shot(page, 'today')
  })
  await step('quick completion keeps the stage; rating it moves the schedule', async () => {
    await page.getByRole('button', { name: 'Mark Scale shapes as practiced' }).click()
    const row = page.locator('.agenda li', { hasText: 'Scale shapes' })
    await row.getByRole('button', { name: 'Comfortable' }).click()
    await row.getByText('Next session tomorrow').waitFor()
  })
  await step('manual order survives a reload', async () => {
    const names = () => page.locator('.agenda li a').allInnerTexts()
    const before = await names()
    await page.getByRole('button', { name: `Move ${before[2]} up` }).click()
    await page.getByText('Your order').waitFor()
    await page.waitForLoadState('networkidle')
    await page.reload(); await page.getByText('Your order').waitFor()
    assert.deepEqual(await names(), [before[0], before[2], before[1], ...before.slice(3)])
  })
  await step('a rest day asks for nothing', async () => {
    await page.getByRole('button', { name: 'Make today a rest day' }).click()
    await page.getByRole('heading', { name: 'Rest day' }).waitFor()
    await page.getByRole('button', { name: 'Practice today after all' }).click()
    await page.getByRole('heading', { name: 'Today', exact: true }).waitFor()
  })
  await step('free practice can be logged for a past date', async () => {
    await page.getByRole('button', { name: 'Log practice' }).click()
    await page.getByLabel('What did you practice?').fill('Jazz voicings')
    await page.getByLabel('Date', { exact: true }).fill('2026-01-15')
    await page.getByLabel('Minutes', { exact: true }).fill('25')
    await page.getByRole('textbox', { name: 'Notes' }).fill('Drop 2 shapes')
    await shot(page, 'log-dialog')
    await page.getByRole('button', { name: 'Save practice' }).click()
    await go(page, 'calendar/2026-01-15')
    await page.getByText('Drop 2 shapes').waitFor()
  })
  await step('a piece and its passage can be suspended and resumed', async () => {
    await go(page, 'repertoire')
    await page.getByRole('button', { name: 'Add piece' }).click()
    await page.getByLabel('Title').fill('Blue Bossa'); await page.getByRole('dialog').getByRole('button', { name: 'Add to today' }).click()
    // The piece is in today's plan by itself, and the add dialog is of use even when nothing is left to add.
    await go(page, 'today'); await page.getByRole('link', { name: 'Blue Bossa', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Add to today' }).click(); await page.getByText('already in today').waitFor()
    await shot(page, 'add-empty'); await page.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Skip Blue Bossa today' }).click()
    await page.getByRole('button', { name: 'Add to today' }).click(); await shot(page, 'add'); await page.getByRole('dialog').getByRole('button', { name: 'Blue Bossa' }).click()
    await page.getByRole('button', { name: 'Close' }).click(); await page.getByRole('link', { name: 'Blue Bossa', exact: true }).waitFor()
    await go(page, 'repertoire'); await page.getByRole('link', { name: 'Whole piece' }).waitFor()
    await page.getByRole('button', { name: 'Add passage' }).click(); await page.getByLabel('Which part?').waitFor(); await page.getByRole('button', { name: /^Custom/ }).click()
    await page.getByRole('textbox', { name: 'Name' }).fill('Blue Bossa bridge'); await page.getByLabel('Target BPM').fill('140'); await page.getByRole('button', { name: 'Save exercise' }).click()
    await page.getByRole('link', { name: 'Blue Bossa bridge' }).waitFor()
    await page.getByRole('button', { name: 'Suspend' }).click()
    await page.getByText(/suspended since/).waitFor()
    await shot(page, 'repertoire')
    await go(page, 'today'); await page.getByRole('heading', { name: 'Today', exact: true }).waitFor()
    assert.equal(await page.getByRole('link', { name: /Blue Bossa/ }).count(), 0)
    await go(page, 'repertoire'); await page.getByRole('button', { name: 'Resume' }).click()
    await page.getByText('Welcome back to Blue Bossa').waitFor()
    await go(page, 'today'); await page.getByRole('link', { name: 'Blue Bossa bridge' }).waitFor(); await shot(page, 'today-pieces')
  })
  await step('logging a whole piece moves its schedule; logging a section does not', async () => {
    const stage = () => page.evaluate(async () => (await (await fetch('/api/data')).json()).exercises.find(e => e.id.startsWith('whole_')).schedule.step)
    for (const [section, expected] of [['Bridge', 0], ['', 1]]) {
      await go(page, 'repertoire'); await page.getByRole('button', { name: 'Log piece' }).click()
      await page.getByLabel(/^Section/).fill(section)
      await page.getByRole('group', { name: /By the end/ }).getByRole('button', { name: 'Solid' }).click()
      await page.getByRole('button', { name: 'Save practice' }).click(); await page.getByRole('dialog').waitFor({ state: 'detached' })
      assert.equal(await stage(), expected)
    }
  })
  const stored = change => page.evaluate(c => { const s = JSON.parse(localStorage['practice-room-session']); localStorage['practice-room-session'] = JSON.stringify({ ...s, ...c, ...(c.left && { spent: s.blocks[s.index].seconds - c.left }) }) }, change)
  const logCount = () => page.evaluate(async () => (await (await fetch('/api/logs')).json()).logs.length)
  const until = async n => { for (let i = 0; i < 40 && await logCount() !== n; i++) await page.waitForTimeout(100); assert.equal(await logCount(), n) }
  let atStart = 0
  await step('a session waits between exercises and needs only one key', async () => {
    atStart = await logCount()
    await go(page, 'today'); await page.getByRole('button', { name: /Start timed session/ }).click()
    await page.getByLabel(/Start the metronome for me/).check()
    await shot(page, 'session-setup')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await page.getByRole('button', { name: 'Begin' }).waitFor(); await shot(page, 'session-wait')
    await page.keyboard.press('PageDown'); await page.getByRole('button', { name: 'Pause' }).waitFor()
    await page.getByRole('button', { name: 'Stop', exact: true }).waitFor() // The metronome started with it.
    await page.getByRole('button', { name: 'Pause' }).click(); await page.getByRole('button', { name: 'Resume' }).waitFor()
    const left = await page.getByRole('timer').innerText()
    await page.waitForTimeout(1200)
    assert.equal(await page.getByRole('timer').innerText(), left, 'a paused timer stands still')
    // The pedal has to work while a button still has the focus.
    await page.keyboard.press('PageUp'); await page.getByRole('button', { name: 'Pause' }).waitFor()
    // The end of the time leads to the change by itself, and the change waits.
    await stored({ left: 3, since: null }); await page.reload(); await page.getByText(/^Get ready/).waitFor(); await shot(page, 'session-soon')
    await page.keyboard.press('Space')
    await page.getByText('Change sheets. Next up').waitFor(); await shot(page, 'session-change')
    const waiting = await page.locator('h1').innerText()
    await page.waitForTimeout(1200)
    assert.equal(await page.locator('h1').innerText(), waiting)
    assert.equal(await page.getByRole('timer').count(), 0)
    await page.getByRole('button', { name: 'Next' }).click(); await page.getByRole('timer').waitFor()
    assert.equal(await page.locator('h1').innerText(), waiting)
  })
  await step('ratings come once, at the end, and a failed save repeats nothing', async () => {
    await stored({ left: 1, since: null }); await page.reload(); await page.getByRole('button', { name: 'Resume' }).click()
    await page.getByText('Change sheets. Next up').waitFor()
    await page.getByRole('button', { name: /End session/ }).click(); await page.getByRole('button', { name: 'Stop and rate what you played?' }).click()
    await page.getByRole('heading', { name: 'How did it go?' }).waitFor()
    assert.equal(await page.getByRole('group', { name: 'By the end' }).count(), 2)
    // Both are saved already, before anything is rated.
    await until(atStart + 2)
    await page.getByRole('group', { name: 'By the end' }).first().getByRole('button', { name: 'Solid' }).click()
    await page.getByText('Tempo and notes').first().click(); await page.getByLabel('What to work on next time').first().fill('Lighter left hand')
    await shot(page, 'session-review')
    // The second entry fails once.
    let calls = 0
    await page.route('**/api/logs/*', r => (++calls === 2 ? r.abort() : r.continue()))
    await page.getByRole('button', { name: 'Save session' }).click(); await page.getByText(/No connection/).waitFor()
    await page.getByRole('button', { name: 'Save session' }).click()
    await page.getByRole('button', { name: /Start timed session/ }).waitFor()
    await page.unroute('**/api/logs/*')
    assert.equal(await logCount(), atStart + 2)
    await go(page, 'progress'); await page.getByText('Lighter left hand').waitFor()
    await shot(page, 'progress')
  })
  await step('the AI review is off until it is turned on, and only the chosen account sees it', async () => {
    await go(page, 'progress')
    await page.getByRole('button', { name: 'Turn on the AI review' }).waitFor(); await page.getByText('The strum comes early.').waitFor()
    await page.getByText(/^Exactly what/).click(); await page.getByText(/^Today is/).waitFor(); await shot(page, 'review-off')
    await page.getByRole('button', { name: 'Turn on the AI review' }).click()
    await page.getByText(/too little to go on|Review my practice/).first().waitFor(); await shot(page, 'review-on')
    await page.getByRole('button', { name: 'Turn off the AI review' }).click(); await page.getByRole('button', { name: 'Turn on the AI review' }).waitFor()
    await page.getByRole('button', { name: 'Delete' }).click(); await page.getByRole('button', { name: 'Delete this review?' }).click()
    await page.getByText('The strum comes early.').waitFor({ state: 'detached' })
    const ben = await open(users[1]); await go(ben, 'progress'); await ben.getByRole('heading', { name: 'Journal' }).waitFor()
    assert.equal(await ben.getByText(/AI|Practice review/).count(), 0); await ben.context().close()
  })
  await step('an exercise is checked off as soon as it is done, and counts once', async () => {
    const ids = ['one', 'two'], before = await logCount(), user = await page.evaluate(async () => (await (await fetch('/api/data')).json()).user.email)
    const read = id => page.evaluate(async id => { const [{ exercises }, { logs }] = await Promise.all(['data', 'logs'].map(x => fetch('/api/' + x).then(r => r.json()))); return { e: exercises.find(e => e.id === id), logs: logs.filter(l => l.exerciseId === id) } }, id)
    await page.evaluate(async () => { for (const id of ['one', 'two']) await fetch('/api/exercises/' + id, { method: 'PUT', body: JSON.stringify({ name: 'Check ' + id, category: 'scales', mode: 'spaced', minutes: 5, startDue: '2026-01-01' }) }) })
    // A session that began before this existed: the first exercise is already over, and the second one is running.
    await page.evaluate(([user, ids]) => { localStorage['practice-room-session'] = JSON.stringify({ user, started: Date.now(), blocks: ids.map(exerciseId => ({ kind: 'work', exerciseId, seconds: 300, part: 1, parts: 1 })), index: 1, spent: 100, since: null, hold: true, waiting: false, click: false, reviewing: false, practised: { one: 300 }, first: {}, end: {}, logged: [], drilled: {}, marks: {}, parts: {}, spots: [] }) }, [user, ids])
    await page.route('**/api/logs/*', r => r.abort()); await go(page, 'session'); await page.reload(); await page.getByText('Saving…').waitFor(); await page.getByText('1 of 2 done').waitFor()
    await page.unroute('**/api/logs/*'); await page.reload(); await until(before + 1); await shot(page, 'session-checked')
    assert.equal((await read('one')).logs[0].minutes, 5)
    await go(page, 'today'); await page.getByRole('button', { name: 'Check one is done' }).waitFor()
    await page.locator('.agenda li', { hasText: 'Check one' }).getByRole('button', { name: 'Solid' }).click(); await page.getByText(/^Solid\. Next session/).first().waitFor()
    await page.getByRole('button', { name: 'Resume session' }).click(); await page.getByRole('button', { name: 'Resume', exact: true }).waitFor(); assert.equal(await logCount(), before + 1)
    await page.getByRole('button', { name: 'Next' }).click(); await page.getByRole('heading', { name: 'How did it go?' }).waitFor(); await until(before + 2)
    // New exercises have no first try to compare with, also when they are already saved.
    assert.equal(await page.getByRole('group', { name: 'First try, cold' }).count(), 0)
    await page.reload(); await page.getByRole('group', { name: 'By the end' }).nth(1).getByRole('button', { name: 'Comfortable' }).click()
    await page.getByRole('button', { name: 'Save session' }).click(); await page.getByRole('button', { name: /Start timed session/ }).waitFor()
    const [one, two] = [await read('one'), await read('two')]
    assert.deepEqual([one.logs.length, one.logs[0].rating, one.logs[0].minutes, one.e.schedule.step], [1, 'solid', 5, 1])
    assert.deepEqual([two.logs.length, two.logs[0].rating, two.logs[0].minutes, two.e.schedule.step], [1, 'comfortable', 2, 1])
    await page.evaluate(async () => { for (const id of ['one', 'two']) { const { schedule, id: _, ...e } = (await (await fetch('/api/data')).json()).exercises.find(e => e.id === id); await fetch('/api/exercises/' + id, { method: 'PUT', body: JSON.stringify({ ...e, archived: true }) }) } })
    await page.reload()
  })
  await step('a session can also run by itself', async () => {
    const before = await logCount()
    await go(page, 'today'); await page.getByRole('button', { name: /Start timed session/ }).click()
    await page.getByLabel(/Keep going/).check(); await page.getByRole('button', { name: 'Start', exact: true }).click()
    await stored({ left: 1, since: null }); await page.reload(); await page.getByRole('button', { name: 'Resume' }).click()
    await page.getByText('Short pause').waitFor()
    await page.keyboard.press('ArrowRight'); await page.getByText(/^2 of/).waitFor(); await page.getByRole('timer').waitFor()
    await page.getByRole('button', { name: /End session/ }).click(); await page.getByRole('button', { name: /rate what|now\?/ }).click()
    await until(before + 1); await page.getByRole('button', { name: 'Discard' }).click(); await page.getByRole('button', { name: /Throw/ }).click()
    await page.getByRole('button', { name: /Start timed session/ }).waitFor(); assert.equal(await logCount(), before)
  })
  await step('a hard spot is marked while playing, named at the end, drilled, and scheduled', async () => {
    await page.evaluate(async () => {
      const put = (path, body) => fetch(path, { method: 'PUT', body: JSON.stringify(body) }).then(r => { if (!r.ok) throw new Error(path) })
      const d = new Date(), today = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
      await put('/api/pieces/etude', { name: 'Etude' }); await put('/api/exercises/whole_etude', { name: 'Etude', category: 'repertoire', subcategory: 'Whole piece', mode: 'spaced', pieceId: 'etude', minutes: 10, bpm: 60, startDue: today })
    })
    await go(page, 'today'); await page.reload(); await page.getByRole('button', { name: /Start timed session/ }).click()
    await page.getByLabel(/Wait for me/).check()
    for (const box of await page.locator('.checkbox-row').all()) if (!(await box.innerText()).startsWith('Etude')) await box.getByRole('checkbox').uncheck()
    await page.getByRole('button', { name: 'Start', exact: true }).click(); await page.keyboard.press('PageDown')
    await page.getByRole('button', { name: 'Mark hard spot' }).click(); await page.keyboard.press('h')
    await page.getByRole('button', { name: 'Mark hard spot (2)' }).waitFor(); await shot(page, 'session-playing')
    // The same pedal counts the drill, and the end of the time waits for it.
    await page.getByRole('button', { name: 'Start drill' }).click()
    await stored({ left: 1 }); await page.reload()
    await page.getByRole('button', { name: 'Not yet' }).waitFor(); await page.keyboard.press('PageUp'); await page.getByText('Try 2.').waitFor()
    await page.keyboard.press('PageDown'); await page.getByText('1 of 5 in a row.').waitFor()
    await page.waitForTimeout(1200); await page.getByText(/The time is up/).waitFor(); await shot(page, 'session-drill')
    for (let i = 0; i < 4; i++) await page.keyboard.press('PageDown')
    await page.getByText('5 in a row.').waitFor(); await page.keyboard.press('PageDown')
    await page.getByRole('heading', { name: 'How did it go?' }).waitFor()
    await page.getByLabel('Hard part 1').fill('bars 12–16'); await shot(page, 'session-parts')
    await page.getByRole('button', { name: 'Save and drill the hard parts' }).click()
    await page.getByRole('heading', { name: 'Etude: bars 12–16' }).waitFor()
    await page.keyboard.press('PageUp'); for (let i = 0; i < 2; i++) await page.keyboard.press('PageDown')
    await page.keyboard.press('PageUp'); await page.getByText('0 of 5 in a row.').waitFor()
    await page.getByRole('button', { name: 'Undo last' }).click(); await page.getByText('2 of 5 in a row.').waitFor(); await shot(page, 'spot')
    for (let i = 0; i < 3; i++) await page.keyboard.press('PageDown')
    await page.getByText('5 in a row.').waitFor(); await shot(page, 'spot-done'); await page.keyboard.press('PageDown')
    await page.getByRole('group', { name: 'By the end' }).getByRole('button', { name: 'Comfortable' }).click(); await shot(page, 'spot-rate')
    await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.getByRole('button', { name: /Start timed session/ }).waitFor()
    const { spot, logs } = await page.evaluate(async () => {
      const [{ exercises }, { logs }] = await Promise.all(['data', 'logs'].map(x => fetch('/api/' + x).then(r => r.json())))
      return { spot: exercises.find(e => e.name === 'Etude: bars 12–16'), logs: logs.filter(l => l.pieceId === 'etude') }
    })
    assert.equal(spot.pieceId, 'etude'); assert.equal(spot.schedule.step, 1); assert.equal(spot.subcategory, 'Passages')
    assert.equal(logs.length, 2); assert(logs.every(l => l.notes.startsWith('Hard-spot drill: first correct on try 2')), JSON.stringify(logs.map(l => l.notes)))
    await go(page, 'spot'); await page.getByLabel('Which part?').waitFor(); await shot(page, 'spot-choose')
  })
  await step('metronome keeps time without calling the server', async () => {
    await go(page, 'metronome')
    await page.getByRole('button', { name: /Vanishing bars/ }).click()
    await shot(page, 'metronome')
    let requests = 0
    page.on('request', () => requests++)
    await page.getByRole('slider', { name: 'Tempo in BPM' }).fill('240')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await page.getByText(/^Bar 3/).waitFor()
    await page.getByRole('button', { name: 'Tap on each beat' }).press('Space')
    await page.getByText(/Last tap/).waitFor()
    await page.getByRole('button', { name: 'Stop', exact: true }).click()
    assert.equal(requests, 0)
  })
  await step('chords: browse, favorite, link, and a custom voicing', async () => {
    await go(page, 'chords')
    await page.getByRole('button', { name: 'F', exact: true }).click()
    await page.getByRole('img', { name: /^F: low E fret 1 finger 1/ }).waitFor()
    await shot(page, 'chords')
    await page.getByRole('button', { name: 'Favorite F' }).first().click()
    await page.getByRole('button', { name: 'Favorites (1)' }).waitFor()
    await page.getByRole('button', { name: 'Link to exercise' }).first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Eighth-note rhythm' }).click()
    // The root is the default bass, inversions are named as slash chords, and shells and rootless shapes can be picked.
    await page.getByRole('button', { name: 'C', exact: true }).click(); await page.getByLabel('Type').selectOption('7')
    const names = () => page.locator('.chord-card header strong').allInnerTexts()
    assert.deepEqual(new Set(await names()), new Set(['C7'])); assert.match(await page.getByLabel('Bass note').locator('option').first().innerText(), /C \(the root\)/)
    await shot(page, 'chords-c7')
    await page.getByLabel('Bass note').selectOption('G'); assert.deepEqual(new Set(await names()), new Set(['C7/G']))
    await page.getByLabel('Bass note').selectOption('C'); await page.getByLabel('Voicing').selectOption('shell')
    await page.getByRole('img', { name: /^C7: low E fret 8 finger 1, A muted, D fret 8 finger 2, G fret 9 finger 3, B muted/ }).waitFor(); await shot(page, 'chords-shells')
    await page.getByLabel('Voicing').selectOption('rootless'); await page.getByText(/There is no voicing of this kind for C7/).waitFor(); await shot(page, 'chords-none')
    await page.getByRole('button', { name: 'C9', exact: true }).click(); assert.deepEqual(new Set(await names()), new Set(['C9 (rootless)'])); await shot(page, 'chords-rootless')
    await page.getByRole('button', { name: 'Custom voicing' }).click()
    await page.getByLabel('E string fret', { exact: true }).selectOption('3'); await page.getByText('a fretted string has no finger').waitFor()
    await page.getByLabel('E string finger', { exact: true }).selectOption('4')
    await page.getByRole('button', { name: /^Use/ }).click()
    await shot(page, 'custom-chord')
    await page.getByRole('button', { name: 'Save voicing' }).click()
    await page.getByRole('button', { name: 'My voicings (1)' }).click(); await page.locator('.chord-card').waitFor()
  })
  await step('chords: choose the ones being learned, and practice changes in a session', async () => {
    await page.getByRole('button', { name: 'Choose chords to learn' }).click()
    const dialog = page.getByRole('dialog')
    for (const [typed, label] of [['bbm7', 'B♭m7'], ['G', 'G'], ['db', 'C♯']]) {
      await dialog.getByLabel('Chord name').fill(typed); await dialog.getByRole('button', { name: 'Learn ' + label, exact: true }).first().click()
    }
    await shot(page, 'chords-choose')
    await dialog.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: 'Learning (3)' }).waitFor(); await page.getByRole('button', { name: 'Learned G' }).click()
    await page.getByRole('button', { name: 'Learned (1)' }).waitFor(); await page.getByRole('button', { name: 'Learning (2)' }).waitFor(); await shot(page, 'chords-learning')
    await page.reload(); await page.getByRole('button', { name: 'Learning (2)' }).waitFor()
    // With two chords, a change swaps them. The metronome brings one after the chosen number of bars.
    const now = page.locator('.changes .now'), first = await now.innerText()
    await page.evaluate(() => { const c = JSON.parse(localStorage['practice-room-metronome'] ?? '{}'); localStorage['practice-room-metronome'] = JSON.stringify({ ...c, bpm: 400, countInBars: 0 }) })
    await page.reload(); await page.getByLabel('Bars for each chord').selectOption('4')
    await page.getByRole('button', { name: 'Change in time' }).click()
    await page.waitForTimeout(1200); assert.equal(await now.innerText(), first)
    await page.waitForFunction(x => document.querySelector('.changes .now').textContent !== x, first, { timeout: 3000 })
    await page.locator('.changes').getByRole('button', { name: 'Stop' }).click()
    await page.evaluate(() => { const c = JSON.parse(localStorage['practice-room-metronome']); localStorage['practice-room-metronome'] = JSON.stringify({ ...c, bpm: 80, countInBars: 1 }) })
    await page.evaluate(async () => {
      const d = new Date(), startDue = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
      await fetch('/api/exercises/cc', { method: 'PUT', body: JSON.stringify({ name: 'Smooth changes', category: 'rhythm', subcategory: 'Chord transitions', mode: 'spaced', minutes: 5, startDue }) })
    })
    await go(page, 'today'); await page.reload(); await page.getByRole('button', { name: /Start timed session/ }).click()
    await page.locator('.checkbox-row', { hasText: 'Smooth changes' }).waitFor()
    for (const box of await page.locator('.checkbox-row').all()) if (!(await box.innerText()).startsWith('Smooth changes')) await box.getByRole('checkbox').uncheck()
    await page.getByRole('button', { name: 'Start', exact: true }).click(); await page.keyboard.press('PageDown')
    await page.getByText('Chords you are learning (2)').waitFor(); await shot(page, 'session-chords')
    await page.getByRole('button', { name: 'Practice changes' }).click(); await page.getByRole('button', { name: 'Change now' }).click(); await shot(page, 'session-changes')
    await page.getByRole('button', { name: /End session/ }).click(); await page.getByRole('button', { name: /rate what|now\?/ }).click()
    await page.getByRole('button', { name: /Start timed session|Discard/ }).first().waitFor()
    if (await page.getByRole('button', { name: 'Discard' }).count()) { await page.getByRole('button', { name: 'Discard' }).click(); await page.getByRole('button', { name: /Throw/ }).click() }
  })
  await step('exercise page shows tempo progress and linked chords', async () => {
    const id = await page.evaluate(async () => {
      const { exercises } = await (await fetch('/api/data')).json(), e = exercises.find(x => x.name === 'Eighth-note rhythm')
      const put = (path, body) => fetch(path, { method: 'PUT', body: JSON.stringify(body) }).then(r => { if (!r.ok) throw new Error(path) })
      await put('/api/exercises/' + e.id, { ...e, targetBpm: 120 })
      const past = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)
      for (const [n, bpm, rating] of [[40, 60, 'struggled'], [33, 66, 'needs-work'], [21, 72, 'comfortable'], [12, 80, 'comfortable'], [3, 88, 'solid']])
        await put('/api/logs/t' + n, { exerciseId: e.id, category: e.category, name: e.name, date: past(n), minutes: 12, bpm, rating, affectsSchedule: true })
      return e.id
    })
    await page.reload(); await go(page, 'exercises/' + id)
    await page.getByRole('img', { name: /Tempo by date/ }).waitFor()
    await page.getByRole('button', { name: 'Play F' }).waitFor()
    await shot(page, 'exercise')
    for (const p of ['calendar', 'progress', 'exercises', 'settings', 'serial']) { await go(page, p); await page.locator('h1').waitFor(); await page.waitForTimeout(150); await shot(page, p) }
  })
  await step('the metronome runs an exercise stage by stage', async () => {
    const ids = await page.evaluate(async () => Object.fromEntries((await (await fetch('/api/data')).json()).exercises.map(e => [e.name, e.id])))
    await go(page, 'exercises/' + ids['Internal pulse']); await page.getByRole('heading', { name: 'How to practice it' }).waitFor(); await shot(page, 'steps')
    // The labels are there at once, and the steps when they are asked for.
    const detail = page.getByText('one click per bar, on 1', { exact: false }); assert.equal(await detail.isVisible(), false); await page.getByText('Details', { exact: true }).click(); await detail.waitFor(); await shot(page, 'steps-details')
    // Fast and short, to see the change of stage happen by itself.
    await page.evaluate(id => fetch('/api/data').then(r => r.json()).then(d => { const e = d.exercises.find(x => x.id === id); return fetch('/api/exercises/' + id, { method: 'PUT', body: JSON.stringify({ ...e, bpm: 400 }) }) }), ids['Internal pulse'])
    await page.reload(); await page.getByLabel('Bars in each stage').selectOption('4'); await page.getByRole('button', { name: 'Run it' }).click()
    await page.getByText('Stage 1 of 4').waitFor(); await page.getByText(/Bar 4 of 4/).waitFor(); await page.getByText('Stage 2 of 4').waitFor()
    await page.keyboard.press('s'); await page.getByText('It stays on this stage').waitFor(); await page.waitForTimeout(3600)
    assert.equal(await page.getByText('Stage 2 of 4').count(), 1); assert.equal(await page.locator('.runner h2').innerText(), 'Backbeat')
    await page.keyboard.press('PageDown'); await page.getByText('Stage 3 of 4').waitFor()
    await page.keyboard.press('PageUp'); await page.getByText('Stage 2 of 4').waitFor()
    await page.keyboard.press('PageDown'); await page.keyboard.press('PageDown'); await page.getByText('Stage 4 of 4').waitFor(); await shot(page, 'steps-running')
    await page.keyboard.press('Space'); await page.getByRole('button', { name: 'Run it' }).waitFor()
    assert.equal(await page.evaluate(() => JSON.parse(localStorage['practice-room-metronome']).placement), 'beats')
    await go(page, 'exercises/' + ids['Blues guide tones']); await page.getByRole('button', { name: 'Run it' }).click(); await page.getByText('A7: D 5, G 6').first().waitFor(); await shot(page, 'steps-blues')
    // Editing: a pattern that is added becomes a stage.
    await page.getByRole('button', { name: 'Stop the run' }).click(); await go(page, 'exercises/cc')
    await page.getByRole('button', { name: 'Add steps' }).click(); await page.getByLabel(/^How to practice it/).fill('Change chords with the'); await page.getByText('Let the metronome run it').last().click(); await page.getByLabel('Add a metronome pattern').selectOption('Offbeats'); await shot(page, 'steps-edit')
    await page.getByRole('button', { name: 'Save exercise' }).click(); await page.getByRole('button', { name: 'Start the metronome: Offbeats' }).waitFor()
    // In a session the pedal moves between stages, a pause remembers the stage, and after the last one the pedal goes on.
    await page.evaluate(async id => {
      const e = (await (await fetch('/api/data')).json()).exercises.find(x => x.id === id), d = new Date()
      const startDue = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
      await fetch('/api/exercises/pulse2', { method: 'PUT', body: JSON.stringify({ ...e, name: 'Pulse again', startDue }) })
    }, ids['Internal pulse'])
    await go(page, 'today'); await page.reload(); await page.getByRole('button', { name: /Start timed session/ }).click(); await page.locator('.checkbox-row', { hasText: 'Pulse again' }).waitFor()
    for (const box of await page.locator('.checkbox-row').all()) if (!(await box.innerText()).startsWith('Pulse again')) await box.getByRole('checkbox').uncheck()
    await page.getByRole('button', { name: 'Start', exact: true }).click(); await page.getByRole('button', { name: 'Begin' }).waitFor(); await page.keyboard.press('PageDown')
    await page.getByText('Stage 1 of 4').waitFor(); await page.keyboard.press('s'); await page.keyboard.press('PageDown'); await page.getByText('Stage 2 of 4').waitFor(); await shot(page, 'session-run')
    await page.keyboard.press('Space'); await page.getByRole('button', { name: 'Resume' }).waitFor(); await page.keyboard.press('Space'); await page.getByText('Stage 2 of 4').waitFor()
    await page.keyboard.press('PageDown'); await page.keyboard.press('PageDown'); await page.getByText('Stage 4 of 4').waitFor(); await page.keyboard.press('PageDown')
    await page.getByRole('button', { name: /Start timed session/ }).waitFor()
  })
  await step('ready-made exercises can start today or later, and bring their subcategory', async () => {
    await page.evaluate(async () => {
      const c = (await (await fetch('/api/data')).json()).categories.find(x => x.id === 'scales')
      await fetch('/api/categories/scales', { method: 'PUT', body: JSON.stringify({ ...c, subcategories: c.subcategories.filter(x => x !== 'Arpeggios') }) })
    })
    await go(page, 'today'); await page.reload(); await page.locator('.agenda li').first().waitFor(); const planned = await page.locator('.agenda li').count()
    await go(page, 'exercises'); await page.getByRole('button', { name: 'Ready-made exercises' }).click(); const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Start Scale in thirds today' }).click(); await dialog.getByRole('link', { name: 'Open Scale in thirds' }).waitFor()
    await dialog.getByRole('button', { name: 'Start Scale in arpeggios later' }).click(); await shot(page, 'ready-made')
    await dialog.getByRole('link', { name: 'Open Scale in arpeggios' }).click(); await page.getByRole('link', { name: /Jens Larsen: Diatonic/ }).waitFor()
    await page.getByRole('button', { name: 'Run it' }).click(); await page.getByText('Amaj7: A C♯ E G♯').first().waitFor(); await shot(page, 'arpeggios')
    await page.getByRole('button', { name: 'Stop the run' }).click()
    assert(await page.evaluate(async () => (await (await fetch('/api/data')).json()).categories.find(x => x.id === 'scales').subcategories.includes('Arpeggios')))
    await go(page, 'today'); assert.equal(await page.locator('.agenda li').count(), planned + 1)
  })
  await step('adding something takes one or two choices', async () => {
    const dialog = page.getByRole('dialog'), open = async () => { await go(page, 'exercises'); await page.getByRole('button', { name: 'Add exercise' }).click(); await dialog.getByText('A rhythm').waitFor() }
    const all = () => page.evaluate(async () => (await (await fetch('/api/data')).json()).exercises)
    await open(); await shot(page, 'add'); await dialog.getByRole('button', { name: /^Chords/ }).click()
    await dialog.getByRole('button', { name: 'Leave out B♭m7' }).waitFor()
    await dialog.getByLabel('Chord name').fill('G7'); await dialog.getByRole('button', { name: 'Use G7', exact: true }).first().click(); await shot(page, 'add-chords')
    await dialog.getByRole('button', { name: 'Add to today' }).click(); await page.getByRole('link', { name: 'Chord changes: B♭m7, C♯, G7' }).click()
    await page.getByRole('button', { name: 'Run it' }).click(); await page.getByText('B♭m7', { exact: true }).first().waitFor(); await page.getByRole('button', { name: 'Stop the run' }).click()
    await open(); await dialog.getByRole('button', { name: /^A scale/ }).click(); await dialog.getByRole('link', { name: 'Open Scale in thirds' }).waitFor(); await dialog.getByRole('button', { name: 'Harmonic minor' }).click(); await dialog.getByRole('combobox', { name: 'Key', exact: true }).selectOption('D'); await shot(page, 'add-scale')
    await dialog.getByRole('button', { name: 'Add D harmonic minor', exact: true }).click(); await page.getByRole('link', { name: 'D harmonic minor' }).click(); await page.getByRole('img', { name: /D harmonic minor, .m shape/ }).first().waitFor()
    await open(); await dialog.getByRole('button', { name: /^A rhythm/ }).click(); await shot(page, 'add-rhythm'); await dialog.getByRole('button', { name: 'Start Triplet rhythm today' }).click(); await dialog.getByRole('link', { name: 'Open Triplet rhythm' }).waitFor()
    await dialog.getByRole('button', { name: 'Back' }).click(); await dialog.getByRole('button', { name: /^Something else/ }).click(); await dialog.getByLabel('What is it called?').fill('Travis picking'); await dialog.getByRole('button', { name: 'Add to today' }).click(); await page.getByRole('link', { name: 'Travis picking' }).waitFor()
    await open(); await dialog.getByRole('button', { name: /^Part of a piece/ }).click(); await dialog.getByLabel('Piece').selectOption({ label: 'Etude' }); await dialog.getByLabel('Which part?').fill('coda'); await dialog.getByRole('button', { name: 'Add to today' }).click(); await page.getByRole('link', { name: 'Etude: coda' }).waitFor()
    await open(); await dialog.getByRole('button', { name: /^Custom/ }).click(); await page.getByRole('textbox', { name: 'Name' }).waitFor(); await page.keyboard.press('Escape')
    const found = (await all()).filter(e => /^(Chord changes|D harmonic|Triplet|Travis|Etude: coda)/.test(e.name)), today = await page.evaluate(() => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') })
    assert.deepEqual(found.map(e => e.schedule.due), [today, today, today, today, today]); assert.equal(found.find(e => e.name === 'Etude: coda').pieceId, 'etude')
  })
  await step('a weekly lesson can be written down, moved, cancelled and prepared', async () => {
    const at = n => page.evaluate(n => { const d = new Date(); d.setDate(d.getDate() + n); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') }, n)
    const dialog = page.getByRole('dialog'), lesson = page.locator('.lesson-row'), day = async n => { await go(page, 'calendar/' + await at(n)); await page.waitForTimeout(150) }
    await go(page, 'today'); await page.getByRole('button', { name: 'Add your next lesson' }).click()
    await dialog.getByLabel('Date').fill(await at(1)); await dialog.getByLabel('Time').fill('17:30'); await dialog.getByLabel('Repeat every week').check(); await shot(page, 'lesson-add')
    await dialog.getByRole('button', { name: 'Add lesson' }).click(); await page.getByRole('button', { name: /^Tomorrow, .*5:30/ }).waitFor()
    await page.getByRole('button', { name: 'Add a question' }).click(); await dialog.getByLabel('Questions for your teacher').fill('How do I mute the low E?'); await dialog.getByRole('button', { name: 'Save' }).click()
    await lesson.getByText('How do I mute the low E?').waitFor(); await shot(page, 'lesson-today')
    // Next week's is a day later, the one after that is cancelled, and from the week after the usual time changes.
    await day(8); await lesson.getByRole('button').click(); await dialog.getByLabel('Date').fill(await at(9)); await dialog.getByLabel('Only this lesson').waitFor(); await shot(page, 'lesson-move')
    await dialog.getByRole('button', { name: 'Save' }).click(); await dialog.waitFor({ state: 'detached' }); assert.equal(await lesson.count(), 0)
    await day(9); await lesson.getByText(/5:30/).waitFor()
    await day(15); await lesson.getByRole('button').click(); await dialog.getByRole('button', { name: 'Cancel this lesson' }).click(); await lesson.getByText('Cancelled').waitFor()
    await day(22); await lesson.getByRole('button').click(); await dialog.getByLabel('Time').fill('18:00'); await dialog.getByLabel('This and all later lessons').check(); await dialog.getByRole('button', { name: 'Save' }).click()
    await lesson.getByText(/6:00/).waitFor(); await day(29); await lesson.getByText(/6:00/).waitFor(); await shot(page, 'lesson-calendar'); await day(9); await lesson.getByText(/5:30/).waitFor()
    // A past one asks what was covered until something is written.
    await day(-2); await page.getByRole('button', { name: 'Lesson', exact: true }).click(); await dialog.getByRole('button', { name: 'Add lesson' }).click(); await dialog.waitFor({ state: 'detached' })
    await go(page, 'today'); await page.getByRole('button', { name: 'Write what you covered' }).click(); await dialog.getByLabel('What you covered').fill('Shell voicings'); await dialog.getByRole('button', { name: 'Save' }).click()
    await page.getByRole('button', { name: 'Write what you covered' }).waitFor({ state: 'detached' }); await day(-2); await lesson.getByText('Shell voicings').waitFor()
  })
  await step('scales: cycle through the shapes by button, key, metronome and pedal', async () => {
    const shape = name => page.locator('.scale-now strong', { hasText: `${name} shape` }).waitFor()
    await go(page, 'scales'); await page.getByRole('combobox', { name: 'Key', exact: true }).selectOption('A'); await page.getByRole('button', { name: 'Harmonic minor' }).click(); await shape('Em')
    await page.getByRole('img', { name: /A harmonic minor, Em shape: low E fret 5 finger 1, fret 7 finger 3, fret 8 finger 4/ }).waitFor(); await shot(page, 'scales')
    await page.getByRole('button', { name: 'Next shape' }).click(); await shape('Dm'); await page.locator('h1').click()
    await page.keyboard.press('PageDown'); await shape('Cm'); await page.keyboard.press('p'); await shape('Dm')
    await page.getByLabel('When the metronome changes the shape').selectOption('2'); await page.getByRole('button', { name: 'Faster by 2' }).waitFor()
    await page.evaluate(() => { const c = JSON.parse(localStorage.getItem('practice-room-metronome') ?? '{}'); localStorage.setItem('practice-room-metronome', JSON.stringify({ ...c, bpm: 300 })) }); await page.reload()
    await shape('Dm'); await page.getByRole('button', { name: 'Start', exact: true }).click(); await shape('Cm'); await shape('Am'); await page.getByRole('button', { name: 'Stop', exact: true }).click()
    await page.getByLabel('When the metronome changes the shape').selectOption('0'); await page.getByRole('button', { name: 'Add A harmonic minor, all five shapes' }).click(); await page.getByRole('button', { name: 'Add A harmonic minor, Am shape', exact: true }).click(); await page.getByRole('link', { name: 'Open A harmonic minor, Am shape' }).waitFor()
    await page.getByRole('link', { name: 'Open A harmonic minor', exact: true }).click(); await page.getByRole('heading', { name: 'A harmonic minor', exact: true }).waitFor(); await page.getByRole('button', { name: 'Em shape, frets 4 to 8' }).click(); await shape('Em'); await shot(page, 'scale-exercise')
    await page.getByRole('button', { name: 'Run it' }).click(); await page.getByText('Stage 1 of 3').waitFor(); await page.locator('h1').click(); await page.keyboard.press('n'); await shape('Dm')
    await page.keyboard.press('PageDown'); await page.getByText('Stage 2 of 3').waitFor(); await shape('Dm'); await page.getByRole('button', { name: 'Stop the run' }).click()
    const read = name => page.evaluate(async name => (await (await fetch('/api/data', { credentials: 'include' })).json()).exercises.find(e => e.name === name), name)
    const before = await read('Scale shapes'); assert.equal(before.scale, 'A|major')
    await go(page, 'exercises/' + before.id); await page.getByRole('img', { name: /^A major, . shape/ }).waitFor(); await shot(page, 'scale-shapes')
    await page.getByRole('button', { name: 'Minor blues' }).click(); await page.getByRole('combobox', { name: 'Key', exact: true }).selectOption('E'); await page.getByRole('img', { name: /^E minor blues, .m shape/ }).waitFor()
    await page.waitForTimeout(400); await page.reload(); await page.getByRole('img', { name: /^E minor blues, .m shape/ }).waitFor()
    const after = await read('Scale shapes'); assert.deepEqual([after.id, after.scale, after.schedule], [before.id, 'E|blues', before.schedule])
    await page.getByRole('button', { name: /^Add E minor blues, .m shape/ }).click(); await page.getByRole('link', { name: /^Open E minor blues, .m shape/ }).waitFor()
  })
  await step('losing the connection keeps the form open and says so', async () => {
    await go(page, 'today'); await page.context().setOffline(true)
    await page.getByRole('button', { name: 'Log practice' }).click()
    await page.getByLabel('What did you practice?').fill('Offline')
    await page.getByRole('button', { name: 'Save practice' }).click()
    await page.getByText(/No connection/).waitFor()
    assert.equal(await page.getByLabel('What did you practice?').inputValue(), 'Offline')
    await page.context().setOffline(false)
    await page.getByRole('button', { name: 'Save practice' }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  })
  await step('another device sees the same data; another person sees none of it', async () => {
    const phone = await open(users[0], devices['iPhone 13'])
    await phone.getByRole('link', { name: 'Internal pulse' }).waitFor()
    for (const p of ['today', 'exercises', 'repertoire', 'calendar', 'progress', 'metronome', 'chords', 'settings', 'session', 'serial', 'spot']) {
      await go(phone, p); await phone.locator('h1').waitFor(); await phone.waitForTimeout(150)
      const wide = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      assert(wide <= 0, `${p} is ${wide}px too wide on a phone`)
      await shot(phone, 'phone-' + p)
    }
    // While the metronome runs an exercise, everything the player needs is on the first screen, upright and sideways.
    await go(phone, 'session'); await phone.getByLabel(/Start the metronome for me/).check(); await phone.getByRole('button', { name: 'Start', exact: true }).click()
    await phone.getByRole('button', { name: 'Begin' }).click(); await phone.getByRole('button', { name: /^Stop the metronome, / }).waitFor()
    for (const size of [phone.viewportSize(), { width: 320, height: 568 }, { width: 844, height: 390 }]) {
      await phone.setViewportSize(size); await phone.evaluate(() => scrollTo(0, 0))
      for (const x of [phone.getByRole('timer'), ...[/^Next/, 'Pause', /^Mark hard spot/, /^Stop the metronome, /, 'Log practice'].map(name => phone.getByRole('button', { name }).last())]) {
        const box = await x.boundingBox()
        assert(box.y >= 0 && box.x >= 0 && box.y + box.height <= size.height && box.x + box.width <= size.width, `${x} is off a ${size.width} by ${size.height} screen: ${JSON.stringify(box)}`)
      }
      const [prompt, next] = await Promise.all([phone.locator('.prompt'), phone.getByRole('button', { name: /^Next exercise/ })].map(x => x.boundingBox()))
      assert(prompt.y + prompt.height <= next.y, `the buttons cover what to play on a ${size.width} by ${size.height} screen: ${prompt.y + prompt.height} > ${next.y}`)
      if (shots) await phone.screenshot({ path: join(shots, `phone-playing-${size.width}.png`) })
    }
    await phone.setViewportSize(devices['iPhone 13'].viewport)
    await phone.getByRole('button', { name: /End session/ }).click(); await phone.getByRole('button', { name: /rate what|now\?/ }).click()
    await phone.getByRole('button', { name: /Start timed session|Discard/ }).first().waitFor()
    await phone.getByRole('button', { name: 'Open menu' }).click()
    await phone.getByRole('link', { name: 'Calendar' }).click()
    await phone.getByRole('heading', { name: 'Calendar' }).waitFor()
    const ben = await open(users[1])
    await ben.getByText('Your library is empty').waitFor()
  })
  await step('signing out ends the session', async () => {
    await go(page, 'settings'); await page.getByRole('button', { name: 'Sign out' }).click()
    await page.getByRole('link', { name: 'Sign in with Google' }).waitFor()
    await page.reload(); await page.getByRole('link', { name: 'Sign in with Google' }).waitFor()
  })
  assert.deepEqual(errors.filter(e => !/Failed to fetch|ERR_/.test(e)), [])
  console.log('All browser checks passed')
} finally {
  await browser.close()
  try { process.kill(-server.pid) } catch { /* It already stopped. */ }
  rmSync(state, { recursive: true, force: true })
}
