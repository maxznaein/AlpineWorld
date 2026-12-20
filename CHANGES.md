# Real motion: changes

## Part 2: falling and getting up

Files: `src/crash.js` (the fall itself), fall-only lines of `src/rider.js` and
`src/stance.js`, a hook in `src/powder.js`. `src/physics.js` is untouched.
All distances and times below were measured from real 120 Hz ticks.

### 1. What changed and why

Before (measured on main): a 20 km/h hip fall was on the snow in 0.3 s, slid
4.7 m in 1.4 s and was riding again 3.8 s after it went wrong; 40 km/h slid
13 m. Loose skis ran 16 to 35 m off, then jumped to within 6 m when the rider
stopped, and Quick recovery popped them back on the boots.

Now a fall runs in this order (`r.crash.phase`):

`grab -> fall -> [roll] -> slide -> rest -> [strap] -> up -> [walk -> clickin]* -> turn`

1. **grab** (new phase, 0.42 s; 0.3 s off a tree, wall or person): still on
   the feet, arms thrown out, body going the way of the fall. The skis still
   run and still cut tracks.
2. **fall** (0.5 s, was 0.32 s) picked from the cause, as before (`choose()`
   is unchanged), but each kind now looks different:
   - forward at 45 km/h or more: the heels release as the body goes down, head
     first over the tips, one roll over the head, onto the back;
   - forward slower (skis stay on): onto the hands and knees, then the legs
     come round and the rider slides on a hip, skis below;
   - back: a sit-down behind the boots, skis on;
   - side: out onto that hip, body across the slide, skis on;
   - about 70 km/h and up (54 off a jump, 79 into a tree): over and over,
     both skis thrown.
3. **slide**: one drag model for every kind: the body's own friction, a small
   speed-squared term, and after 3.5 s the rider digs in, which stops them on
   any slope. Measured, from the moment it goes wrong to rest:

   | slope (mountain 0) | 20 km/h | 40 km/h |
   |---|---|---|
   | route 5 at 400 m, 1 in 4.7 | 10.7 m, 2.9 s | 33.5 m, 5.0 s |
   | route 1 at 300 m, 1 in 5.3 | 10.9 m, 3.0 s | 37.1 m, 5.5 s |
   | route 4 at 600 m, 1 in 7 | 9.1 m, 2.5 s | 27.5 m, 4.2 s |
   | route 3 at 500 m, 1 in 2.7 | 26.5 m, 5.8 s | 57.7 m, 7.1 s |
   | steepest pitch in the game, 1 in 1.7 | 57 m, 7.2 s | 80 m, 8.1 s |

   So the asked-for 8 to 15 m and 30 to 60 m hold on ordinary pitches; a
   gentle green stops a little short at 40 km/h and a black runs long.
   A 90 km/h tumble rolls for about 2.8 s and goes 80 to 90 m on those first
   two pitches, about 145 m on the steep ones.
4. **Loose skis** are never moved except by sliding. A ski stays on the boot
   through the grab, lets go as the body goes down (a short flight, tail
   kicking up), lands, slides on its brake arms, swings across the fall line
   and stops. It is drawn where the state says from the tick it leaves the
   boot to the tick it is clicked in, with two brake arms on the loose mesh,
   and it scores the snow as it slides (`Tracks.groove`).
5. **rest**: 0.9 s lying still before a press counts (was 0.4 s). Nothing
   happens without the player, as before.
6. **up**, skis on (3.6 s, was 1.35 s): sit up, the skis come round across the
   hill below the hips, a push up off the uphill hand, then **turn** (1.2 s):
   a look up the hill and the tips drop. A tap: 5.8 s from stopping to riding;
   with a control held 3.9 s.
7. **A ski off**: up out of a squat (2.6 s), **walk** to the ski, **clickin**
   (8 s a ski: boot lifted and knocked, toe in with the heel up, heel stamped
   down at 80 %), **turn** (2.6 s, a proper look up the hill). One press sets
   the rider walking by themselves at a quarter pace; holding any control
   hurries every part. Measured from stopping: one ski 30 s left alone, 10 s
   hurried; two skis 36 to 41 s, 12 to 13 s hurried.
8. **Quick recovery** (`o.quickup` / `r.quickup`) is exactly as long as it
   was: 0.75 + 1.35 + 0.5 = 2.6 s, no walk; the skis now slide back to the
   feet during the get-up, they do not jump.
9. **Board**: the same grab and slide (40 km/h: 32 m), poses as before, an
   unhurried get-up (2.2 s, 4.4 s in all; 5.9 s with the strap).

