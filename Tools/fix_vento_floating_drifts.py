"""Sinks small snow mounds ('Vento_SK*') that hover above the mountain (seen from the chairlift in r72). Marker VENTO_DRIFTFIX_OK."""
exec(open('C:/AlpineWorld/Unreal/Tools/place_vento_snowkit.py').read().split('def piste_edges')[0])   # u, Ground
SMALL_CM, SINK = 700.0, 0.35            # only mounds up to 7 m across; bury 35 % of their height

levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
if not levels.load_level('/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'): raise RuntimeError('Cannot load Suncrest')
actors = {a.get_actor_label(): a for a in u.get_editor_subsystem(u.EditorActorSubsystem).get_all_level_actors()}
heights = [Ground(actors[l]) for l in ('Suncrest_Strip', 'Vento_Mountain')]
moved = seen = 0
for label, a in sorted(actors.items()):
    if not label.startswith('Vento_SK'): continue
    origin, extent = a.get_actor_bounds(False)
    if max(extent.x, extent.y) > SMALL_CM / 2: continue
    seen += 1
    g = [h(origin.x, origin.y) for h in heights]; g = [z for z in g if z is not None]
    if not g: continue
    gap = (origin.z - extent.z) - max(g) + SINK * 2 * extent.z      # how far the buried line sits above the snow
    if gap > 8:
        p = a.get_actor_location(); a.set_actor_location(u.Vector(p.x, p.y, p.z - gap), False, False); moved += 1
        u.log('DRIFT %s lowered %.0f cm' % (label, gap))
if moved and not levels.save_current_level(): raise RuntimeError('Level not saved')
u.log('VENTO_DRIFTFIX_OK small=%d lowered=%d' % (seen, moved))
