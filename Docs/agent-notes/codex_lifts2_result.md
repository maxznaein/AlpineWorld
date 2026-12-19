# Round 52 · Suncrest gondola and chairlift

[UE 5.9 script](../../Tools/fix_vento_lift_wires_riders.py) · [Brief](codex_lifts2_brief.md)

**Ready for the lead's headless run.** The script and this report are the only deliverables. I did not launch Unreal or Blender, generate project assets, save the level, download anything or commit. The figures below are offline estimates.

## Visual changes

In `r56_board_line.png` and `r55_far_chase.png` the chairlift loses its outline against the trees and snow. The cabin left of the station reads as a dark rectangle. In `r52_play_gondola.png` the near shaft dominates the view. I used `target_resort_chairlift_wide.webp` for the open steelwork, orange pads and seated silhouettes, and `target_gondola_queue.webp` for the red shells, glazing, overhead hardware and door baskets.

- Both lines get tapered steel shafts, concrete bases, orange pads, ladders, braced cross-arms, service walks, rails and six sheaves per side. The two tall gondola posts use longer shafts with standard-size heads.
- Both haul directions use unequal-height catenaries on every free span, including terminal approaches. The previous script already had shallow sag. The new settings give about 2.25 m of midpoint drop on a typical chair span and 2.95 m on a long gondola span. The ropes run straight over the wheels. Grips pitch with the drawn chords while the carriers stay upright.
- The seven line cabins become 16 per direction. Each string shifts as a unit to clear towers and terrain. The two directions are staggered. Each cabin has a bent hanger, a clamp, red corner posts, dark mullions, bowed blue panes and ski baskets on both doors. The opaque glass uses a procedural sky and ridge reflection driven by the viewing direction. It approximates the horizon and cannot mirror individual nearby objects.
- The 66 chairs keep their cadence. Each has a hanger, bail, slatted red seat and back, safety bar and four footrests. Six outfits vary the helmets, jackets, trousers and skis. The replacement riders are static seated meshes. The previous animated riders remain hidden.

## Scope and reruns

The script reads the current map and expects the four installed return actors plus `Resort_BaseStation`. It leaves the station geometry, boarding cabins, tower transforms and all original instance arrays in place. The six-instance component of `Vento_ChairLift` still defines the ride from approximately (95500, 5187) to (18500, 4421) cm. The other four supports also carry the visual ropes. The gondola still uses the base at (110500, -5968) and tower 06 at (-486, -7744) cm.

Original lift render components are hidden with their collision settings preserved. New visual instances have no collision. The mountain is read only for height samples. Gates, the strip and ride code are untouched. Reruns replace only `Vento_Wire_R52_*` actors and rebuild the generated assets under `/Game/AlpineWorld/Props/Lift/Suncrest52`. Geometry Script builds the meshes. Two materials use vertex colours and roughness, with no texture files.

## Verification

`python -m py_compile Tools/fix_vento_lift_wires_riders.py` passed. An AST check confirmed named roll, pitch and yaw arguments. Offline tests used stand-ins for Unreal transforms and actors, the original mountain FBX height grid with bilinear interpolation, tower placement data, and the terminal and chair positions in `Saved/Logs/r38_wires.log`. I checked triangle winding, UV area, wheel endpoints, rope rotations and sampled carrier clearance. Two simulated runs gave identical batches and transforms and preserved the ride components and stations.

| Offline measurement | Result |
|---|---:|
| Free spans across both directions | 22 chair, 14 gondola |
| Rope segments including guides and returns | 628 chair, 706 gondola |
| Cabin spacing along each rope | 71.69 m |
| Occupied chairs and riders | 48 of 66, 133 riders |
| Minimum sampled chair and cabin gaps above terrain | 2.92 m and 7.39 m |
| Generated meshes and unique triangles | 14 meshes, 17,100 triangles |
| Placed triangles before culling | 272,572 |

The triangle total covers the new visual instances only. The script raises on a failed check, logs old and new values, verifies built sections and instance counts, and prints `VENTO_LIFT_WIRES_OK` with wire, rider, cabin and triangle counts after a successful level save.

## Lead checks and tuning

```cmd
Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\fix_vento_lift_wires_riders.py lifts2
```

**Unverified in UE** are the commandlet bindings, material compilation and vertex colour rendering, saved visibility after reload, actual terrain and terminal fit, rider or camera clipping, distance visibility and frame cost. Check the right-hand chairs in the board and far chase views, then ride past the gondola heads. The ride camera runs close to a haul lane. Confirm that the original meshes remain hidden on reload and that a second run keeps the same counts. Hidden legacy skeletal actors may still incur animation cost.

| Control | Previous | Current | What to check |
|---|---:|---:|---|
| `SAG` chair / gondola | .012 / .009 | .021 / .016 | Fraction of horizontal run. The script eases sag near terrain. |
| `DRAW_CM` | 14 | 16 | Rope readability at piste distance. Nominal diameter stays 5 cm. |
| `STEP` / `OVERLAP` | 950 / 4 cm | 450 / 4 cm | Curve smoothness and segment count. |
| `CABINS_PER_LANE` | 7 total | 16 each | Density and tower clearance. The train exclusion is 245 cm. |
| `OCCUPANCY` | .60 | .72 | Rider density. Each rider adds 484 triangles. |
| `GLASS` roughness / `REFLECTION` gain | New | .105 / .47 | Reduce gain if the panes look luminous in shade. |
| Triangle limits | New | 6,000 per mesh, 300,000 placed | Check the logged totals when increasing density. |
