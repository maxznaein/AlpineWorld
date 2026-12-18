# AlpineWorld Resort Art Bible (Unreal 5.9)

Purpose: make every resort read as a different place from a single screenshot. The owner's complaint: **"for the gondola, I want it to be all different. Same with the mountains... it looks all the same."**

Sources: browser game `Web/src` (`trails.js` mountain table, `gondola-view.js` liveries, `alpine.js` rock colours, `forest.js` larch share, `identity.js` run names, `wind.js`, `saga.js`/`tour.js`/`career.js` flavour) and the target stills in `Unreal/SourceArt/Vento/Reference/`.

Platform note: concept-art quality on PC / VR / phone / iPad (see memory: not PS5/Xbox yet). Keep silhouettes bold and readable at low res; do not rely on fine detail to tell resorts apart.

---

## 0. The Rule of Three (read this first)

A viewer must be able to name the resort from any ONE of these, with the other two hidden:

1. **Silhouette**: the skyline shape of the mountains (section 12).
2. **Colour key**: rock + sky + cabin colour (the "palette chip" at the top of each resort).
3. **Lift shape**: cabin form + tower type (section 11 and each resort).

If two resorts share the same answer on any axis, change one. Use this master matrix as the check:

| Resort | Silhouette | Rock / key colour | Tower type | Cabin shape | Cabin livery |
|---|---|---|---|---|---|
| Vento | Dolomite spires + vertical walls | warm cream-tan `#c9b190` / `#6e5a43` | tubular steel, grey, orange base sleeve | rounded-box 8-seat, big glass | red `#ef3617` / cream `#f4f1ea` |
| Arolla | Glaciated pyramid horns, serac fields | cold grey `#a39582` / `#544c45` | heavy lattice (as in target) | boxy blue 8-seat, big windows | blue `#1f5fbf` / red |
| Kestrel | Broken-tooth Rockies, horizontal strata, big cliff bands | khaki-brown `#b3a288` / `#5c5143` | wooden-clad A-frame + steel | squared 6-seat, retro | teal `#2a7d6f` / gold `#f0b323` |
| Asahi | Soft rounded volcanic domes, buried in snow | near-black `#3a3837` / `#77706a` | slim round mast, dark, snow-capped | small round "lantern" 4-seat | cream `#f4f1ea` / red |
| Lumiere | Needle aiguilles, granite spires | rusty granite `#c29f7c` / `#6b4f3a` | A-frame pylon, red-brown | sleek bubble 10-seat | gold `#f0b323` / blue |
| Boreal | Low fjord walls, rounded glacial shoulders | blue-grey `#77818e` / `#343a44` | slim pole, aurora-lit | compact egg 6-seat | oxblood `#8a1f2c` / pale grey |
| Tasman | Long ridges, braided valleys, tussock slopes | neutral grey greywacke `#989a98` | portal (twin leg) | squared 8-seat | blue `#1f5fbf` / cream |
| Cairn | Low rounded plateau + tors + corries | pink-brown granite `#a8928a` | stub lattice, stocky | small boxy 4-seat, bolted-on | teal `#2a7d6f` / red |
| Condor | Huge red volcanic massif, jagged fan ridges | rust-orange `#b98a68` / `#6a4636` | tubular teal (as in target) | cylinder-ish 6-seat | orange `#ed5421` / navy `#253647` |

Rules that stay true everywhere (so the game is still "one world"): European piste marking colours (green `#35b56a`, blue `#3ba9ff`, red `#ff574b`, black `#152035`, itinerary orange `#f5a524`); same PBR snow material family; same cabin door/handle detailing quality.

> The liveries above come straight from `liveries` in `gondola-view.js`. The Unreal colours may be adjusted for tone-mapping but not hue-swapped.

---

## 1. Vento (Dolomites, Italy) -- HERO RESORT, target exists

**Data:** summit 2840 m, -6 C, Sunny, snow 19, forest 1.0 (dense), open 0.1, larch share .15. Runs: Suncrest, Falcon Ridge, La Rocca, Canalone, Strada del Bosco; more: Lariceto, Giro del Sasso. Sections: Sun Deck, Larch Meadow, Rocca Wall, Scree Run, Ice Curtain, Chapel Clearing.

