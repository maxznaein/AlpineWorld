Vento station task: state at pause (before the BIOS update reboot)

Script: C:\AlpineWorld\Unreal\Tools\make_vento_station.py (saved; syntax OK; its latest edits have NOT been rendered yet)
Run (pinned): cmd /c start "" /affinity FFFF /wait /b blender.exe -b --factory-startup --python <script> -- C:\AlpineWorld\Unreal\SourceArt\Vento\Station [final] [norender]  > station_run\runNN.log 2>&1
Blender runs so far: 7 (runs 1, 2 and 4 failed on Python errors, since fixed; no crashes). Iteration render: 960x540, Cycles CPU, 40 spp, 16-32 s.
Outputs: Station\*.fbx (+ _LOD1), vento_station_hero.png and vento_station_side_by_side.png (from run 7). Previous heroes: hero_run03/05/06/07.png here.

Unrendered edits (next run checks them): tree clear zone shrunk so the left slope gets trees; new ridged-spire Dolomite tower_h;
AgX Punchy; sun 5.8; HDRI 0.75; mannequin heads covered; rock tint paler.

Next steps:
1. Run 8 at low resolution, compare with the target (left slope trees, mountain spires and snow, contrast).
2. Then: mannequins (most crude), glass-wing interior warmth, turnstiles reading dark, bullwheel shape (target: long grey beam).
3. Final: run with the 'final' argument (1920x1080, 160 spp) once, then report.
LOD1 = Decimate 0.5. The coordinator's separate LOD1 spec was never received; this is an assumption.
