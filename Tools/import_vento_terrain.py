"""Imports the Vento mountain built in Blender and places it in L_Suncrest:
- SM_VentoMountain.fbx (make_vento_mountain.py): one continuous mesh, the game's heightmap on and beside the piste
  blended into a designed mountainside, with flat pads for the stations. It replaces the older heightfield + ring
  pair (make_suncrest_heightfield.py, make_vento_terrain.py), whose actors this script removes.
Run setup_suncrest.py and import_suncrest.py first, then headless:
UnrealEditor-Cmd.exe AlpineWorld.uproject -run=pythonscript -script=Tools/import_vento_terrain.py -unattended
Safe to re-run: meshes, material and actors are replaced."""
import os, unreal

ROOT = '/Game/AlpineWorld'
VENTO = ROOT + '/Mountains/Vento'
MAP = VENTO + '/Suncrest/L_Suncrest'
SRC = os.path.normpath(os.path.join(unreal.Paths.project_dir(), 'SourceArt', 'Vento'))
# The heightfield matches the strip to about 1 cm and rises up to 7 cm above its edge lip, so both terrain
# meshes are placed this far down: the strip (SM_Suncrest) stays the surface that is ridden and seen.
TERRAIN_DROP_CM = 10.0
MOUNTAIN_TRIS = 844440                        # make_vento_mountain.py: 422,220 quads
MOUNTAIN_X = (-60000.0, 170000.0)
# SM_VentoMountain (make_vento_mountain.py) is one continuous mesh that replaces the heightfield + ring pair.
MESHES = (('SM_VentoMountain', 'Vento_Mountain'),)
OLD_LABELS = ('Suncrest_Heightfield', 'Vento_Terrain')
eal = unreal.EditorAssetLibrary
mel = unreal.MaterialEditingLibrary
les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
tools = unreal.AssetToolsHelpers.get_asset_tools()

# Legacy FBX path so the FbxImportUI options below apply (Interchange ignores them).
unreal.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')


def import_mesh(name):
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
    for k, v in (('filename', os.path.join(SRC, name + '.fbx')), ('destination_path', VENTO), ('destination_name', name),
                 ('replace_existing', True), ('automated', True), ('save', False), ('options', ui)):
        task.set_editor_property(k, v)
    tools.import_asset_tasks([task])
    mesh = unreal.load_asset(VENTO + '/' + name)
    assert mesh, name + ' import failed'
    # Saving waited on the async distance-field build of this 844k-triangle mesh, and the PC reset twice there.
    # No distance field for the terrain (scale 0 skips it); the strip and props keep theirs.
    # The subsystem is None in a commandlet (its module is not loaded); the older library does the same job.
    sme = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem) or unreal.EditorStaticMeshLibrary
    bs =sme.get_lod_build_settings(mesh, 0)
    for k, v in (('distance_field_resolution_scale', 0.0), ('generate_distance_field_as_if_two_sided', False),
                 ('build_reversed_index_buffer', False)):
        bs.set_editor_property(k, v)
    sme.set_lod_build_settings(mesh, 0, bs)
    mesh.get_editor_property('body_setup').set_editor_property('collision_trace_flag', unreal.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE)
    eal.save_asset(VENTO + '/' + name)
    box = mesh.get_bounding_box()
    unreal.log('VENTO_MESH %s min=(%.0f, %.0f, %.0f) max=(%.0f, %.0f, %.0f) tris=%d' % (
        name, box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z, mesh.get_num_triangles(0)))
    return mesh, box


meshes = {name: import_mesh(name) for name, _ in MESHES}
mountain, hb = meshes['SM_VentoMountain']
assert mountain.get_num_triangles(0) == MOUNTAIN_TRIS, 'mountain has %d triangles' % mountain.get_num_triangles(0)
assert abs(hb.min.x - MOUNTAIN_X[0]) < 1 and abs(hb.max.x - MOUNTAIN_X[1]) < 1, 'mountain X range is wrong'

