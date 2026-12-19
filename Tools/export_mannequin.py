"""Exports Unreal's free UE5 mannequin (SKM_Manny_Simple + its SK_Mannequin skeleton) to FBX so Blender can
dress it (make_vento_skier.py). Runs in a throw-away scratch project that holds a copy of the engine's template
mannequin folder, so AlpineWorld's own Content is never touched.

Run headless (only when no other UnrealEditor process is running), pinned to P-cores:
  cmd /c start "" /affinity FFFF /wait /b "<UE>/Engine/Binaries/Win64/UnrealEditor-Cmd.exe" <scratch>/MannExport.uproject
      -run=pythonscript -script=C:/AlpineWorld/Unreal/Tools/export_mannequin.py -unattended -nosplash -nullrhi
Output: C:/AlpineWorld/Unreal/SourceArt/Vento/Skier/Source/SKM_Manny_Simple.fbx (+ MM_Idle.fbx for reference).
Logs VENTO_MANNY_EXPORT_OK on success."""
import os
import unreal

OUT_DIR = 'C:/AlpineWorld/Unreal/SourceArt/Vento/Skier/Source'
ASSETS = {
    '/Game/Characters/Mannequins/Meshes/SKM_Manny_Simple': 'SKM_Manny_Simple.fbx',
    '/Game/Characters/Mannequins/Anims/Unarmed/MM_Idle': 'MM_Idle.fbx',
}


def export(asset_path, file_name):
    obj = unreal.load_asset(asset_path)
    if obj is None:
        unreal.log_error('VENTO_MANNY_EXPORT missing asset ' + asset_path)
        return False
    task = unreal.AssetExportTask()
    task.object = obj
    task.filename = os.path.join(OUT_DIR, file_name).replace('\\', '/')
    task.automated = True
    task.prompt = False
    task.replace_identical = True
    opt = unreal.FbxExportOption()
    opt.collision = False
    opt.level_of_detail = False
    opt.export_morph_targets = False
    opt.export_preview_mesh = False
    task.options = opt
    ok = unreal.Exporter.run_asset_export_task(task)
    unreal.log('VENTO_MANNY_EXPORT {} -> {} ok={}'.format(asset_path, task.filename, ok))
    return ok and os.path.exists(task.filename)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    results = [export(path, name) for path, name in ASSETS.items()]
    if results[0]:
        unreal.log('VENTO_MANNY_EXPORT_OK')
    else:
        unreal.log_error('VENTO_MANNY_EXPORT_FAILED')


main()
