# Round 54 · Suncrest park kickers

[place_vento_park.py](../../Tools/place_vento_park.py) is ready for the lead's UE 5.9 run. **Unreal stayed closed.** The run will create or update `/Game/AlpineWorld/Park/SM_Kicker`, replace the old `Vento_Park_*` actors, place `Vento_Park_Kicker_0` through `_3` in `SnowPark` with the existing snow lookup, and save Suncrest. Look for `VENTO_PARK_OK kickers=4` after the save. I left out the optional rollers and fence to keep the approach clear.

## Fit to the piste

The mesh pivots at the sharp lip, 260 cm vertically above the sampled strip. On a 21% grade the circular approach has radius 12.73 m and starts 8.00 m uphill at the snow tangent. It turns up to 25°. The wall drops 1.25 m in 0.60 m, the level table ends 6 m from the lip, and a 4 m radius knuckle feeds a straight 26° landing. It meets nominal snow at 17.02 m. The same face continues underground so the steeper third site hides the end cap. The top widens from 6 to 8 m, the sides flare outward, and the underside is closed.

Each placement fits X and Z by the same factor to preserve the arc and angles. Roll follows the cross-slope. The fit targets a 1.5 cm inset at the foot centre and rejects gaps over 5 cm at any of 25 lateral samples on the strip. I tested the snowkit `Ground` interpolation against the kit's `strip.json` with both possible quad diagonals. These are offline estimates. Distances follow the specified piste line from each lip.

| Lip X, Y (cm) | X/Z scale | Worst on-strip foot gap (cm) | Table end (m) | Straight landing starts (m) | Rejoins snow (m) | Touchdown at 12 / 19 m/s (m) |
|---|---:|---:|---:|---:|---:|---:|
| 38000, −459.6 | 1.153 | 2.08 | 6.92 | 8.94 | 12.66 | 22.20 / 53.19 |
| 46000, −178.8 | 1.082 | 3.05 | 6.49 | 8.39 | 16.50 | 22.32 / 50.69 |
| 54000, 102.0 | 0.741 | 4.19 | 4.45 | 5.75 | 23.62 | 25.58 / 57.51 |
| 62000, 382.8 | 1.557 | 2.05 | 9.40 | 12.14 | 17.29 | 21.22 / 47.54 |

At 62000 the piste line goes outside the strip uphill of the lip. I used −4° yaw there to put the foot centre on the strip, keeping the lip fixed. The other three use +2.01°. Part of the last foot still extends onto the mountain. Sampling the source mountain FBX with its −10 cm placement gave about 2.2 cm of burial on the riding line and up to 26 cm at the off-strip side. Check this transition in play.

## Flight check

[play_vento.py](../../Tools/play_vento.py) advances horizontally at speed v and sets vertical speed to v times the last ridden slope m. The last chord gives m ≈ 0.458 (0.452 along the fourth approach), below the 0.5 cutoff. For horizontal distance d in metres, flight height relative to the lip is approximately

`h(d) = m d − 9.81 d² / (2 v²)`.

Even taking m = 0.45 and v = 12, at 12.15 m the rider is `0.45 × 12.15 − 9.81 × 12.15² / 288 = 0.44 m` **above the lip**. The parabola is concave down, so it stays above lip height from launch through the farthest knuckle. Every table is lower, and higher speeds only increase clearance. I intersected the last-chord flights with the higher of the ramp and sampled strip/mountain. Both endpoint speeds land beyond the ramp on snow at all four sites. The longest estimate leaves about 10 m before the next approach.

I also sampled the launch step at 101 frame offsets, integer speeds 12–19 m/s and 20, 30, 60, 120 and 180 fps. With horizontal speed held fixed and the game's two takeoff tests and gravity step, the smallest sampled table/knuckle clearance was about 1.0 m. A separate offline replay using the game's ski, auto-input and scoring logic with geometry substituted for traces scored three clean backflips at each of 20, 30, 60 and 120 fps. The auto run brakes after jump three.

## Checks and tuning

- UE 5.9's standalone Python 3.13 passed `py_compile` and `python -B Tools/place_vento_park.py`. The pure check covers snow joins, lip height, nonnegative clearance, increasing X, increasing run-in slope, launch cutoff and paired edges. I separately checked outward winding on all 548 triangles.
- The script requests complex-as-simple collision on the single snow section and sets the actors to `BlockAll` with queries enabled. I could not verify the UE asset build, save/reload, actual downward complex hits, rendered seams, camera or in-game trick timing. In particular, check the fourth approach and the third landing exit. No level or asset was written in this pass.
- Tune `LIP` (260 cm) and `TAKEOFF` (25°) for airtime. Keep the last ridden slope below 0.5. Tune `WALL_DROP` (125 cm), `TABLE_END` (600 cm), `KNUCKLE_RADIUS` (400 cm) and `LANDING` (26°) for clearance and touchdown. Recheck the buried extension `END_X` (3650 cm) after changing the landing. Widths and `FLARE` (0.70) control the shoulders.
