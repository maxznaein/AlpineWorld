# People pass (Fable 5.2) - rigged skiers and movement clips

Generator: `Tools/make_vento_crowd.py` (rewritten from scratch, 2397 lines, Blender 5.3 headless).
Modes: `build` (people + LOD1 + FBX + people.json + People.blend), `anims`, `verify`, `sheets`, `shots`, `reach`, `motion` (proxy sheets).
Run: `blender -b --factory-startup --python Tools/make_vento_crowd.py -- <mode> [people=A,B] [clips=..] [views=34,side,front]`.
Unreal was not launched. Nothing was imported into the UE project.

## Files (all under SourceArt/Vento/Crowd)

| Person | FBX (LOD0) | tris LOD0 | tris LOD1 (`_LOD1.fbx`) | component scale | slots |
|---|---|---|---|---|---|
| A_ManCarver | SK_Ppl_A_ManCarver.fbx | 17873 | 4468 | 1.00 | 9 |
| B_WomanSkier | SK_Ppl_B_WomanSkier.fbx | 18362 | 4590 | 0.93 | 10 |
| C_ManTourer (pack, gaiter) | SK_Ppl_C_ManTourer.fbx | 18153 | 4538 | 1.00 | 10 |
| D_WomanBoarder (beanie, snowboard) | SK_Ppl_D_WomanBoarder.fbx | 18289 | 4572 | 0.92 | 10 |
| E_TeenSkier | SK_Ppl_E_TeenSkier.fbx | 17815 | 4453 | 0.88 | 9 |
| F_Child (puffer, no poles) | SK_Ppl_F_Child.fbx | 17465 | 4366 | 0.66 | 10 |
| G_Instructor (emblem) | SK_Ppl_G_Instructor.fbx | 17913 | 4478 | 1.00 | 10 |
| H_ManWalker (beanie, sunglasses, beard) | SK_Ppl_H_ManWalker.fbx | 17704 | 4426 | 1.02 | 9 |
| I_WomanWalker (long puffer, beanie) | SK_Ppl_I_WomanWalker.fbx | 17730 | 4431 | 0.94 | 10 |
| J_TeenChairRider | SK_Ppl_J_TeenChairRider.fbx | 18011 | 4502 | 0.86 | 10 |

- `Anims/A_Ppl_<Clip>.fbx` (armature only, 30 fps, in place, root never moves): CarveLeft (0..42), CarveRight (0..42), Tuck (0..45),
  Snowplough (0..72), Idle (0..120), WalkCarrySkis (0..34), ChairliftSeated (0..180), FallGetUp (0..150, not a loop),
  plus two extras: SnowboardRide (0..72), IdleBoots (0..120). Loop clips have last frame == first frame (drop the last frame in UE or it holds one frame).
- `Textures/T_Ppl_Nylon_N.png` (1024, tileable, 0.25 m tile), `T_Ppl_Knit_N.png` (512, tileable), `T_Ppl_Face_M/F/B.png` (face albedo: male, female/teen/child, bearded).
- `people.json`: per person FBX names, component scale, tri counts, gear, face texture, slot list, sRGB colours per slot.
- `verify.json`: round-trip results. `Source/People.blend`: all ten people on one armature with preview materials.
- `previews/`: `lineup_1.png`, `lineup_2.png`, `close_*.png`, contact sheets `<Clip>_<person>_<view>.png` (8 phases each, Cycles CPU, 960x540),
  and older `motion_*.png` proxy sheets (bare mannequin + box gear, from the motion iterations).
- The previous agent's `SM_Person_A..F*.fbx`, `preview_*.png`, `stats.json` were left untouched (superseded, not deleted in case something references them).

## How it is built

- Skeleton: the unmodified Manny rest pose from `Skier/Source/SKM_Manny_Simple.fbx` (88 bones, armature object named `root` as in the skier script).
  Size differences are NOT baked in: apply `component_scale` from people.json to the skeletal mesh component, so one clip set drives everyone.
- Body: Manny mesh as the anatomical base, warped per body type, inflated into jacket/pants shells, voxel-unioned with collar/hood/hem lofts,
  cut at cuffs/hem/collar, procedural fold displacement (joint bunching, puffer baffles), decimated; weights transferred from Manny by nearest
  surface point, smoothed, top 4, normalised. Gloves are the inflated Manny hands with original finger weights.
