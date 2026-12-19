# Suncrest off-piste snow · round 23

**Rerun sparkle after every v7 run.** Use the lead's UE 5.9 headless runner for [import_vento_snow_v7.py](../../Tools/import_vento_snow_v7.py) and check for `VENTO_SNOW_V7_OK`. Then run [apply_vento_sparkle_v1.py](../../Tools/apply_vento_sparkle_v1.py) and check for `VENTO_SPARKLE_V1_OK`. V7 rebuilds the terrain and strip graphs, removing the sparkle patch. The strip recipe, binding and sparkle treatment are unchanged. The saved assets still need both runs.

## What changed

In `r36_piste.png` the right shoulder changes brightness along triangle edges. V7 used the cross product of world-position derivatives for both snow lighting and projection weights. Each triangle got one direction, even where the mesh had smooth normals. Terrain now uses normalized `VertexNormalWS` for both at all distances. Terrain sparkle also uses that interpolated direction for its sun test. Its screen derivatives still filter the glints.

`M_VentoTerrain` and `/Game/AlpineWorld/Materials/Vento/M_Snow` share the fresh-snow graph. Triplanar weights use the fourth power of the normal components. The graph rotates the second wind sample and its slope basis together, combines the layers in the surface tangent plane and normalizes in world space. It uses SnowV4 OpenGL green toward decreasing V. Two broad fields modulate albedo. Default Lit gets a small additive blue fill calibrated for the daylight exposure. This approximates scatter in shade and also contributes in sunlight.

The station close-ups showed continuous rough powder between the depot, people and steps. V7 reads the actor ending in `BaseStation` and the `Vento_Chalet_*` locations on level load. Two walking paths cross the plaza, two ski arrivals cross the approach, and a path along the west chalet fronts branches toward each building. Rerun v7 and sparkle if these actors move. The paths are static material detail. They leave geometry, collision, gates and actor transforms alone.

Only terrain powder gets traffic. The shader skips the track reads outside the paths, fades on steep slopes and uses BaseColor alpha because normal compression loses alpha. `BootTrack` wraps along its 2.56 m length with a 64 cm stride. Each `SkiTrackPair_B` covers one 2.56 × 10.24 m arc. Both perturb the normal and darken and polish the troughs. Keeping traffic out of shared `M_Snow` also keeps prints off roofs and props using it.

## Tuning

| Control in v7 | Starting point and adjustment |
| --- | --- |
| `DETAIL` | Crust, granules and grain start at 0.28, 0.62, 0.38 through 3 m. The 8, 20, 45 and 90 m rows follow the SnowKit spec. Grain reaches zero at 20 m, granules at 45 m. I extended crust from 0.06 at 90 m to zero at 160 m. Lower the near granules first if the banks look gritty. |
| `CRUST_TILE_M`, `WIND_ROTATION`, `WIND_FREQUENCY` | 4 m, 67°, 0.61. The longest wind ridges span about 0.95 and 1.56 m. Reduce tile size for smaller forms. |
| `FRESH`, `MACRO_GAIN`, `SCATTER` | Linear RGB (0.79, 0.825, 0.86), ±2.8% broad variation, fill (12, 32, 65) at 40,000 lux and bias −12.35. Reduce gain for quieter slopes or reduce fill if contacts wash out. |
| `PACKED`, `PACKED_ROUGHNESS`, `PACKED_RELIEF` | (0.70, 0.735, 0.79), 0.59 roughness and 38% of fresh relief. Raise roughness if paths look wet. Raise relief if the lanes look swept clean. |
| `PRINT_STRENGTH`, `traffic_routes` | 0.68 normal strength, 0.46 deepest trough roughness. Reduce strength if lips look sharp. Outer half-widths are 6.2 and 4.1 m for plaza foot traffic, 3.2 and 3.1 m for skis, 3.85 and 2.45 m at the chalets. Reduce widths to narrow the packed areas. |

## Offline checks and limits

- Python compilation passed for both scripts. Standalone DXC pixel shader tests passed for the generated traffic code and terrain sparkle using the local UE 5.9 normal unpacking function. A mocked graph accepted sparkle twice and preserved the rock and blue piste masks. Missing and duplicate station anchors and missing chalets raised errors.
- Compared the generated graphs to the round 21 source. Rock cover, the rock inputs to colour, normal, roughness and AO, and the standalone piste graph matched. Strip groove and glint HLSL matched byte for byte.
- A NumPy evaluation using the source maps matched all fresh bank outputs to unpainted terrain at 9,000 off-piste samples. No traffic reached those points. Median normal deviation from the smooth input fell from 8.8° at 3 m to 3.6° at 20 m, 0.63° at 90 m and zero at 160 m. These estimates use full-resolution detail maps before GPU mip filtering.
- Using logged actor positions and 25,000 flat-ground samples per box, the CPU path calculation gave compaction above half strength on 58.8% of the plaza box (X 107500–110500, Y −9400 to −7700 cm) and 50.4% of the chalet walk box (X 113000–114000, Y −4400 to 870 cm). These boxes include any ground hidden by props.

Unreal and Blender were not launched. No downloads, asset writes, explicit material recompilation or commit. UE graph import, engine shader compilation, compressed texture response, GPU cost and final lighting remain unverified. Compare both shoulders against `r36_piste.png` in motion and at distance. Check the approach cuts and stair alignment against `r34_people_close.png` and `r33_huts_close.png`, then inspect chalet doors and any other shared snow slots. Split mesh normals, silhouette edges and cast-shadow breaks can still show through a smooth material.
