# Resort rollout plan (Suncrest pilot -> all 9 resorts)

Facts verified from files, 19 Dec 2026. Unreal was not opened.

## 0. What exists today
- Only ONE level exists: `Content/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest.umap` (find over `Content` returns just this .umap). The other 8 resorts have no level, no mountain mesh, no strip, no actor labels in the project. "Rollout" for them = build the level shell first (section 3, step 0), then run the driver.
- Resort definitions live in: `Web/src/trails.js` (id, summit, seed, forest, runs + lengths, `more` runs), `Web/src/alpine.js` (`rocks` two-tone colours), `Web/src/forest.js` (`larches`), `Kit/AlpineWorld-Kit/Mountains.csv` (look words) and `Runs.csv` (45 runs: displayed m, drop m, gates), `Docs/RESORT-ART-BIBLE.md` (look, sun, fog, lifts). Only Suncrest has strip/gates/tower/cable coordinate data in the Kit (`strip.json`, `Gates.csv`, `Towers.csv`, `Cable.csv`).
- Suncrest pilot actor labels: `Vento_Mountain`, `Vento_Backdrop`, `Suncrest_Strip`, `BaseStation`, `Sun`, `HeightFog`, `SkyLight`, `Vento_Grade`, `Resort_Forest_V2_<Tree>`, `Resort_Forest_V3_Shrub/Boulder`, `Vento_Rocks`, `Vento_PisteProps`, `Vento_ChairLift`, `Vento_Person_*`, `Vento_Chalet_*`.

## 1. Resort table
Level path for the 8 new resorts is TODO_INSPECT (does not exist); proposed convention follows the pilot: `/Game/AlpineWorld/Mountains/<Name>/<Run0>/L_<Run0>`. Mountain/strip labels: proposed `<Name>_Mountain`, `<Run0>_Strip` (TODO_INSPECT in resorts.json until the level is built). Sun = elevation / azimuth (bible), kelvin. Lengths in m (trails.js). Lift endpoints known only for Vento (see section 4).

| Key | Level path | Mountain label | Piste strip / runs (main strip first) | Rock dark / light | Trees (forest density, larch share) | Buildings / station | Sun mood |
|---|---|---|---|---|---|---|---|
| vento | `/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest` | `Vento_Mountain` (+`Vento_Backdrop`) | strip `Suncrest_Strip`, 1020 m, 23.4 m wide, runs along +X; Suncrest 1020, Falcon Ridge 1490, La Rocca 1670, Canalone 1760, Strada del Bosco 2620; more Lariceto, Giro del Sasso | #6e5a43 / #c9b190 | larch + stone pine + spruce (1.0, .15) | Tyrolean-Ladin chalets, stone base; copper-glulam station | 28/220, 5800 K, clear cobalt, warm low sun |
| arolla | TODO_INSPECT (prop. `.../Arolla/GlacierView/L_GlacierView`) | TODO_INSPECT | Glacier View 1190, Blue Ice 1380, La Face 2080, Sérac 2240, Chemin des Mayens 2840; more La Valse, Le Bisse | #544c45 / #a39582 | sparse stone pine + larch (.45, .2) | Valais stone grain barns, dark larch chalets; concrete+corrugated terminal | 45/190, 6800 K, hard deep blue, blue-violet shadows |
| kestrel | TODO_INSPECT | TODO_INSPECT | Golden Mile 1530, Cedar Run 1820, Grizzly Bowl 1910, Avalanche Path 2050, Homesteader 2760; more Bighorn Bend, Chinook | #5c5143 / #b3a288 | dense spruce/fir/pine (1.1, .09) | log lodges, trestle; log terminal, green roof | 6/270, 3600 K sunset, amber/magenta |
| asahi | TODO_INSPECT | TODO_INSPECT | Birch Path 870, Snow Garden 1470, White Fox 1660, Kitakaze 1790, Yukimichi 2480; more Tsuzura, Hayate | #3a3837 / #77706a | densest: cedar + birch (1.28, .08) | dark-timber machiya, irimoya pavilion | diffuse (no hard sun), snowfall, dense fog |
| lumiere | TODO_INSPECT | TODO_INSPECT | Rosée 940, Vallon Blanc 1720, Aiguille 2280, Couloir Nord 2360, Route du Lac 2900; more Le Toboggan, L'Écharpe | #6b4f3a / #c29f7c | larch/spruce mix (.74, .17) | Belle Epoque stone + iron balconies; concrete/glass station | 3/100, 3200 K sunrise, pink alpenglow |
| boreal | TODO_INSPECT | TODO_INSPECT | North Star 1130, Polar Line 1370, Midnight 1700, Fjordfall 1880, Lantern Trail 2540; more Reindeer Bend, Snow Owl | #343a44 / #77818e | sparse birch (.82 per trails.js; bible says sparse, treeline 300 m) (larch 0) | red rorbu cabins, turf-roof terminal | moon 20/330, 9000 K, aurora |
| tasman | TODO_INSPECT | TODO_INSPECT | Tussock 1210, Kea Traverse 1640, Icefall 2150, The Nor'wester 2420, Musterer's Track 2700; more Merino, The Southerly | #4b4c4d / #989a98 | sparse beech + tussock (.36, .03) | corrugated-iron cottages, woolshed terminal | 4/80, 3800 K first light, peach |
| cairn | TODO_INSPECT | TODO_INSPECT | Heather Way 980, The Corrie 1350, Ptarmigan 1580, Headwall 1690, Drovers' Road 2380; more Burnside, Stalkers' Path | #5d4c48 / #a8928a | almost none, Scots pine (.16, .03) | whitewashed cottages, drystone, bothy | diffuse, blizzard, dense grey fog |
| condor | TODO_INSPECT | TODO_INSPECT | Altiplano 1360, Las Águilas 1810, Cornisa 2190, El Embudo 2480, Camino del Valle 3100; more Curva del Puma, Viento Blanco | #6a4636 / #b98a68 | none (.05, 0) | adobe/stone refugio, headframe | 5/250, 3400 K alpenglow, orange-pink rock |

