import unreal as u
for n in 'AB':
    m = u.load_asset('/Game/AlpineWorld/Props/Rocks/SM_VentoRock_' + n)
    b = m.get_bounds(); u.log('ROCKCHK mesh %s extent=%s tris=%s mat=%s' % (n, b.box_extent, m.get_num_triangles(0) if hasattr(m,'get_num_triangles') else '?', m.get_material(0)))
u.get_editor_subsystem(u.LevelEditorSubsystem).load_level('/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest')
for a in u.get_editor_subsystem(u.EditorActorSubsystem).get_all_level_actors():
    if a.get_actor_label() == 'Vento_Rocks':
        for c in a.get_components_by_class(u.HierarchicalInstancedStaticMeshComponent):
            n = c.get_instance_count()
            t = c.get_instance_transform(0, True) if n else None
            u.log('ROCKCHK comp %s n=%d first=%s vis=%s cull=%s' % (c.get_name(), n, t.translation if t else None, c.is_visible(), c.get_editor_property('instance_end_cull_distance')))
