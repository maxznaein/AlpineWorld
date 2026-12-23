# The lease · the co-op story

The story that plays in the lodge of an online resort. All of it lives in `workspace/resort-story.js`. It plugs into the resort contract (`newStory`, `advanceStory`, `storyCard`) and needs nothing else: the server calls the reducer once per recorded event and sends the card to every rider as `room.resort.brief`. The client only draws it. Cards use line breaks, so give the card text `white-space: pre-line`.

For a new writer, start at [Author handoff](#author-handoff). This page documents the existing story and its integration; it does not install a replacement story.

## The story in six lines

The lifts on the mountain did not turn last winter. The inspector shut them and the company walked away. The crew (the players) have a lease for one winter.

The inspector signs the pistes open one at a time, and each needs three different jobs logged. That is the game's own rule, said by a person.

Three people were there before the crew: the lodge keeper who kept the stove lit, the cat driver who kept the snowcat running unpaid, and the inspector who shut the place and would like, without saying so, to be the one who opens it. A girl of fifteen turns up on day three.

After each signature the lodge asks the lead one question. After the fifth the hill is whole, the driver gets on a pair of very old skis, and the inspector buys a ticket.

## The people

Same four people on every mountain, with names from the place.

| Mountain | Lodge keeper | Cat driver | Inspector | The girl |
|---|---|---|---|---|
| Vento | Agnese | Pichler | Vanzo | Margit |
| Arolla | Odile | Firmin | Rey | Maëlle |
| Kestrel | Barb | Lyle | Dhillon | Jess |
| Asahi | Fumiko | Tetsu | Ogawa | Nao |
| Lumière | Josiane | Aimé | Perrin | Lou |
| Boreal | Ragnhild | Arne | Lund | Ingrid |
| Tasman | Ngaire | Murray | Parata | Tess |
| Cairn | Ishbel | Sandy | Rennie | Eilidh |
| Cóndor | Rosa | Lalo | Fuentes | Anto |

- **Lodge keeper.** Holds the tin (the credits), the keys and the window people ask at. Counts everything. She is the one who asks the questions.
- **Cat driver.** Stayed through the shut winter because nobody told him to stop. Says as little as possible. The snowcat is Number Two. Number One is under a tarpaulin.
- **Inspector.** Has a form and a pen. “I don’t mind which three. I count.”
- **The girl.** The lodge keeper's niece. Exact, bossy, knows which pole is on the wrong side.

The co-op story is its own telling of each mountain. It does not use the cast of the solo stories. The one link is on Vento, which reads as the winter the village first took its lifts on, a generation before “One winter at Vento”: the girl is a fifteen-year-old Margit, the driver is old Pichler (Hannes's father, the one who “signed that loan”), the leaking snow gun ends up at tower six, lunch is at half past eleven, and the co-operative ending lists thirty-eight households. Nothing says so out loud. To drop the link, change the first row of `places` and the two Vento lines (`built.snow`, `codas.place[0]`).

## Chapters

A chapter starts in the lodge after a signature (the `lodge_opened` that follows a `piste_opened`). Each has one scene, one question, and one scene for each answer.

| When | Card | What happens | Question (`id`) |
|---|---|---|---|
| Resort created | The lease | The premise and the rule. | none |
| 1st signature | One | First piste signed. Cars in the car park. | What to tell them at the window (`tickets`) |
| 2nd | The girl by the stove | She wants a job, and not for nothing. | Where she goes (`kid`) |
| 3rd | Fourteen months | The driver is owed for the shut winter and will not ask. | What the crew says to him (`pay`) |
| 4th | Number Two | The snowcat's hydraulic pump has gone. | Where the pump comes from (`pump`) |
| 5th | Five | The hill is whole. The lease ends with the snow. | Who has it next winter (`next`) |
| after the answer | The first whole morning | The ending. | none |
| 6th, 7th, 8th | the girl, the window, the mountain | One short coda each: what became of the girl, of the window, and one thing only that mountain has. | none |
| 9th on | The second board, Next winter, Day off, Inspection | Four standing cards in turn. They still report the shift. | none |

## The five questions

Only the lead can answer, and only between shifts. If the lead starts the next shift without answering, the people in the lodge settle it themselves and a later card says so.

| Question | Answers (`id`) | Remembered where |
|---|---|---|
| `tickets` | Sell tickets at half price (`sell`) · locals ski free (`free`) · the rope stays up (`rope`) | First line of the next chapter. The coda at the 7th signature. Unanswered: she says “soon” and pulls the blind, then as `rope`. |
| `kid` | In the cat with the driver (`cat`) · the base radio and the board (`radio`) · school first (`school`) | First line of “Fourteen months”. On the radio she, not the lodge keeper, is the voice on the hill card and she moves into the patrol station. In the cat she gets a hook in the workshop. The coda at the 6th signature. Unanswered: she washes pots and hears everything (`pots`, its own lines). |
| `pay` | Back pay every week (`wage`) · his name on the lease (`share`) · leave it (`quiet`) | First line of “Number Two”. What he does with the card the valley mechanic leaves. Whether he buys a ticket in the ending, and what happens to the letter. With `share`, his initials on the workshop bench and, with a co-operative, his own signature on the list. Unanswered: as `quiet`, with its own line. |
| `pump` | Out of Number One (`one`) · borrowed from the big lifts down the valley (`valley`) · lot nine at the depot auction (`lot`) | First line of “Five”: the cat is number 12, the pump is homesick, or the car park is wearing left-hand gloves. Unanswered: the driver takes it out of One by himself at night. |
| `next` | Sign again (`again`) · a co-operative, one share a household (`coop`) · hand back the keys (`keys`) | The opening of the last scene and the standing card “Next winter”. Unanswered: the lodge keeper signs the crew's names herself. |

## What the lodge notices

These are single lines added to a card when there is room (the scene always goes in whole, extra lines only if the card stays within 500 characters).

| What happened | Event | Line |
|---|---|---|
| A job failed or was abandoned | `duty_finished`, `success:false` | One line by job, with the rider's nickname. Teasing, never unkind. |
| A three-star job | `duty_finished`, `stars:3` | One line by job, with the nickname. A three-star rescue wins over other jobs in the same shift. |
| A job done for the first time ever (after the first shift) | `duty_finished`, `counts[role]` is 1 | One line by job. |
| A job nobody has ever done, from the 2nd signature | `lodge_opened` | One line by job, once per job. |
| Credits unspent: the crew could afford the next project, went out, and still can | `lodge_opened` | One line by project, once per project. |
| A project is built | `improvement_built` | Its own card (workshop, snow guns, patrol station), with one line that depends on earlier answers. If the lodge is still waiting on the lead, the card keeps the question's choices and a reminder. |
| Somebody joins or leaves | `member_joined`, `member_left` | One line with the nickname until the next shift. |
| Back in the lodge with the piste still shut | `lodge_opened`, no new signature | A small card for that day (First tracks, The form, Tracks, Two metres five, The pen, Listening), then a word about the piste by grade. Small crews see these. A crew of three or more opens a piste a shift and mostly does not. |
| A shift is running | `shift_started` | “Out on (piste)”: who has the base radio and how many jobs of three. No choices. |

At most two shift lines and one lodge line go on a card. Shift news is cleared when the next shift starts.

## Rules the code keeps

- Pure. No clock, no randomness, no I/O. Inputs are never changed. The same checkpoint, event and context always give the same result.
- Replays are safe. `through` is the last event id applied. An event with that id or lower, or with no usable id, changes nothing.
- Nothing throws. Unknown event types and broken fields are ignored. A broken checkpoint is rebuilt field by field (`load`), a missing one starts the story, and one from before the story (`{version:1,through:n,flags:{}}`) joins at the chapter the resort has reached.
- Small. The checkpoint stays under 1 KiB (tested over 600 events). The only player text kept is up to four nicknames of at most 21 characters.
- Plain text. Nicknames are stripped of control characters, angle brackets and braces before they reach a card.
- Limits. Title 80, text 500, label 60, ids from `decisions`. The tests play every mountain, every starting piste and every answer and check each card.

### The checkpoint

`{version, through, at, card, ch, ask, picks, mids, epi, shifts, tin, aced, told, project, won, news, seen, hi, bye}`

`at` is `lodge` or `hill`. `card` is which kind of card is up (`pro`, `ch`, `re`, `built`, `mid`, `last`, `epi` or empty). `ch` is the number of signatures the story has told. `ask` is the question waiting on the lead. `picks` holds the answers. `news` holds the last shift's lines. `seen` holds what has been said once. The rest are small counters.

## Author handoff

Write the replacement against the five existing signature beats, not as a new game mode. There is one active server-side story module, [`workspace/resort-story.js`](../workspace/resort-story.js), shared by all co-op rooms; there is no per-room story picker or narrative upload endpoint. A writer can hand over plain text keyed to the slots below. Apply it and test in a separate local checkout. Do not edit the solo stories, job rules, routes, scoring, room protocol, or database migrations to install copy.

### What to hand over and where to put it

| Writer supplies | Put it here |
|---|---|
| Opening card and four character roles for each existing co-op mountain | `prologue` / its title in `show`, `places[mountain]`, and the mountain’s `codas.place[mountain]`. Keep mountain numbers aligned with `src/trails.js`; a name is copy, an index is not. |
| Five signature cards, each with a title, scene and options | `chapters[k] = [title, text, {answerId: label, ...}]`, k = 1–5. The question at k is `order[k-1]`, drawn from the ordered keys of `decisions`. Chapter 0 is a placeholder. |
| A response for each option, plus what a later card remembers if an option was picked or a question went unanswered | `replies[questionId][answerId] = [title, text]`; `since[questionId]` for the next signature’s opening line; `unsaid[questionId]` for the default, plus the relevant `none` branch where present. Check every downstream use of `said` and `choice` before swapping copy. |
| Result of the fifth decision, unresolved fifth decision, and later consequences | `finale` and `last` for the fifth decision (it goes straight to the ending, not an ordinary reply); `codas` for the sixth through eighth opens; `after` for standing cards. Include callbacks for prior answers that these cards already read. |
| Short material between signatures and optional reactions | `first`, `between`, `form`, `grades`, `radio`, `built`, `waiting`, `hello` / `goodbye`, and `lines`. These are optional flavour around the authored scenes. A project card must keep an outstanding question. |

Keep question IDs `tickets`, `kid`, `pay`, `pump`, `next`, their order and their option IDs in [the five questions](#the-five-questions). For an existing ID, keep the meaning recognizable across saved rooms, not only the spelling. Change the visible label independently of its ID. The event stores only the answer ID, and saved `picks` use the question ID as their key. Renaming or reusing either for a different meaning, or inserting a chapter before an existing one, would reinterpret a saved story or drop a previous answer. Leave truly incompatible changes for a separately approved versioned design. An existing default such as `pots` may be only a fallback, not an exposed button; do not add it to the choices just to make a branch reachable.

Use plain text with explicit newlines, no HTML. The lodge escapes and renders it. Placeholders include `{L}` lodge keeper, `{C}` driver, `{I}` inspector, `{K}` girl, `{M}` mountain, `{N}` current piste, `{P}` last signed piste, `{a}` sanitized nickname in event lines, `{cr}` credits, `{O}` inspector’s office, `{W}` lease authority and `{H}` village households. Check `words` / `fill` for the values available in a particular card; a misspelled placeholder is printed literally. Include the longest names, day prefix, and remembered line when testing the limits: title 80, body 500, up to four choices with labels of at most 60 and IDs of 1–32 ASCII letters, digits, underscores or hyphens. The code will slice oversized copy; that is not a substitute for a scene fitting whole.

### Protocol 4: persisted state and API path

Co-op uses the three existing tables in [`drizzle/0002_resort.sql`](../drizzle/0002_resort.sql). Nothing new is needed:

| Table | Story significance |
|---|---|
| `resort_rooms` | One revisioned room snapshot. The reducer’s checkpoint lives inside the JSON state at `progress.story`; ledger counts, credits, opens and projects live beside it, under service control. |
| `resort_events` | Ordered, append-only room events keyed by `(room,id)`. The service appends them within the same transaction that advances the room revision. These are not direct writer inputs or messages from the client. |
| `resort_positions` | Latest movement per seat, separately saved. Do not keep story facts here or advance the story on pose/pulse updates without a recorded event. |

1. [`workspace/resort-ledger.js`](../workspace/resort-ledger.js) calls `newStory()` at room creation. For each recorded event it calls `advanceStory(previous, event, context)` with already-applied game facts: `day`, `opened`, `credits`, `stars`, `counts`, `built`, `today`, `round`, `mountain`, `piste`. Read these; never recalculate or award work, credits, a signature, or a project in the story.
2. Three different successful roles can open a piste over one or more shifts. The service records `piste_opened` on the hill. The next `lodge_opened` (after `shift_ended` / Next shift) is when the corresponding question appears. No new signature means an interlude, not an extra chapter. Keep the fifth signature ending, later codas and the silent/default branches. For event names and fields, see [Events the story can use](RESORT-ONLINE.md#events-the-story-can-use).
3. `storyCard(state, context)` returns `{title, text, choices:[{id,label}]}` or `null`. The public room state projects it as `room.resort.brief` with a `revision` equal to the current `progress.eventId`, not the SQL room revision. Every seat sees the same card; only the current lead’s choice buttons are enabled. The private checkpoint is not sent to the browser.
4. The client’s normal session posts to `/api/resort` with the current protocol (`4`), code, ticket, round and sequence, plus `{op:'choice', choice:<answerId>, revision:<cardRevision>}`. The existing same-origin workspace service authenticates the seat and accepts a choice only from the lead, between shifts, with the latest revision and an offered ID. It records `story_choice` with `choice` and returns the updated room. A stale or disallowed choice reports `409` / `conflict`; reload the current card rather than resending an old answer. The lodge UI asks the lead to answer before starting. The reducer still handles an unanswered question when a valid shift starts without an answer: the question lapses, and later copy uses the existing default.
5. The last eight events are at `room.resort.recent`. An authorized joined seat can request the ordered history with `{op:'history', protocol:4, code, ticket, after:<lastSeenId>}`; the response carries `{schema:1, through, events}`, up to 50 entries. Use redacted test histories for writing. Do not put account IDs, tickets, contact information or free-form player writing in cards or checkpoints.

Keep the reducer pure and deterministic. Preserve the current checkpoint shape and `through` watermark: duplicates or older IDs cannot replay an answer; an unknown safe event type can advance the watermark without changing the narrative. Existing saves load field by field; an old room should resume at its current progress, not be reset or replayed from the prologue. Normal checkpoint fixtures are below 1,024 serialized characters; the service enforces a ceiling of 8,192. Keep narrative content in source tables, not in the checkpoint. Do not change schema or protocol numbers, add a migration, or clear a live room to test copy.

### Verify locally before handing it back

Use Node with `node:sqlite` available (this checkout was checked with Node 24).

```sh
npm ci
node --test tests/resort-story.test.js tests/resorts.test.js
npm test
```

- The story suite walks all supported mountains, starts and answer branches. Update wording-specific expectations to the newly approved copy, but keep assertions for stable IDs, old checkpoint compatibility, duplicate and stale events, defaults, later callbacks, size, and unexpanded placeholders. A changed story should not weaken protocol or progression tests.
- For a two-seat check, use `npm run rooms` and open **127.0.0.1:4311** and **127.0.0.1:4312** in local test browsers. The loopback service supplies two test identities and an in-memory database; no real account or publishing is needed. Check a new room, one opened piste, the same question on both seats, disabled guest choices, the lead’s answer on both seats, a project while a question is pending, and reconnect without losing the answer. Also check a seeded later checkpoint or the reducer fixtures through the fifth answer and missed-answer ending. Keep the server bound to loopback.
- If Playwright with Chromium is already available, `node tools/build.mjs --test --workspace`, then `node tests/resort.mjs` (without `npm run rooms` already holding those ports) exercises real local seats and an accepted story choice. `AW_CHROMIUM` can point to an existing Chromium binary. Report what ran and list any browser or saved-room case not tested; do not publish or touch a live room.

## One playthrough, start to finish

Vento, three riders (Sam leads, with Noor and Leo), and a fourth who joins late. Lines in italics say what the players did. Everything indented is a card exactly as the lodge shows it, with the lead's choices listed under it.

*The lead creates the resort on Vento, first piste Suncrest. Sam, Noor and Leo are in the lodge.*

**Day 1 · The lease**

> The lifts at Vento didn’t turn last winter. Vanzo, the inspector from the province, shut them, and the company left rather than fix anything. Now there’s a lease for one winter with your names on it.
>
> Agnese kept the lodge stove lit anyway. Pichler kept the snowcat alive, unpaid. Nobody told him to stop.
>
> Vanzo signs the pistes open one at a time. Each needs three different jobs logged.
>
> Vanzo: “I don’t mind which three. I count.”

*Shift 1. Sam brings the sled down for three stars, Noor grooms, Leo teaches. Three different jobs: Suncrest opens.*

**Day 2 · One**

> Vanzo watched Sam’s sled come down from the road. She wrote “smooth” on the form and underlined it.
>
> Vanzo skied Suncrest twice, measured something with a folding rule, and signed.
>
> Vanzo: “One. You’re legal on Suncrest. Nowhere else.”
>
> By dark there were four cars in the car park with their engines running. Somebody had seen the cat’s lights.
>
> Agnese: “They’ll be at my window at eight asking if it’s true. What am I telling them?”

- Sell tickets. One piste, half price.
- Locals ski free until all five are open.
- The rope stays up until all five are signed.

*The lead answers: locals ski free.*

**Day 2 · The window**

> Agnese wrote LOCALS FREE on the back of a soup menu and taped it in the window.
>
> Pichler: “Define local.”
>
> Agnese: “Anyone who knows where the pump house key is.”
>
> Pichler: “That’s three people and one of them is me.”
>
> Agnese: “Then it’ll be a quiet morning.”

*Shift 2 on Falcon Ridge. Leo lands the lift parts too hard. Two jobs of three.*

**Day 2 · Tracks**

> Leo’s box of lift parts arrived as a box of smaller lift parts.
>
> There’s one track down the middle of Falcon Ridge, put in before light, straight as a rule. Pichler found it on his fresh corduroy.
>
> Pichler: “Tourists.”
>
> Agnese: “Tourists get up at nine.”
>
> 295 credits in the tin, and Pichler is still mending the cat on his back in the snow.

*Shift 3. Leo goes again and gets them down. Falcon Ridge opens.*

**Day 3 · The girl by the stove**

> Nineteen locals on the hill yesterday. Somebody left a crate of apples at the lodge door, no note.
>
> Two. Vanzo signed Falcon Ridge without taking her skis off.
>
> There’s a girl of fifteen by the stove with her own boots and a list. Margit. Every Sunday the hill was shut she walked up it carrying her skis.
>
> Margit: “Third pole below the bend on La Rocca is on the wrong side. I can work. Not for nothing.”
>
> Agnese: “She’s my sister’s. Don’t let that decide it.”

- She rides in the cat with Pichler.
- She runs the base radio and the board.
- School first. She can ski here like anyone.

*Before the lead answers, the crew votes the lift workshop through (80 credits).*

**Day 3 · The workshop**

> The lift workshop is the old ticket hut and two garage doors that don’t match. Pichler built it in a day and a half.
>
> Pichler: “Three walls and a roof.”
>
> Agnese: “And the fourth?”
>
> Pichler: “Weather.”
>
> The spare parts are off Agnese’s bar at last. She has wiped it twice.
>
> Margit is still standing by the stove, waiting.

- She rides in the cat with Pichler.
- She runs the base radio and the board.
- School first. She can ski here like anyone.

*The lead answers: the radio and the board.*

**Day 3 · Margit**

> Agnese gave her the base set, the chalk and the stool.
>
> Margit: “Call signs. You can’t all be ‘me’.”
>
> By the afternoon every pole on La Rocca had a number on the board, and there was a new column headed LATE.
>
> First spare parts down from the top station. Pichler laid them out on the bar by size. Agnese moved them.
>
> Nobody has swept the marker poles. Vanzo mentions poles the way other people mention the weather.

*Shift 4 on La Rocca. Sam sweeps the poles for the first time. Noor’s grooming gets three stars. La Rocca opens.*

**Day 4 · Fourteen months**

> Margit has given everybody a call sign. Pichler is “Two”. So is the cat. She says it’ll be obvious which.
>
> Three. Vanzo signed La Rocca on the bonnet of her car, because the bar was covered in your gloves.
>
> Agnese waited until Pichler had gone out to the cat.
>
> Agnese: “He’s owed fourteen months. The company never paid him for the shut winter and he never stopped coming in. He won’t ask. He hasn’t even been on skis since. So you lot say something, or nobody does.”

- Back pay, a bit every week, starting now.
- Put his name on the lease. Equal share.
- He hasn’t asked. Leave it.

*The lead answers: his name on the lease.*

**Day 4 · The lease**

> Agnese wrote his name on the lease under yours before he could see what she was doing.
>
> Pichler: “I don’t sign things.”
>
> Agnese: “It’s signed. It’s my writing, but it’s your name.”
>
> Pichler: “Then put down that the garage roof leaks.”
>
> Agnese: “Partners mend their own roof.”
>
> Pichler walked Noor’s corduroy with a torch, looking for a stripe. He went back and looked again.
>
> First time the poles have been counted since Vanzo counted them shut.

*Shift 5 on Canalone. It opens.*

**Day 5 · Number Two**

> Pichler has read the lease twice since his name went on it. He’s corrected the spelling.
>
> Four. Vanzo signed Canalone and stood looking at the cat. Its engine cover was off and Pichler’s legs stuck out underneath.
>
> Pichler: “Hydraulic pump. No blade, no tiller.”
>
> The cat is Number Two. Number One is behind the garage under a tarpaulin.
>
> Pichler: “One has the same pump. I’m not saying take it.”
>
> Vanzo, to nobody: “I can’t tell you the depot sells its spares tonight. Lot nine.”

- Take the pump out of Number One.
- Borrow one from the big lifts down the valley.
- Send Agnese to the depot auction. Lot nine.

*The lead answers: Number One.*

**Day 5 · One**

> Pichler took the tarpaulin off Number One himself and didn’t want help. Getting the pump out took an hour, and most of that was standing.
>
> Pichler: “My father drove that.”
>
> By midnight Two was running. He had painted a 1 on the door in front of the 2.
>
> Agnese: “Twelve?”
>
> Pichler: “It’s not a joke.”
>
> First real entry in the snow book since it shut. The one before says “plenty”.
>
> 720 credits in the tin. Agnese rattles it whenever anyone says “snow guns”. She says it a lot.

*The crew buys the snow guns (100 credits).*

**Day 5 · Snow guns**

> Four snow guns came up on a flatbed, second-hand, from a hill that got a gondola. Three work.
>
> Pichler: “The fourth leaks.”
>
> Agnese: “Can you mend it?”
>
> Pichler: “I can put it where I can see it.”
>
> He has put it at tower six.

*A fourth rider, Pip, joins with the code. The card on show gains two lines.*

> Pip has just come in.
>
> Agnese: “Boots off the bench. Soup’s on the stove.”

*Shift 6 on Strada del Bosco, the home run. The fifth piste opens.*

**Day 6 · Five**

> The cat says 12 on the door now. Pichler groomed Strada del Bosco twice with it and wouldn’t say why.
>
> Vanzo skied Strada del Bosco top to bottom without stopping, which she has never done.
>
> Vanzo: “Five. That’s the hill.” She signed, and kept hold of the pen. “I shut this place on a Tuesday. It took four minutes. I’ve wanted the other form ever since.”
>
> Agnese: “The lease stops when the snow does. The mayor wants to know by Friday who has it next winter.”

- Sign again. Same names, next winter.
- A co-operative. One share a household.
- One winter was the deal. Hand back the keys.

*The lead answers: a co-operative.*

**Day 6 · The first whole morning**

> There’s a list on the lodge door: one share a household. Thirty-eight names by dark. Agnese’s is first. The second is Pichler’s, in his own writing.
>
> Next morning Pichler came out of the garage on a pair of two-metre-five skis with no varnish left on the tips, and took the first chair without looking at anyone.
>
> He didn’t buy a ticket. He says partners don’t.
>
> Vanzo came up at ten with skis and no folder. She bought a day ticket and counted her change.

*The resort keeps going. Each later signature has one more thing to say.*

**Day 7 · Margit**

> Margit calls first chair on the radio at eight exactly, every morning. Agnese has stopped looking at the clock. Vanzo set her watch by it and says she didn’t.
>
> 1045 credits in the tin, and the rescue sled still lives under the lodge stairs.

**Day 8 · The window**

> Locals still ski free. It costs Agnese forty tickets a day. So far she’s been paid two sacks of potatoes, a load of firewood and a goat she didn’t ask for.

**Day 9 · Vento**

> Agnese rings the bar bell for lunch at half past eleven, whoever is on the hill and whatever they’re doing. Margit has not been late for it once.

*After that the lodge settles into a few standing cards, which still report the shift.*

**Day 10 · The second board**

> Agnese has started a second board by the stove. The first is full: 9 signatures, 57 stars.
>
> Agnese: “I’m not counting. I’m keeping a record. It’s different.”

**Day 11 · Next winter**

> The list on the door has thirty-eight households on it. Margit checks it for people who have signed twice. So far she’s found two, and a dog.
