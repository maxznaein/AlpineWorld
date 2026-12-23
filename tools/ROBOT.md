# AlpineWorld player robot (local only)

From the unpacked project root, with the normal game dependencies and the Python
Playwright/Chromium setup already used by the existing browser checks:

    npm ci
    node tools/build.mjs --test
    python tools/robot.py --quick --out robot-quick
    python tools/robot.py --full --out robot-full

If using a system Chromium, set AW_CHROMIUM to its executable. No test
dependencies are added to the game. For the code-and-pictures distribution the
builder expects an empty public/assets/voices directory if no recordings were
supplied. The robot does not create fake recordings or write to game saves.

Quick takes representative cases. Full discovers the live mountain, run and
mode lists. On v58 that means **224 complete Free Rides** (112 pistes twice)
and **112 other mode runs** (7 additional modes × 16). It also drives both
career books, the Atlas, chair, cabin, surface lifts and interruption cases.
The friend scenario opens two independent native browser contexts, uses the
actual manual invite/reply controls, and never contacts the public meeting point.
Each group can run independently:

    python tools/robot.py --full --group pistes --mountain 15 --out z1-15
    python tools/robot.py --full --group story --out z1-story
    python tools/robot.py --full --group lifts --group awkward --out z1-travel
    python tools/robot.py --full --group friends --out z1-room
    python tools/robot.py --quick --compare --group pistes --out z1-compare

Use --width, --height and --quality to specify the viewport and graphics preset.
The optional --compare captures a matched menu before and after observation. All
photos come from the running game. Machine speed determines actual elapsed time.
Prefer one runner per machine. For an interrupted long piste pass, add --resume
with the same options and output directory: clean completed pistes are reused
only for the same instrumented build and viewport. Independent reports per
mountain make convenient sharding units. Story/room scenarios always start in
a fresh profile; they are never resumed midway by guessing saved state.

## Reading results

report.json is written after each case or finding. Check **complete**, cases,
status, results, findings and limits together. A stopped run is **not** a clean
pass. Non-zero means a check or observation needs investigation. A screenshot
and a descriptive reproducer (mountain, route, equipment, mode, measured
metres or interaction phase) are saved for the first twelve findings. The
report retains subsequent observations even after that cap. The UI observer
looks for fixed inaccessible/covered controls, excluding inert slides and
offscreen entries in scrollable lists. It is not a visual-layout oracle.
Camera checks use terrain, building collision volumes and people positions;
they cannot prove every decorative mesh is clear. A collision report should
be replayed visually before changing the game.

The normal built shell, CSS, picture assets, renderer and public action handlers
are used. In a temporary test-only JS bundle the observer gains access to the
same live physics, the game's own pilot, real event callbacks, game state and
120 Hz rider. It never changes src/, dist/ or production build options. The
piste robot skis from spawn to finish without moving the skier to the end.
It samples the renderer and overlays while skipping intermediate presentation
frames; **this is a logic/playability test, not a frame-rate measurement**.
The course picker selects the existing course/sport/mode data before invoking
the game's ordinary load and Start actions; not every menu click is replayed.

The story scenarios first complete a job, restore its genuine starting snapshot
in a disposable context, replay to half its measured duration, and check quitting
does not award progress; the legitimate completion snapshot is then restored.
Explicitly marked fixtures cover optional branches if they cannot be visited on
one path. The gondola scenario stages the lower entrance; quick also compresses
the middle of the ride. It does not skip the lower or upper walk. Friend-room
waiting uses a local clock fixture, not real internet latency. No smoke run is
evidence a separately unexecuted full scenario passed.

Fast harness unit tests: python tools/test_robot.py.