Gondola/lift endpoints: Vento gondola base (108500, -6000) to top (-4000, -7800) cm; chairlift START 106500 to END 5000 cm, side Y 4800, 11000 cm span. All other resorts: TODO_INSPECT (Kit has Cable/Towers only for Suncrest).

## 2. What each Suncrest script parameter becomes (all in `Tools/rollout/resorts.json`)
| Suncrest hardcode | Script | Per-resort key | Source of new value |
|---|---|---|---|
| level path, `Suncrest_Strip`, `Vento_Mountain`, `Vento_Backdrop`, `BaseStation` | every script | `level`, `strip_label`, `mountain_label`, `backdrop_label`, `station_label` | inspect level |
| sun (255,241,218), intensity 11, rot (0,-30,145), fog .0025, sky (205,225,255) | set_vento_light | `light.*` | bible section 10 (elevation, azimuth, kelvin, fog colour/density). Fog density = bible x 2.083 (pilot .0025 / bible .0012). Azimuth + (-75) = pilot yaw offset (220 -> 145). Intensity and grade for the 8 new resorts are my proposals, tune in Unreal |
| rock tint (.80,.68,.54), strip tile 23.4 x 1020 m, `swap` (piste along X), texture dir, material names | import_vento_snow_v3 | `art.rock_light`, `layout.strip_width_m/strip_length_m/piste_along_x`, `prefix` | Rock tint = light rock colour/255 (matches pilot). Materials become `M_<Prefix>PisteV2/PowderV2/Terrain`; textures `/Textures/<Prefix>/SnowV3` |
| MI_Rock Tint (1.5,1.45,1.35) | assign_vento_prop_materials | `MI_Rock_<Prefix>` created with Tint scaled by rock_light / #c9b190 | art bible |
| material usage flags | fix_vento_material_usage | none (shared) | run unchanged |
| 6 run lane offsets / radii, spread curve, x range 0..1020, building box x1028..1130 y-90..133, apron x1135..1380, treeline (-55, 202, 1.65), 10000 trees, seeds | place_vento_forest_v3 | `layout.forest.*`, `tree_count` = round(10000 x forest density) | inspect strip + terrain; larch share from forest.js |
| tree wind WPO | vento_wind_v3 | none (shared V2 masters) | run unchanged |
| 220 rocks, 13-26 m ring, seed 77 | place_vento_rocks | `layout.rocks` | same default; rock material per resort |
| piste half-width 13.5 m, x 9500..118000, nets from 80000, yard (fences, wall, flags, lanterns, benches at x~113400) | place_vento_pisteprops | `layout.pisteprops` | inspect base-village position, chalets |
| START 106500, END 5000, SIDE_Y 4800, SPAN 11000, ARM 350, CABLE_Z 1380 | place_vento_lift | `layout.lift` | inspect lift line |
| 8 skier spots | place_vento_people | `layout.people.spots` | inspect piste |

