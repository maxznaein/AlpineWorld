# Real motion: changes

## Part 1: legs and skiing pose (skis; the snowboard is untouched)

Two rounds. Round 1 rebuilt the legs from the boots up. Round 2 (this text describes the result of both) fixed what
two reviews of round 1 found: a nodding trunk, a body that snapped across at every edge change, a pole plant that
jabbed, a tuck with the poles through the back, cut-scene poses that had changed, and a hockey stop that was not one.
All "old" values below are the code before either round (commit 8e2cca1); "new" is the code now.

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
  the inside hand of the turn to come: one swing of about a fifth of a second, the basket coming round the outside of
  the hand a hand's width off the snow, a touch of 0.07 to 0.11 s beside the front of the ski (about 0.65 m ahead of
  the boot), and away. It is driven by a spring, so it has no steps; it is not made on a rail, in a tuck, a stop, a
  plough, the air, or riding switch. Other players' figures make it too (it no longer needs `r.edgeRate`, which is
  not sent).
- **Tuck.** Hips 0.14 m behind the ankles (0.29 before), knees 96 degrees, back flat, fists together under the chin
  so the face is clear, poles back along the body in a V that stays 0.21 m or more clear of the spine (round 1 put
  them through the pack).
- **Hockey stop.** From 12 m/s or more the skis are 63 to 69 degrees across within half a second, narrow, and they
  stay across until the skier has stopped. Edge angle about 30 degrees, hips into the hill, trunk leaning back up it, chest facing the way down.
  This needed two lines of `physics.js` (below). Stopping distance and time are within 1 % of before (13.8 m against
  13.9 from 12 m/s; 34.0 against 34.2 from 22 m/s).
- **Stood about** (the menu, the dressing room, the held poses of a cut scene: crouch, sit, lean) the trunk is as it
  was before either round: below 0.4 m/s the old trunk pitch is used, blending to the new one by 3 m/s.

### 2. For the Unreal port

`src/physics.js` (a neighbouring file; skis only, two lines in `tick()`, about lines 127 to 132)

- New state field `r.stopFrom` (m/s): the speed when the brake went on. Set where `r.skidSide` is set:
  `if(brake&&r.brake<.05){r.skidSide=…;r.stopFrom=speed}`. It is not saved and not sent to other players.
- `check` (the skid angle a stop steers to, radians): `board?1.10:.91*smooth(5,15,speed)` ->
  `board?1.10:1.2*smooth(5,13,brake?max(speed,r.stopFrom||0):speed)`.
- Effects outside the pose: `r.skid` in a stop reaches 1.2 where it reached 0.5 to 0.9, so snow resistance in a stop
  is a few percent higher (the stopping distances above) and the snow thrown by a stop (`thrown`, which scales with
  `abs(r.skid)`) is up to a third more.

`src/stance.js`

- `read(r,k)`: new pose input `k.travel` = `r.yaw` (radians, direction of travel; 0 with no state).
- `feet(k,f)`, skis only (the board branch is unchanged):
  - new local `open = max(brake*(1-clamp(abs(skew)*1.5)), plough)` (0..1, how far a wedge is open);
    `wedge = max(open, 1.6*plough)` (same value as before).
  - half-stance `spread`: `.186+.022*speed+.135*max(brake,plough)-.035*tuck+.043*air+.021*mass+.05*wobble`
    -> `.128+.012*speed+.193*open-.02*tuck+.043*air+.03*mass+.05*wobble`.
  - edge roll `amount`: the stop term `skew*(.45*brake-.34*(1-brake))` ->
    `.55*tanh(1.4*skew)*brake-.34*skew*(1-brake)`.
  - fore-aft `p.z`: `s*(.022-.109*lean+.031*air+.056*stroke*plant)` ->
    `s*(-.085*lean-.05*skew*brake+.031*air+.056*stroke*plant)`.
- `stance(r,opts,out)`: no code change; its output moves with `feet()` (ski `x`, `roll`, `bite`, tip and tail).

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
- `Rider.springs` has two new entries: `line` (radians, the direction the chest holds) and `plant` (-1..1, the pole
  plant; + is the right hand).
