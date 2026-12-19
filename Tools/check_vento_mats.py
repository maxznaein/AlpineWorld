import unreal as u
u.get_editor_subsystem(u.LevelEditorSubsystem).load_level('/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest')
for a in u.get_editor_subsystem(u.EditorActorSubsystem).get_all_level_actors():
    l = a.get_actor_label()
    if 'Mountain' in l or 'Strip' in l or 'Terrain' in l or 'Ground' in l:
        c = a.get_component_by_class(u.StaticMeshComponent)
        if c:
            u.log('MATCHK %s mesh=%s mats=%s' % (l, c.static_mesh.get_name() if c.static_mesh else None, [m.get_path_name() if m else None for m in c.get_materials()]))