Prompts, sounds (`fall`, `skioff`, `getup`, `clickin`, `prompt`) and the
press-to-get-up rule are unchanged.

### 2. For the Unreal port

Exported names and signatures are all unchanged: `values, choose, begin,
step, slide, skid, pose` in crash.js; `read, feet` in stance.js; `Rider`.

**crash.js `values`** (old -> new; unlisted ones unchanged)

| name | old | new | meaning |
|---|---|---|---|
| `wait` | .4 | .9 | s at rest before a press counts |
| `up` | 1.35 | 3.6 | s to get up with the skis on |
| `click` | .6 | 8 | s to click into one ski |
| `turn` | .5 | 1.2 | s to look up the hill and come round |
| `reach` | 6 | 6 | same number; now "furthest a loose ski comes to rest from the rider" |
| `climb`, `walk` | .95, 1.5 | same | now the hurried pace (a control held) |
| `stroll` | new | .25 | share of that pace when left to walk alone |
| `upLoose` | new | 2.6 | s to the feet with a ski off |
| `upBoard` | new | 2.2 | s for a board |
| `quickUp` | new | 1.35 | s to get up under Quick recovery |
| `turnLoose` | new | 2.6 | s for `turn` after fetching a ski |
| `quickTurn` | new | .5 | s for `turn` under Quick recovery |
| `hurry` | new | [1.6, 4, 2] | speed-up of up, clickin, turn with a control held |
| `grab`, `grabHit` | new | .42, .3 | s of balance grab; off a tree, wall or person |
| `drop` | (.32 fixed) | .5 | s from the feet to the snow |
| `round` | new | 1.1 | s for a forward fall with skis on to come round onto the hip |
| `plough` | (.02 fixed) | .004 | 1/m, drag = plough * v^2 |
| `dig` | new | [3.5, 7.5] | s sliding over which the rider digs in |
| `arrest` | new | 3.2 | m/s2 digging in holds back, over and above the slope |
| `long` | (6 s fixed) | 11 | s sliding after which anything stops |
| `rollOut` | (7 fixed) | 8.5 | m/s below which a tumble stops rolling |
| `rollTime` | (1.8 fixed) | 3.6 | s longest roll |
| `ski` | new | [4.4, 5] | m/s2 a loose ski is held back: on its brakes, and more as they dig in |
| `fetch` | new | 3.5 | m/s a ski slides the last of the way to where it can be reached |

`body` (m/s2 friction by kind): forward 5.2 -> 4.4, back 4.6 -> 4.2, side
4.8 -> 4.3, tumble 4.6 -> 4.3, toe 5 -> 4.5, heel 4.6 -> 4.2.

**crash.js functions**

- `begin(r,side,how)`: starts in phase `'grab'` (was `'fall'`). New state
  fields on `r.crash`: `grab` (s), `slid` (s on the snow), `over` (bool: goes
  over the tips), `done` (s: when that roll ended), `across` (0..1 skis
  brought across the hill), `round` (0..1 round onto the hip), `go` (set
  walking), `span` (s this get-up takes), `look` (-1/1 side the hill is on),
  `quick`, `loose`. Gear entries are made here, as many as before, with new
  fields: `held` (still on the boot), `at` (s into the fall it lets go),
  `luck` (0..1 seeded), `h` (m off the snow), `vy`, `tip`, `flip`, `t` (s on
  the snow), `brake` (0..1 arms dug in), `turn` (-1/1 way it swings),
  `leash` (m), `tx`,`td` (where it will come to rest), `cut` (sliding now).
- `step(...)`: new `grab` case; `fall` lasts `values.drop`; `roll` ends on
  `rollOut`/`rollTime`; `slide` runs the roll over the head (`s.roll` 0 to pi
  at 2.8 + .12 v rad/s) and waits for it before `rest`; `up` uses `s.span`
  and raises `s.across`; `walk` needs one press (`s.go`), then walks alone
  at `stroll`; `clickin` squares up to the ski and steps the boot over it
  (the ski does not move), binding closes at 80 %; `turn` yaws after 40 %.
  A held control multiplies the phase clock by `hurry[i]`; Quick recovery by
  `span/quickUp` and `turn/quickTurn`.
