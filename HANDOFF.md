# AlpineWorld 2.1 · Winter Atlas

Based on the owner's AlpineWorld-Claude.zip. Continue the modular game. The original Git import is the baseline. See CLAUDE.md for the task split.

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

The story fixture runs real 120 Hz physics with automated controls and skips intermediate rendering. The two-browser fixture checks shared tuning, edit conflicts, tasks, a common countdown, opponent models, reconnect, a staged final stretch, standings and rematch. The Node service tests simulate both riders from start to finish in all four modes. Physical iPad Safari and real internet races remain unverified.

## File guide

src/main.js integrates run lifecycle, controls and UI. src/tour.js owns story progression. src/trails.js defines metres, positive d downhill and z = −d. src/physics.js runs at 120 Hz. src/world.js manages Three.js, camera and remote riders. src/alpine.js and src/powder.js handle snow. src/forest.js, src/scenery.js and src/chairlift.js handle resort details. src/network.js, src/race-protocol.js and workspace/rooms.js handle races. src/studio.js and workspace/studio.js handle local and team editing. public contains ready assets. Keep all credentials, raw elevation caches and private data outside source and release archives.
