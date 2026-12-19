"""List every mesh component in L_Suncrest whose material slot is empty or still the engine default (grey checker).
Run: Docs/agent-notes/run_ue.cmd <abs path> name   Lines MATMISSING ..., summary VENTO_MATCHECK_DONE."""
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DEFAULTS = ('WorldGridMaterial', 'DefaultMaterial', 'DefaultSurfaceMaterial')
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
if not levels.load_level(MAP): raise RuntimeError('load level')
bad, slots, seen = {}, 0, set()
for a in u.get_editor_subsystem(u.EditorActorSubsystem).get_all_level_actors():
    for c in a.get_components_by_class(u.MeshComponent):
        for i in range(c.get_num_materials()):
            slots += 1
            m = c.get_material(i)
            name = m.get_path_name() if m else 'NONE'
            seen.add(name)
            if m is None or any(d in name for d in DEFAULTS):
                mesh = c.get_editor_property('static_mesh') if isinstance(c, u.StaticMeshComponent) else None
                key = (mesh.get_name() if mesh else c.get_class().get_name(), i, name.split('.')[-1])
                bad.setdefault(key, []).append(a.get_actor_label())
for (mesh, i, name), labels in sorted(bad.items()):
    u.log('MATMISSING mesh=%s slot=%d material=%s actors=%d e.g. %s' % (mesh, i, name, len(labels), labels[0]))
u.log('VENTO_MATCHECK_DONE slots=%d distinct_materials=%d missing_kinds=%d' % (slots, len(seen), len(bad)))
