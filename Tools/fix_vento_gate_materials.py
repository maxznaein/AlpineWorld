"""Give the slalom gate poles (Gate_G<n>_L/R, engine cylinders with the default material) red/blue paint, alternating by gate number.
Run: Docs/agent-notes/run_ue.cmd <abs path> name   Marker VENTO_GATES_OK."""
import re
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
MD = '/Game/AlpineWorld/Materials/Vento/'
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
if not levels.load_level(MAP): raise RuntimeError('load level')
paints = [u.load_asset(MD + 'M_RedPaint'), u.load_asset(MD + 'M_BluePlastic')]
if not all(paints): raise RuntimeError('gate paint materials missing')
n = 0
for a in u.get_editor_subsystem(u.EditorActorSubsystem).get_all_level_actors():
    m = re.match(r'Gate_G(\d+)_', a.get_actor_label())
    if not m: continue
    for c in a.get_components_by_class(u.StaticMeshComponent):
        for i in range(c.get_num_materials()): c.set_material(i, paints[int(m.group(1)) % 2])
    n += 1
if n == 0: raise RuntimeError('no gates found')
if not levels.save_current_level(): raise RuntimeError('save')
u.log('VENTO_GATES_OK n=%d' % n)