- `Rider.pose(time,state,mode)`: same inputs, same outputs. Order changed: boots are mounted in a first loop, the
  hips are worked out, then the legs are solved in a second loop. Skis only, unless said:
  - new `moving = smooth(.4,3,r.speed)` (0 with no state); `jolt = speed*rough+.041*pop`;
    `bounce = .0055*breathe+.013*quiet+jolt` (same value as before).
  - new `shift = clamp(2*(edge-lean),-1,1)` (0 on a board or a rail): the edges on their way over ahead of the
    weight, + for a turn to the right coming. New `rise = clamp(1.3*abs(shift))*(1-min(1,abs(lean)))`.
  - new `plantGo = sign(shift)*smooth(.1,.4,abs(shift))*(1-smooth(-.25,0,sign(shift)*lean))*(1-tuck)*(1-air)*(1-brake)*(1-plough)*(1-rev)*clamp(3*speed)`;
    `planting = follow('plant',plantGo, abs(plantGo)<abs(plant spring)?20:14, keep)`.
  - `stance`: `.100*speed+.122*mass+.053*pressure` -> `.02*speed+.02*mass+.012*pressure`.
  - `compress` is split in two. `posture = stance+.052*anticipate+(.22-.08*air)*tuck+.087*prepare+.03*brake+.02*hockey+.139*air+.026*stroke*plant+.09*heel+.045*toe+.15*grab+.05*wobble`
    (old tuck term `.18-.08*air`, old `.07*brake+.07*hockey`; the board keeps `.105*tuck`, `.07`, `.07`).
    `soak = .113*bump+.19*land+.051*load+.05*wobble*shake-.03*rise`. `deepest = (board?.309:.389)+.14*grab+.05*heel`.
    `crouch = clamp(posture+soak,-.014,deepest)` (for a board this is the old value exactly).
  - chest line: `loose = clamp(2.5*speed)*(1-tuck)*(1-brake)*(1-air)*(1-rev)` (0 unless riding skis);
    `straight = (1-smooth(.05,.3,abs(lean)))*(1-smooth(.03,.15,abs(edge-lean)))`;
    `line = follow('line',k.travel, mix(12, mix(1.8,6,straight), loose), keep)`;
    `twist = clamp(.85*(line-k.travel),-.42,.42)*loose*(1-.5*plough)` (radians, + = chest to the right of the skis).
  - hips. Old `(bodySway, pelvisY, back)` is kept only for the board and for the old hip slide (`fallen`). New:
    `roll = -(f.base[0].rz+f.base[1].rz)/2*(1-air)` (edge angle of the two boots together);
    `late = .55*(lean*(1+.36*lean²)-edge*deep)*(1-air)*(1-rail)`; `tilt = roll+.45*tanh(late/.45)`;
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
    `-.09*lean-.28*hockey*sign(skew)+.027*quiet+.07*wobble*sway`.
  - `stanceYaw`: `lean*.238+transfer*.045-.5*skew` -> `lean*.2+transfer*.045+skew*(.35*brake-.5*(1-brake))-.4*twist`.
  - new leg guard, after the hips and before the knees, up to 3 passes, weight `stood = planted*clamp(1-4*down)`:
    for each leg, with `w = hipJoint-ankle`, `bootUp = footRight x toe`, `side = w.footRight`, `high = w.bootUp`,
    `fore = w.toe`, `far = hypot(high,fore)`: `open = .21+atan2(-fore,high)`, `thigh = max(.02,.444²-side²)`,
    `most = .428*cos(open)+sqrt(max(.01,thigh-.1832*sin(open)²))`;
    `over = max over the legs of (far-most)*far/max(.25,high*bootUp.y+fore*toe.y)` where `far>most`;
    `hips.y -= over*stood`; stop when `over<1e-4`. (.21 rad = the least ankle flex; .1832 = .428².)
  - knees: `solveJoint(ankle,hip,bend,…)` -> `solveKnee(ankle,hip,bend,footRight,toe,planted,…)` with
    `planted = (1-air)*(1-grab)*(1-sit)*(1-down)*(1-fallen)` (0 for a board).
  - `shoulderCounter`: `.267*lean+.075*transfer` -> `.1*lean+.04*transfer-twist`.
  - `bodyPitch`: the old expression is kept as `pitch`. For skis
    `poise = asin(clamp((.045+.775*(max(seat,sat)+.06*wobble-.049*stroke*plant)-.165*.428*sin(flexed))/.221,.1,.92))*(1-.25*air)*(1-.75*hockey)`,
    `riding = poise+.05*speed+.66*tuck+.03*land+.115*prepare+.088*stroke*plant+.36*grab+wobble*(.11*shake-.17)`,
    `pitch = mix(mix(pitch, riding, max(moving,hockey)), pitch, fallen)`; then as before `mix(pitch,.04,sit)-(tow?.12:0)`.
  - head `aim`: `watch-.21*lean` -> `watch-.043*lean+.035*transfer+twist`.
  - `plantSide` (per hand `s`): `clamp(.82*abs(transfer)-s*transfer)` -> `max(0,s*planting)`; new
    `swung = min(1,plantSide/.55)`.
  - `armWidth`: `.16+.099*mass+.24*air+.073*brake+.06*hockey+.005*quiet` ->
    `.1+.05*mass+.24*air+.05*brake+.06*hockey+.005*quiet-.3*swung*(1-swung)`.
  - `forward`: `.3+.086*plantSide-.036*brake+s*(.103*edge+.075*transfer)-.29*stroke*plant` ->
    `.33-.06*swung-.036*brake+s*.03*edge-.29*stroke*plant`.
  - `drop`: `-.46+.112*speed+.209*air-.074*edge*s+.026*land+.101*stroke*(1-abs(plant))-.091*plantSide` ->
    `mix(-.44,-.3,moving)+.04*speed+.209*air-.02*edge*s+.026*land+.101*stroke*(1-abs(plant))+.03*swung+.4*swung*(1-swung)`.
  - tuck hands: `(.11*s,.03,-.36)` from the shoulder -> `(-.105*s,-.09,-.47)`.
  - pole: `contact` no longer includes `plantSide`. The old `poleAng` is now `carried`. New
    `basket = mix(palm.y+.018-1.2*cos(carried), .03, min(1,swung/.85))-.06*smooth(.85,1,swung)` (height of the basket
    end above the snow, metres); `poleAng = swung ? acos(clamp((palm.y+.018-basket)/1.2,.05,.997)) : carried`.
    Yaw: `s*mix(.268+.21*plantSide+.13*brake,.15,tuck)+.119*edge+PI*rev` ->
    `s*mix(mix(.268+.13*brake+.3*smooth(.5,1,s*edge),.3,tuck), PI-.85, swung)+.119*edge*(1-swung)+PI*rev`.
