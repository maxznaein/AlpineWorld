# Lift kit result

Script: `Tools/make_vento_lift.py` (Blender 5.3, `-- [norender]`). Output: `SourceArt/Vento/Lift/`.
Metres, Z up, line direction +Y, cross-arm along X. FBX exported with FBX_SCALE_ALL, one mesh object per FBX, UV0 = box projection in metres. Re-imported each FBX: 1 object, dimensions identical.

| File | Tris | Size (m, X x Y x Z) | FBX KB | Origin |
|---|---|---|---|---|
| SM_LiftTower_A.fbx | 5268 | 9.06 x 3.27 x 14.32 | 102 | ground centre |
| SM_LiftTower_B.fbx | 4608 | 9.06 x 3.27 x 9.32 | 91 | ground centre |
| SM_LiftChair_Red.fbx | 1256 | 2.66 x 1.2 x 2.3 | 41 | grip centre on cable (hangs down -Z, faces +Y) |
| SM_LiftChair_Riders.fbx | 9080 | 2.66 x 2.2 x 2.3 | 218 | same (3 riders + skis dangling) |
| SM_LiftCable.fbx | 1596 | 0.04 x 10 x 0.04 | 43 | segment centre, runs along Y |
| SM_LiftTerminal.fbx | 3320 | 9.55 x 12.1 x 4.03 | 77 | ground centre |

Tower: cable runs at x = +/-3.5, top-of-sheave height z = 13.8 (A) / 8.8 (B). Cross-arm is 9 m wide on both towers (B is only shorter in mast), 2 x 6 sheave wheels, catwalk with rail, ladder with cage hoops, lamp. Orange padded base 0-3 m.

Material slots: M_Steel, M_PaddingOrange, M_RedSeat, M_Rubber, M_Concrete, M_Cable, M_Glass as requested, plus extras: M_FrameBlack (chair frame, conduit) and, on the riders chair only, M_SkiOrange, M_SkiBlue, M_SkiBlack, M_Skin, M_HelmetWhite. Extras need mapping in Unreal.

Previews (Cycles CPU 960x540): preview_hero.png (tower line with cables and chairs), preview_tower_A.png, preview_tower_A_arm.png, preview_tower_B.png, preview_chair.png, preview_riders.png, preview_riders_back.png, preview_terminal.png. Iterated 4 times (exposure/lighting, sheave visibility, backrest height, remove backpack, colours).

## Still differs from the target
- Tower is a round tube mast; target mast looks like a thicker grey box/tube and the cross-arm is chunkier, with bigger visible sheave housings.
- Chair vs target: safety bar is raised and leans back (target chairs show it down or hidden); riders are simple low-poly figures (rounded limbs, no cloth detail); no bubble.
- Terminal bullwheel (5 m dia, horizontal) is partly hidden by the skirts; its line spacing (+/-2.5 m) does not match tower spacing (+/-3.5 m), so layout needs a spreading span. No chair queue gate or detailed drive machinery.
- Cable segment is straight (no sag) and a pure twisted-profile mesh with no normal map.
- Textures are not authored: materials are plain colours, UVs only prepared. Padded orange parts use 1-3 bevel segments only.
- Previews are on a flat plane with a Nishita-free sky, so they do not show the terrain/trees context of the target.
- Not imported or tested in Unreal.
