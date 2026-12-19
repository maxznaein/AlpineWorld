# Vento skier delivery

All generated art lives under `SourceArt/Vento/Skier`. The editable scene is `Source/VentoSkier.blend`. The full rider opens in CarveLeft. LOD1 and the independent first-person mesh and rig are hidden for clarity. The preview camera, HDRI and ground are created at render time.

| FBX | Reimported triangles | Binding |
| --- | ---: | --- |
| SK_VentoSkier | 78,364 | Manny rest pose |
| SK_VentoSkier_LOD1 | 19,592 | Same rest pose, 25.001% |
| SK_VentoFPArms | 50,248 | Separate eye-relative rest pose |

`Tools/make_vento_skier.py` uses the supplied Manny export for joint locations and hierarchy. It builds shaped fabric sections with crossed folds, raised seams, pocket flaps, hood, chest harness and pack, knit gaiter, vented helmet, reflective curved amber shield, stitched gloves, boots, bindings, 1.70 m sidecut skis and 1.25 m poles. The generated PNGs in `Textures` include six OpenGL normal maps and a lime and black topsheet. No external downloads. The supplied snowy hillside HDRI lights the previews.

`Anims/A_VentoSkier_*.fbx` contains four separate 30 fps in-place loops. Idle has 60 samples, Tuck 30 and each carve 36. The solver bends arms and legs, angles the skis and follows wrists and ankles with IK bones. Gloves and poles move as units with the hands. The clips hold and modulate their respective stances. They do not include turn transitions, fall or recovery.

## Camera setup

Use FP_Root with its own bind pose. The origin is between the eyes in metres with forward along -Y and up along Z. The mesh includes both full sleeves, hands and poles, legs from the upper thighs, boots and skis. For the rendered composition, place the camera at the origin looking down 62.49 degrees from horizontal, 17.5 mm lens on a 36 mm sensor, 16:9, 12 mm near clip. For a level camera attachment, rotate the entire FP rig upward by that angle relative to the camera after converting axes. Tune for game FOV. The third-person actions are authored against the original Manny bind pose.

## Reproduction and checks

Run from the project root in cmd.exe. Substitute `verify` for `build final` to run the round-trip checks or `render final` to render the saved blend.

```
start "" /affinity FFFF /wait /b "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python-exit-code 1 --python Tools/make_vento_skier.py -- build final
```

- Compared the outfit, carve and first-person references against Cycles CPU 960 x 540 renders. v1 cropped helmet and tips and missed knees. v2 reframed the rider and fixed the front zipper. v3 exposed the ski graphics and added sleeve zips but the snow clipped the skis. v4 corrected ground height and added a rear check. v5 opened the knees to show boots and exposed the shafts. The final pass adjusted pole rake, leather and lens response and validated the simplified geometry. See `previews/final_third.png`, `final_rear.png` and `final_first.png` at 32 samples.
- Reimported all seven FBXs into empty Blender scenes. Bone names and parent links matched the 88 supplied bones. All meshes had armatures and vertex weight sums of 1.00000 to five decimals. Reimported ski length was 1.70 m. Pelvis displacement from the first frame reached 19 mm for Idle and Tuck and 30 mm for both carves. First and last pelvis positions matched within 0.0001 m. See `run.log` for the last verification.
- Blender warned about an empty EnvSamplerTex path in the supplied mannequin and could not write an OS thumbnail outside the workspace. The source body is removed and the blend and render files saved successfully.

## Limits

The knit gaiter covers the face in place of the reference's visible jaw. Fabric folds and gloves still look more sculpted than the photographic target. The first-person shafts overlap the sleeves for much of their length. The preview is a downhill gear inspection view and omits the wider resort scene and spray. Check garment overlap, ski edge contact, pole planting and small LOD hardware in motion. Folds are static geometry and there is no ground collision solver. Unreal import, root scale, animation retargeting and material fidelity remain untested. Rebuild shader settings from the blend as needed, including UV scale and normal green-channel convention. Unreal was never launched and no commit was made.