- `slide(r,speed,along,dt)`: in the grab `a = g - (forward or tumble ? 1 :
  2.2) - .004 v^2`. After it `a = g - down*rolling*(body[kind] + plough*v^2)
  - smooth(dig0,dig1,slid)*(arrest + max(0,g)) - (slid > long or age > 20 ? 8
  : 0)`, with `g = 9.81*along/hypot(1,along)`, `down` = 0..1 through the
  fall, `rolling` = 1.5 while rolling.
- `skid(r)`: 0 on foot; eased in through the grab; a forward fall with skis
  on goes to `1.22*side` with `round`; skis go to `1.22*side` with `across`;
  in `turn` it eases back to 0.
- `pose(r,out)`: new outputs `heel` (0..1 toe in, heel up), `look` (rad, head
  turn up the hill), `elbow` (0 hang, 1 point up); `off[i]` is set only for a
  ski that is neither on nor held. New key poses per kind: `reel` (the grab,
  shown at 0.7), `down` (hands and knees), `dive`, `roll`, `rest`, `sit`,
  `push`, plus `afoot` and `squat`. A sliding body is jostled in proportion
  to speed.
- Internal, new or rewritten: `ski()` (a loose ski each tick), `release()`,
  `shift()`, `fallLine()`, `keep()` (now sets `tx,td`, moves nothing),
  `settle()`, `next()`, `up()`. `clear()` is gone (folded into `keep`).
- `choose()` is unchanged.

**rider.js** (fall-only lines; riding maths untouched)

- constructor (~486-489): `this.arms`, one brake-arm geometry; each
  `this.loose[i]` group now has two children: the ski, then the arms.
- `pose()` (~690): `head.rotation.y += fall.look` when set.
- `pose()` (~783): the lying elbow lift is scaled by `fall.elbow`.
- `fallen()` (~821): a loose ski is drawn when `!on && !held`.
- `dispose()` (~877): disposes `this.arms`.

**stance.js**: `read()` line 53 adds `k.heel`; `feet()` lines 168-170: the
stepping boot is `y += .12*stomp + .05*heel`, `rx += .15*stomp - .32*heel`.

**powder.js**: new `Tracks.groove(g,i)` (a strip of the kept ribbon behind a
sliding loose ski, half-width `.07 + .4*|sin(yaw - travel)|` m); `reset()`
clears it; `SnowFX.tick` calls it for `r.crash.gear[0..1]` after
`tracks.update(r)`.

### 3. Tests

Existing test changed, one assertion: `tests/crash.test.js`, "the slide obeys
the slope": a 16 m/s hip slide on Vento route 1 had to stay under 45 m; it is
now under 70 m (it goes 58 m). The old bound cannot hold together with 30 m
or more from 40 km/h on the same slope.

New: `tests/falling.test.js`, 13 tests, about 3 s: the order of phases and
the 0.3 to 0.5 s grab on the feet with arms out; each kind of fall; 8 to 15 m
from 20 km/h and 30 to 60 m from 40 km/h on a blue and a red, slowing
gradually; always stopping on the steepest pitch, on the run; loose skis
never jumping, always drawn once, clicked in where they lie, stopped across
the hill with the brakes down and within reach; poles in the hands
throughout; 4 to 10 s to get up with skis on; the ski-off sequence in order,
25 to 90 s left alone and under half that hurried; Quick recovery still
2.6 s; the board; the groove; determinism.

### 4. What still looks wrong

- Lying poses are held nearly still through the slide: there is only a small
  jostle, no flailing limbs, and no bounce in the tumble.
- A loose ski is kept within 6 m of the rider (`values.reach`, pinned by an
  existing test): one left behind slides on down after the rider. Real skis
  stop sooner and further up the hill, so the walk back is shorter than life.
  That is why one ski takes about 30 s left alone and not 60 to 90.
- A ski caught behind a tree or post slides through it to where it can be
  reached.
- The `skioff` sound still fires when the fall starts (pinned by a test),
  about 0.4 s before the ski is seen to leave.
- Walking with one ski on, the ski foot slides along with each step; the
  knock is a boot lift with the hand lowered, the pole is not aimed at the
  sole.
- The slow forward fall kneels on the skis for half a second before it comes
  round onto the hip.
- The groove is a flat scraped band with a square end, in the ski-track
  texture, not two brake-arm furrows. Walking leaves no boot prints.
- From behind, the skis come to rest up the hill out of view until the walk
  turns the camera round.
- A 58 km/h hip slide goes 58 m on a 1 in 5 pitch, which may be long; a
  20 km/h fall on a black goes 26 m.
- The board keeps its old poses; only the grab, slide and timings are new.
- Other players online are still not shown fallen (unchanged).
