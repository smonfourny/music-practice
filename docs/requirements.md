# Practice Room — product requirements

## Core
- Responsive desktop/mobile website; English interface for now, original French subcategory labels retained.
- Google sign-in; any Google user, private data scoped server-side to identity. No public practice logs.
- Cloudflare Workers + D1, React/TypeScript/Vite. Hono/Drizzle and established OAuth/session library to be validated against free Worker CPU limit. GitHub deployments. No paid services unless explicitly approved.
- Exercise library: customizable categories/subcategories, archive with preserved history; optional tempo, objective, duration, strategy and schedule.
- Repertoire: add pieces independently, add separately scheduled passages, log whole pieces or unspecified sections, optional resource links.
- Free-text ad hoc logs never require creation of a library item. Historical dates, category, duration, working BPM, notes; opt-in schedule effects.
- Today: all due exercises, optional guided interleaved blocks, breaks, quick completion, manual reordering, pause/resume. Intentional rest is not missed practice.
- Calendar: historical and upcoming, category filters, drill into dates; progress per exercise with actual and target tempo.
- Metronome: browser-side audio, accent, subdivision, tap tempo, sparse/random clicks, count-in and timing; no server requests per click.
- Chords: licensed static data (candidate tombatossals/chords-db MIT), render own diagrams, voicings/favorites/custom voicings/links to exercises. Verify upstream license and data provenance before importing.
- Online-only account synchronization; local storage in checkpoint 1 is an explicitly temporary demo, not production auth.

## Learning design
Molly Gebrian, Learn Faster, Perform Better (Oxford University Press, 2024), chapters 4–8 and 14–16; author-provided Appendix A: https://static1.squarespace.com/static/62d41f4e5352371c9d792542/t/66aa5bfa8bbdee7b22dd1dc4/1722440698583/Gebrian%2BAppendix%2BA.pdf
- Independent practice/rest schedules per item. Review in clustered intervals inspired by Gebrian, adapting via assessments (our heuristic, not her validated algorithm).
- Initial retention vs session outcome; no automatic progress based only on completion.
- Interleave contrasting exercises; separate similar new passages; microbreaks; rest after ~25–30 minutes.
- Journal goals, obstacles, strategies/next focus. Vary practice only once comfortable.
- Pulse exercises: quiet/muted clicks, off-beats and downbeats; physical movement.
- Assessed practice advances once per local day; missing days reschedule from actual practice. Ad hoc logs never alter scheduling unless selected.

## Checkpoints
1. Local interactive prototype + domain tests, document behavior and preview. No production authentication or deployment.
2. Real Worker API, D1 migrations, Google OAuth, ownership/validation tests, sync. No accidental production deploy.
3. Guided session engine, metronome, chord library, calendar/progress depth, accessibility/mobile QA.
4. Cloudflare free-plan deployment, developer README and account setup, security/usage checks.
5. Optional future AI coach: off by default, owner-only or per-account quotas, server-side API keys, bounded requests, provider adapter, cost ledger and global hard limit. Start with deterministic stats and opt-in cached weekly reports. No AI calls at present.
