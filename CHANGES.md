# Real motion: changes

## Merged into main (branch `liam/real-motion-2`)

Everything below this section was written on `liam/real-motion` (171b494) against the main of that day (8e2cca1) and
is kept as it was. Main has moved a long way since: a new crowd, a boned crowd rig, a "tuned" rider, the open
mountains, a new powder ribbon. Where the merge differs from the text below, this section is right.

**Part 1, pose.** The skier is built from both sides (`src/rider.js`, `src/moves.js`; the snowboard is main's,
unchanged). From the branch: the narrow stance, the legs from the boots up, the single pole plant, the hockey stop,
the plough, the jump and setting off. From main: standing taller at rest, the chest squaring up at high lean, and the
rise between two turns, a little sink in a held carve and the inside hand floating up from the `moves.js` overlay.
Each job is done once: bumps are soaked by `rider.js` only, the hips cross once, and `moves.js` adds no second pole
lift. Differences from Part 1 below:
- the plant swing is slower and gentler at the tip and ends at 0.46 s as the branch's does; it touches 0.13 to 0.18 s after the edge change in
  short turns (branch 0.10) and 0.17 to 0.20 s in 1.2 s turns at 50 to 55 km/h;
- a plant needs about a third of a second on one side first, so a wobble of the stick throws none (the branch threw
  7 to 8 in 4 s); carves of 1.2 s or longer throw none at 60 km/h and above;
- carried poles lie flat between 9 and 12 m/s; the tuck is the branch's shape at nearer main's depth.
- `tests/ski-pose.test.js` passes unedited (25 of 25), three of its limits with little room: basket swing coming in
  0.813 m (limit 0.82), tip in the snow 0.100 s (limit 0.1), landing 0.54 m to the side (limit 0.55).
  `tests/rider-tuned.test.js` (main's, tick for tick against the tuned rig) cannot pass with any combined pose and
  is left failing.

**Part 2, falls and lost skis.** The fall model is the branch's (`src/crash.js`: grab, fall, slide, rest, up, turn;
a ski lies in one place and is walked to; `gear[i].at` is a time). From main: the open world's bounds in `shift()`
and `inside()`, the eased walk stance, the switch mirror under Quick recovery, the fall sound. Differences from
Part 2 below:
- a loose ski runs on behind the sliding rider (`trail()`), stops by itself before the rider does and is not moved
  again; by hand it rests a median 5.5 to 6.2 m off (main: always 6 m), a struck ski further (worst seen 50.3 m);
- the walk is at main's pace (1.5 m/s across, 0.95 up, 1.45 times that hurried) and click-in is 2.8 s (2.0 s with a
  control held): about 15 s on foot left alone where the branch took 30 to 90 s;
- Quick recovery holds the two skis 2.2 to 3.4 m behind and brings them to the boot;
- a ski nobody can walk to is slid out after 4 tries once the rider stands within 4 m;
- the helmet view on foot follows the slope the rider faces (`src/camera.js`).
- Three tests below that pin the long walk, and one that reads the branch's kept-track buffers (main's ribbon in
  `src/powder.js` replaced them; `Tracks.groove()` is rewritten onto the ribbon and has no passing test), fail and
  are left unedited. Main's own loose-ski test in `tests/crash.test.js` fails for the same reason from the other side.

**Part 3, other skiers.** Both crowds are kept (`src/folk.js`, `src/solids.js`, `src/crowd-pose.js`). A skier the
rider runs into falls the branch's way; main's knock, give-way, mind-the-rider and day plan stay for everyone else.
`knock()` dispatches on its arguments. The two move-over rules (`heed` and `giveWay`) take the same side in a pass.
Differences from Part 3 below:
- on the three open mountains (Tarnholt, Firnhallow, Merrowfell) only main's rules run: no `heed`, no physical knock,
  no ski lines; touch distance there is main's 0.7 m, on single runs the branch's 0.6 m;
- the crowd figure is main's boned rig; lying down is `sprawled()` in `src/crowd-pose.js`;
- 16 of the tests below stage their scenes on the old crowd (a ski school of exactly six, who is where at a given
  second) and stop there; one ("never toward the rider") fails because main's give-way is also on. They are left
  unedited, so those behaviours are untested on main's crowd.

**New tests:** `tests/pose-hybrid.test.js` (12) and `tests/skis-hybrid.test.js` (11) pin what the combined pose and
the combined lost-ski behaviour add.

**For the Unreal port:** the port notes below describe the branch's values. For the plant timing, the loose-ski
`trail()`, the walk pace and click-in times, read `src/rider.js`, `src/moves.js` and `src/crash.js` (`values`) as
they are now.

## Part 1: legs and skiing pose (skis; the snowboard is untouched)

Three rounds; this text describes the result of all three. Round 1 rebuilt the legs from the boots up. Round 2 fixed
what two reviews of round 1 found: a nodding trunk, a body that snapped across at every edge change, a pole plant that
jabbed, a tuck with the poles through the back, cut-scene poses that had changed, and a hockey stop that was not one.
Round 3 fixed what two reviews of round 2 found: the figure snapped upright when the brake was let go, a learner's
stop had stopped being a snowplough, the hockey stop only came from 43 km/h up, the pole plant swept wide and stayed
in the snow, a grab held into the landing popped, the head looked past the hill in a stop, a pole brushed the inside
thigh in slow turns, and another player's pole could jump a metre in a frame.
All "old" values below are the code before any of this (commit 8e2cca1); "new" is the code now.

**Joined round (J)**: a play-test of Parts 1 and 2 together, in the built game, found nine things where the two meet.
They are fall-side and are written up in Part 2 (marked **J**). Three of them changed lines Part 1 owns in
`src/rider.js`, listed here so the Part 1 port notes stay true:
- `Rider.invert()` (the spring that turns the figure in a flip): into a fall it now follows at stiffness 9 (was 24, still
  24 when not falling), so a flip landed short of round comes out as the body goes down instead of standing the figure
  up first; and when the fall says it has taken the turn over (`r.crash.flipped`, Part 2) the spring is set to 0 at once.
- the pole rotation's switch term `+PI*rev` is now `+PI*rev*(1-down)` (`down` = how far a fall pose is on, 0..1): riding
  switch the poles trail the other way as before; down or on foot they hang as they always do. A rider who fell riding
  switch used to walk to their skis with the poles crossed in front of the body.
- `src/stance.js` `read()`, two lines, both only different while a fall has been knocked round (`r.crash.swing` not 0,
  Part 2): `k.skew = (r.skid - r.crash.swing) * reversed` (was `r.skid * reversed`) and `k.travel = r.yaw + r.crash.swing`
  (was `r.yaw`). The bank or a wall turns a falling rider's heading by up to 1.4 rad in one tick; the figure is kept
  facing as it was, but the pose read the turn as a hockey-stop skid and the chest twisted to hold its old line, so the
  hands went 0.5 m in a frame. `k.spin` still uses all of `r.skid`.
- nothing else in the riding pose changed; `tests/ski-pose.test.js` is unedited and passes.

### 1. What changed and why

What the player saw, measured on states from `physics.js tick()` before the change:

