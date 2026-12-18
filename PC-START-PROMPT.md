AlpineWorld — continue on my 4070 Ti Super PC. Implement, don't just plan. Report only verified facts. No spending, accounts or downloads over 1 GB without telling me the size and getting my OK. Never push to main. Ask before any push.

1. SET UP (if not already done)
   - Check: Unreal Engine 5.9 (Epic Launcher), git + git lfs, Node.js, Python. Tell me what's missing; don't install anything big without my OK.
   - Clone both branches of https://github.com/maxznaein/AlpineWorld:
     git clone -b claude-code/unreal-project https://github.com/maxznaein/AlpineWorld.git C:\AlpineWorld\Unreal   (then: git lfs pull)
     git clone -b claude-code/snow06-2.10 https://github.com/maxznaein/AlpineWorld.git C:\AlpineWorld\Web
   - Read C:\AlpineWorld\Unreal\HANDOFF-FOR-NEXT-CLAUDE.md fully. It was written on the laptop, so its paths are laptop paths. Map them to C:\AlpineWorld\...

2. HARDWARE: report CPU, RAM, GPU + VRAM + driver, free disk, VS C++ workload. Quote the output.

3. UNREAL ON THIS PC: open C:\AlpineWorld\Unreal\AlpineWorld.uproject (on first open, Unreal may ask to retarget the engine; use 5.9).
   The config has a LAPTOP profile (Config/DefaultEngine.ini [ConsoleVariables]: low shadows, 75% res, Lumen and VSM off). Make that the low/laptop scalability tier and enable for this PC: Lumen GI and reflections, virtual shadow maps, 100% resolution, Epic textures/shadows. Ray tracing stays optional.
   Verify the editor opens with 0 errors and measure stat unit / FPS in the real editor window on L_Suncrest.

4. CODEX FILES: I will download Snow-Job18.zip (13.98 MB) and AlpineWorld-Kit.zip (4.39 MB) from the Codex app (chat "Continue AlpineWorld Unreal Build" → Main deliverables) into Downloads. When present:
   - Kit: extract to C:\AlpineWorld\Kit\AlpineWorld-Kit, import SM_Suncrest.fbx (scale 1) into /Game/AlpineWorld/Mountains/Vento/Suncrest, check X extent ≈ 102000 cm, complex-as-simple collision, Gates.csv = 15 gates. Steps: Tools/SUNCREST-NEXT-STEPS.md.
   - Job18: unzip to its own folder, diff against C:\AlpineWorld\Web (both come from 2.9.0), merge Codex's changes as their own commit, run npm test (all must pass), npm run build.

5. ART TARGET: the Codex "TARGET PREVIEW · NOT A SCREENSHOT" images are AI concept art. Work toward them in Unreal: real terrain, snow/rock materials (CC0 from ambientCG/Poly Haven; tell me sizes first), lighting and fog matched to the Vento preview, trees, gondola, then the hero character. After every visual step, take a real high-res screenshot and show it next to the preview. Don't claim we've matched it unless the screenshot shows it.

6. Later: lower quality profiles for laptop, phone/iPad and VR.

Keep commits small, one per step, ending with a Co-Authored-By line. End each round with: What changed / How I test / Not done / Single next step.
