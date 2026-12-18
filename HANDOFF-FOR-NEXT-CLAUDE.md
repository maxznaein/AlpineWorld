# AlpineWorld — paste this into the next Claude Code session

You are continuing Max's AlpineWorld ski game on his Windows laptop. Implement, don't just plan. Report only verified facts. No spending, accounts or downloads >1 GB without sizes and Max's OK. Never push or send without Max's OK.

## Goal
Bring the game toward the Codex "TARGET PREVIEW · NOT A SCREENSHOT" images (Codex app chat "Continue AlpineWorld Unreal Build", Jobs 12–20). They are AI concept art, so after every visual step take a real screenshot and compare it side by side. Main target is Unreal; the web game continues in parallel. Later: lower-quality profiles for phone, iPad and VR.

## Machine (verified 18 Dec 2026)
Ryzen 5 4500U 6C/6T, 31.3 GiB RAM, AMD Radeon integrated with 512 MiB VRAM, C: about 28 GiB free before the project.
UE 5.9.0 at C:\Users\Maxna\Epic Games\UE_5.9. Blender 5.3. VS Build Tools 2022 + 2026 (VCTools only). git 2.56 + git-lfs 3.8.1. Node 26 (project docs ask for 24). Python 3.13 with numpy and Pillow.
Max also has a 4070 Ti Super PC, which is better for Lumen/Nanite and the photoreal target.

## Unreal: C:\Users\Maxna\AlpineWorldUnreal\AlpineWorld\AlpineWorld.uproject (git, main, no remote)
- 17fddb9 foundation: Blank BP, no starter content, ray tracing off, Desktop/Scalable, laptop profile in Config/DefaultEngine.ini (shadows low, textures medium, 75% res, 60 fps cap, Lumen and VSM off).
- b588c4d Suncrest shell: /Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest (sun, sky atmosphere, sky light, height fog, PlayerStart), M_Snow, empty WBP_RunHUD. Built by Tools/setup_suncrest.py.
  Run headless with: UnrealEditor-Cmd.exe <uproject> -run=pythonscript -script=<py> -AllowCommandletRendering -unattended
- Next steps: Tools/SUNCREST-NEXT-STEPS.md (heightmap landscape + SM_Suncrest.fbx import, 102000 cm check, complex collision, 15 gates).
- Terrain data verified: C:\Users\Maxna\AlpineWorldUnreal\Kit\UE5-Kit-Snow06 (verify.py: 1021 centreline points, max error 0.0255 m; end 1020 m downhill, -228.27 m).

## Web: C:\Users\Maxna\AlpineWorldWeb\AlpineWorld-Web (git, main)
- df9c68c Snow-Final 2.9.0 → cd15d54 Snow-06 (crowd rig, save export, snow audio, UE5-Kit) → aa9d2c4 2.10.0 (height fog, per-resort gondola liveries). npm test: 451/451 pass. Build: Source/build/AlpineWorld.html.
- Zip: C:\Users\Maxna\AlpineWorldWeb\AlpineWorld-Snow-2.10.0-on06.zip
- The same three commits sit on top of GitHub's claude/mountain-detail (8b4af9d) in the worktree C:\Users\Maxna\AlpineWorldWeb\gh-branch, branch claude-code/snow06-2.10. NOT pushed; ask Max first. Remote: https://github.com/maxznaein/AlpineWorld (main = uploaded zips only).
- Snow-05 ⊂ Snow-06. Snow-Final lacks the crowd rig. Use 06 as the base.

## Waiting on Max
- Snow-Job18.zip (13.98 MB) and AlpineWorld-Kit.zip (4.39 MB): Codex app → chat "Continue AlpineWorld Unreal Build" → Main deliverables. Max downloads them to Downloads.
  Then: unzip Job18 to its own folder, diff it against the web repo (both branch from 2.9.0), merge as its own commit, run npm test (~13 min).
  Extract the Kit to AlpineWorldUnreal\Kit\AlpineWorld-Kit, import SM_Suncrest.fbx (scale 1) into the Suncrest folder, check about 102000 cm in X, complex-as-simple collision, Gates.csv = 15 gates.

## Story facts (do not change)
45 runs; resort IDs vento/arolla/kestrel/asahi/lumiere/boreal/tasman/cairn/condor. Suncrest (Vento): 1045 m shown, 1059.61346 m surface, 228.28046 m drop, 15 gates. Fall Line: 49 entries / 523 dialogue lines. Dad Ivo Rainer, Mum Giulia Demetz, Coach Lena Brandt, Olympic mountain Lumière, run Aiguille.
