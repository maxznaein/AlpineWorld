# Real motion: changes

## Part 2: falling and getting up

Files: `src/crash.js` (the fall itself); fall-only lines of `src/rider.js`
and `src/stance.js`; small hooks in `src/powder.js`, `src/physics.js`,
`src/solids.js`, `src/audio-mix.js`, `src/main.js`. All distances and times
below were measured from real 120 Hz ticks.

### 1. What changed and why

Before (measured on main): a 20 km/h hip fall was on the snow in 0.3 s, slid
4.7 m in 1.4 s and was riding again 3.8 s after it went wrong; 40 km/h slid
13 m. Loose skis ran 16 to 35 m off, then jumped to within 6 m when the rider
stopped, and Quick recovery popped them back on the boots.

Now a fall runs in this order (`r.crash.phase`):

`grab -> fall -> [roll] -> slide -> rest -> [strap] -> up -> [walk -> clickin]* -> turn`

1. **grab** (new phase, 0.42 s; 0.3 s off a tree, wall or person): still on
   the feet, arms thrown out, body going the way of the fall. The skis still
   run and still cut tracks. The "Down" message and the thump of the body now
   come when the body goes down (new event `down`), not at the start of the
   grab; the binding knock comes when the first ski lets go.
2. **fall** (0.5 s, was 0.32 s) picked from the cause, as before (`choose()`
   is unchanged), but each kind now looks different:
   - forward at 45 km/h or more: the heels release as the body goes down, head
     first over the tips, one roll over the head, onto the back; a ski that
     stays on is turned out level behind the other heel, not stood in the snow;
   - forward slower (skis stay on): crumples forward over the ski fronts, hip
     to one side, then the legs come round and the rider slides on that hip;
   - back: a sit-down behind the boots, skis on;
   - side: out onto that hip, body across the slide, skis on;
   - about 70 km/h and up (54 off a jump, 79 into a tree): over and over,
     both skis thrown. The roll slows as it goes and is handed to the slide
     with a part-turn left, which eases out onto the back (no whip, no snap).
3. **slide**: one drag model for every kind: the body's own friction, a small
   speed-squared term, and after 3.5 s the rider digs in (and props up onto
   an elbow), which stops them on any slope. Measured, from the moment it
   goes wrong to rest:

   | slope (mountain 0) | 20 km/h | 40 km/h |
   |---|---|---|
   | route 5 at 400 m, 1 in 4.7 | 10.9 m, 3.0 s | 32.9 m, 5.0 s |
   | route 1 at 300 m, 1 in 5.2 | 11.2 m, 3.1 s | 37.6 m, 5.5 s |
   | steepest pitch in the game, 1 in 1.7 | 59 m, 7.2 s | 73 m, 6.9 s |

   So the asked-for 8 to 15 m and 30 to 60 m hold on ordinary pitches; a
   black runs long. A 90 km/h tumble rolls for about 1.9 s and goes 80 to
   90 m on those first two pitches.
4. **Loose skis** have their own physics and nothing else ever moves them
   (round 1 kept them on a 6 m leash behind the rider; that is gone). A ski
   stays on the boot through the grab, lets go from where the boot is (in the
   air too) with most of the rider's speed and a kick up, flies, lands,
   slides on its brake arms bending round to the fall line, the arms dig in
   (more as it slows, fully after a few seconds), one arm catches, it swings
   across the hill and stops. A trunk or anything solid turns it aside or
   stops it; off the side of the run deep snow stops it; a side net lets it
   out only on the run's side. It is drawn where the state says from the tick
   it leaves the boot to the tick it is clicked in, with two brake arms on the
   loose mesh, and scores the snow as it slides (`Tracks.groove`). Measured
   over about 1000 mixed falls at 47 to 108 km/h: a ski stops 0.3 to 1.5 s
   before or after the rider and lies a median 11 m from them (9 in 10 within
   28 m, 1 in 100 beyond 55 m), about three in four up the hill.
5. **rest**: 0.9 s lying still before a press counts (was 0.4 s). Nothing
   happens without the player, as before.
6. **up**, skis on (3.6 s, was 1.35 s): sit up, the skis come round across the
   hill below the hips, a push up off the uphill hand, then **turn** (1.2 s):
   a look up the hill and the tips drop; the skis come round with the clock
   so nothing snaps at the push-off. A tap: 5.8 s from stopping to riding;
   with a control held 3.9 s.
