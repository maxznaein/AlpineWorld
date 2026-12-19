# Suncrest lift wires and seated riders

[UE 5.9 script](../../Tools/fix_vento_lift_wires_riders.py) · [Brief](codex_liftwire_brief.md)

**Ready for the lead's headless run.** I did not launch Unreal or Blender, import assets, save the map, download anything or commit. The counts below come from an offline test.

## Why the lifts looked disconnected

- **Gondola.** `place_vento_resort.py` computes a height for each cabin and places the towers, but creates no rope. I found six tower actors and seven free-standing cabin actors in the map. The first cabin at approximately (101370, −5794, −20429) cm is the one left of the piste. Its clamp is about 44 cm off the cabin centreline.
- **Chairlift.** The saved `Vento_ChairLift` has ten towers, 66 chairs and 18 cable instances. The cables measure 110.68–115.33 m long. Every transformed local Y axis has essentially zero vertical component. In `place_vento_lift.py`, pitch tips local X while the cable runs along Y. Each span stays level at its midpoint height. The nominal 4 cm diameter also projects to only 0.13 pixels at 300 m for a 1920-pixel, 90° horizontal view. The mesh references dark metallic `M_Cable`, and the placement script sets a 1,500 m cull distance. I found no evidence of a missing material or zero-length spans. Actual renderer culling remains untested.
- **People.** The original placement mixes 38 empty chairs and 28 chairs with passengers baked into the mesh. The existing crowd placement omits the seated clip. The new script substitutes the empty red chair mesh on the occupied component before seating the animated crowd, so passengers do not overlap the baked figures.

## What the script changes

It reads world transforms from the loaded map, clears the original cable instances and replaces only prior `Vento_Wire_*` and `Vento_Rider_*` actors on reruns. Both directions follow the ends of each sheave train, including tower Z scaling and the chair towers' 30 cm burial. Unequal-height catenaries connect the trains. Each grip snaps to the drawn segment, with a standoff to keep it out of the wheels. The script measures cabin clamps from mesh vertices. New actors have collision disabled. It reads terrain heights without editing the mountain, strip, gates or piste collision.

**Station assumption.** I found one `Resort_BaseStation` using `SM_StationV2`, no separate summit building and no placed `SM_LiftTerminal`. The gondola drive uses `SM_StationBullwheel` under the uphill eave and a return on the documented summit pad. The station's four integral cabins follow a separate perpendicular boarding rail. The script follows that U under the canopy without moving the building or its built-in geometry. The chair line gets two `SM_LiftTerminal` returns beyond its outer towers and a level visual footing where the terrain slopes. These are static visual connections. There is no simulated transfer between the haul rope and boarding rail.

The script imports `SourceArt/Vento/Crowd/Anims/A_Ppl_ChairliftSeated.fbx` only when missing, using the shared crowd skeleton. It chooses ski-equipped meshes from `people.json`, scales them individually, measures seated facing from the animation and saves looping single-node data with varied phase and speed.

## Verification

`python -m py_compile Tools/fix_vento_lift_wires_riders.py` passed. All explicit `u.Rotator` calls use named arguments. I compared the three supplied renders and three targets. I also exercised the script's geometry and seating functions with stand-ins for Unreal transforms, saved map transforms, source FBX bounds and an interpolated source terrain grid. The test produced **311 chairlift and 352 gondola segments**, maximum **9.54 m** including overlap. All 66 chair and seven cabin positions repeated on a second projection. The deterministic sample seated **111 skiers on 40 chairs** (60.6%), one to four per occupied chair. The first cabin's grip moved roughly 3.5 m down and 27 cm sideways.

Run from the project root using the lead's wrapper.

```cmd
Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\fix_vento_lift_wires_riders.py liftwire
```

Look for `VENTO_LIFT_WIRES_OK wires=<n> riders=<n>` after the save. `wires` counts mesh segments. The `WIRE` lines log the old and new placements, clearances, occupancy and cable settings.

**Still unverified in UE** are the editor bindings, FBX import, component updates, level save and reload, looping playback, actual clearances on the current terrain, terminal fit, ski and pole clipping, rendering cost and rope visibility at 300 m. Check the left cabin in the r36 piste and r35 third-person views, the canopy in the r33 huts view and both returns from close range. Repeat the run to check persisted actor counts.

## Tuning values

| Control | Starting value | What to inspect |
|---|---|---|
| `ROPE_CM`, `DRAW_CM` | 5 cm nominal, 14 cm drawn | At 300 m the drawn diameter is about 0.45 pixels at 1920 px and 90°. Increase the drawn diameter if lines break up. Keep it at least 9 cm. |
| `SAG` | Chair 0.012, gondola 0.009 | Approximate midpoint drop as a fraction of horizontal span. Reduce if clearance is tight. |
| `STEP`, `OVERLAP` | 950 cm, 4 cm | Shorten the step for smoother curves. Actual mesh length must stay within 1,000 cm. |
| `CHAIR_RUNOUT`, `SUMMIT_PAD` | 30 m base, 70 m summit, gondola pad (−4000, −7800) cm | Check the terminal footing, trees and pad alignment. |
| Gondola drive and return | Base local X 2110 cm, heights 550 and 650 cm | Check canopy and wheel clearances. |
| `OCCUPANCY`, `SEAT_BACK`, `SEAT_LIFT` | 0.60, 9 cm, 0 cm | Check hip contact, backrest and skis. The seat is 155 cm below the grip and the clip's seat plane is 50 cm above the scaled root. |
