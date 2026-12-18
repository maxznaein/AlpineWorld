Built the scan-based texture library and the Unreal 5.9 importer. **The assets are ready for import, but I have not launched Unreal**, as requested.

[View the final lit contact sheet](C:/AlpineWorld/Unreal/SourceArt/Vento/Textures/vento_textures_contact_sheet.png)

![Vento material contact sheet](C:/AlpineWorld/Unreal/SourceArt/Vento/Textures/vento_textures_contact_sheet.png)

### Files delivered

| File | Contents |
|---|---|
| [make_vento_textures.py](C:/AlpineWorld/Unreal/Tools/make_vento_textures.py) | Blender scan processing, procedural materials, geometry-based tree cards and preview generation |
| [import_vento_scanned.py](C:/AlpineWorld/Unreal/Tools/import_vento_scanned.py) | Idempotent Unreal import, master material, ten instances, terrain reconstruction and prop assignments |
| [Textures](C:/AlpineWorld/Unreal/SourceArt/Vento/Textures) | 31 generated texture maps |
| [Previews](C:/AlpineWorld/Unreal/SourceArt/Vento/Textures/previews) | Ten HDRI-lit previews and eight 2×2 tiling checks |
| [Tiling validation](C:/AlpineWorld/Unreal/SourceArt/Vento/Textures/tiling_validation.json) | Numerical edge comparisons |

**Normal convention:** DirectX, green down. Unreal imports normals with `TC_NORMALMAP`, sRGB disabled and green-channel flipping disabled.

### Running the Unreal importer

From `C:\AlpineWorld\Unreal`, using Command Prompt:

```bat
start "" /affinity FFFF /wait /b "C:\Users\Max\Epic Games\UE_5.9\Engine\Binaries\Win64\UnrealEditor-Cmd.exe" "C:\AlpineWorld\Unreal\AlpineWorld.uproject" -run=pythonscript -script="C:\AlpineWorld\Unreal\Tools\import_vento_scanned.py" -unattended -nullrhi -nosplash -stdout -FullStdOutLogOutput
```

Run this after the existing terrain and prop importers, since those scripts restore their original flat materials.

The importer targets 43 texture inputs, including the HDRI, and creates `M_VentoPBR`, all ten requested material instances and the rebuilt `M_VentoTerrain`.

Both scripts passed syntax checks. A mocked importer dry run using the actual recorded Unreal mesh slots matched 11 of 15 props. The expected success line is:

```text
VENTO_SCANNED_OK textures=43 instances=10 terrain=True props_updated=11
```

That line remains subject to actual Unreal execution and shader compilation.

### Honest visual assessment

| Material | Verdict against the concept |
|---|---|
| Copper | Much improved. Rose copper, reflective highlights and standing seams read correctly. Still cleaner and less weathered than the reference. |
| Glulam | Real wood grain and visible laminations. Slightly more peach-toned than the reference’s golden timber. |
| StoneWall | Strong improvement. Natural split faces, irregular masonry and believable joints. The scan has thinner courses than parts of the target wall. |
| Snow | Natural surface variation. Some dark marks in the scan repeat visibly over large areas. |
| Groomed | Crisp parallel ridges over scanned snow. Convincing at walkway distance, though slightly uniform. |
| RubberMat | Correct perforation pattern and black rubber appearance. Needs surrounding lighting and wear to achieve the reference’s richness. |
| Rock | Convincing fractured stone. Warmer than the pale distant Dolomite cliffs in the concept. |
| Bark | Detailed and believable scanned bark. |
| ConiferCard | Scanned fir geometry with layered branches and snow. Considerably more natural, although the crown remains relatively sparse. |
| LarchCard | Visible trunk, drooping branches and separated golden needle clusters. Still thinner and browner than the target’s autumn trees. |

I inspected the eight tiled previews and found no obvious broken texture boundaries. Large-scale repetition remains visible on some scans.

**Two integration limitations matter:**

- The existing Unreal import log reports that attaching the four billboard LODs previously failed. The new importer assigns their standalone mesh materials, but automatic LOD switching still needs fixing.
- Existing `M_Rubber` slots also represent cabin seals, wheels and machinery. I preserved those solid surfaces and reserved the perforated material for dedicated mat slots.

The scanned stone, timber and rock are the strongest improvements. The collection is substantially closer to the concept, but I would not call the entire resort photoreal yet. The final judgment needs the assembled station under Unreal lighting.

All Blender launches used affinity `FFFF`. No Unreal launch, downloads or Git writes were performed.