# Round 55 — Vento tracks and spray

**A sideways stop on either set of gear now uses one shaved bed with a broken bank along high V.** The material builders are ready for the lead's UE 5.9 run. No editor was launched and no level or material packages were rebuilt here.

## Integration

1. Run the existing `Tools/place_vento_ski_tracks.py` through `Docs/agent-notes/run_ue.cmd` first. It imports `Tools/vento_trail_material.py` and builds `M_SkiTrailDecal`, `_Board`, `_Scrape` and the `_Old` instance at `Age=.45`. Expect `VENTO_TRACKS_OK`.
2. Run `Tools/place_vento_play_pool.py` through the same wrapper. It imports the shared graph helpers, builds `M_SnowPuff` and replaces the two pool label families in Suncrest. Expect `VENTO_POOL_OK trails=300 puffs=48` after saving.

All material paths remain under `/Game/AlpineWorld/Materials/Vento/`. The two callers are unchanged. U runs along each piece, V across. The 100 cm projection becomes 170 cm when `play_vento.snow()` applies its 1.7 scale. The game still controls the 48 moving spheres through `Density` at custom primitive float 0. I added a static `PuffPhase` at float 1 so overlapping actors sample different eddies. All patterns use procedural material expressions with inline HLSL. They require no texture assets.

## What came across

Source references are relative to [zip_snow](zip_snow/).

| Feature | Original source | UE adaptation |
| --- | --- | --- |
| Twin ski grooves and single board cut | `powder.js` Tracks 13–39, `rows` 114–161 and `snow-flow.js` `gearOf` 16–18 | Map the base edges to the original .29/.71 texture coordinates. Use the .18–.66 trough, asymmetric .55 wall, .76 crest and .78–1 spill. The two ski centers remain 34 cm apart. The board gets one wider channel. |
| Chunky interrupted edges | `powder.js` 22–36, 92, 156–161 | At 384 rows and .82 repeats/m, 12 rows span 3.81 cm. Staggered world cells, grit and a 70/30 spill test break the lip. The three waves have periods of about 61, 13.5 and 6.4 cm along world X at fixed Y. World XY keeps the pattern continuous through piece boundaries. Fine noise fades with pixel footprint. |
| Blue floor and darker wall, white sunlit rims, older cuts | `powder.js` 32–49, 62–72 | Approximate the canvas colors in linear RGB. The fresh groove floor starts at (.342, .434, .787), the rim at (.966, .966, 1). UE lights the relief. `1-Age` scales height and coverage. |
| Apparent cut depth and raised crumbs | `powder.js` 19–20, 151–161, `snow-shade.js` `pressedHeight` and `driftGradient` 77–86, `snow-crust.js` `cutSurface` 20–35 | Reconstruct the snow plane from world-position derivatives and apply the height gradient in both directions. The world normal follows the slope even in the flat center. Only material shading changes. |
| Braking band and downhill pile | `powder.js` `rows` 124–161, `snow-flow.js` `loading` 72–102 and `release` 245–251, `snow-banks.js` `paint` 54–81 and `bow` 102–105 | The fixed stop profile adapts the swept footprint and loaded-edge bias. Fresh full coverage replaces groomed color, normal and roughness in the bed. One rough bank rises at V≈.85 with scattered blocks beyond it. No ski or board line is drawn inside. |
| Changing mist silhouette and dense core | `snow-clouds.js` `mistVS` 22–32 and `mistFS` 46–76, 90 | Two animated local 3D noise fields, the second warped at 2.31× scale. The first contributes .64 of the detail. The projected radius accounts for the game's half-height spheres. Noise shifts the soft threshold inside a fading outer envelope. Near-camera fade spans 78–265 cm. |
| Dense foot and thin top | `snow-flow.js` `release` 274–278 and `snow-clouds.js` `draw` 251–258 | Reduce density toward the top by up to 61% using relative puff height as a proxy for ground clearance. Apply an 8 cm depth fade at intersections. Duration and expansion remain under gameplay control. |
| Lower blue eddies, bright side and warm fringe | `snow-clouds.js` `mistVS` 31–32 and `mistFS` 77–90 | Use atmosphere sun 0, a perturbed normal, fold contrast, the original blue-to-white palette, rim and fifth-power forward scatter. Single-sided unlit translucency evaluates this lighting once and compensates for daylight exposure with `EyeAdaptationInverse`. It assumes daylight and receives no local shadow information. |

