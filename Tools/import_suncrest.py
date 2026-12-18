"""Imports the Kit's SM_Suncrest.fbx and the 15 gates into L_Suncrest. Run setup_suncrest.py first, then headless:
UnrealEditor-Cmd.exe AlpineWorld.uproject -run=pythonscript -script=Tools/import_suncrest.py -unattended
Expects the Kit at ../Kit/AlpineWorld-Kit next to the project. Safe to re-run: strip and gates are replaced."""
import csv, os, unreal

ROOT = '/Game/AlpineWorld'
SUN = ROOT + '/Mountains/Vento/Suncrest'
MAP = SUN + '/L_Suncrest'
KIT = os.path.normpath(os.path.join(unreal.Paths.project_dir(), '..', 'Kit', 'AlpineWorld-Kit'))
eal = unreal.EditorAssetLibrary
les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)

# Legacy FBX path so the FbxImportUI options below apply (Interchange ignores them).
unreal.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')
ui = unreal.FbxImportUI()
ui.set_editor_property('import_mesh', True)
ui.set_editor_property('import_materials', False)
ui.set_editor_property('import_textures', False)
ui.set_editor_property('import_as_skeletal', False)
sm = ui.static_mesh_import_data
sm.set_editor_property('import_uniform_scale', 1.0)
sm.set_editor_property('convert_scene', True)
sm.set_editor_property('convert_scene_unit', True)
sm.set_editor_property('auto_generate_collision', False)
sm.set_editor_property('combine_meshes', True)
task = unreal.AssetImportTask()
for k, v in (('filename', os.path.join(KIT, 'SM_Suncrest.fbx')), ('destination_path', SUN), ('destination_name', 'SM_Suncrest'),
             ('replace_existing', True), ('automated', True), ('save', True), ('options', ui)):
    task.set_editor_property(k, v)
unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])

mesh = unreal.load_asset(SUN + '/SM_Suncrest')
assert mesh, 'SM_Suncrest import failed'
mesh.get_editor_property('body_setup').set_editor_property('collision_trace_flag', unreal.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE)
eal.save_asset(SUN + '/SM_Suncrest')
box = mesh.get_bounding_box()
ext = box.max.x - box.min.x
unreal.log('SUNCREST_FBX extentX=%.1f min=%s max=%s tris=%d' % (ext, box.min, box.max, mesh.get_num_triangles(0)))
assert abs(ext - 102000) < 10, 'X extent %.1f cm, expected 102000' % ext  # never rescale the course

assert les.load_level(MAP), 'load L_Suncrest failed; run setup_suncrest.py first'
for a in eas.get_all_level_actors():
    if a.get_actor_label() == 'Suncrest_Strip' or a.get_actor_label().startswith('Gate_'):
        eas.destroy_actor(a)

def spawn_mesh(static_mesh, loc, label):
    # UE 5.9: spawn_actor_from_object returns None in a commandlet, so spawn the class and assign the mesh.
    a = eas.spawn_actor_from_class(unreal.StaticMeshActor, loc)
    assert a, 'spawn failed for ' + label
    a.static_mesh_component.set_static_mesh(static_mesh)
    a.set_actor_label(label)
    return a

strip = spawn_mesh(mesh, unreal.Vector(0, 0, 0), 'Suncrest_Strip')
snow = unreal.load_asset(ROOT + '/Materials/M_Snow')
strip.static_mesh_component.set_material(0, snow)

pole = unreal.load_asset('/Engine/BasicShapes/Cylinder')  # 100 cm wide, 100 cm tall, pivot at centre
with open(os.path.join(KIT, 'Gates.csv'), encoding='utf8') as f:
    gates = list(csv.DictReader(f))
assert len(gates) == 15, '%d gates' % len(gates)
for g in gates:
    x, y, z, half = (float(g[k]) for k in ('X', 'Y', 'Z', 'HalfWidth'))
    for side, dy in (('L', -half), ('R', half)):
        p = spawn_mesh(pole, unreal.Vector(x, y + dy, z + 90), 'Gate_%s_%s' % (g['Name'], side))
        p.set_actor_scale3d(unreal.Vector(0.05, 0.05, 1.8))

assert les.save_current_level(), 'save failed'
n = sum(1 for a in eas.get_all_level_actors() if a.get_actor_label().startswith('Gate_'))
unreal.log('SUNCREST_IMPORT_OK gates=%d poles=%d' % (len(gates), n))
