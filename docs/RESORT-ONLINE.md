# AlpineWorld · the online resort

Up to six people join one resort with a six-character code, each takes a different job, and together they open the mountain piste by piste. The room service, codes, shifts, votes, radio and event history were built in the 2.5 project (kept whole on branch `codex/2.5`) and keep that contract. In this game the six jobs are its own work runs, and the co-op story is written (see [CO-OP-STORY.md](CO-OP-STORY.md)).

## How to play together

1. Everyone opens the same hosted workspace game, each signed in as themselves. A code picks a group inside that workspace. It does not grant access to it.
2. Pick skis or a board and a mountain on the piste map. Open **Online** and choose **Create co-op resort**. Copy the code or use **Invite**. Keep the code: the resort is saved for 30 days after the last visit.
3. Friends open **Online**, type a nickname and the code, and tap **Join**. An invite link fills the code in and still needs the tap. A late arrival picks a free job and taps **Join shift**.
4. Each rider chooses a job. Guests tap **Ready up** and the lead starts the shift. If the lodge card is asking the lead a question, the lead answers it first, and the game will not start the shift until they do. Riders see each other on the piste with a name, job and distance, and see each other's snowcat, rescue sled and ski-school class. Pause to send a radio line or to end your own job without credit.
5. Three different jobs finished on a piste open it (+60 credits, once). They can be spread over several shifts. Between shifts anyone proposes a project under **Projects** and the others back it. More than half the active crew builds one; on a split crew the lead's vote decides.
   The **Shift** page is the lodge board: trouble on the hill, this shift's weather and the next, the lead's plan (night shift, park line), what the resort needs next and who did what.
6. When everyone is back the lead taps **Next shift**, or **Next piste** once the piste is open. The next day moves to the next of the mountain's five pistes.

## The six jobs

| Job | Id | What the rider does | Stars |
|---|---|---|---|
| Mountain rescue | `rescue` | Find the casualty by the crossed skis, stop beside them, bring the sled down gently | 3 for at most 1 jolt, 2 for at most 3 |
| Piste crew | `crew` | Drive the snowcat down the last kilometre between the marker wands | 70 / 80 / 90% of the lane |
| Ski school | `school` | Lead a class: linked turns between 15 and 45 km/h | 16 / 28 / 40 turns |
| Patrol sweep | `scout` | Pass the three marker posts on the side the shift's plan gives | 2 or 3 posts |
| Lift supplies | `supplies` | Carry spare parts down: hard landings, falls, banks and trees are knocks | 3 minus the knocks, at most 2 |
| Snow survey | `survey` | Ride the fresh snow along the piste edges | 60 / 150 / 300 m |

A finished job pays 25 credits plus 10 a star. The lift workshop (80 cr) adds 15 to each grooming, delivery or sweep shift. Snow guns (100 cr) add 10 cm of fresh snow, up to 75 cm. The patrol station (135 cr) adds 25 to each rescue, lesson or survey.

