import unreal as u
u.get_editor_subsystem(u.LevelEditorSubsystem).load_level('/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest')
for a in u.get_editor_subsystem(u.EditorActorSubsystem).get_all_level_actors():
    l = a.get_actor_label()
    if l.startswith('Vento_SB_') or l.endswith('BaseStation') or l.startswith('Vento_Chalet_'):
        o, e = a.get_actor_bounds(False)
        p = a.get_actor_location()
        u.log('SBPOS %s loc=(%.0f,%.0f,%.0f) ext=(%.0f,%.0f,%.0f)' % (l, p.x, p.y, p.z, e.x, e.y, e.z))