strip = unreal.load_asset(VENTO + '/Suncrest/SM_Suncrest')
assert strip, 'SM_Suncrest missing; run import_suncrest.py first'
sb = strip.get_bounding_box()
assert hb.min.x < sb.min.x and hb.max.x > sb.max.x and hb.min.y < sb.min.y and hb.max.y > sb.max.y, 'mountain does not contain the strip'

# M_VentoTerrain: flat colours blended by the vertex colour mask (R rock, G tree zone, B groomed piste).
# Textures come in a later step.
MAT = ROOT + '/Materials/M_VentoTerrain'
if eal.does_asset_exist(MAT):
    mat = unreal.load_asset(MAT)
    mel.delete_all_material_expressions(mat)
else:
    mat = tools.create_asset('M_VentoTerrain', ROOT + '/Materials', unreal.Material, unreal.MaterialFactoryNew())


def colour(rgb, y):
    node = mel.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -900, y)
    node.set_editor_property('constant', unreal.LinearColor(rgb[0], rgb[1], rgb[2], 1))
    return node


def scalar(value, y):
    node = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -900, y)
    node.set_editor_property('r', value)
    return node


def blend(a, b, mask_node, channel, x, y):
    node = mel.create_material_expression(mat, unreal.MaterialExpressionLinearInterpolate, x, y)
    assert mel.connect_material_expressions(a, '', node, 'A')
    assert mel.connect_material_expressions(b, '', node, 'B')
    assert mel.connect_material_expressions(mask_node, channel, node, 'Alpha')
    return node


vc = mel.create_material_expression(mat, unreal.MaterialExpressionVertexColor, -900, -200)
snow = blend(colour((0.86, 0.90, 0.95), 0), colour((0.90, 0.93, 0.97), 100), vc, 'B', -650, 0)      # groomed is a touch brighter
snow_or_trees = blend(snow, colour((0.30, 0.38, 0.33), 200), vc, 'G', -450, 50)
base = blend(snow_or_trees, colour((0.55, 0.50, 0.44), 300), vc, 'R', -250, 100)                    # pale dolomite
rough_snow = blend(scalar(0.55, 450), scalar(0.72, 520), vc, 'B', -650, 450)                         # Surface.csv: Groomed 0.72
rough = blend(rough_snow, scalar(0.85, 600), vc, 'R', -250, 500)
assert mel.connect_material_property(base, '', unreal.MaterialProperty.MP_BASE_COLOR)
assert mel.connect_material_property(rough, '', unreal.MaterialProperty.MP_ROUGHNESS)
try:
    mel.recompile_material(mat)
except RuntimeError as err:
    # UE 5.9 headless commandlets have no renderer; the editor compiles the material when it next opens.
    unreal.log_warning('VENTO_TERRAIN material saved uncompiled: %s' % str(err)[:120])
eal.save_asset(MAT)

assert les.load_level(MAP), 'load L_Suncrest failed; run setup_suncrest.py first'
labels_to_replace = {label for _, label in MESHES} | set(OLD_LABELS)
for a in eas.get_all_level_actors():
    if a.get_actor_label() in labels_to_replace:
        eas.destroy_actor(a)
for name, label in MESHES:
    actor = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, -TERRAIN_DROP_CM))
    assert actor, 'spawn failed for ' + label
    actor.static_mesh_component.set_static_mesh(meshes[name][0])
    actor.static_mesh_component.set_material(0, mat)
    actor.set_actor_label(label)
assert les.save_current_level(), 'save failed'
labels = [a.get_actor_label() for a in eas.get_all_level_actors()]
unreal.log('VENTO_TERRAIN_OK actors=%d strip=%s mountain=%s old_terrain_left=%s gates=%d drop_cm=%.0f' % (
    len(labels), 'Suncrest_Strip' in labels, 'Vento_Mountain' in labels, any(l in labels for l in OLD_LABELS),
    sum(1 for n in labels if n.startswith('Gate_')), TERRAIN_DROP_CM))
