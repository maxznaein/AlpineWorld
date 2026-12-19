"""Give every lift / piste-prop mesh slot a material (flat PBR colours; scanned instances where they exist) and use the
pale V3 limestone on MI_Rock. Marker VENTO_PROPMATS_OK."""
import unreal as u
MAT = '/Game/AlpineWorld/Materials/Vento'
eal, mel = u.EditorAssetLibrary, u.MaterialEditingLibrary
tools = u.AssetToolsHelpers.get_asset_tools()
# slot -> (rgb, roughness, metallic) for slots with no existing material
NEW = {'M_BluePlastic': ((.02, .18, .70), .45, 0), 'M_Concrete': ((.55, .55, .53), .9, 0), 'M_PaddingOrange': ((.85, .28, .03), .8, 0),
       'M_FrameBlack': ((.03, .03, .035), .6, .6), 'M_RedSeat': ((.55, .03, .03), .7, 0), 'M_Cable': ((.08, .08, .09), .4, 1),
       'M_OrangeNet': ((.95, .32, .03), .75, 0), 'M_Foliage': ((.05, .16, .08), .85, 0), 'M_LanternGlass': ((1., .8, .45), .1, 0),
       'M_Cloth': ((.7, .08, .08), .85, 0), 'M_SkiOrange': ((.9, .3, .02), .7, 0), 'M_SkiBlue': ((.05, .15, .6), .7, 0),
       'M_SkiBlack': ((.02, .02, .02), .7, 0), 'M_Skin': ((.75, .55, .45), .6, 0), 'M_HelmetWhite': ((.9, .9, .9), .35, 0),
       'M_Steel': ((.62, .63, .65), .35, 1), 'M_Rubber': ((.03, .03, .03), .9, 0), 'M_Glass': ((.10, .13, .16), .08, 0),
       'M_Snow': ((.88, .91, .95), .6, 0), 'M_Timber': ((.55, .36, .18), .7, 0), 'M_Stone': ((.50, .47, .42), .9, 0)}
SCANNED = {'M_Stone': 'MI_StoneWall', 'M_Timber': 'MI_Glulam'}

def flat(name):
    path = MAT + '/' + name
    if eal.does_asset_exist(path): return u.load_asset(path)
    rgb, rough, metal = NEW[name]
    m = tools.create_asset(name, MAT, u.Material, u.MaterialFactoryNew())
    for val, prop in ((rgb, u.MaterialProperty.MP_BASE_COLOR),):
        n = mel.create_material_expression(m, u.MaterialExpressionConstant3Vector, -400, 0)
        n.set_editor_property('constant', u.LinearColor(*val, 1)); mel.connect_material_property(n, '', prop)
    for val, prop, y in ((rough, u.MaterialProperty.MP_ROUGHNESS, 200), (metal, u.MaterialProperty.MP_METALLIC, 400)):
        n = mel.create_material_expression(m, u.MaterialExpressionConstant, -400, y)
        n.set_editor_property('r', val); mel.connect_material_property(n, '', prop)
    if name == 'M_LanternGlass':
        n = mel.create_material_expression(m, u.MaterialExpressionConstant3Vector, -400, 600)
        n.set_editor_property('constant', u.LinearColor(8, 5, 2, 1)); mel.connect_material_property(n, '', u.MaterialProperty.MP_EMISSIVE_COLOR)
    eal.save_loaded_asset(m)
    return m

def slot_material(slot):
    if slot in SCANNED and eal.does_asset_exist(MAT + '/' + SCANNED[slot]): return u.load_asset(MAT + '/' + SCANNED[slot])
    if slot in NEW or eal.does_asset_exist(MAT + '/' + slot): return flat(slot)
    return None

count = 0
for d in ('/Game/AlpineWorld/Props/Lift', '/Game/AlpineWorld/Props/PisteProps'):
    for p in eal.list_assets(d, recursive=False, include_folder=False):
        mesh = u.load_asset(p)
        if not isinstance(mesh, u.StaticMesh): continue
        mats = mesh.static_materials
        for i, sm in enumerate(mats):
            m = slot_material(str(sm.material_slot_name))
            if m: mesh.set_material(i, m); count += 1
            else: u.log('PROPMATS no material for ' + str(sm.material_slot_name) + ' on ' + mesh.get_name())
        eal.save_loaded_asset(mesh)
# pale limestone on the scattered boulders (and the same texture set the terrain rock uses)
rock = u.load_asset(MAT + '/MI_Rock')
T = '/Game/AlpineWorld/Textures/Vento/SnowV3/'
for role, name in (('BaseColor', 'LimestoneRock_BaseColor'), ('Normal', 'LimestoneRock_NormalGL'), ('Roughness', 'LimestoneRock_Roughness')):
    t = u.load_asset(T + name)
    if t: mel.set_material_instance_texture_parameter_value(rock, role, t)
mel.set_material_instance_vector_parameter_value(rock, 'Tint', u.LinearColor(1.5, 1.45, 1.35, 1))
eal.save_loaded_asset(rock)
u.log('VENTO_PROPMATS_OK assigned=%d' % count)
