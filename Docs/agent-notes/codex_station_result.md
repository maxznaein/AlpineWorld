# Suncrest station, lodge and groomer garage

[Station and lodge together](../../SourceArt/Vento/StationV2/Suncrest.png) | [Verification log](../../SourceArt/Vento/StationV2/verification.txt)

All exports are in `SourceArt/Vento/StationV2/`. Each row has a base `.fbx` and a separate `_LOD1.fbx`. Bounds include eaves, stairs and attached props. Origins are centred on the overall XY bounds at grade. The front faces -Y, with Z up.

| Mesh and preview | LOD0 tris | LOD1 tris | Width x depth x height (m) |
|---|---:|---:|---|
| [SM_StationV2](../../SourceArt/Vento/StationV2/StationV2.png) | 60,003 | 14,995 | 46.66 x 30.00 x 14.10 |
| [SM_LodgeBeside](../../SourceArt/Vento/StationV2/LodgeBeside.png) | 21,012 | 7,852 | 20.26 x 24.55 x 12.78 |
| [SM_GroomerGarage](../../SourceArt/Vento/StationV2/GroomerGarage.png) | 25,006 | 6,030 | 24.69 x 16.40 x 9.73 |

The station retains 24.99% of its triangles at LOD1. The lodge roof spans about 20 x 18 m. Its long stair projects beyond the terrace. Garage bounds include the pole rack and strapped tank.

## Visual review

Compared both piste renders, the original station hero and chalet preview with the Suncrest and first-person references. Reviewed successive Cycles renders and made these changes.

1. Darkened the clerestory, layered timber across the fascia and cleared the return lane.
2. Opened up the lodge stone arcade to show lit windows and added terrace planters and snow caps.
3. Trimmed the garage gable boards above the raised shutter, closed the lodge ridge and added cab mirrors, wipers and lamps.
4. Added lift rollers, service walks and braces visible through the glass. Chamfered larger members and simplified the distant meshes.
5. Moved the rear glazing behind the return and checked the two buildings together from a lower viewpoint.

The previews isolate the architecture on snow. The station has a wider open boarding frontage and more visible framing than the distant concept. Orange padding is on the approach posts. The separate uphill tower, moving lift line, terrain and skiers are outside these meshes. Four cabins and the unbranded groomer are static geometry. The roof has a solid snow-covered crown and glazed upper facade. Lodge signs are blank. The combined view places the lodge at (40, -9, 0) m with -0.18 radians yaw for preview only.

## Build and checks

Run from the project root with Blender 5.3.1 on this workstation.

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --python-exit-code 1 -P Tools/make_vento_station_v2.py -- final
```

The generator reuses definitions from `Tools/make_vento_station.py` and local Vento materials. Windows CPU sets identified logical CPUs 0 through 15 as the performance cores. The script verified affinity 0xffff. All four final previews used Cycles CPU, 16 threads, 16 samples and 960 x 540 pixels.

Exported triangulated meshes in metres with FBX_SCALE_ALL. Reimported each file in Blender, checking one object, dimensions, triangle counts, grade and ordered material slots. UV0 uses metre-scale face projections for tiled textures. No imported triangle edge differed from its UV length by more than 1 mm. All six files carry M_Glass, M_Timber, M_Stone, M_Steel, M_Concrete, M_PaddingOrange, M_RoofSnow, M_Rubber, M_WindowLit and M_Copper in that order, including unused slots.

Unreal was not launched. In-engine placement, material appearance, collision and LOD switching remain unverified.
