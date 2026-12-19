# Suncrest rock colour and snow edges · round 18

**Run [snow v7](../../Tools/import_vento_snow_v7.py) first, then rerun [sparkle v1](../../Tools/apply_vento_sparkle_v1.py).** V7 clears and rebuilds both patched graphs. Check for `VENTO_SNOW_V7_OK` followed by `VENTO_SPARKLE_V1_OK`. The saved assets and r33 renders still show the previous version.

## What caused the blocks

The old slope came from the normalized cross product of the screen derivatives of world position. That gives one normal per triangle. The old mask also doubled the slope ramp before clamping, leaving only about 5° of transition inside the 40–50° window. Even the noise projection weights came from the face normal. Adjacent triangles could switch directly from snow to dark rock.

The new rock mask, projections and rock shading use normalized `VertexNormalWS`. Both v4 mesh builders supply averaged normals. Two oblique world-space samples of the cliff AO texture shift the boundary continuously across faces. Mip 7 reduces the 2048² texture to 16², giving 38 m and 115 m per filtered texel. Only the rock AO texture is kept resident to stabilize that mip. This costs some texture memory.

The mask now spans 32–64°. World Z bands wander around the mountain builder's 14 m bed spacing. They lighten the upper bands with actual snow and darken the lower beds. Vertical runoff uses roughly 10 × 95 m per filtered texel. From 1.5 to 3 km the eased slope blend fades to a gentler linear blend with at most 80% rock before ledge snow.

The standalone piste and powder graphs, terrain snow layers, forest tint and vertex blue piste blend are unchanged. The terrain roughness output still exposes the final rock alpha and the inner snow blend to sparkle. Pure snow keeps its original derivative normal. Hard mesh silhouettes, cast shadows and some snow-side facet shading can remain.

## Colour measurements and aim

Median 8-bit sRGB from the original images. Boxes are (left, top, right, bottom) in pixels from the upper left, excluding right and bottom. These are small patches of comparable faces under different lighting.

| Image | Lit rock box → RGB | Shaded rock box → RGB |
| --- | --- | --- |
| target_suncrest_piste.webp | (1046,105,1058,119) → **229,209,198** | (1078,103,1089,113) → 102,110,130 |
| target_first_person.webp | (941,75,953,82) → **229,205,193** | (1000,113,1020,135) → 158,157,180 |
| target_resort_chairlift_wide.webp | (966,87,977,102) → **207,190,189** | (1016,152,1046,182) → 157,155,172 |
| r33_skier_third.png | (1802,224,1818,236) → 120,118,110 | (1718,276,1730,294) → 43,62,83 |
| r33_piste.png | — | (1045,247,1071,290) → 58,73,89 |
| r33_huts_close.png | (1780,294,1803,311) → 130,131,131 | — |

Aim for **about (222, 210, 195) in sun** and at least the cooler piste target's separation from the firs in shade. The old 0.42 gain and stacked darkening gave roughly (0.147, 0.128, 0.102) linear rock. The new graph retains 56% of the source colour, adds a warm linear floor and halves the strength of rock occlusion. Simulated mean bare rock is **(0.606, 0.523, 0.438)** before lighting. No extra emissive or lighting change.

At −12.35 EV and 40,000 lux the diffuse factor is `40000 × 2^−12.35 / π ≈ 2.439`. With the lighting script's (255,244,226) sun converted to linear and an assumed 0.70 combined incidence and transmission factor, that mean gives exposed linear (1.034, 0.808, 0.569). A per-channel approximation of the UE 5.9 default film curve followed by sRGB gives **(222, 213, 197)**. This estimate omits skylight, fog, colour transforms, grading and specular. Shade depends heavily on sky and bounce light and needs a render check.

## Tuning after the next render

| Control in v7 | Default | Adjustment |
| --- | --- | --- |
| `ROCK_GAIN`, `ROCK_LIFT` | 1.0, (0.49, 0.41, 0.335) | Try gain in 0.05 steps. Raise the floor for dark crevices or lower red if the right wall turns peach. |
| `BARE_ROCK_DEG`, `EDGE_WIDTH_DEG` | 64°, 32° | Raise the first to retain more snow. Widen the second to soften toward gentler slopes. |
| `EDGE_NOISE`, `EDGE_SCALES_M` | 0.22, (38, 115) | Lower noise for fewer patches. Keep it at or below 0.225 for a monotone slope ramp with the red bias. |
| `LEDGE_SPACING_M`, `LEDGE_SNOW` | 14, 0.68 | Reduce snow if the towers look striped. Increase spacing if lines merge at range. |
| `STREAK_DEPTH`, `STRATA_DEPTH` | 0.30, 0.16 | Increase separately for stronger runoff or bedding. |
| `FADE_RANGE_M`, `FAR_ROCK` | (1500, 3000), 0.80 | Start earlier if blocks persist behind the station. Raise far rock if the towers wash out. |

## Checks

- `python -m py_compile Tools/import_vento_snow_v7.py` passed.
- A Python mock evaluated the importer graph over 40,950 combinations of slope, vertex RGB, AO and distance. Coverage stayed bounded and monotone with slope, snow stayed pure through 32°, and the snow colour, fill and normal checks passed.
- At 30,000 world positions using a box-filtered AO mip and mean source colours, the 49° near mask ranged from 0.20 to 0.59 at the 5th and 95th percentiles. Mean 75° coverage including ledges fell from 0.924 near to 0.739 far. A 600 m vertical sample showed 42 snow bands crossing 75% rock coverage.
- The actual sparkle patch functions passed first and repeat application on the simulated terrain and piste graphs. They reused the final masks and preserved emissive.

Unreal and Blender were not launched. Editor bindings, shader compilation, saves and the new appearance remain unverified. Compare the ridge behind the station in `r33_piste`, the right wall in `r33_skier_third` and the shaded towers beside the firs in `r33_huts_close` after both jobs.
