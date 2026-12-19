"""UE 5.9 editor Python. Imports the loops from make_vento_sounds.py and places one silent looping AmbientSound for each;
play_vento.py turns them up and down with speed and edging. Marker VENTO_SOUNDS_OK."""
import os
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Audio'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), 'SourceArt', 'Vento', 'Audio')


def need(ok, msg):
    if not ok: raise RuntimeError(msg)


actors = u.get_editor_subsystem(u.EditorActorSubsystem); levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
need(levels.load_level(MAP), 'load ' + MAP)
for a in list(actors.get_all_level_actors()):
    if a.get_actor_label().startswith('Vento_Snd_'): need(actors.destroy_actor(a), 'remove old sound')
for name in ('Wind', 'Carve'):
    task = u.AssetImportTask()
    task.filename, task.destination_path, task.automated, task.replace_existing, task.save = os.path.join(SRC, 'S_Vento_%s.wav' % name), DIR, True, True, True
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    wave = u.load_asset('%s/S_Vento_%s' % (DIR, name)); need(wave, 'import ' + name)
    wave.set_editor_property('looping', True); u.EditorAssetLibrary.save_loaded_asset(wave)
    a = actors.spawn_actor_from_class(u.AmbientSound, u.Vector(0, 0, 0)); a.set_actor_label('Vento_Snd_' + name); a.set_folder_path('PlayPool')
    c = a.audio_component
    c.set_sound(wave); c.set_editor_property('auto_activate', True); c.set_editor_property('allow_spatialization', False)   # heard the same everywhere: it follows the rider
    c.set_editor_property('volume_multiplier', 0.001)
need(levels.save_current_level(), 'save')
u.log('VENTO_SOUNDS_OK')
