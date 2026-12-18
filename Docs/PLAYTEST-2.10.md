# AlpineWorld 2.10 playtest (web build)

Status: **PARTIAL.** Saved early on 2026-12-18 because the PC is going down for a BIOS update. Sections marked *UNFINISHED* still need play time.

Played: the built `C:\AlpineWorld\Web\build\index.html`, served read-only from `python -I -m http.server` on 127.0.0.1:8781, in the built-in browser at 1024x768 (desktop, mouse and keyboard). Nothing under `C:\AlpineWorld\Web` was changed.

Screenshots are in `Docs/playtest/` (named `NN-*.jpg` below).

## 1. What the game is today

Facts come from README.md and HANDOFF.md, plus what I saw on screen.

- **Home**: three slides: Story, Co-op and Free ski (`01-home-story.jpg`). Free ski unlocks after the first lesson, or straight away with "Open it now".
- **Mountains**: nine (Vento, Arolla, Kestrel, Asahi, Lumière, Boreal, Tasman, Cairn, Cóndor). Each has 7 runs, so **63 runs** in all. Online and co-op use only routes 0-4. Each run has its own shape: couloirs, a lake and dam, traverses, bowls, roads and an avalanche path. Each also has three named sections and a European colour grade measured on the run.
- **Ways to ride**: there are 8: time trial, free ride, moguls, snow park (a full park with rails, a pipe and big air), slalom, downhill, cross and tree run. There are also an Itinerary route and a Home run. Snow report sets the time of day and the weather.
- **Lifts**: button lift / T-bar (a timing mini-game to grab the button, `11-button-lift-grab.jpg`), a chairlift per run, and a real-time gondola (~65 s). "Skip to top" is offered.
- **Story "Fall Line"** (`src/saga.js`, 825 lines): 7 parts and 26 jobs over 16 years at Vento. It goes from age 6 with Dad (Ivo Rainer, rental shop; Mum Giulia Demetz, radiographer) through club races paid for by night grooming and rescue work, then the circuit, a crash on the Lumière face, the knee injury and the comeback, to the Olympic downhill. Stats are *Form* (0-100) and *Ranking points* (200 for selection). Cut scenes play at the start of each part. Fifteen lessons teach real technique (snowplough, then plough turns, then linked arcs, then carving). Finishing unlocks **Free roam**: a whole day on one mountain.
- **Second story, "One winter at Vento"**: one season as a piste hand at a village-owned lift company. It has 14 jobs, 3 money decisions and monthly accounts, and ends with a members' vote. The older **Winter Atlas** (six chapters) is still reachable.
- **Jobs / duties**: night grooming (driving a snowcat along a lane) and mountain rescue (stop by the casualty, then bring the sled down smoothly).
- **Multiplayer**:
  - Local 2-player same-screen co-op ("Side by side").
  - Online "Our Resort" co-op needs a hosted workspace server (`workspace/`, `src/network.js`, `src/resort*.js`; protocol 4, "rules 2"). It has room codes, shifts, jobs, crew votes on projects and a lodge story ("The lease", `docs/CO-OP-STORY.md`).
  - There are **no public lobbies, accounts, chat moderation, reporting or age assurance**. The rooms are joined by room code only.
  - Per HANDOFF.md, the live service still runs rules 1 and co-op "has not run over a real network".
- **Already present**: a photo mode (zoom and save only, `09-photo-mode.jpg`), local leaderboards, save export/import, ghosts, and auto graphics.

## 2. Problems found (prioritised)

P0 = blocks play or breaks a core promise, P1 = hurts the experience badly, P2 = polish.

### Seen in play

1. **P0: The first lesson is very hard for a new player with default (manual) steering.**
   - Steps: Story, then Start the story, then go to the start, and touch no settings.
   - What happens: on "very easy" Strada del Bosco the rider drifted off the piste into deep snow and stopped at 0 km/h (`06-stuck-deep-snow.jpg`).
   - After one short steer the rider headed straight across the slope into the fence (`07-heading-into-fence.jpg`). A short tap of steer swings the heading far, and with assist off it stays there.
   - I failed all three boxes, even after turning Steering assist on.
   - This is lesson 1 for a six-year-old character. It should be the easiest thing in the game.
