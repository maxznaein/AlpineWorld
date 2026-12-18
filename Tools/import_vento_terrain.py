"""Imports SourceArt/Vento/SM_VentoTerrain.fbx (built by make_vento_terrain.py in Blender) and places it in L_Suncrest.
Run setup_suncrest.py and import_suncrest.py first, then headless:
UnrealEditor-Cmd.exe AlpineWorld.uproject -run=pythonscript -script=Tools/import_vento_terrain.py -unattended
Safe to re-run: the mesh, the material and the actor are replaced."""
import os, unreal

ROOT = '/Game/AlpineWorld'
VENTO = ROOT + '/Mountains/Vento'
MAP = VENTO + '/Suncrest/L_Suncrest'
FBX = os.path.normpath(os.path.join(unreal.Paths.project_dir(), 'SourceArt', 'Vento', 'SM_VentoTerrain.fbx'))
EXPECTED_TRIS = 74400
eal = unreal.EditorAssetLibrary
mel = unreal.MaterialEditingLibrary
les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
tools = unreal.AssetToolsHelpers.get_asset_tools()

# Legacy FBX path so the FbxImportUI options below apply (Interchange ignores them).
unreal.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')
ui = unreal.FbxImportUI()
for k, v in (('import_mesh', True), ('import_materials', False), ('import_textures', False), ('import_as_skeletal', False)):
    ui.set_editor_property(k, v)
sm = ui.static_mesh_import_data
for k, v in (('import_uniform_scale', 1.0), ('convert_scene', True), ('convert_scene_unit', True),
             ('auto_generate_collision', False), ('combine_meshes', True), ('generate_lightmap_u_vs', False),
             ('vertex_color_import_option', unreal.VertexColorImportOption.REPLACE),
             ('normal_import_method', unreal.FBXNormalImportMethod.FBXNIM_COMPUTE_NORMALS)):
    sm.set_editor_property(k, v)
task = unreal.AssetImportTask()
for k, v in (('filename', FBX), ('destination_path', VENTO), ('destination_name', 'SM_VentoTerrain'),
             ('replace_existing', True), ('automated', True), ('save', True), ('options', ui)):
    task.set_editor_property(k, v)
tools.import_asset_tasks([task])

mesh = unreal.load_asset(VENTO + '/SM_VentoTerrain')
assert mesh, 'SM_VentoTerrain import failed'
mesh.get_editor_property('body_setup').set_editor_property('collision_trace_flag', unreal.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE)
eal.save_asset(VENTO + '/SM_VentoTerrain')
box = mesh.get_bounding_box()
tris = mesh.get_num_triangles(0)
unreal.log('VENTO_TERRAIN_UE min=(%.0f, %.0f, %.0f) max=(%.0f, %.0f, %.0f) tris=%d' % (
    box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z, tris))
assert tris == EXPECTED_TRIS, '%d triangles, expected %d' % (tris, EXPECTED_TRIS)
assert abs(box.min.x + 40000) < 10 and abs(box.max.x - 150000) < 10, 'X range is not -40000..150000 cm'

# The terrain must surround the strip and sit just under its edge.
strip = unreal.load_asset(VENTO + '/Suncrest/SM_Suncrest')
assert strip, 'SM_Suncrest missing; run import_suncrest.py first'
sb = strip.get_bounding_box()
assert box.min.x < sb.min.x and box.max.x > sb.max.x and box.min.y < sb.min.y and box.max.y > sb.max.y, 'terrain does not surround the strip'
assert box.min.z < sb.min.z and box.max.z > sb.max.z, 'terrain height range does not cover the strip'

# M_VentoTerrain: flat colours blended by the vertex colour mask (R rock, G tree zone). Textures come in a later step.
MAT = ROOT + '/Materials/M_VentoTerrain'
if eal.does_asset_exist(MAT):
    mat = unreal.load_asset(MAT)
    mel.delete_all_material_expressions(mat)
else:
    mat = tools.create_asset('M_VentoTerrain', ROOT + '/Materials', unreal.Material, unreal.MaterialFactoryNew())


def colour(rgb, y):
    node = mel.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -700, y)
    node.set_editor_property('constant', unreal.LinearColor(rgb[0], rgb[1], rgb[2], 1))
    return node


def scalar(value, y):
    node = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -700, y)
    node.set_editor_property('r', value)
    return node


def blend(a, b, mask_node, channel, x, y):
    node = mel.create_material_expression(mat, unreal.MaterialExpressionLinearInterpolate, x, y)
    assert mel.connect_material_expressions(a, '', node, 'A')
    assert mel.connect_material_expressions(b, '', node, 'B')
    assert mel.connect_material_expressions(mask_node, channel, node, 'Alpha')
    return node


vc = mel.create_material_expression(mat, unreal.MaterialExpressionVertexColor, -700, -200)
snow_or_trees = blend(colour((0.86, 0.90, 0.95), 0), colour((0.30, 0.38, 0.33), 150), vc, 'G', -400, 0)
base = blend(snow_or_trees, colour((0.55, 0.50, 0.44), 300), vc, 'R', -200, 100)   # pale dolomite
rough = blend(scalar(0.55, 450), scalar(0.85, 550), vc, 'R', -200, 450)
assert mel.connect_material_property(base, '', unreal.MaterialProperty.MP_BASE_COLOR)
assert mel.connect_material_property(rough, '', unreal.MaterialProperty.MP_ROUGHNESS)
try:
    mel.recompile_material(mat)
except RuntimeError as err:
    # UE 5.9 headless commandlets have no renderer; the editor compiles the material when it next opens.
    unreal.log_warning('VENTO_TERRAIN material saved uncompiled: %s' % str(err)[:120])
eal.save_asset(MAT)

assert les.load_level(MAP), 'load L_Suncrest failed; run setup_suncrest.py first'
for a in eas.get_all_level_actors():
    if a.get_actor_label() == 'Vento_Terrain':
        eas.destroy_actor(a)
actor = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, 0))
assert actor, 'spawn failed'
actor.static_mesh_component.set_static_mesh(mesh)
actor.static_mesh_component.set_material(0, mat)
actor.set_actor_label('Vento_Terrain')
assert les.save_current_level(), 'save failed'
labels = [a.get_actor_label() for a in eas.get_all_level_actors()]
unreal.log('VENTO_TERRAIN_OK actors=%d strip=%s terrain=%s gates=%d' % (
    len(labels), 'Suncrest_Strip' in labels, 'Vento_Terrain' in labels, sum(1 for n in labels if n.startswith('Gate_'))))
