# How the schedule works

Sources: [Appendix A](https://static1.squarespace.com/static/62d41f4e5352371c9d792542/t/66aa5bfa8bbdee7b22dd1dc4/1722440698583/Gebrian%2BAppendix%2BA.pdf) of *Learn Faster, Perform Better* (Oxford University Press, 2024) and Gebrian's [interleaved practice handout](https://mollygebrian.squarespace.com/s/interleaved-practice-handout.pdf). The book's chapters themselves have not been checked against this app.

## From Gebrian

| Idea | In the app |
| --- | --- |
| New music: three days in a row and a day off; every other day three times and a week off; three days and two weeks off; three days | `gaps` in `shared/domain.ts` |
| Shorter breaks when music is new, longer as it settles | The same steps |
| Return to new material two or three times a day | New exercises get at least two blocks in an interleaved session |
| Switch material every two to five minutes, and return after other work | Session blocks, five minutes by default |
| At least five minutes of break every 25 to 30 | Long breaks in the session |
| Two similar new passages: about six hours apart | A notice on Today; such items are also kept apart in the order |
| Start with hard spots; find out why each is hard; make it smaller; then five correct in a row, or half as many again as it took to get it right (better, as many again) | Hard-spot drill, in a session or on its own |
| Three correct, ten seconds of rest, three correct; an error starts over | Microbreak drill in the session |
| Serial practice with five ticks, erased by a mistake | Serial practice page |
| Clicks on offbeats, on sparse downbeats, or missing at random; walking in place | Pulse drills |
| Journal: goals, problems, solutions, next steps | Log fields; the last "next" shows on Today |

## This app's own rules

Gebrian has not tested or endorsed these.

- "Comfortable" and "solid" move an exercise one step on. "Needs work" repeats the step tomorrow. "Struggled" goes back two steps and returns tomorrow. Practice without a rating returns tomorrow at the same step.
- The first try of the day outranks the end of the session, except on brand-new material, because it shows what lasted.
- Each day counts once. The next date is counted from the day you practised, not from the day that was planned.
- After the last cluster, sessions are 22 and then 30 days apart.
- Editing, deleting or back-dating an entry replays the history, so the schedule is always what that history gives.
- The 20-second pause between blocks when a session runs by itself. By default the clock waits until the player presses Next, and the change of sheets is the pause.
- The focus category (rhythm, by default) comes early each day and gets at least two blocks. One pulse drill a day is suggested as well.
- Every piece has an item for playing it whole, on the same steps as an exercise. Logging only a section of a piece does not move it unless you ask.
- A hard part named at the end of a session becomes an exercise of its own (a passage, for a piece). It starts the same day if you drill it right away, otherwise the next day.
- In the hard-spot drill the first correct try opens the row, so ten tries ask for six in a row: that one and five more. One mistake starts the row again, but does not raise the goal.
- Chords marked as learning show up in exercises with "chord" in their name or subcategory, and folded away in the others. Practicing changes between them in time with the metronome is this app's idea.
- The practice steps of the supplied exercises, and the stages that the metronome runs from them, were written for this app.
- Sessions that fall on a rest day move to the next practice day. Nothing is ever shown as missed.
- Passages of a suspended piece leave the plan. When it is resumed, what came due returns two passages a day at the stage it had, and the first try decides from there.