| Field | Spec |
|---|---|
| Inspiration | Val Gardena / Cortina / Alta Badia: Sella, Rosengarten, Tofane. Sella Ronda villages. |
| Geology | Pale dolomite (`#c9b190` light bed, `#6e5a43` dark). Vertical limestone walls, tower and spire clusters, scree aprons at the foot, sharp serrated ridge with deep notches. Fractures are vertical joints plus horizontal ledges. Warm cream rock reading orange-pink at golden hour. |
| Snow rules | Snow only on slopes below ~55 deg and on ledges; walls above ~60 deg stay bare rock. Ledge snow lines (white horizontal stripes) on every spire. Snow-line fills the scree aprons. Treeline ~2000 m. |
| Vegetation | European larch (golden-orange needles in winter look, bare in cold), Swiss stone pine (dark green), Norway spruce on the lower slopes. Larch is the signature: golden-orange against blue sky. Dense mixed forest, 1.0 density. |
| Sky/weather | Cobalt blue sky, low sun with strong cast shadow, crisp. Day: clear. Dusk and night grooming variants exist (target images). Haze: faint blue-pink in valleys, long aerial perspective. |
| Gondola | **Cabin:** rounded-box 8-seat, wide glass, red body `#ef3617` with cream `#f4f1ea` accent every 4th cabin, ski rack on the outside (target). **Tower:** tubular grey steel, orange safety sleeve at the base `#ed5421`. **Station:** copper-roofed curved canopy over glulam arches, floor-to-ceiling glass, stone-clad wall with VENTO sign (target_gondola_queue). Materials: oxidising copper, glulam larch, local stone, brushed steel turnstiles. |
| Base village | Tyrolean-Ladin chalets: steep-roof timber, stone bases, balconies, carved shutters, snow-heavy roofs. Warm window light at dusk. Church campanile with onion/spire. |
| Hero props | (1) Copper-glulam gondola station; (2) orange base sleeves on towers; (3) wooden lodge with terrace (Suncrest); (4) larch trees with gold needles; (5) stone chapel at Chapel Clearing / red-cabin ski rack. |
| Target image | `target_gondola_queue`, `target_suncrest_piste`, `target_dusk_snowfall`, `target_night_grooming` (owner said "Connor"/Vento: spot on, do not change). |

---

## 2. Arolla (Valais, Switzerland) -- target exists (blue cabin glacier view)

**Data:** summit 3420 m, -11 C, Clear, snow 12 (thin), forest .45, open .3, larch .2. Runs: Glacier View, Blue Ice, La Face, Sérac, Chemin des Mayens; more: La Valse, Le Bisse. Sections: Balcony, Telescopes, Serac Alley, Moraine, Granaries, Fountain.

| Field | Spec |
|---|---|
| Inspiration | Arolla / Zermatt: Pigne d'Arolla, Mont Collon, Matterhorn pyramid shapes, Mont Miné glacier. Old Valais mayen hamlets. |
| Geology | Grey gneiss `#a39582` / `#544c45`, pyramidal horns with knife ridges, hanging glaciers with **blue seracs** and crevasse fields, grey moraine bands, bergschrund, cold bare rock where wind scours. |
| Snow rules | Heavy glaciation above ~2800 m: snow plus glacier ice (blue-white, crevassed). Rock shows on south faces and steep arêtes. Lower: thin patchy snow over grass, a visible brown-grey moraine. Treeline ~2200 m. |
| Vegetation | Arolla pine (stone pine) and larch (gold-brown). Dark, sparse, old, gnarled trees, no dense forest. Short alpine meadow patches. |
| Sky/weather | Hard deep blue, thin air, high clear contrast, scattered high cirrus. Cold shadows (blue-violet). Haze: almost none, very long visibility. |
| Gondola | **Cabin:** boxy blue `#1f5fbf` with red `#ef3617` accent every 4th cabin; large panoramic window with rounded corners, dark navy interior bench (target). **Tower:** heavy grey **lattice** steel with ladder and platform and multi-wheel sheave assembly (target). **Station:** concrete and corrugated steel alpine terminal, blue trim, small glass tower; no timber. |
| Base village | Valais mayens: stone-base grain barns on staddle stones (mushroom pillars), dark larch-wood chalets with slate roofs, wooden hay barns, a small stone chapel, a fountain. |
| Hero props | (1) Glacier with blue serac field; (2) lattice grey tower with sheave train; (3) stone-staddle grain barn; (4) wooden telescope/viewpoint balcony; (5) stone Chapelle with pine trees. |
| Target image | `target_other_resorts...` bottom-right panel "Arolla Gondola". |

---

## 3. Kestrel (Rockies, Canada) -- no target yet

**Data:** summit 2580 m, -8 C, Sunset, snow 27, forest 1.1 (dense), open .1, larch .09. Runs: Golden Mile, Cedar Run, Grizzly Bowl, Avalanche Path, Homesteader; more: Bighorn Bend, Chinook. Sections: Cedar Gate, Old Giant, Cornice Lip, Debris Fan, Trestle.

