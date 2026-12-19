# Vento rock colour · round 15

[Snow v7](../../Tools/import_vento_snow_v7.py) changes the rock blend and colour in `/Game/AlpineWorld/Materials/M_VentoTerrain` for both v4 meshes. The script is ready for UE 5.9. The saved material is unchanged.

## Why the walls looked white

The clearest cause is the last roughness mask in v6. Even a fully rock-painted wall gets snow mixed back in.

- The geometric slope ramp starts at about 28° and reaches full strength at 53° (`abs(N.z)` from 0.88 to 0.60). V6 multiplies it by `0.55 + 0.75 × AO`, adds vertex red and clamps. Dark crevices can lose rock where red is low. High red can also expose rock on a flat shelf.
- The mountain reshape sets edited vertices to R = 0.025 above normal Z 0.75 and at least 0.90 elsewhere. Rebuilt tower vertices fade from R = 1 at Z ≤ 0.51 to R = 0 at Z ≥ 0.83. Both scripts already favour rock on steep walls.
- **After** that clamp, v6 removes up to 55% of the rock using projected roughness. The source mean of 0.848 gives `0.55 × clamp(4 × (0.848 − 0.72), 0, 1) ≈ 28%` snow even with R = 1. The graph never samples `SnowOnRock_Mask.png`.

Using mean source values on a steep wall with powder as the snow layer gives approximate linear RGB **(0.524, 0.520, 0.513)** in v6 and **(0.147, 0.128, 0.102)** in v7. The pale, nearly neutral v6 mix leaves little colour in bright highlights at the existing −11.85 exposure bias. These are material calculations before lighting and fog. The exposure setting is unchanged.

## Five controls at the top of v7

| Constant | Default | How to tune |
| --- | ---: | --- |
| `BARE_ROCK_DEG` | 50° | Lower to expose gentler faces. Raise to keep snow higher up steep slopes. |
| `EDGE_WIDTH_DEG` | 10° | Increase to spread the soft transition onto gentler slopes. Decrease for a tighter edge. |
| `ROCK_GAIN` | 0.42 | Lower if sunlit rock still washes out. Raise if shaded towers look too dark. |
| `STREAK_DEPTH` | 0.55 | Raise for darker vertical runoff. Lower toward zero to fade it. |
| `STRATA_DEPTH` | 0.28 | Raise for stronger horizontal bedding. Lower toward zero to soften it. |

At these defaults, slopes up to 40° stay snowy and slopes from 50° are bare. Inside that band, projected rock AO and vertex red move the soft edge. World-space XZ and YZ texture samples stretch dark features vertically and horizontally on the warm rock layer. Snow colour, forest tint, piste blending and the standalone materials retain their v6 logic.

## Verification

`python -m py_compile Tools/import_vento_snow_v7.py` passed. A Python simulation of the terrain graph passed 6,825 combinations of slope, vertex masks and AO, including both slope limits, monotonic blending and unchanged snow colours. I compared the two supplied renders with all three targets.

I did not launch Unreal or Blender. Graph connections, shader compilation, the `VENTO_SNOW_V7_OK` log marker and the rendered result remain unverified. The main visual checks are streak visibility through haze on the distant r32 towers and highlight detail on the sunlit r31 walls.
