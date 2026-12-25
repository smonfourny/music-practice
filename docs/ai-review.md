# The AI practice review

A panel on the Progress page. The app works out the figures, and a language model on Cloudflare Workers AI interprets them when the player presses a button. It never changes the schedule or anything else.

## Who can use it

Only accounts with a row in `ai_access`. The app has no way to add one, so it is done in the live database:

```sh
npx wrangler d1 execute DB --remote --command "INSERT INTO ai_access (user_id) VALUES ('<id from the users table>')"
```

Do not write the id or an email address in this repository, which is public. For every other account the API answers 404 and the app shows nothing. Even with a row, the review is off until the player turns it on.

## What keeps it honest

- `reviewStats` in `shared/review.ts` calculates every figure, and decides what is improving, stuck or slipping. That rule is the app's own, not Gebrian's.
- The model has to cite the facts it uses. An item that cites nothing, or calls something improving that the app does not, is dropped. So is every sentence with a figure that the cited facts do not contain.
- The figures on the page come from the app, next to the model's words. The ideas have fixed wording, and nothing the model says about Gebrian is shown.
- With fewer than 5 entries on 3 days in four weeks, no call is made.
- The words can still be a poor reading of the figures. The page says so.

## What is sent

The text under "Exactly what is sent" and a fixed prompt. It has exercise names, figures and up to 12 recent journal notes, but no name, email address or account id. Cloudflare [says](https://developers.cloudflare.com/workers-ai/platform/privacy/) that it does not keep the text or train on it. The app does not write it to its logs.

## Cost

The [free plan](https://developers.cloudflare.com/workers-ai/platform/pricing/) has 10,000 neurons a day, and calls beyond that fail instead of costing money. A review took 23 to 25 neurons in tests with made-up data. The app's own limits are in `worker/review.ts`: 5 calls a day for each person, and 1,000 neurons a day and 10,000 a month for everyone together. The highest possible cost is booked in `ai_ledger` before a call and corrected after it, and failed calls count. Asking again when nothing has changed shows the last review without a call.

## The model

Compared on made-up data (`tests/review-sample.ts`) on December 25, 2026:

| Model | Neurons | Result |
| --- | --- | --- |
| Gemma 4 26B, no thinking, fixed answer format | 23 to 25 | Chosen. Used the player's notes, and 6 of 6 answers could be read |
| gpt-oss-120b | 91 to 157 | Good prose, but took the count "e" for the E string, and sometimes ignored the notes |
| gpt-oss-20b | 38 to 136 | Thin, and one of two answers ran out of room |
| GLM 4.7 Flash | 21 to 130 | Fast, but said that a target tempo had been reached when it had not |
| Mistral Small 3.1 | 62 | Mixed up the notes of two exercises |
| Qwen3 30B | | Withdrawn by Cloudflare |

These were a few runs each, not a benchmark.
