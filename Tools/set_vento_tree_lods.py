"""Gives the four Vento trees a LOD 1 (the forest is ~23,600 instances).
First choice: the hand-made card LOD from SourceArt/Vento/Props/<tree>_LOD1.fbx via import_lod, in a fresh process.
Fallback per tree: an automatic reduction LOD 1 at 25 % of the triangles.
Run after import_vento_props.py and import_vento_scanned.py, headless:
UnrealEditor-Cmd.exe AlpineWorld.uproject -run=pythonscript -script=Tools/set_vento_tree_lods.py -unattended
Safe to re-run (LODs above 0 are rebuilt)."""
import os, unreal

PROPS = '/Game/AlpineWorld/Props/Vento/'
SRC = os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()), 'SourceArt', 'Vento', 'Props')
TREES = ('SM_Conifer_A', 'SM_Conifer_B', 'SM_Conifer_C', 'SM_Larch_A')
LOD1_SCREEN_SIZE = 0.12
REDUCED_PERCENT = 0.25
eal = unreal.EditorAssetLibrary
sml = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem) or unreal.EditorStaticMeshLibrary
unreal.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')


def reduce(mesh):
    opts = unreal.EditorScriptingMeshReductionOptions()
    opts.set_editor_property('auto_compute_lod_screen_size', False)
    opts.set_editor_property('reduction_settings', [
        unreal.EditorScriptingMeshReductionSettings(1.0, 1.0),
        unreal.EditorScriptingMeshReductionSettings(REDUCED_PERCENT, LOD1_SCREEN_SIZE)])
    return sml.set_lods(mesh, opts)


results = []
for name in TREES:
    mesh = unreal.load_asset(PROPS + name)
    assert mesh, name + ' missing'
    if mesh.get_num_lods() > 1:
        sml.remove_lods(mesh)
    method = 'import_lod'
    try:
        index = sml.import_lod(mesh, 1, os.path.join(SRC, name + '_LOD1.fbx'))
    except Exception as err:
        unreal.log_warning('VENTO_TREE_LOD %s import_lod raised %s' % (name, str(err)[:160]))
        index = -1
    if index != 1 or mesh.get_num_lods() < 2:
        method = 'reduction'
        reduce(mesh)
    lods = mesh.get_num_lods()
    if lods > 1:
        try:
            sml.set_lod_screen_sizes(mesh, [1.0, LOD1_SCREEN_SIZE])
        except Exception:
            pass
    eal.save_asset(PROPS + name)
    results.append('%s=%s:lods=%d:tris=%s' % (name, method, lods, '/'.join(str(mesh.get_num_triangles(i)) for i in range(lods))))
    unreal.log('VENTO_TREE_LOD ' + results[-1])
unreal.log('VENTO_TREE_LODS_OK ' + ' '.join(results))
