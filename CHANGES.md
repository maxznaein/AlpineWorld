# Real motion: changes

## Part 1: legs and skiing pose (skis; the snowboard is untouched)

Three rounds; this text describes the result of all three. Round 1 rebuilt the legs from the boots up. Round 2 fixed
what two reviews of round 1 found: a nodding trunk, a body that snapped across at every edge change, a pole plant that
jabbed, a tuck with the poles through the back, cut-scene poses that had changed, and a hockey stop that was not one.
Round 3 fixed what two reviews of round 2 found: the figure snapped upright when the brake was let go, a learner's
stop had stopped being a snowplough, the hockey stop only came from 43 km/h up, the pole plant swept wide and stayed
in the snow, a grab held into the landing popped, the head looked past the hill in a stop, a pole brushed the inside
thigh in slow turns, and another player's pole could jump a metre in a frame.
All "old" values below are the code before any of this (commit 8e2cca1); "new" is the code now.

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