| Field | Spec |
|---|---|
| Inspiration | Banff / Lake Louise / Kicking Horse / Fernie. Canadian Rockies. |
| Geology | Layered limestone/sedimentary strata, tilted like roof tiles (**horizontal banding is the signature**), flat-topped castle-like peaks, broad cirques/bowls and avalanche tracks. Khaki-brown `#b3a288` / `#5c5143`, with grey cliff bands. |
| Snow rules | Deep cover (snow 27). Snow sits on every ledge so strata read as white/brown stripes. Cornices on ridge lines. Avalanche paths cut bare scars through forest. Treeline ~2100 m. |
| Vegetation | Dense Engelmann spruce, subalpine fir, lodgepole pine; a few aspens (white trunks, yellow-grey) and old cedars. Dark green-blue conifer mass, big trees. |
| Sky/weather | **Sunset**: long orange-pink alpenglow, purple shadow, chinook arches. Calm evening. Haze: warm amber, medium. |
| Gondola | **Cabin:** squared 6-seat, teal `#2a7d6f` with gold `#f0b323` accent; chunky ski racks (2 per side), slight retro feel. **Tower:** wood-clad A-frame/box towers on concrete plinth, steel crossarm. **Station:** log-and-timber lodge, big stone fireplace chimney, green metal roof, snow guards. Materials: logs, rough timber, riveted steel. |
| Base village | Log lodges, covered boardwalk, false-front shops, a train depot, wooden trestle bridge. |
| Hero props | (1) Log lodge terminal; (2) wooden trestle (the run is "Trestle"); (3) bear/wildlife crossing sign; (4) old giant cedar; (5) avalanche control gazex mast. |
| Target image | none yet. Generate "Kestrel Sunset Strata" target. |

---

## 4. Asahi (Nagano, Japan) -- target exists (spot on)

**Data:** summit 2180 m, -5 C, Snowfall, snow **46** (deepest), forest **1.28** (densest), open .06, larch .08. Runs: Birch Path, Snow Garden, White Fox, Kitakaze, Yukimichi; more: Tsuzura, Hayate. Sections: Lantern Bend, Birch Hall, Monster Field, Rime Hut, Steam Pool, Fox Turn, Snow Walls, Fire Ladder.

| Field | Spec |
|---|---|
| Inspiration | Hakuba / Nozawa Onsen / Myoko. Shirakaba birch forests, onsen village, snow monsters (juhyo). |
| Geology | Dark volcanic andesite `#3a3837` / `#77706a`. Rounded domes and smooth shoulders, almost no exposed rock. Mountains are shaped by snow, not rock. Few dark outcrops poke out of deep drift. |
| Snow rules | **Almost everything covered.** Snow loads every branch, roof, lantern, rock. "Snow monster" (rime-coated trees) at ridge. Snow depth 46 means smooth, rounded shapes. Rock only on cliffs >65 deg. Treeline high (~1800 m). |
| Vegetation | Japanese cedar (sugi) laden with snow, Japanese white birch (white trunks, bare twigs), Siberian fir, beech. Dense; birch groves in the glades and thick cedars along runs (target). |
| Sky/weather | **Heavy snowfall**, soft overcast, flat luminous white-grey; visibility 100-200 m; warm lantern glow. Haze/fog: white-grey, very dense (strong near fog). Falling snow particles always on. |
| Gondola | **Cabin:** small round 4-seat "lantern" cabin, cream `#f4f1ea` with red `#ef3617` accent, snow cap on roof, slightly warm interior light. **Tower:** slim dark round mast, snow-crusted, minimal; small neat sheave. **Station:** low-profile timber pavilion with curved tiled roof (irimoya), shoji-style windows, red torii-inspired entrance beam. Dark timber, white plaster, snow-laden tile roof. |
| Base village | Onsen village: dark-timber machiya, steaming outdoor baths, paper lanterns, narrow snow-walled lanes, vending machines, small shrine. |
| Hero props | (1) Lantern tea house / "Rime Hut" (target); (2) stone lantern (tōrō) with snow cap; (3) birch grove; (4) red-striped trail poles (target); (5) steam onsen pool / snow wall lane (Steam Pool, Snow Walls). |
| Target image | `target_other_resorts...` top-left panel "Asahi" (owner: perfect, snow in forest). |

---

## 5. Lumière (Chamonix, France) -- no target yet

