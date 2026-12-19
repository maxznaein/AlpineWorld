# Suncrest far mountains · round 49

[Snow v7](../../Tools/import_vento_snow_v7.py) now breaks up the ledges, removes the fine horizontal pattern by 650 m and gives backlit rock a warm, vertically varied fill. **The saved material and level have not been updated.** For the lead's UE 5.9 headless pass, run v7 first and then the unchanged [sparkle v1](../../Tools/apply_vento_sparkle_v1.py). Check for `VENTO_SNOW_V7_OK` followed by `VENTO_SPARKLE_V1_OK`. Neither marker was produced here.

## Visual diagnosis and changes

- In [r45 far chase](../../SourceArt/Vento/Renders/r45_far_chase.png) thin white lines cross separate rock patches at the same heights. In [r47 first person](../../SourceArt/Vento/Renders/r47_first_person.png) they also cut diagonally across the left slope. The old 14 m sine drove both snow deposits and rock tint. Both now use warped, world-space patches from the existing cliff AO texture. Only the deposits and fine tint fade. The underlying slope and vertex paint still define the walls.
- The [first-person target](../../SourceArt/Vento/Reference/target_first_person.webp) and [piste target](../../SourceArt/Vento/Reference/target_suncrest_piste.webp) show pale ribs separated by darker vertical channels. The new rock-only emissive fill follows the existing runoff and a wider, warped projection. It lifts the dark left bands and breaks up broad shadow faces. The two straight lift cables, mesh terraces and cast shadows remain.
- [r39 groomer](../../SourceArt/Vento/Renders/r39_groomer.png) shows the sunlit right wall to preserve. Fill falls to zero as the surface turns toward the sun. Rock gain, colour lift, runoff shading and the midpoint of the strata tint stay the same. Fine lines disappear on lit faces too, so individual pixels will change.
- The terrain material is shared. These are shading changes only. Piste and powder shading, tracks, sparkle, lighting settings, geometry, collision and gates are unchanged. Sparkle already follows v7's rock alpha.

## Offline checks

Both scripts passed `python -m py_compile`. A mock built the terrain and piste graphs twice and applied sparkle twice per build. The rock alpha, vertex blue and emissive connections survived. Invalid fade bounds raised an error. The importer logs `M_VentoTerrain.rock old=… new=…` using the emissive node description, checks readback and reports an existing unlabelled graph as `untagged`.

I evaluated the graph math on a fully rock-painted 45° test slope, sampling a 512 × 600 grid at 1 m intervals with bilinear wrapping of a box-filtered 16 × 16 cliff AO mip. Each pass held camera range constant to isolate the fade. The variation between horizontal rows measures how strongly deposits line up across the wall.

| Test | Mean rock alpha | Standard deviation of row means |
|---|---:|---:|
| Previous v7, any range | 93.63% | 8.09 percentage points |
| Revised, 150 m | 98.28% | 1.46 points |
| Revised, 400 m | 99.14% | 0.73 points |
| Revised, 650 m, 2 km and 4.6 km | 100% | 0 |

Across 307,200 randomized normals and masks, alpha stayed in [0, 1] and was zero for vertex blue ≥ 0.02 or slopes ≤ 35°. On a vertical test wall the red fill varied about six times more across than up over 10 m. Fill halved at sun dot 0.15 and vanished at 0.30 and 0.90.

For a render comparison, the r45 patch at (1410, 169), 32 × 25 px, had median sRGB (42, 61, 82). The r47 left slope at (40, 60), 25 × 16 px, measured (25, 37, 48). With full backlighting and a representative fill multiplier of 1.06, a per-channel film toe estimate at bias −12.35 gives roughly (81, 83, 90) and (70, 64, 59). These estimates omit changes in fog, grading and coverage. They are not measurements of a new render.

## Tuning in v7

| Control | Previous → current | Adjustment |
|---|---|---|
| `BED_SCALE_M`, `BED_WARP_M` | 14 m periodic → 17 × 4 m per texel, 6 m height warp | Reduce 17 for shorter shelves. |
| `LEDGE_SNOW`, `BED_FADE_M` | 0.55, no fade → 0.32, 150–650 m | Lower the end distance if deposits shimmer in motion. |
| `STRATA_DEPTH`, `STRATA_MEAN` | 0.12 → 0.06 peak to peak, midpoint 0.94 | Lower depth for quieter near rock. |
| `ROCK_BOUNCE`, `SUN_DOT` | Zero → (285, 180, 75), full at 0 and off at 0.30 | Reduce RGB together if shade looks luminous. Lower 0.30 if sunlit edges flatten. |
| `FLUTE_SCALE_M`, `FLUTE_WARP_M`, `FLUTE_FILL` | Added 23 × 130 m, 8.5 m warp, 0.32–1.32 strength | Narrow the strength range for softer ribs. Increase 23 if distant ribs flicker. |

**Still unverified in UE 5.9** — graph compilation and persistence, actual colour and contrast, motion stability, and GPU cost of four additional shared AO reads. The shade estimate uses the interpolated normal and atmosphere sun 0. It cannot detect a sun-facing wall in another peak's shadow. Compare the same three views for residual left-side bands, separation from shaded snow and preservation of the bright right wall. No Unreal or Blender launch, explicit material recompilation, downloads or commit.