Rules 2 adds four projects that need reputation (the resort's stars) as well as credits: the glade crew (70 cr, 6 ★) thins the forest by a third; floodlights (150 cr, 15 ★) let the lead plan a night shift, +10 cr a job; the terrain park (170 cr, 24 ★) lets the lead open the park line, kickers half as big again and up to +30 cr a job for air and tricks; the fast quad (220 cr, 34 ★) lets a rider back at base take a second job in the same shift. The workshop also halves a stopped chair, and the patrol station a storm closure or a missing guest.

## Weather and trouble (rules 2)

Each shift has weather from the round and the resort's first piste (no clock, no random number): bluebird, overcast, snowing (+6 cm) or storm (+14 cm). The board shows this shift and the next. Some shifts bring trouble, never two at once:

| Trouble | Id | Jobs that clear it | Left open |
|---|---|---|---|
| The chair has stopped | `lift` | Delivery and grooming | every other job pays 10 less |
| Storm on the upper piste | `storm` (every storm shift) | Sweep and survey | −2 ★ at the end of each shift |
| A guest is missing | `lost` | Rescue and sweep | −3 ★ at the end of each shift |

Both jobs in one shift clear it well (+40 cr, +3 ★); one rider alone clears it over two shifts (+15 cr, +1 ★). With the workshop (lift) or patrol station (storm, lost) one job clears it.

The limits live in one table, `marks` in `src/resort.js`. The lodge, the run and the server all read it.

## Develop and test

```sh
npm ci
npm run rooms
```

Open <http://127.0.0.1:4311> and <http://127.0.0.1:4312>. Each loopback port is a different test member on one in-memory database. Keep it on loopback.

```sh
npm test                      # includes tests/resorts.test.js, duties.test.js, resort-story.test.js
npm run test:resorts          # all 45 pistes, both sports, six jobs: 540 scripted shifts
node tools/build.mjs --test --workspace
node tests/resort.mjs         # two real browser seats, then a late third, on the real service
npm run build:site && node tools/verify-site.mjs
```

## Where things are

- `workspace/resorts.js`, `resort-actions.js`, `resort-ledger.js`: the service. One revision covers roster, shift, credits and votes. Rider positions are separate rows, so a fast rider cannot undo a slow change to the lodge. `drizzle/0002_resort.sql` adds its three tables. Never renumber deployed migrations.
- `workspace/resort-story.js`: the co-op story, *The lease*, a pure reducer over the event history. The lodge shows its card (`room.resort.brief`) to every seat, and only the lead can answer a question on it (`op: 'choice'` with the card's `revision`).
- `src/resort.js`: jobs, limits, report format and scoring, shared by browser and server. `src/duties.js` runs the four jobs done on skis or a board. The snowcat and sled are `src/groomer.js` and `src/rescue.js`. `src/work.js` starts any of them (`startWork`), restores one after a reconnect (`resumeWork`) and draws a crewmate's (`Mate`).
- `src/resort-ui.js`, `src/resort.css`: the lodge. `src/resort-log.js`: the anonymous team log. `src/network.js`: transport, invites, clock.
- The server checks the seat, round, job, report shape, distance and elapsed time, and works out stars and credits itself. Physics is the rider's own browser, as in the race rooms: a friendly game, not an anti-cheat.
- Online protocol is 4. A 2.1 or 2.5 build is told to reload instead of joining.
- Rules 2 is additive on protocol 4 (see below). A lodge offers its new buttons only when the service says `resort.rules >= 2`, so a new game on an older service plays as before.
- A phone that is locked or switched away keeps its seat: off duty after 28 s, but a resort seat is only given to a newcomer after 3 minutes away, and a race room keeps the seat 3 minutes in the lobby. The lodge asks for the room at once when the page comes back (`visibilitychange`, `pageshow`).

## Rules 2 on the wire (additive, protocol stays 4)

Responses gain: `resort.rules` (2), `resort.plan` `{night, park}`, `resort.weather` `{now, next}` (`clear`, `cloud`, `snow`, `storm`), `resort.trouble` (`null` or `{kind, since, need, done: [{role, slot, alias, round}]}`); `course.day` (`'hour-sky'` as in `src/day.js`, hour 1), `course.night`, `course.park`, `course.weather`; each player `stars`, `fixes`, `lapped`. `resort.built` can hold `glades`, `lights`, `park`, `quad`. `resort.stars` can now go down. A result can carry `bonus` and a longer `detail`.

Requests gain two ops, sent only to a rules-2 service: `{op:'plan', night, park}` (lead, between shifts, booleans, the project must be built) and `{op:'again', role}` (fast quad built, own job finished this shift, once a shift). `vote` accepts the new project ids and answers `reputation` when the stars are short. Movement rows can carry `lap`.

## Events the story can use

Every event has `id`, `type`, `at`, `day`, `round`, `n` (mountain), `r` (piste) and `by` (`{slot, alias}` or null).

| Event | Extra |
|---|---|
| `resort_created`, `member_joined`, `member_left` | |
| `shift_started` | `roles`, `seed`, `powder`, `weather`, `night`, `park` |
| `joined_shift` | `role` |
| `duty_finished` | `role`, `success`, `detail`, `stars`, `credits` |
| `piste_opened` | `bonus`, `roles` |
| `shift_ended` | `served`, and `trouble`, `cost` when trouble was left open |
| `lodge_opened` | first event of the next round |
| `improvement_built` | `project`, `cost`, `voters` (only `workshop`, `snow`, `patrol`, which an older lodge knows) |
| `upgrade_built` | `project`, `cost`, `voters` (the rules-2 projects) |
| `trouble_started` | `kind`, `need` |
| `trouble_cleared` | `kind`, `well`, `credits`, `stars`, `helpers` |
| `story_choice` | `choice` |

The last eight are in `room.resort.recent`. A joined client can page the whole history with `op: 'history'`.
