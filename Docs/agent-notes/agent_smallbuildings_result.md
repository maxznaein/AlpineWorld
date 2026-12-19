# Vento small buildings (agent_smallbuildings)

Script: `Tools/make_vento_smallbuildings.py` (`blender -b --factory-startup -P ... -- [names|all] [export] [v0 v1] [dusk] [tag_x]`).
Output: `SourceArt/Vento/SmallBuildings/*.fbx`, previews in `previews/`, contact sheets `sheet0-3.png`, `sheet_dusk.png`.
Metres, origin at grade centre, front faces -Y, FBX_SCALE_ALL, UV0 in metres. LOD1 = decimate 25% for meshes over 8k tris.
Every mesh carries the same 11 slots (unused ones are simply empty): M_Timber M_Stone M_Roof M_Metal M_Glass M_WindowLit M_Snow M_Rubber M_Cloth M_Paint_Red M_Paint_Yellow.

| Asset | tris | LOD1 | bbox m (incl. snow drifts at grade) |
|---|---|---|---|
| SM_TicketHut | 11353 | 2829 | 4.6 x 4.1 x 3.96 |
| SM_PatrolHut | 17425 | 4344 | 6.6 x 7.4 x 4.41 |
| SM_SkiDepot | 15803 | 3932 | 7.2 x 4.9 x 3.55 |
| SM_SnowCannon | 7621 | - | 4.8 x 4.0 x 5.34 |
| SM_ChairliftQueueMaze | 12942 | 3216 | 4.0 x 3.4 x 1.13 |
| SM_TrailMapBoard | 2928 | - | 4.6 x 1.7 x 3.37 |
| SM_IceHutBar | 29923 | 7362 | 8.8 x 10.2 x 4.91 |
| SM_ToiletCabin | 6657 | - | 3.4 x 3.4 x 2.93 |
| SM_FirewoodStack | 9274 | 2312 | 3.4 x 1.75 x 1.82 |
| SM_TimberWaterTrough | 1952 | - | 3.8 x 1.6 x 1.62 |
| SM_AlpineFountain | 4880 | - | 4.0 x 4.0 x 2.46 |
| SM_BellTowerChapel | 17198 | 4277 | 5.8 x 9.35 x 8.61 |
| SM_SnowFence_Wood | 1986 | - | 4.09 x 2.5 x 1.78 (4 m module, tiles on X) |
| SM_AvalancheBeacon_Sign | 1304 | - | 1.06 x 1.09 x 2.75 |

Interpretations / differences from the brief
- Queue maze: one 4 m module = 4 lanes x 4 bollards (16 posts), 12 rope spans in the lanes + 3 serpentine turn ropes.
- Blank sign faces use paint slots (ticket hut, bar, depot header: M_Paint_Yellow; patrol hut: M_Paint_Red, no cross); trail map face is M_Cloth under M_Glass. Pictogram on the beacon sign is left blank inside a M_Rubber border.
- "Grey/red" cannon: grey = M_Metal, red = M_Paint_Red. Log end grain shares M_Timber (single slot).
- Triangle counts are high for props because every board, ski, log and stone block is real geometry plus a 7 mm bevel; use LOD1 at distance. Snow drifts around the base extend the bbox beyond the structure.
- Preview materials are Blender-only approximations; UE binds its own M_* graphs.

Verification: Blender 5.3 headless, no Unreal. 3 full preview passes (v0/v1 of all 14: first pass, fixes, `_2`, `_3` suffix) plus dusk renders confirming M_WindowLit glow. Fixes from review: porch posts piercing roof, floating ice-hut stubs, flipped trough end caps, oversized spire plate, camera framing. FBX files exist for all 14 (+8 LOD1); not imported into UE.