## First tuning pass

| Location | Starting values and effect |
| --- | --- |
| `_profile`, `_GROOVE` | Ski and board half-widths 4.2 and 10.5 cm, outer margins 3.6 and 5.6 cm. Increase the margins for more separation between floor and lip. Reduce the 2.1 cm cut or 1.65 cm lift for hardpack. Lower the .86 opacity multiplier if the blue cuts dominate. |
| `_TRACK_NOISE`, `_RELIEF` | 1.15 cm grit, 3.81 cm chunks, 17 cm patches. Increase patch size for longer breaks. Reduce the 1.24 gradient cap if faces flash at grazing angles. |
| `_SCRAPE`, `_SCRAPE_COLOUR` | Flat depth 2.6 cm, bank center .852, radius factor .042–.080 of V, lift multiplier 6.4 cm, chips .88–.985. Reduce lift for a softer bank or increase .31 floor roughness for less shine. Keep the interior opaque to erase corduroy. |
| `_MIST`, `puff_material` | Primary scale (1.72, 1.72, 1.98), time drift (.41, −.29, −.73) cells/s. Lower 2.07 for gentler breakup, .86 for lower peak opacity or .91 for dimmer spray. Shorten the 8 cm intersection fade if the foot disappears. |

## Checks and remaining risks

- Both files passed `py_compile`. The installed DXC compiled all three profile/relief/color combinations and mist as standalone shader model 6.6 pixel shaders with warnings treated as errors.
- A mocked editor run built the graphs and old instance and ran pool placement twice. Both runs produced the expected labels, dimensions, mesh, phase values and counts. Invalid kind, invalid age and a failed wire raised errors. These were simulated runs.
- An offline numeric check sampled 500 rows over 5 m and 1,001 V positions per row at full detail. The fresh scrape had coverage 1 and constant −2.6 cm height throughout V=.13–.74, a 103.7 cm interior. Median crest V was .855. The ski gap was clear and the board center covered. Age 1 removed all cuts. For one horizontal puff view at two times, mean center alpha was .49/.63 and outer annulus alpha .05/.06. Density 0 and the silhouette boundary both reached zero.
- Still unverified in UE 5.9 are Python bindings, custom-node translation, saving and reloading the graphs and phase data, DBuffer response on the piste, decal overlap on turns, direction of the visible bank, final exposure, intersection softness and cost with 48 overlapping puffs. Check a board stop and a ski stop from the chase camera. The coverage measurements precede slope and engine decal fades.

## What needs more than these assets

- **Stance and persistence.** `powder.js` `rows`, `update` and `keep` use actual boot positions, edge bite, changing skid width, a plough V, ice gaps and a history ribbon. The current callers supply a kind and a projection. A real wedge, switching loaded side or time-based snow refill would need additional inputs or geometry. V near 1 is fixed by the brief.
- **Grains and clods.** `snow-flow.js` `edgeOrigin`, `advance`, `release`, `integrate` and `breakUp` need a moving emitter, velocities and terrain contact. `snow-clouds.js` `grainVS/FS` and `clodVS/FS` need separate streak and opaque tumbling mesh batches. The original samples at 120 Hz and budgets up to 1,152 grains and 160 clods. A clod can skip once and shed chips. The current mist has the game's 0.6 s lifetime and no separate particle simulation.
- **Edge curl.** `snow-curl.js` `SnowCurl.draw` 80–140 builds four moving rail strips for skis or two for a board, each with 28 steps and six rows. It needs the live edge origins, loading, speed and terrain height. A settled decal cannot roll up from the rider's edge.
- **Snow field and shadows.** `snow-shade.js` `PowderShade.cast/splat`, `snow-banks.js` `mark/settle/paint` and `snow-crust.js` `scuffed/cutSurface` rely on shared field data or piste shading. Dynamic contact and cast shadows, settling banks, traffic wear and true displacement remain outside these builders.
