# AlpineWorld 2.8 · Winter Atlas

Based on the owner's AlpineWorld-Claude.zip. Continue the modular game. The original Git import is the baseline. See CLAUDE.md for the task split.

## Mountain detail branch · notes for Codex

Branch `claude/mountain-detail`. It now contains both lines of work: the one built on `3fd685f` (wind, physics, disciplines, mountains, career) and the one on GitHub (`d47970e`, now `c096d38`: resort figures, rideable chair, trail boards, fences, T-bar, 18-chapter atlas), joined by a merge commit, then the final pass described next. GitHub's `claude/mountain-detail` is an ancestor, so pushing this branch there is a fast-forward. The owner asked for a final full version of the combined game, so package.json now says 2.6.0: one past ChatGPT's separate 2.5.0 edition, whose online resort it carries. The release itself is still left to the integrator. Nothing below this section was rewritten. Where it says six mountains, 18 runs or four modes, read nine, 45 and eight.

**Scope changed at the owner's request.** CLAUDE.md gives Claude the forest, scenery and chairlift and asks before touching shared files. The owner then asked Claude directly for detailed snow, rider movement, wind and more maps, routes and activities. So this branch also edits physics, rider, powder, alpine, audio, world, main, ui, trails, config, save, relief and style.css. Codex should treat these as incoming changes to files it owns and merge by hand where it has parallel edits. No file was deleted. `src/tour.js`, `src/network.js`, `src/studio.js`, `workspace/` and `drizzle/` are untouched. `src/race-protocol.js` changed by one number, explained below.

### Second package and iPhone/iPad (2.8.0, 2026-12-17)

The owner asked for the second package (sound, trees, lifts and people, the co-op resort, tricks, the remaining screens) and then for iPhone and iPad as a priority, "so my friends can test". Base `5edf2aa` (2.7.0). Seven helper branches (`agent/sound`, `forest`, `screens`, `coop`, `tricks`, `apple`, `lifts`) were merged with `--no-ff`; an independent review of the merged result, with each finding checked by a second reviewer, confirmed 18 problems, fixed on `agent/fixtricks`, `fixios`, `fixworld` and `fixcoop` and merged the same way.

