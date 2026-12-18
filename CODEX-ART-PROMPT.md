AlpineWorld art pass for Unreal Engine 5.9 (Codex). Claude does the engine integration on Max's PC (RTX 4070 Ti Super). You make source art that drops straight in. Your "TARGET PREVIEW · NOT A SCREENSHOT" images are the look we're aiming for. Stay consistent with them.

Ground truth (do not change): Suncrest, Vento resort: 1045 m shown, 1059.61346 m surface, 228.28046 m drop, 15 gates (Gates.csv, half-width 585 cm). SM_Suncrest.fbx is the piste strip: X downhill, Z up, centimetres, X extent 102000 cm. Resort IDs vento/arolla/kestrel/asahi/lumiere/boreal/tasman/cairn/condor.

Please deliver one zip, "AlpineWorld-Art-01.zip", in this order of priority:
1. Vento terrain around the Suncrest strip: a 16-bit PNG heightmap plus a mask (piste / snow / rock / trees). State the exact world size in cm and where the strip's start point (0,0,0) sits. It must line up with SM_Suncrest.fbx. Never rescale the course.
2. Spruce trees: 3 variants as FBX (Z up, cm, scale 1), each with LOD0–LOD3 and a billboard LOD. Give triangle counts per LOD.
3. Gondola cabin and one tower as FBX, matching Cable.csv and Towers.csv in the kit.
4. Adult hero skier: rigged FBX, LOD0 ≤ 84000 triangles, LOD budgets as in Lod.csv, with correct hands, eyes and jaw. Realistic proportions.

Rules:
- Materials: list texture sets only; Claude builds Unreal materials. Use only your own or CC0 textures (ambientCG / Poly Haven), and name the source of each.
- Include a README with every file's size, triangle counts, units, axis and pivot, plus Blender export settings (version used).
- Keep each file reproducible: include the .blend and any generator script.
- Don't present renders as in-engine screenshots. Mark concept images "TARGET PREVIEW".
- No accounts, paid assets or online services.
