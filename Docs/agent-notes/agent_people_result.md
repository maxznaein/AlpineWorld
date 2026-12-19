# People pass (Fable 5.2) - rigged skiers and movement clips

Generator: `Tools/make_vento_crowd.py` (Blender 5.3 headless).
Modes: `build` (people + LOD1 + baked normal maps + FBX + people.json + People.blend), `anims`, `verify`, `sheets`, `shots`, `reach`, `motion` (proxy sheets).
Run: `blender -b --factory-startup --python Tools/make_vento_crowd.py -- <mode> [people=A,B] [clips=..] [views=34,side,front,back] [shots=lineup,close,full]`.
Unreal was not launched. Nothing was imported into the UE project.

## Files (all under SourceArt/Vento/Crowd)

14 people. Each has `SK_Ppl_<name>.fbx`, `SK_Ppl_<name>_LOD1.fbx` and a baked normal map `Textures/T_Ppl_<name>_N.png` (2048, tangent space, UV channel 1).

| Person | tris LOD0 | tris LOD1 | component scale | slots |
|---|---|---|---|---|
| A_ManCarver | 18154 | 4538 | 1.00 | 9 |
| B_WomanSkier (ponytail) | 18755 | 4688 | 0.93 | 10 |
| C_ManTourer (pack, gaiter) | 18517 | 4629 | 1.00 | 10 |
| D_WomanBoarder (beanie, snowboard, long hair) | 19474 | 4867 | 0.92 | 10 |
| E_TeenSkier | 18132 | 4533 | 0.88 | 9 |
| F_Child (puffer, braids, no poles) | 17773 | 4442 | 0.66 | 10 |
| G_Instructor (emblem) | 18273 | 4568 | 1.00 | 10 |
| H_ManWalker (beanie, sunglasses, beard) | 18211 | 4552 | 1.02 | 9 |
| I_WomanWalker (long puffer, beanie, long hair) | 18865 | 4716 | 0.94 | 10 |
| J_TeenChairRider (braids) | 18320 | 4580 | 0.86 | 10 |
| K_OlderMan (beanie, sunglasses, grey beard) - new | 18577 | 4644 | 0.98 | 9 |
| L_WomanInstructor (red, emblem, ponytail) - new | 18345 | 4586 | 0.95 | 11 |
| M_StockyBoarder (snowboard, gaiter) - new | 18211 | 4552 | 0.97 | 9 |
| N_Boy - new | 18076 | 4519 | 0.74 | 9 |

- `Anims/A_Ppl_<Clip>.fbx` (armature only, 30 fps, in place, root never moves): CarveLeft (0..42), CarveRight (0..42), Tuck (0..45),
  Snowplough (0..72), Idle (0..120), WalkCarrySkis (0..34), ChairliftSeated (0..180), FallGetUp (0..150, not a loop),
  plus two extras: SnowboardRide (0..72), IdleBoots (0..120). Loop clips have last frame == first frame.
- Shared textures: `T_Ppl_Nylon_N.png` (1024, tileable 0.25 m, meant as a detail normal on UV0), `T_Ppl_Knit_N.png` (512, tileable),
  `T_Ppl_Face_M/F/B/G.png` (face albedo: male, female/teen/child, dark beard, grey beard).
- `people.json`: per person FBX names, component scale, tri counts, gear, face texture, `normal_map`, slot list, sRGB colours per slot.
- `verify.json`: round-trip results. `Source/People.blend`: all 14 people on one armature with preview materials (they use the baked maps).
- `previews/`: `lineup_1..3.png`, `close_*.png`, `full_*_f/b.png`, contact sheets `<Clip>_<person>_<view>.png` (8 phases each, Cycles CPU, 960x540),
  and older `motion_*.png` proxy sheets.
- The first agent's `SM_Person_A..F*.fbx`, `preview_*.png`, `stats.json` were left untouched (superseded, not deleted in case something references them).

## How it is built

- Skeleton: the unmodified Manny rest pose from `Skier/Source/SKM_Manny_Simple.fbx` (88 bones, armature object named `root`).
  Height is NOT baked in: apply `component_scale` from people.json, so one clip set drives everyone.
- Body variants are reshaped meshes, not only scale: `shoulder` (narrows the shoulder cap and upper ribcage), `hip` (widens pelvis and upper thigh),
  `waist`, `torso_g`, `arm_g`, `leg_g`, `head_scale`. Women: shoulder 0.90, hip 1.10-1.11, waisted jacket; child/boy: shoulder 0.92, larger head;
  stocky boarder: torso 1.15; older man: torso 1.07. Joints stay where Manny has them.