7. **A ski off**: up out of a squat (3 s), **walk** to the nearest ski (to the
   spot where the boot is over its binding, squaring up alongside it over the
   last steps, round trunks and walls, under nets), **clickin** (9 s a ski:
   boot lifted and knocked, toe in with the heel up, heel stamped down at
   80 %), **turn** (2.6 s, a proper look up the hill). One press sets the
   rider walking by themselves at 0.42 of the hurried pace (0.63 m/s across,
   0.4 m/s up the hill); holding any control hurries every part, and the
   walking pace then goes up with the distance so that the walking is over in
   about 8 s however far the skis lie. Measured from stopping on five pitches
   at 58 to 90 km/h: one ski 27 to 68 s left alone, 12 to 15 s hurried; two
   skis 33 to 90 s, 13 to 18 s hurried (25 s in the worst of the 1000).
8. **Quick recovery** (`o.quickup` / `r.quickup`) is exactly as long as it
   was: 0.75 + 1.35 + 0.5 = 2.6 s, no walk; each ski slides back to its own
   boot, pointing the way the boot does, during the get-up.
9. **Board**: the same grab and slide (40 km/h: 31 m), poses as before, an
   unhurried get-up (2.2 s, 4.4 s in all; 5.9 s with the strap).

### 2. For the Unreal port

Exported names and signatures are all unchanged: `values, choose, begin,
step, slide, skid, pose` in crash.js; `read, feet` in stance.js; `Rider`.
`choose()` is unchanged. Old = main before this branch.

**crash.js `values`** (old -> new; unlisted ones unchanged)

| name | old | new | meaning |
|---|---|---|---|
| `reach` | 6 | 30 | m; was a leash, now only describes how near a ski is tuned to stop (not enforced) |
| `walk`, `climb` | 1.5, .95 | same | m/s; now the hurried pace (a control held) |
| `stroll` | new | .42 | share of that pace when left to walk alone |
| `dash` | new | 8 | s; hurrying, pace x max(1, way/(climb*dash)), way = m to the nearest ski plus on to the other |
| `stride` | new | 5.2 | rad of step cycle per m walked |
| `wait` | .4 | .9 | s at rest before a press counts |
| `up` | 1.35 | 3.6 | s to get up with the skis on |
| `upLoose` | new | 3 | s to the feet with a ski off |
| `upBoard` | new | 2.2 | s for a board |
| `quickUp` | new | 1.35 | s to get up under Quick recovery |
| `click` | .6 | 9 | s to click into one ski |
| `turn` | .5 | 1.2 | s to look up the hill and come round |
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
| `rollOut` | (7 fixed) | 8.5 | m/s: about this slow a tumble stops rolling |
| `rollTime` | (1.8 fixed) | 3.6 | s: about the longest roll |
| `flop` | new | [1, 2.2] | rad of roll left when it is handed to the slide |
| `ski` | new | [4.3, 3] | m/s2 a loose ski is held back: on its brakes, and more as they dig in |
| `skiDig` | new | [2.4, 6] | s on the snow over which the brake arms dig right in |

`body` (m/s2 friction by kind): forward 5.2 -> 4.4, back 4.6 -> 4.2, side
4.8 -> 4.3, tumble 4.6 -> 4.3, toe 5 -> 4.5, heel 4.6 -> 4.2.

**crash.js functions**

- `begin(r,side,how)`: starts in phase `'grab'` (was `'fall'`). New fields on
  `r.crash`: `grab` (s), `slid` (s on the snow), `over` (bool: over the tips),
  `done` (s: when that roll ended), `across` (0..1 skis brought across),
  `round` (0..1 onto the hip), `go` (set walking), `span` (s this get-up
  takes), `look` (-1/1), `quick`, `spin` (rad/s of the tumble), `from`, `arc`
  (rad), `coast` (s) (the last part-turn), `foot` (has stood beside a ski),
  `step` (0..1 stepping), `near` (m), `stall` (s), `detour` (s), `tries`,
  `rush` (pace factor when hurrying), `aside` (rad, heading of a detour),
  `nx`,`nd` (unit way out of what the walker last met). Gear entries (as many
  as before) gain: `held` (still on the boot), `at` (s into the fall it lets
  go: `grab + i*.1`, tumble `grab + .05 + i*(.12 + .2*luck)`), `luck` (0..1
  seeded), `h` (m off the snow), `vy` (m/s, in the world), `tip`, `flip`, `t`
  (s on the snow), `brake` (0..1 arms dug in), `turn` (-1/1 way it swings),
  `cut` (sliding now), `set` (0..1 rocked round after stopping).
