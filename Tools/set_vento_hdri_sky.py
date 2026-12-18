"""Lights L_Suncrest's sky light with the Poly Haven HDRI horn-koppe_snow_4k (SourceArt/Vento/Scanned/HDRI):
imports it as a TextureCube under /Game/AlpineWorld/Textures/HDRI and sets the level's SkyLight to that cubemap
(the SkyAtmosphere stays the visible sky; only the ambient light comes from the HDRI).
Run after import_vento_scanned.py, headless:
UnrealEditor-Cmd.exe AlpineWorld.uproject -run=pythonscript -script=Tools/set_vento_hdri_sky.py -unattended
Safe to re-run."""
import os, unreal

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DEST = '/Game/AlpineWorld/Textures/HDRI'
NAME = 'horn-koppe_snow_4k'
HDR = os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()),
                   'SourceArt', 'Vento', 'Scanned', 'HDRI', NAME + '.hdr')
les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
assert os.path.isfile(HDR), 'missing ' + HDR

unreal.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.Texture false')
task = unreal.AssetImportTask()
for k, v in (('filename', HDR), ('destination_path', DEST), ('destination_name', NAME), ('automated', True),
             ('replace_existing', True), ('save', True)):
    task.set_editor_property(k, v)
unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
cube = unreal.load_asset(DEST + '/' + NAME)
assert isinstance(cube, unreal.TextureCube), 'expected a TextureCube, got %r' % cube

assert les.load_level(MAP), 'load L_Suncrest failed'
lights = [a for a in eas.get_all_level_actors() if isinstance(a, unreal.SkyLight)]
if not lights:
    lights = [eas.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 5000))]
    lights[0].set_actor_label('Vento_SkyLight')
for light in lights:
    comp = light.get_component_by_class(unreal.SkyLightComponent)
    comp.set_editor_property('real_time_capture', False)
    comp.set_editor_property('source_type', unreal.SkyLightSourceType.SLS_SPECIFIED_CUBEMAP)
    comp.set_editor_property('cubemap', cube)
    comp.set_editor_property('cubemap_resolution', 512)
    comp.set_editor_property('lower_hemisphere_is_black', False)
    comp.recapture_sky()
assert les.save_current_level(), 'save failed'
unreal.log('VENTO_HDRI_OK cube=%s skylights=%s source=%s' % (
    cube.get_path_name(), ','.join(l.get_actor_label() for l in lights),
    lights[0].get_component_by_class(unreal.SkyLightComponent).get_editor_property('source_type')))