**Data:** summit 3210 m, -4 C, Sunrise, snow 16, forest .74, open .2, larch .17. Runs: Rosée, Vallon Blanc, Aiguille, Couloir Nord, Route du Lac; more: Le Toboggan, L'Écharpe. Sections: Needle Wall, Granite Steps, The Verrou, Glacier Window, Lakeside, Boathouse. (Game's Olympic venue.)

| Field | Spec |
|---|---|
| Inspiration | Chamonix / Mont Blanc massif: Aiguille du Midi, Aiguilles de Chamonix, Mer de Glace. Belle Époque Alpine town. |
| Geology | **Rusty-red granite** `#c29f7c` / `#6b4f3a`, needle-like aiguilles (tall thin spires), smooth slabs, hanging glaciers, deep couloirs. Sunrise paints it salmon-pink. Vertical striations. |
| Snow rules | Granite walls too steep for snow: bare orange rock, snow only in couloirs/ledges. Glacier tongue below the needles. Snow at mid-valley. Treeline ~2000 m. |
| Vegetation | Larch/spruce mixed forest, birch near the lake, small orchards in the village. Mid density (.74). |
| Sky/weather | **Sunrise**: pink-gold to blue-violet gradient, peaks lit first (alpenglow on spires), valley in blue shadow, mist in valley, cold-air inversion. Haze: pink-lilac medium. |
| Gondola | **Cabin:** sleek 10-seat bubble, gold `#f0b323` with blue `#1f5fbf` accent; curved glass wraps nearly all around (panoramic, Panoramic Mont-Blanc style). **Tower:** A-frame pylon in rusty brown/iron, elegant tapered legs. **Station:** modern sculpted concrete-and-glass with a long cantilevered roof, steel mesh, minimal mountaineering-chic. |
| Base village | Belle Époque town: stone facades with iron balconies, mansard roofs, grey slate, shuttered windows, a tall church, lake with boathouse, cobbled street. |
| Hero props | (1) Aiguille needle spire backdrop; (2) pink alpenglow glacier; (3) Belle Époque hotel facade; (4) lakeside boathouse; (5) race finish arch and start gate (Olympic). |
| Target image | none yet. Generate "Lumière Sunrise Aiguilles". |

---

## 6. Boreal (Lyngen, Norway) -- target exists (spot on)

**Data:** summit **1280 m** (lowest peak with sea), -14 C, Aurora, snow 23, forest .82, open .17, larch 0. Runs: North Star, Polar Line, Midnight, Fjordfall, Lantern Trail; more: Reindeer Bend, Snow Owl. Sections: Star Bowl, Glass Cabin, H-Poles, Fjord Corner, Lighthouse View, First Lantern, Turf Huts, Drying Racks.

| Field | Spec |
|---|---|
| Inspiration | Lyngen Alps, Tromsø, Lofoten fishing villages (red rorbu cabins). |
| Geology | Blue-grey glacier-polished gneiss/schist `#77818e` / `#343a44`. Low peaks (1280 m) rising straight from the sea; steep fjord walls dropping into water, rounded roches moutonnées, scattered dark boulders with orange-green lichen (target). Low rocky slopes with snow draped. |
| Snow rules | Snow down to the sea-edge; rock shows as dark patches and boulders on slopes. Sea water stays dark. Everything below ~1000 m covered; wind-scoured ridges rock-bare. Treeline very low (~300 m): beyond this is bare and birch scrub. |
| Vegetation | Downy birch (mountain birch, small, twisted, bare in winter), a few Scots pines near sea, otherwise **bare** slope. Sparse (target shows 3-4 bare twig clumps). No spruce. |
| Sky/weather | **Aurora**: green/violet curtain on purple-magenta dusk, polar twilight; teal-black water reflecting. Stars. Cold. Haze: violet-blue thin. Moon type lighting (cold bluish-purple key light). |
| Gondola | **Cabin:** compact egg-shaped 6-seat, oxblood `#8a1f2c` with pale-grey `#d8dde2` accent; round porthole-style windows (Arctic feel). **Tower:** slim tubular pole with simple crossarm (H-poles; the "H-Poles" section), lit with small cold lamps. **Station:** low flat-roofed wooden-and-steel terminal painted falu red `#8a1f2c` with white trim, sod/turf roof tiles. |
| Base village | Fishing-village **red cabins** (rorbuer) on stilts by the fjord, white trim, jetty, fish-drying racks (hjell), a tiny white church, a lighthouse. |
| Hero props | (1) Red rorbu cluster on the shore (target); (2) aurora sky; (3) fish-drying racks; (4) turf-roof hut; (5) lighthouse and lanterns. |
| Target image | `target_other_resorts...` top-right panel "Boreal" (owner: spot on). |

