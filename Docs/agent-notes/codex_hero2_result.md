# Round 51 | Vento chase skier

[Placement script](../../Tools/place_vento_hero.py) · [Brief](codex_hero2_brief.md)

**Ready for the lead's UE 5.9 run.** `python -m py_compile Tools/place_vento_hero.py` passed. The measurements below come from offline FBX and placement checks. I did not launch Unreal or Blender, generate a render, save a level, download anything or commit. I have not observed `VENTO_HERO_OK` for this revision.

## What changed

In [r57](../../SourceArt/Vento/Renders/r57_play_spray.png) the legs nearly disappear into one silhouette. [r50](../../SourceArt/Vento/Renders/r50_skier_third.png) shows the diagonal bend more clearly. [r54](../../SourceArt/Vento/Renders/r54_play_backflip.png) also makes the boot size and stance easy to compare with the [carve](../../SourceArt/Vento/Reference/target_skier_third_person.webp) and [outfit](../../SourceArt/Vento/Reference/target_rider_outfit.webp) references. The original knees did flex forward, but in the first left carve the left knee travelled 32.25 cm sideways from its ankle. The boots were only 25.58 cm apart.

The script now fits both legs to the measured skeleton each frame. It sets lateral knee positions, solves forward flexion with fixed thigh and shin lengths and writes local rotations into the private hero sequences. In a carve, the inside ski leads slightly to keep both shins parallel. Tuck lowers the wrists and trails the poles under the elbows. Snowplough keeps a wide stance with inward tips. The upper body keeps its authored chest and head motion.

Geometry Script reshapes the existing skinned LOD0 panels. It lowers and binds the hem, raises the rear collar, widens the zip, adds shoulder and elbow seams and sharpens the elbow and waist folds. It adds room at the thighs and knees, a seam just below the knee, a flared double gaiter over the boot and wider shells with matching buckle positions. The original orange, navy, dark pack and lime ski colours are unchanged. The seam strips use existing materials. The script reimports the original mesh before fitting it so edits do not accumulate.

Actor labels, order, phases, +Y facing and the −90° downhill alignment before slope adjustment are unchanged. The root stays fixed. The midpoint between the two running surfaces under the bindings stays centred on the actor's XY origin. The vertical offset accounts for the existing 8 cm lift in `play_vento.py`. Collision settings, gates, strip, mountain and gameplay code are unchanged.

## Numerical checks

I read the local binary FBXs and used stand-ins for UE transforms and the controller to reconstruct the written local keys in component space. The check covers **175 frames at 30 fps including endpoints, both legs**, plus the four playable sample times in seconds and four demo start fractions with approximate interpolation. The script repeats the checks on UE pose readback before replacing actors.

For hip H, knee K, ankle A and D = H − A, I projected K onto the hip–ankle line at P = A + D × (dot(K − A, D) / dot(D, D)). Forward is +Y. Each sample must satisfy (K − P).y > 12 cm, 9 < K.y − A.y < 24 cm and H.z > K.z > A.z. Signed left-minus-right knee and ankle gaps must exceed 28 cm. Carve shin divergence must stay below 1°. The script also checks ski heading, pivot, Tuck pole direction, tip spacing and snow contact.

| Actor and clip | Frames | Forward from line, old → new (cm) | Ahead of ankle (cm) | Knee centres (cm) | Minimum tip gap (cm) |
|---|---:|---:|---:|---:|---:|
| Vento_Hero · CarveLeft | 36 | 8.29–17.39 → 20.96–25.91 | 16.00–18.01 | 34.00 | 21.26 |
| Vento_HeroDemo_1 · CarveRight | 36 | 8.29–17.39 → 20.96–25.91 | 16.00–18.01 | 34.00 | 21.26 |
| Vento_HeroDemo_2 · Tuck | 30 | 28.61–28.65 → 28.96–29.99 | 19.40–20.61 | 30.00 | 18.13 |
| Vento_HeroDemo_3 · Snowplough | 73 | 21.46–25.35 → 18.43–20.42 | 14.00–16.01 | 48.71 | 6.36 |

Carve shin divergence fell from 4.37–5.78° to about 0.01°. The skis held 0° yaw in carves and Tuck, and ±18° in Snowplough. The placement calculation against the Kit strip triangles gave 0.25–0.37 cm of lowest-edge clearance across the four loops.

I also applied the garment edits to the source mesh in memory and skinned the vertices with the FBX weights. The five main panels, 560 boot vertices and 1,024 seam triangles matched. The smallest lateral space between opposing knee fabric rings was 9.8 cm in Tuck. A rear projection of the lower trouser legs gave minimum gaps of roughly 17, 16, 14 and 47 px in clip order. This estimate uses 1920 × 1080, 90° horizontal FOV, a camera 450 cm back and 200 cm up, a −12° grade and zero or full steering lean in carves. It samples vertices from just above the knee down to the cuff in horizontal screen bands. It cannot establish visibility through spray or occlusion by other body parts.

## Lead verification and tuning

Run from the project root in cmd.exe.

```bat
Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\place_vento_hero.py r51_hero2
```

Check `Saved/Logs/r51_hero2.log` for `HEROCHK` old/new values and `VENTO_HERO_OK` after the level save. UE import topology, Geometry Script writeback, skin weights and material slots after reload, compressed playback and contact against the higher of the actual strip and mountain remain unverified. The panel walk raises on unexpected topology. Inspect the backlit rear view with spray, both turns, the flip pivot, Tuck pole clearance and the cuff/boot overlap in motion. Check the collar, zip and folds from the front and side as well.

| Control | Starting value |
|---|---|
| `CARVE_WIDTH`, knee lead, lateral shin offset | 34 cm, 17 ± 1 cm, 12 ± 1 cm |
| Carve edge, lateral thigh offset | 18.8 ± 0.9°, 13 ± 1 cm |
| Tuck half-width, hip setback from knee, pole direction | 15 cm, 39.5 ± 0.45 cm, (±0.13, −1, −0.14) |
| Snowplough half-width, `WEDGE_YAW`, edge | 39 cm, 18°, 14°. Reducing half-width to 36 cm left only 0.36 cm between tips. |
| `HEM_DROP`, `KNEE_EASE`, `BOOT_WIDTH` | 4 cm, 1.55 cm, 1.19× |
| Twill tiling / strength | Jacket 1.3 / 0.63, seam 1.3 / 0.48, trousers 1.5 / 0.82 |
| `CLEARANCE` for staged actors | 0.25 cm, adjust in 0.1 cm steps after checking snow |
