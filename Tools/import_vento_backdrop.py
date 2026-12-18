"""Imports SM_VentoBackdrop.fbx (make_vento_mountain_v2.py: a far ring of ridges and massifs from the main mesh edge to
9 km, same Mask colour / World10m UV conventions) and places it in L_Suncrest as actor Vento_Backdrop with
M_VentoTerrain, 10 cm down like Vento_Mountain. Scenery only: no collision, no distance field.
Run after import_vento_terrain.py (and import_vento_scanned.py, which rebuilds M_VentoTerrain), headless:
UnrealEditor-Cmd.exe AlpineWorld.uproject -run=pythonscript -script=Tools/import_vento_backdrop.py -unattended
Safe to re-run."""
import os, unreal

ROOT = '/Game/AlpineWorld'
VENTO = ROOT + '/Mountains/Vento'
MAP = VENTO + '/Suncrest/L_Suncrest'
NAME, LABEL = 'SM_VentoBackdrop', 'Vento_Backdrop'
SRC = os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()), 'SourceArt', 'Vento', NAME + '.fbx')
DROP_CM = 10.0
eal = unreal.EditorAssetLibrary
les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
unreal.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')

ui = unreal.FbxImportUI()
for k, v in (('import_mesh', True), ('import_materials', False), ('import_textures', False), ('import_as_skeletal', False)):
    ui.set_editor_property(k, v)
for k, v in (('import_uniform_scale', 1.0), ('convert_scene', True), ('convert_scene_unit', True),
             ('auto_generate_collision', False), ('combine_meshes', True), ('generate_lightmap_u_vs', False),
             ('vertex_color_import_option', unreal.VertexColorImportOption.REPLACE),
             ('normal_import_method', unreal.FBXNormalImportMethod.FBXNIM_COMPUTE_NORMALS)):
    ui.static_mesh_import_data.set_editor_property(k, v)
task = unreal.AssetImportTask()
for k, v in (('filename', SRC), ('destination_path', VENTO), ('destination_name', NAME), ('replace_existing', True),
             ('automated', True), ('save', False), ('options', ui)):
    task.set_editor_property(k, v)
unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
mesh = unreal.load_asset(VENTO + '/' + NAME)
assert mesh, NAME + ' import failed'
sme = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem) or unreal.EditorStaticMeshLibrary
bs = sme.get_lod_build_settings(mesh, 0)
bs.set_editor_property('distance_field_resolution_scale', 0.0)
sme.set_lod_build_settings(mesh, 0, bs)
eal.save_asset(VENTO + '/' + NAME)
box = mesh.get_bounding_box()

mat = unreal.load_asset(ROOT + '/Materials/M_VentoTerrain')
assert mat, 'M_VentoTerrain missing'
assert les.load_level(MAP), 'load L_Suncrest failed'
for a in eas.get_all_level_actors():
    if a.get_actor_label() == LABEL:
        eas.destroy_actor(a)
actor = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, -DROP_CM))
actor.static_mesh_component.set_static_mesh(mesh)
actor.static_mesh_component.set_material(0, mat)
actor.static_mesh_component.set_collision_enabled(unreal.CollisionEnabled.NO_COLLISION)
actor.static_mesh_component.set_editor_property('cast_shadow', True)
actor.set_actor_label(LABEL)
assert les.save_current_level(), 'save failed'
unreal.log('VENTO_BACKDROP_OK tris=%d min=(%.0f, %.0f, %.0f) max=(%.0f, %.0f, %.0f) actor=%s' % (
    mesh.get_num_triangles(0), box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z, LABEL))
