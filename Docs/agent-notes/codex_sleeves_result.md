# Round 8 · First-person sleeves

[Final first-person render](../../SourceArt/Vento/Skier/previews/final_first.png) · [Reference](../../SourceArt/Vento/Reference/target_first_person.webp)

Both skier meshes now use five broad, angled folds from elbow to wrist, smooth sleeve normals and a gathered cuff over the glove. The shared jacket material uses the existing fine twill normal at reduced strength, so the torso also picks up the new finish. Each forearm has one fitted pocket zip with tape, teeth, metal slider, loop and angled pull. A black webbing wrap with bound edges and a stitched closure sits over the cuff.

Only the first-person skis changed. Their half-width profile grew by 20% and the tips extend 0.900 m forward of the eye origin. The tails stayed fixed. I reduced first-person pole tilt from 14° to 8.5° so the visible shafts clear the sleeves. I aimed the preview camera slightly higher while keeping the 17.5 mm lens.

## Render review

Blender 5.3.1 used Cycles CPU, affinity mask FFFF, 32 samples with denoising and 960 × 540 output. The previews are under `SourceArt/Vento/Skier/previews`.

1. `sleeve1_first.png` removed the lumps but looked glossy and too smooth.
2. `sleeve2_first.png` widened the wrap, softened reflections and adjusted framing. The right sleeve still lacked definition.
3. `sleeve3_first.png` redistributed the folds, angled the pulls and opened pole clearance. The tape followed the creases too closely.
4. `final_first.png` reduced folding under the sewn tape to straighten both zips.

## Verification

Rebuilt the source blend and three FBXs with `Tools/make_vento_skier.py -- build final first-only`. The separate `-- verify` run imported each FBX into a clean Blender scene. All 88 bone names and parent links matched SKM_Manny_Simple. Every mesh retained its armature and vertex weight sums of 1.00000. The reimported ski tops measured 0.90000 m forward. See `SourceArt/Vento/Skier/sleeves_verify.log`.

| Mesh | Round-trip triangles |
| --- | ---: |
| SK_VentoSkier | 83,412 |
| SK_VentoSkier_LOD1 | 20,853 |
| SK_VentoFPArms | 54,352 |

The four existing animation FBXs also passed motion and loop checks. Animation files and texture images were left unchanged. Blender reported a missing EnvSamplerTex path on the source mannequin import. The generated clothing uses its own materials.

## Remaining differences

The reference has stronger side lighting, more irregular cuff compression, more detailed glove leather and a zip visible only on the left. Both generated sleeves retain matching pockets. The skis still appear more parallel and higher in frame, and the pole baskets are below the crop. The preview uses the existing groomed plane without the reference mountain scenery. Width was scaled in geometry, so perspective affects the pixel difference. Verification was Blender-only. Unreal was never launched and no commit was made.