- `step(...)`: `grab` ends with `emit('down',kind)`; `fall` lasts `drop`;
  `roll`: `spin = min(11, 2 + .55 v) * (1 - .4*smooth(0,1.6,t))`, handed over
  when (`v < rollOut + 4.5` or `t > rollTime - 1.2`) and the turn left to the
  rest angle is inside `flop` (or late: `v < rollOut - 4.5`, `t > rollTime +
  .8`); `slide` then eases that last part-turn with a cubic from the current
  spin over `coast = clamp(2*left/spin, .3, 1.6)` s; a fall over the tips
  rolls `s.roll` 0 to pi at 2.8 + .12 v rad/s; `rest` waits for both; `up`
  uses `s.span` and raises `s.across`; `walk` needs one press (`s.go`), then
  walks alone at `stroll`, arriving within .32 m; `clickin` squares up, steps
  the boot over the ski (after half way a ski the boot cannot reach is drawn
  in under it at .6 m/s), binding closes at 80 %; `turn` yaws after 40 % and
  sets `r.skid = skid(r)` every tick. A held control multiplies the phase
  clock by `hurry[i]`; Quick recovery by `span/quickUp`, `turn/quickTurn`.
- Walking: heading turns at most 5 rad/s (x pace factor); pace = `mix(walk,
  climb, smooth(0,.35,grade))`; held up for 1.2 s it goes along what it met
  (tangent of `nx,nd`, the way that suits the ski first, then the other) for
  `(2 + .3*tries)/pace factor` s; after 10 tries the ski is slid to the rider
  (not seen in 1000 falls). `round()` pushes the walker out of trunks (r + .4)
  and solids (person + .1) except nets and poles.
- `ski(g,s,r,c,dt)` (internal, one loose ski a tick). Held: at the boot
  (`r.x + cos(yaw+skid)*side*.19`, `r.d - sin(..)*side*.19`). `release()`:
  `dir = yaw + side*(.03 + .08*luck)`, `v = speed*(.9 + .1*luck)`, `h` = boot
  height off the snow, kick 1 + .8*luck (tumble 2.2 + 2*luck) m/s, `vy` =
  slope rate under it + kick on the snow, rider's `vy` + .3*kick in the air.
  Air: gravity, height kept in the world, lands at `v * .95` (tumble .7 +
  .2*luck). Snow: `dig = max(1 - smooth(1,4,v), smooth(skiDig0,skiDig1,t))`;
  `v += (pull - (ski0 + plough*v^2)*(.82 + .4*luck) - dig*(ski1 + max(0,pull))
  - deep)*dt` with `deep = clamp((|x - mid| - half)/1.5)*(6 + .6 v)`; `dir`
  eases to the fall line at 2/s; yaw eases to fall line +- pi/2 at `6*dig`/s.
  `fend()`: pushed out of trunks (r + .7) and firm solids (person + .35) by at
  most its own step, heading turned along the face, speed `*= sqrt(1 - hit^2)
  * (1 - .3*hit)`, zero when square on; side nets push only towards the run.
  `shift()`: `d` in [1, length - 4], side limit half + 2.4 m (drawn in
  gradually if let go further out). Stopped: rocks round for .5 s, then
  nothing.
- `slide(r,speed,along,dt)`: in the grab `a = g - (forward or tumble ? 1 :
  2.2) - .004 v^2`. After it `a = g - down*rolling*(body[kind] + plough*v^2)
  - smooth(dig0,dig1,slid)*(arrest + max(0,g)) - (slid > long or age > 20 ? 8
  : 0)`, `g = 9.81*along/hypot(1,along)`, `rolling` = 1.5 while rolling.
- `skid(r)`: 0 on foot; eased in through the grab; a forward fall with skis
  on goes to `1.22*side` with `round`; skis go to `1.22*side` with `across`;
  in `turn` back to 0 by `smooth(.4,.9,t/turn)` (board `smooth(0,.6,..)`).
- `pose(r,out)`: new outputs `heel` (0..1 toe in, heel up), `look` (rad, head
  turn up the hill), `elbow` (0 hang, 1 point up), `step` (0..1 stepping
  gait), `splay` (-1..1: which kept ski is turned out, and how far);
  `off[i]` is set only for a ski that is neither on nor held. Key poses per
  kind: `reel` (the grab), `down`, `dive`, `roll`, `rest`, `sit`, `push`,
  plus `afoot` and `squat`; a sliding body props up while digging in and is
  jostled in proportion to speed.
- Removed since main or round 1: `clear`, `keep`, `settle`, `into`, the gear
  fields `leash`, `tx`, `td`, the state field `loose`, `values.fetch`.

