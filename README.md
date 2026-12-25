# Practice Room

A guitar practice planner built around spaced and interleaved practice, inspired by Molly Gebrian's *Learn Faster, Perform Better*. Live at https://practice-room.goldenprint.workers.dev.

React and Vite in the browser, one Cloudflare Worker (Hono) for the API and sign-in, and Cloudflare D1 for storage. Everything runs on the free plans.

- What it does and why: [docs/requirements.md](docs/requirements.md)
- How the schedule works, and which parts are Gebrian's: [docs/scheduling.md](docs/scheduling.md)
- The optional AI practice review, its limits and its cost: [docs/ai-review.md](docs/ai-review.md)
- Chord data and licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

## Run it locally

Needs Node 22.12 or later.

```sh
npm ci
cp .dev.vars.example .dev.vars   # then fill in a Google OAuth client
npm run dev                      # Vite on :5173, the Worker with a local D1 on :8787
```

The Google client needs `http://localhost:5173/api/auth/google/callback` as a redirect URI. There is no way to sign in without Google, on purpose.

## Check it

```sh
npm test                              # scheduling, metronome, chords, and the API against a local D1
npm run build                         # type check and production build
npm run test:e2e                      # browser test of the build; needs Playwright with Chromium
```

## Layout

| Path | Contents |
| --- | --- |
| `shared/` | Scheduling, chord checks and validation. Pure code that the browser and the Worker both use |
| `worker/` | API, Google sign-in, sessions |
| `src/` | The app. `store.tsx` holds the data, `metronome.ts` the audio engine |
| `migrations/` | D1 schema |
| `scripts/build-chords.ts` | Rebuilds `public/chords.json` from chords-db and the shapes in `scripts/jazz-shapes.ts` |

## Deploy

Cloudflare Workers Builds deploys every push to `main` (build `npm run build`, deploy `npx wrangler deploy`). It does not run migrations, so apply a new one **before** you push the code that needs it:

```sh
npm run db:remote
```

`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are Worker secrets, set in the Cloudflare dashboard. The client's redirect URI is `https://practice-room.goldenprint.workers.dev/api/auth/google/callback`.

## Security and limits

- Sign-in is the OAuth authorization code flow with PKCE, through oauth4webapi. Sessions are random tokens in `HttpOnly` cookies; the database stores only their hashes.
- Every query is scoped to the signed-in user, and the foreign keys include the user, so a row cannot refer to someone else's data. `tests/api.test.ts` checks both.
- Writes from other sites are refused, all input is validated, and a strict Content-Security-Policy applies.
- One account can make 3,000 changes a day, to protect the free D1 quota. On the free plans, going over a quota causes errors until the next day, not charges.
- Server time: 77 live requests on December 25, 2026 used 3.4 ms of CPU at the median and 11.9 ms at most, and none failed. The free limit is 10 ms, and Cloudflare tolerates occasional overruns. Later figures are in Cloudflare's Workers analytics; look for `exceededCpu`.
- The app needs a connection. A failed save says so and keeps what you typed.