---

## 7. Tasman (Southern Alps, New Zealand) -- no target yet

**Data:** summit 2310 m, -7 C, First light, snow 31, forest **.36** (sparse), open .36, wind [5.2, 5.6]. Runs: Tussock, Kea Traverse, Icefall, The Nor'wester, Musterer's Track; more: Merino, The Southerly. Sections: Tussock Flats, Woolshed, Kea Hut, Blue Cascade, Tin Hut, Sastrugi, Musterer's Hut.

| Field | Spec |
|---|---|
| Inspiration | Queenstown / Wanaka / Mt Cook: Remarkables, Treble Cone, Coronet Peak. Station country (sheep farms). |
| Geology | Neutral grey **greywacke** `#989a98` / `#4b4c4d`, long fault-block ridges with scree fans, steep cirque headwalls, braided gravel river valleys at the foot, hanging glacier and icefall (Blue Cascade). Sharp but smoother than Arolla. |
| Snow rules | Seasonal, wind-affected snow; windward sides scoured, leeward cornices; tussock grass shows through lower slopes (golden-brown). Treeline ~1300 m; above is tussock. |
| Vegetation | **Golden tussock grass** in huge swathes, southern beech (silver/black beech, dark brown-green), mountain flax, matagouri, a few introduced larch/pine. Sparse open slopes. |
| Sky/weather | **First light**: peach-gold sunrise over a deep blue shadow valley, high thin cloud, strong nor'wester arches (lenticular clouds). Haze: peach-blue medium. |
| Gondola | **Cabin:** squared 8-seat, blue `#1f5fbf` with cream `#f4f1ea`; wide windows, utilitarian. **Tower:** **portal** (two-leg gantry) painted galvanised grey, wind-braced. **Station:** corrugated iron and timber woolshed style (gable roof, long low), red-oxide iron roof, tin-hut aesthetic. |
| Base village | Station-country village: corrugated-iron cottages with veranda, woolshed, rope tow hut, gravel road, kea parrots on rooftops. |
| Hero props | (1) Woolshed lift terminal; (2) kea parrots; (3) tin hut with red door; (4) tussock slopes; (5) wind sock + wind turbine. |
| Target image | none yet. |

---

## 8. Cairn (Cairngorms, Scotland) -- no target yet

**Data:** summit 1245 m (lowest), -3 C, **Blizzard**, snow 22, forest **.16** (almost none), open **.62**, wind [9.4, 7.2] (strongest). Runs: Heather Way, The Corrie, Ptarmigan, Headwall, Drovers' Road; more: Burnside, Stalkers' Path. Sections: Snow Fences, The Cairn, Heather Brae, Tors, Corrie Lip, Weather Station, Dykes, Stone Bridge, Shieling.

| Field | Spec |
|---|---|
| Inspiration | Cairngorm Mountain / Glenshee / Nevis Range. Scottish Highlands. |
| Geology | Pink-brown **granite** `#a8928a` / `#5d4c48`, **flat-topped glaciated plateau** with rounded shoulders, granite tors (stacked boulder piles), steep-walled corries (cirques) with cornices, peat hags. Smooth profile; no spires. Lowest elevation of all. |
| Snow rules | Wind-packed, patchy: plateau heavily scoured to heather/rock, corries hold deep drifts, snow fences collect drifts. Tops are bare and brown between snow. Treeline ~600 m; summit is far above it. |
| Vegetation | Heather (purple-brown), bleached grass, Scots pine remnants (red-bark, flat crown) in the glen, juniper. Open, treeless moor. |
| Sky/weather | **Blizzard**: flat grey-white, whiteout, horizontal driven snow, rime on posts. Visibility 30-80 m. Haze: dense grey-white. Wind sway everywhere. |
| Gondola | **Cabin:** small boxy 4-seat, teal `#2a7d6f` with red `#ef3617`; bolted-on look, rime ice on the windward face, small windows. **Tower:** stocky short lattice, dark red-brown, guyed with cables, rime ice crust. **Station:** drystone-and-corrugated-steel hut; heavy low roof, stones weighting the roof. |
| Base village | Highland: whitewashed cottages with grey slate, drystone dykes, a stone bridge, a bothy, shieling huts, Land Rovers. |
| Hero props | (1) Cairn (stack of stones) at summit; (2) snow fence; (3) drystone dyke and bridge; (4) weather station on the plateau; (5) ptarmigan, bothy. |
| Target image | none yet. |

---

## 9. Cóndor (Andes, Chile) -- target exists