- Not touched: `Rider.fallen()`, the `down`/`fall` lines of `pose()` (two of them moved with the loop they sat in,
  unchanged), everything for a board, the chair seat, the tow.

### 3. Tests

No test that existed before this part was changed. `tests/ski-pose.test.js` is new (15 tests, about a second):

- from round 1: stance width against hip width; ankle, knee and hip numbers running straight; linked turns from real
  physics (shin in line with the boot, knees never straight, outside leg longer, inside boot ahead, shoulders level,
  rise and sink, chest swing under half the skis'); a pole plant at every edge change on the correct side; tuck;
  hockey stop; the learner's plough; `solveKnee`; the board figure pinned to the numbers it had before.
- new in round 2: a quiet back over rough ground and a take-off; the body crossing with the weight, not with the
  edges; the pole plant as one smooth swing with one short touch (also as another player's figure, without
  `edgeRate`); nothing left twisted after one turn, round a bend, or on a stalled clock; the menu figure and the held
  cut-scene poses keeping the shape they had before; a carried pole clear of the legs at a high edge.
- round 1 assertions of my own that round 2 changed: "between turns" is now taken where `r.lean` crosses zero
  (the hips cross there, not where `r.edge` does), and the rise wanted in leg length is 5 mm (the hips rise 9 to
  16 cm; the legs lengthen about 1 cm because the ankles stay flexed); the tuck's fists are checked under the chin,
  not in front of it, and the poles clear of the spine; the hockey stop must be more than 60 degrees across and stay
  there to a standstill, with an edge angle under 0.6 rad.

### 4. What still looks wrong

- **The pole plant swings wide.** The pole is 1.2 m and the hand rides at about 1.0 m, so the basket has to come
  round the outside of the hand: mid-swing it is 0.7 to 0.95 m out from its boot, and it lands 0.6 to 0.8 m to the
  side. A real skier does this with the wrist and a shorter pole. On smooth stick turns the basket stays down about
  0.2 s (0.1 on key turns), and long slow turns get only a flick that never touches.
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
- **The trunk still moves a little:** 1 to 2.5 degrees in half a second through turns (0.7 to 1.0 before either
  round). When `physics.js` sets `r.wobble` in one step the arms and trunk jump with it, as they did before.
- **Tuck:** the hips are still 4 cm behind the heels of the boots, not over the middle of them; the poles make a wide
  V behind, not tight along the thighs.
- **Hockey stop:** only a stop begun at 12 m/s (43 km/h) or more goes fully across. From 10 m/s the skis reach 47
  degrees, from 8 m/s 22 degrees with the feet part way to a wedge, and below about 6 m/s it is still the old wide
  wedge (0.57 m). A person stops across the hill from all of those speeds; changing it means moving the `smooth(5,13,…)`
  range in `physics.js`, which changes how slow braking plays, so I left it. The edge angle and the lean build with
  `r.brake` over about 0.3 s. A stop throws up to a third more snow than it did (above).
- **Other players' figures:** with the network's timing jitter the chest can still step 5 to 9 degrees in a frame
  (3.6 to 6.4 before either round; round 1 was 24).
- **Fall poses** (Part 2's ground): `feet()` now sets the boots narrower, so a fallen skier's boots are narrower too.
- **A learner's plough** is unchanged apart from the knees coming in over the inside edges.
- Looked at only in headless Chromium (contact sheets from a fixed rig), not on a tablet and not with a hand on the
  controls. The numbers are from scripted runs (1.3 s and 0.8 s key turns, 1.2 s stick turns, glides at 6, 14 and
  24 m/s, stops from 4 to 22 m/s).
