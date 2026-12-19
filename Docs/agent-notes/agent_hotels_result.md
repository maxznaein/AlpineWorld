# Alpine hotels SM_Hotel_A..D (Blender 5.3)

Script: Tools/make_vento_hotels.py. Run: `blender.exe -b --factory-startup -P Tools/make_vento_hotels.py -- A B C D render export v0 v1`
(renders were pinned with `start "" /affinity FFFF /wait /b`). Outputs in SourceArt/Vento/Hotels (FBX, previews/hotel_<x>_v0/v1.png, Cycles CPU 960x540, 48 spl).

| Asset | Resort / style | LOD0 tris | LOD1 tris | Footprint (m, W x D) | Height |
|---|---|---|---|---|---|
| SM_Hotel_A | Kestrel: timber-and-stone grand lodge, 3 storeys + 2 wings, many flower balconies, steep snow roof, chimneys, dormers | 59,788 | 14,943 | 69.5 x 27.5 | 20.9 |
| SM_Hotel_B | Boreal: modern larch lodge, glass ground floor, cantilevered slatted upper volume, flat snow/sedum roof, stone fireplace wing, deck | 17,158 | 4,289 | 62.8 x 35.5 (incl. deck; building 49 x 18) | 11.5 |
| SM_Hotel_C | Lumiere: Belle Epoque stucco hotel, painted shutters, iron balconies, mansard slate roof, corner bell tower | 31,505 | 7,875 | 51.2 x 22.7 (incl. tower; main 44 x 15) | 36.2 |
| SM_Hotel_D | Tasman: long low mountain restaurant, stone plinth, board-and-batten, red corrugated roof, 68 m sun terrace with tables/parasols | 28,430 | 7,103 | 73.6 x 26.9 (incl. deck) | 13.3 |

Each FBX is one mesh object, origin at grade centre, front faces -Y, metres (global_scale 1), UV0 in metres (planar per face).
LOD1 = Decimate 0.25 of LOD0 (FBX SM_Hotel_X_LOD1.fbx).

Slots: M_Stone, M_Timber, M_Roof, M_Stucco, M_Glass, M_WindowLit, M_Metal, M_Snow, plus one EXTRA slot M_Flora (flower-box foliage and blooms; Unreal can mask green/red). Preview materials are procedural stand-ins only.
Real geometry: frustum (bevelled) stone blocks, lapped clapboard, board-and-batten, vertical larch slats, seam/corrugated roof ribs, window mullions with M_WindowLit panes, balconies with balusters and flower boxes, rafter tails, snow sheets with rolled eave cornice, chimneys, lanterns, steps. Sign boards are blank.

Verified: tri counts and footprints printed by the script; renders inspected (3+ iterations: framing, sky, stone colour, glass transparency so lit panes read, mansard courses, gable infill gap, tri-budget trims).
Not verified: FBX import in Unreal (Unreal not run); LOD1 decimation quality was not inspected visually; A is at the 60k ceiling. Hotel B glass floor reads dark in daylight (lit panes show at dusk). Normals of some snow skirts may be flipped (not checked).


## Detail pass 2 (snow + detail)

Tri counts after the pass (LOD0 / LOD1): A 76,178 / 19,040 (budget raised from 60k to 80k, stated here); B 18,610 / 4,652; C 35,379 / 8,843; D 39,924 / 9,977.
Bounding footprints now include shovelled paths (A 69.5 x 39.7, B 62.7 x 44.3, C 51.1 x 29.3, D 73.6 x 38.6); the buildings themselves are unchanged from the table above.

Added: lumpy wind-sculpted roof snow (higher amplitude, finer grid, thicker near ridge/eave, clamped so roofing never pokes through), rounded 4-row eave overhang lips, icicle clusters, snow guards, ridge tiles with snow-free ridge strip, valley drifts at A wing/main junctions, snow ledges on sills, stair treads and balcony rails, entrance snow berms, shovelled stone paths with trampled footprint trench, snow-laden planters, individual shingle courses on A, carved diamond fascia pendants, log-end purlins at gables, balcony brackets, quoin stacks and light mortar core on stone walls, window curtains and lamps behind glazing bars. Flower foliage mask in M_Flora made mostly green.
Fixes: snow skirt and blob normals re-oriented outward (orient_faces); B ground floor was hidden by an opaque core box (hollowed it, added a lit interior), glass lightened.
Previews: previews/lineup.png (4 hotels), close_a1/a2/a3, close_b1, close_c1, close_d1, hotel_[a-d]_v0.png (Cycles CPU 48 spl, 960x540; lineup 1280x540). Not verified in Unreal; LOD1 not inspected; normals verified visually only; footprint trench is geometry (grey slush prints), not a true dip in the snow.
