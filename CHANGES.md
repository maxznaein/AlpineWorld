# Real motion: changes

## Part 1: legs and skiing pose (skis; the snowboard is untouched)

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

What it does now:

- **Feet about hip width.** Boots 0.26 to 0.29 m apart running, up to 0.33 on a high edge, 0.25 in a tuck, 0.28 in a
  hockey stop. Only a wedge (braking at walking pace, a learner's plough) is wide, as before (0.64 m). The two grooves in
  the snow are cut from the same numbers, so they are now that far apart too.
- **The boots set the legs, the legs set the hips.** The boots are mounted first. The hips are put where two legs
  standing in those boots would carry them: up the line the boots lean on (a little less, so the knees go further in
  than the hips), at a leg length that comes from the crouch, and as far behind the ankles as a flexed ankle and the two
  bone lengths say. The knee is then solved in the plane of its boot (`solveKnee`), because a ski boot does not let a
  shin bend sideways. Shin against boot is now 0 degrees sideways through whole linked turns, edge changes included (it was up to 25).
- **Ankles and knees flexed all the time.** Ankles 16 to 24 degrees (36 in a tuck), knees 35 to 55 on the outside leg,
  never under 20.
- **Hips over the boots.** 0.06 to 0.13 m behind the ankles in every riding pose, and the trunk comes forward by as
  much as balances them, so the weight is over the middle of the boot instead of the heel.
- **Hips and knees into the turn, shoulders level.** Shoulder line within 5 degrees of the snow at full edge, hip
  joints tilted 15 to 17. The outside leg is the long one (0.81 to 0.83 m against 0.71 inside), the inside knee folds
  to about 70 degrees and that boot leads by 0.15 m.
- **A small rise between turns, a sink through them.** Legs about 3 cm longer as the edges change than at the apex
  (before, they were 4 cm shorter there); with the lean, the hips come up 0.16 m.
- **A quiet upper body.** The chest holds the line the run has taken over the last second or so, which in linked
  turns is down the hill. In 1.3 s turns at 14 m/s the skis swing through 77 degrees and the chest through 35 (it was 67). On a steady traverse the line comes round to the skis, so nothing stays twisted.
- **Hands forward and apart** (0.6 to 0.7 m apart, 0.45 m ahead of the shoulders, level with each other), and a
  **pole plant** with the inside hand of the turn to come: the basket swings forward as the old edge lets go, touches
  the snow up to 1.0 m ahead of the boots as the skis go flat, and trails again once the new edge has bitten.
- **Tuck.** Hips 0.14 m behind the ankles (0.29 before), knees 96 degrees, back flat, fists together in front of the
  chin (they were 0.6 m apart), helmet under 1.15 m.
- **Hockey stop.** Skis across and narrow, set harder on their uphill edges, hips into the hill, trunk leaning back
  up it, chest still facing the way down.

### 2. For the Unreal port

`src/stance.js`

- `read(r,k)`: new pose input `k.travel` = `r.yaw` (radians, direction of travel; 0 with no state).
- `feet(k,f)`, skis only (the board branch is unchanged):
  - new local `open = max(brake*(1-clamp(abs(skew)*1.5)), plough)` (0..1, how far a wedge is open);
    `wedge = max(open, 1.6*plough)` (same value as before).
  - half-stance `spread`: `.186+.022*speed+.135*max(brake,plough)-.035*tuck+.043*air+.021*mass+.05*wobble`
    -> `.128+.012*speed+.193*open-.02*tuck+.043*air+.03*mass+.05*wobble`.
  - edge roll `amount`: the stop term `skew*(.45*brake-.34*(1-brake))` -> `skew*(.75*brake-.34*(1-brake))`.
  - fore-aft `p.z`: `s*(.022-.109*lean+.031*air+.056*stroke*plant)` ->
    `s*(-.085*lean-.05*skew*brake+.031*air+.056*stroke*plant)`.
- `stance(r,opts,out)`: no code change; its output moves with `feet()` (ski `x`, `roll`, `bite`, tip and tail).

`src/rider.js`

- New export `solveKnee(a,b,pole,right,forward,planted,lower,upper,out)`: ankle `a`, hip `b`, the boot's own right and
  forward axes, `planted` 0..1 (1 = knee held in the boot's plane, 0 = exactly `solveJoint` with `pole`). Returns the
  knee. `solveJoint` is unchanged and still used for the arms.
- Each entry of `Rider.parts` has a new field `toe` (unit vector, the boot's forward axis in the figure's frame).
- `Rider.springs` has two new entries made by `follow()`: `line` (direction of travel, omega 1.8) and `incline`
  (lean of the legs, omega 20).
- `Rider.pose(time,state,mode)`: same inputs, same outputs. Order changed: boots are mounted in a first loop, the
  hips are worked out, then the legs are checked for reach in a second loop. Skis only, unless said:
  - new `rise = clamp(1.3*abs(transfer))*(1-min(1,abs(edge)))`.
  - `stance`: `.100*speed+.122*mass+.053*pressure` -> `.02*speed+.02*mass+.012*pressure-.025*rise`.
  - `compress`: tuck `.18-.08*air` -> `.22-.08*air`; `.07*brake+.07*hockey` -> `.03*brake+.02*hockey`.
  - hips. Old `(bodySway, pelvisY, back)` is kept only for the board and for the old hip slide (`fallen`). New:
    `roll = -(f.base[0].rz+f.base[1].rz)/2*(1-air)`; `lead = .86*roll+.32*lean*rail`;
    `incline = clamp(follow('incline',lead,20), lead-.12, lead+.12)`;
    `reach = min(.86, upright-.171+(riding?0:.035))`; `flexed = clamp(.33+1.05*(.8-reach),.24,.58)+.06*tuck` (ankle
    flex, radians); `set = flexed-acos((.428²+reach²-.444²)/(2*.428*reach))`; `up = reach*cos(set)`;
    `hips = (meanAnkleX+up*sin(incline)+.019*quiet+.05*wobble*sway, .171*cos(roll)+.049*abs(sin(roll))+up*cos(incline),
    meanAnkleZ-reach*sin(set)-hipSet+.06*wobble-.049*stroke*plant)`.
  - `hipSet` (hip joints behind the pelvis centre, metres): `.027+.021*speed` -> the same `+.04*tuck`.
  - hip joint height, per side `s`: `s*(-.048*lean+.098*sin(.75*sideBend))` -> `s*hipLift`,
    `hipLift = -.098*sin(.42*roll)`.
  - trunk roll `sideBend`: `-(.29-.13*speed*mass)*lean-.06*edge+.027*quiet+.07*wobble*sway` ->
    `-.09*lean-.28*hockey*sign(skew)+.027*quiet+.07*wobble*sway`.
  - new `twist = clamp(.85*(follow('line',k.travel,1.8)-k.travel),-.42,.42)*clamp(2.5*speed)*(1-tuck)*(1-brake)*(1-air)*(1-rev)*(1-.5*plough)`
    (radians, + = chest to the right of the skis; 0 unless riding).
  - `stanceYaw`: `lean*.238+transfer*.045-.5*skew` -> `lean*.2+transfer*.045-.5*skew-.4*twist`.
  - `shoulderCounter`: `.267*lean+.075*transfer` -> `.1*lean+.04*transfer-twist`.
  - `bodyPitch`: `.161+.264*speed+.74*tuck+.107*land+.097*brake+.07*hockey+.115*prepare+.044*mass+.116*air+…` ->
    `poise+.05*speed+.66*tuck+.03*land+.115*prepare+.088*stroke*plant+.36*grab+wobble*(.11*shake-.17)`, with
    `seat = hips.z+hipSet-meanAnkleZ` and
    `poise = asin(clamp((.045+.775*seat-.165*.428*sin(flexed))/.221,.1,.92))*(1-.25*air)*(1-.75*hockey)`.
  - head `aim`: `watch-.21*lean` -> `watch-.043*lean+.035*transfer+twist`.
  - knees: `solveJoint(ankle,hip,bend,…)` -> `solveKnee(ankle,hip,bend,footRight,toe,planted,…)` with
    `planted = (1-air)*(1-grab)*(1-sit)*(1-down)*(1-fallen)` (0 for a board).
  - `plantSide`: `clamp(.82*abs(transfer)-s*transfer)` ->
    `clamp(1.6*s*transfer-.2)*(1-smooth(.35,.8,s*edge))*(1-tuck)*(1-air)*(1-brake)*(1-plough)*clamp(3*speed)`.
  - `armWidth`: `.16+.099*mass+.24*air+.073*brake+.06*hockey+.005*quiet` -> `.1+.05*mass+.24*air+.05*brake+.06*hockey+.005*quiet`.
  - `forward`: `.3+.086*plantSide-.036*brake+s*(.103*edge+.075*transfer)-.29*stroke*plant` ->
    `.33+.03*plantSide-.036*brake+s*.03*edge-.29*stroke*plant`.
  - `drop`: `-.46+.112*speed+.209*air-.074*edge*s+.026*land+.101*stroke*(1-abs(plant))-.091*plantSide` ->
    `-.3+.04*speed+.209*air-.02*edge*s+.026*land+.101*stroke*(1-abs(plant))+.06*plantSide+.28*plantSide*(1-plantSide)`.
  - tuck hands: `(.11*s,.03,-.36)` from the shoulder -> `(-.12*s,.03,-.36)`.
  - pole: `contact` no longer includes `plantSide`; `poleAng = mix(carried,-trail,plantSide)` (negative = tip ahead of
    the hand); new third Euler angle `s*swing`,
    `swing = acos(clamp((palm.y+.018-.12*plantSide*(1-plantSide))/(1.2*max(.05,cos(poleAng)))))`; yaw term
    `.268+.21*plantSide+.13*brake` -> `(.268+.13*brake)*(1-1.6*plantSide)`.
- Not touched: `Rider.fallen()`, the `down`/`fall` lines of `pose()` (two of them moved with the loop they sat in,
  unchanged), everything for a board, the chair seat, the tow.

### 3. Tests

No existing test was changed. New: `tests/ski-pose.test.js` (9 tests, under a second): stance width against hip
width; ankle, knee and hip numbers running straight; linked turns from real physics (shin in line with the boot,
knees never straight, outside leg longer, inside boot ahead, shoulders level, rise and sink, chest swing under half
the skis'); a pole plant at every edge change on the correct side; tuck; hockey stop; the learner's plough;
`solveKnee`; and the board figure pinned to the numbers it had before.

### 4. What still looks wrong

- **Edge changes are quick.** With a key or a full stick flick `physics.js` takes the edge from one side to the other
  in about 0.15 s, and the legs now go with the boots, so the body crosses over the skis faster than a person would.
  I tried letting the hips lag more (omega 14, up to 0.25 rad behind): softer, but the ankles straightened to 4
  degrees in the crossover, so it is held to 0.12 rad. A real fix is a slower edge change in `physics.js`, which is
  not this part's file.
- **The pole plant reaches a long way** (the tip lands up to 1 m ahead of the boots) and the hand comes up to chest
  height to make it. The pole is 1.2 m and the hands ride at 0.9 m, so it has to swing out to the side to get past
  the snow; from the front that swing reads a little wide. At a held full-rate steer the plant also fires on the
  small steering corrections just before a stop.
- **The trunk is one rigid piece** (jacket hem to collar), so "the legs turn under the chest" is a turn of the whole
  trunk of up to 24 degrees over the hip joints, not a twist through the spine. The hem turning on the thighs can be
  seen from above.
- **Tuck:** the hips are still 4 cm behind the heels of the boots, not over the middle of them; any closer needs more
  ankle flex than a ski boot has (it is at 36 degrees). Thighs and chest do not quite touch.
- **Hockey stop:** the edge angle and the lean build with `r.brake` over about 0.3 s, and below 5 m/s the stop still
  opens into the old wide braking wedge (0.64 m), which is the existing behaviour for stopping at walking pace.
- **Cut scenes:** the held "crouch" pose now leans its chest forward to balance, where it used to squat bolt upright.
  It is how a person in ski boots squats, but it is a visible change in those scenes.
- **A learner's plough** keeps its 0.64 m stance; the knees now come in over the inside edges by themselves. Not
  changed otherwise.
- Looked at only in headless Chromium (contact sheets and the chase camera through `world.js`), not on a tablet and
  not with a hand on the controls.
