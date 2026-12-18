# AlpineWorld: handoff for the next Claude session (PC, 18 Dec 2026)

Max's rules: implement, don't just plan. Report only verified facts. No spending, accounts or downloads over 1 GB without the size and Max's OK. Never push to main. Ask before any push. End each round with: What changed / How I test / Not done / Single next step.

## START HERE: state at 18 Dec 2026 ~20:10 (newest; overrides older sections below)

**Goal (Max's words):** photoreal, "spot on" match to his concept art, every resort and run looking different, in Unreal (not only Blender). Targets: `SourceArt/Vento/Reference/*.webp` (10 images: gondola queue, suncrest piste, dusk snowfall, night grooming, rescue, co-op resort, Olympics finish, crowd + fall/recover/rise, other resorts Asahi/Boreal/Cóndor/Arolla = "spot on", first lesson + podium). Platforms: PC, VR, phones, iPads (not consoles).

**Hardware / BIOS:** PC hard-resets under heavy load (i7-14700K Vmin-shift; WHEA on E-cores). BIOS was still 2503 (Aug 2024). The USB stick (D:) now has ASUS BIOS **3301** (2026-11-04, SHA256 verified against ASUS: 3468C334…AC83) as `ROG-STRIX-Z790-H-GAMING-WIFI-ASUS-3301.CAP` and `SZ790H.CAP` (FlashBack name). The stick's old contents (Windows installer, BotChat, Dottie backup) were moved to `C:\Users\Max\USB-stick-backup-2026-12-18`. Max is flashing via EZ Flash 3, then F5 defaults, Intel Default Settings, RAM XMP 6000. **First thing next session: verify** with `Get-CimInstance Win32_BIOS` (expect 3301) and microcode (expect 0x12F or newer), then test the editor GUI carefully. If resets continue: Intel 5-year extended warranty / RMA.
Until verified, pin every heavy job to P-cores: `cmd /c start "" /affinity FFFF /wait /b <exe> ...` (Unreal launcher with -corelimit=8 and no distance fields: `Docs/agent-notes/run_ue.cmd`).

**Done (local commits in this repo, none pushed):** 4af7aa8, 0c94ca3, d0d0af2, 7685dbd, d464f0c, d529b9d, f0292c8.
- Unreal L_Suncrest: SM_VentoMountain (v1) + SM_VentoBackdrop ring, 15 props, base station, groomers, 6 towers + 7 cabins, 68 safety-net sections, 23,636 instanced trees (`Tools/place_vento_resort.py`, `vento_trees.csv`), HDRI sky light, scanned materials (`Tools/import_vento_scanned.py`: M_VentoPBR + 10 MI_*, scanned M_VentoTerrain). Real Unreal renders work headless: `-game -RenderOffscreen "-ExecCmds=py Tools/render_vento_shots.py"` -> `Saved/Screenshots/WindowsEditor/Vento_scanned_*.png`. Max called them "shocking": no far peaks (backdrop now imported, not yet rendered), flat white piste, cabins float (no cables), blown-out haze, trees have no LOD1 (import_lod/set_lods fail under -run=pythonscript; try -ExecutePythonScript).
- Scanned CC0 assets (Poly Haven, 874 MB, NOT in git): `SourceArt/Vento/Scanned` + SOURCES.txt; re-download with `Tools/get_polyhaven.ps1`.
- Textures by Codex **GPT-6.3 Astra (medium)**: `Tools/make_vento_textures.py`, contact sheet `SourceArt/Vento/Textures/vento_textures_contact_sheet.png`. IMPORTANT: 6.3 Astra only works through the Codex desktop app's engine: `"C:\Program Files\WindowsApps\OpenAI.Codex_26.1215.2850.0_x64__2p2nqsd0c76g0\app\resources\codex.exe" exec -m gpt-6.3-astra -c model_reasoning_effort=medium -C C:\AlpineWorld\Unreal ...` (the older CLI in AppData\Local\Programs is refused). Codex texture session id 01a28a89-b696-7a73-baa9-bf223b860dc2.
- Mountain v2 + backdrop (`Tools/make_vento_mountain_v2.py`): 14 varied backdrop massifs; target-camera side-by-side still far off (too dark, tabletop massif in view, streaky forest). Notes: `Docs/agent-notes/mountain_v2_notes.txt`.
- Gondola station hero (`Tools/make_vento_station.py`, `SourceArt/Vento/Station/`, 8 assets + LOD1): layout matches the target, quality does not (block people, grey mountains, flat light). Notes: `Docs/agent-notes/station_progress.md`.
- Skier: mannequin exported (`Tools/export_mannequin.py`, `SourceArt/Vento/Skier/Source`), `Tools/make_vento_skier.py` partial. Notes: `Docs/agent-notes/skier_progress.txt`.
- Docs: `Docs/RESORT-ART-BIBLE.md` (9 resorts, distinct mountains/gondolas/lifts/light), `Docs/PLAYTEST-2.10.md` and `Docs/FEATURE-PLAN.md` (may be partial: check for unfinished sections; must cover phone with music/speaker/camera, public lobbies with strict child safety + human moderation, harder story curve, Christmas/Halloween events, post-story hotel management, more maps).
- Web repo: 2.10 merged locally (+ job18 test fix 0d81625). Max's AlpineWorld-main.zip is identical to origin/main 2.10.

**Next steps, in order:** (1) verify BIOS; (2) if the editor opens stably: Quixel Megascans/Fab + MetaHumans (people), live Lumen tuning, real screenshots; (3) Unreal pass 2 from `Docs/agent-notes/unreal_progress.txt` (piste material, cables, exposure/fog, re-render, then swap to mountain v2); (4) finish mountain v2, station, skier from their notes; (5) finish PLAYTEST/FEATURE-PLAN; (6) per-resort work per the art bible. Open questions for Max: per-resort station architecture? retro Kestrel/Cairn?

## Machine (verified on the PC, 18 Dec 2026)
- Intel Core i7-14700K (20 cores / 28 threads), 31.7 GB RAM, NVIDIA GeForce RTX 4070 Ti SUPER 16376 MiB, driver 621.01, C: 352 GB free.
- git 2.54.0, git-lfs 3.7.1, Node v24.20.0, Python 3.14.7.
- Visual Studio Build Tools 2026 with MSVC 14.51.36231, but no C++ workload registered. The project is Blueprint-only (no Source folder), so this doesn't block anything yet.
- **Unreal Engine: NOT installed.** `C:\Program Files\Epic Games\UE_5.4` is an empty 25 MB stub; the Epic Games Launcher is not installed. Max is installing the launcher and UE 5.9 himself. He's also installing Blender, to be used alongside UE 5.9.
- Git identity is set per repo (Max). `C:\AlpineWorld\Web` uses `core.autocrlf=false`, because a test needs LF line endings.

## BLOCKER: the PC hard-resets when the editor GUI starts (found 18 Dec 2026, 17:12)
**Do not launch UnrealEditor.exe again until Max has changed the BIOS settings below.** Each launch reset the whole PC.
- Opening the editor GUI reset the PC twice (17:06:51 and 17:09:48, Kernel-Power 41, no bugcheck code), each with a WHEA-Logger id 1 "fatal hardware error" on the next boot. The editor log stops mid shader compile (14 workers) with no callstack. The first editor log was written as blank bytes.
- This is not an Unreal or project fault. Windows event log, last 30 days: 7 blue screens (0x1E, 0x3B ×2, 0xFC, 0xEF, 0x7E, 0x50; two of them today at 16:02 and 16:49, before the editor was ever opened), 9 unexpected resets, 3 × WHEA id 19 "Processor Core, internal parity error, APIC ID 32" (20 Nov, 29 Nov, 18 Dec). Today 38 application crashes, mostly 0xc0000005 in system processes (MsMpEng ×30, SearchIndexer ×4, dwm, TiWorker, powershell). The earlier Node V8 crashes fit the same pattern.
- Hardware state: i7-14700K on microcode 0x129, ASUS ROG STRIX Z790-H GAMING WIFI BIOS 2503 (July 2024). RAM kit Corsair CMP32GX5M2B6000C30 (rated 6000 MHz) is running at 6200 MHz.
- RAM use is not the cause: 13.3 GB of 31.7 GB used after boot, no process above 2 GB. `asus_framework` commits 4.4 GB but holds only about 0.2 GB in RAM.
- Retests at 17:17–17:40, BIOS still unchanged (2503, microcode 0x129, RAM 6200 MHz), at Max's request:
  - Editor with 5 shader workers and the APIC-32 core excluded: no PC reset, but `Assertion failed: Index>=0 && Index<NumBits` (BitArray.h, in ShaderCompilerCommon).
  - The editor relaunched itself twice: `Assertion failed: IsLockedOnCurrentThread()` (AssetRegistry), then a hang: 3 ShaderCompileWorkers at 100% CPU for 15+ min on WorldGridMaterial shaders ("No shader compile worker state change in 900.02 seconds").
  - Editor launched with `start /affinity FFF0000` (E-cores only; the affinity was not confirmed before it died): `EXCEPTION_ACCESS_VIOLATION` 4 s after shader compile started.
  - Five launches, five different failures in unrelated subsystems: not a deterministic engine or project bug.
  - Unreal-independent check (12 Python processes each re-hashing a fixed 1 GB block for 90 s): 2316 passes, 0 mismatches, but during it Windows logged another WHEA id 19 "Processor Core, internal parity error, APIC ID 32" (17:39:42), and MsMpEng and Razer Central crashed.
  - 17:43: the PC hard-reset again (Kernel-Power 41 + WHEA id 1 fatal hardware error) with no Unreal process running. After it, `C:\AlpineWorld\Unreal\.git\index` was all zero bytes ("index file corrupt"). Repaired by moving it to `.git\index.corrupt` and running `git reset`; `git fsck` and `git lfs fsck` are clean, no commits lost. **No more editor launches or load tests until the BIOS is changed: resets now damage files.**
  - The editor crash reporter restarts the editor with the same command line after a crash; check for a leftover UnrealEditor.exe before relaunching.
- Fix (Max, in BIOS): update the BIOS to the current version (newer Intel microcode), load "Intel Default Settings", set RAM to the 6000 MHz XMP profile or lower. Then re-test. If WHEA id 19 on APIC ID 32 continues, the CPU is likely degraded (Intel warranty case).
- Both headless scripts ran fine before this (short, light load). `git fsck` and `git lfs fsck` are clean on Unreal; `git fsck` is clean on Web.

## Done on the PC since UE 5.9 finished installing (commit `16664cd`, local only)
- UE 5.9.0 install confirmed complete in the Epic Launcher (changelist 61469031).
- `setup_suncrest.py` passes headless: `SUNCREST_SETUP_OK actors=HeightFog,SkyAtmosphere,SkyLight,Start_Suncrest,Sun`. 5.9 fix: reuse and clear the existing map instead of delete + `new_level`.
- `import_suncrest.py` passes headless: `SUNCREST_FBX extentX=102000.0 tris=65280`, `SUNCREST_IMPORT_OK gates=15 poles=30`. 5.9 fix: `spawn_actor_from_class(StaticMeshActor)` + `set_static_mesh` instead of `spawn_actor_from_object`.
- **Vento terrain, first pass (18 Dec, 17:55), headless only because the editor GUI resets the PC:**
  - `Tools/make_vento_terrain.py` (Blender 5.3.1, headless, fresh working dir): `blender -b --factory-startup --python Tools\make_vento_terrain.py -- C:\AlpineWorld\Kit\AlpineWorld-Kit C:\AlpineWorld\Unreal\SourceArt\Vento`. Lofts terrain from the edges in the kit's `strip.json`. Output: `VENTO_TERRAIN verts=37881 quads=37200 rows=621 cols=61 max_edge_above_strip_m=-0.0306`, dims 1900.00 × 1580.66 × 702.15 m, X -400 → 1500 m. Vertex colour mask: R rock, G tree zone, B groomed shoulder. UV = world metres / 10.
  - `Tools/import_vento_terrain.py` (UE headless, run after `import_suncrest.py`): `VENTO_TERRAIN_UE min=(-40000, -78814, -29108) max=(150000, 79252, 41107) tris=74400`, `VENTO_TERRAIN_OK actors=37 strip=True terrain=True gates=30`. Creates `M_VentoTerrain` (flat snow / dolomite / tree-zone colours blended by the mask). 5.9 note: `recompile_material` fails headless ("this editor has no renderer"); the material is saved uncompiled.
  - `SourceArt/Vento/vento_terrain_blender_preview.png` is a Blender Workbench render, NOT an Unreal screenshot.
  - Unverified: how the terrain and `M_VentoTerrain` look in Unreal (no screenshot possible yet), whether the vertex colours arrived as expected, collision traces. The shapes are procedural placeholders, not matched to the Codex target previews (those images are still missing).
- **Vento terrain, second pass (18 Dec, 18:16) — supersedes the strip-lofted terrain above:**
  - The real heightmap IS on this PC: `C:\AlpineWorld\Web\UE5-Kit` (`Suncrest-height16.png` = `Suncrest.r16`, `Piste-mask8.png`). The older note that it was laptop-only was wrong.
  - `Tools/make_suncrest_heightfield.py` (Blender): `blender -b --factory-startup --python Tools\make_suncrest_heightfield.py -- C:\AlpineWorld\Web\UE5-Kit C:\AlpineWorld\Kit\AlpineWorld-Kit C:\AlpineWorld\Unreal\SourceArt\Vento`. Decode `height_cm = (sample - 32768) * 100 / 128 - 10000`, grid 1009 × 253 at 112.5 cm, first vertex X -5400, Y -14175. Agreement with the kit strip: centre max 3.54 cm / mean 0.88 cm, edges max 6.99 cm, centreline inside the piste mask on 1021/1021 rows. 254,016 quads.
  - `Tools/make_vento_terrain.py` (Blender) is now a far-field ring: `... -- C:\AlpineWorld\Web\UE5-Kit C:\AlpineWorld\Unreal\SourceArt\Vento`. Shares all 2,520 heightfield border vertices (0.00 cm mismatch, checked on the FBX files), 65,488 quads, X -45400 → 156000 cm.
  - `Tools/import_vento_terrain.py` (UE headless) imports both and places them 10 cm below the strip so SM_Suncrest stays the ridden surface: `VENTO_MESH SM_SuncrestHeightfield ... tris=508032`, `VENTO_MESH SM_VentoTerrain ... tris=130976`, `VENTO_TERRAIN_OK actors=38 strip=True heightfield=True ring=True gates=30 drop_cm=10`. `M_VentoTerrain` now also uses mask B (groomed piste).
  - Honest look (Blender previews in `SourceArt/Vento/`, NOT Unreal screenshots): the real heightmap is a corridor of sharp spikes up to about 80 m above the piste; the smoother procedural ring makes it read as a spiky island. A thin shading crease is expected at the seam (normals computed per mesh). Not art-directed yet.
  - **Course data check:** the kit files Unreal uses equal the 2.10 source exactly for `makeCourse(0,0,{},'race',null,1)` (the "2.9 line": 1045 / 1059.61346 m / 228.28 m / 15 gates). The 2.10 web default (line version 2) reshaped Suncrest to 1029 / 1038.88 m / 137.36 m drop. **Do not run `node tools/ue-export.mjs` into the kit**: it has no version switch and would overwrite the fixed-facts course. Max has not yet decided whether Unreal should follow the reshaped run.
  - Web repo: `origin/main` (AlpineWorld 2.10, merged by Chocolateeggs1) merged cleanly into local `claude-code/snow06-2.10` (merge `dfe3ae4`, local only).
- NOT done: editor GUI check (0 errors, Lumen/VSM), `stat unit`/FPS, screenshot, all art. The Codex "TARGET PREVIEW" images were not found on this PC (not in C:\AlpineWorld, Downloads, Pictures or the open Codex chat); ask Max where they are.

## Folders (laptop path → PC path)
- `C:\Users\Maxna\AlpineWorldUnreal\AlpineWorld` → `C:\AlpineWorld\Unreal` (branch `claude-code/unreal-project`)
- `C:\Users\Maxna\AlpineWorldWeb\gh-branch` → `C:\AlpineWorld\Web` (branch `claude-code/snow06-2.10`)
- `...\Kit\AlpineWorld-Kit` → `C:\AlpineWorld\Kit\AlpineWorld-Kit` (extracted from Downloads\AlpineWorld-Kit.zip, 4,392,123 bytes)
- Job18 extracted to `C:\AlpineWorld\Job18` (from Downloads\Snow-Job18.zip, 13,984,785 bytes)
- `C:\AlpineWorld\_job18wt` is a temporary git worktree used for the merge. It can be removed with `git -C C:\AlpineWorld\Web worktree remove --force C:\AlpineWorld\_job18wt`.
- The laptop-only `Kit\UE5-Kit-Snow06` (heightmap PNGs) is NOT on this PC.

## Done
1. **Unreal config, commit `98ab595`** (UNTESTED, no engine yet). PC defaults in `Config/DefaultEngine.ini`: Lumen GI and reflections, mesh distance fields, virtual shadow maps, 100% resolution. Ray tracing stays off. The laptop `[ConsoleVariables]` block was removed. `Config/DefaultScalability.ini` pins Lumen off at GI/Reflection tiers 0–1 and VSM off at Shadow tier 0. On the laptop: Engine Scalability → Shadows Low, rest Medium, screen percentage 75 (saved per machine). Once the engine is installed, read its `BaseScalability.ini` and delete any pin that repeats an engine default.
2. **Kit checks:** `python -I Verify.py` passes (centreline 1059.61 m, 45 runs, gates at the expected X positions, 523 dialogue lines, 49 Fall Line entries, audio headers). `Gates.csv` = 15 gates (G1–G15, half-width 585 cm).
3. **Job18 merge, Web commit `bcfb7ec`** (LOCAL ONLY, not pushed). Job18 is based on `8b4af9d`. It was committed on that base in the worktree, then cherry-picked onto `0a24e7d` (2.10.0). Snow-06 already carried a newer version of the same co-op/crowd work, so 8 files conflicted. Resolution:
   - Kept Snow-06: `package.json` (2.10.0), lockfile, `pair.js`, `ui.js`, crowd-rig figures in `folk.js`, seat prefs + export/import + seat release in `main.js`, fleece bone in `rider.js`.
   - Took Job18: save-failure toast in `main.js`, NPC keep-near hysteresis in `folk.js`, low-detail head segments 12 in `rider.js`, rider detail 1 on the Light rung in `world.js`.
   - Also merged cleanly: `camera.js` trunk clamp, `save.js`, `network.js`, `tests/job18.test.js`, `tools/ue-export.mjs`.
   - Left out: deleting `AlpineWorld-Transfer.zip` (the Job18 zip simply didn't include it).
4. **Tests and build (Web):**
   - Run 1 (CRLF checkout): 455 tests, 454 pass, 1 fail. The failure was the compat test, which expects `main.js` to start with an LF line. Fixed by switching the repo to LF.
   - Run 2 (LF): Node v24.20.0 crashed with a V8 internal fatal error ("Check failed … kFixedFrameSizeAboveFp", exit 0xC0000005) after 419 passes and 0 failures. This is an engine bug, not a test failure.
   - Run 3: the same V8 fatal error, after 358 passes and 0 failures.
   - Run 4, file by file (`node --test --test-isolation=none tests/<file>`): 48 of 49 files passed, 441 tests, 0 failures. `physics.test.js` crashed in that run, then passed 14/14 in 4 separate reruns.
   - **All 455 tests pass, 0 failures.** The crash is an intermittent Node v24.20.0 V8 bug. Run the tests file by file on this PC.
   - `npm run build` succeeds: `build/AlpineWorld.html` is 9,963,321 bytes, with 14 assets and 1245 KB of game code.

5. **Blender 5.3 is installed.** Headless check of `SM_Suncrest.fbx` (scratchpad script, import only): mesh `Vento_Suncrest`, 32640 polygons, 33693 vertices, dimensions 1020.0 × 63.78 × 228.35 m. Bounds X 0 → 1020 m, Z +0.03 → -228.32 m (the lowest edge vertex). This matches the kit's fbx.py assertion (X 1020 m, 32640 polygons).
6. **`Tools/import_suncrest.py` written, NOT run yet.** It needs UE 5.9. It does the following:
   - Imports the FBX with the legacy FBX importer (Interchange off): scale 1, no materials, no auto collision.
   - Sets complex-as-simple collision and asserts the X extent is 102000 ±10 cm.
   - Places `Suncrest_Strip` with M_Snow in L_Suncrest and spawns 15 gates as 30 cylinder poles from Gates.csv.

## In progress / not done
- **UE 5.9.0** is offered in the Epic Launcher (Unreal Engine → Install, default location `C:\Users\Max\Epic Games`). Only UE 5.4.4 (36 GB) is installed, which is too old for this 5.9 project. The launcher shows sizes only after the licence is accepted; Max must review and accept it. Nothing is downloading.
- **UE 5.9 install (Max).** After that: open `AlpineWorld.uproject` and confirm the message log shows 0 errors. In `L_Suncrest`, run `stat unit` and `stat fps` and take a screenshot.
- **FBX import:** import `SM_Suncrest.fbx` (scale 1, no auto collision, no auto materials) into `/Game/AlpineWorld/Mountains/Vento/Suncrest`.
  - Check: X extent ≈ 102000 cm, end height ≈ -22828 cm, Collision = complex as simple.
  - Spawn the 15 gates from `Gates.csv` (X downhill, Y = web lateral, Blender Y negated).
  - Read the kit's START-HERE.md step 4 and `Tools/SUNCREST-NEXT-STEPS.md` section B.
- **Blender:** when installed, check the FBX first with the kit's `fbx.py` logic. Re-importing must give X dimension 1020 m and 32640 polygons. Run Blender headless in a fresh working directory.
- **Art target** (Codex "TARGET PREVIEW" concept art): not started. Ask Max before any CC0 texture downloads and tell him the sizes.
- **Web branch:** commit `bcfb7ec` is not pushed. Ask Max.

## Exact next step
When `C:\Program Files\Epic Games\UE_5.9` exists:
1. Open `C:\AlpineWorld\Unreal\AlpineWorld.uproject` in UE 5.9.
2. Confirm 0 errors and that Lumen/VSM are active (`r.DynamicGlobalIlluminationMethod` = 1, `r.Shadow.Virtual.Enable` = 1).
3. Measure `stat unit` in `L_Suncrest` and take a screenshot.
4. Then run headless, in order: `UnrealEditor-Cmd.exe C:\AlpineWorld\Unreal\AlpineWorld.uproject -run=pythonscript -script=C:\AlpineWorld\Unreal\Tools\setup_suncrest.py -unattended`, then the same with `import_suncrest.py`. Look for `SUNCREST_IMPORT_OK gates=15 poles=30` and `SUNCREST_FBX extentX=102000`. Fix the script if a 5.9 Python API name differs.

## Story facts (do not change)
45 runs; resort IDs vento/arolla/kestrel/asahi/lumiere/boreal/tasman/cairn/condor. Suncrest (Vento): 1045 m shown, 1059.61346 m surface, 228.28046 m drop, 15 gates. Fall Line: 49 entries / 523 dialogue lines. Dad Ivo Rainer, Mum Giulia Demetz, Coach Lena Brandt, Olympic mountain Lumière, run Aiguille.
