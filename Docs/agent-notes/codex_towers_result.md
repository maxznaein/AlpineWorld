# Vento rock v4

Delivered [the editor script](../../Tools/reshape_vento_rock_v4.py) and [six plain Python tests](../../Tools/test_reshape_vento_rock_v4.py). Unreal and Blender stayed closed. No assets or levels were written, no downloads were made and nothing was committed.

## What will change in the view

**The three distant fluted towers will remain unchanged.** I compared both r29 renders with all three target images. The [v3 generator](../../Tools/make_vento_mountain_v3.py), [importer](../../Tools/import_vento_mountain_v3.py) and [v3 report](codex_mountain_result.md) place those towers on `Vento_Backdrop` using `SM_VentoBackdrop_v3`. The brief authorizes only `Vento_Mountain`. Its nearer ridge, local spires and steep rock patches receive the new relief. Smooth low-red slopes and flat summit caps stay fixed. Changing the skyline in the r29 views would require a separate backdrop pass.

## Geometry and safeguards

- The script resolves the source package from the one named actor in Suncrest. It requires v3, an upright unit-scale component, a welded heightfield, one material and one LOD0 section. It refuses an existing v4. Only the sibling duplicate receives the mesh write.
- The source mask must have R > 0.55 and an upward normal with Z below 0.75. G > 0, B > 0.02 and the inclusive 60 m XY radius around every B > 0.02 vertex are locked. Shared edge splits use eligible endpoints and recheck midpoint eligibility. A split costs at most two triangles, with a hard 3× LOD0 limit.
- Seed 42917 drives broad warping, narrow winding cuts, broken high rims and rough lower ramps. The heightfield moves only along Z, bounded to 24 m. Irregular beds have 3–25 m spacing and nominal 1–6 m horizontal treads. The profile reserves 30% of each interval for the riser, so very steep or thin beds can have narrower treads. Local slope, mask falloff and sampling also affect realized width. Scree is surface relief.
- Recomputed area-weighted normals drive snow on edited points with Z normal above 0.75 (R = 0.025) and rock elsewhere on the edited wall (R ≥ 0.90). Other colours pass through. The script rebuilds planar 10 m UVs and requests tangent recomputation.
- Before the swap it checks the built LOD0 count and material, then compares the actual render section against source positions in float32 centimetres by XY. Missing vertices, XY changes or any displacement of an ineligible vertex raise an error. It saves the duplicate, swaps the component, checks the material and saves the level. A failure after duplication can leave a v4 package that blocks a retry.

## Checks completed

All six tests and `py_compile` for both files passed with Python 3.14 and the standalone Python 3.13 bundled with UE 5.9. The tests cover protection boundaries, deterministic bounded displacement, bed spacing, winding, shared edges, budget, snow, colour preservation and rejection of a shifted or missing protected vertex.

I also read the local `SourceArt/Vento/SM_VentoMountain.fbx` binary arrays in memory, reflected Y, triangulated the quads and ran the pure geometry pass. An independent disk calculation on the original grid checked the piste buffer. These are offline figures. Unreal's imported masks, diagonal choices and build can differ.

| Offline measurement | Result |
| --- | ---: |
| Original vertices | 423,728 |
| LOD0 triangles before → after | 844,440 → 1,240,577 (1.47×) |
| Original vertices moved before float32 rounding | 18,650 |
| Moved including new vertices, simulated float32 cm | 216,767 |
| Edited vertices classified as snow | 38,353 |
| Original vertices in piste buffer | 116,666 |
| Original vertices in buffer or tree zone | 338,500 |
| Maximum protected displacement | 0.0 cm |
| Protected colour changes | 0 |

## Lead run and UE 5.9 verification

Required plugins are Python Script Plugin (`PythonScriptPlugin`), Geometry Script (`GeometryScripting`), Editor Scripting Utilities (`EditorScriptingUtilities`) and Procedural Mesh Component (`ProceduralMeshComponent`). The existing `Saved/Logs/VentoMountainV3Check.log` shows all four mounted. From the project root in cmd.exe with exclusive project access, run

    Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\reshape_vento_rock_v4.py VentoRockV4

Look in `Saved/Logs/VentoRockV4.log` for the before/after counts and the final `VENTO_ROCK_V4_OK tris=<n> moved=<n> protected_max_move=0.0`. No material recompilation is called.

I checked the installed 5.9 reflected declarations and implementation in GeometryScriptingCore, GeometryFramework, Engine and ProceduralMeshComponent, plus the engine's Python examples and project scripts. There was no project Python stub. The remaining binding uncertainties are

- `GeometryScriptMeshReadLOD(lod_type=GeometryScriptLODType.SOURCE_MODEL)`, `GeometryScriptCopyMeshFromAssetOptions(request_tangents=False)`, `GeometryScriptCopyMeshToAssetOptions(...)` and `GeometryScriptMeshWriteLOD()` for Python field names and defaults.
- `GeometryScript_AssetUtils.copy_mesh_from_static_mesh` and `copy_mesh_to_static_mesh` for tuple unpacking and `GeometryScriptOutcomePins.SUCCESS`. Also `GeometryScript_MeshQueries.get_all_vertex_positions`, `get_all_triangle_indices` and `GeometryScript_VertexColors.get_mesh_per_vertex_colors` for the reflected output order and validity flags.
- `GeometryScript_List.convert_vector_list_to_array`, `convert_triangle_list_to_array`, `convert_color_list_to_array`, `GeometryScriptSimpleMeshBuffers` array assignment, `GeometryScript_MeshEdits.append_buffers_to_mesh` and `DynamicMesh.get_triangle_count()` for Python conversion and memory use at this scale.
- Component `get_world_scale()` and `get_world_rotation()` for the script aliases, and `set_static_mesh()` for the Python boolean return. The existing project uses the swap without testing its return.

Only the lead's Unreal run can verify the installed asset assumptions, colour round-trip, built positions, reduced LOD1, collision and ground traces, material persistence, save and reload. Snow coverage, cracks and silhouette still need a rendered comparison. No UE success marker was observed for v4.
