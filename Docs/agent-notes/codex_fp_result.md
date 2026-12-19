# Round 20 · Suncrest first-person rider

[Placement script](../../Tools/place_vento_fp_rider.py) for UE 5.9 and the [first-person target](../../SourceArt/Vento/Reference/target_first_person.webp). I did not launch Unreal or Blender, download anything, edit the shot list or commit. The level and imported assets have not been changed by this work.

## Run and frame the shot

From the project root in cmd.exe, run

```bat
Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\place_vento_fp_rider.py vento_fp_rider
```

Check `Saved/Logs/vento_fp_rider.log` for **VENTO_FP_RIDER_OK** after the level save. Copy the tuple following `VENTO_FP paste` over the `fp_eye_height` entry in [render_vento_shots.py](../../Tools/render_vento_shots.py). Use `-VentoShots=fp_eye_height` to check that shot in isolation.

The script samples `Vento_Mountain` LOD0 section 0 in world space at (100500, -700) cm and logs `VENTO_FP ground_cm`. It replaces the provisional -21650 cm camera Z with that height plus 168 cm. The tuple keeps pitch -4°, yaw -11°, roll 0° and sun (-15, 142). The numeric height and tuple require the live level.

## What the script places

- Imports `SourceArt/Vento/Skier/SK_VentoFPArms.fbx` with legacy FBX into `/Game/AlpineWorld/Characters/VentoFP`. It saves the separate skeleton, assigns 16 skeletal materials by slot, and uses the lime topsheet and five UV0 normal maps with green flipped. All required mesh and texture files were present.
- **No dedicated FP animation was supplied.** The four skier clips use the full-body bind pose. The script creates `A_VentoFP_Hold` from two identical keys per FP bone and saves looping single-node playback on the component. This preserves the authored grip and pole rake without introducing motion.
- Replaces only actors labelled `Vento_FP_Rider`. The script checks the imported hand and foot positions in centimetres and uses their heading to correct the forward axis. It pitches the rig up 46° relative to the camera, offsets it 4 cm back and 14 cm up in camera space, disables collision and shadow casting, and sets a 4 m cull distance. This is a fixed foreground for this shot. The skis and poles do not physically track the snow.

## Checks and limits

- `py_compile` passed with bytecode captured in memory after the sandbox blocked temporary output. A synthetic transformed mesh tested interpolation, a shared edge, a degenerate triangle and an out-of-bounds failure. I checked the animation and import APIs against the installed UE 5.9 source.
- Read the binary FBX directly and checked all 16 slots, six PNG headers and the bind positions. A 640 × 360 depth test of the projected triangles at an assumed 90° horizontal FOV showed both gloves, orange sleeves, grips, shafts and ski tops. Gloves began at 51% of frame height and tips at 63%. The knees and baskets fall below the crop, and the shafts angle inward on screen compared with the reference.
- Unreal import, material appearance, actual FOV, camera alignment, ground height, saved animation playback and culling in other shots remain unverified. Check the rendered frame before treating the composition as final.
