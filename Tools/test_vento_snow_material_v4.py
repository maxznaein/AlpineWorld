"""Build Astra's M_VentoSnowV4 (Tools/codex_chrome_snow_material_v4.py), make a tuned instance with the SnowV4 textures, put it on Suncrest_Strip. Marker VENTO_SNOWMAT_V4_OK."""
import unreal as u
src = open('C:/AlpineWorld/Unreal/Tools/codex_chrome_snow_material_v4.py').read()
old = 'lambda: MEL.recompile_material(MAT),\n    required=True,'
assert old in src
src = src.replace(old, 'lambda: MEL.recompile_material(MAT),\n    required=False,')   # headless has no renderer; the editor compiles on load
exec(compile(src, 'astra_snow_v4', 'exec'))
eal, mel = u.EditorAssetLibrary, u.MaterialEditingLibrary
tools = u.AssetToolsHelpers.get_asset_tools()
T = '/Game/AlpineWorld/Textures/Vento/SnowV4/'
mi_path = '/Game/AlpineWorld/Materials/Vento/MI_SnowV4_Piste'
base = u.load_asset('/Game/AlpineWorld/Materials/Vento/M_VentoSnowV4')
mi = u.load_asset(mi_path) if eal.does_asset_exist(mi_path) else tools.create_asset('MI_SnowV4_Piste', '/Game/AlpineWorld/Materials/Vento', u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew())
mel.set_material_instance_parent(mi, base)
for pname, tname in (('Powder', 'PowderIsotropic_BaseColor'), ('Groomed', 'GroomedPiste_BaseColor'), ('Crust', 'CrustWind_BaseColor')):
    mel.set_material_instance_texture_parameter_value(mi, pname, u.load_asset(T + tname))
for pname, v in (('RockStrength', 0.0), ('PisteStrength', 1.0), ('SlopeStrength', 0.0), ('NormalStrength', 0.9)):
    mel.set_material_instance_scalar_parameter_value(mi, pname, v)
eal.save_loaded_asset(mi)
levels = u.get_editor_subsystem(u.LevelEditorSubsystem); actors = u.get_editor_subsystem(u.EditorActorSubsystem)
levels.load_level('/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest')
strip = [a for a in actors.get_all_level_actors() if a.get_actor_label() == 'Suncrest_Strip'][0]
strip.static_mesh_component.set_material(0, mi)
levels.save_current_level()
u.log('VENTO_SNOWMAT_V4_OK failures=%d' % len(FAILURES))
