# Vento backdrop v4

[Editor script](../../Tools/reshape_vento_backdrop_v4.py) and [plain Python tests](../../Tools/test_reshape_vento_backdrop_v4.py) are ready. **Offline checks passed.** I did not launch Unreal or Blender, change any asset or level, download anything or commit. The v4 asset, actor swap and success log are pending an editor run.

## What changes in the piste view

I compared r29 and r30 with all three requested references. The v3 generator builds the towers as three capped sweeps, separate from the surrounding range. The script replaces the fluted upper sweeps with broad, tapered walls. Each has three winding cuts, including one away from the piste, and a different sequence of fault steps across the crown. The middle summit stays tallest. The outer two drop by about 71 and 78 m. Flared talus fans carry snow at the foot of the walls. Scree is modelled at apron scale.

I projected the source and reshaped triangles in memory from the piste camera position, with simple slope shading. The first pass had continuous shelf bands. Breaking them into shorter outcrops and adding planar fractures made the broad faces and gullies clearer. Some lower shelves still align across the group. The foreground ridge hides part of the aprons, especially on the right. This check omits Unreal lighting, haze, material detail and LOD switching.

## Join, shading and retry behaviour

- Geometry Script splits source LOD0 by connectivity. The 1,200,000-triangle range stays intact. The script measures radial offset from the rectangle centred on (550, 0) m with half-extents (1,150, 950) m. It requires 2,000 vertices at the edge and 2,000 at the 30 m buried overlap, within 1 cm. It logs both counts and locks the entire range, including the 9 km perimeter.
- For each 126,420-triangle cliff, the six rings below local Z = −45 m keep their original positions and colours. The script identifies each island by its base centre and reconstructs the spoke order from the original lean and elliptical azimuth. It rebuilds the wall and cap in XYZ with shared seams and short diagonals. The render check compares all expected and built LOD0 positions as sets of float32 centimetres, allowing vertex splits and reordering.
- [The v3 importer](../../Tools/import_vento_mountain_v3.py) binds `M_VentoTerrain`. [Snow v6](../../Tools/import_vento_snow_v6.py) adds red to a slope-driven rock term. New vertices fade from R = 1 at normal Z ≤ 0.51 to R = 0 at Z ≥ 0.83, with G = B = 0 and A = 1. The shader still uses geometric slope and texture masks. The range keeps its UVs. The towers use a disc UV layout for tangents because the material samples in world space.
- Only `/Game/AlpineWorld/Mountains/Vento/V3/SM_VentoBackdrop_v4` is eligible for deletion. If already bound, the script rebinds `Vento_Backdrop` to v3 and saves Suncrest before deletion. It then duplicates v3, writes only the duplicate, checks topology, reduced LOD presence, material and positions, saves v4, swaps the component and saves the level. A failed run can leave an unbound v4. The same script handles a retry. No transform, collision or playable mountain edits are requested.

## Offline measurements

I read the local binary arrays from `SourceArt/Vento/MountainV3/SM_VentoBackdrop_v3.fbx`, reflected Y, simulated float32 centimetres and ran the geometry pass with the source masks. The installed v3 LOD0 count agrees with `Saved/Logs/VentoMountainV3Check.log`.

| Measurement | Result |
| --- | ---: |
| LOD0 triangles, v3 → v4 | 1,579,260 → 1,579,260 (1.00×) |
| Unique positions before and after | 792,263 |
| Changed positions | 182,703 (60,901 per tower) |
| Locked range + tower base vertices | 602,000 + 7,560 |
| Maximum locked movement | 0.0 cm |
| Changed buried tower colours | 0 |
| XY footprint | 18,000 × 18,000 m |
| Inward wall faces / downward cap faces | 0 / 0 |
| Smallest rebuilt triangle | 0.236 m² |
| Lower-wall radial variation, v3 → v4 | 13.21 → 4.65 m RMS (−65%) |

| From the piste | v3 peak Z (m) | v4 peak Z (m) | Edited vertices with R = 0 |
| --- | ---: | ---: | ---: |
| Left | 1,213.5 | 1,142.6 | 4,828 |
| Centre | 1,353.7 | 1,348.2 | 5,730 |
| Right | 1,141.7 | 1,063.9 | 7,321 |

The fluting check samples all 420 spokes per tower at 5 m intervals from Z = 580 to 660 m. It measures RMS departure from an 11-spoke circular moving average. This quantifies short-scale rib relief in a common height band. It cannot establish perceived repetition at every distance. Between 600 and 800 m, 106,296 m² of wall triangles have face normal Z > 0.88 and zero red at all corners, about 6.4% of wall area in that band. Actual visible snow depends on the shader and occlusion.

## Verification and outstanding UE 5.9 checks

All 10 tests and compilation passed with Python 3.14.7 and UE 5.9's standalone Python 3.13.17. The source test reads the FBX when present. Other tests cover shuffled vertex order, corrupt bases, repeatability, open bottom and closed cap, winding, budget, masks, position checks and mocked retry behaviour.

    python -B Tools/test_reshape_vento_backdrop_v4.py
    python -m py_compile Tools/reshape_vento_backdrop_v4.py Tools/test_reshape_vento_backdrop_v4.py

For the lead's UE 5.9 run from the project root in cmd.exe with Suncrest available for saving, use

    Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\reshape_vento_backdrop_v4.py VentoBackdropV4

Expected final line in `Saved/Logs/VentoBackdropV4.log` after both saves

    VENTO_BACKDROP_V4_OK tris=1579260 moved=182703

I checked the installed UE 5.9 headers and implementation. The existing `Saved/Logs/r31_reshape_vento_rock_v4.log` records a successful **playable mountain** run with the same source-model read, list conversions, buffer fields, static mesh write and render-section query. The remaining API uncertainties for this backdrop are

- `GeometryScript_MeshDecomposition.split_mesh_by_components(mesh, None)` for Python's null pool argument, tuple order and preservation of the four islands and colour overlays. `GeometryScript_MeshQueries.get_num_uv_sets` for the Python acronym spelling and single-channel assumption.
- `GeometryScript_MeshEdits.append_buffers_to_mesh` with an already populated range and repeated appends. Confirm existing UVs, normals, material IDs and colours survive. The earlier script appended to an empty mesh.
- `GeometryScript_AssetUtils.copy_mesh_to_static_mesh` for automatic rebuilding of the inherited quarter-size LOD1 and colour round-trip at this scale. `ProceduralMeshLibrary.get_section_from_static_mesh` for memory use and exact position readback on the larger asset. The prior editor log warns about CPU access in cooked builds.
- `EditorAssetLibrary.delete_asset` followed by `duplicate_asset` at the same path in one commandlet, especially after a previous v4 binding. The retry tests use mocks. Package locks, registry refresh and persistence through `save_loaded_asset` and `save_current_level` need an editor run and reload.

On reload, check the v4 actor binding, terrain material, NoCollision, both LODs, join and skyline from the r29/r30 views. The offline checks do not rule out all intersections between the towers and the supporting ridge.
