"""Read-only: where the lifts and the piste are, for the playable prototype. Marker VENTO_LIFTCHK_DONE."""
import unreal as u, re, collections
u.get_editor_subsystem(u.LevelEditorSubsystem).load_level('/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest')
groups = collections.defaultdict(list)
for a in u.get_editor_subsystem(u.EditorActorSubsystem).get_all_level_actors():
    l = a.get_actor_label(); p = a.get_actor_location()
    groups[re.sub(r'[_ ]?\d+', '#', l)].append((round(p.x), round(p.y), round(p.z), l, a.get_class().get_name(), a.root_component.get_collision_enabled() if isinstance(a.root_component, u.PrimitiveComponent) else None))
for k, v in sorted(groups.items()):
    v.sort()
    u.log('LIFTCHK %s n=%d first=%s last=%s' % (k, len(v), v[0], v[-1]))
u.log('VENTO_LIFTCHK_DONE')