| Complaint | Measured before | Cause |
|---|---|---|
| Legs splay wide | boots 0.38 to 0.45 m apart, hip joints 0.196 m; 0.67 m in a hockey stop | `feet()` half-stance `.186+…`, and the wedge's widening was applied to every braking stance |
| Legs look funky | shins bent 10 to 30 degrees sideways out of the boots, worst at every edge change | the boots roll with `edge`, the hips moved with the lagged `lean`, and the knee was aimed by a hand-set pole vector |
| Leans back while going straight | hips 0.09 to 0.22 m behind the ankles (the boot's heel is 0.094 behind it), centre of mass 6 to 13 cm behind the middle of the sole | `back=.038+.026*speed+.44*crouch` grew with speed and crouch; the trunk did not come forward to match |
| Twists while going straight | right boot always 4.4 cm behind the left, knees 67/78 degrees | a constant `.022` in the fore-aft of each foot |
| Stiff knees in turns | outside knee 16 to 21 degrees, outside ankle bent 1 to 2 degrees backward | the hips were set at a height above the snow that took no account of the lean, so the outside leg was always at full stretch (the `.863` clamp) |
| Shoulders tip into the turn | shoulder line 12 degrees, hip line 30 degrees | `sideBend=-.29*lean…` banked the whole trunk |
| Pole plant | on the outside of the new turn, tip behind the boot | `plantSide` had the sign the wrong way and poles could only trail |
| Hockey stop | skis at most 46 degrees across from 16 m/s, 30 from 12, and swinging back to a wide wedge as the speed ran out | `physics.js`: `check=.91*smooth(5,15,speed)` follows the falling speed |
| A grab held into the landing | head 11 cm and hand 36 cm in one 120 Hz frame at touchdown | `physics.js` sets `r.grab=0` on landing and the pose used it raw |

What it does now:

- **Feet about hip width.** Boots 0.28 to 0.29 m apart running, up to 0.33 on a high edge at 14 m/s (0.38 at 22),
  0.25 in a tuck, 0.26 to 0.29 in a hockey stop. Only a wedge (braking from walking pace, a learner's plough) is wide.
  The two grooves in the snow are cut from the same numbers, so they are that far apart too.
- **The boots set the legs, the legs set the hips.** The boots are mounted first. The hips are put where two legs
  standing in those boots would carry them, and the knee is solved in the plane of its boot (`solveKnee`), because a
  ski boot does not let a shin bend sideways. Shin against boot is 0 degrees sideways through whole linked turns.
- **Ankles and knees flexed all the time.** Ankles 16 to 24 degrees (36 in a tuck), never under 12: if a leg would
  need a straighter ankle, the hips come down instead. Outside knee 36 to 55 degrees, never under 25 in any run I
  measured (round 1 let 5 to 9 % of frames at 22 m/s go straighter).
- **Hips over the boots.** 0.09 m behind the ankles running straight, 0.10 to 0.16 in a turn, 0.14 in a tuck, and the
  trunk comes forward by as much as balances them.
- **A quiet back.** How low the skier stands (`posture`) is now separate from what the snow does to the legs
  (`soak`: bumps, a landing, load in a turn, the stretch between turns). The hips keep their place behind the ankles
  and the trunk keeps its pitch; ankles and knees take up the rest. On a straight run the trunk's pitch moves 0.4 to
  0.5 degrees in any 0.2 s (round 1: 2 to 5; before: 0.1 to 0.2). At a take-off the head moves at 3.6 m/s (round 1:
  14.9; before: 4.3).
- **Hips and knees into the turn, shoulders level.** Shoulder line within 5 degrees of the snow at full edge, hip
  joints tilted 15 to 16. The outside leg is the long one (0.80 to 0.83 m against 0.67 to 0.71 inside), the inside
  knee folds to 70 to 80 degrees and that boot leads by 0.15 m.
- **The body crosses the skis with the weight.** The knees roll the skis onto their new edges with `r.edge`; the hips
  follow `r.lean`, which physics already lags. In 1.3 s key turns at 14 m/s the hips move sideways at up to 3.2 m/s
  (round 1: 5.4; before: 2.75) and rise or drop at up to 1.6 m/s (round 1: 2.95).
- **A small rise between turns, a sink through them.** The hips come up 0.09 to 0.16 m as they cross.
- **A quiet upper body.** The chest holds the line the run has taken, which in linked turns is down the hill: skis
  swing 77 degrees, chest 32 (before: 67). The line comes round quickly once the turns stop, so after one turn the
  chest is back within 2 degrees of the skis about a second after the edge is let go, and a straight glide has it
  1 to 4 degrees off.
- **Hands forward and apart** (0.6 m apart running, 0.45 m ahead of the shoulders, level), and a **pole plant** with
  the inside hand of the turn to come. It is one swing on its own clock, begun when the old edges let go: the tip comes
  round the outside of the hand in a fifth of a second, a few centimetres off the snow, touches beside the front of the
  ski (0.27 to 0.45 m to the side of its boot, 0.7 to 0.85 m ahead of it; round 2: 0.5 to 0.7 m to the side) as the
  hips cross, is in the snow for 0.07 s (round 2: 0.1 to 0.23 s), and goes back the way it came. The swing has no
  steps (largest change of tip speed in one 120 Hz frame 6 m/s; round 2: 9). It is not made on a rail, in a tuck, a
  stop, a plough, the air, a fall, or riding switch. Other players' figures make it too, and no more than a thirtieth
  of a second of it passes per drawn frame, so uneven packets move a pole tip at most 0.46 m in a frame
  (round 2: 1.2 m; before: 0.33).
- **A carried pole** on the inside of a turn swings a little wider from a low edge angle on, so it stays 8 cm or more
  from the middle of the inside leg in slow turns (round 2: 4 to 6 cm, through the trouser).
- **Tuck.** Hips 0.14 m behind the ankles (0.29 before), knees 96 degrees, back flat, fists together under the chin
  so the face is clear, poles back along the body in a V that stays 0.21 m or more clear of the spine (round 1 put
  them through the pack).
- **Hockey stop.** From 7 m/s (25 km/h) or more the skis are 63 to 69 degrees across within half a second, narrow,
  and they stay across until the skier has stopped (51 degrees from 6 m/s, a stem from 5, the wedge from 4 and under).
  The knees set the edges at once (about 30 degrees); the hips go in toward the hill and the trunk comes upright and
  braces back up it over the next third of a second; the chest and the eyes face the way down. As the speed runs out
  the skier comes up over the skis and stands across the hill on edges that are just holding (9 degrees).
- **Letting go of the brake.** At a standstill the skis stay across until the skier is moving, then the tips drop
  into the line over about half a second (they do not pivot on the spot). At speed the edges are let go first, the body
  comes back over the skis, and the skis come round, all inside 0.4 s. The head moves at most 1.0 cm (standstill) and
  1.8 cm (speed check) in one 120 Hz frame; round 2: 9.6 and 8.9; before any of this: 1.1 and 1.8. A dab of the brake
  in a turn moves the trunk 0.9 degrees a frame (round 2: 3.2).
- **A learner's stop is the plough it was.** Stages 0 and 1 (`r.tech` below 2) brake exactly as before these changes.
- **A grab held into the landing** is let go over a few frames: head 3 to 5 cm and hand 3 to 4 cm in one 120 Hz frame
  (before: 11 and 36; round 2: 22 and 43).
- **Stood about** (the menu, the dressing room, the held poses of a cut scene: crouch, sit, lean) the trunk is as it
  was before any round: below 0.4 m/s the old trunk pitch is used, blending to the new one by 3 m/s. The hands of the
  cut scene's seat on a bench are also where they were (round 2 had given them the racing tuck's fists).

### 2. For the Unreal port

`src/physics.js` (a neighbouring file; skis only, three lines in `tick()`, about lines 127 to 147)

- New state field `r.stopFrom` (m/s): the speed when the brake went on. Set where `r.skidSide` is set:
  `if(brake&&r.brake<.05){r.skidSide=…;r.stopFrom=speed}`. It is not saved and not sent to other players.
- `check` (the skid angle a stop steers to, radians): `board?1.10:.91*smooth(5,15,speed)` ->
  `board?1.10:plough?.91*smooth(5,15,speed):1.2*smooth(3,7.5,brake?max(speed,r.stopFrom||0):speed)`.
  `plough` is the fourth number of the rider's technique stage (`stages`, 1 and .55 for stages 0 and 1, else 0), so
  a learner's stop is the old one exactly.
- The rate `r.skid` returns at when the brake is not held: `7.1` ->
  `7.1*mix(1,(1-r.brake)*smooth(.2,4,speed),across)` with `across=board||down?0:smooth(.28,.6,abs(r.skid))`.
  Skis left across by a stop (a skid in a turn never passes .25 rad, so ordinary turns are untouched) come back as
  the brake's own force dies away and no faster than the speed carries them: at a standstill they stay where they are.
  The rate while the brake is held is still 5.
- Effects outside the pose. `r.skid` in a stop reaches 1.2 where it reached 0 to 0.9, so the snow's resistance in a
  stop is a little higher. Braking distance on the piste is 0.0 to 0.6 % shorter than before on five courses from 6 to
  22 m/s (12.83 m against 12.87 from 12 m/s; 31.63 against 31.78 from 22 m/s). Off the piste (`r.off=1`) it is 0.3 to
  2.7 % shorter (9.30 m against 9.56 from 12 m/s on the worst course). The snow a stop throws (`thrown`, which scales
  with `abs(r.skid)`) is up to a third more. The medal pilot never brakes: `par()` is identical on the 24 timed
  courses I checked, skis and board. The park pilot does brake: its run times move by at most 0.07 s and its scores
  are the same. A rider let go from a stop moves off exactly as before (4.11 m/s and 2.05 m after one second).

`src/stance.js`

- `read(r,k)`: new pose inputs.
  - `k.travel` = `r.yaw` (radians, direction of travel; 0 with no state).
  - `k.stop` (0..1): a skier's skis set across on purpose,
    `max(k.brake, smooth(.28,.9,abs(k.skew))*(1-k.air))`; for a board it is `k.brake`.
  - `k.bite` (0..1): how hard those edges are set, `k.stop*mix(.3,1,smooth(0,1,k.brake)*smooth(.3,4,r.speed))`
    (speed in m/s; 0 with no state).
- `feet(k,f)`, skis only (the board branch is unchanged). `stop` and `bite` are read from `k` (`k.brake` if absent).
  - new local `open = max(brake*(1-clamp(abs(skew)*1.5)), plough)` (0..1, how far a wedge is open);
    `wedge = max(open, 1.6*plough)` (same value as before).
  - new local `carve = (.55*edge*deep+.082*lean)*(1-.8*stop*clamp(abs(skew)*1.4))` (the turn's edge angle; in a
    skidded stop the edges are the stop's), `flat = abs(carve)`.
  - half-stance `spread`: `.186+.022*speed+.135*max(brake,plough)-.035*tuck+.043*air+.021*mass+.05*wobble`
    -> `.128+.012*speed+.193*open-.02*tuck+.043*air+.03*mass+.05*wobble`.
  - edge roll `amount`: `-(.55*edge*deep+.082*lean-s*wedge*.22+skew*(.45*brake-.34*(1-brake))*(1-fallen))*(1-air)` ->
    `-(carve-s*wedge*.22+(.55*tanh(1.4*skew)*bite-clamp(.34*skew*(1-stop),-flat,flat))*(1-fallen))*(1-air)`.
    (The skid of a turn flattens the edge that is there and never tips a flat ski onto its other edge.)
  - fore-aft `p.z`: `s*(.022-.109*lean+.031*air+.056*stroke*plant)` ->
    `s*(-.085*lean-.05*skew*stop+.031*air+.056*stroke*plant)`.
- `stance(r,opts,out)`: no code change; its output moves with `feet()` (ski `x`, `roll`, `bite`, tip and tail).

`src/snow-flow.js` `edgeOrigin()` (where another rider's spray starts when no drawn figure supplies `r.stance`)

- new local `open = max(brake*(1-clamp(abs(skid)*1.5)), r.wedge||0)`; the half-gap's brake term `.135*brake` ->
  `.135*open`; `lead`: `size*side*(.109*lean-.022)` -> `size*side*(.085*lean+.05*skid*brake)`; `splay`:
  `side*.18*brake*(1-clamp(abs(skid)*1.5))*tail` -> `side*.18*max(open,1.6*(r.wedge||0))*tail`.
  The base of the half-gap (`.186+.022*…`) is NOT changed: `tests/snow-flow.test.js` pins that edge at more than 0.2 m,
  so another rider's spray still starts about 5 cm outside each drawn ski (it was up to 20 cm in a hockey stop).

`src/powder.js` (`Powder.update`, the spray's own offset from the middle of the rider): `.224` -> `.19` for skis.

`src/rider.js`

- New export `solveKnee(a,b,pole,right,forward,planted,lower,upper,out)`: ankle `a`, hip `b`, the boot's own right and
  forward axes, `planted` 0..1 (1 = knee held in the boot's plane, 0 = exactly `solveJoint` with `pole`). Returns the
  knee. `solveJoint` is unchanged and still used for the arms.
- New module helper `shinOff(reach) = acos((.428²+reach²-.444²)/(2*.428*reach))`: the angle at the ankle between the
  shin and the line to the hip joint, for a leg `reach` metres from ankle to hip.
- Each entry of `Rider.parts` has a new field `toe` (unit vector, the boot's forward axis in the figure's frame).
- `Rider.follow(name,target,omega,keep)`: new optional 4th argument. With `keep` true the spring holds its value on
  a clock that has not moved (`Rider.stalled`), instead of jumping to the target.
- New field `Rider.stalled` (boolean), set at the top of `pose()`: `step<=0 && step>-.3 && this.posed===mode`, where
  `step` is the time since the last `pose()`. True for another player's figure posed twice at one packet time.
- `Rider.springs` has four new entries: `line` (radians, the direction the chest holds), `brace` (-1..1, the body
  leant back up the hill in a stop, + to the right of the skis), `square` (0..1, the back brought upright in a stop)
  and `grab` (0..1, a grab on its way out). Round 2's `plant` spring is gone.
- New field `Rider.swing = {t, s, ready}`: the pole plant's own clock. `t` seconds into the swing (-1 = none), `s`
  the hand (+1 right, -1 left), `ready` whether another may begin.
- `Rider.pose(time,state,mode)`: same inputs, same outputs. Order changed: boots are mounted in a first loop, the
  hips are worked out, then the legs are solved in a second loop. Skis only, unless said:
  - new `moving = smooth(.4,3,r.speed)` (0 with no state); `jolt = speed*rough+.041*pop`;
    `bounce = .0055*breathe+.013*quiet+jolt` (same value as before).
  - new `shift = clamp(2*(edge-lean),-1,1)` (0 on a board or a rail): the edges on their way over ahead of the
    weight, + for a turn to the right coming. New `rise = clamp(1.3*abs(shift))*(1-min(1,abs(lean)))`.
  - new `stop = k.stop`, `hockey = stop*clamp(abs(skew)*1.4)` (was `brake*clamp(abs(skew)*1.4)`; the same for a board).
  - new `edged = k.bite*tanh(1.4*skew)`; `lay = follow('brace',edged,8,keep)`; `squared = follow('square',hockey,8,keep)`;
    `held = max(grab, follow('grab',grab,16,keep))` (for a board `held = grab`).
  - new `free = (1-tuck)*(1-air)*(1-stop)*(1-plough)*(1-rev)*(1-fallen)`;
    `plantGo = sign(shift)*smooth(.1,.4,abs(shift))*(1-smooth(-.25,0,sign(shift)*lean))*free*clamp(3*speed)`.
  - the plant's clock, once per `pose()`, `dt` being the time since the last one:
    if `dt` is 0 and the clock is not stalled (a fresh figure): `swing.t=-1; swing.ready=true`;
    else if `swing.t>=0`: `swing.t+=min(dt,.034)`, and `swing.t=-1` once it reaches `.46`;
    else if `swing.ready && abs(plantGo)>.22`: `swing.t=0; swing.s=sign(plantGo); swing.ready=false`;
    else if `abs(plantGo)<.12 || plantGo*swing.s<0`: `swing.ready=true`.
    `fore = free*smooth(0,.19,t)*(1-smooth(.21,.46,t))` (0..1, the pole round to the front),
    `touch = free*smooth(.16,.19,t)*(1-smooth(.21,.25,t))` (0..1, its tip in the snow); both 0 with no swing.
  - `stance`: `.100*speed+.122*mass+.053*pressure` -> `.02*speed+.02*mass+.012*pressure`.
  - `compress` is split in two. `posture = stance+.052*anticipate+(.22-.08*air)*tuck+.087*prepare+.03*brake+.02*hockey+.139*air+.026*stroke*plant+.09*heel+.045*toe+.15*held+.05*wobble`
    (old tuck term `.18-.08*air`, old `.07*brake+.07*hockey`; the board keeps `.105*tuck`, `.07`, `.07`).
    `soak = .113*bump+.19*land+.051*load+.05*wobble*shake-.03*rise`. `deepest = (board?.309:.389)+.14*held+.05*heel`.
    `crouch = clamp(posture+soak,-.014,deepest)` (for a board this is the old value exactly).
  - chest line: `loose = clamp(2.5*speed)*(1-tuck)*(1-stop)*(1-air)*(1-rev)*(1-fallen)` (0 unless riding skis);
    `straight = (1-smooth(.05,.3,abs(lean)))*(1-smooth(.03,.15,abs(edge-lean)))`;
    `line = follow('line',k.travel, mix(12, mix(1.8,6,straight), loose), keep)`;
    `twist = clamp(.85*(line-k.travel),-.42,.42)*loose*(1-.5*plough)` (radians, + = chest to the right of the skis).
  - hips. Old `(bodySway, pelvisY, back)` is kept only for the board and for the old hip slide (`fallen`). New:
    `roll = -(f.base[0].rz+f.base[1].rz)/2*(1-air)` (edge angle of the two boots together);
    `late = .55*((lean*(1+.36*lean²)-edge*deep)*(1-.8*hockey)+lay-edged)*(1-air)*(1-rail)`; `tilt = roll+.45*tanh(late/.45)`;
    `incline = .86*tilt+.32*lean*rail`;
    `tall = min(.833, .811-clamp(posture,-.014,deepest)+bounce-jolt)`;
    `flexed = clamp(.33+1.05*(.8-tall),.24,.58)+.06*tuck` (ankle flex, radians);
    `seat = tall*sin(shinOff(tall)-flexed)` (hips behind ankles as the posture sets it, metres);
    `reach = min(.833, upright-.171)`; `give = shinOff(reach)`;
    `set = clamp(give-asin(clamp(seat/reach,-1,1)), .2, .62+.06*tuck)-give`; `up = reach*cos(set)`;
    `sat = -reach*sin(set)`;
    `hips = (meanAnkleX+.171*(sin(tilt)-sin(roll))+up*sin(incline)+.019*quiet+.05*wobble*sway,
    .171*cos(tilt)+.049*abs(sin(tilt))+up*cos(incline),
    meanAnkleZ-reach*sin(set)-hipSet+.06*wobble-.049*stroke*plant)`.
  - `hipSet` (hip joints behind the pelvis centre, metres): `.027+.021*speed` -> the same `+.04*tuck`.
  - hip joint height, per side `s`: `s*(-.048*lean+.098*sin(.75*sideBend))` -> `s*hipLift`,
    `hipLift = -.098*sin(.42*roll)`.
  - trunk roll `sideBend`: `-(.29-.13*speed*mass)*lean-.06*edge+.027*quiet+.07*wobble*sway` ->
    `-.09*lean-.3*lay+.027*quiet+.07*wobble*sway`.
  - `stanceYaw`: `lean*.238+transfer*.045-.5*skew` ->
    `lean*mix(.2,.238,fallen)+transfer*.045+skew*(.35*stop-.5*(1-stop))-.4*twist`.
  - new leg guard, after the hips and before the knees, up to 3 passes, weight `stood = planted*clamp(1-4*down)`:
    for each leg, with `w = hipJoint-ankle`, `bootUp = footRight x toe`, `side = w.footRight`, `high = w.bootUp`,
    `fore = w.toe`, `far = hypot(high,fore)`: `open = .21+atan2(-fore,high)`, `thigh = max(.02,.444²-side²)`,
    `most = .428*cos(open)+sqrt(max(.01,thigh-.1832*sin(open)²))`;
    `over = max over the legs of (far-most)*far/max(.25,high*bootUp.y+fore*toe.y)` where `far>most`;
    `hips.y -= over*stood`; stop when `over<1e-4`. (.21 rad = the least ankle flex; .1832 = .428².)
  - knees: `solveJoint(ankle,hip,bend,…)` -> `solveKnee(ankle,hip,bend,footRight,toe,planted,…)` with
    `planted = (1-air)*(1-grab)*(1-sit)*(1-down)*(1-fallen)*(1-rail)` (0 for a board; on a rail the knees are
    free, as before, or they meet).
  - `shoulderCounter`: `.267*lean+.075*transfer` -> `.1*lean+.04*transfer-twist`.
  - `bodyPitch`: the old expression is kept as `pitch`. For skis
    `poise = asin(clamp((.045+.775*(max(seat,sat)+.06*wobble-.049*stroke*plant)-.165*.428*sin(flexed))/.221,.1,.92))*(1-.25*air)*(1-.75*squared)`,
    `riding = poise+.05*speed+.66*tuck+.03*land+.115*prepare+.088*stroke*plant+.36*held+wobble*(.11*shake-.17)`,
    `pitch = mix(mix(pitch, riding, max(moving,hockey)), pitch, fallen)`; then as before `mix(pitch,.04,sit)-(tow?.12:0)`.
  - head `watch`: the term `.49*skew` -> `mix(.49,.14,stop)*skew` (a board keeps `.49`).
  - head `aim`: `watch-.21*lean` -> `watch-.043*lean+.035*transfer+twist`.
  - `plantSide` is gone. Per hand `s`: `swung = (s===swing.s) ? fore : 0`, `stab = (s===swing.s) ? touch : 0`.
  - `armWidth`: `.16+.099*mass+.24*air+.073*brake+.06*hockey+.005*quiet` ->
    `.1+.05*mass+.24*air+.05*brake+.06*hockey+.005*quiet-.04*swung-.3*swung*(1-swung)`.
  - `forward`: `.3+.086*plantSide-.036*brake+s*(.103*edge+.075*transfer)-.29*stroke*plant` ->
    `.33-.1*swung-.036*brake+s*.03*edge-.29*stroke*plant`.
  - `drop`: `-.46+.112*speed+.209*air-.074*edge*s+.026*land+.101*stroke*(1-abs(plant))-.091*plantSide` ->
    `mix(-.44,-.3,moving)+.04*speed+.209*air-.02*edge*s+.026*land+.101*stroke*(1-abs(plant))+.03*swung+.44*swung*(1-swung)`.
  - tuck hands: `(.11*s,.03,-.36)` from the shoulder -> `(mix(.11,-.105,moving)*s, mix(.03,-.09,moving), mix(-.36,-.47,moving))`
    (the old place stood still, the new one under way).
  - grab hands and the free arm of a grab: weighted by `held` where they were weighted by `grab`.
  - pole: `contact` no longer includes `plantSide`. The old `poleAng` is now `carried`. New
    `tip = mix(palm.y+.018-1.2*cos(carried), .045, smooth(0,.45,swung))-.08*stab` (height of the pole's tip above the
    snow, metres; the basket is .095 up the shaft); `poleAng = swung ? acos(clamp((palm.y+.018-tip)/1.2,.05,.997)) : carried`.
    Yaw: `s*mix(.268+.21*plantSide+.13*brake,.15,tuck)+.119*edge+PI*rev` ->
    `s*mix(trailed, PI-.4, swung)+.119*edge*(1-swung)+PI*rev` with
    `trailed = mix(.268+.13*brake+.3*smooth(.12,.7,s*edge)*(1-fallen), .3, tuck)`.
- Not touched: `Rider.fallen()`, the `down`/`fall` lines of `pose()` (two of them moved with the loop they sat in,
  unchanged), everything for a board, the chair seat, the tow.
- What a fall still sees of this part (for Part 2 and whoever merges): `feet()` sets the boots narrower, so a fallen
  skier's boots are narrower too. The pole plant, the chest twist and the wider inside pole are all switched off by
  `k.fallen`, and the hip line in a fall is the old `lean*.238`. After a fall, skis left more than .28 rad across come
  back into line by the eased rate above (not while `r.down` is set).

### 3. Tests

No test that existed before this part was changed or removed. `tests/ski-pose.test.js` is new (25 tests, under two
seconds). Four of them pass on the old code as well and are there as guards, not as proof of a change: the board
figure pinned to its old numbers, the quiet back, stood about, and the carried pole at a high edge.

- from round 1: stance width against hip width; ankle, knee and hip numbers running straight; linked turns from real
  physics (shin in line with the boot, knees never straight, outside leg longer, inside boot ahead, shoulders level,
  rise and sink, chest swing under half the skis'); a pole plant at every edge change on the correct side; tuck;
  hockey stop; the learner's plough; `solveKnee`; the board figure pinned to the numbers it had before.
- from round 2: a quiet back over rough ground and a take-off; the body crossing with the weight, not with the
  edges; the pole plant as one smooth swing with one short touch (also as another player's figure, without
  `edgeRate`); nothing left twisted after one turn, round a bend, or on a stalled clock; the menu figure and the held
  cut-scene poses keeping the shape they had before; a carried pole clear of the legs at a high edge.
- new in round 3: letting go of the brake at a standstill and at speed, a dab of the brake in a turn, and going into
  a stop (head and trunk movement per frame; skis staying across until the skier moves); a stop across the hill from
  8 m/s, a wedge from 3.5 m/s, a learner's plough stop at stages 0 and 1 from 5 to 16 m/s, and the braking distance
  from 12 m/s; the eyes within 0.2 rad of the way down through a stop; a grab held into the landing (three grabs);
  a carried pole clear of the legs in slow turns; another rider posed at uneven times; the bench pose's hands; a fall
  left as it was; another rider's spray in a stop; knees apart on a rail.
- assertions of my own from earlier rounds that a later round changed. Round 2: "between turns" is taken where
  `r.lean` crosses zero, and the rise wanted in leg length is 5 mm; the tuck's fists are checked under the chin and
  the poles clear of the spine. Round 3: in the hockey stop test the edge angle and the hips into the hill are asked
  for while braking above 4 m/s, the trunk's lean from 0.9 s in (it follows the legs), and at a standstill the skier
  must be stood over skis that are still across with 3 to 14 degrees of edge; in the plant test the tip is in the snow
  0.03 to 0.1 s, lands under 0.55 m to the side of its boot, and may swing out 1.2 m on its way back (below).
- Found by an existing test in round 3 (`tests/rig.test.js`, knees should not clip): on a park rail the boots are side
  by side and `solveKnee` put the knees 0.12 m apart, through each other. The knees are free on a rail again (0.185 m).

### 4. What still looks wrong

- **The pole plant still comes round the outside.** The pole is 1.2 m and the hand rides at about 1.0 m, so the tip
  cannot pass under the hand: coming in it is up to 0.8 m out from its boot (that is where the carried pole starts
  from), and going back, with the body already leaning into the new turn and that hand coming down, it passes 0.9 to
  1.15 m out in a hard key turn at 14 m/s. That is a little wider than round 2 on the way back (1.0), though it now
  lands much closer. A person does this with the wrist and a shorter pole. While it is in the snow (0.07 s) the tip
  travels with the skier, about a metre at 14 m/s. Long slow turns (2 s each way at 18 m/s) get a plant only when the
  edges change quickly enough; turns at 7 m/s get none.
- **The inside pole in a carved turn** lies nearly flat and 0.9 m to the inside of its boot, because the inside hand
  is low. It is clear of the leg; it is wider than a racer would carry it.
- **The knees lead and the hips trail at a snapped edge change.** For about a tenth of a second after a key press the
  skis are on their new edges with the hips still on the old side. It reads as quick knees; frame by frame the legs
  are more angled than a person's would be. The hips still cross about 15 % faster than before these changes, because
  `physics.js` flips the edge in 0.15 s.
- **Little leg extension between turns.** The hips rise 9 to 16 cm as they cross, but nearly all of it is the lean
  coming off; the legs themselves lengthen about 1 cm.
- **Hands wide at speed on a high edge:** 0.83 to 0.87 m apart at 22 m/s (0.7 at 14, 0.6 running straight).
- **The trunk is one rigid piece** (jacket hem to collar), so "the legs turn under the chest" is a turn of the whole
  trunk over the hip joints, not a twist through the spine. The hem turning on the thighs can be seen from above, and
  in a hockey stop a small dark patch of trouser shows at the hem on the uphill side.
- **The trunk still moves a little:** 1 to 2.5 degrees in half a second through turns (0.7 to 1.0 before any round).
  When `physics.js` sets `r.wobble` in one step the arms and trunk jump with it, as they did before. Dropping into a
  tuck the trunk goes down at up to 3.8 degrees a frame at 60 Hz (not measured before these changes; the old formula
  gives about 3).
- **Tuck:** the hips are still 4 cm behind the heels of the boots, not over the middle of them. The poles make a wide
  V behind (tips 0.35 m out each side), not tight along the thighs: straight poles held with the fists together have
  to pass outside the ribs. Not changed in round 3.
- **Hockey stop:** from 6 m/s the skis are 51 degrees across and from 5 m/s it is a stem (28 degrees, feet part way
  to a wedge); a person can stop square from those speeds too. In the first quarter of a second the edges are set
  before the hips have come in, so the knees are pushed further uphill than the hips for a few frames. Braking while
  the line of travel is still bending (straight out of a turn), the hips cross back over the skis once on the way in.
  A stop throws up to a third more snow than it did, and off the piste it is up to 2.7 % shorter (above).
- **After a stop** the skier side-slips for about a third of a second before the tips drop into the line. On dead
  flat ground with the steering aid off nothing moves them, so they stay stood across until they push off, and the
  first push is made with the skis still across.
- **A grab held into the landing:** for about a tenth of a second after touchdown the hand is still on its way back
  from the ski and the legs are deep; it reads as soaking up the landing, but the hand of a tail grab trails low.
- **Other players' figures:** with the network's timing jitter the chest can still step 5 to 9 degrees in a frame
  (3.6 to 6.4 before any round) and a pole tip 0.46 m (0.33 before). Their spray starts about 5 cm outside each drawn
  ski, because an existing test pins that number (section 2, `snow-flow.js`).
- **Fall poses** (Part 2's ground): `feet()` now sets the boots narrower, so a fallen skier's boots are narrower too.
- **A learner's plough**, gliding and stopping, is as it was apart from the knees coming in over the inside edges.
- Looked at only in headless Chromium (contact sheets from a fixed rig), not on a tablet and not with a hand on the
  controls. The numbers are from scripted runs (1.3 s and 0.8 s key turns, 1.2 s stick turns, glides at 6, 14 and
  24 m/s, stops from 4 to 22 m/s, brake taps of 0.15 and 0.25 s, six minutes of random input on four courses).

## Part 2: falling and getting up

Files: `src/crash.js` (the fall itself); fall-only lines of `src/rider.js`
and `src/stance.js`; small hooks in `src/powder.js`, `src/physics.js`,
`src/solids.js`, `src/audio-mix.js`, `src/main.js`, and one line of
`src/camera.js`. All distances and times
below were measured from real 120 Hz ticks. Round 3 (after two reviews: a
ski instructor's eye and a code review) is marked **R3** where it changed
something the earlier rounds did. **J** marks the joined round: what a
play-test of Parts 1 and 2 together in the built game found (item 12 below).

### 1. What changed and why

Before (measured on main): a 20 km/h hip fall was on the snow in 0.3 s, slid
4.7 m in 1.4 s and was riding again 3.8 s after it went wrong; 40 km/h slid
13 m. Loose skis ran 16 to 35 m off, then jumped to within 6 m when the rider
stopped, and Quick recovery popped them back on the boots.

Now a fall runs in this order (`r.crash.phase`):

`grab -> fall -> [roll] -> slide -> rest -> [strap] -> up -> [walk -> clickin]* -> turn`

1. **grab** (new phase, 0.42 s; 0.3 s off a tree, wall or person; **J**:
   0.12 s when the hit stopped the rider dead or at a bad landing): still on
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

12. **J, the joined round.** Each was checked first (reproduced in a script
    on real ticks and looked at in pictures); all nine were real.
    - **The bank at the side of the run, met by a body already down.** The
      bank block in physics.js bounced a sliding body like a rider on their
      feet: in one tick the heading turned by up to 1.1 rad, 45 % of the
      speed went, and a "bank" message came up over the fall's own. Now a
      body that is down is handed to `crash.banked()`: the bank takes the
      same 45 % but over 0.35 s (also while the body is off the snow), turns
      the slide back along the run at 2.5 rad/s at most, and says nothing.
      Off the side the deep snow holds a body back as it does a rider
      (`values.deep`). And whatever turns a falling rider's way in a tick
      (the bank that began the fall, a wall, a tree) no longer turns the
      figure with it: `crash.swerve()` keeps the body facing as it did
      (`s.swing`) and lets it come round as it slides. 188 scripted falls:
      the heading stepped by more than .3 rad in a tick in 67 of them
      before (1.55 rad at worst), in none now (.03 rad at worst).
    - **A pole flipped end over end in one frame in every skis-on get-up**
      (the tip went 2.3 m in a frame as the forearm passed through upright).
      A pole lying on the snow now has a remembered heading (`p.lay` in
      rider.js) that only ever swings round, at 5 rad/s at most, and comes
      back to the way the pole hangs before the hand lifts it. The worst
      step of a pole tip through a whole fall and get-up is now 0.19 m in a
      60 Hz frame, and in the get-up itself 8 m/s.
    - **The rider span on the spot after fetching a ski.** Walking round
      trees and back winds `s.yaw` up by whole turns, and the last phase
      unwound all of it facing down the run. It now steps the short way
      round (`wrap`), at `values.spinUp` 3 rad/s (4.5 hurried; Quick
      recovery keeps its 5 x rate). 82 ski-off falls: median 1.6 rad, never
      more than 2.6 (before: median 2.1, more than half a turn in 36 of
      them, 5.3 rad at worst; a walk that goes right round a tree winds
      up whole turns on top of that).
    - **A head-on hit that stops the rider dead** (a wall or tree at 40 to
      90 km/h) played the over-the-tips roll at a standstill, after a 0.3 s
      reel, with the figure turned 75 degrees in one frame. `begin()` now
      looks at what the hit left (`r.speed`, solids.js has already taken the
      rest): under `values.carry` 5 m/s the body does not go over the tips
      and does not roll (a hit hard enough to tumble still throws both skis);
      it folds forward at what it hit after 0.12 s (`grabDead`) and is on the
      snow 0.9 s after the hit. The turn solids.js gives the heading goes
      into `s.swing`, so the figure's facing steps by under .06 rad.
    - **A flip landed short of round** stood upright 0.1 s after touching
      down, held a T for 0.4 s and then fell. For skis, when the flip is
      more than `values.askew` .9 rad from round at the landing, the fall now
      starts in `roll`, at the angle the body came down at (`s.flipped`, no
      grab): it lands on its head, back or front as it was and rolls on
      onto its back, both skis thrown. Landings short for another reason
      (a spin, a cork, a small flip error) get a 0.12 s grab (`grabLand`)
      and the flip spring eased, so the body goes down from where it is. A
      skier who is going backwards when they tumble (switch, or landed that
      way round) rolls over their back, not over tips that are behind them
      (`s.fore`).
    - **A fall that leaves the snow was credited as a jump** ("New highest
      jump", airtime, a trick score while holding a control to hurry: in
      188 scripted falls 34 landings while down were scored, 14 of them a
      height the Highest Jump board would have kept, up to 3.2 m). While
      `r.crash` is set there is now no trick input in the air, and the
      landing is a thump only: `land` is sent with 0, no `tricks.land`, no
      style, nothing for the boards.
    - **The helmet view showed no fall**: the eyes stayed 1.36 m up, looking
      down the run, and span with `s.yaw` on foot. They now go down with the
      head (`crash.low()`, to 0.45 m), look along the snow, and come up as
      the rider gets up; all three cameras follow where a fallen rider
      faces without whipping round (camera.js, below).
    - **Small ones.** A ski, and a rider on foot, used to pass through
      marker poles and gate poles (only "firm" things counted): now only
      people (and, on foot, nets) are passed. The stiff T of the reel is
      gone: side and forward reels hold the hands lower and uneven. With a
      ski off the rider sits up square and gets up from a squat, instead of
      pushing up off a hand that holds nothing. A rider who fell riding
      switch faces forward once on foot. A ski-less tumble leaves no ski
      tracks. The Click-in prompt now reads "Click in: hold any control to
      hurry" (plain "Click in" under Quick recovery).
    - **Not changed, for the owner to decide** (the play-tester's item 6):
      what a fall costs in a race. The times are as items 6 to 8 above
      give them (4 to 10 s to get up with the skis kept; 30 to 90 s with
      a ski off left alone, 11 to 23 s hurried), and nothing on the race
      screens mentions Quick recovery. These are the times Part 2 was
      asked for, so only the prompt was reworded.

### 2. For the Unreal port

Exported names and signatures are all unchanged: `values, choose, begin,
step, slide, skid, pose` in crash.js; `read, feet` in stance.js; `Rider`.
`choose()` is unchanged. Old = main before this branch. **J** added three
exports to crash.js (`swerve`, `banked`, `low`) and changed none; everything
J changed is in its own list at the end of this section.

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
  point is placed, `v.y = max(v.y, heightAt(v.x, -v.z) + .62)`. (J changed
  more in the camera: see the J list below.)
- New event name: `down` (after `fall`, when the grab ends). `fall` still
  fires at the start, as existing tests expect.


**J: the joined round, file by file** (old = this branch before J, commit
5cf4715)

crash.js `values`, all new:

| name | value | meaning |
|---|---|---|
| `grabDead` | .12 s | the grab when a hit left less than `carry` |
| `grabLand` | .12 s | the grab at a bad landing (the rider was in the air when the fall began) |
| `carry` | 5 m/s | what a hit has to leave the rider with for the body to go over the tips or to roll |
| `askew` | .9 rad | how far from round a flip lands for the fall to start in the roll |
| `swerve` | 4 1/s | rate a sliding body comes round to its new way after a knock (times `clamp(speed/4)`) |
| `bank` | [2.5, .45, .35, .3] | body down at the bank: rad/s it is turned back along the run; share of the speed taken; s it is taken over; rad in off the bank it is turned to |
| `deep` | [1.2, .08] | m/s2, and per m/s: drag of the deep snow off the side on a body, times `r.off` |
| `spinUp` | 3 rad/s | stepping round to face down the run before setting off (x 1.5 hurried) |

crash.js `begin(r, side, how)`:
- `hit` = the cause is a solid, as before. New `dead = hit && r.speed <
  carry` (r.speed is what the hit left; `how.speed` is still the impact).
  If `dead` and `choose()` said tumble, the kind is chosen again with speed
  0 (so forward, back or side), but both skis are still thrown and a board
  still has to strap in. `s.over` (over the tips) is never set when `dead`.
- New `land = how.kind==='land' && r.contact===false` (a landing: physics
  calls `tumble` before it sets `r.contact`).
- New `turned`: for skis at a landing with `r.axis` 2 (back flip) or 3
  (front flip), the flip as a roll over the front, `(axis 3 ? r.flip :
  -r.flip) mod 2 pi`; else 0. `flipped = askew < turned < 2 pi - askew`; then
  kind = tumble, `phase = 'roll'` from the start, `s.roll = turned`, grab 0.
- New `fore`: -1 for a ski tumble begun going backwards (`cos((r.switch ?
  pi : 0) + r.spin) < 0`), else 1.
- `s.grab` = 0 if flipped, else `grabLand` at a landing, else `grabDead`
  if dead, else `grabHit` for a hit, else `grab`.
- New state fields: `swing` (rad; what knocks have turned the slide's
  heading by that the figure has not yet come round to; added to the skid
  angle, decays), `flipped` (bool), `fore` (1 / -1), `told` (bool: `down`
  has been sent), `reel` (0..0.7: how far the reel pose comes on in the
  grab, `.7 * clamp(s.grab / grabHit)`, so a short grab shows less of it),
  `shed` (m/s the bank has still to take) and `shedding` (m/s2 it takes
  it at).

crash.js `step()`:
- `down` is sent on the first step out of `grab` whatever the way out
  (a flipped landing has no grab): `if(phase != 'grab' && !told)`.
- `s.swing *= 1 - clamp(dt * k)`, k = `swerve * clamp(speed/4)` while
  moving (grab, fall, roll, slide), 0 at rest, 3 after.
- `roll` ends toward `restRoll(board, fore)`: skis fore 1 -> 3 pi/2 (as
  before), fore -1 -> pi/2; board unchanged. `laid()` multiplies the ski
  roll by `fore` (`ax = -a * fore`).
- going from `up` to `walk`, a skier with `r.switch` set is turned round:
  `r.switch = false; s.yaw += pi; r.yaw = s.yaw` (the figure does not
  move: stance.js adds pi for switch).
- `walk` -> `clickin` prompt: 'Click in: hold any control to hurry' (was
  'Click in'; still 'Click in' under Quick recovery).
- `turn`: old `s.yaw += clamp(ahead - s.yaw, -5*rate*dt, 5*rate*dt)`; new
  `s.yaw += clamp(wrap(ahead - s.yaw), -w, w)`, `w = (quick ? 5*rate :
  spinUp * mix(1, rate, .5)) * dt` (rate is 1, or 2 hurried); it ends when
  `|wrap(ahead - s.yaw)| < .03`.
- loose ski `fend()` and walker `round()`: every solid counts except
  `kind 'person'` (and `'net'` for the walker); it was only "firm" ones.

crash.js `slide()`: on the snow the deceleration gains `down * r.off *
(deep[0] + deep[1]*speed)` and, while `s.shed > 0`, `s.shedding`; in the
air a moving body with `s.shed > 0` loses `min(shed, shedding*dt)`.

crash.js `skid()`: 0 whenever `s.foot` is set (was: in walk and clickin
only); `+ s.swing` in the grab and after.

crash.js poses: the pose cache is keyed by 0, 1 or 2 skis off (was 2 or
not). With a ski off, side, back and forward (not over the tips) falls use
the sat-up key `satUp` (the tumble's old `sit`) and get up from `squat`,
and are not propped on an elbow. Reel hands: side `hands(o, [.78, .36,
-.3], [.5, 1.38, -.38])` (was `[.9, .42, -.05], [.75, 1.55, -.1]`);
forward and ski tumble `hands(o, [.85, .95, -.5], [.7, 1.45, -.55])` (was
both at `[+-.75, 1.15, -.7]`). `pose()`: `out.on` in the grab and fall
uses `s.reel` where it used .7; `out.tracks` is false when a ski is off;
new output field `out.settle` (0..1: how far the body's lowest point has
been put on the snow; equal to `out.on` except in a flipped roll, where
`on = max(.02, smooth(0, .25, age))`, `settle = smooth(0, .12, age)` and
the pivot goes from the flip's middle `[0, .95, 0]` to the roll's over the
same .25 s).

crash.js new exports:
- `swerve(r, from)`: called by physics after the bank and the solids, with
  the heading from before them. If the body is moving and `r.yaw != from`:
  `by = wrap(r.yaw - from); r.skid -= by; s.swing = wrap(s.swing - by)`.
- `banked(r, along, side, dt)`: `along` = the run's direction, `side` = +-1
  the bank's side. Only while moving. `if(r.collision <= 0 && r.speed > 1)
  { r.collision = 1.2; s.shed = bank[1]*r.speed; s.shedding = s.shed /
  bank[2] }`; `out = wrap(r.yaw - along) * side; if(out > 0) r.yaw -= side *
  min(out + bank[3], bank[0]*dt)`.
- `low(r)`: 0..1, how far the head is down: grab `.25*smooth(0, s.grab,
  t)`; fall `mix(.25, 1, smooth(0, 1, t/drop))`; roll, slide, rest, strap
  1; up `1 - smooth(.3, 1, t/span)`; else 0.

physics.js `tick()`:
- `heading = r.yaw` is kept before the bank block; after `hitSolids`:
  `if(r.crash && r.yaw !== heading) crash.swerve(r, heading)`.
- bank block: `if(r.crash) crash.banked(r, c.direction(r.d), sign(edge),
  dt)`, else the old bounce.
- in the air `tricks.air` is not called while `r.crash`.
- landing: with `r.crash` set, `emit('land', 0)` (was `r.air`),
  `r.dropped = false`, and `tricks.land` is not called (no style event).

camera.js `chase()`:
- `heading = r.crash ? r.yaw + r.crash.swing : r.yaw`; while down `off =
  asin(sin(heading - direction))` (facing up the hill counts as facing
  down it), else `heading - direction` as before.
- helmet view: follows `heading - .12*busy*off`; before the glide, the
  kept angle is moved by whole turns to within pi of the aim (s.yaw winds
  up on foot and is reset when the rider sets off). New kept value
  `eyeDown` = glide of `low(r)` at rate 9: eye height `mix(riding height,
  .45, eyeDown)`, floor above the snow `mix(.62, .42, eyeDown)`, pitch
  `+ .18 * eyeDown`.
- follow / wide view: the look-ahead `lead` uses `sin(heading - a)` while
  down (was `r.yaw - a`).

stance.js `read()`: `k.skew` and `k.travel` leave `r.crash.swing` out (see
Part 1's J note), so a knock is not posed as a skid or a turn.

rider.js (see also Part 1's J note): `fallen()` puts the lowest point on
the snow by `fall.settle` (was `down`); a pole lying on the snow keeps
`p.lay` (rad, heading over the snow, + toward +x from straight ahead) and
`p.lain` (bool) per arm: it starts as the way the pole hangs, is drawn
toward the forearm's heading by `smooth(.08, .2, forearm's length over the
snow) * smooth(.3, .8, lie) * smooth(.3, .6, fall.elbow)`, moves at most
`poleSwing` 5 rad/s, and the pole is laid along it.

### 3. Tests

**J**, existing tests changed (two, one line each):
- `tests/tricks.test.js`, "a flip that lands short eases upright over a few
  frames instead of snapping": its last assertion asked that the figure be
  upright again within 0.6 s of a front flip landed 2.4 rad short. That is
  the thing the play-test reported as wrong (stood up, then fell). It now
  asserts that the fall has taken the turn over (`r.crash.flipped`, the
  flip spring at 0). The assertions before it (no snap: under .4 rad in a
  frame; still well over at the snow) are unchanged and pass.
- `tests/camera.test.js`, "the camera stays above the snow...": the length
  of tape recorded for the park run is 900 s (was 560 s). The weaving bot
  jumps every 9 s whatever is under it, lands most of them badly and
  crosses the halfpipe from wall to wall; how long it takes swings by
  minutes with any change to a fall (487 s before J, 416 to 687 s with
  `grabLand` between .08 and .14). The checks themselves (the camera above
  the snow, inside the nets, out of the trunks, over the whole run) are
  unchanged and pass.

**J** added 12 tests to `tests/falling.test.js` (45 in all, about 9 s);
each fails on the code before J: a sliding body is not bounced by the
bank; the bank that begins a fall does not turn the figure or throw its
hands (under .15 m in a frame; .54 m without the stance.js lines); no pole flips
in a skis-on get-up (under .3 m a frame); the short way round after
fetching a ski (wound 0, 1, -2 and 3 turns); a hit that stops the rider
dead (40, 63, 90 km/h: forward, not over the tips, no roll, down in 0.12 s,
facing steps under .06 rad); a flip not round at the landing (four cases,
one switch: in the roll at once, the neck never above 1.25 m, no step over
.3 m); a landing short of a spin or a cork; a body thrown off the snow
while down is not a jump; the cameras through a fall (follow and eyes);
marker poles turn a ski and a walker; a switch faller on foot; the
Click-in prompt and the reel not a T.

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

- **J**: what a fall costs in a race is unchanged (4 to 10 s to get up
  with the skis kept; 30 to 90 s with a ski off, 11 to 23 s hurried), and
  nothing on the race screens says that Quick recovery exists. For the
  owner to decide.
- **J**: the camera test's park bot (jumps every 9 s) can spend minutes in
  the halfpipe; its run time says nothing about a player but swings from
  416 to 687 s with small changes to a fall.
- **J**: a board, or a cork (`r.axis` 1), landed part of the way over does
  not start in the roll: it gets the short grab and the eased flip spring
  only, so for a few frames the figure turns toward upright as it goes
  down.
- **J**: a skier who fell riding switch with the skis kept still sets off
  switch; only a rider who has to walk is turned to face forward. An
  over-the-tips fall while riding switch still goes over the tips.
- **J**: in the squat of a skis-on get-up a pole sweeps half a turn over
  the snow in about half a second as it is gathered (it used to flip in a
  frame); in a fast tumble a pole tip still reaches 26 m/s.
- **J**: a body that hits a wall dead folds at its foot; it does not
  bounce back off it, and the wall is not leaned on.
- **J**: the helmet view goes down and comes up with the head but does not
  roll with a tumble or turn over with a flip landed on the head.
- **J**: a body at the bank is turned along the run and slowed; it does
  not ride up the bank or roll back off it.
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

## Part 3: other skiers

Files: `src/folk.js` (nearly all of it), and small listed changes in
`src/solids.js`, `src/scenery.js` and `src/crowd-rig.js`. One existing
assertion changed in `tests/people-release.test.js`. New tests in
`tests/folk-manners.test.js`. (This section is as of the third round:
what the reviewers found in the first two and what was done about each is
in 1b and 1c; sections 2 to 4 describe the code as it now is.) Nothing in maps, story, jobs, saves or
anything online-facing. `place()`, `folkPlan()`, the queue, school groups,
standing people, the walker and co-op are as they were; `folkAt()` gives
the old result for everyone who has no reaction going.

### 1. What changed and why

The owner's list was four things. Each is below with the number a reader
can check.

**A hit only when bodies touch.** A person was hit 0.70 m from their
centre (their 0.30 m plus the rider's 0.40 m "body", which is really the
reach of a ski). Against a person the rider is now `shoulder` = 0.30 m
wide, so two grown people touch at 0.60 m between centres, a child
(size 0.62) at 0.49 m, and a figure standing by a hut (0.32 m) at 0.62 m.
Props keep the full 0.40 m.

What counts in a hit with a skier who is moving is now how fast the two
close, not how fast the rider is going. Catching a skier doing 10 m/s at
16 m/s is a 6 m/s bump: the rider staggers and is slowed to about the
skier's pace. Over 8 m/s closing the rider falls (the same 8 as before),
and goes on falling with half of what they closed at, not stopped dead as
against a post. That is only when at least half of the closing speed is
the rider's own: a rider who is standing, or going slowly, and is run
into from above is staggered and shoved, and it is the skier who goes
over. The queue, people at the side and the walker have no
velocity and are the posts they always were.

**Skiers steer gently away.** A skier on the piste who has a rider closing
on them from behind at 3 m/s or more, 3 s or less away, on a line that
passes within 3.5 m, stops their own turns and holds a line. Nobody
behind can be seen, and a rider turns, so where the rider will pass is
taken to be somewhere between where they are across the piste now and
where one more second of their heading takes them. Only when all of that
stretch is to one side of the skier do they ease away from it, to 2 m
from it, by at most 1.4 m. While it lies across them (the rider is
crossing behind) they hold the line they have and move no further. With
the rider dead behind they go on the way they were swinging; with no
swing they give the rider the wide side of the piste. The side is looked
at again every tick, so if the rider comes past on the side they were
easing to, they ease back. They never steer toward where the rider is or
is heading. The sideways push is capped at 2.5 m/s² and 1.5 m/s. The
swing of a turn they were already in is checked as hard as their own
turns pull at their hardest, and never less than 5 m/s²: they finish the
turn they are in, which carries them no further than half the width of
their own turns, and hold from there. (Until the third round the check
was 5 m/s² for everyone. On a wide bowl a skier's own turns are 4 m
either side at up to 19 m/s sideways, and one who began to hold in the
middle of such a turn coasted up to 30 m across the piste, into a rider
standing there.) Nobody is
moved further out than 93 % of the piste's half width, nor nearer than
1 m to its edge (the edge poles stand up to 0.44 m inside it; down a
piste that narrows they come in with that line, however fast it does),
and what `clearPath` pushes them out of is slid round, not jumped. One
second after the rider is past their own turns come back in from nothing,
over one turn's length of their run and never in less than a second,
about a middle that eases back to the plan's. They are not thrown back
into whatever turn the plan is in by then. Once where they are, how they
move, which way they face and how they lean are all the plan's again,
they are exactly the plan (the entry is deleted).

The same rule the other way round: a skier coming down on a rider who is
slow or lying in the snow goes round them (up to 2.4 m over, since they
can see the rider the whole way down), and so do the skiers above another
skier who is lying in the snow or sliding down it. Nobody comes back onto
a rider who is standing where their own line would take them: they keep
what they moved over by until the rider has gone.

Measured: a rider on a fixed line passing 0 to 1.5 m from a skier's line
at 8 m/s closing is passed at 1.4 m or more between centres with no
touch (test). The second round's reviewer wrote a harder pilot than the
one used before, and these are its numbers on the code as it now is. It
chases each skier on all 45 runs and aims to pass beside where the skier
really is (their dodge included, seen 0.35 s late). Aiming 1 m beside
them on the side toward the middle of the piste it touches 11 of 184
(6.0 %); 1.5 m beside, 0 of 191. Aiming 1 m beside on whichever side is
nearer, 22 of 196 (11.2 %); 1.5 m beside, 2 of 193. Aiming 1 m and 1.5 m
beside the line the skier is holding, 11 of 201 and 4 of 196. (The scout
measured 14 % and 10 % before any of this. The first two rounds' own
pilot gave 2.6 % at 1 m.) In the last second before that pilot is level
with a skier within 3 m of its line, 5 of 167 skiers travelled more than
0.3 m toward it (the most 0.73 m: the end of the turn they were in) and
70 more than 0.3 m away. A metre between centres is 40 cm between two
pairs of shoulders. Most of what is left is the pilot weaving at 10 to
23 m/s that close to a skier making quick short turns, and skiers who
are pulling up at the side and no longer answer.

A rider standing on the piste where the skiers turn, on all 45 runs:
213 skiers held a line for them; while holding, 21 travelled more than
1 m toward the rider, none more than 3 m, the most 2.78 m (239, 49, 16
over 3 m and 30.56 m before the third round).

**A skier who is hit falls and gets up slowly.** From 4 m/s closing a
skier who is run into goes down; under it they stumble (arms out for
0.6 s, pushed aside at 40 % of the closing speed). The fall is run by
Part 2's `crash.js`, the same code as the player: a stand-in for the
rider state is begun with `crash.begin` and stepped with `crash.step`,
`crash.skid` and `crash.slide` at 120 Hz. So they have the grab (0.3 s
off a person), the 0.5 s going down, a slide that slows on the slope
under them, lying still, sitting up and pushing up (3.6 s on skis, 2.2 s
on a board), then the 1.2 s look round. Nobody presses for them, so after
lying still 1.6 to 2.8 s (by their place in the plan, no random) one
press of jump is fed in and they get up unhurried. The player's Quick
recovery is not used: `crash.step` is given no options (`o` is null) and
the stand-in has no `quickup`; its last argument, `manual` (the player
chooses when to push off), is false. Measured over 228 falls, from
stopping to moving: 5.5 s at the least, 7.3 s in the middle, under 7.8 s
for nine in ten (19 s for one who was knocked again while down). They set off sliding
with their own velocity plus half the closing speed, at no more than
12 m/s. On a steep pitch the 0.3 s of the grab can add to that (about
12.7 m/s was the most measured, over the 12.5 m/s where the player's ski
comes off), which does nothing here: the gear list is emptied at the start, so
there is no loose ski and no walk. The lean of the turn they
were in goes over the first third of a second, not at once.

A body sliding toward the side of the piste is slowed over the last
1.2 m before the line nobody is moved beyond (soft snow at the side, not
a wall) and stops there, 1 m or more inside the edge. They stand up on
the spot they lie on: there is one such line for people on their feet and
people on the snow, so there is no step between the two.

A body that is still sliding is solid to the other skiers as the rider
is: who it slides into stumbles, or from 4 m/s between the two goes down
as well, and the body loses what it closed at.

They are drawn doing it. The crowd's figure has no bones, so the vertex
shader got one more per-figure input, `fall` (arms out, sit, lean, bend),
and the figure is rolled onto its side by its matrix. `lying` in folk.js
is the table of poses: thrown about, lying on the side with knees bent,
sat back, on hands and knees, sat up on the hip beside the skis, crouched
over the feet. They are blended on crash.js's own clocks.

Getting up, their own clock has stood still (`lag`). It is moved to the
moment their plan has them level with where they now stand, what is left
sideways eases out, they set off from a stand over 2 s and ski 15 %
faster than planned until they are back on the plan's clock; then the
entry is deleted and they are the plan again to the last digit. No jump
anywhere: the test checks every tick for a step of more than 16 cm or a
turn of more than 5 degrees.

One who reaches the bottom of their run while still late goes out of
sight there as everyone does, comes out at the top as late as they went
in, and is the plan again once caught up. One who comes to rest in the
last 8 m of their run or past it (where the plan has nobody in sight)
stands where they got up until the rider is 270 m away.

While they lie there the rider can hit them: at the middle of the body,
0.5 m radius. How high they are is how they are drawn (`h`): about
0.53 m at the shoulder lying on a side, 0.61 m sat back, 1 m sitting up,
1.7 m again as they stand. The rider's hop is 0.40 to 0.46 m and does
not clear a body; a jump off a roller does.

Someone already in the snow is not a post. Hit again at 4 m/s closing or
more (by the rider or by another sliding body) they are shoved along the
snow with half of what the two closed at, go flat again over a third of
a second if they had begun to sit up, then lie still and get up afresh.
At 15 m/s closing they moved 1.3 to 4.9 m. Under 4 m/s nothing happens
to them. A skier who was only bumped and is knocked down a moment later
keeps the arms the bump threw out; they come in as they would have.

**Tracks stay in the snow.** Every skier on the piste leaves two thin
lines (9 cm wide with soft edges, 24 cm apart), every boarder one (26 cm
wide), and a body sliding after a fall three scrapes. A line is a
shadow, not paint: the snow under it is drawn darker and a little bluer
(multiplied by 0x9bb0e1, at 62 % where the line is solid), so it is a
groove in any light. (Until the third round the lines were one fixed
pale blue, which in shade, at dusk and under the lamps at night was
lighter than the snow they lay on.) Measured in a night picture: the
snow in a line is 0.77, 0.82, 0.93 (red, green, blue) of the snow beside
it. In fog a line fades out with distance. While snow is falling the ski
lines are 1.6 times as wide and fainter (40 %), a boarder's 1.18 times
as wide: grooves in soft new snow, not pencil lines. One mesh, a ring of
flat pieces laid on the snow as it is drawn: 1.5 m long on a straight
line, cut as short as 0.5 m wherever the path bends by 5 degrees, and
0.6 m on a mogul field; each piece is lifted by what its middle would
otherwise be under the snow, so no part of a line is beneath it. It is
drawn in one pass (measured in the real renderer: one draw call more
with the lines than without; 2 triangles a piece). Honest numbers: the
ring holds 16,000
pieces at high detail, 10,000 at medium (the default), 5,000 at low. The
busiest run measured (Suncrest, 30 skiers) uses about 73 pieces a second,
so the default ring keeps 2.3 minutes of everyone's lines and the high
one 3.6 minutes; a busy mogul run (Tussock) uses 82 a second (2 minutes);
a quiet run uses under 20. A 79 s ride of Suncrest uses 5,800 of the
default 10,000. When the ring is full the oldest pieces are overwritten,
not faded. When the detail setting makes the ring smaller in the middle
of a run, the newest pieces are the ones kept. Lines are
only laid for skiers the crowd is drawing: up to 260 m below the rider
and 162 m above. They are kept for as long as the mountain stays loaded
and are gone when it is loaded again.

**How it is stepped.** All of the above is one small piece of state per
course (`moods`), a few skiers at a time. `solids.js` already asked "who
is near" every physics tick through `course.people`; it now hands the
rider over too, and `scenery.js` passes that to `heed(course, run,
rider)`, which steps everyone who is off their plan from the last call's
run time to this one (a sixtieth of a second at a time, if the run clock
went on by up to 2.5 s with no tick, as when the rescue job loads its
sled). A picture drawn between two ticks (a 144 or 240 Hz screen) has
them where the last tick left them plus the plan's own movement since. No frame time, no `Math.random`: the same ride
twice gives the same crowd to the last digit (test, with different frame
times and detail). `folkAt` and the drawn `Crowd` both read what `heed`
left, so who is drawn is who is hit.

### 1b. Second round: what the reviewers found

Each was checked against the code and re-measured before anything was
changed. All were real.

- **A step and a 100 m/s velocity as a fallen skier stood up near the
  edge.** Two limits disagreed: a body was kept 0.4 m inside the edge,
  someone standing inside 93 % of the half width, so on standing up they
  were moved up to 0.84 m in one tick, and their velocity was that step
  over the tick. A rider beside them was thrown at 50 m/s. Now one line
  (`bound`) for both; anyone beyond it (their plan had them there, or
  they went down there) keeps what they had (`e.out`) and is brought in
  no faster than 1.5 m/s; the velocity is what they really moved by,
  never over 18 m/s. Measured over 486 falls: 381 steps before, 0 now.
- **Easing toward the rider** (33 of 183). The side was chosen once from
  a single predicted line. See "Skiers steer gently away" above: 2 of 184
  now.
- **Flicker on fast screens.** A frame between two ticks drew a holding
  skier with the plan's own lean and heading (up to 0.56 rad of roll and
  0.76 rad of yaw from one frame to the next at 144 Hz). The tick now
  leaves what they are off the plan by (`dx`, `dd`, `dyaw`, `droll`) and
  the frame adds it to the plan at its own time: 0.07 and 0.02 rad.
- **The lean snapped upright at the hit.** Eased now (`e.lean`).
- **`clearPath` threw a skier from one side of a pole to the other, and
  the edge was a wall.** Nobody is moved within 1 m of the edge, so off
  their plan they are clear of its poles; what `clearPath` still does is
  kept in what they are off by, so they slide round. A sliding body is
  slowed over the last 1.2 m (above).
- **The lines looked like tape, and cost two draw calls.** One pass now
  (they were drawn from both sides), soft edges from a small texture,
  paler, and curved where the skier turns (the bend between pieces at the
  99th percentile was 13 to 27 degrees; it is 6 to 11).
- **On moguls 1 piece in 8 was under the snow.** 0.6 m pieces there: on
  the two mogul runs measured none of the sampled points is under the
  drawn snow now; on the sharpest bumps found (Kitakaze) 2 pieces in 100
  still dip a centimetre or two at their middle.
- **The others skied through someone lying there.** They see a body as
  they see a stopped rider and go round it; a sliding body knocks into
  them (above). A ski school goes round its own instructor at 1.4 m or
  more.
- **A late skier vanished at the bottom and stepped back up the hill; one
  early stepped the other way; `stay` lasted the whole run.** See the two
  cases above (`gone`, and `stay` ending once out of sight).
- **A rider standing still was knocked down by the crowd** (7 falls in
  648 minutes of standing in the way, and 62 touches). The rider now only
  falls by their own speed; skiers pulling up at the side still go round;
  nobody comes back onto a standing rider. Measured again: 16 touches and no fall of the rider (of 1,497 skiers
  who passed within 3 m; 9 of the 16 went down themselves).
- **The caps on the push were never reached in the tests.** A test now
  starts a skier in every part of their turn and finds exactly 2.5 and 5.
- **The rescue job's 1.9 s with no tick reset everyone.** Stepped through
  now; over 2.5 s is a new run.
- **Side-by-side seats** (two players on one device each keep their own
  crowd). Not fixed: the two games are two frames with no shared state.
  It is on the list in 4.
- Two wrong statements in this file (a test's name, and "one draw call"
  for what was two) are put right.

### 1c. Third round: what the reviewers found

Two reviewers again (one looking at pictures as a ski instructor would,
one reading the code). Each point was reproduced with their own scripts
and mine before anything was changed, and measured again after.

- **Skiers coasted into a rider who was standing or slow** (the one
  medium). Real: 239 lines held for a standing rider over the 45 runs,
  16 of them travelling more than 3 m toward the rider while "holding",
  the worst 30.56 m. The cause was the 5 m/s² cap on checking a swing:
  the plan's own turns pull far more than that (half of all skiers over
  5, one in ten over 17, on Grizzly Bowl up to 89 m/s² as the plan is
  written), so a skier told to hold in the middle of a turn could not
  stop the swing they had. Now the check is as hard as their own turns
  pull (`swing`), and where they will come to rest (`rest`) is what is
  compared with the rider's line. After: none over 3 m, the most 2.78 m.
- **The lean snapped when a skier was the plan again** (33 such moments
  in the measured rides stepped by more than 0.2 rad). The lean lagged behind the
  plan's and the entry was dropped whatever it was. Now their share of
  each change in the plan's lean is theirs at once and only the rest is
  eased, and the entry is kept until the lean is the plan's to 0.02 rad.
  After: 730 such moments, the largest step 0.05 rad.
- **Leaning at a full carve while setting off after a fall.** The lean
  was the plan's whatever the pace. It goes by the square of their share
  of the planned pace now, and they do not ease sideways faster than
  that share either: under 0.07 rad in the first third of a second.
- **Someone lying in the snow was a post.** A second hit did nothing to
  them. See "not a post" above.
- **A hop does not clear a body.** Not a bug, and more so now: a figure
  on its side is half a metre high at the shoulder and a hop is 0.40 to
  0.46 m. What was wrong was the 0.6 m for every pose; the height is the
  drawn figure's now (1 m sitting up).
- **The lines were lighter than the snow in shade and at night, pencil
  thin in falling snow, and 1.3 % of them dipped under a mogul.** All
  three real. See "Tracks" above: multiplied, wider in snowfall, lifted
  at the middle (no piece under the snow on the mogul runs tested).
- **Bumped and then knocked down, the arms dropped in one frame.** The
  fall zeroed what was left of the stumble. It runs on now, under
  whatever the fall does with the arms. The largest step of any pose
  value from one frame to the next over 228 falls is 0.07 (was 0.42).
- **Back to their own turns, a skier swung wider and faster than the
  plan** (code review: up to 13.9 m/s sideways against the plan's 11.5).
  What they were off the plan by was eased out on top of the plan's own
  swing. Their turns regrow from nothing now (`own`): 4 s after the
  rider is past, the fastest sideways on the four runs measured is
  3.20, 6.50, 9.87 and 11.43 m/s against the plan's own 3.20, 6.29, 9.80
  and 11.49.
- **Lowering the detail kept the oldest lines and dropped the ones
  behind the skiers now.** `Trails.resize` keeps the newest, in order:
  all 125 pieces in the last 200 m are still drawn (it was 1).
- **At the side of a piste that narrows quickly a skier off their plan
  was left outside the line, and outside the piste** (up to 1.8 m). The
  limit on how fast they are brought in was measured from the middle of
  the piste; it is measured from the line itself now.
- **A skier leaving their plan after a gap in the clock (up to 2.5 s)
  got the average velocity over the gap, uncapped.** Always a tick's
  worth of their plan now, capped at 18 m/s, and at the very top of
  their run their own pace down the hill.
- **Nothing tested that the crowd's lines and hooks are freed.** A test
  does now (geometry, material, texture, `course.people`,
  `course.knock`).
- **The list of who was looked at kept the last rider and course alive
  after `heed` returned.** Emptied at the end of every call.
- **Wrong or missing in this file**: "never faster than 12 m/s", "the
  `quick` argument", the height of a body, and the port notes for
  `sprawl`, entering, the spring along the hill, when an entry is
  dropped, how a lying figure is laid on the slope, and the `lying`
  table. Put right in 1 and 2.
- **A pilot that means to miss still touches a few** (6 % aiming a metre
  beside the skier's centre). Not changed; measured again above. The
  reviewer's own reading is that it is the pilot's 40 cm, not the
  crowd's. Still on the list in 4.
- **The answer is to this device's rider only, and stops when the ticks
  stop.** Not fixed, and not fixable inside Part 3's rules: the first
  needs the crowd's state sent between players (online-facing), the
  second needs the crowd stepped by frame time. Both stay in 4.

### 2. For the Unreal port

Every function and constant changed, file by file. Old value first.

**`src/solids.js`**

- New `export const shoulder = 0.3` (m). `body` stays 0.4.
- `hitSolids`, props loop: `contact(o, r.x, r.d)` is now
  `contact(o, r.x, r.d, o.kind==='person' ? shoulder : body)`.
- `hitSolids`, people: `c.people(r.d-1.5, r.d+1.5, r.time)` is now
  `c.people(r.d-1.5, r.d+1.5, r.time, r)` (the rider is handed over).
  Each person may now carry `vx`, `vd` (m/s), `down` (bool) and `r` (m,
  their own radius). Height to clear: `1.7 * s` is now
  `(p.h ?? (down ? 0.6 : 1.7)) * s` (third round: `h`, m for a grown
  person, is how high they are as drawn, from `sprawl`; folk.js gives it
  for everyone who is down, so the 0.6 is only a fallback). Radius: `0.3 * s` is now `p.r ?? 0.3 * s`,
  and the rider's side of the contact is `shoulder`, not `body`.
- New constant `personFall = 8` (m/s) naming the old literal 8.
- `meet`: new branch first, for a person who has a velocity
  (`o.vx != null`):
  - `wn = vn - (o.vx*nx + o.vd*nd)`: closing speed along the contact
    normal (negative when closing).
  - on a fresh touch with `wn < 0`: `c.knock(o.i, r, nx, nd, -wn)`.
  - if not `down` and `-wn > 8` and `vn <= 0.5*wn` (`vn` is the rider's
    own speed along the normal, negative into them: at least half of the
    closing is the rider's): the rider falls. Velocity becomes
    `v - 0.5*wn*n`; `r.collision = max(r.collision, 1.2)`;
    `tumble(r, sign(nx)||1, emit, {kind:'person', speed:-wn, dir, what:'person'})`
    with `dir` = `'front'` (`'back'` if riding switch) when the rider's
    heading points into them by more than 0.8, else `'side'`;
    `emit('solid', -wn)`; `r.touchT = 0.45`.
  - otherwise, if `vn < 0 && wn < 0`: `m = 1.2 * max(wn, vn)`, velocity
    becomes `v - m*n` (yaw kept if the result is under 0.5 m/s).
  - on a fresh touch, not `down`, `wn < 0`: `k = clamp(-wn/3)`;
    `r.speed *= 1 - 0.3*k`; `r.wobble = max(r.wobble, 0.75*k)`; say
    `'person'`.
  - The old branch is unchanged for people with no velocity.

**`src/scenery.js`** (`Lift` constructor and `dispose`)

- `c.people = (d0, d1, run)` is now `(d0, d1, run, r)`: with a rider it
  calls `heed(c, run, r)` before `folkAt`.
- New hook `c.knock = (i, r, nx, nd, w) => knock(c, i, r, nx, nd, w)`,
  removed again in `dispose()`.

**`src/crowd-rig.js`**

- `batch()`: new per-instance attribute `fall` (4 floats) beside `motion`
  and `look`: `[arms 0..1, sit 0..1, lean rad (+ forward), bend rad (same
  sense as a roll of the whole figure)]`. All zero is the old figure.
- Vertex shader, skier and boarder only: new `lieDown(p, w)` applied to
  the position after `animatePerson` and to the normal. By joint zone:
  shin and thigh are a two-bone leg from the ankle (height 0.133 m) to
  where the hip now is, knee at 0.51 m, hip at 0.885 m in the bind pose;
  the hip moves by `sit * (-0.70 m up, -0.42 m forward)`; boots and skis
  stay. Arms turn about the shoulder (0.20 m out, 1.314 m up) by
  `arms * 1.2` rad. Everything above the hips moves with the hip, pitches
  by `lean` about it and tips by `bend` about it. A boarder's legs fold
  in the figure's x (they stand across it).
- `person(m, matrix, look, phase, speed, edge, child)` gains an 8th
  argument `fall` (array of 4, or left out). Program cache key `crowdV2`
  is now `crowdV3`.

**`src/folk.js`**

- `place()` also returns `sway` (m: how far their own turns have a skier
  out to the side of their mean line now) and `v` (m/s: their planned
  pace; their speed along the hill is 1.14 times it). Both 0 for anyone
  not cruising. Nothing else in its result changed.
- `folkAt(c, t, d0, d1, level, shift)`: for a skier with a reaction, on
  the tick `heed` ran for, the entry is `{x, d, s, i, vx, vd, down, r, h}`
  from the reaction (x, d are the middle of the body when lying; `h` is
  undefined unless they are falling or down).
  Everyone else is `{x, d, s, i}` as before.
- New `export const manners` (units in the code comments): `see 45 m`,
  `ahead 25 m`, `closing 3 m/s`, `creep 0.8 m/s`, `stopping 0.95`,
  `soon 3 s`, `wide 3.5 m`, `keep 2 m`, `room 1.4 m`, `round 2.4 m`,
  `firm 2.5 /s`, `over 1.5 m/s`, `push 2.5 m/s²`, `check 5 m/s²`,
  `calm 1 s`, `back 1.6 /s`, `edge 0.93`, `clear 1 m`, `berm 1.2 m`,
  `most 18 m/s`, `skip 2.5 s`, `down 4 m/s`, `thrown 7 m/s`,
  `fast 12 m/s`, `stumble 0.6 s`, `shove 0.4`, `lie [1.6, 1.2] s`,
  `away 2 s`, `catchUp 0.15`, `body 0.5 m`, `sight 270 m`, and from the
  third round `again 1 s` (the least time their own turns take to come
  back in) and `flat 0.35 s` (someone hit again in the snow goes from
  how they were to flat over this). `check` is now a floor: see `swing`.
  (Second round:
  `creep`, `stopping`, `clear`, `berm`, `most`, `skip`, `sight` are new;
  the gap that makes a new run was a literal 0.5 s; the share of pulling
  up past which a skier no longer answers was a literal 0.5.)
- `bound(c, d) = max(0.5, min(edge*half(d), half(d) - clear))`: the
  furthest from the middle of the piste anyone off their plan is put,
  standing or sliding.
- New `export function heed(c, run, r)`. Per course state
  `{clock, by: Map(index -> entry), live: [entries], eye}` (`eye`: the
  `d` of the last rider handed over). `dt = run - clock`. If `dt < 0` or
  `dt > skip`, everything is cleared. Otherwise every live entry is
  advanced through `dt` in steps of at most 1/60 s (one step for a
  normal 1/120 tick). Then the threats are listed: the rider (if there
  is one and the run has not ended) and, for every entry that is down
  (`f` and `down`), its `as` record `{x, d, speed, yaw, e}` (the body's
  middle and how it slides). Every cruising skier with no entry gets one
  if they are within 3 m of the rider in both x and d, or if they are
  shown, not past `stopping`, and closing on any threat
  (`closing(gap, w)`: `|gap| >= 0.3`, same sign, `|w| >= closing` for a
  threat coming from above (gap > 0) or `>= creep` for one below,
  `|gap| <= see` or `ahead`, `gap/w <= soon`; `w = threat.speed *
  cos(threat.yaw) - 1.14*v`). For a body the look is only from `ahead`
  above it to level with it.
- Then, for each entry: if within 3 m of the rider in both x and d,
  `seen = T`; and if they are off their line (`off != 0`), on their
  feet, the rider is slower than `closing`, and their planned place
  (`x - off`, `d - od`) is within `keep` of the rider, they hold where
  they are (`hold = true`, `goal = from = rest(e)` if they
  were not holding; `till = T + calm`). Then the threat they will be
  level with soonest (`soon(e, threat)`: `gap/w` with `w = threat.speed
  * cos(threat.yaw) - e.vd`, or never if they are down, `stay`, `gone`,
  past `stopping`, or the threat is their own body) is handed to
  `notice`. Last, the list of threats is emptied (nothing keeps the
  rider or the course alive between calls).
- `swing(c, e)` (m/s², third round): how hard a skier checks a sideways
  swing they have. `w = 2*pi*1.14*e.v/a.wave` (rad/s of their turns:
  `e.v` is their planned pace times `rate`, `a.wave` the length of one
  of their turns in metres of run); `swing = max(check, a.af * half(d) *
  (1 - k) * w*w)`, the peak sideways pull of their own turns. Kept in
  `e.check`, set on entering and every tick in `advance`.
- `rest(e)` (m from their mean line): where they come to rest across the
  piste if they begin to hold now. With `v = |vy|`: `y + sign(vy) *
  (min(v, over)/firm + max(0, v² - over²)/(2*e.check))`.
- `enter(c, plan, i, a, q, T)`: a new entry as the plan has them at `T`.
  Velocity from the plan's place one tick (`1/120 s`) earlier, whatever
  `dt` was: `went(e, p.x, p.d, 1/120)` (capped at `most`) and `vy =
  (q.sway - p.sway)*120`. If the plan does not show them a tick earlier
  (the very top of their run): `vx = 0`, `vd = 1.14*q.v`, `vy = 0`.
- Entry fields (third round): `mid`, `vmid` (m, m/s: the middle of what
  they do sideways, from the plan's mean line, and its speed), `own`
  (0..1: how much of the plan's own turns they are making), `v` (m/s:
  planned pace times `rate`), `check` (m/s², `swing`), `proll` (rad: the
  plan's roll last tick), `qx` (m: the plan's x last tick), `h` (m),
  `was[5]` (pose and `lay` as drawn at the last hit), `ease` (s left of
  easing from `was`), `hits` (how many times they were hit again while
  down).
- Entry fields: `i`, `s` (size), `lag` (s their clock is behind),
  `rate` (1 = planned pace), `off`, `voff` (m, m/s sideways off the
  plan), `od`, `vod` (m, m/s along the hill off the plan), `y`, `vy`
  (m, m/s from their mean line), `xc` (m, the mean line's x), `k` (the
  plan's pulling-up share), `psway`, `acc`, `hold`, `who` (the threat
  the line is held for), `side` (+1/-1/0), `goal`, `from` (m from the
  mean line), `till` (s), `seen`, `stun` (s), `turn` (rad eased out),
  `f` (the stand-in rider while down), `rest` (s to lie), `stay`,
  `gone` (out of sight at the bottom or top by their own clock), `lean`
  (rad: what is left of the lean they had when hit), `out` (m beyond
  `bound` they are allowed, only ever shrinking), `dx`, `dd`, `dyaw`,
  `droll` (what they are off the plan by as drawn), `as` (above), and
  what is read outside: `x`, `d`, `yaw`, `roll`, `speed`, `vx`, `vd`,
  `bx`, `bd` (body centre), `down`, `r`, `phase`, `pose[4]` (the `fall`
  attribute), `lay` (rad, roll of the whole figure), `lift` (m the
  figure is raised when on its side).
- Velocity (`went`): `(x - last x)/dt`, `(d - last d)/dt`, scaled down
  to `most` if longer.
- `notice(c, plan, e, r, T, tau)`, the line a threatened skier holds. If
  `e.who` is not this threat, `who = r` and `hold = false`. `p` = their
  plan at their own clock `tau` on; `mine = p.x - p.sway -
  center(p.d)`. `now = r.x - center(r.d) - mine`; `then = now +
  (sin(r.yaw)*r.speed - slope*cos(r.yaw)*r.speed) * min(tau, 1)` with
  `slope = (center(r.d+1) - center(r.d-1))/2`; `lo`, `hi` the smaller
  and larger. `me = goal` if holding, else `rest(e)`; `at = y +
  vy*|vy|/(2*e.check)` (where they could stop sideways); `reach` = 0 if
  holding, else `a.af * half(d) * (1 - k)` (their own turns). Nothing
  happens if `min(me, at, -reach) - hi >= wide` or `lo - max(me, at,
  reach) >= wide`. Starting to hold: `side = 0`, `out = max(0, |x -
  center(d)| - bound)`, `from = goal = me` clamped to `bound + out`
  either side of the middle of the piste (in their own measure, `mid =
  center(d) - xc`), or to where they are if that is further.
  `side = +1` if `at - hi > 0.3`, `-1` if `lo - at > 0.3`, else 0; and
  if 0 with `hi - lo < 0.6`: the side they already have, else
  `sign(at - (lo+hi)/2)` if over 0.15, else `sign(vy)` if `|vy| > 0.3`,
  else toward their own edge (`own = sign(-mid)`) if there is 1 m of
  room there, else 0. If `side == -own` and they are below the threat
  and `k > 0.5`: 0. With a side: `goal` moves only that way, to
  `(hi or lo) + side*keep`, at most `room` from `from` (`round` if the
  skier is above the threat). With none: if `side*(goal - at) > 0`,
  `goal = at`. `goal` is clamped as `from` was; `till = T + calm`.
- Holding (in `advance`): if `k >= stopping`, `goal = at`.
  `want = 2*firm*(clamp(firm*(goal - y), -over, over) - vy)`; the limit
  is `firmly(want, vy, dt, e.check)`: `push`, or if `want` opposes `vy`,
  `min(e.check, max(push, |vy|/dt))` (a check never carries through
  zero); integrate `vy`, `y`. While holding `own = 0`, `mid = y`,
  `vmid = vy`.
- Returning (third round; it was the hold's rule on `off`, `voff`): if
  `own < 1`, `own += dt * min(1/again, 1.14*e.v/a.wave)` (one turn's
  length of their run, at least `again` s). The middle eases to the
  plan's: `most = over * min(1, rate)`; `want = 2*back*(clamp(-back*mid,
  -most, most) - vmid)`; limit `firmly(want, vmid, dt, e.check)`;
  integrate `vmid`, `mid`. Then `y = mid + smooth(0,1,own) * sway`
  (`sway` is the plan's own turn at their clock) and `vy = (y - last
  y)/dt`. Always: `off = y - sway`, `voff = vy - dsway`.
- Along the hill (anyone with `od` or `vod`, set by `rejoin` and by
  `clearPath`): `vod += clamp(-back²*od - 2*back*vod, -push, push)*dt`;
  `od += vod*dt`. Their place is the plan's `(x + off, d + od)`.
- Heading (third round): `fast = max(2, 1.14*e.v)`; `pvx` = how fast the
  plan's own x moved this tick (`(q.x - qx)/dt`, 0 on the first tick);
  `yaw = q.yaw - (atan2(pvx + voff, fast) - atan2(pvx, fast)) + turn`
  (the middle term only if the planned pace is over 0.5 m/s): turned
  from the plan's heading by the angle between the way the plan moves
  across the hill and the way they do.
- Lean (third round): `share = (hold ? 0 : smooth(0,1,own)) * min(1,
  rate²)`; `lean = clamp(-atan(share*tan(-q.roll) + acc/9.8), -0.55,
  0.55)` (`acc` is the sideways push of the hold or the return, m/s²);
  `had = roll + share*(q.roll - proll)`; `roll = clamp(had + (lean -
  had)*clamp(8*dt), -0.6, 0.6)` (on the first tick `roll = lean`);
  `proll = q.roll`. Stumbling (`stun > 0`): `pose[0] = sin(pi*stun/
  stumble)`, `pose[1] = 0.1*pose[0]`.
- When an entry is dropped (they are the plan again): not holding, `lag
  == 0`, `rate == 1`, not seen within 3 m of the rider for 0.3 s, `stun
  <= 0`, `|off| < 0.02 m`, `|voff| < 0.05 m/s`, `|od| < 0.02`, `|vod| <
  0.05`, `|turn| < 0.02 rad` and (third round) `|roll - q.roll| < 0.02
  rad`.
- `advance`, the edge: `mid = center(d)`, `side = sign(x - mid)`,
  `out = min(out, max(0, |x - mid| - bound))`. If `|x - mid| > bound +
  out` and they are further out than their plan: `x` is brought to the
  nearest of the plan's x and that limit, but no more than `over*dt`
  nearer than they were last tick. (Third round: "where they were" is as
  far beyond `bound` as they were at last tick's place, measured from
  `bound` here: `mid + side*(bound(d) + (last x - center(last d))*side
  - bound(last d))`. It was measured from the middle of the piste,
  which left them outside a piste that narrows faster than 1.5 m/s.)
  `off`, `y` follow, `e.mid = y - own*sway`; what speed they had toward
  the edge is zeroed (`vy`, and `vmid`).
- `advance`, solids: only if they are off the plan. `clearPath` is run
  on where they are; what it moves them by is added to `off`, `y`,
  `mid`, `od`, and any speed into it is zeroed (`vmid`, `vod`, and `vy`
  if holding).
- `advance`, out of sight: if the plan at their own clock is hidden, and
  they are on time or the plan at the real time is hidden too, the
  entry is dropped. Otherwise `gone = true` and everything they were
  off by is zeroed; they are not drawn, not in `folkAt`, cannot be
  knocked, and their clock goes on catching up. The first tick the plan
  at their own clock shows again they are placed on it with velocity
  `(0, 1.14*v*rate)`.
- `advance`, `stay`: the entry is dropped once neither the spot nor the
  plan's place at the real time is within `sight` of `eye` along the
  hill.
- What a tick leaves for the frames between ticks: `dx = x - plan x`,
  `dd = d - plan d`, `dyaw = wrap(yaw - plan yaw)`, `droll = roll - plan
  roll` (the plan at their own clock).
- New `export function knock(c, i, r, nx, nd, w)` (nothing for an entry
  that is `stay` or `gone`). Third round, first: someone who already has
  a stand-in `f`. Under `down` (4 m/s) nothing. Otherwise, if they are
  down or their crash phase is `grab`, `fall`, `roll` or `slide`: the
  body's velocity becomes `own - 0.5*w*n`, capped at `fast`; if that is
  over 0.3 m/s the heading follows it and the change is added to `turn`
  (eased out, so the figure comes round, not snaps); `keep(e)` (below);
  and if the phase was not one of those four (lying still or getting
  up): `phase = 'slide'`, `t = press = slid = across = 0`, `stopped =
  false`, and `rest = lie[0] + lie[1]*hash(i, 3 + ++hits)` (a new time
  to lie still). Someone on their feet again in all but name (`f` but
  not down, in `up` or `turn`) falls afresh as below, with `keep(e)` in
  place of `lean = roll`, and `hits` counted. Then as before: under
  `down` a stumble
  (`stun = max(stun, stumble - stun)`, a sideways kick of
  `-nx*w*shove` added to `vmid` and `vy`); else the stand-in rider `f`
  is built at the skier's
  place with velocity `own - 0.5*w*n` (capped at `fast`) and
  `crash.begin(f, side, {kind:'person', speed, dir})` where `dir` is
  `'front'` if struck from behind at `thrown` or more, `'back'` if from
  behind more gently or from in front, `'side'` otherwise. Then
  `f.crash.gear.length = 0; f.crash.over = false`; `lean = roll`;
  `out = max(0, |x - center(d)| - bound)`. `stun` is no longer zeroed
  by a fall (third round).
- `keep(e)` (third round): `was = [pose[0..3], lay]`, `ease = flat`.
- Down (`fallen`): each tick `stun` and `ease` run down by `dt`; then
  `crash.step(f, c, press-or-idle, dt, noop, null, false)`, the skid eased toward `crash.skid(f)` at 7.1 /s,
  `crash.slide(f, f.speed, slope, dt)` with the slope along the slide
  measured over 0.9 m. Then the berm: `o = f.x - center(f.d)`,
  `left = bound + out - |o|`, `vo` = the speed toward that side; if
  `vo > 0` and `left < berm`, `min(vo, vo²/(2*max(left, 0.05))*dt)` is
  taken off it and `f.speed`, `f.yaw` are made again from what is left.
  Then the move, clamped to `bound + out` (and `out` shrinks to what
  they are still beyond `bound`), and out of solids. `turn *=
  exp(-8 dt)`, `lean *= exp(-7 dt)`; the figure's roll is `lay + lean`.
  If `f.speed > 0.5`, `bowl` (next). `press` (jump) is fed only when the
  phase is `rest` and its clock has reached `rest`.
- `bowl`: for every other cruising skier who is not down or `gone`
  (their entry, or their plan if they have none and are near), touching
  when the body's middle is within `r + 0.3*s` of them: `wn` = the
  body's velocity less theirs along the line between them; if
  `wn < -0.3`, `knock(c, j, null, n, -wn)` (they get an entry first if
  they had none), the body's velocity loses `k*wn` along the normal
  (`k = 0.5` if they went down, else 1) and the change of its heading is
  added to `turn`; the body is moved out of them by the overlap.
- Rejoin: search `lag` in 0.1 s steps (up to 60 s either way, then 24
  bisections) for the moment the plan is level with where they stand;
  `off`, `od` are what is left; `rate = 0` and rises to
  `1 + clamp(2*catchUp*lag, -catchUp, catchUp)` over `away` s; `dx`,
  `dd`, `dyaw`, `droll` are set to `off`, `od`, `turn`, `-plan roll`;
  `mid = off`, `vmid = 0`, `own = 1`, `proll` and `qx` from the plan,
  `h` undefined, `ease = stun = 0`. If
  the search runs into the end of their run first (the plan's place
  jumps by more than 40 m), or the plan is hidden at the moment found,
  `stay = true`.
- New `export const lying`: rows `[arms, sit, lean, bend, roll]` per fall
  kind and station. `bend` and `roll` are times the side they went down
  on (+1 their own right; a board: always +1). The table:
  - `side`: reel `[1, .14, .05, -.15, .32]`, rest `[.12, .72, -.75, 0,
    1.36]`, sit `[0, .9, .25, -.62, .75]`, push `[.15, .45, .8, -.12,
    .22]`. `tumble` uses `side`.
  - `back`: reel `[1, .3, -.35, 0, 0]`, rest `[.22, 1, -1.05, 0, .1]`,
    sit and push as `side`.
  - `forward`: reel `[1, .2, .55, 0, .1]`, down `[.25, .6, 1.05, 0,
    .35]`, rest, sit and push as `side`.
  - `toe` (board): reel `[1, .15, .4, 0, -.2]`, rest `[.2, .5, .3, 0,
    -1.1]`, mid `[.1, .5, .55, 0, -.5]`.
  - `heel` (board): reel `[1, .3, -.3, 0, .15]`, rest `[.35, 1, -.45, 0,
    .3]`, mid `[.1, .6, .5, 0, .1]`.
- `sprawl(f, e)`, on crash.js's clocks (`s = f.crash`, `t = s.t`):
  - `grab`: stand to `reel` by `0.8*smooth(0, s.grab, t)`.
  - `fall`: from 0.8 of `reel` to `rest` (a forward fall: to `down`
    blended to `rest` by `smooth(0,1,s.round)`) on `v = u*u*(3-2u)*u`,
    `u = t/values.drop`.
  - `slide`, `roll`, `rest`: `rest` (forward: `down` to `rest` by
    `s.round`); while sliding the snow knocks the body about:
    `a = clamp(f.speed/9)*smooth(0, .3, t)`, `w = s.age*8.3 + s.seed*9`,
    `arms += .25*a*(.5 + .5*sin(1.6w))`, `lean += .09*a*sin(w)`.
  - `up` (`u = t/s.span`): on skis `rest -> sit` by `smooth(0,.34,u)`
    until 0.45, `sit -> push` by `smooth(.45,.72,u)` until 0.72, `push
    -> stand` by `smooth(.72,1,u)`; on a board `rest -> mid` by
    `smooth(0,.5,u)`, then `mid -> stand` by `smooth(.5,1,u)`.
  - `turn`: standing.
  - `pose = row[0..3]` (bend times the side), `lay = row[4]` times the
    side. Third round: if `ease > 0`, pose and `lay` are blended from
    `was` by `smooth(0,1, 1 - ease/flat)`; if `stun > 0`, `pose[0] =
    max(pose[0], sin(pi*stun/stumble))`.
  - `lift = 0.17*s*|sin(lay)|` (m the figure is raised so its lower side
    lies on the snow).
  - What can be run into: `laid = clamp(1.4*pose[1])` (0 during the
    grab); on skis `reach = laid*s*0.55*sin(lay)`, `behind = laid*s*(0.3
    + 0.35*max(0, -sin(pose[2])))*|cos(lay)|` (both 0 on a board); `bx =
    x - cos(yaw)*reach - sin(yaw)*behind`, `bd = d - sin(yaw)*reach +
    cos(yaw)*behind`; `down = laid > 0.5`; `r = mix(0.3, body, laid)*s`.
  - Third round: `h = (0.885 - 0.7*pose[1] + 0.8*cos(pose[2])) *
    |cos(lay)| + 0.34*|sin(lay)|` (hips, the 0.8 m above them leant
    over, rolled onto the side, where it is the 0.34 m of the shoulders:
    1.685 standing, 0.53 on a side, 0.61 sat back, about 1 sitting up).
  - The figure's roll is `lay + lean`; its heading is `pi - (f.yaw +
    f.skid) + turn` (`- f.skid` on a board; the crowd's yaw is pi less
    the rider's).
- New `export const moved = c => [...]`: the live entries (read only).
- New `export const trail = {cap:[5000,10000,16000], step:1.5 m,
  turn:0.5 m, bend:0.087 (sine of 5 degrees), bump:0.6 m, gap:0.12 m,
  ski:0.09 m (was 0.07), board:0.26 m (was 0.24), body:0.17 m,
  lift:0.022 m, snow:1.6 (third round: how many times as wide the ski
  lines are while snow is falling; a board's line `1 + 0.3*(snow - 1)`
  times), color:0x9bb0e1 (third round; what the snow under a solid line
  is multiplied by), opacity:[0.62, 0.4] clear and snowing,
  soft:[0, .5, .95, 1, 1, .95, .5, 0]}`,
  `export function snowAt(c, x, d)` (the height of the snow as drawn:
  linear between the mesh's rows and columns) and `export class Trails`
  (`lay(i, x, d, s, kind, t)`, kind 0 skis, 1 board, 2 body; `flush()`).
  A piece is laid once the skier is `step` from the end of their last
  one (`bump` on a course with moguls), or already at `turn` if the way
  to where they are now bends from the last piece by more than `bend`.
  The material is drawn from the top side only (every piece is wound
  facing up), not written to depth, with `soft` as the alpha across each
  piece's width (an 8 by 1 texture, linear; uv 0..1 across, written
  once). Third round: it is multiplied onto what is already drawn, not
  blended over it: the result is `snow * mix(1, color, alpha)` with
  `alpha = opacity * soft * (1 - fog)` (three.js `MultiplyBlending` with
  `premultipliedAlpha`, `toneMapped: false`, and the fog chunk replaced
  so that fog takes from the alpha: `exp(-density²*depth²)` or `1 -
  smoothstep(near, far, depth)`). In Unreal: a translucent decal-like
  material in Modulate blend mode. "Snow falling" is `course.m.snowing`
  if set, else `course.m.weather === 3` (as powder.js Tracks). Each
  piece's four corners are on `snowAt + lift`; then all four are raised
  by `max(0, snowAt(middle of the piece) - mean of the four corners'
  snowAt)`. `resize(cap)` (third round): keeps the newest `min(count,
  cap)` pieces in the order laid, moved to the start of the ring, the
  next write after them.
- `Crowd`: owns a `Trails`; `update()` draws anyone with an entry where
  the entry has them, passes `pose` to `person()`, rolls and lifts a
  lying figure, and lays everyone's lines. A figure with a pose and a
  `lift` is placed at `heightAt + lift` and, besides its own roll, is
  rolled onto the slope across it: `+ atan2(heightAt(0.8 m to its right)
  - heightAt(0.8 m to its left), 1.6) * min(1, lift/0.1)`; its pitch is
  the slope along its heading over 1.6 m, as for anyone on skis.
  `setDetail()` also sets the ring's size (`trails.resize`). `late` = the frame's run time less the last tick's
  clock. On the tick itself (`|late| < 1e-6`), and for anyone down or
  `stay`, the entry's own place, heading and roll are drawn (a sliding
  body is moved on by its velocity times `late`, at most 1/60 s).
  Otherwise the plan at the frame's time by their own clock, plus `dx`,
  `dd`, and `dyaw`, `droll` times `exp(-2.5*|late|)`. `gone` is not
  drawn. A falling figure is given `lean` as its edge angle.

### 3. Tests

Existing tests changed (one assertion, as agreed):

- `tests/people-release.test.js`, "normal impact decides graze or crash
  for each fixed obstacle and for people": a person is now touched 0.30 m from their own edge, not
  0.40 m. The rider is placed `human ? 0.27 : 0.37` m inside (was 0.37)
  and must end at least `human ? 0.299 : 0.399` m out (was 0.399).

New, `tests/folk-manners.test.js`, 36 tests, about 9 s. From the first
round:

- a hit only when bodies touch (0.59 m yes, 0.61 m no; child; hut figure;
  a lying body's own radius, and a jump clears it);
- closing speed decides (6 m/s bump, 16 m/s fall, 16.9 against 17.1 at a
  skier doing 9, a brush, and a person with no velocity is still a post);
- nobody far from the rider changes: more than 60 m off everyone is
  exactly `place()`; queue, standing people and walker always;
- skiers steer gently away (five lines, caps on push, speed and
  acceleration, never across the rider, on the piste, back on plan; the
  rider in it now heads along the piste, not along the map's axis);
- a skier coming down on a stopped rider goes round (over 1.5 m);
- the fall and get-up by Part 2's rules (phases in order, each time
  span, the slide slowing every tick, 4 to 10 s from stopping to moving,
  drawn poses, no loose gear, no jump, back on plan to the last digit);
- a bump under 4 m/s is a stumble;
- the same ride twice is the same to the last digit; a new run is clean;
- who is drawn is who is hit;
- tracks: two lines behind skis, one behind a board, on the drawn snow,
  kept for a three-minute ride, nothing lost between two pictures (a
  piece is now 0.45 to 3.1 m long, was 1.4 to 3.1);
- a fall leaves its mark;
- the figure's `fall` attribute and the `lying` table.

From the second round, one for each thing mended:

- knocked to the side they stop short of the edge and stand up where
  they lie (skis and board, three speeds: no step over 16 cm on any
  tick, the velocity is the real movement and under 18 m/s, 1 m inside
  the edge, slower for the berm);
- a rider stood beside a skier who is getting up is not thrown (the real
  `tick`);
- a frame between two ticks at 60, 144 and 240 Hz: roll under 0.14 rad,
  heading under 0.06 rad, place under 0.2 m from one frame to the next;
- never toward the rider (one-sided lines, a rider crossing behind, dead
  behind and then past on the side they chose: they turn back);
- the caps are what holds them (14 starts through a turn: the largest
  push is 2.5 and the largest check 5 exactly);
- a standing or slow rider run into from above is staggered, not felled,
  and still falls by their own speed;
- the run clock going on 1.9 s with no tick is stepped through; 2.6 s is
  a new run;
- the ski school goes round its instructor lying in the snow (only the
  one hit is down, every pupil holds a line for the body, nearest 1.4 m);
- a sliding body is solid to the others (three runs: someone goes down
  with it or stumbles, nobody is ever inside it, everyone gets up);
- late at the bottom: out of sight, out of reach, not drawn, out at the
  top, the plan again, never a step back up the hill;
- at rest at the bottom of their run or past it they stand (standing,
  drawn, can be run into) until the rider is 270 m away;
- the lean eases at the hit (under 0.035 rad a tick) and the figure is
  drawn with it;
- the lines: one side, a soft-edge texture, every piece facing up, 99 in
  100 joins bend under 12 degrees, 0.6 m pieces on a mogul field with
  none below the drawn snow at their middle (third round: it was under
  3 in 100).

From the third round, one for each thing mended:

- a skier in wide fast turns who holds a line finishes the turn they
  are in (Grizzly Bowl: the check is the larger of 5 m/s² and their own
  turns' pull, and they stop within the width of those turns);
- nobody coasts across the piste at a rider standing on it (three wide
  runs, two minutes each, stood where the skiers turn: nobody who holds
  for them travels further than half their own turn and the room to go
  round);
- back to their own turns: the turns come in from nothing over a turn's
  length, never faster sideways than 1.15 times the plan's own fastest,
  and the lean is the plan's when the entry is dropped;
- the lean follows the plan's from edge to edge while a skier is watched
  but on their plan, and is under 0.07 rad for the first third of a
  second of setting off after a fall;
- bumped and then knocked down: the arms that were out stay out, no pose
  value steps;
- someone lying in the snow is not a post (shoved along, flat again from
  sitting up with no step, lies still and gets up afresh; under 4 m/s
  nothing);
- how high someone in the snow is (`h` for each pose; a hop does not
  clear them, a jump does; sitting up 1 m);
- down a piste that narrows quickly someone off their plan at its side
  comes in with it (Headwall), never nearer the edge than a metre;
- a skier leaving their plan has a tick's worth of velocity whatever the
  gap in the clock (1/120, 0.5 and 1.9 s), never over 18 m/s, and their
  own pace at the very top of their run;
- a smaller ring keeps the newest lines;
- the lines are a shadow (the multiply material, fog on, 1.6 times as
  wide in falling snow, never under the snow on a mogul field) and are
  freed with the crowd (geometry, material, texture, and the two hooks
  on the course).

Changed in the earlier tests of this file, each for a reason:

- "steer gently away" compares the check with the skier's own
  (`e.check`), which is 5 or more; "the caps" test still finds exactly
  2.5 and 5 on the run it uses, where no skier's turns pull over 5.
- The fall test picks a skier with nobody within 8 m (a sliding body
  now knocks into people, and a second hit moves it), allows a slide of
  up to 60 m, and discounts the plan's own turning only while the skier
  is on their feet.
- The clock-skip test waits until the body has lain a second, so the
  skip lands in lying still, not in the slide.
- "On the snow" allows a piece to stand up to 4 cm proud (the lift at
  the middle of a piece over a bump).
- The ring test: lowering the detail and raising it again keeps the
  newest lines and their order.
- The old mogul assertion (under 3 in 100 below the snow) is now none.

### 4. What still looks wrong

Looked at in the real renderer, all three rounds: an overtake from the chase
camera and from above, a knock-down at 0 to 16 s from close by, from the
chase camera and from above, the tick a fallen skier stands up (mid
piste and at the edge) from above, a ski school with its instructor
down, everyone's lines from the chase camera, from low down and from
above, a mogul run, and the built game on a busy run.

What the third round's pictures show: a rider standing in the middle
of Grizzly Bowl is passed 17 to 35 m off by skiers who stay on their own
wide turns, where one coasted through the spot before. A skier setting
off after a fall stands upright for the first steps. A skier sitting up
who is run into at 13 m/s goes flat over four pictures and slides 3 m,
lies there and gets up; the rider falls beside them. At night, at dusk
on moguls, in sun and in snowfall the lines are darker than the snow
beside them; in falling snow they are soft and wide. In the built game
(Suncrest and Glacier View) they read as ski tracks from the chase
camera, a good deal plainer than before in shade.

What the second round's pictures show: the tick a skier stands up is
the same picture as the tick before, mid piste and beside the edge
poles (a body knocked hard at the side slid to 1.7 m inside the edge,
turned along it and stopped), and they set off from there. A ski school parts round its
instructor sat in the snow, some each side, about 2 m off. The last
pupil knocked down slides straight on beside the line while those ahead
ease off it. A skier stood with two friends at the side of the piste and
knocked over lies at their feet and gets up beside them; the friends do
not look round. The lines are thin pale curves that follow each turn;
side by side with the rider's own track they are plainly the lesser
thing.

- The lying figure reads as a person in the snow, not a doll tipped
  over: knees bent, sat on the hip, on hands and knees. But it is one
  rigid upper body. The arms never reach the snow to push, the poles
  stay stiff in the hands, both legs fold the same, the head does not
  turn. Everyone who falls the same way lies the same way.
- The others go round someone lying in the snow as they go round a
  stopped rider: on a straight held line, 1.4 m or more away, and only
  those above who are closing at 0.8 m/s or more. A skier who is moving
  and touches a body at rest has no reaction at all (only a body that
  is itself sliding knocks into people). Two skiers on their feet still
  pass through each other, as they always did.
- While a skier holds a line for the rider they go dead straight with no
  lean for two or three seconds. It is correct but a little stiff.
- A school group answers one by one. A child who moves over or is
  knocked down leaves the snake and the rest ski on; the child catches
  up afterwards. The pupils go round a fallen instructor each on their
  own line and then follow nobody until the instructor is back.
- With the rider dead behind and nothing to choose a side by, a skier
  eases toward their own edge of the piste. A real skier would more
  likely just hold.
- A pilot that weaves behind a skier and aims a metre beside their
  centre still touches 6 % of them (11 % aiming at whichever side is
  nearer; 0 to 2 % aiming a metre and a half beside). A metre between
  centres is 40 cm between shoulders, and nothing in this round changed
  it.
- A skier holding a line still finishes the turn they are in: up to
  2.8 m toward a rider standing there (21 of 213 more than 1 m). They
  check that swing as hard as their own turns pull, and on the widest
  bowls the plan's own turns pull many g (Part 3 does not change the
  plan), so the check there is as abrupt as the plan's own turn is.
- For a second or so after the rider has passed, a skier's turns are
  smaller than their plan's while they come back in. It is smooth, but
  they are up to a turn's width from where the plan has them for that
  long.
- A hop (0.4 m) does not clear someone lying in the snow (0.5 m at the
  shoulder, 1 m sitting up). Only a real jump does.
- Someone in the snow who is run into again at under 4 m/s does not
  move at all. Over it they are shoved and lie still again for the full
  time, so a body in a busy line can be kept down a long while (19 s
  was the longest measured).
- On a fresh save the rider is a snowplough beginner at 15 to 25 km/h,
  slower than the crowd, so in the built game it is the skiers who come
  past the rider and go round. Overtakes from behind only start once the
  rider has learned to carve.
- A skier who is late after a fall skis 15 % fast until they are back on
  the plan's clock. After 8 s down that takes about a minute, and they
  may pass through others on the way. If they reach the bottom of their
  run first they go out of sight there and come out at the top still
  late.
- A skier who comes to rest in the last metres of their run stands where
  they got up for as long as the rider is within 270 m: at the bottom of
  a run that can be the rest of the run.
- A rider standing in the fall line is still touched now and then by a
  skier whose plan has them pulling up just there (16 touches in 648
  minutes of standing there, 1 in 94 of those who pass within 3 m, as
  measured in the second round; the third round's four minutes stood on
  each of the 45 runs, 903 skiers answering, had no touch). It is a stagger, never a fall.
- The plan itself (not Part 3) turns a skier by up to 170 degrees in one
  tick as they come to a stop at the side; it shows on anyone, answering
  the rider or not.
- The answer is to this device's rider only. In co-op each player sees
  the crowd move for themselves, not for their partner, and a skier one
  player knocked down is still skiing on the other's screen. The same on
  one device with two seats side by side: each half has its own crowd.
- When the ticks stop (finish, pause) someone lying stays lying and
  someone who had moved over carries on with what they were off by.
- The rider can be run into by a skier who notices them too late
  (stopped just under a roller, say). That is a stagger and a shove.
- The tracks are flat pieces that darken the snow under them, with soft
  sides: no real groove, no rim, no snow thrown up. In the built game
  they read as ski lines from the chase camera for 50 m or more, from
  above and from across the hill. Close to, they are still plainly
  thinner and flatter than the rider's own. Because each line darkens
  what is under it, lines that cross or lie on one another add up with
  no limit: where a ski school has gone down nearly one path there is a
  braid of lines with dark blue knots, darker than before this round.
  In sun a single line is a strong blue against bright snow; a real
  track there would be fainter. They are not snowed over (in falling
  snow they are only drawn wider and fainter from the start). On a
  mogul field a piece is lifted to clear the bump under its middle, so
  its ends can stand up to 4 cm proud of the snow.
- A skier far ahead has only the line they have laid since they came
  within 260 m; the rider passes the start of it long before reaching
  them, so it is not seen from the chase camera, but a free camera would
  see lines that start from nothing.
- When the ring is full the oldest lines go at once, not faded. Riding
  down that is far behind. Standing still on the busiest run it happens
  to lines 2.3 minutes old (about a minute at low detail; 2 minutes on a
  busy mogul run).

Tried and dropped:

- A spring toward the new line with the push and the damping capped
  separately. It settles at 0.5 m/s sideways whatever the gap, so a
  skier coming down on a stopped rider passed 0.9 m from them. Replaced
  by a wanted sideways speed with the push capped.
- Measuring the rider's line in world x. On a curving piste the skier
  moved toward the rider. Now both are measured from the middle of the
  piste, scaled by its width where they will meet.
- Running the rider's heading straight on for the whole time to the
  meeting. No better against the chasing pilot (10 of 201 hits) and it
  swings 10 m with every turn the rider makes.
- A sideways speed cap of 2 m/s: more hits by the chasing pilot (11 of
  197), which overshoots a skier who moves that fast. 1.5 is kept.
- (Second round.) Reading the rider's line by running their heading
  straight on for the whole time to the meeting, as well as the one
  second: a rider well clear on a diagonal made skiers hold for no
  reason. One second of it is kept.
- (Second round.) Easing toward the middle of the piste when the rider
  is dead behind: that is the side a rider passes on.
- (Second round.) Letting a body that slid past the end of its run ski
  on from there: it skied 6 to 9 m below where everyone else goes out
  of sight. It stands now.
- One broad band for the slide of a body. It looked painted on. Three
  thin scrapes now.
- Laying the lines on `heightAt`. They dipped under the drawn snow
  between the mesh's rows; `snowAt` follows the mesh.
- Sending only this update's pieces to the GPU. Two updates before one
  picture lost the first, and the lines came out dashed. The stretch
  written since the last real upload is sent now.
