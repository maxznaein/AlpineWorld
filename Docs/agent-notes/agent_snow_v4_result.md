# Vento snow V4 result (Fable 5.2, 19 Dec 2026)

Generator: `Tools/make_vento_snow_v4.py` (numpy + Pillow, default `python`, about 2.5 min for everything).
Output: `SourceArt/Vento/SnowV4` (42 PNG, 181 MB with previews). Unreal was not launched. Nothing is imported or wired yet:
`import_vento_snow_v3.py` still points at SnowV3.

Rebuild: `python Tools/make_vento_snow_v4.py` (all), or name stages: `powder crust piste tracks boots spray drift verify preview`.
Cycles check (PowerShell, affinity 0xFFFF): `blender -b -P SourceArt/Vento/SnowV4/Previews/render_cycles.py -- .. PowderIsotropic 6 1 1 Cycles_V4_Powder_Drift.png`.

## Files and the exact UV scale each expects

All normals are tangent-space OpenGL (+Y up; flip green for DirectX). BaseColor is sRGB, everything else linear.
1 UE unit = 1 cm, so world-position UV = WorldPos * 0.01 / tile metres.

| Set | Size | Covers | UV scale (per cm) | Maps |
|---|---|---|---|---|
| `PowderIsotropic_*` | 2048 | 6.0 m square | 0.0016667 | BaseColor, NormalGL, Roughness, Sparkle, Height |
| `PowderMicro_*` | 2048 | 0.5 m square | 0.02 | same five. Blend on top of any snow near the camera |
| `CrustWind_*` | 2048 | 4.0 m square | 0.0025 | same five |
| `GroomedPiste_*` | 2048 | 5.12 m square | 0.0019531 | same five. 64 ridges across U = 8 cm pitch, ridges run along V |
| `SkiTrackPair_A..D_*` | 1024 x 4096 | 2.56 m wide x 10.24 m long | decal, clamp | BaseColor RGBA, NormalGL RGBA, Roughness, Height |
| `BootTrack_*` | 1024 x 2048 | 1.28 m wide x 2.56 m long | decal, wrap V, clamp U | same four. 4 prints, stride 0.64 m, toes towards image top |
| `SnowSpray_Flipbook4x4.png` | 2048 | 16 frames of 512, row by row from top-left | SubUV 4x4 | RGBA, straight alpha |
| `SnowDrift_Height.png` | 4096, 16-bit | 24 m square | 0.00041667 | height only |

Height encoding (16-bit, mid grey = 0 m): `SnowDrift_Height` spans 0.80 m (Nanite displacement Magnitude 80 cm, Center 0.5),
tile `*_Height` span 0.25 m, decal `*_Height` span 0.12 m.

Use notes:
- Powder: normal slopes add, macro x1.0 + micro x0.8 (previews used exactly this). Do not reuse the V3 trick of running the
  tile at 2.6 m with x0.55; the 6 m scale is what keeps the 0.3-1.3 m band empty.
- GroomedPiste: the existing piste UV multiplier `(23.4/5.12, 1020/5.12)` in `import_vento_snow_v3.py` stays valid.
  The double-combed overlap strip with crescents and debris sits at U = 0.31.
- CrustWind and SnowDrift have a fixed wind direction: 20 degrees clockwise from +U as the image is viewed.
- Track decals: alpha is 1 in the groove and banks, partial on thrown crumbs, 0 on all four borders. A = S turn,
  B = long arc right, C = tighter arc left, D = near-straight glide. Use the BaseColor alpha for Roughness too.
- Spray: emitter origin is bottom centre of each frame (x 0.5, y 0.86), burst goes up, key light baked from upper left,
  last row fades out.
- Sparkle is a mask of sparse facets with random strength, not a lit result. It needs a view-dependent gate in the material.

## How it was verified

Numbers from the final `verify` run (it asserts all of them):
- Sizes and modes of all 42 PNG; 16-bit heights not clipped.
- Seam metric (mean difference across the wrap edge / mean difference between neighbours), 21 tiles, both axes: 0.76 to 1.13.
- Normal length error after 8-bit quantisation: max 0.0066 over 9 normal maps.
- Corduroy: dominant frequency is 64 ridges per tile.
- Decal borders: alpha 0 on all edges (track pairs), U edges plus a V wrap check (boot track); every spray frame has alpha 0 borders.
- Long-axis autocorrelation of the powder normal map. Metric: longest / shortest half-correlation length of the slope field
  over 36 directions (1.00 = isotropic), after blurring slopes by 0 / 4 / 16 / 48 px:

| Tile | 0 px | 4 px | 16 px | 48 px |
|---|---|---|---|---|
| SnowV3 PowderOffPiste | 3.55 | 1.87 | 1.81 | 1.62 |
| SnowV4 PowderIsotropic | 1.00 | 1.05 | 1.07 | 1.02 |
| SnowV4 PowderMicro | 1.00 | 1.00 | 1.02 | 1.08 |

Visual, in `SnowV4/Previews` (I opened and compared them with r14, the targets and the real snow photo):
- `Graze_*.png`: numpy eye-height renderer (1.65 m, 960x540, trilinear mips, 8x anisotropic taps). `Graze_V3_Powder_asUE`
  reproduces the smeared streaks of r14 with the V3 tile set up as in Unreal; `Graze_V4_Powder` has none.
- `Cycles_*.png`: Blender 5.3 Cycles CPU, 96 samples, SnowDrift as real geometry (1.26 M vertex fan grid), macro + micro
  normal maps. `Cycles_V3_Powder_asUE` shows the same smear independently; `Cycles_V4_Powder_Drift` and
  `Cycles_V4_Crust_Drift` do not.
- `Top_*.png`, `Board_Top.jpg`, `Board_Graze.jpg`: top-down swatches, 3x3 tiling check, decals on snow, spray sheet, drift hillshade.

Passes: (1) first build; (2) powder clumps changed from creased noise to soft lumps plus real crumbs, sastrugi made pointed
and flat-topped, wider tracks, grainier spray, smoother drift; (3) noise spectra made exactly isotropic (the 48 px figure
had been 1.41), bigger sastrugi with ragged edges and wind flutes, larger track crumbs; (4) two Cycles rounds, drift relief
raised to 61 cm, exposure fixed.

## What still differs from the targets

- Not seen in Unreal. All looks are from my own renderers; Lumen, the triplanar blend and texture compression are untested.
- The target tracks are wide churned bands with clumpy edges. Mine are clean carved slots about 11 cm wide with a narrow crumb fringe.
- Target corduroy has deeper, bluer grooves. Ridge amplitude was kept at the V3 value because V3 corduroy was approved.
- No cast shadows or sparkle glints at distance in the numpy renders; the Cycles renders have no sparkle at all and a warm
  low sun, so they read cream-white, not the blue-shadow look of the targets. That part is lighting, not texture.
- Powder reads as wind-packed, crumbly snow. It is not the deep fluffy powder with tree shadows of the target left edge.
- At 18 m (3x3 tiles) the powder drift blobs can still be found if you look for them; SnowDrift at 24 m and the micro tile
  are meant to mask that, which only Unreal can confirm.
- Track and boot decals fake depth by normal only unless their Height is used for displacement.
- No twigs or dirt specks (seen in the real photo), no limestone/snow-on-rock update: V3 rock sets are unchanged.
