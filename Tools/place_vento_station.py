"""Swap the plain BaseStation box in L_Suncrest for the copper/glulam SM_VentoStation kit (import_vento_station.py first).
Headless: run_ue.cmd with an ABSOLUTE path. Marker VENTO_STATION_PLACED. YAW_OFFSET/SCALE are tuned from renders."""
import unreal as u

LEVEL = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
MESH = '/Game/AlpineWorld/Props/Station/'
MAT = '/Game/AlpineWorld/Materials/Vento'
YAW_OFFSET = 0.0
EXTRA = {  # slot: (rgb, rough, metal)
    'M_Glulam': ((0.62, 0.38, 0.18), 0.55, 0.0),
    'M_GlassInterior': ((0.55, 0.38, 0.18), 0.4, 0.0),
    'M_SignMetal': ((0.12, 0.12, 0.13), 0.4, 1.0),
    'M_RubberMat': ((0.02, 0.02, 0.02), 0.95, 0.0),
    'M_EmissiveGreen': ((0.05, 0.9, 0.25), 0.4, 0.0),
}
eal, mel = u.EditorAssetLibrary, u.MaterialEditingLibrary
tools = u.AssetToolsHelpers.get_asset_tools()


def material(name, rgb, rough, metal):
    path = MAT + '/' + name
    if eal.does_asset_exist(path):
        return u.load_asset(path)
    m = tools.create_asset(name, MAT, u.Material, u.MaterialFactoryNew())
    for value, prop, y in ((rgb, u.MaterialProperty.MP_BASE_COLOR, 0), (rough, u.MaterialProperty.MP_ROUGHNESS, 150),
                           (metal, u.MaterialProperty.MP_METALLIC, 300)):
        if isinstance(value, tuple):
            n = mel.create_material_expression(m, u.MaterialExpressionConstant3Vector, -400, y)
            n.set_editor_property('constant', u.LinearColor(*value, 1))
        else:
            n = mel.create_material_expression(m, u.MaterialExpressionConstant, -400, y)
            n.set_editor_property('r', value)
        assert mel.connect_material_property(n, '', prop)
    if name == 'M_EmissiveGreen':
        n = mel.create_material_expression(m, u.MaterialExpressionConstant3Vector, -400, 450)
        n.set_editor_property('constant', u.LinearColor(0.0, 4.0, 1.0, 1))
        assert mel.connect_material_property(n, '', u.MaterialProperty.MP_EMISSIVE_COLOR)
    eal.save_asset(path)
    return m


extra = {k: material(k, *v) for k, v in EXTRA.items()}
# Prefer the scanned PBR instances (import_vento_scanned.py) over flat colours where one exists.
PBR = {'M_Stone': 'MI_StoneWall', 'M_Timber': 'MI_Glulam', 'M_Glulam': 'MI_Glulam', 'M_Copper': 'MI_Copper',
       'M_RubberMat': 'MI_RubberMat'}
for slot, mi in PBR.items():
    if eal.does_asset_exist(MAT + '/' + mi):
        extra[slot] = u.load_asset(MAT + '/' + mi)
        u.log('VENTO_STATION_PBR %s -> %s' % (slot, mi))
for name in ('SM_VentoStation', 'SM_GondolaCabin_Red', 'SM_RubberMat', 'SM_Turnstile', 'SM_FenceRail'):
    mesh = u.load_asset(MESH + name)
    for i, s in enumerate(mesh.get_editor_property('static_materials')):
        key = str(s.get_editor_property('material_slot_name')).split('.')[0]
        if key in extra:
            mesh.set_material(i, extra[key])
    eal.save_asset(MESH + name)

levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
actors = u.get_editor_subsystem(u.EditorActorSubsystem)
assert levels.load_level(LEVEL), LEVEL
hits = [a for a in actors.get_all_level_actors() if a.get_actor_label().endswith('BaseStation')]
assert len(hits) == 1, 'expected one BaseStation, found %d' % len(hits)
a = hits[0]
a.static_mesh_component.set_static_mesh(u.load_asset(MESH + 'SM_VentoStation'))
r = a.get_actor_rotation()
a.set_actor_rotation(u.Rotator(r.roll, r.pitch, r.yaw + YAW_OFFSET), False)
assert levels.save_current_level(), 'save failed'
u.log('VENTO_STATION_PLACED at %s yaw %.1f' % (a.get_actor_location(), a.get_actor_rotation().yaw))
