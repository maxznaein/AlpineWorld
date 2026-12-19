# Crowd figures SM_Person_A..F (agent result)

Script: `Tools/make_vento_crowd.py` (Blender 5.3, procedural). Rebuild:
`start "" /affinity FFFF /wait /b blender.exe -b --factory-startup --python Tools/make_vento_crowd.py -- [nofbx] [norender] [A..F]`
(the `start` form was refused by cmd in this session; the same pinned run was done via PowerShell Start-Process + ProcessorAffinity 0xFFFF).
Unreal was not launched. Output folder: `SourceArt/Vento/Crowd/`.

## Files, tris, sizes (tris counted as polygon-triangulated; model height from dims_m Z)

| Mesh | Pose / jacket | LOD0 tris | LOD1 tris | FBX KB (LOD0 / LOD1) | W x L x H m |
|---|---|---:|---:|---|---|
| SM_Person_A | skier carving left, red | 6184 | 986 | 212.8 / 63.3 | 1.04 x 1.62 x 1.73 |
| SM_Person_B | skier carving right, blue | 6184 | 986 | 210.9 / 62.8 | 1.04 x 1.62 x 1.73 |
| SM_Person_C | skier in tuck, orange | 6100 | 996 | 203.5 / 62.4 | 0.50 x 1.62 x 1.20 |
| SM_Person_D | snowboarder, teal | 6084 | 986 | 202.8 / 61.4 | 0.51 x 1.52 x 1.75 |
| SM_Person_E | adult carrying skis on shoulder, black | 6008 | 988 | 201.0 / 61.9 | 0.71 x 1.62 x 1.78 |
| SM_Person_F | child (1.05 m) with pole, yellow | 6100 | 979 | 203.9 / 61.6 | 0.74 x 1.05 x 1.14 |

LOD0 is a little over the 6k upper bound of the revised brief (n-gon caps triangulate to a few more); LOD1 is a Decimate-collapse copy (`_LOD1.fbx`) at about 1k.
Previews (Cycles CPU 960x540, 48 samples, snow ground + sky/sun): `preview_A..F.png` (5 m three-quarter), `preview_lineup_all.png`, `preview_dist_22m.png`, `preview_dist_50m.png`, `stats.json`.

## Build
- Static pose, no armature (these are background statics). Faces -Y in Blender, exported with axis_forward -Y / up Z, scale 1 unit = 1 m (FBX_SCALE_UNITS), so Unreal gets +X forward at 100 cm per m.
- Slots in order: M_Skin, M_Jacket, M_Pants, M_Helmet, M_Goggles, M_Ski, M_Boot, M_Glove. Colour is material only (per-figure default colours baked in; material names are identical across the six FBX files, so make Unreal material instances per slot).
- Vertex colour attribute `JacketMask` (point domain, byte colour; white = jacket, sleeves, collar, hood, pocket flaps, zip) for Unreal tint. M_Boot also covers zips, straps, buckles, goggle frame, pole shafts and ski graphic; M_Glove covers pole grips. Backpack and straps use M_Pants.
- Smart-project UV on every mesh (for later texturing only; the materials are untextured).
- Anatomy: about 7.5 to 7.6 heads (head 0.23 m, figure 1.75 m). Torso, arms and legs are lofted superellipse sections with shaped shoulders (slope to a neck base), waist taper, chest forward, jacket hem flare plus piping band, cuffs, calf and kneecap offsets, rounded shoulder/hip caps, small fabric undulation and elbow/knee ring creases scaled by joint bend angle. Head is a loft with chin, jaw, cheek, brow, nose, lips, ears and neck. Helmet is a shell with a rim lip, raised brow, centre ridge, visor lip and chin strap. Goggles have a black frame, curved lens and strap. Gloves have gauntlet, palm, grouped curled fingers, thumb, knuckle guard and velcro strap. Boots have sole/toe loft, shaft, buckles and heel tab, under a binding plate. Jacket zip placket, chest pocket flaps, cargo thigh pockets, backpack and shoulder straps.
- Asymmetry: carve inner/outer knee and arm differences, head turned in every figure, weight-shifted stride on E, uneven arm reach on D, pointing arm on F.

## Iterations (looked at the renders each time)
1. First lofted build: proportions and silhouettes right, but washed-out colours (sheen plus overexposed sky) and pockets floating off the surface.
2. Exposure and sheen fixed, pockets pulled flush, snowboard bend reduced, child arm lowered off the face, shoulder skis lowered.
3. Beanie profile, ski bend, shoulder skis moved outside the head (final).

## What still differs from the reference
- Reads as a real person at 20 to 50 m, and as a plausible low-poly person at 5 m. It is not photographic: no face detail beyond forms (no eyes behind goggles, no hair or beard), no stitched seam geometry, no fabric texture or normal map (preview uses a procedural bump only), folds are generic rather than sculpted.
- Sleeves and legs are still fairly tubular compared with the target concept art; hoods, drawcords, sleeve zips and jacket panel contrast are missing.
- Figure E: the beanie with goggles pushed up and sunglasses looks cluttered; the carried skis have a visible kink at the tips because the ski only has 10 length segments.
- Snowboarder boots point forward-ish rather than splayed; boards and skis have a flat colour with one black stripe (no topsheet graphic).
- Not verified: Unreal import (scale, forward axis, JacketMask colour channel use), reimport round trip of the FBX, LOD1 vertex colour survival.
- The coordinator's voice-call note suggested using Unreal Engine for this; I did not, as this task forbids launching Unreal.
