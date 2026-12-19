# Vento chalet · UE 5.9

## Deliverables

- Tools/make_vento_chalet.py builds a two-storey exterior in Blender 5.3.1 from metre-scale components, projects UVs, exports three FBXs and renders a Cycles preview. The snow rolls over the roof edges. The shutters have through-cut stars with dark backing. The balcony, flowers, beam ends, stone courses and lanterns use geometry.
- SourceArt/Vento/Chalet/SM_VentoChalet_LOD0.fbx, LOD1 and LOD2 contain 38,992 / 5,660 / 1,480 triangles. The origin is at grade with 44 cm of buried foundation.
- [Inspected preview](../../SourceArt/Vento/Chalet/previews/chalet.png) at 1280 × 1000. Adjusted bevel materials, trim, snow, door glazing and the ridge after inspecting test renders.
- Tools/import_vento_chalet.py builds /Game/AlpineWorld/Props/Chalet/SM_VentoChalet with the lower LODs attached. Five MI_Chalet instances use the existing M_VentoPBR and scanned oak, rustic stone and snow. Six small graphs provide other finishes including warm emission. The shared oak directory had Glulam overrides, so the two missing oak maps are local to Chalet. No shared materials were changed or explicitly recompiled.

## Placement and checks

The eastern station pad is beyond the Suncrest strip endpoint at X 102,000 cm. The three entrances face generally west toward the station. The importer samples nine positions per site, checks existing actors before saving, and checks the three unique labels and mesh references on reopening L_Suncrest. Reruns update matching actors in place.

## Reproduction

From the project root in PowerShell

~~~powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --python-exit-code 1 -P Tools/make_vento_chalet.py
${env:UE-LocalDataCachePath} = Join-Path $env:TEMP 'ChaletDDC'
Docs/agent-notes/run_ue.cmd C:\AlpineWorld\Unreal\Tools\import_vento_chalet.py chalet_local
~~~

## Limitations

Scanned contained no plaster map. The door surround uses matte plaster and the slate uses darkened stone. The preview uses studio lighting and two point lights at the lanterns. Unreal uses emissive surfaces. In-game lighting, collision around the steps and LOD transitions need a gameplay check. This is an exterior prop without interiors. No commit.

## Verified run

Saved/Logs/chalet_local.log recorded VENTO_CHALET_OK tris=[38992, 5660, 1480] added=3 actors=204. The importer checked all 201 prior actors were still present. It sampled the mountain mesh using 300 nearby pad vertices. Reopening the saved map passed the label and mesh checks with zero map errors and warnings. Each label also occurs once in the saved map bytes.

| Actor | X cm | Y cm | Z cm | Yaw |
|---|---:|---:|---:|---:|
| Vento_Chalet_1 | 114500 | -3900 | -23210 | 82° |
| Vento_Chalet_2 | 114900 | -1830 | -23210 | 90° |
| Vento_Chalet_3 | 114400 | 320 | -23210 | 102° |

The Python commandlet returned 0. The UE process returned 1 because Zen could not write the user-level Install/security-config.json in the sandbox. That startup error was the only error in the final log. The temporary local cache allowed the import and save to complete. An earlier save attempt hit an open map during a separate render. The final run waited for the render to exit.