2. **P1: The snowplough brake stops the rider almost instantly.** Holding S took the rider from 20 km/h to 0 in about 1 s, roughly 3 m. That is not a realistic plough. It also made "stop in the box" a guessing game:
   - braking at 18-21 m before the box gave "You stopped early";
   - braking at 7 m stopped the rider "3 m" short, again "early";
   - letting go of the brake ran the rider straight through.
   - The box needs a visible floor marking and a wider tolerance, or the brake needs a progressive curve.
3. **P1: The fail dialogue does not match what happened.**
   - Dad says "You went through all three", but I had stopped short twice (`13-fail-line-wrong.jpg`).
   - On the final try the results card says "there's another one" when there is none (`10-lesson-fail-results.jpg`).
4. **P1: The start arch sign fills the top third of the screen at the start of a run** and sits under the HUD timer and progress bar (`05-start-arch-covers-hud.jpg`).
5. **P1: Cut-scene character close-ups look weak** (`03-dad-closeup.jpg`). Dad's face is goggles plus a beard block with no mouth or expression. Another character's helmet clips into the frame bottom-left. This is the opposite of the "GTA 6 level" the owner wants, and it is the first thing a new player sees.
6. **P1: There is a stray dark bar over the top-left of the first cut scene** (`02-cutscene-overlay-bar.jpg`, at y≈140-160, x 0-420). It looks like a UI panel left visible.
7. **P2: The story's "Move on" lets you skip a failed lesson.** It is offered both on the results card and on the story panel. That is fine as accessibility, but nothing records that the lesson was skipped, and it undercuts the difficulty curve the owner wants.
8. **P2: Screens label a story lesson as "Free ride".** The pause and results screens say "Vento · Strada del Bosco · Free ride" during a story lesson.
9. **P2: Lift text leaks behind the story panel.** After "Skip to top" from a lesson, the button-lift text ("Welcome to Vento / Button lift · ride 1 / Skip to top") stays in the page behind the story panel. Skipping the lift also went straight into the lesson-fail cut scene, with no top-of-lift moment.
10. **P2: Touch controls show on desktop.** The on-screen stick and Brake / Tuck·Push / Jump buttons appear with a mouse and keyboard (`05`, `06`). The "Touch controls" setting is on by default here, perhaps because the pane reports touch points. Check on a real desktop browser.
11. **P2: Photo mode is minimal.** It has zoom, Save and Close only. There is no free camera, filters, selfie, poses or hide-HUD control (`09-photo-mode.jpg`).
12. **P2: The cut scene is repeated as a transcript.** After it ends, the same lines appear again as a modal before "Go to the start" (`04-transcript-modal.jpg`), which is an extra click every job.
13. **Info: performance.** The FPS counter read 159-200 FPS on this PC at the auto "Medium" level. The console showed **no errors** during the session.

### Visual sameness, from what I saw so far

- Vento's runs share one palette: white piste, the same fir model, the same brown rock texture streaks, and the same orange/red nets. The 2.10 run identity system changes the *shape*. The *look* (vegetation, rock type, lighting, landmarks, buildings) stays the same down a run.
- Low-resolution rock and cliff texturing is visible beside the button lift (`12-button-lift-ride.jpg`).

### UNFINISHED (not yet played)

- Free ski across the other resorts (Arolla, Kestrel, Asahi, Lumière, Boreal, Tasman, Cairn, Cóndor), comparing their look.
- Several full runs, the chairlift and gondola, the park, and race modes.
- Later story parts, plus grooming and rescue jobs.
- Local co-op. Online co-op cannot be tested without the workspace server.
- Story source read-through: career.js, tour.js, work.js, duties.js.
