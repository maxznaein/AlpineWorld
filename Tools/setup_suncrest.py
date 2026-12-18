"""Builds the Suncrest map shell (no terrain yet). Run headless:
UnrealEditor-Cmd.exe AlpineWorld.uproject -run=pythonscript -script=<this file>
Safe to re-run: existing assets are kept, the map is rebuilt."""
import unreal

ROOT = '/Game/AlpineWorld'
SUN = ROOT + '/Mountains/Vento/Suncrest'
MAP = SUN + '/L_Suncrest'
eal = unreal.EditorAssetLibrary
tools = unreal.AssetToolsHelpers.get_asset_tools()

for d in (SUN, ROOT + '/Materials', ROOT + '/UI', ROOT + '/Data'):
    eal.make_directory(d)

# M_Snow: bright, slightly blue, fairly rough; cheap enough for the iGPU.
if not eal.does_asset_exist(ROOT + '/Materials/M_Snow'):
    mat = tools.create_asset('M_Snow', ROOT + '/Materials', unreal.Material, unreal.MaterialFactoryNew())
    mel = unreal.MaterialEditingLibrary
    col = mel.create_material_expression(mat, unreal.MaterialExpressionConstant3Vector, -300, 0)
    col.set_editor_property('constant', unreal.LinearColor(0.86, 0.9, 0.95, 1))
    rough = mel.create_material_expression(mat, unreal.MaterialExpressionConstant, -300, 200)
    rough.set_editor_property('r', 0.55)
    mel.connect_material_property(col, '', unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(rough, '', unreal.MaterialProperty.MP_ROUGHNESS)
    mel.recompile_material(mat)
    eal.save_asset(ROOT + '/Materials/M_Snow')

# WBP_RunHUD: asset only; widgets (timer, gate count, speed) are added in the UMG editor.
if not eal.does_asset_exist(ROOT + '/UI/WBP_RunHUD'):
    tools.create_asset('WBP_RunHUD', ROOT + '/UI', unreal.WidgetBlueprint, unreal.WidgetBlueprintFactory())
    eal.save_asset(ROOT + '/UI/WBP_RunHUD')

les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
if eal.does_asset_exist(MAP):
    # UE 5.9: delete_asset + new_level on the same path fails in a commandlet
    # ("An asset already exists at this location"), so reuse the map and clear it.
    assert les.load_level(MAP), 'load_level failed'
    for a in eas.get_all_level_actors():
        eas.destroy_actor(a)  # returns False for WorldSettings and other fixed actors
else:
    assert les.new_level(MAP), 'new_level failed'

def spawn(cls, label, loc=(0, 0, 0), rot=(0, 0, 0)):
    a = eas.spawn_actor_from_class(cls, unreal.Vector(*loc), unreal.Rotator(*rot))
    a.set_actor_label(label)
    return a

sun = spawn(unreal.DirectionalLight, 'Sun', (0, 0, 5000), (0, -35, 140))  # roll, pitch, yaw
lc = sun.get_component_by_class(unreal.DirectionalLightComponent)
lc.set_editor_property('mobility', unreal.ComponentMobility.MOVABLE)
lc.set_editor_property('intensity', 8.0)
lc.set_editor_property('atmosphere_sun_light', True)
lc.set_editor_property('dynamic_shadow_distance_movable_light', 12000.0)  # 120 m of sharp shadow; iGPU budget
lc.set_editor_property('dynamic_shadow_cascades', 2)
spawn(unreal.SkyAtmosphere, 'SkyAtmosphere')
sky = spawn(unreal.SkyLight, 'SkyLight', (0, 0, 3000))
sc = sky.get_component_by_class(unreal.SkyLightComponent)
sc.set_editor_property('mobility', unreal.ComponentMobility.MOVABLE)
sc.set_editor_property('real_time_capture', True)
fog = spawn(unreal.ExponentialHeightFog, 'HeightFog', (51000, 0, -12000))
fog.get_component_by_class(unreal.ExponentialHeightFogComponent).set_editor_property('fog_density', 0.01)
spawn(unreal.PlayerStart, 'Start_Suncrest', (0, 0, 200), (0, 0, 0))  # +X is downhill per Kit IMPORT.md

assert les.save_current_level(), 'save failed'
labels = sorted(a.get_actor_label() for a in eas.get_all_level_actors())
unreal.log('SUNCREST_SETUP_OK actors=' + ','.join(labels))
for p in (MAP, ROOT + '/Materials/M_Snow', ROOT + '/UI/WBP_RunHUD'):
    unreal.log('SUNCREST_ASSET %s exists=%s' % (p, eal.does_asset_exist(p)))
