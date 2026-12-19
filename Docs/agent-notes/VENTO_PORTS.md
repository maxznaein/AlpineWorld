# Python ports of the 2.10 game logic (Tools/vento_*.py)

The web game's logic, in plain Python for the Unreal playable: no `import unreal`, standard library only,
Python 3.11 or newer, metres / seconds / radians, the same numbers as the JavaScript. Each file has a module
docstring (what it came from, what was left out as `shortcut:`, the data it takes) and a self-check at the
bottom (`python Tools/vento_<name>.py`). Style follows `Tools/vento_physics.py`. tricks.js and crash.js are
not here: they are being ported separately.

| File | From AlpineWorld 2.10 `src/` | What it is |
|---|---|---|
| `vento_story.py` | saga.js, career.js, lesson.js | Fall Line, One winter at Vento and the ski lessons as state machines, every line of both scripts |
| `vento_lifts.py` | boarding.js, lifts.js, lift-plan.js | timed boarding, the button lift and T-bar, the lift pass, where a run's chairlift stands |
| `vento_park.py` | park.js | park layouts, rails, boxes, pipe, park scoring |
| `vento_jobs.py` | duties.js, work.js, rescue.js, groomer.js | patrol duties, rescue, night grooming (logic, not meshes) |
| `vento_weather.py` | day.js, wind.js, snowpack.js, powder.js, moguls.js | time of day and sky, wind, remembered snow, powder tracks and spray state, mogul fields |
| `vento_boards.py` | boards.js, boards-29.js | leaderboards and records, the same save keys and JSON as the web game |
| `vento_passes.py` | new | Ski Passes that open the mountains (see its docstring) |
| `vento_phone.py` | new | story calls, a music player, who nearby can hear the phone |
| `vento_subtitles.py` | new | subtitles for every story line, built on vento_story.py |

## Checking a port against the JavaScript

`Tools/test_vento_<name>.py` runs the same scenarios in node on the original JavaScript and in Python and
compares the results (to 1e-9). It needs node 20.6+ and the 2.10 `src/`, found by `Tools/vento_jsref.py`:
`ALPINEWORLD_SRC=<web game checkout>`, or `ALPINEWORLD_REF=<commit>`, or the first of origin/main, github/main,
main that holds 2.10 (`git fetch` first). three.js is used if node can find it (a web-game checkout after
`npm ci`, or `NODE_PATH=<that>/node_modules`); without it one jobs check (snowcat geometry) is skipped.

```
python Tools/test_vento_story.py        # each file prints ok / FAIL / SKIP per check
ALPINEWORLD_STRICT=1 python Tools/test_vento_lifts.py   # a skip counts as a failure
```

State of the branch when written: 129 checks, all passing on Python 3.11, 3.12 and 3.13, with and without
three.js (one skip without it). Each file went through two rounds of independent review.

## Things to know
- Exactness: results match the JavaScript to 1e-9, usually to the last bit. Where Python's C library and
  V8 differ in the last digit (atan2, sin, exp) the test allows 1e-9; vento_park.py carries V8's hypot so its
  layouts are bit-equal.
- What was left out (drawing, meshes, shader text, DOM panels) is listed per file in `shortcut:` lines.
- Courses: the ports don't port trails.js. They take a course as a dict of the few fields they read; the
  tests export those fields from `makeCourse` in node.
- Possible bugs in the web game turned up while porting. They were ported as they are, not fixed: for example lifts.js `scan()` adds a numeric string to `climbed`, which resets the
  lift pass on the next load. Another is work.js `resumeWork` restoring a grooming job's cover but not the
  cells it already passed. A third is boards.js `dateText` accepting month 00 or 13.