**Data:** summit **3670 m** (highest), -9 C, Alpenglow, snow **14** (thinnest), forest **.05** (none), open **.9**, larch 0. Runs: Altiplano, Las Águilas, Cornisa, El Embudo, Camino del Valle; more: Curva del Puma, Viento Blanco. Sections: High Plain, Domes, Benches, Buttress, Eagle Ledge, The Ledge, Shrine, Funnel, Mine Road, Headframe, Corrals.

| Field | Spec |
|---|---|
| Inspiration | Portillo / Valle Nevado / La Parva near Santiago; Andean high plain. Mining heritage. |
| Geology | **Red-orange volcanic and iron-oxide rock** `#b98a68` / `#6a4636`; huge jagged massif with sawtooth ridge, sweeping fan-shaped buttresses and funnel gullies, rounded high-plain domes (Domes, Benches). Bare rock dominates; snow only in hollows. Orange-red at alpenglow. |
| Snow rules | Thin: snow sits on rolling plain and benches, **rock shows through everywhere** on steep faces and ridges (>40 deg). Wind-scoured ridges. No treeline: far above it. Drift only in the lee. |
| Vegetation | Almost none: cushion plants (yareta, green-yellow cushions), coirón bunchgrass tufts, a few cactus (columnar) at the base of the mine road, **no trees**. |
| Sky/weather | **Alpenglow**: orange-pink on the rock, deep blue-violet sky, thin dry air, very high contrast. Haze: pink-orange, low density, huge visibility. |
| Gondola | **Cabin:** cylinder-ish 6-seat, orange `#ed5421` with navy `#253647` accent; domed roof, small windows. **Tower:** tubular **teal** `#186680` pole with grey crossarm (target teal tower). **Station:** stone refugio style with a flat roof; base is rough-cut local stone (target), terracotta-dusty. Prayer flags near the shrine. |
| Base village | Adobe/stone refugio, mining headframe, corrals, wooden crosses, a Shrine (Ledge), mule track. Small, rustic, dusty. |
| Hero props | (1) Stone refugio (target); (2) teal tower (target); (3) mining headframe; (4) roadside shrine; (5) Andean condor on a thermal. |
| Target image | `target_other_resorts...` bottom-left panel "Cóndor" (owner: spot on). |

---

## 10. Per-resort lighting and atmosphere presets (UE 5.9)

Use one Sky + Directional Light + Exponential Height Fog + Volumetric Cloud + Post Process Volume per resort, saved as a Data Asset (`DA_Atmosphere_<Resort>`).

| Resort | Sun elevation / azimuth | Sun colour | Sky tint (zenith / horizon) | Fog colour / density | Weather | Post (grade) |
|---|---|---|---|---|---|---|
| Vento | 28 deg / 220 | warm white 5800K | cobalt `#2f6fd6` / pale `#cfe0f0` | `#b8c8e0` / .0012 | clear, light wind | punchy, warm shadows |
| Arolla | 45 deg / 190 | cold white 6800K | deep `#1d56b8` / `#b9d0e8` | `#c8d8ea` / .0006 | clear, spindrift off ridge | high contrast, blue shadows |
| Kestrel | 6 deg / 270 | amber 3600K | violet `#4a3a7a` / orange `#ff9a52` | `#f0b080` / .0020 | calm, chinook arches | warm, magenta shadow |
| Asahi | diffuse (no hard sun) | neutral 6200K | `#c4c8cc` / `#e6e8ea` | `#dfe3e6` / **.012** | heavy snow particles | desaturated, lantern bloom |
| Lumière | 3 deg / 100 | peach 3200K | `#3a4a8a` / `#ffb59a` | `#e6b8c0` / .0018 | clear, valley mist | pink alpenglow, cool valley |
| Boreal | moon 20 deg / 330 | blue-violet 9000K | `#150a30` / `#7a3a80` | `#4a3a6a` / .0016 | aurora, stars | teal-violet, glow lights |
| Tasman | 4 deg / 80 | peach 3800K | `#2f4f9a` / `#ffd0a0` | `#d8c8b0` / .0010 | nor'wester, lenticular cloud | warm, high-key |
| Cairn | diffuse | grey 6500K | `#9aa0a6` / `#cfd3d6` | `#cfd3d6` / **.020** | blizzard, driven snow | desaturated, low contrast |
| Condor | 5 deg / 250 | orange-pink 3400K | `#1d2a6a` / `#ff8a5a` | `#f0a080` / .0008 | clear, dry | saturated rock, deep blue sky |

Rule: **fog density and fog colour are the cheapest way to separate resorts.** Never ship two resorts with the same fog colour.