- Clothes: Manny mesh as anatomical base, inflated into jacket/pants shells (thicker and baggier than the first pass), voxel-unioned with collar/hood/hem lofts,
  geometric fold displacement, decimated; weights transferred from Manny, smoothed, top 4, normalised. The jacket hem is partly weighted to the thighs,
  and the pants are cut off 5 cm above the hem so no seat can poke through a long jacket.
- Per-person normal map: wrinkle height is stretched ridged noise in rest-pose space (rings round the arms and legs, diagonal drag folds on the torso),
  plus knit on beanies and streaks on hair, baked with Cycles to tangent space on a second non-overlapping UV layer `Bake` (UV1). UV0 (`UVMap`) is world-scaled (0.5 m per unit) for tileable detail.
- Head: analytic skull with nose, lips, chin, jaw, brow; helmet or beanie; goggles, or sunglasses with two lenses, rims, bridge and temples;
  hair: ponytail, braids, or long hair as 13 overlapping locks plus two front strands. Skin: face albedo with brows, lip and cheek colour, subsurface weight 0.15 in the preview.
- Details as geometry: zips, stitch rows, pocket zips, hem lips, glove wrist strap and cuff draw-cord, boot buckles with clasps and a power strap,
  skis with bindings, poles with baskets and straps, snowboard with bindings, pack.
- Material slots: `M_Ppl_Skin, Jacket, Pants, Trim, Headwear, Lens, Boot, Glove, Gear, Hair, Pack, Emblem` (only the used ones per person).
- Vertex colour `JacketMask` (per corner): R = jacket tint mask, G = accent colour-block panel, B = fold cavity.
- Gear is skinned to Manny IK bones and every clip animates them: skis -> `ik_foot_l/r`, poles -> `ik_hand_l/r`, snowboard -> `ik_hand_gun`.
  Do not drive those bones with UE IK on these characters.
- Ski clips stand on skis (ski base at z = 0). ChairliftSeated: the seat surface is 0.50 m above the root (times component scale).
- Tuck now holds the poles level, pointing back beside the torso.

## How verified

- `verify` mode (re-import of every FBX into an empty scene, compared with a fresh import of the Manny source), run after the final build: all OK.
  - 28 mesh FBX: 88 bones, names and hierarchy identical to Manny, every vertex weight sum 1.0000, max 4 influences, no vertex group without a bone,
    `JacketMask` present, LOD0 17773..19474 tris (limit 20000), LOD1 4442..4867 (25 percent).
  - 10 animation FBX: 88 bones, names match, frame counts as listed, first/last pose gap 0.00000 for every loop.
- `reach` mode (worst IK miss, metres): legs 0.0000 in every clip; Tuck arms 0.0000 after the pole change. Other clips were not changed since the first report
  (arms: Idle 0.0016, WalkCarrySkis 0.0090, SnowboardRide 0.0389, Carve 0.0525, FallGetUp 0.3483 - the pole follows the hand).
- Render-and-look rounds in this second pass: 4 (two test people; all 14; all 14 after UV/tuck/hair tuning; all 14 after the final fixes).
  Looked at: line-ups 1-3, close-ups A, I, K, L, full back view of D, Tuck side sheet of B. Found and fixed by looking: pants poking through D's long jacket,
  a pebbly patch on every upper arm (caused by blending fold coordinates; now blends heights), poles passing over the back in the tuck, waxy over-white skin,
  rope-like hair bump. Rendered but NOT looked at in the last round: close-ups B and N, full views of M, `CarveLeft_L_34`, `Snowplough_N_front`, lineup_1 and lineup_3.

## What still differs from the references (honest list)

- Still not photoreal. Jackets now have visible crinkle and drag folds and read as nylon shells, but the folds are procedural noise, not simulated cloth:
  they do not follow the pose (no elbow or knee compression that changes with the bend) and the silhouette is still smoother and tighter than
  `target_rider_outfit.webp` / `target_skier_third_person.webp`.
- Women and children are better proportioned but still on Manny's joints: shoulder joints are as wide as a man's, and children are scaled adults with a larger head.
- Faces: analytic head with painted albedo; no eyes (always behind goggles or sunglasses); nose and mouth are soft. The grey beard on K is a low-contrast texture tint.
- Hair is solid locks with a baked streak normal, not cards with alpha; the two front strands of the long style still read as thick ropes in close-up.
- Trousers are fairly straight tubes; boot and glove details are simple boxes and ribbons.
- Motion is unchanged apart from the tuck: no cloth or hair secondary motion, WalkCarrySkis leans back slightly, one generic fall, no blend spaces or transitions.
- Not tested in Unreal: FBX import, two UV channels, material hookup (`JacketMask`, baked normal on UV1, detail normal on UV0), Manny compatibility, LOD assignment.
  LOD1 is a separate FBX, not an FBX LOD group; LOD1 reuses the LOD0 normal map through decimated UVs (not checked visually).
