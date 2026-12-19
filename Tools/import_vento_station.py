"""Imports every FBX in SourceArt/Vento/Props (made by make_vento_props.py) as static meshes under
/Game/AlpineWorld/Props/Vento, makes one simple material per material slot name under
/Game/AlpineWorld/Materials/Vento, and assigns them by slot name. Placement on the mountain is a later step.
Run headless:
UnrealEditor-Cmd.exe AlpineWorld.uproject -run=pythonscript -script=Tools/import_vento_props.py -unattended
Safe to re-run: meshes and materials are replaced."""
import os, unreal

SRC = os.path.normpath(os.path.join(unreal.Paths.project_dir(), 'SourceArt', 'Vento', 'Station'))
MESH_DIR = '/Game/AlpineWorld/Props/Station'
MAT_DIR = '/Game/AlpineWorld/Materials/Vento'
# Flat base colour, roughness, metallic per slot. Textures come later; these only make the props read.
SLOTS = {
    'M_Bark': ((0.16, 0.10, 0.06), 0.9, 0.0),
    'M_Needles': ((0.05, 0.12, 0.07), 0.85, 0.0),
    'M_LarchNeedles': ((0.70, 0.40, 0.08), 0.8, 0.0),
    'M_Snow': ((0.88, 0.91, 0.95), 0.6, 0.0),
    'M_Copper': ((0.80, 0.42, 0.25), 0.35, 1.0),
    'M_Stone': ((0.50, 0.47, 0.42), 0.9, 0.0),
    'M_Glass': ((0.10, 0.13, 0.16), 0.08, 0.0),
    'M_Steel': ((0.62, 0.63, 0.65), 0.35, 1.0),
    'M_RedPaint': ((0.60, 0.04, 0.04), 0.35, 0.0),
    'M_Timber': ((0.55, 0.36, 0.18), 0.7, 0.0),
    'M_Net': ((0.90, 0.35, 0.05), 0.7, 0.0),
    'M_Rubber': ((0.03, 0.03, 0.03), 0.9, 0.0),
}
eal = unreal.EditorAssetLibrary
mel = unreal.MaterialEditingLibrary
tools = unreal.AssetToolsHelpers.get_asset_tools()
unreal.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')


def make_material(name, rgb, rough, metal):
    path = MAT_DIR + '/' + name
    if eal.does_asset_exist(path):
        mat = unreal.load_asset(path)
        mel.delete_all_material_expressions(mat)
    else:
        mat = tools.create_asset(name, MAT_DIR, unreal.Material, unreal.MaterialFactoryNew())
    for value, prop, y in ((rgb, unreal.MaterialProperty.MP_BASE_COLOR, 0),
                           (rough, unreal.MaterialProperty.MP_ROUGHNESS, 150),
                           (metal, unreal.MaterialProperty.MP_METALLIC, 300)):
        if isinstance(value, tuple):
            node = mel.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -400, y)
            node.set_editor_property('constant', unreal.LinearColor(value[0], value[1], value[2], 1))
        else:
            node = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -400, y)
            node.set_editor_property('r', value)
        assert mel.connect_material_property(node, '', prop)
    try:
        mel.recompile_material(mat)
    except RuntimeError:
        pass  # UE 5.9 commandlets have no renderer; the editor compiles it on next open.
    eal.save_asset(path)
    return mat


def import_fbx(path, name):
    ui = unreal.FbxImportUI()
    for k, v in (('import_mesh', True), ('import_materials', False), ('import_textures', False), ('import_as_skeletal', False)):
        ui.set_editor_property(k, v)
    sm = ui.static_mesh_import_data
    for k, v in (('import_uniform_scale', 1.0), ('convert_scene', True), ('convert_scene_unit', True),
                 ('auto_generate_collision', False), ('combine_meshes', True), ('generate_lightmap_u_vs', True),
                 ('normal_import_method', unreal.FBXNormalImportMethod.FBXNIM_COMPUTE_NORMALS)):
        sm.set_editor_property(k, v)
    task = unreal.AssetImportTask()
    for k, v in (('filename', path), ('destination_path', MESH_DIR), ('destination_name', name),
                 ('replace_existing', True), ('automated', True), ('save', True), ('options', ui)):
        task.set_editor_property(k, v)
    tools.import_asset_tasks([task])
    mesh = unreal.load_asset(MESH_DIR + '/' + name)
    assert mesh, name + ' import failed'
    return mesh


materials = {n: make_material(n, *v) for n, v in SLOTS.items()}
files = sorted(f for f in os.listdir(SRC) if f.lower().endswith('.fbx'))
assert files, 'no FBX files in ' + SRC
for f in files:
    name = os.path.splitext(f)[0]
    mesh = import_fbx(os.path.join(SRC, f), name)
    slots = [str(s.get_editor_property('material_slot_name')) for s in mesh.get_editor_property('static_materials')]
    missing = []
    for i, slot in enumerate(slots):
        key = slot.split('.')[0]
        if key in materials:
            mesh.set_material(i, materials[key])
        else:
            missing.append(slot)
    eal.save_asset(MESH_DIR + '/' + name)
    box = mesh.get_bounding_box()
    size = box.max - box.min
    unreal.log('VENTO_PROP_UE %s tris=%d size_cm=(%.0f, %.0f, %.0f) minz=%.1f slots=%s missing=%s' % (
        name, mesh.get_num_triangles(0), size.x, size.y, size.z, box.min.z, ','.join(slots), ','.join(missing) or '-'))

# Trees have a low-poly *_LOD1.fbx: also attach it as LOD 1 of the full tree (the forest uses instanced trees).
# The StaticMeshEditorSubsystem is None in a commandlet, so the older library is the fallback.
sme = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem) or unreal.EditorStaticMeshLibrary
lods = 0
for f in files:
    name = os.path.splitext(f)[0]
    if not name.endswith('_LOD1'):
        continue
    base = unreal.load_asset(MESH_DIR + '/' + name[:-5])
    try:
        index = sme.import_lod(base, 1, os.path.join(SRC, f))
    except Exception as err:  # report and keep going; the separate LOD1 mesh asset still exists
        unreal.log_warning('VENTO_PROP_LOD %s failed: %s' % (name, str(err)[:160]))
        continue
    eal.save_asset(MESH_DIR + '/' + name[:-5])
    lods += 1 if index == 1 else 0
    unreal.log('VENTO_PROP_LOD %s -> %s lod_index=%d lods=%d lod1_tris=%d' % (
        name, name[:-5], index, base.get_num_lods(), base.get_num_triangles(1) if base.get_num_lods() > 1 else -1))
unreal.log('VENTO_STATION_IMPORT_OK meshes=%d materials=%d lod1_attached=%d' % (len(files), len(materials), lods))