---

## 11. Lift variety inside one resort

Every resort has at least 3 lift types so riding feels varied. Different tower family for each lift on the same mountain.

**Vento (example, hero):**
| Lift | Type | Tower | Seat/cabin | Station |
|---|---|---|---|---|
| Gondola "Suncrest" | 8-pax detachable gondola | tubular grey steel with **orange base sleeve** | red 8-seat | copper-glulam canopy |
| Chairlift "Larice" | 6-pack detachable chair with bubble | **round pole, light grey**, slim, no sleeve | orange chair, translucent bubble | low timber-and-stone shed |
| T-bar / button "Nursery" | surface lift | **small lattice A-frame**, wooden crossbar | T-bar with rubber seat | open air, no building |
| Optional: funicular | rack tunnel | -- | red train | glass portal |

**For the other eight, use this template:**
| Resort | Main gondola towers | Chairlift towers | Surface lift |
|---|---|---|---|
| Arolla | grey lattice (hero) | tubular, blue sleeve | platter, steel pole |
| Kestrel | timber-clad A-frame | steel pole, **green** | T-bar, wood |
| Asahi | slim round mast (snow cap) | wood pole (rope tow look) | rope tow, no tower |
| Lumière | A-frame rusty iron | round pole, gold band | button lift |
| Boreal | H-pole (two thin poles + crossarm) | slim pole, lit | rope tow |
| Tasman | portal twin-leg | pole + tin hut | rope tow with prime-mover shed |
| Cairn | stub lattice, guyed | stub tubular, guyed | **drag tow** for the wind-hold run (Cairn "Wind hold" job) |
| Condor | teal tubular | lattice, rust-red | T-bar on the plain |

Distinguishing options per tower family (pick one of each per resort): shape (round / box / lattice / A-frame / portal / H), material (galvanised grey, painted, rust, timber), colour band at the base (orange, blue, green, none), sheave count (2 / 4 / 6), cross-arm style (flat / curved / truss), snow cap behaviour (clean / rime / heavy).

Cabin and chair differences also by: window shape (rounded rect / porthole / panoramic / small square), number of seats (4 / 6 / 8 / 10), roof (flat / domed / peaked), interior bench colour (navy, wood, red), ski rack position (outside left / right / roof).

---

## 12. How to keep mountains from looking the same

Problem: every mountain is the same noise at the same scale with only a colour change. Fix: each resort gets its **own archetype** with distinct noise types, scale, ridge sharpness, strata, erosion, and snow rules. Implement as a Blender/PCG/Houdini-style parameter set (`ResortTerrainProfile` DataAsset) and drive both mesh and material.

### 12.1 Parameter table (all heights relative to summit)

| Resort | Archetype | Base noise | Ridge sharpness (0-1) | Detail noise / scale | Strata (frequency, tilt) | Erosion | Feature scale (m) | Snow-slope threshold (cuts snow above this slope) | Haze colour / density |
|---|---|---|---|---|---|---|---|---|---|
| Vento | Dolomite towers | Ridged multifractal + **vertical-joint** (anisotropic Voronoi, tall cells) | **.9** | 4 octaves, rough 1-5 m rock | 14 thin bands, horizontal, slightly tilted | weak thermal + scree-aprons (talus) | spires 150-400 m wide, 300-600 tall | 55 deg | blue-pink `#b8c8e0` / low |
| Arolla | Glaciated pyramids | Ridged, sharp arêtes, 3 faces per horn (low-poly pyramids) | .85 | crevasse noise (stretched cracks), serac blocks | none, fine gneiss foliation | glacial carving: U-shaped valley, cirques | horns 500-900 wide | 62 deg (snow sticks high); glacier layer separate | clear blue `#c8d8ea` / very low |
| Kestrel | Layered castle peaks | Terraced noise (**quantised Z** into 6-10 steps) + Perlin warp | .6 | cliff band every 30-60 m, 8 m detail | **strong**: 9-12 horizontal ledges, 8-12 deg tilt | medium; avalanche-path gullies down the face | peaks 800-1500 wide, flat tops | 45 deg (ledges hold snow) | amber `#f0b080` / medium |
| Asahi | Soft volcanic domes | **Low-frequency rounded Perlin**, heavy blur, no ridges | **.15** | 1-2 m snow dunes only | none | very strong smoothing (snow burial), snow-monster ridges | domes 800-2000 wide | **85 deg** (almost all snow) | white-grey `#dfe3e6` / **high** |
| Lumière | Granite needles | **Ridged + spike (1/|x|)** needles, tall thin cells | **.95** | slab streaks (long vertical stripes), granite flakes | vertical striation, no horizontal | strong couloir carving (gully lines) | needles 60-120 wide, 400-700 tall | 50 deg | pink-lilac `#e6b8c0` / medium |
| Boreal | Fjord shoulders | Rounded ridged + **glacial U-valley + steep fjord wall** (cliff 70-85 deg to sea) | .45 | roche-moutonnée bumps 3-8 m, boulder scatter | faint foliation | glacial polish; the sea cuts the base | 600-1200 wide, low (1280 max) | 60 deg | violet `#4a3a6a` / low-medium |
| Tasman | Long fault ridges | Linear anisotropic ridge noise (stretched along 40-deg strike) | .55 | scree fans, braided-river valley, tussock noise | weak strike banding | medium; icefall step terraces | ridges 2-4 km long | 55 deg | peach `#d8c8b0` / low |
| Cairn | Plateau + corries | **Flat-top cap** (clamp heights above 85% to plateau), carved bowl cutouts | .25 (plateau), .7 (corrie walls) | granite tors (Voronoi boulder piles), peat hags | blocky joint | strong glacial corrie carving | plateau 3 km, corries 400-700 wide | 40 deg (wind scour) | grey `#cfd3d6` / **high** |
| Condor | Andean massif | Ridged **fan-shaped** (radial) buttresses + broad plain | .8 on the massif, .1 on the high plain | iron-oxide streaks, scree cones | broad colour bands (red / ochre / violet) | strong gully fans and funnels | massif 1.5-3 km, bench plain 4 km | **35 deg** (thin snow) | pink-orange `#f0a080` / very low |

