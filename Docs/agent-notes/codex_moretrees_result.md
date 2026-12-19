# Suncrest extra trees and plaza crowd

Delivered `Tools/add_vento_trees_people_extra.py` for UE 5.9. Python compilation and offline placement checks passed. Unreal and Blender stayed closed. The level has not been changed and no Unreal success marker has been observed.

## Lead run

From the project root, with the existing Suncrest forest, StationV2 and crowd assets in place, run

~~~cmd
Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\add_vento_trees_people_extra.py moretrees
~~~

Expect `VENTO_EXTRA_OK trees=160 people=10` after save, reload and verification. The script logs old and planned counts, each foreground swap and each new person's clip and transform. It raises on missing assets, incomplete placement or verification failure.

## Expected changes

- One `Vento_Trees_Extra` actor holds six non-colliding HISM components. The 26 clumps have 3–9 stems each, with 68 trees per piste side and 24 behind the huts. The hut planting is a separate band beyond the strip end, outside the station plaza. The script samples green, zero-blue mountain vertices and measures distance to the strip's actual edge segments. It checks lift corridors, nearby trees, rocks and static building bounds.
- Seven new trees surround the likely r36 fir near (100462.5, -7962.8) cm. The script transfers isolated foreground instances into the existing Drift HISM, preserving their world transforms and the original forest total. Drift has a broad, heavily snowed crown. Rebuilding the V3 forest resets those mesh choices, so run this pass after a forest rebuild.
- Ten `Vento_PersonX_*` actors form two conversation pairs, a four-person queue facing the station steps and an instructor with a child. They use the existing `Idle`, `IdleBoots` and `WalkCarrySkis` clips. The script interpolates terrain heights and accounts for the difference between the mesh bounds bottom and the animated boot or ski contact point.
- Repeating this pass replaces only its own holder and crowd. **The extras survive a rerun of `place_vento_people.py`** because that script deletes only labels starting with `Vento_Person_`. The new actors have collision disabled. The script leaves the mountain, strip, gates and piste collision untouched.

## Offline checks

Replayed V3 placement from the CSV and original mountain vertices. Counts matched `Saved/Logs/forest3.log` including 10,000 trees and 359 apron trees. The isolated selections were Spire at (100462.5, -7962.8) and Ridge at (100237.5, 6628.6). Simulating the transfer left zero further swaps on a repeat pass.

Using the local V2 mountain mask, kit strip rows and modeled base footprints, the planner placed all 160 stems. Edge distances ranged from 13.07 to 59.87 m. Reversing candidate order reproduced the layout. Five additional trials with simulated obstructions also passed spacing, lift, strip and count checks. The mix was 73 Drift, 33 Frost, 25 Ridge, 11 Spire and 9 each of Amber and Ochre. All ten plaza spots had ground and cleared the modeled footprints and existing base people. Checked the crowd asset paths and reference-pose FBX bounds.

## Visual checks and tuning

The offline model cannot confirm the live V4 mask, actor bounds, saved HISM data, animation playback or final view. Inspect the r36 piste and first-person angles for crown overlap, lift clearance and the left fir silhouette. Check the hut view for ski and boot contact, queue alignment and carried-ski intersections. Lift exclusions follow the authored routes in the resort and lift scripts.

| Control | Initial value |
| --- | --- |
| Seed, minimum stem spacing, cluster radius | 26036, 4.2 m, 12.5 m |
| Edge band and foreground isolation radius | 12–60 m, 15 m |
| Gondola and chair centre-line buffers | 13.5 m and 11.5 m |
| Tree scale, roll and pitch, root sink | 0.60–1.32, ±2.5° per axis, 30 cm |
| Queue local X, first Y, spacing | 912 cm, 1650 cm, 179 cm |
| Boot or ski sink, playback rate | 2 cm, 0.91–1.09× |
