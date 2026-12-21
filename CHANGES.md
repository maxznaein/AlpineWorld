# Real motion: changes

## Part 2: falling and getting up

Files: `src/crash.js` (the fall itself); fall-only lines of `src/rider.js`
and `src/stance.js`; small hooks in `src/powder.js`, `src/physics.js`,
`src/solids.js`, `src/audio-mix.js`, `src/main.js`, and one line of
`src/camera.js`. All distances and times
below were measured from real 120 Hz ticks. Round 3 (after two reviews: a
ski instructor's eye and a code review) is marked **R3** where it changed
something the earlier rounds did.

### 1. What changed and why

Before (measured on main): a 20 km/h hip fall was on the snow in 0.3 s, slid
4.7 m in 1.4 s and was riding again 3.8 s after it went wrong; 40 km/h slid
13 m. Loose skis ran 16 to 35 m off, then jumped to within 6 m when the rider
stopped, and Quick recovery popped them back on the boots.

Now a fall runs in this order (`r.crash.phase`):

`grab -> fall -> [roll] -> slide -> rest -> [strap] -> up -> [walk -> clickin]* -> turn`

1. **grab** (new phase, 0.42 s; 0.3 s off a tree, wall or person): still on
   the feet, arms thrown out, body going the way of the fall. The skis still
   run and still cut tracks. **R3**: the stagger that throws the arms out
   comes on over the first tenth of a second (`s.sway`); it used to be
   switched full on with the fall, so the hands jumped up to half a metre in
   one frame (42 to 58 m/s; now 4.4 m/s at most). The "Down" message and the thump of the body now
   come when the body goes down (new event `down`), not at the start of the
   grab; the binding knock comes when the first ski lets go.
2. **fall** (0.5 s, was 0.32 s) picked from the cause, as before (`choose()`
   is unchanged), but each kind now looks different:
   - forward at 45 km/h or more: the heels release as the body goes down, head
     first over the tips, one roll over the head, onto the back; a ski that
     stays on is turned out level behind the other heel, not stood in the snow;
   - forward slower (skis stay on): crumples forward over the ski fronts, hip
     to one side, and slides on that hip. **R3**: the legs start round as the
     body goes (they waited for the slide), so the rider lands on the hands
     beside the skis, 0.35 rad round already, and not kneeling on them;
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
   | Suncrest (green), 13 % | 7.6 to 8.4 m, 2.2 s | 24 to 25 m, 3.8 s |
   | Lariceto (blue), 21 % | 10.6 to 11.7 m, 3.0 s | 31 to 33 m, 5.0 s |
   | Falcon Ridge (red), 18 to 24 % | 10.8 to 12.0 m, 3.1 s | 33 to 35 m, 5.2 s |
   | La Rocca (black), 31 % | 12.6 to 13.9 m, 3.5 s | 31 to 34 m, 5.1 s |
   | Canalone (black), 37 to 44 % | 14.5 to 16.2 m, 4.0 s | 39 to 41 m, 5.8 s |
   | steepest pitch in the game, 60 % | 23 to 26 m, 5.3 s | 48 to 52 m, 6.1 s |

   (The range is over the three kinds of fall.) **R3**: on a steep pitch the
   rider now fights the slide from the first (`values.steep`: 0.7 of the
   slope's pull over 2 m/s2 is held back); before that Canalone gave 24 to
   27 m from 20 km/h and the steepest pitch 59 m. So 8 to 15 m and 30 to
   60 m hold on everything up to a steep black. An 80 km/h tumble rolls for
   about 1.9 s and goes 56 to 79 m on these pitches.
4. **Loose skis** have their own physics (round 1 kept them on a 6 m leash
   behind the rider; that is gone). A ski stays on the boot through the grab,
   lets go from where the boot is (in the air too) with a kick up, flies,
   lands, slides on its brake arms bending round to the fall line, the arms
   dig in (more as it slows, fully after a few seconds), one arm catches, it
   swings across the hill and stops. A trunk or anything solid turns it aside
   or stops it; off the side of the run deep snow stops it; a side net lets
   it out only on the run's side. It is drawn where the state says from the
   tick it leaves the boot to the tick it is clicked in, with two brake arms
   on the loose mesh, and scores the snow as it slides (`Tracks.groove`).
   **R3**, because in round 2 a ski rode along under the sliding body for
   more than 0.2 s in 37 % of falls at 46 to 110 km/h (it left along the
   rider's own line at the rider's own speed and was held back less than
   the body): it now leaves out to its own side at 1.7 to 3.3 m/s
   (`values.aside`; a tumble flings it back as well, `values.fling`), loses
   speed where it lands (`values.land`), is held back harder than a body
   from the first (`values.ski` 5 m/s2, was 4.3), so it drops behind and is
   left up the hill; and a body in the snow turns it aside as a trunk does
   (`shun()`: no part of the ski within 0.45 m of the line the body lies
   along). Nothing pushes a ski further off the side of the run than the
   rider can walk (`inside()`). Measured over 806 falls at 44 to 150 km/h:
   under the body for more than 0.2 s in one (0.21 s); 2.2 m out to
   the side 0.7 s after letting go (median); the ski slides 0.7 of what the
   body does and stops 1.9 s before the rider (1.3 to 3.3 s); 98 % end up
   the hill from the rider, a median 22 m away (9 in 10 within 36 m). By
   speed the furthest ski lies a median 21 m off at 47 to 75 km/h, 29 m at
   75 to 108, 41 m at 108 to 150 (worst seen 37, 59 and 114 m).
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
   rider walking by themselves; holding any control hurries every part.
   **R3**: the skis now lie 20 to 40 m up the hill, so the pace is set by
   the distance both ways: left alone the walking takes about 40 s
   (`values.amble`; 0.4 m/s up the hill for a ski close by, 0.6 to 1.3 m/s
   for one 20 to 40 m off, never more than 2.5 times the hurried base
   pace), hurrying about 8 s (`values.dash`, never more than 5 times,
   `values.pace`; round 2 had no limit). On foot the
   rider turns at 3.2 rad/s at most, 2 rad/s with a ski on (`values.pivot`;
   it was 5 times the pace factor, up to 15 rad/s, and the ski whipped
   round with it). A boot with its ski on slides it along flat (it was
   lifted and tipped like a bare boot, and the tail went through the snow),
   and stood in a hollow the boot comes up so the ski bridges it
   (`bridge()`, `s.rise`). Measured from stopping, 586 falls at 45 to
   150 km/h: left alone after one press a median 52 to 62 s, one ski 27 to
   63 s, two skis 50 to 69 s; with a control held 11 to 23 s (up to 30 s
   over 108 km/h). Outside 30 to 90 s in the 586: two falls with the ski a
   few steps away took 24 and 28 s, and one at 149 km/h with the skis
   110 m off took 90.5 s (42 s hurried).
8. **Quick recovery** (`o.quickup` / `r.quickup`) is exactly as long as it
   was: 0.75 + 1.35 + 0.5 = 2.6 s, no walk; each ski slides back to its own
   boot, pointing the way the boot does, during the get-up. **R3**: with the
   skis left 20 to 40 m up the hill that slide back was a dash (median
   9 m/s, 51 m/s at worst), so under Quick recovery a loose ski now follows
   the rider down as they slide (`gear.tied`, `values.follow` 2.2 m behind)
   and has only the last couple of metres to come: median 2 m/s, 8 m/s at
   worst.
9. **Board**: the same grab and slide (40 km/h: 31 m), poses as before, an
   unhurried get-up (2.2 s, 4.4 s in all; 5.9 s with the strap). **R3**: in
   a board tumble the hands are held round the knees (they were at the
   chest, which folded the arms shut and made the elbows flip from side to
   side at 9 to 11 m/s; now 4 m/s).
10. **The groove** a loose ski leaves (**R3**) is two narrow furrows, one
    for each brake arm, 9 cm wide and up to 15 cm apart, drawn dark; the
    flat band of round 2 did not show on a piste.
11. **Halfpipe** (**R3**, a case the game cannot reach today but a port
    might): a fall begun on the pipe's wall comes round to slide down the
    pipe; left running up the wall through the grab the rider was thrown
    45 m into the air.

### 2. For the Unreal port

Exported names and signatures are all unchanged: `values, choose, begin,
step, slide, skid, pose` in crash.js; `read, feet` in stance.js; `Rider`.
`choose()` is unchanged. Old = main before this branch.

**crash.js `values`** (old -> new; unlisted ones unchanged)

| name | old | new | meaning |
|---|---|---|---|
| `reach` | 6 | 30 | m; was a leash, now only describes about how near most skis stop (not enforced; 1 in 5 lies further) |
| `walk`, `climb` | 1.5, .95 | same | m/s; now the hurried pace (a control held) |
| `stroll` | new | .42 | share of that pace when left to walk alone |
| `dash` | new | 8 | s; hurrying, pace x `rush` = clamp(way/(climb*dash), 1, pace[1]), way = m to the nearest ski plus on to the other |
| `amble` | new (R3) | 40 | s; left alone, pace x `amble` = clamp(way/(climb*amble), stroll, pace[0]) |
| `pace` | new (R3) | [2.5, 5] | the most the pace factor goes up to: left alone, hurrying |
| `pivot` | new (R3) | [3.2, 2] | rad/s the heading turns at most on foot: boots alone, with a ski on |
| `stride` | (4.4 fixed, pace floored at .4) | 5.2 | rad of step cycle per m walked; R3: divided by 1 + .25*max(0, pace factor - 1) |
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
| `ski` | (7.5 flat) | [5, 3] | m/s2 a loose ski is held back: on its brakes, and more as they dig in (round 2: [4.3, 3]) |
| `skiDig` | new | [2, 5] | s on the snow over which the brake arms dig right in (round 2: [2.4, 6]) |
| `steep` | new (R3) | [2, .7] | m/s2, share: of the slope's pull over the first, a body on the snow holds back the second |
| `aside` | new (R3) | [1.7, 1.6, 2.2, 1.8] | m/s a ski leaves to its side: a + b*luck; thrown in a tumble c + d*luck |
| `fling` | new (R3) | [.9, .1, .6, .2] | share of the rider's speed it leaves with: a + b*luck; thrown c + d*luck |
| `land` | new (R3) | [.8, .12] | share of its speed it keeps landing: a + b*luck |
| `shun` | new (R3) | .45 | m every part of a loose ski is kept off the line a body in the snow lies along |
| `follow` | new (R3) | 2.2 | m behind the rider a loose ski follows under Quick recovery |
| `sway` | new (R3) | 9 | 1/s the stagger of the grab comes on at |

`body` (m/s2 friction by kind): forward 5.2 -> 4.4, back 4.6 -> 4.2, side
4.8 -> 4.3, tumble 4.6 -> 4.3, toe 5 -> 4.5, heel 4.6 -> 4.2.

Fixed numbers inside functions that changed from main (the code review
found these missing from this table):

| where | main | now |
|---|---|---|
| `slide()`: friction while rolling | body x .6 | body x 1.5 (`rolling`) |
| `slide()`: early dig-in | `- 2.6*smooth(0,1.6,age)` from the first tick | removed; `dig`, `arrest` after 3.5 s instead |
| `slide()`: speed-squared drag | .02 v^2 | `plough` .004 v^2 |
| `slide()`: forced stop | age > 6 s: 8 m/s2 | slid > `long` (11 s) or age > 20 s: 8 m/s2 |
| loose ski: drag | 7.5 m/s2 flat, in a straight line | `ski`, `skiDig`, `plough`, the slope's pull, deep snow off the run |
| loose ski: speed it leaves with | first .15 to .45, second .55 to .9 of the rider's | `fling`: .9 to 1; thrown .6 to .8 |
| loose ski: way it leaves | `yaw + (luck - .5)*.9` | `yaw + out*asin(min(.6, aside/max(v,3)))`, `out` = its own side |
| walk: turn rate | heading set straight at the ski | `min(5 x pace factor, pivot)` rad/s |
| walk: arrived | within .32 m, or after walking 3*reach + 6 m | within .32 m |
| `pose()`: how far into the fall pose the grab goes | (no grab) | `reeling` = .7, then to 1 over 60 % of `drop` |
| `pose()`: propped on an elbow while digging in | none | `prop`: .32 of the way to `sit`, over `dig[0]` - 1 to `dig[0]` + 1.5 s |
| `pose()`: jostle of a sliding body | none | x `clamp(v/9)` (board x .5): torso .09 rad, head .12 rad, hands .14 m, knee .2 rad at 8.3 rad/s; landing: hands .2 m, knee .12, gone in 1.4 s |
| `pose()`: key poses | `key()` tables per kind, built every call | the same tables in `make()`, built once per kind, side and number of skis (`keys()`); R3 changed one: board tumble `roll` hands [.25,.55,+-.25] -> [.42,.38,+-.3] |

**crash.js functions**

- `begin(r,side,how)`: starts in phase `'grab'` (was `'fall'`). New fields on
  `r.crash`: `grab` (s), `slid` (s on the snow), `over` (bool: over the tips),
  `done` (s: when that roll ended), `across` (0..1 skis brought across),
  `round` (0..1 onto the hip), `go` (set walking), `span` (s this get-up
  takes), `look` (-1/1), `quick`, `spin` (rad/s of the tumble), `from`, `arc`
  (rad), `coast` (s) (the last part-turn), `foot` (has stood beside a ski),
  `step` (0..1 stepping), `near` (m), `stall` (s), `detour` (s), `tries`,
  `rush` (pace factor when hurrying), `aside` (rad, heading of a detour),
  `nx`,`nd` (unit way out of what the walker last met); R3: `amble` (pace
  factor left alone), `sway` (0..1 stagger shown, starts at `r.wobble`
  before the fall, 0 for a scripted fall), `pipe` (began on the halfpipe
  wall), `rise` ([left, right] m each boot is lifted on foot). Gear entries
  gain in R3: `tied` (Quick recovery: follows the rider), `clear` (has got
  clear of the body once), `out` (-1/1 the side it leaves to). Gear entries (as many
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
- R3 in `step()`: every tick `s.sway += (r.wobble - s.sway)*clamp(dt*sway)`
  and `bridge()`; `s.round` (a forward fall with skis on coming round)
  advances from the `fall` phase on, not only in `slide`; in `grab` a fall
  with `s.pipe` turns `r.yaw` to the run's heading at 8 rad/s.
- Walking: pace = `mix(walk, climb, smooth(0,.35,grade)) x hurry`, `hurry` =
  `s.rush` with a control held or Quick recovery, else `s.amble` (both set
  once, from the way to walk, see `dash`, `amble`, `pace`); the heading
  turns at most `min(5*hurry, pivot[skis off < 2 ? 1 : 0])` rad/s (in
  `clickin` `min(3*rate, pivot)`); held up for `1.2/max(1,hurry)` s while
  faced within .8 rad of the way (turning round does not count) it goes
  along what it met (tangent of `nx,nd`, the way that suits the ski first,
  then the other) for `(2 + .3*tries)/hurry` s, and each hold-up raises
  `rush` and `amble` x 1.5 up to their limits; after 10 tries the ski is
  slid to the rider (not seen in 1000 falls). `round()` pushes the walker out of trunks (r + .4)
  and solids (person + .1) except nets and poles.
- `ski(g,s,r,c,dt)` (internal, one loose ski a tick). Held: at the boot
  (`r.x + cos(yaw+skid)*side*.19`, `r.d - sin(..)*side*.19`). `release()`
  (R3): `v = speed*(fling0 + fling1*luck)` (tumble `fling2 + fling3*luck`);
  `out` = its own side, or toward the run when the rider is within 2 m of
  the run's side and that side is the outer one; `dir = yaw + out*asin(min(
  .6, (aside0 + aside1*luck)/max(v,3)))` (tumble `aside2`, `aside3`);
  `tied = quick`; `h` = boot height off the snow, kick 1 + .8*luck (tumble
  2.2 + 2*luck) m/s, `vy` = slope rate under it + kick on the snow, rider's
  `vy` + .3*kick in the air. Air: gravity, height kept in the world, lands
  at `v*(land0 + land1*luck)`. Snow: `dig = max(1 - smooth(1,4,v),
  smooth(skiDig0,skiDig1,t))`; `v += (pull - (ski0 + plough*v^2)*(.9 +
  .3*luck) - dig*(ski1 + max(0,pull)) - deep)*dt` with `deep = clamp((|x -
  mid| - half)/1.5)*(6 + .6 v)`; `dir` eases to the fall line at `.5 +
  G/max(1.5,v) + 2*dig` per s, G = 9.81*k/hypot(1,k) for a slope k (`grade()`
  leaves the fall line and G in `lineA`, `lineG`); yaw eases to fall line
  +- pi/2 at `6*dig`/s. Then `fend(g, c, max(.02, v*dt) + shun(...))` and
  `inside()`.
  `shun(g,s,r,c,dt)` (R3): the body's line is +-.85 m along `yaw + skid`
  from the rider, the ski's +-.92 m along its yaw; `near` = least distance
  from the ski's middle and ends to the body's line and from the body's ends
  to the ski's. If `near >= shun`: `clear = true`, nothing. Else the ski
  moves by at most `most = (clear ? 1 + max(r.speed, v) : 2)*dt`: half of
  it sideways of the body, to the side it is on (`out` until it has been
  clear once), and out along the shortest way by `min(shun - near, most)`
  when that way does not point back across the body; through `shift()`;
  once clear it loses speed `v *= 1 - clamp(5*dt)`. Only while the rider is
  in grab, fall, roll or slide, or the ski is still moving in rest, strap
  or up; not for a ski more than .6 m off the snow. A stopped ski a sliding
  body reaches is moved the same way.
  `inside(g,c,x0,d0)` (R3): after any push, `|x - mid| <= max(half + 2.4,
  where it was)`.
  Quick recovery (R3, `tied`): `lag = max(0, distance to its boot -
  follow)`; while the boot is ahead of it down the rider's heading and
  `lag > 0`, `v = max(v, min(43, r.speed + min(6, 2*lag)))`, `dir` eases to
  the boot at 4/s, `brake <= .5`; when the ski is the one ahead, `v -=
  9*dt`. In `up` it slides the rest of the way to the boot as before.
  `fend()`: pushed out of trunks (r + .7) and firm solids (person + .35) by at
  most its own step, heading turned along the face, speed `*= sqrt(1 - hit^2)
  * (1 - .3*hit)`, zero when square on; side nets push only towards the run.
  `shift()`: `d` in [1, length - 4], side limit half + 2.4 m (drawn in
  gradually if let go further out). Stopped: rocks round for .5 s, then
  nothing.
- `slide(r,speed,along,dt)`: in the grab `a = g - (forward or tumble ? 1 :
  2.2) - .004 v^2`. After it (R3 adds `held`) `held = down*steep1*max(0, g
  - steep0)`, `a = g - held - down*rolling*(body[kind] + plough*v^2) -
  smooth(dig0,dig1,slid)*(arrest + max(0, g - held)) - (slid > long or age
  > 20 ? 8 : 0)`, `g = 9.81*along/hypot(1,along)`, `down` = 0..1 through the
  fall phase, `rolling` = 1.5 while rolling.
- `bridge(s,r,c,dt)` (R3, internal): on foot (walk, clickin, and turn after
  them; never a board) for each boot whose ski is on, or is the one being
  stepped into: `want` = the most the snow stands above the flat the figure
  is drawn on, `heightAt(point) - (r.y + q*tan(r.pitch) + w*tan(r.bank))`,
  at `w = .13*side` across and `q` = -1.2, -.6, 0, .6, 1.2 m along the
  heading; `rise += (min(.3, want)*ease - rise)*clamp(12*dt)`, `ease` = 1,
  and `1 - smooth(.4,.9,t/turnLoose)` in turn. Otherwise it eases to 0.
- `skid(r)`: 0 on foot; eased in through the grab; a forward fall with skis
  on goes to `1.22*side` with `round`; skis go to `1.22*side` with `across`;
  in `turn` back to 0 by `smooth(.4,.9,t/turn)` (board `smooth(0,.6,..)`).
- `pose(r,out)`: new outputs `heel` (0..1 toe in, heel up), `look` (rad, head
  turn up the hill), `elbow` (0 hang, 1 point up), `step` (0..1 stepping
  gait), `splay` (-1..1: which kept ski is turned out, and how far);
  `off[i]` is set only for a ski that is neither on nor held; R3: `sway`
  (`s.sway` while the fall is moving, else `r.wobble`), `rise` ([left,
  right] m), and nothing is allocated per call (key poses cached, see the
  table above; the tumble's turn is the module function `laid`). In the
  `fall` phase a forward fall with skis on blends `down` toward `rest` by
  `round` and leaves tracks. Key poses per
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
- stance.js: `read()` adds `k.step`, `k.heel`, `k.splay`; `feet()`: the
  walking feet lift and swing with `k.step` (z swing .3 m, was .2 with
  `k.walk`); stepping in, `y += .12*stomp + .05*heel`, `rx += .15*stomp
  - .32*heel`; kept ski `ry -= side*pi/2*|splay|`, `z += .24*|splay|`,
  `x += side*.05*|splay|`. R3, three lines: `read()` `k.wobble = fall ?
  fall.sway : downTime > 1.25 ? 0 : r.wobble` (was `r.wobble`; the middle
  case is the tick the story puts the rider down before the fall starts);
  `feet()` walking: the lift `.08*lift*step` and tip `.2*lift*step` are
  only for a boot whose ski is off (`k.crash.off[i]`); and `p.y +=
  k.crash.rise[i]`.
- physics.js `tick()`: no trick-grab reach while `r.crash` (one condition).
  R3 `tumble()`: `r.wobble = 1` is set after `crash.begin()` instead of
  before it, so `begin()` reads the stagger from before the fall.
- solids.js `hitSolids()`: a rider in phase `walk` is not held by a net.
- audio-mix.js `shots()`: `fall` with a crash under way is only an edge
  scrape; the body thumps come on `down` (+.3 s); `skioff` waits for
  `gear[0].at`.
- main.js `event()`: the "Down" message shows on `down`.
- powder.js: `Tracks.groove(g,i)`, called from `SnowFX.tick` for each loose
  ski. R3: for every .5 m the ski slides (was .25 m) it writes two strips
  into the kept-track ribbon, each .09 m wide, centred `w = max(.045,
  .075*|cos(ski yaw - way it slides)|)` either side of the ski's path, each
  written twice, with texture u from .25 to .75 (the shaded middle of the
  track picture) and v = 2.4 per m. Round 2 wrote one strip `.07 +
  .4*|sin(..)|` either side, u 0 to 1, v .82 per m.
- camera.js `chase()`, first-person view, one line (R3): after the eye
  point is placed, `v.y = max(v.y, heightAt(v.x, -v.z) + .62)`. Nothing
  else in the camera changed.
- New event name: `down` (after `fall`, when the grab ends). `fall` still
  fires at the start, as existing tests expect.

### 3. Tests

Existing test changed, one assertion: `tests/crash.test.js`, "the slide obeys
the slope": a 16 m/s hip slide on Vento route 1 had to stay under 45 m; it is
now under 70 m (it goes 58 m). The old bound cannot hold together with 30 m
or more from 40 km/h on the same slope. Nothing else was edited; the
`tests/recover.test.js` limit of 15 s on foot when hurrying is met by
`values.dash`.

R3 edited no existing test. One existing test needed a fix outside the fall
code: `tests/camera.test.js`, "the camera stays above the snow", replays a
weaving bot down a park. With falls now taking a different time the bot
crossed the halfpipe's lip outside pipe riding, where the first-person eyes
came within 0.42 m of the snow (the test asks 0.6 m). The round-2 code does
the same on other lines through that park (14 frames in nine such runs, the
eyes 0.03 m under the snow at worst); the test passed there by the line the
bot happened to take. Fixed in `camera.js` (below), not in the test.

In `tests/falling.test.js` (this branch's own
file) four round-2 assertions changed with the behaviour: a slow forward
fall is now checked pitched forward during the fall and coming round as it
lands (it was checked on its hands at the end of the fall); a ski one tick
after it lets go is within .1 m of the boot (was .03: it now leaves
sideways); its fastest tick is the fall's speed + 3 m/s (was + 1: a body
can shove it); it lies 2 to 24 m up the hill (was 2 to 20); the ski-off
time is 30 to 90 s (was 27 to 90); the wall and the net in two walking
tests were turned the wrong way (along the way to the ski, not across it)
and now stand across it.

R3 added 8 tests there (33 in all, about 7 s): no hand jumps at the start
of the grab (7 kinds of fall, scripted too); a ski gets out from under the
body, 0.6 m to the side within 0.7 s, and 9 in 10 are left up the hill and
stop first (44 falls, Canalone included); on foot the pace and the turning
are bounded, 30 to 90 s left alone, 8 to 25 s hurried, and a boot with its
ski on stays flat; stood in a hollow a ski on the boot is not buried; no
elbow flips in a board tumble; posing a fall makes no garbage (collections
counted over 240,000 poses); a fall on the halfpipe wall; the first-person
eyes on the pipe wall (1040 places); and the tests of
slides, Quick recovery and the groove were extended (a black at 20 and
40 km/h; a ski comes back at under 10 m/s after falls up to 144 km/h; two
furrows). Each fails on the round-2 code.

Round 2: `tests/falling.test.js`, 25 tests, about 5 s. Order of phases and the
grab; when the message and the thumps come; each kind of fall; slide lengths
and gradual slowing; stopping on the steepest pitch; a ski leaves from the
boot (on the snow and in the air, where it flies beside the rider), never
jumps, is drawn once, stops by itself across the hill with the brakes down
and is never moved after; among trees, props and nets nothing jumps or ends
inside anything; a ski let go hard against a side net stays on the run side;
on foot round a tree, along a wall, under a net; a ski out of reach is drawn
in under the boot; the kept ski never stands in the snow; no trick grab in a
fall; a tumble rolls out without a jerk; nothing snaps setting off; poles in
the hands; 4 to 10 s to get up; the ski-off sequence, 30 to 90 s left alone
and hurried within `dash`; Quick recovery 2.6 s; the board; the groove;
determinism.

### 4. What still looks wrong

- A 60 km/h fall onto the hip or the side slides 55 to 66 m and never
  tumbles: a tumble starts at 68 km/h (`values.tumble`, main's number) and
  always throws both skis. Lowering it would make most falls lose their
  skis, so it was left; there is no fall in between (a slide with one roll).
- On the green (13 %) a 20 km/h fall slides 7.6 to 8.4 m and a 40 km/h one
  24 to 25 m, a little under the asked 8 and 30; on Canalone 20 km/h goes
  14.5 to 16.2 m, a little over 15.
- A loose ski is turned aside by the body, not by arms, legs or poles: it
  is kept off one line 1.7 m long through the rider. A ski can still pass
  under an outflung arm or a pole. In 1 of 271 falls at 46 to 110 km/h a
  ski was within 0.3 m of that line for 0.21 s.
- The skis are left 20 to 40 m up the hill after a fast fall (median 22 m;
  41 m at 108 to 150 km/h, 114 m at worst). Left alone the walk is then
  brisk for ski boots (up to 1.3 m/s; the limit is 3.75 m/s, reached only
  for skis more than 90 m off), and with a control held it is a
  fast-forward: up to 7.5 m/s on foot, legs a blur.
- Getting a ski back takes 24 to 30 s, not 30, when it lies within a few
  steps (2 % of falls under 60 km/h), and one fall in 586 took 90.5 s
  (149 km/h, skis 110 m off).
- Under Quick recovery the loose skis slide down the hill 2 m behind the
  rider as if on a string. It is the price of not walking; without Quick
  recovery nothing ties them.
- The rider walks with the other ski still on one foot (it slides along
  flat), and walks through their own second ski if it lies in the way.
- On foot the figure stands on one flat. Where the snow is hollow the boot
  with a ski on comes up so the ski bridges it, but walking across the
  gutter at the side of a run the ski still cuts up to 6 cm into the snow
  for a moment, and the boot bobs a few centimetres as it goes. Riding
  skis have always sat on that flat (not changed).
- A rider on foot passes through a net as if ducking under it; there is no
  ducking pose. A ski on the far side of a side net is drawn back under it.
- Held up among trees the rider tries one way round and then the other
  (0 to 4 tries seen); if none is found after ten tries the ski slides to
  the rider.
- Lying poses are mostly held through the slide: a small jostle and a prop
  up onto the elbow, no bounce in the tumble, limbs do not trail.
- The knock is a boot lift with the hand lowered; the pole is not aimed at
  the sole. Walking leaves no boot prints.
- The groove is two furrows with square ends and no snow thrown up beside
  them. In the game it shows clearly from above and from the chase camera
  near by; from a low angle further off it is a faint pale line. It uses the kept-track ribbon: 8 strips per metre per ski,
  so two skis sliding 40 m each use a tenth of the 6200 strips that hold
  the rider's own old tracks. The brake arms cost two extra draw calls
  while a ski is loose.
- At the start of `turn` under Quick recovery or with a control held, hands
  and ski tips still move fast (16 to 20 m/s for a frame or two).
- The body thumps come 0.7 s after the fall starts (0.3 s after the body
  starts down), scripted story falls included; tune by ear.
- The board keeps its old poses; only the grab, slide, timings and the
  tumble's hands are new. A board is never loose.
- A fall on the halfpipe wall now slides down the pipe, but it uses the
  ordinary poses on a curved wall, and nothing in the game starts one.
- A slide on a steep pitch is now shorter (about 1.6 s on average in a
  park), which changes when a rider is back on their feet. A scripted test
  bot that jumps every 9 s whatever is under it now meets its next jump
  just after getting up, and falls 5.1 times a riding minute over 20
  scripted runs against 3.9 before (3.8 with `values.steep` [2, 0]).
  Nothing changed in what causes a fall; a player is not on a 9 s timer.
- A fall is seeded from the rider's position and speed, so the same fall
  repeats exactly on one machine, but a different floating-point library
  (the Unreal port) will pick different luck for each ski. The ranges in
  this file hold; a single fall will not match tick for tick.
- Other players online are still not shown fallen (unchanged).
