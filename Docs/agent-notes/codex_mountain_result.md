# Suncrest mountain V3

## Geometry and scope

The backdrop FBX combines a continuous 1,200,000-triangle range with three 126,420-triangle limestone towers. The 9 km outer radius, centre at (550, 0) metres, rectangular inner edge and 30 m buried overlap follow v2. The edge heights come from the installed SM_VentoMountain source, since the project uses that surface for ground traces. The importer duplicates the installed mesh into V3 to preserve its LOD0, collision and piste masks. Both existing actors keep their transforms. Only the backdrop is non-colliding scenery. Both use M_VentoTerrain with distance fields disabled.

The nominal tower rises are 696, 863 and 635 m before crown noise and burial in the ridge. A varying cross section forms flutes, broken ledges and overhangs. The surrounding ridges use warped ridged multifractal noise and incised channels. Mask red controls rock, green marks forest and blue stays zero outside the playable mesh. World10m uses the same planar UV convention as v2.

## Visual checks

Reviewed all three target images, Bormio photos, both r2 renders and r5_station_pbr. Compared CPU Cycles previews against the targets and adjusted the foreground ridge, cliff taper, ledges and distance. The first-person camera initially cropped the central crest. The final group sits about 4.6 km from that camera. Re-imported the FBX into Blender and verified 1,579,260 triangles, 18 km span on both axes, Mask and World10m. Rendered first_person.png from that re-import.

See [comparison](../../SourceArt/Vento/MountainV3/comparison.jpg), [first-person view](../../SourceArt/Vento/MountainV3/first_person.png), [cliff detail](../../SourceArt/Vento/MountainV3/towers.png) and [wide view](../../SourceArt/Vento/MountainV3/range.png). These are geometry previews with a simple slope-mask shader, proxy haze and sun. They omit resort props, vegetation and the Unreal material. The flutes remain more regular than the reference. Actual limestone colour, haze and snow coverage depend on the shared terrain material and level lighting. Towers intersect the supporting ridge and are intended for distant views. The large bounding spheres may keep LOD0 active from the piste.

## Reproduction

From the project root in cmd.exe, run the following with Blender 5.3 and UE 5.9. Append -- --preview-fbx to the Blender command for the round-trip check. Set VENTO_CHECK_V3=1 for a read-only check of saved assets and actor bindings in a fresh Unreal process.

    start "" /affinity FFFF /wait /b "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -t 8 --factory-startup --python-exit-code 1 --python Tools\make_vento_mountain_v3.py
    Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\import_vento_mountain_v3.py VentoMountainV3

## Unreal results

Both actors reference the V3 assets in /Game/AlpineWorld/Mountains/Vento/V3. Original assets retained. No material, station, ski run or snow script edits.

| Mesh | LOD0 triangles | LOD1 triangles |
| --- | ---: | ---: |
| SM_VentoMountain_v3 | 844,440 | 211,109 |
| SM_VentoBackdrop_v3 | 1,579,260 | 394,815 |
| Total | 2,423,700 | 605,924 |

The 25% reduction missed the exact combined quarter by one triangle. Saved the assets, then used VENTO_BIND_V3=1 to retry the actor swap after a render lock. The final save and separate VENTO_CHECK_V3=1 reload both logged VENTO_MOUNTAIN_V3_OK in Saved/Logs/VentoMountainV3.log and VentoMountainV3Check.log. Verified both material bindings, two LODs, zero distance-field scales, preserved ground collision trace policy and NoCollision plus actor collision disabled on the backdrop. The initial component-only collision change failed to survive reload, so the final script explicitly saves the profile and actor flag.

The sandbox could not use the default Zen directory. Unreal cycled the cache service on the first attempt. Subsequent commands set UE-LocalDataCachePath to a temporary directory. A concurrent rock job hit a map lock during the first build. The revised importer defers loading the map until the reductions finish. The other renders completed independently.

Reviewed the [Unreal piste capture](../../SourceArt/Vento/MountainV3/ue_piste.png) from the concurrent render_v10 run, frame 00022, after the mesh swap and before the collision-only correction. The towers clear the ridge, though the left pair overlap and sun haze reduces wall contrast relative to the targets. Unreal reported some near-zero tangents and binormals on import. Planar UVs can compress on vertical walls, so tangent-space shading at close range remains a risk. No obvious holes from the inspected piste view. No runtime ski traversal or performance benchmark performed.
