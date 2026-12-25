# Practice Room — product requirements

## Core
- Responsive desktop/mobile website; English interface. Sandrine's French subcategory labels are translated into English.
- Google sign-in; any Google user, private data scoped server-side to identity. No public practice logs.
- Cloudflare Workers + D1, React/TypeScript/Vite. Hono for routing and oauth4webapi for OAuth; plain D1 queries instead of Drizzle, to keep CPU time low. GitHub deployments. No paid services unless explicitly approved.
- Exercise library: customizable categories/subcategories, archive with preserved history; optional tempo, objective, duration, strategy and schedule.
- Rhythm is the main focus: it comes early every day, with a daily pulse drill. The focus category is a setting.
- Repertoire: suspend and resume pieces that are not being practised; add pieces independently, add separately scheduled passages, log whole pieces or unspecified sections, optional resource links.
- Free-text ad hoc logs never require creation of a library item. Historical dates, category, duration, working BPM, notes; opt-in schedule effects.
- Today: all due exercises, optional guided interleaved blocks, breaks, quick completion, manual reordering, pause/resume. Intentional rest is not missed practice.
- Calendar: historical and upcoming, category filters, drill into dates; progress per exercise with actual and target tempo.
- Lessons: write down when they are, once or weekly; move or cancel one, or change all later ones; questions beforehand and what was covered afterwards. They show on Today and the calendar, and do not change the practice plan.
- Metronome: browser-side audio, accent, subdivision, tap tempo, sparse/random clicks, count-in and timing; no server requests per click.
- Chords: licensed static data (tombatossals/chords-db, MIT, verified), render own diagrams, voicings/favorites/custom voicings/links to exercises. Every voicing is checked for right notes and playability.
- Scales: every key in five CAGED shapes with fingers, note names or degrees, on a page of their own and in the exercises that have a `scale`. The shape changes by button, key, pedal, or every few bars of the metronome. The frets in `shared/scales.ts` are written by hand and tested against published charts (fretshuffle.com); the fingers are worked out by the app.
- Online-only account synchronization.

## Learning design
Molly Gebrian, Learn Faster, Perform Better (Oxford University Press, 2024), chapters 4–8 and 14–16; author-provided Appendix A: https://static1.squarespace.com/static/62d41f4e5352371c9d792542/t/66aa5bfa8bbdee7b22dd1dc4/1722440698583/Gebrian%2BAppendix%2BA.pdf
- Independent practice/rest schedules per item. Review in clustered intervals inspired by Gebrian, adapting via assessments (our heuristic, not her validated algorithm).
- Initial retention vs session outcome; no automatic progress based only on completion.
- Interleave contrasting exercises; separate similar new passages; microbreaks; rest after ~25–30 minutes.
- Journal goals, obstacles, strategies/next focus. Vary practice only once comfortable.
- Pulse exercises: quiet/muted clicks, off-beats and downbeats; physical movement.
- Assessed practice advances once per local day; missing days reschedule from actual practice. Ad hoc logs never alter scheduling unless selected.

## Status
Checkpoints 1 to 4 (prototype, backend, practice tools, deployment) are built. What is left:
- Optional AI coach: off by default, owner-only or per-account quotas, server-side API keys, bounded requests, provider adapter, cost ledger and global hard limit. Start with deterministic stats and opt-in cached weekly reports. No AI calls at present.