**Neighbour files**

- rider.js (fall-only; unchanged this round): constructor ~488 `this.arms`
  (brake arms) as a second child of each `this.loose[i]`; `pose()` ~690 head
  turn `fall.look`; ~782 elbow lift scaled by `fall.elbow`; `fallen()` ~821
  a loose ski is drawn when `!on && !held`; `dispose()` ~877.
- stance.js: `read()` adds `k.step`, `k.heel`, `k.splay`; `feet()` 167: the
  walking feet lift and swing with `k.step` (z swing .3 m, was .2 with
  `k.walk`); 172: stepping in, `y += .12*stomp + .05*heel`, `rx += .15*stomp
  - .32*heel`; 175: kept ski `ry -= side*pi/2*|splay|`, `z += .24*|splay|`,
  `x += side*.05*|splay|`.
- physics.js `tick()`: no trick-grab reach while `r.crash` (one condition).
- solids.js `hitSolids()`: a rider in phase `walk` is not held by a net.
- audio-mix.js `shots()`: `fall` with a crash under way is only an edge
  scrape; the body thumps come on `down` (+.3 s); `skioff` waits for
  `gear[0].at`.
- main.js `event()`: the "Down" message shows on `down`.
- powder.js: `Tracks.groove(g,i)`, called from `SnowFX.tick` for each loose
  ski (round 1, unchanged).
- New event name: `down` (after `fall`, when the grab ends). `fall` still
  fires at the start, as existing tests expect.

### 3. Tests

Existing test changed, one assertion: `tests/crash.test.js`, "the slide obeys
the slope": a 16 m/s hip slide on Vento route 1 had to stay under 45 m; it is
now under 70 m (it goes 58 m). The old bound cannot hold together with 30 m
or more from 40 km/h on the same slope. Nothing else was edited; the
`tests/recover.test.js` limit of 15 s on foot when hurrying is met by
`values.dash`.

New: `tests/falling.test.js`, 25 tests, about 5 s. Order of phases and the
grab; when the message and the thumps come; each kind of fall; slide lengths
and gradual slowing; stopping on the steepest pitch; a ski leaves from the
boot (on the snow and in the air, where it flies beside the rider), never
jumps, is drawn once, stops by itself across the hill with the brakes down
and is never moved after; among trees, props and nets nothing jumps or ends
inside anything; a ski let go hard against a side net stays on the run side;
on foot round a tree, along a wall, under a net; a ski out of reach is drawn
in under the boot; the kept ski never stands in the snow; no trick grab in a
fall; a tumble rolls out without a jerk; nothing snaps setting off; poles in
the hands; 4 to 10 s to get up; the ski-off sequence, 27 to 90 s left alone
and hurried within `dash`; Quick recovery 2.6 s; the board; the groove;
determinism.

### 4. What still looks wrong

- Hurrying to a far ski is a fast-forward: the pace factor goes up to 4 or 5
  for skis 30 to 40 m off (4 m/s up the hill on foot, legs a blur). Left
  alone the walk is real time.
- In about 1 fall in 100 at 75 km/h and over, a ski ends 50 to 115 m from
  the rider (thrown in the air off a drop, or the rider slid on much
  further). Left alone that walk takes minutes; nothing shortens it but
  holding a control.
- The rider walks with the other ski still on one foot (it slides along),
  and walks through their own second ski if it lies in the way.
- A rider on foot passes through a net as if ducking under it; there is no
  ducking pose. A ski on the far side of a side net is drawn back under it.
- If no way round is found after ten tries the ski slides to the rider.
- Lying poses are mostly held through the slide: a small jostle and a prop
  up onto the elbow, no bounce in the tumble, limbs do not trail.
- Slide lengths on steep pitches are long (20 km/h on the steepest: 59 m)
  and a 60 km/h side fall slides but never tumbles (`choose()` unchanged).
- The knock is a boot lift with the hand lowered; the pole is not aimed at
  the sole. Walking leaves no boot prints.
- The groove is a flat scraped band with a square end, not two brake-arm
  furrows. The brake arms cost two extra draw calls while a ski is loose.
- At the start of `turn` under Quick recovery or with a control held, hands
  and ski tips still move fast (16 to 20 m/s for a frame or two).
- The body thumps now come 0.7 s after the fall starts (0.3 s after the
  body starts down), scripted story falls included; tune by ear.
- The board keeps its old poses; only the grab, slide and timings are new.
- Other players online are still not shown fallen (unchanged).