## 3. Ordered rollout steps per resort (same order for all 8; Vento = verify only)
0. PREREQUISITES (not automated, per resort, need Unreal/Blender): create the level (copy `setup_suncrest.py`, Suncrest-only), strip FBX + gates for the resort's first run (Kit tooling `Web/tools/ue-export.mjs` / `piste.py`; check whether Kit data exists for non-Suncrest runs), mountain + backdrop mesh with that resort's silhouette (art bible section 12), station kit (`place_vento_station.py` is Vento-specific: copper roof), chalets/hotels (Codex kits are Vento-style: Tyrolean). Then fill `layout` and the 5 labels in resorts.json (replace TODO_INSPECT).
1. `light` - sun colour/angle, fog colour/density, sky tint, unbound `<Prefix>_Grade` post volume.
2. `snow` - rebuild piste/powder/terrain materials from the patched pilot script, assign terrain material to mountain + backdrop, piste material to strip.
3. `usage` - material usage flags (shared, idempotent).
4. `forest` - lanes, trees (V2 meshes; larch share per resort), shrubs, boulders (rock MI per resort). Falls back to mountain-vertex Poisson points when `forest.tree_csv` is missing.
5. `wind` - tree sway masters (shared, idempotent).
6. `rocks`, 7. `pisteprops`, 8. `lift`, 9. `people`.
Run: `set VENTO_RESORT=<key>` (or `-- <key>`), optional `VENTO_STEPS=light,snow`, `VENTO_DRYRUN=1`; launch like the Suncrest scripts via `Docs/agent-notes/run_ue.cmd C:\AlpineWorld\Unreal\Tools\rollout\rollout_resort.py rollout`. A step touching a TODO_INSPECT value stops and names it.

Parameters that change per resort beyond coordinates: Vento->others sun/fog/grade; rock tint; tree count (Asahi 12800, Condor 500, Cairn 1600) and larch share (Boreal, Condor 0); lane geometry; treeline z (`forest.treeline`: bible treelines Boreal 300 m, Cairn 600 m, Condor none, so Condor needs penalty tuned/high).

## 4. Unknowns Claude must inspect in Unreal (all marked TODO_INSPECT)
1. Whether any of the 8 other levels exist elsewhere (project has only L_Suncrest) and the level path / actor labels once built.
2. Per resort: strip centre line in world cm, width, length, which axis it runs along (`piste_along_x`; the pilot terrain UV swap assumes +X), fall height.
3. Terrain z range at the strip start/end to set `forest.treeline` (pilot z0=55, span 202 m is Suncrest's 228 m drop).
4. Run lane offsets/radii for the resort's real parallel runs, building footprints (keep-out boxes), base apron box, chalet yard coordinates.
5. Gondola/chairlift endpoints and side offset; resort-specific tower/cabin kits (art bible section 11 liveries; only Vento kit exists).
6. Station and chalets per resort (kits are Vento-only; hotels v2 not imported).
7. Tree species beyond the six V2 meshes (birch, sugi cedar, beech/tussock, heather, cushion plants): the driver reuses V2 meshes; new meshes are TODO.
8. Rock textures per resort (only Limestone SnowV3 set exists; the driver tints it).
9. Sun azimuth relation: yaw = bible azimuth - 75 is inferred from the pilot (220 -> 145) and must be checked against each level's piste direction.
10. Real values of intensity/grade for the 8 new resorts (proposals in resorts.json), Boreal moon light and Asahi/Cairn no-hard-sun settings; weather particles (snowfall, blizzard, aurora) not covered by these scripts.
11. Whether `Interchange` FBX legacy flag and `-ExecutePythonScript` run the scripts the same way for the new levels (Suncrest runs worked via run_ue.cmd).

## 5. Verification done (no editor)
`python -I -m py_compile` passed on all files in Tools/rollout; `python -I Tools/rollout/selftest.py` passes: lane clearance matches the literal Suncrest maths on 9782 points, ground sampler, keep-out, config TODO gating, and the patched snow script compiles for Vento and a filled-in resort and every patch literal occurs exactly once in the real `import_vento_snow_v3.py`. NOT verified: any Unreal API call (unreal module absent here).