- **iPhone and iPad** (`src/ios.js`, `src/compat.js`, `src/governor.js`, `src/input.js`, `src/world.js`, `src/audio.js`, `index.html`, `tools/build.mjs`, `tools/site-build.mjs`). WebGL context loss pauses and recovers on `webglcontextrestored` (fails only after 8 s with no restore). `governor.beat(t)` recognises the 30 Hz rAF cap of Low Power Mode (whole display periods, three quick frames in a row to undo it) and never saves a capped rung (`governor.keep`). Tilt asks for motion access from the Settings click or the first finished tap, and turns itself off with a message when denied or silent (the Claude page's sandbox refuses motion). `compat.js` adds `Object.hasOwn` and `at`/`findLast`/`findLastIndex` for iOS 15.0-15.3. Safari's pinch gestures are cancelled. Shadows switched off by a rung free their map. `checkShaderErrors` is off in production builds. `touchy()` treats `maxTouchPoints>1` as touch (iPad with a keyboard). `navigator.storage.persist()` on the first gesture. Sound: no context before a gesture; `navigator.audioSession.type='playback'` where it exists (Safari 17+), and on older WebKit (`GestureEvent` present, no `audioSession`) a silent looping `<audio>` started in the gesture. A 180x180 `apple-touch-icon` is embedded. 44 px ride buttons, controls and cut-scene captions clear of the safe areas.
- **Sound** (`src/audio.js`, `src/audio-mix.js`): about 32 native nodes; layers for corduroy, carve, skid, ice, powder, slush, wind, lifts and towers, landings and tricks, a cut-scene bed; `setDetail(level)` follows the rung. `sound.scene(world,screen)` each frame and `sound.cue(sign)` on the start count are the hooks in `main.js`.
- **Forest and scenery** (`src/forest.js`, `src/scenery.js`, `art/spruce.*`, `public/assets/spruce.webp`): dark firs on dry sunny mountains, bare larch and snags in the atlas, faceted rocks off the piste, banked poles (run colour on the right) and nets with bend mattresses, chalet icicles and skis. Resort figures are batched with their stretch of run (fewer triangles drawn).
- **Lifts and people** (`src/chairlift.js`, new `src/folk.js`): seated riders, bars, footrests, sheave trains, numbered towers, bullwheels, loading gates, operator's hut, original safety signs, a moving drag-lift queue, attendants; skiers, boarders, a ski school on green runs and spectators, all seeded and kept off the racing line, out of cut scenes (`Crowd.update(...,scene)`), and closed after dark (`c.m.dark`, set by `afterDark`). Caps per detail level 7/2/5, 16/5/9, 26/8/14.
- **Tricks** (new `src/tricks.js`, `src/trick-view.js`; `src/physics.js` air section, `src/trails.js` kicker, `src/rider.js` invert, `src/goals.js`). Flat spins, cork, rodeo/backflip, misty/frontflip, doubles, grabs, switch; landings clean / sketchy / fall; park scoring with variety and combo; a big-air kicker 265 m before every park finish (counts as two jumps for medals). `tricks.freestyle(c)` is `mode==='park'||c.park` (the co-op park line). The `style` event keeps its old fields and adds `name, axis, degrees, flips, switch, landing, combo, multiplier, scored, air, reason, board`. Outside freestyle courses nobody spins or flips and a late grab is not penalised. Remote riders online still show flat spins (flip/axis are not in the race pose; adding them needs a protocol bump).
- **Co-op** (`workspace/*`, `src/resort*.js`, `src/resort.css`, `src/network.js`; docs in `docs/RESORT-ONLINE.md`, "Rules 2 on the wire"). Weather per shift, two-person trouble, reputation-gated projects (glades, lights, park, quad) with votes, lead plans for night and park shifts, a lodge board. Protocol stays 4; every wire change is additive and the client shows the new controls only when `resort.rules>=2`. Seats are held 3 minutes for a locked phone; the client resyncs on `visibilitychange`/`pageshow`.
- **Screens** (`src/ui.js` and one block in `src/style.css`): pause, results, settings, help, lift pass, snow report, atlas, roam screens and piste map restyled in the home's language, solid panels (no `backdrop-filter`), 44 px targets, `modal(...,shade)` and `done()` helpers.
- **Checks on the final head.** See the release notes for counts: `npm test`, `npm run test:resorts`, `node tests/resort.mjs`, `tests/online.py`, `tests/story.py`, `tests/layout.py`, `tests/scene.py`, the leak check, twenty story jobs played by the scripted rider, and a ride in WebKitGTK (Safari's engine family) with no page errors.
- **Not verified.** No real iPhone, iPad, finger, controller or tilt sensor; nobody has listened to the sound or played the tricks by hand; co-op has not run over a real network; the live co-op service is ChatGPT's copy and still runs rules 1 until it is redeployed from this branch.

### Realism, two ski columns, menus and taught story (2.7.0, 2026-12-17)

The owner asked for: no sideways drift; tracks and snow from the real skis; a more realistic rider and snow; a second touch layout with a column and ball for each ski; three clean home slides (Story, Co-op, Free ski once unlocked); and a story with cut scenes, characters and real ski lessons. ChatGPT's snow kit (GitHub `main` `06ba547`, kit `19f2489`) was inspiration. Base for the pass is the 2.6.0 package head `4efbf14`. The work was split by file across nine helper branches (`agent/*`) and merged with `--no-ff`, so each part can be read or reverted alone.

- **Drift** (`src/physics.js`, `tests/drift.test.js`). When the controls are let go, the old steering pull fades over about 0.2 s and the line is held along the trail; the pull back only eases in beyond 60% of the half-width. New rider fields `r.hands`, `r.free`, `r.lane`; `r.turn` keeps its meaning. Hands-off drift, worst case 8.35 to 3.80 m per 100 m; release to straight 4.59 to 1.56 s; slalom misses unchanged.
- **Camera** (`src/camera.js`, new, used by `world.js`; `tests/camera.test.js`, `tests/camera-classic.js`). `chase()` is pure numbers and lands the same at 20 to 120 fps. After a turn the view is back behind the skis in about 0.4 s (the old one took over a second, more after hard turns). Tree runs remember which side of each trunk the camera met.
- **Two ski columns** (`src/input.js`, `ui.js`, `style.css`, `save.js` `prefs.skis`). Dead zones, resting re-centre, release on blur or hidden page, gamepad dead zone and rest check, tilt calibration. Storage key `aw2.skitip` marks the first-time tip as seen.
- **Rider and tracks** (`src/stance.js` new, `rider.js`, `powder.js` `Tracks`). One stance model drives the body pose (springs, angulation, plough knees, tuck, sit) and the ski and board edges, and the tracks are laid from those edges.
- **Snow** (`src/snow-flow.js`, `snow-clouds.js`, `snow-curl.js`, `snow-banks.js`, `snow-crust.js`, `snow-shade.js`, `alpine.js`, `powder.js` `SnowFX`; asset `public/assets/cut-snow.webp` from `art/cut-snow.cpp`). Spray starts at the edges; powder clouds, curls and banks. Graphics level 0 keeps the old sprite path and a byte-identical ground shader; levels 1 and 2 use the new engine with fixed particle budgets. `field.powderShade` is null at level 0.
- **Menus** (`src/home.js`, `ui.js`, `main.js`). Three slides; Settings grouped as Graphics, Play, Controls, Sound. Keys: `aw2.slide` (last slide), `alpineworld.freeski.v1`, `alpineworld.lesson.v1`. Free ski is open if the first lesson is passed or an older save shows play.
- **Lessons** (`src/lesson.js`, `lesson-view.js`, `saga.js`, `work.js`, `main.js`). Fifteen taught jobs (box, button, cones, snake, together, roller, arcs, spray, corridor, pitch, same, stopagain, edges, rocca, trap) with a coach line and a pass test each; technique grows from them. Event `alpineworld:first-lesson`.
- **Cut scenes** (`src/scenes.js`, `cutscene.js` `Film`, `world.js`, `main.js`). Staged in the real world with the story's characters, letterboxed with Skip; Settings, Play, Cut scenes (`prefs.scenes`). In the test build `testGame.film.held=true` keeps scripted checks moving.
- **Checks.** `npm test` 288 pass, 0 fail. `npm run test:resorts` 540 shifts, all pass. `python3 tests/story.py`, `layout.py`, `online.py` pass. Twenty story jobs played by the scripted rider in the browser: all ended, technique rose from snowplough to race carving, no page errors. Repeated mountain changes: no geometry, texture or program growth.
- **Not verified.** No real tablet, finger, controller or tilt sensor; nobody has played this version by hand. Heel-side against toe-side stops on a board; the landing dust veil up close; small first-frame twitch when steering off a held line; a steady small stick offset still crabs slowly. Paused for a second package: sound, forest, lift people, co-op resort polish, tricks.

### Online resort pass (2026-12-17)

The owner uploaded ChatGPT's 2.5 edition to GitHub `main` as three ZIPs and asked for its join-by-code co-op resort to be combined with this game, for the co-op story it left open to be written, and for a timing step when getting on the lifts. Base for this pass is still GitHub's `claude/mountain-detail` at `c096d38`, which is an ancestor of this branch.

- **Which game is the base.** The 2.5 edition and this branch grew apart from the same ancestor: about 6,600 changed source lines on its side and about 10,600 on this one, in the same files, so a line merge was not possible. The owner chose this game as the base. From 2.5 came the co-op resort and what it needs to run: the room service (`workspace/resorts.js`, `resort-actions.js`, `resort-ledger.js`, with changes to `rooms.js`, `api.js`, `local.js`, `site.js`, `mcp.js`), the lodge (`src/resort-ui.js`, `src/resort.css`, `src/resort-log.js`), the network client (`src/network.js`), the hosting tools (`tools/site-build.mjs`, `tools/verify-site.mjs`) and the migration `drizzle/0002_resort.sql`. So the sentence above that says `src/network.js`, `workspace/` and `drizzle/` are untouched no longer holds.
- **What was not ported.** The 2.5 map of 12 mountains and 36 pistes, its 72-chapter story, skier traffic and visitors, encounter jobs and progress export. Nothing was thrown away: the whole 2.5 game folder is kept on branch `codex/2.5` (commit `a824df2`, parent `c096d38`), which travels inside the bundle.
- **Jobs.** The service keeps 2.5's six job ids. Here they are this game's own work runs: `rescue` is `RescueRun`, `crew` is `GroomRun` in the snowcat over the last kilometre, and `school`, `scout`, `supplies` and `survey` are four kinds of `DutyRun` (`src/duties.js`, drawn by `src/duty-view.js`). `src/resort.js` holds the roles, the limits (`marks`), the report format and the scoring for browser and server alike. `src/work.js` gained `workFor`, `resumeWork` (after a reconnect) and `Mate`, which draws a crewmate's snowcat, sled or class from relayed poses.
- **Trust.** Results are client-reported. The rider's browser runs the physics and sends counters, never a score. The server cleans the report (`cleanWork`), checks seat, round, job, distance and elapsed time (`checkFinish` in `workspace/resort-actions.js`) and works out stars and credits itself (`reportWork`). That is a plausibility check for a friendly game, not anti-cheat.
- **Protocol.** `protocol` in `src/race-protocol.js` is now 4 (2 was the 2.1 game, 3 the 2.5 edition). Older clients are told to reload and must update before joining. `startOffset(room,slot)` spreads riders at the start gate.
- **Story.** `workspace/resort-story.js` is *The lease*: a pure reducer over the resort's event history (`newStory`, `advanceStory`, `storyCard`), with five questions for the lead and an ending. State stays under 1 KiB of the 8 KiB allowed. The contract and a full read-through are in `docs/CO-OP-STORY.md`. How to play and the events are in `docs/RESORT-ONLINE.md`.
- **Hosting.** `npm run build:site` writes `dist/server/index.js` and copies the SQL files to `dist/drizzle/`; `node tools/verify-site.mjs` checks that bundle locally. A deployment needs all three migrations in `drizzle/`, in order (the older text below says two). No deployment was made from here, because the brief says do not publish or deploy. `dist/` and `.sites-runtime/` are ignored by git. No sign-in details or deployment files are in the source or the ZIP.
- **Tests added.** `tests/resorts.test.js` (9: the service, and the story on the real ledger), `tests/duties.test.js` (5), `tests/resort-story.test.js` (13), all in `npm test`. `npm run test:resorts` (`tests/all-resorts.mjs`) runs 540 scripted shifts: 45 pistes, both sports, six jobs. `node tests/resort.mjs` drives two real browser seats and a late third on the real service through three shifts, six jobs, one opened piste and one project. `tests/resort-pilot.js` is the shared scripted rider.
- **Results.** `npm test`: 162 pass, 0 fail (112 before this pass; the new ones are resorts 9, duties 5, story 13, boarding 14, technique 9). `npm run test:resorts`: 540 shifts, all finished, mean stars 3.00 for every job except supplies at 2.98. `node tests/resort.mjs`: passed (three shifts, six jobs, one piste, one project, a late third rider, the story card and the lead's answer). `python3 tests/online.py`, `tests/story.py` and `tests/layout.py home story/story map/quit/map gear/back/edit`: exit 0. `npm run build`, `npm run build:site` and `node tools/verify-site.mjs`: passed (45 courses, 17 embedded files). A whole co-op season was also played on the real service without a browser and every lodge card read.
- **Not verified.** Nobody has played the resort by hand, and nothing has run over a real network or a real hosted database: every check used the in-memory service on one machine. Job limits are tuned against scripted riders. In ski school the pupils follow behind the instructor, so the chase camera mostly does not show them. The hosted deployment itself is untested here.

### Lag on a tablet (2026-12-17)

The owner played 2.6 on a Samsung tablet (2560x1600) and reported it "very lagging and slow".

- **Measured.** In a profile of a ride the game's own JavaScript is about 3 ms a frame on a desktop core; 56 to 58 draw calls and about 232,000 triangles. So the cost is on the GPU side: pixels times shader cost, a 2048 soft shadow map, and the page's own blur. Timed with the software renderer at 960x600 (only good for comparing): everything 658 ms, no shadows 471, without the snow field 407, without scenery 455, without the rider 568, half resolution 283.
- **Nothing adapted.** High was a fixed 2.36 megapixels with soft shadows on every device, and the Settings text promised "adaptive resolution" that did not exist.
- **Automatic graphics** (`src/governor.js`, pure and tested in `tests/governor.test.js`, 8 tests). Six rungs from Ultra to Minimum, each with a pixel budget, shadow map size and filter, and a detail level passed to `setDetail()` on the snow field and particles. `feed(ms)` takes each frame's gap while riding or on a lift (and the home screen, scaled, since that is drawn every other frame): the slow end of the last 0.7 s above 22.5 ms steps down one rung, above 45 ms two. One long frame is a stall and is ignored; three in a row are a crawl. A better rung is tried only between runs (`rest()`) after about six smooth seconds, and one that could not be held is not tried again that session. The rung is saved in settings (`rung`) so the next visit starts where this one settled. A touch screen starts at Medium.
- **Settings.** Graphics is now Auto, Battery, High, Ultra. Auto is the default and applies to existing saves (`auto` defaults to true); picking one of the others holds it exactly. The panel says which rung Auto is on.
- **Renderer.** `World.setRung(n)` replaces the body of `setQuality` (kept as a wrapper). `world.quality` is still the 'ultra' / 'high' / 'eco' string the forest and effects read. Medium and Light use a 1024 map with the plain PCF filter.
- **Frosted glass.** `backdrop-filter: blur` on the HUD pills was being recomputed for every frame of the moving canvas, which Android tablets do slowly. It is now off for everything on the play surface and the lift screens on every device, and off everywhere on a touch screen or from Medium down (`html.plain`), with slightly more opaque backgrounds instead.
- **Readouts.** The HUD wrote the clock, speed, progress and counters to the page every frame. It now writes only what changed, and the clock 15 times a second.
- **Spray overdraw.** The snow helper measured the old spray sprites at about 250% to 470% of the screen in overdraw at tablet resolution (a fixed 274 px cap per sprite). Sprites are now capped as a share of picture height and fade before they reach the lens: 63% to 88% at detail 0, 234% to 355% at detail 1.
- **Result, same machine and window (software renderer, 960x600, Vento Falcon Ridge, mid-turn).** Whole frame at High: 658 ms before, 420 to 517 ms now, with draw calls 58 to 45 and triangles 232,000 to about 180,000. Medium 443, Light 238, Battery 207, Minimum 179 (the last at 819x512). On a real screen the lower rungs also shade far fewer pixels, which this window size does not show.
- **Not verified.** None of this could be timed on a real tablet from here: the test machine has no GPU. The thresholds are reasoned, not tuned on hardware. If it still lags on the owner's tablet after this, the next things to try are turning off MSAA (`antialias` at context creation) on touch devices and rendering the shadow map every other frame.

### Snow, powder, rider and controls (2026-12-17)

The same message asked to "make snow better and powder more realistic", "make the person look real" and "make the controller better". Three agents worked in parallel worktrees and were merged here.

- **Snow field** (`src/alpine.js`). `SnowField.setDetail(level)`: 0 lite, 1 standard, 2 full, switched by compile-time defines. Lite reads three textures instead of five, drops anisotropic filtering on the snow maps, glitter, litter, tufts and old buried tracks, and keeps colours, ice patches, fine corduroy and the rider's own tracks. Measured alone with the software renderer: about 275 to 300 ms at the base, 107 to 140 at lite, 244 to 275 at standard. Standard gained coarser corduroy that carries past the first few metres, paid for with fewer old carve lines. Ordinary pistes are now groomed in free ride (`groomed` .7, was .29); the ungroomed route 3 is as before.
- **Powder** (`src/powder.js`). `SnowFX.setDetail(level)` halves every particle budget at 0. A turn at speed in deep or soft snow throws a few large soft puffs to the outside that rise, hang about a second and drift with the wind; running straight leaves a lower plume and a bow wave round the shins when sunk; a skid on groomed snow leaves a clear low band. Big sprites fade near the lens, which ends the white-out the old cloud caused.
- **Rider** (`src/rider.js`, `src/mesh.js`). One skinned mesh in place of twenty parts, three bones a limb, about 20 bone transforms a frame and no vertex rewritten (the old limbs rewrote about 2,050 vertices and recomputed normals four times a frame). Skis: 16 draw calls and 57,784 triangles before, 4 and 10,232 now; board 13 and 54,592 to 3 and 9,304. A lighter copy of about 5,300 triangles is used at detail 0 and for any rider more than about 17 m from the camera. The figure has a helmet of real size with a goggle strap, a face below the goggles, a collar, zip, pockets, a hem with a tail, tapered sleeves and trousers, gauntlet gloves, boots with cuffs and buckles, bindings, and pole grips and baskets. All six cosmetic colours and "No pack" still apply. Exports are unchanged plus `budget` and `Rider.setDetail`.
- **Controls** (`src/input.js`). A floating thumb stick on the left (dead zone, a gentle curve near the centre, full turn at the edge; holding a half without sliding is still a full turn), three round keys in an arc for the right thumb with Jump largest (a thumb can slide between them), and the Gamepad API (stick or d-pad, A jump, B or left trigger brake, X or right trigger tuck, Start pause). Settings gained "Left-handed controls" and "Tilt to steer". `input.steer` is now a getter read at the instant the physics asks, so scripts can no longer assign to it: press keys instead. A 16 ms timer runs during a ride for the controller poll and the knob.
- **Tests.** `tests/input.test.js` (18), `tests/governor.test.js` (8), three more in `tests/rig.test.js`, two more in `tests/snow.test.js`.
- **Checks on the merged head.** `npm test` 193 pass, 0 fail. `npm run test:resorts` 540 shifts, all finished. `tests/story.py`, `tests/online.py`, `tests/layout.py` and `node tests/resort.mjs` exit 0. `tests/scene.py`: 52 / 175,282 / 34; 49 / 170,820 / 41; 39 / 153,968 / 50; 52 / 175,626 / 50 (before: 64 / 222,834 / 47; 61 / 218,372 / 54; 49 / 199,256 / 60; 64 / 223,178 / 63). Leak check over 24 mountain changes: 34 / 11 / 23 at the start and at the end. Five Fall Line jobs played with the scripted rider. A button lift, a chairlift and a gondola boarded and ridden to the top.
- **Looked at in the browser by the lead after merging.** The new rider in a snowplough, a carve, a tuck, on a board toe side and heel side, on the chairlift ride and as the six-year-old in Fall Line; the powder cloud in a deep turn at detail 0 and 1; the new controls at tablet size.
- **Not verified.** A real finger, a real controller, real tilt, vibration. The new rider as a ghost and as a remote player, and on the drag lift and in the gondola. Night shifts with the new snow shader. A small patch of trouser can show at the outside hip in a hard carve. The seated pose on the chair is still a crouch.

### Learning to ski (2026-12-17)

The owner asked for a rider who gets better over time: snowplough first, then parallel, then carving.

- **Stages.** Five for each sport (`src/technique.js`). Skis: snowplough, plough turns, parallel turns, carving, race carving. Board: side slip, skidded turns, linked turns, carving, race carving. The top stage is the physics exactly as it was.
- **What a stage changes.** `stages` in `src/physics.js` gives each of the four lower stages five numbers: edge hold, how quickly the feet answer, how low a tuck goes, how much plough (or side slip) is held and how much of every turn is skidded. `tick()` reads `r.tech` (0 to 3; absent or 4 changes nothing, so every existing test and pilot rides as before). A plough is held all the way at stage 0 and opens only in the turn at stage 1; it adds drag that grows with speed, so a beginner stays under 40 km/h on a green. `r.wedge` drives the stance in `src/rider.js` (the braking wedge, held).
- **How it is earned.** Practice points per run: 3 for a linked turn, 1 per 100 m, 20 for finishing, 10 more for no falls, less 5 a fall, at most 400. Stages at 250, 700, 1,600 and 3,000 points: about 2, 6, 12 and 23 ordinary runs. Skis and board are counted separately. Stored under `alpineworld.technique.v1`. Grooming and rescue shifts earn nothing.
- **Where it applies.** Solo free rides, every race mode and the Winter Atlas ride with the earned stage. Fall Line rides with what a child of that age can do (`byAge`: plough at six, plough turns at seven, parallel from eight, carving from thirteen, everything from fifteen) and those years are then kept as earned. One winter at Vento and all online play ride with everything.
- **Shown.** The stage name as a run starts, a card on the results screen (practice gained, bar to the next stage, a line of teaching on reaching one), a line in Settings and a section in How to play.
- **Switch.** Settings, "Learn technique as you ride", on by default. Off opens full carving at once.
- **Existing players.** A save from before this pass starts at snowplough in free play. A save that has won Fall Line has every stage on both, and one part-way through gets its age's stage at the next story job; the switch is there for anybody who would rather not.
- **Tests.** `tests/technique.test.js` (9): stage order by distance covered, plough held or opened, no tuck for a beginner, every stage reaches the bottom of a green and a black, practice counting, marks, storage, story ages. In the browser: a first run in each stage, and the first nine Fall Line jobs with the scripted rider at their ages, all passed.
- **Not verified.** How the stages feel in the hand, and whether 23 runs to the top stage is the right length. Medal times are unchanged, so gold is out of reach until carving. Remote riders are not drawn in a plough because online play is at full technique.

### Boarding the lifts (2026-12-17)

Every lift ride now starts with getting on, and it has to be timed.

- **Files.** `src/boarding.js` is the timing only: a pure, seeded state machine (`createBoarding({kind,assist,seed,gap})`), tested in `tests/boarding.test.js` (14 tests). `src/boardview.js` owns the camera, the props, the button and the strip; `startBoarding()` sets `world.boarding`, `world.frame()` runs it before the ride, and `world.view()` clears it. Both ride starts use it: `liftRide()` and `roamLift()` in `src/main.js`.
- **How it plays.** One button, or Space, Enter or E. Button lift and T-bar: grab the hanger as it reaches you at the bottom wheel (2.4 m/s, a hanger about every 5 s); a late grab tugs. Chairlift: wait at the red line until the chair in front has passed, move up to the blue line, sit as the chair arrives (2.3 m/s); a clean sit brings the bar down. Gondola: step in while the doors are open.
- **Never stuck.** A miss costs one carrier. After two the liftie slows the lift and any press loads you; after three you are loaded without pressing, so an idle player is on in about half a minute. Steering assist widens the window by 1.6 (cabins run 25% slower). "Skip to top" skips boarding and ride as before.
- **Pass.** The lift pass counts clean boardings (`pass.clean()`, `view().clean`, same storage key; older passes load with 0).
- **Where you board.** The drag lift is boarded on its real line. The chair and gondola are boarded at a small temporary station on the run-out below the finish, removed when the ride begins, because the real chair line's bottom station stands well above steep ground.
- **Also changed.** `DragLift.update` in `src/chairlift.js` now takes hangers round the bottom wheel instead of jumping across it, which shows on the ordinary drag ride too. `chair()` and `gondola()` are exported for the boarding stage.
- **Scripts.** After `lift` or `roam-lift:<kind>`, `testGame.world.boarding.force('perfect')` boards at once and `.skip()` goes straight to the ride. Doing nothing also works.
- **Checked.** In the browser, six rides were boarded and then left to run in real time until the game moved on by itself at the top: button lift (Vento Suncrest, no presses at all: loaded by the liftie after three misses, 23 s), T-bar (timed press, perfect), chairlift twice (timed press, perfect; no presses, loaded after 30 s) and gondola twice (timed press; forced). No script errors. Stills of each lift were looked at on Vento, and the chair at phone size at dusk.
- **Not verified.** The feel of the timing by a person on a touch screen. The seated pose on the chair is a crouch rather than a true sit.

### Fall Line pass

The owner asked for a new story (taught to ski by a father who was an Olympic skier and was injured on one mountain; work up to that mountain, get injured there, come back a little worse, win the Olympics, which unlocks free roam), two more jobs (night grooming, mountain rescue), and a look based on their own photos and videos of a real resort in low sun. Four agents built the parts in separate worktrees and the branches were merged here. GitHub's three newer commits (`69de6b1`, `ab6e5fd`, `c096d38`: sastrugi fade, boulders, trampled snow) were merged first; the snow shader keeps this side with their softer crest.

- **Stories** (`src/career.js`, `src/saga.js`). `createCareer(storage,key,book)` now runs any book. *Fall Line* is the main story (`alpineworld.saga.v1`): 7 parts, 26 jobs, 4 decisions, 3 scenes, an ending. *One winter at Vento* is unchanged and keeps `alpineworld.career.v1`; `book:saga` / `book:vento` switch between them. Script items may carry conditional lines, `only`/`skip`, `until` (the run stops part-way), `crash` (the Lumière run always ends in the fall), `small` (child-sized rider via `world.riderScale`) and `work`.
- **Form** (`src/physics.js`). `r.form` (absent = 1, so nothing else changes) lowers edge hold, foot speed and tuck and adds a wobble at speed. Only story jobs set it, from the story's Form stat.
- **Work jobs** (`src/work.js`, `src/groomer.js`, `src/rescue.js`). A job with `work:'groom'` or `work:'rescue'` replaces the physics tick with the work run's own and adds `cover`, `jolts` and `time` to the result that `judge()` reads. Grooming jobs load the course after dark (`afterDark` in `work.js`: night light set, stars, piste lamps, no aurora, same snow). Work runs write no records or ghosts. Test hook: `testGame.work(kind,n,r,day)`; pass `'night'` as the day for the after-dark course.
- **Free roam** (`src/roam.js`). Open when `localStorage['alpineworld.roam.v1']==='1'`, which only winning *Fall Line* sets and nothing clears. One day is five laps, each one snow-report hour later. All-time totals in `alpineworld.roamlog.v1`. Nothing else in the game is locked.
- **Look** (`src/alpine.js`, `src/day.js` light tables, `src/scenery.js`, `src/forest.js`, `src/chairlift.js`). At low-sun hours a sun line crosses the mountain (`sunShade(course)`): cream above, blue shade below, dark conifers, lit far peaks. Tan bedded rock, red B-net with yellow pads, tower pads and number plates, button-lift hangers 12 m apart, a rutted tow track, needle flecks and grass tufts in the snow shader. No post-processing and no extra shadow maps.
- **From the owner's videos.** Button lift speed (2.4 m/s) and hanger spacing already matched. Slow skids now lift only a low puff of snow (`src/powder.js`). The chairlift ride now builds the terrain ahead of the chair (`world.liftFrame`), which fixes tower bases that floated.
- **Tests.** `npm test`: 112 pass (was 78). New files: `tests/saga.test.js`, `tests/work.test.js`, `tests/roam.test.js`, `tests/look.test.js`. `tests/scene.py`: 64 / 222,834 / 47, 61 / 218,372 / 54, 49 / 199,256 / 60 (draw calls +1/+2/+2, triangles slightly down). `tests/story.py`, `tests/online.py`, `tests/layout.py` pass. *Fall Line* was played start to finish in the browser by the bot rider with the real work jobs, then into free roam from the ending.
- **Not verified.** Nobody has ridden the story by hand except the crash run, so difficulty (especially the gold-medal time at the Games and the grooming and rescue limits) is tuned against bots. Frame rate on a real GPU, tablet or phone is unknown; the snowcat's two spotlights compile a second shader variant, so expect a hitch at the start of a shift. Engine sound was never heard. In free roam the drawn ribbon of old tracks is lost when the hour changes, though the packed snow is kept. The story uses the words Olympic and Olympics at the owner's request; they are protected names, so a public or commercial release should change them to "the Games".

### Final combined pass

The owner asked for snow that reacts to being skied, lift passes, a button lift, chairlifts and a gondola, weather and afternoon ice, more runs, and one packet that joins this work with GitHub.

- **Merge.** `b8d3b0c` on GitHub has the same source tree as `3fd685f`, so the two branches were merged three-way against it. Snow shader and tracks keep this side. Everything else from GitHub is in. `AlpineWorld-Transfer.zip` stays in the tree as it is on GitHub.
- **Snow report** (`src/day.js`, `src/trails.js`). `makeCourse(n,r,patch,mode,day)` takes an optional `{hour,sky}`: five hours from first chair to last lift and five skies (bluebird, overcast, snowing, spring thaw, hard frost). The day model gives air temperature, sun, traffic, new snow, meltwater and refreeze, warmer toward the bottom of the run. `course.surface` reads it: corduroy early, steeps scraped to ice as the day goes on, slush in a thaw, a hard refreeze at last lift, soft new snow while it falls. Light sets are blended by the hour (the table moved to `day.js`), wind is scaled, and the snow shader has a wet look and fading corduroy. With no day the course is exactly as before, which is what rooms use. `player.day` is saved, and `recordKey` gains a `.dayH-S` suffix so each report has its own records, medals and ghosts.
- **Snow that is skied on** (`src/physics.js`, `src/snowpack.js`, `src/powder.js`). `r.sink`: a slow rider sinks into soft snow, a fast one planes, a board floats better. `course.pack` (solo play only, never in rooms or tests unless added) is a grid of what earlier passes left: packed lines carry and hold better and polish to ice on thin snow, and piles pushed up by skids are soft bumps. Old tracks stay drawn as a coarse ribbon. The HUD names what is under the skis.
- **Lifts and pass** (`src/lifts.js`, `src/world.js`, `src/chairlift.js`). `liftFor(course)` picks the button lift or T-bar (easy run and home run), chair, or gondola (itineraries and the top runs of mountains over 3000 m). `world.liftKind` selects the ride: `dragFrame` tows the rider up the drag line in third person, `gondolaFrame` rides a cabin above the run, the chair ride is GitHub's. The pass is stored under `alpineworld.pass.v1`, counts rides, metres and resorts, and is upgraded with use. Nothing is locked.
- **Home runs** (`src/trails.js`, `src/config.js`). A fifth route on every mountain: a long gentle road, 2.4 to 3.1 km. `routeCount=5`, `validCourse` accepts `0-4`. Existing route numbers are unchanged.
- **Career.** Twelve of the fourteen jobs now name a snow report (`item.day`), for example the Föhn job is ridden in slush and Closing at last lift. The reference rider still passes all of them.

### What was added

- **Wind** (`src/wind.js`). One deterministic wind per course from the mountain's weather, or `wind:[mean,amp,bearing]` on the mountain. `course.wind.sample(time,x,d,out)` gives speed and gust. Physics, trees, snowfall, spindrift, chairs and sound read the same sample, so a gust that bends the firs also pushes the rider. `course.exposure(d)` is 0 in the forest and 1 above the tree line (`open` fraction per mountain).
- **Trees** (`src/forest.js`). Vertex-shader sway by height and phase, thinning and stunted leaning trees towards the tree line, crowns fade in instead of popping, loaded branches shed snow in gusts, trunks keep clear of the chair cable span. Chairs (`src/chairlift.js`) follow the cable heading and swing across the wind.
- **Snow** (`src/trails.js`, `src/alpine.js`, `src/powder.js`). `course.surface(x,d,out)` returns ice, soft, crust, grip and glide. The snow shader shows it through a `cond` vertex attribute. Spray, tracks and sound respond: pencil lines when the edge is locked, broken tracks and a rasp on ice, deep plumes in soft snow, a ring on landing. Snowfall and spindrift drift with the wind.
- **Riding** (`src/physics.js`, `src/rider.js`). Edge hold of about 2.3 g on skis and 2.1 g on a board, scaled by grip. Past it the edge skids, scrubs speed and can wash out. Carve radius follows edge angle. Headwind, tailwind and crosswind act on the rider. Falls happen only without steering help: wash-out on ice, a hard bank at speed, landing while still grabbing. Four grabs per sport. Rider poses gained inclination, toe and heel side posture, arm saves, a hip slide and the grabs.
- **Things to do** (`src/trails.js`, `src/goals.js`, `src/main.js`, `src/ui.js`). Modes slalom, downhill with a speed trap, cross and tree run. A fourth itinerary route on every mountain. Mountains Tasman, Cairn and Cóndor with their own weather, wind and panoramas. Medals from a simulated reference run. Ghost of the personal best with a split time.

### Career story

The owner asked for a story with characters and a resort to work up through. `src/career.js` holds *One winter at Vento*: the cast, 14 jobs, three decisions, four month ends and the assembly vote, plus a small state machine shaped like `src/tour.js` (`begin`, `finish`, `choose`, `advance`, `reset`). It is pure and has no DOM or Three.js imports.

- Each job names a mountain, route and mode and a rule the run has to meet (`need`) and a stricter one (`best`). `judge` turns the run's figures into fail, ok or good. Results change three numbers: the account, visitors a week and how many of the 38 member households are with you. Twenty votes keep the lifts. An overdraft at the vote costs two.
- Saved under `alpineworld.career.v1`. Records, cosmetics, the piste map and the Winter Atlas key are not read or written. A damaged save starts a clean winter.
- The home screen's Story button now sends the action `career`. The Winter Atlas is unchanged and opens from the link at the foot of the story screen, or with the old `story` action, which `tests/story.py` and `tests/layout.py` still use.
- `src/main.js` borrows the mountain for one job and puts the rider's own piste map choice back when they leave. This also avoids the old quirk where a story run replaced the saved selection. `src/ui.js` gained `career()` and `src/style.css` a block at the end.
- Test builds expose `testGame.career` and `testGame.simulateJob()`.
- `tests/career.test.js` checks the script, that the reference rider passes all 14 jobs on skis and a board, the judge, both endings across all 27 combinations of choices, the money, saving and damaged saves.
- All names of people and companies are invented. Dialogue was written for this game.

### Snow surface pass

The owner asked for better snow and pointed at the snow work on the GitHub branch `claude/mountain-detail` (head `d47970e`, a separate line from this one). Its ideas were read and rewritten to fit this branch's wind and snow conditions. Nothing else from that branch was merged: its resort figures, rideable chair, trail boards and 18-chapter story are still only there.

- `src/alpine.js`, snow shader. Crystal glints in fixed cells that depend on view angle, off on ice and stronger on fresh snow. A low-sun sheen. Blue in hollows and grooves, cool shade and warm sun. Skied-out crossing tracks, with a new `wear` uniform by mode (free ride most, moguls none). Sastrugi ribs that run with the course wind (new `blow` uniform), only on open or crusted gentle ground. A groomer windrow at the piste edge, a sugary rim round ice, broken rock edges. Lumière has a warmer sunrise light set.
- `src/powder.js`. Tracks are a trench with raised clumpy walls, taller in soft snow and flat when the edge is locked. The track buffer is twice the size. Spray is brighter and powder hangs in the air for a moment.
- Cost: the track loop runs seven times per snow fragment and track geometry adds about 4,400 triangles. Counts are in the table below. Real frame time was not measured, so check iPad High first and cut the loop count if it is slow.

### Things Codex should know before merging

- The 18 original pistes keep their line, length and drop (`tests/variety.test.js` checks one against the base). Their gate times change by about 1 to 2 percent because of the edge model. Old local records stay valid and are a little easier or harder to beat.
- `config.js`: `peakCount=9`, `routeCount=4`, eight modes, `validCourse` accepts `0-8` and `0-3`. The room server takes these from config, so new courses and modes work in rooms. The 25-field pose message is unchanged, but `protocol` in `src/race-protocol.js` went from 1 to 2 because the courses and physics changed. A tab still running the old game is told to reload instead of joining a room it cannot simulate. New rider state (falls, grabs, wobble) is not sent, so a remote rider who falls just slows down. A tree hit costs no time on the server.
- Story uses `atlasPeaks` (the first six mountains) and the original modes. Chapters and saved progress are unchanged and `tests/story.py` passes.
- Save keys: records keep their format. New keys are `ghost.<record key>` and the index `ghosts` (twelve most recent), and the `ghost` preference. A ghost is about 6 to 14 KB.
- `tests/rig.test.js`: posture limits now skip frames where the rider is down or grabbing. Limb lengths are still checked on every frame. `tests/lift.test.js` loops over all mountains and routes.
- The ghost is a second full rider mesh, about 28 extra draw calls while it is in view. Codex may want a lighter model.
- Itinerary routes are meant to be hard. The simple gate autopilot misses a few gates and falls on some of them.
- Panoramas: `art/peaks.py` has three new scenes. They were rendered from Copernicus DEM GLO-30 tiles, the same source and credit as the first six. The raw tiles are not in the repository.

### Checks run on this branch

Software rendering in a container. No GPU, no iPad and no speakers.

| Check | Result |
| --- | --- |
| `npm test` | 78 of 78 pass (base 25 of 25) |
| `node tools/build.mjs --test --workspace` | builds, 13 assets |
| `tests/story.py`, `tests/online.py`, `tests/layout.py` | all pass |
| Every mode × mountain × route × sport with the reference pilot | 576 runs finish, plus 144 on the home runs |
| Three lift rides, snow report panel, pass panel in a browser | no script or shader errors |
| 30 mountain, route and mode changes | returns to 43 geometries, 7 textures, 18 programs |
| Map and home at 844×390, 667×375 and 820×1180 | fit, no script errors |

`tests/scene.py`, draw calls / triangles / geometries:

| View | Base `3fd685f` | This branch |
| --- | --- | --- |
| Menu | 57 / 193,332 / 42 | 63 / 223,564 / 47 |
| Ski run | 55 / 176,072 / 48 | 59 / 220,576 / 54 |
| Board run | 42 / 158,574 / 54 | 47 / 202,364 / 60 |

Most of the rise in triangles comes from GitHub's crossed tree cards and resort figures. Standalone HTML 6.65 MB to about 9 MB: three panoramas are 1.64 MB and the resort figures about 0.1 MB.

### Review pass

A second reviewer read the whole diff and drove the game in a browser. Seven defects were found and fixed, each with a check:

- Two firs could stand closer than a rider and pin them between the trunks. Trees now keep 1.7 m between trunks, a sliding rider is only turned aside, and one tick handles one trunk. A test sweeps all 36 tree runs.
- The ghost cloned the panorama texture and leaked it on every mountain change. It now shares the hero's textures and weave shader. Textures stay at 8 over four round trips with the ghost drawn.
- The split showed the wrong sign after a missed gate and ignored the saved run's own penalties. Both are counted now.
- `World.wind` could be NaN if a run started before the first menu frame, which stopped rendering through the sound layer.
- The tail grab needed tuck and brake together, which the controls never send. Brake alone in the air is now the tail grab.
- The wind sound held its last level on the pause screen and menus.
- The protocol number, as above.

### Not verified

- Frame rate and feel on a real GPU or a physical iPad. Only counts were measured. The snow surface pass adds shader work per pixel that these counts do not show.
- Sound. The new wind, ice rasp and fall layers were never heard.
- Medal difficulty for people. Targets come from a simulated run (gold is 3.5 percent quicker than it).
- Night and storm looks were only spot checked on a few mountains. Of the 25 snow reports, five were looked at on Vento and the rest only run through the tests.
- The lift rides were checked for errors and looked at in still frames, not judged in motion.
- Real internet races, as before.

### Research behind the numbers

Carve radius and sidecut (FIS equipment rules, manufacturer guides), edge grip on groomed snow and ice, catching an edge, grab names, mogul and slalom gate spacing, speed trap length, drifting snow threshold near 5 to 6 m/s, tree line krummholz and flagging, snow types (MeteoSwiss, avalanche.org and avalanche.ca glossaries), chairlift wind holds. Game ideas such as medals, ghosts and varied disciplines are common to the genre. Names, mountains, routes and art are original.

## Playable in the standalone game

- Six unlocked mountains, 18 runs, skis and snowboard, separate saved looks, helmet view, piste map, free ride, time trial, park and moguls. Vento remains the starting area.
- Story opens the Winter Atlas. Vento is a free ride, Arolla needs a clean gate run, Kestrel uses moguls, Asahi requires a clean park landing, Lumière requires two different routes, Boreal ends with a clean time trial. The atlas saves separately in browser storage. Ordinary runs never unlock or block story goals. Select a sport before opening the story.
- Snow depth and skidding affect resistance. Knees prepare for landing. Wind ribs, snow caps and loaded branches vary the surface. A moving two-way chair line with occupied seats and terrain-aware supports joins the summit gondola.
- Studio in standalone mode changes local tuning only. iOS Files preview may block JavaScript. Play from a browser or a private hosted web build.

## Workspace development build

Run npm run rooms under Node 24. Open http://127.0.0.1:4311 and http://127.0.0.1:4312 on that computer. Each loopback port is a different test member. The server keeps a temporary SQLite database in memory. Do not expose the local server to the internet.

Choose a course and sport, open Race room and create. Enter the six-character code on the other seat. Mark ready and have the host start. Mixed gear, shared tuning, opponent poses, standings and rematches are implemented. Rejoin with the same seat and code after a reload. Leaving explicitly removes that entry. A host may rematch after active riders finish. Studio shares individual sliders with revision checks. Refresh loads shared values and tasks. Apply copies the draft to this browser.

### Deployment is pending

The standalone ZIP does not operate a public server. The Worker entry is workspace/api.js. Build with node tools/build.mjs --workspace. Provision DB with both drizzle SQL files. Use an ASSETS binding for the web build with the Worker running before static files. Supply a trusted IDENTITY service binding for one private workspace. It must validate the member session, return a stable id, label and member=true only for authorized members, and deny others. The example API fails closed without identity. Never use local test seats for remote identity. No live D1, membership service or external deployment was tested. The service accepts client simulation data and is intended for friendly races. Rejoin uses the last transmitted pose, not an exact physics replay. Rooms expire in three hours. Studio uses manual refresh and lists up to 100 tasks.

## Verification

Use Node 24, Python 3, Playwright, Pillow and WebGL Chromium. AW_CHROMIUM overrides the path in the story, layout and online tests.

    npm ci
    npm test
    node tools/build.mjs --test --workspace
    python3 tests/story.py
    python3 tests/online.py
    python3 tests/layout.py home story/story map/quit/map gear/back/edit
    python3 tests/scene.py
    npm run build
    python3 tools/package.py ../AlpineWorld-2.1.zip

The online resort adds these (see "Online resort pass" above):

    npm run test:resorts
    node tests/resort.mjs
    npm run build:site
    node tools/verify-site.mjs

The story fixture runs real 120 Hz physics with automated controls and skips intermediate rendering. The two-browser fixture checks shared tuning, edit conflicts, tasks, a common countdown, opponent models, reconnect, a staged final stretch, standings and rematch. The Node service tests simulate both riders from start to finish in all four modes. Physical iPad Safari and real internet races remain unverified.

## File guide

src/main.js integrates run lifecycle, controls and UI. src/tour.js owns the Winter Atlas and src/career.js the career story. src/wind.js is the shared course wind. src/goals.js holds medals and ghosts. src/trails.js defines metres, positive d downhill and z = −d. src/physics.js runs at 120 Hz. src/world.js manages Three.js, camera and remote riders. src/alpine.js and src/powder.js handle snow. src/forest.js, src/scenery.js and src/chairlift.js handle resort details. src/network.js, src/race-protocol.js and workspace/rooms.js handle races. src/studio.js and workspace/studio.js handle local and team editing. src/resort.js, src/duties.js, src/resort-ui.js and workspace/resorts.js, resort-actions.js, resort-ledger.js and resort-story.js handle the co-op resort; docs/RESORT-ONLINE.md and docs/CO-OP-STORY.md explain them. public contains ready assets. Keep all credentials, raw elevation caches and private data outside source and release archives.
