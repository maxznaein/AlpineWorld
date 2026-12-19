# AlpineWorld in Unreal Engine 5.9: where it stands (19 Dec 2026)

## What this branch is
The web game (AlpineWorld 2.10, the `AlpineWorld-main` source) stays the source of truth for how the game plays: its snow behaviour, riding physics, resorts, runs and IDs. This branch (`claude-code/unreal-project`) rebuilds the same game in Unreal Engine 5.9 so it can look far more realistic. Nothing about the rules of the game is meant to change; only the picture, sound and feel get better. First target: a playable Suncrest (Vento), then the other mountains and the story.

## How to play the current build (Windows, UE 5.9 installed)
Run `Play_AlpineWorld.bat` (edit the engine path inside if yours differs). The playable is a Python loop (`Tools/play_vento.py`) inside the editor's game mode; it is not a packaged game yet.
Keys: A/D steer, W tuck or push, S brake, Space hop, C camera (chase / far / first person), B skis or snowboard, T steering assist (off by default = manual), V weather (clear, hazy, flat light), E board a lift, Shift fast-forward the ride, P snow park, R back to the top, Esc quit. In the air: A/D spin, S backflip, W frontflip, W+A/D cork, S+A/D rodeo.

## Done so far (seen working in automated self-tests and renders)
- Suncrest piste (1020 m, 228 m drop) with groomed corduroy, Dolomite backdrop, forest, chalets, base and top stations, safety nets (woven, see-through), piste markers, snow lances.
- Riding: the web game's on-snow physics ported line for line to `Tools/vento_physics.py` (fixed 1/120 s step). Manual steering by default, optional steering assist. Skis leave two clean lines; a snowboard stop leaves the wide scraped band.
- Snow park: four kickers; spins, flips, corks and rodeos named as in the web game; fall and get-up.
- Lifts: rideable gondola and chairlift. 133 seated passengers on the chairs with skis on the footrests; the chair ride shows your own hands and skis.
- People: 14 crowd characters; other skiers with skill levels (snowplough, carve, tuck), their own lines, falls, a ski-school group following an instructor; they steer round the player and the jumps.
- Random event: find an injured skier and lead them down; unlocks mountain rescue.
- Camera speed feel, wind and edge sound (synthesised), weather key, saved records (fastest run, highest jump; skis and snowboard separate).
- About 160-175 fps at 1080p on an RTX 4070 Ti Super (offscreen measurement in the editor's game mode).

## Not done yet (honest)
See `Docs/agent-notes/spec_checklist.md` for the full list. Biggest gaps: faces and clothing look plastic up close; fir trees look cartoony up close; chairs and gondola cabins are boxy (cabin glass is opaque); no falling snow; no rails, button lift, other mountains, story, phone, online play or packaged phone/VR builds in Unreal yet. On-screen text has not been checked in a screenshot.

## How to help without Unreal or Blender
The web game already implements most remaining features in JavaScript. The most useful work is porting those modules to plain Python (no `import unreal`, metres and seconds, same numbers as the JS), one file each as `Tools/vento_<module>.py` with a small test comparing against the JS run in node. `Tools/vento_physics.py` is the pattern to follow.
1. `boarding.js` + `lifts.js` + `lift-plan.js`: lift boarding states and the button lift
2. `park.js`: rails and park scoring
3. `saga.js` + `career.js` + `lesson.js`: story and lesson progress as a state machine
4. `duties.js` + `work.js` + `rescue.js` + `groomer.js`: resort jobs
5. `day.js` + `wind.js` + `snowpack.js` + `powder.js` + `moguls.js`: weather and snow state
6. `boards.js`: leaderboards
Not in the web game yet: chat moderation rules, subtitles, Ski Passes, the phone (calls, music).
`tricks.js` and `crash.js` are already being ported; leave them.

## Rules for this branch
- Never push to `main`. Branch from `claude-code/unreal-project` and add new files rather than editing shared ones.
- Only one Unreal process at a time on the build PC; editor scripts run headless and must not call `recompile_material`.
- No brand logos or copied sign text. Free (CC0) assets only unless the owner approves a purchase.
- `SourceArt/` (source models, reference pictures, level backups) is kept off GitHub; `Content/` holds the built Unreal assets (Git LFS).
