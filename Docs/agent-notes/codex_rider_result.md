# Round 9 rider realism

[Close-up](../../SourceArt/Vento/Skier/previews/final_close.png) · [Carve](../../SourceArt/Vento/Skier/previews/final_third.png) · [Rear](../../SourceArt/Vento/Skier/previews/final_rear.png) · [First person](../../SourceArt/Vento/Skier/previews/final_first.png)

I confirmed the round 8 sleeves result existed and compared the prior final_third.png against the [carving reference](../../SourceArt/Vento/Reference/target_skier_third_person.webp) and [outfit sheet](../../SourceArt/Vento/Reference/target_rider_outfit.webp).

## Changes

The neck gaiter blends between the upper spine and head below the exposed jaw. The cheek, chin and nose bridge share a continuous surface with a new T_Skier_Face_D texture for skin and stubble. The helmet has panel lines, vent details, a rear strap and a raised goggle rim.

The jacket broadens at the shoulders and narrows at the waist. Double shoulder seams, a folded hood, drawcords at the collar and hem, and compression under the backpack webbing define the cut. The seat, thighs, knees and calves have distinct profiles. Angled creases concentrate around the waist, elbows and knees. Cargo pockets follow the thigh, bound cuffs overlap the boot shafts and metal loops outline the buckles. Both views use separate curved fingers, stitched knuckle panels and reinforced thumb seams.

## Render comparisons

Blender 5.3.1 ran Cycles on CPU with affinity 0xFFFF, 32 samples, denoising and 960 × 540 output. The previews folder retains the following passes.

1. rider1 exposed the jaw. The neck projected through the chest and the lip edges looked too sharp.
2. rider2 improved the neck weights and added stubble. The strap crossed the shield and the thighs broke through the hem.
3. rider3 cleared the lens and hips in the carve. The helmet lacked a defined rim and the zip ended short of the hood.
4. rider4 joined the collar and zip and added helmet detailing. Warmer side light and a fill made the seams easier to inspect. The first-person view showed a raised knuckle panel and a smooth thumb.
5. final tightened the panels, added thumb and index stitching, eased the lighting and restored the previous first-person forearm fold strength.

## Verification

Rebuilt Source/VentoSkier.blend and the three mesh FBXs with Tools/make_vento_skier.py using -- build final mesh-only. The existing animation FBXs and fabric maps were preserved. A separate -- verify run imported each FBX into a clean Blender scene. All 88 bone names and parents matched SKM_Manny_Simple. Every mesh retained its armature and weight sums of 1.00000. The first-person ski tips reached 0.90000 m forward. Idle, Tuck, CarveLeft and CarveRight showed pelvis motion and zero loop error to six decimals. See [verification log](../../SourceArt/Vento/Skier/rider_verify.log).

| Mesh | Reimported triangles |
| --- | ---: |
| SK_VentoSkier | 117,912 |
| SK_VentoSkier_LOD1 | 29,477 |
| SK_VentoFPArms | 69,864 |

## Remaining differences

The face still has smoother, more symmetrical lips and cheeks than the reference. Stubble is painted and the vents are surface details. The shell folds are more regular, the pack is simpler and the grip hides much of the finger separation in first person. The wrist and finger poses are fixed around the poles. The preview slope lacks the target's snow spray and mountain reflections. Visual checks covered the rendered poses only. The source mannequin still reports a missing EnvSamplerTex path. Verification was Blender-only, without Unreal or a commit.