- Head: analytic skull with nose, lips, chin, jaw, brow; helmet or beanie, goggles or sunglasses, hair (ponytail, braids, long), gaiter.
- Details as geometry: zips, stitch rows, pocket zips, cuff tabs, hem lips, boots with buckles, skis with bindings, poles with baskets and straps, snowboard with bindings, pack.
- Material slots (generic names so colours are per-instance): `M_Ppl_Skin, Jacket, Pants, Trim, Headwear, Lens, Boot, Glove, Gear, Hair, Pack, Emblem` (only the used ones per person).
- Vertex colour `JacketMask` (per corner): R = jacket tint mask, G = accent colour-block panel (crisp edge), B = fold cavity (multiply for fake AO).
- Gear is skinned to Manny IK bones, and every clip animates them: skis -> `ik_foot_l/r`, poles -> `ik_hand_l/r`, snowboard -> `ik_hand_gun`.
  So do not drive those bones with UE IK on these characters.
- Ski clips stand on skis: feet are raised so the ski base is at z = 0. ChairliftSeated: the seat surface is 0.50 m above the root (times component scale); legs hang below the root.
- Motion: each clip is a function phase -> targets (pelvis, spine, head, skis, hands, pole tips) solved with two-bone IK, twist-bone distribution,
  auto clavicle and finger curl. Carves have inclination, hip angulation, long outside leg, torso counter-rotation and a pole plant at the transition;
  CarveLeft and CarveRight start and end on the same neutral pose, so they chain.

## How verified

- `verify` mode re-imports every FBX into an empty Blender scene and compares with a fresh import of the Manny source. Result: all 20 mesh FBX and all 10 animation FBX OK.
  - Mesh FBX: 88 bones, names and parent hierarchy identical to Manny, rest joint offset <= 0.00001 m, every vertex weight sum 1.0000..1.0000, max 4 influences,
    no vertex group without a bone, `JacketMask` present, one UV layer, LOD0 17465..18362 tris (limit 20000), LOD1 4366..4590 (25 percent).
  - Animation FBX: 88 bones, names match, frame count as listed, first/last pose gap 0.00000 for every loop.
- `reach` mode (worst IK miss over all frames, metres): legs 0.0000 in every clip. Arms: Tuck, Snowplough, ChairliftSeated, IdleBoots 0.0000; Idle 0.0016;
  WalkCarrySkis 0.0090; SnowboardRide 0.0389; CarveLeft/Right 0.0525; FallGetUp 0.3483 (hand targets out of reach during the slide; the pole follows the hand, so nothing detaches).
- Looked at renders over 4 people iterations and 3 motion iterations (proxy sheets, then real people): line-ups, close-ups of A, B, D, F, H, and sheets for
  CarveLeft (3/4 + front), CarveRight, Tuck, Snowplough, Idle, IdleBoots, WalkCarrySkis (side), ChairliftSeated (side), FallGetUp (3/4 + front), SnowboardRide.
  Fixes that came from looking: mannequin head poking through the collar, unweighted collar verts, over-strong crinkle normal map ("brain" look), over-bulky torso,
  heavy lips/nostril shading, unreachable fall poses, chair sheet framing.

## What still differs from the references (honest list)

- Not photoreal. They read as real skiers at gameplay distance (line-ups), but close-ups are still clean game-prop quality: faces are an analytic head with a
  procedural albedo (no eyes modelled - always hidden by goggles/sunglasses), no scanned skin or cloth.
- Fabric folds are weak. Geometric folds mostly vanish at the 6.6k-tri jacket budget; the jackets look smoother and tighter than the baggy shells in
  `target_rider_outfit.webp` / `target_skier_third_person.webp`. A baked per-person normal map would fix this; only a tileable crinkle normal exists.
- Women and the child inherit Manny's skeleton: shoulders are too broad and the upper body too muscular; the child is a scaled adult with a larger head.
- Long hair (D, I) is a few thick strands and reads like straps; H's sunglasses read as a visor; H's beard is a flat dark texture patch.
- D_WomanBoarder's jacket hem flares out behind the hips in the riding pose (still visible in `previews/lineup_1.png` after one attempted fix).
- Trousers are straight tubes with little knee/boot bunching; a dark pocket patch shows on the hip.
- Motion: no cloth or hair secondary motion (pole swing, head and arm lag only). Tuck holds the poles angled up behind instead of flat under the arms.
  WalkCarrySkis leans back slightly. FallGetUp is one generic sideways fall. No blend-space or transitions were authored - clips only.
- Not tested in Unreal: FBX import, material hookup (`JacketMask`, the normal maps), retarget/compat with `SK_Mannequin`, LOD assignment. LOD1 is a separate FBX, not an FBX LOD group.
