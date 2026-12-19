# the owner's full list against the Unreal build (honest state, 19 Dec 2026 ~21:00)
DONE = in the playable and seen in a test or render. PART = some of it. NOT = nothing yet in Unreal.

## 1 Graphics / people
- PART snow: groomed corduroy, two clean ski lines, wide scraped band for snowboard stops only, sparkle. Astra job queued (corduroy close-up).
- PART mountains/trees/lighting: Dolomite backdrop, warm sun; trees still cartoony up close (Astra job trees3 queued); far hills smooth.
- PART people: 14 crowd people, real seated chairlift riders (133), skis on footrests; faces/clothing plastic (Astra job people queued).
- NOT customisation (gender/appearance/clothing). NOT cutscenes.
- PART carve animation: NPC plough/tuck/carve clips; hero leans but no knee/pole/head animation.
## 2 Physics
- DONE zip riding physics ported (on-snow), manual default + T steering assist. DONE park kickers, flips/spins/corks named as in the zip.
- PART collisions (NPC bump = both fall; NPCs steer away). PART crash: fall + smooth get-up, no lost gear. NOT rails. Astra job queued (tricks.js/crash.js port).
## 3 World / lifts
- PART Suncrest only: one piste, gondola + chairlift rideable (chair ride shows hands/skis). NOT button lift. NOT other mountains/interconnection, NOT Black Diamond, NOT off-piste forest powder gameplay.
- PART living NPCs: skill levels, own lines, falls, rescue event. DONE ski school group (instructor + 3 pupils). Gondola parallax/speed: not reviewed in Unreal.
## 4 Weather / resort
- PART weather: V key cycles clear/hazy/flat light (no snowfall, not dynamic). NOT snow cannons, PART groomers (parked model only), NOT seasonal events.
## 5 Story
- NOT in Unreal (story, voices, subtitles, levelling, ski passes, hotel). Mountain-rescue job unlock: DONE as a random event.
## 6 Phone / music / UGC
- NOT in Unreal.
## 7 Online / safety
- PART leaderboard on this PC: fastest run + highest jump, ski and board separate (Saved/vento_records.json). NOT online. Astra job queued (join-by-code relay plumbing). NOT chat/moderation.
## 8 Optimise
- PC: ~160-175 fps offscreen 1080p on the 4070 Ti Super. NOT phone/iPad/VR/console builds (the playable is a Python loop in the editor's game mode, not a packaged game).
## Sound
- PART wind + edge hiss (synthesised, unheard by the lead). NOT lift/crowd/music.
## Other
- DLSS 5: no official Unreal 5.9 plugin found; not installed.
- Preserve: zip's 45 runs / IDs / Suncrest 1045 m / Fall Line: only Suncrest exists in Unreal so far; nothing renamed.

## What the zip (AlpineWorld 2.10 web game, 20,466 lines in src/) already has, to PORT rather than invent (checked 19 Dec evening)
- Story/career: saga.js, career.js, lesson.js, cutscene.js, scenes.js (hotel, Christmas/Halloween, voiced cutscenes). Co-op story design: docs/CO-OP-STORY.md.
- Online: network.js, race-protocol.js, resort.js, resort-ui.js, drizzle/*.sql (race rooms, studio, resort); docs/RESORT-ONLINE.md (six jobs, weather and trouble).
- Jobs: duties.js, work.js, groomer.js, rescue.js. Leaderboards: boards.js, boards-view.js. Map creator: studio.js.
- Riding: physics.js (ported), tricks.js, crash.js, park.js (rails), moguls.js, powder.js, snowpack.js, wind.js, technique.js, stance.js.
- Lifts: chairlift.js, gondola.js, lifts.js, lift-plan.js, boarding.js (button/drag lift included). People: people.js, folk.js, crowd-rig.js. Weather/day: day.js, snow-clouds.js. Sound: audio.js, audio-mix.js. Signs: signage.js.
- UE5-Kit/CLAUDE-START.md: the zip author's own Unreal brief (Suncrest lap, 1/120 s solver, manual steering default, return chair, device budgets) + Suncrest.csv/r16 terrain + ASSETS.md (free CC0 sources: Poly Haven, ambientCG; no purchases).
- NOT found in the zip: profanity/predator moderation, subtitles, Ski Passes, outfit designer/customisation, GTA-style phone with music.
