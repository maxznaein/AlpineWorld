"""Pre-places the pool of snow grains that play_vento.py throws from the ski edges (a running game cannot spawn actors).
Run headless with Docs/agent-notes/run_ue.cmd; marker VENTO_GRAINS_OK grains=N."""
import unreal as u

GRAINS = 140
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
if not levels.load_level('/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'): raise RuntimeError('Cannot load Suncrest')
eas = u.get_editor_subsystem(u.EditorActorSubsystem)
sphere = u.load_asset('/Engine/BasicShapes/Sphere')
if not sphere: raise RuntimeError('Cannot load the grain sphere')
snow = None
for actor in eas.get_all_level_actors():
    label = actor.get_actor_label()
    if label.startswith('Vento_Play_Grain_') and not eas.destroy_actor(actor): raise RuntimeError('Cannot remove ' + label)
snow = u.load_asset('/Game/AlpineWorld/Materials/Vento/M_SnowPuff')   # lit from all sides like the mist: plain snow spheres read as dark specks against the sun (r71)
if not snow: raise RuntimeError('Run place_vento_play_pool.py first')
for i in range(GRAINS):
    actor = eas.spawn_actor_from_class(u.StaticMeshActor, u.Vector(0, 0, -60000), u.Rotator(roll=0, pitch=0, yaw=i * 37.0))
    if not actor: raise RuntimeError('Cannot spawn grain %d' % i)
    actor.set_actor_label('Vento_Play_Grain_%03d' % i); actor.set_folder_path('PlayPool')
    c = actor.static_mesh_component
    c.set_mobility(u.ComponentMobility.MOVABLE)
    if not c.set_static_mesh(sphere): raise RuntimeError('Cannot assign sphere to grain %d' % i)
    c.set_material(0, snow)
    c.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
    c.set_cast_shadow(False)
    c.set_default_custom_primitive_data_float(0, 1.0); c.set_default_custom_primitive_data_float(1, (i * .618033989) % 1.0)
    c.set_editor_property('receives_decals', False)
    actor.set_actor_scale3d(u.Vector(.02, .02, .02))
if not levels.save_current_level(): raise RuntimeError('Level not saved')
u.log('VENTO_GRAINS_OK grains=%d' % GRAINS)
