# AlpineWorld · Claude handoff · 15 December 2026

## Paste this in Claude, ChatGPT or another coding assistant

> Continue development of the AlpineWorld game in this archive. Read HANDOFF.md and README.md, run the tests, and edit the modular source. Keep skiing and snowboarding playable on iPad and computers. Preserve the unlocked mountains, saved looks, helmet view, moguls, piste maps and accessible controls. Finish the online mode and add story mode as described below. Improve the realism of movement, snow, trees, rock and lifts. Verify the new build. Return an updated ZIP with the working game, source, assets and a refreshed handoff.

## Background

This is an original reconstruction based on the owner's supplied gameplay discussion and visual references. The earlier chat's files were unavailable. This ZIP is a complete independent starting point. No previous account, private chat, screenshot or remote workspace is needed. Do not use the minified HTML as the editable source.

The owner wants an immersive winter resort with realistically shaped snow and mountain terrain, natural loaded conifers, tracks, powder spray, a detailed human with moving knees and hips, fitted goggles, jacket, gear and boots, lifts, ramps and a freestyle area. Prioritise an iPad High preset with responsive steering and a more detailed PC Ultra preset. Do not introduce level locks. Vento is the starting area. Only Vento was named in the available earlier material. The five other names, course layouts and statistics are new design choices.

## State of this checkpoint
- Six mountains with distinct panoramas, weather and 18 selectable runs, mapped at reduced horizontal scale. All are unlocked. Playable timed, free, park and mogul modes with downhill physics, assisted or manual steering, jumping, braking, tucking, gate penalties, spins and local records.
- Articulated skier and snowboarder, independently saved cosmetics, three cameras, procedural snow, moving gondolas and local sound. Eight procedural conifers plus spatial branches near the camera. Snow has a custom material shader, granular crystals, wind-shaped surface normals, tracks, drifting flakes and pressure-dependent plumes. The rider shifts weight and uses fixed-length limbs, a pre-jump crouch, pole motion and switch landings. The owner likes the helmet view. Preserve it.
- Studio currently tunes the selected run locally. Online room backend code is included as a separate work in progress in workspace/rooms.js and workspace/common.js with drizzle/0000_race_rooms.sql and src/race-protocol.js. The offline game does not yet connect to it. It has not been deployed or verified. Story mode and shared editing are also still to do. No shared storage credentials are included.
- Tested the offline build's menu, rider and map in Chromium. Node tests cover 36 assisted finishes, all 18 park slopes, all 18 mogul courses, interactions, joint integrity and parameter validation. The mogul scene was also rendered in Chromium. A physical iPad has not been tested. Software rendering is much slower than on a dedicated GPU.

## Continue here
1. Finish online mode for members of the owner’s workspace. Add a lobby to create or join a six-character room, readiness and a common countdown. Use the same course and tuning snapshot for everyone. Skis and boards can race together, with visible opponents and synced finish standings, reconnect and rematch. Include moguls. The existing backend targets a Cloudflare Worker plus D1. Add a trusted identity boundary and test two clients before calling it playable. Keep offline solo play separate.
2. Add an original story mode. The latest voice request simply asked for a story mode. A mountain tour with characters, different goals on each peak and saved progress is one possible design. Preserve access to all ordinary slopes.
3. Finish workspace sharing for people and AI. Allow concurrent per-field edits with version checks, a shared task list, AI tools and a way to export updated source. No public access was requested.
4. Keep improving the natural look of the snow and athletes. Preserve the helmet camera. Next ideas include a snow deformation map, detailed powder normals from a CC0 snow scan, and stronger variation in rocks and slopes. Add chairlift towers, chairs, resort life and better park features. Test on real iPad Safari if possible.
5. Run npm test, rebuild and return another complete ZIP. Always state which features are ready and which are drafts.

## File guide
- `src/main.js` controls the game, menu, input routing, records and 120 Hz simulation loop. `ui.js`, `icons.js` and `style.css` render the interface. `input.js` and `audio.js` handle user actions and sound.
- `trails.js` creates seeded runs and elevation. Distances are metres, positive d downhill, y up and z = −d. `moguls.js` creates actual staggered bump fields with smooth shoulders. `physics.js` handles steering, speed, turns, snow contact, air, scoring and gates. `config.js` defines editable ranges.
- `world.js` owns Three.js, cameras, rendering and resource disposal. `alpine.js` renders skylines, terrain and snow shaders. `powder.js` handles particles and trails. `scenery.js` builds trees, buildings, gates and lift. `relief.js` draws the rotatable piste map.
- `rider.js` builds and poses the segmented athlete. `mesh.js` contains geometry tools. `save.js` stores preferences and personal bests. `studio.js` is the tuning UI.
- `public/` contains final game assets. Rebuilding does not require raw elevation files. Optional art tools use Python 3, NumPy, Pillow, SciPy, g++ and OpenMP. Run `python3 art/peaks.py 9136 vento` to regenerate one panorama. The tool downloads the necessary open DEM tiles into the AW_DEM cache. `art/spruce.py` and `art/snow.py` regenerate vegetation and snow textures.
- `tools/build.mjs` uses esbuild to create a standalone HTML and a smaller separate-asset web build. `npm test` runs gameplay tests. For optional offline screenshots use Python Playwright with a WebGL-capable browser. Run `node tools/build.mjs --test` then `python3 tests/layout.py home map/map gear/back/edit`. Browser executables can be selected with AW_CHROMIUM or AW_WEBKIT.

## Working together
Split tasks by module, keep one integration copy, and merge before handing off. Two separate downloaded ZIPs do not sync automatically. Always send the latest ZIP with your changes. Exclude credentials, private recordings, workspace data and raw DEM caches.