### 12.2 Concrete rules for the generator

1. **Seed per resort** = `seed` from `trails.js` (131, 362, 571, 446, 237, 769, 905, 1187, 1466). Never reuse across resorts.
2. **Skyline test**: render each resort's far-range silhouette in pure black on white from the village. Compute (a) peak count, (b) mean ridge slope, (c) vertical variation. Fail the build if two resorts are within 15% on all three.
3. **Silhouette types** to assign (ensure variety of profile): Vento = jagged crown, Arolla = few big pyramids, Kestrel = long stepped wall, Asahi = rolling hump, Lumière = comb of needles, Boreal = low wedge into the sea, Tasman = long diagonal ridge, Cairn = flat plateau top, Condor = big sawtooth fan.
4. **Rock material**: per-resort albedo from `rocks` in `alpine.js` as the two-tone bed; add normal strength by archetype (Dolomite high, Asahi low).
5. **Snow mask**: `snow = smoothstep(threshold, threshold-8 deg, slope) * (1 - exposure) * aspectBias`. Slope threshold per table above; also reduce snow on the wind-facing side by `wind` in `trails.js`.
6. **Treeline** per resort (m a.s.l.): Vento 2000, Arolla 2200, Kestrel 2100, Asahi 1800, Lumière 2000, Boreal 300, Tasman 1300, Cairn 600, Condor none. Forest density from `forest` in `trails.js` (1.28 Asahi down to .05 Condor).
7. **Aerial perspective**: tint far mountains toward the resort's haze colour with density per table; keep 3 layers (near 0%, mid 40%, far 75% haze).
8. **Never** copy-paste the same rock mesh across resorts; use a mesh family per resort (spires, horns, ledged, domes, needles, wedges, fault ridge, plateau/tor, fan). Share only micro-detail rocks.
9. **Light the silhouette differently**: hard sidelight on Vento and Lumière spires, rim fog on Asahi, aurora glow on Boreal, alpenglow on Condor.

### 12.3 Quick visual check ("squint test")
Print the nine resort skylines in a row at thumbnail size. Each must be identifiable without colour. Then check colour only (blur). Then check the lift tower alone. If any pair confuses, change that resort first.

---

## 13. Production priorities

1. **Lock Vento** (owner approved; do not alter the target look).
2. Build Asahi, Boreal, Cóndor, Arolla: targets approved, so match the target stills exactly.
3. Generate target stills for Kestrel, Lumière, Tasman, Cairn using this document, review with the owner, then build.
4. Lifts: build 3 tower meshes and 2 cabin shells per resort, reusing a common sheave/grip rig in Unreal Blueprint with per-resort material instances (see liveries).
5. Run the "Rule of Three" matrix check before each milestone and update this document when something changes.

> Open questions for the owner: Should each resort have a distinct hero-station architecture exactly as above (Japan pavilion, Valais concrete, Norwegian red-timber, etc.)? Is the retro look for Kestrel/Cairn wanted, or should they be modern too?
