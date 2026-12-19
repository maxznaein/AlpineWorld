# Vento round 16 — trees and timber

[The UE 5.9 script](../../Tools/tune_vento_trees_timber.py) is ready for the headless editor. **No assets were changed or rendered here.** The values below describe what the script will apply. Baselines come from the import scripts, local asset references and source textures. The run log records the actual old and new values.

## Trees

The dark forest has two likely causes. On the near firs, the median visible needle texture value is only (0.0024, 0.0060, 0.0037) in linear RGB. At distance, the crossed planes send baked RGB straight to unlit emissive. The r32 lighting log records a 40,000 lux sun and a manual exposure bias of −11.85 EV. That exposure greatly attenuates a 0–1 emissive signal. It also explains how an orange larch up close can go dark at its billboard transition.

All tree names below are under `/Game/AlpineWorld/Trees/V2/Materials/`.

| Material or instance | Before | After running |
| --- | --- | --- |
| `M_VentoTreeV2` | Masked, two-sided, lit. BaseColor texture directly to Base Color | Square-root lift and species tint, then a snow blend driven by signed PixelNormalWS.z. No added snow underneath. |
| `MI_Fir`, `MI_Snow` | Dark fir sprays and separately painted snowy sprays | Inherit `TT_Larch = 0`. Fir median rises to (0.035, 0.121, 0.059) before slope snow. Painted patches keep their texture and receive a cooler white highlight. |
| `MI_Gold` | Orange sprays shared by Amber and Ochre | `TT_Larch = 1`. Desaturate before lifting dark needles. Median shifts from (0.275, 0.074, 0.004) to (0.281, 0.155, 0.070) before slope snow. |
| `M_VentoTreeV2Card` | Masked, two-sided, unlit, raw BaseColor into Emissive | Tint baked RGB, scale by `CARD_GAIN` and apply EyeAdaptationInverse. The vertical planes lack branch normals, so their painted snow supplies the pattern. |
| `MI_Spire`, `MI_Drift`, `MI_Ridge`, `MI_Frost` | Blue-grey baked conifer cards | Inherit `TT_Larch = 0` and the green card tint. Drift also covers the shrub instances. |
| `MI_Amber`, `MI_Ochre` | Orange baked larch cards | `TT_Larch = 1` applies the same muted gold treatment as the near branches, with billboard exposure compensation. |
| `M_VentoTreeV2Bark`, `MI_Bark` | Opaque lit trunk and branch wood | Unchanged. |

The script leaves wind WPO, masks, normal maps and instanced-mesh usage intact. It updates its tagged colour node in place on subsequent runs. The legacy Vento card materials are outside the six V2 meshes.

## Timber

All three instances use `/Game/AlpineWorld/Materials/Vento/M_VentoPBR`. The shared master, texture maps, tiling, AO and metallic settings stay intact. Tint values are linear RGB with alpha 1.

| Instance under `/Game/AlpineWorld/` | Tint before → after | RoughnessMultiplier before → after |
| --- | --- | --- |
| `Materials/Vento/MI_Glulam` | (1, 1, 1) → (0.35, 0.78, 2.45) | 1 → 1.36 |
| `Props/Chalet/MI_Chalet_Timber` | (0.32, 0.22, 0.16) → (0.32, 0.30, 0.35) | 1 → 1.32 |
| `Props/Chalet/MI_Chalet_Trim` | (0.64, 0.43, 0.28) → (0.52, 0.50, 0.56) | 1 → 1.30 |

`M_Timber` is the slot name on the station, lodge, garage and small buildings. They reference `MI_Glulam`, so other users of that instance change too. Its source map has very little blue. The 2.45 multiplier lifts median blue from 0.021 to 0.052 while red falls from 0.445 to 0.156. Median packed roughness rises from 0.54 to 0.74. Chalet oak starts less orange and keeps lighter trim.

## Tuning after a render

- Compare `r32_piste` and `r31_huts_close` against `target_suncrest_piste` and `target_first_person`. Adjust `CARD_GAIN` (0.52) first if brightness jumps at LOD2. Raise it for black cards, lower it for glowing cards. Scale `FIR_TINT` (0.70, 1.55, 0.98) or `CARD_FIR_TINT` (0.39, 0.85, 0.46) for each distance.
- Lower `SNOW_START_Z` (0.40) to catch steeper boughs. Full weight starts at `SNOW_FULL_Z` (0.92). Reduce `FIR_LOAD` (0.66) or `LARCH_LOAD` (0.20) if green or gold disappears. The new snow colour is `SNOW_RGB` (0.73, 0.80, 0.87).
- Check the isolated larch in `r31_station_up`. Increase `LARCH_DESAT` (0.38) for less orange. Scale `LARCH_TINT` (0.61, 0.52, 0.33) for brightness at both distances.
- Compare `r31_people_close` and the sunlit huts with `target_vento_chalet`. Lower red or raise blue slightly for greyer timber. Reduce the corresponding roughness multiplier if grain looks chalky.

## Checks and limits

`python -m py_compile Tools/tune_vento_trees_timber.py` passed. Both generated HLSL snippets compiled in standalone Direct3D pixel-shader wrappers. In-memory Unreal mocks covered the initial eight saves, a no-change rerun, a card-only retune and failures for missing assets, absent instancing, unexpected wiring, a rejected connection, failed readback and failed save. Texture medians are offline estimates from every fourth pixel per axis, with opacity clipping for foliage.

Unreal was not launched. UE Python bindings, material translation, package saves and reloads, actual exposure compensation, two-sided snow direction, LOD transitions and final colour still need editor verification. No renderer or explicit material compilation is requested by the script.

Run after the tree, scanned-material and chalet imports, which can overwrite these edits. From the project root use

```powershell
Docs/agent-notes/run_ue.cmd C:\AlpineWorld\Unreal\Tools\tune_vento_trees_timber.py TreesTimber16
```

Check `Saved/Logs/TreesTimber16.log` for `VENTO_TT` changes and the final `VENTO_TREES_TIMBER_OK`. Saves are sequential. A later save failure can leave earlier packages updated.
