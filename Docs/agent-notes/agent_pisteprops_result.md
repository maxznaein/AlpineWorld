# Piste furniture result

Script: `Tools/make_vento_pistefurniture.py` (`-- build` exports FBX + stats.json, `-- preview <tag>` / `-- closeup <tag>` render Cycles CPU 960x540 from the exported FBX).
Output: `SourceArt/Vento/PisteProps/` (16 FBX, one object each, metres, Z up, FBX_SCALE_ALL, UV0 box-projected in metres).
Previews: `preview_v1..v7_*.png` (7 iterations; v7 is the latest: `_1_piste_edge`, `_2_structures`, `_3_natural`, `_4_marker`).

| FBX | tris | size m (X x Y x Z) | file | material slots |
|---|---|---|---|---|
| SM_PisteMarker_Blue | 412 | 0.43 x 0.083 x 2.23 | 23 KB | M_Steel, M_BluePlastic, M_Snow |
| SM_SafetyNet_Orange_Section | 684 | 4.05 x 0.05 x 1.23 | 27 KB | M_Steel, M_OrangeNet, M_Rubber |
| SM_FenceRail_Timber | 140 | 3.001 x 0.261 x 1.16 | 18 KB | M_Timber |
| SM_DrystoneWall_Section | 2672 | 3.058 x 0.696 x 0.756 | 128 KB | M_Stone |
| SM_FlagPole_Red | 328 | 1.297 x 0.14 x 6.062 | 25 KB | M_Steel, M_Cloth, M_Snow, M_Rubber |
| SM_SnowBank_Edge | 600 | 3.027 x 1.5 x 0.594 | 29 KB | M_Snow |
| SM_Boulder_Snow | 320 | 2.105 x 1.669 x 1.054 | 25 KB | M_Stone, M_Snow |
| SM_SkiRack | 600 | 2.12 x 0.94 x 1.24 | 26 KB | M_Steel, M_Timber, M_Rubber |
| SM_Bench_Timber | 268 | 1.7 x 0.51 x 0.921 | 20 KB | M_Steel, M_Timber |
| SM_Lantern_Post | 304 | 0.3 x 0.3 x 2.82 | 22 KB | M_Steel, M_LanternGlass |
| SM_SnowShrub_A | 1028 | 1.555 x 1.419 x 0.794 | 59 KB | M_Timber, M_Snow, M_Foliage |
| SM_SnowShrub_B | 1108 | 1.806 x 1.664 x 0.459 | 62 KB | M_Timber, M_Snow, M_Foliage |
| SM_SnowShrub_C | 948 | 0.809 x 0.802 x 1.169 | 56 KB | M_Timber, M_Snow, M_Foliage |
| SM_SnowShrub_A_LOD1 | 15 | 0.9 x 0.779 x 0.75 | 15 KB | M_Foliage |
| SM_SnowShrub_B_LOD1 | 15 | 1.3 x 1.126 x 0.55 | 15 KB | M_Foliage |
| SM_SnowShrub_C_LOD1 | 15 | 0.7 x 0.606 x 1.05 | 15 KB | M_Foliage |

## Notes
- Extra slots beyond the requested list: `M_Foliage` (shrubs, LOD cards) and `M_LanternGlass` (emissive lamp). Everything else uses the requested names.
- Net is real thin cross-hatch geometry (10 cm grid), no alpha card needed.
- Shrub LODs (`SM_SnowShrub_X_LOD1`) are 3 crossed silhouette cards (15 tris); no alpha texture is authored, so they need a foliage card texture/alpha in UE or can be used as flat M_Foliage.
- Flag star and marker arrow are plain geometry in `M_Snow` (white); no text/logos/real flags.

## Still differs from the targets
- Preview materials are flat procedural colours; no authored textures (stone, timber, needle foliage, snow) so the realism gap to the concept art is mostly texture/lighting.
- Shrubs are chunky low-poly (tri counts 950-1100, above the ~800 goal) and read as stylised mounds, not true dwarf pine needles; real look needs an alpha-card needle texture on the cards.
- Drystone wall stones are still rounded cushions rather than crisp split limestone; snow bank is smooth and lacks wind-crust detail; boulder snow cap is face-painted patches with slight push-out.
- Flag is a static wave; marker/net/posts are perfectly straight (no lean, sag or ground burial variance).
- Not imported into Unreal (not run, per instructions).
