"""Swap in Astra's StationV2 kit (SourceArt/Vento/StationV2): station replaces BaseStation, garage replaces GroomerShed, lodge added.
Run: Docs/agent-notes/run_ue.cmd <abs path> name   Marker VENTO_STATIONV2_PLACED."""
import os
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Props/StationV2'
MD = '/Game/AlpineWorld/Materials/Vento/'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), 'SourceArt', 'Vento', 'StationV2')
eal, actors, levels = u.EditorAssetLibrary, u.get_editor_subsystem(u.EditorActorSubsystem), u.get_editor_subsystem(u.LevelEditorSubsystem)
u.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')
HEIGHT = {'SM_StationV2': 14.10, 'SM_LodgeBeside': 12.78, 'SM_GroomerGarage': 9.73}
SLOT = {'M_Timber': MD+'MI_Glulam', 'M_Stone': MD+'MI_StoneWall', 'M_Concrete': MD+'M_Concrete', 'M_Steel': MD+'M_Steel',
        'M_Glass': MD+'M_Glass', 'M_PaddingOrange': MD+'M_PaddingOrange', 'M_RoofSnow': MD+'M_Snow', 'M_Rubber': MD+'M_Rubber',
        'M_Copper': MD+'MI_Copper', 'M_WindowLit': '/Game/AlpineWorld/Props/Chalet/M_Chalet_Light'}

def need(ok, msg):
    if not ok: raise RuntimeError(msg)

def import_kit():
    tasks = []
    for n in HEIGHT:
        t = u.AssetImportTask(); t.filename = os.path.join(SRC, n + '.fbx'); t.destination_path = DIR
        t.replace_existing = True; t.automated = True; t.save = True
        o = u.FbxImportUI(); o.import_materials = False; o.import_textures = False; o.import_as_skeletal = False
        o.static_mesh_import_data.combine_meshes = True
        t.options = o; tasks.append(t)
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks(tasks)
    meshes, fix = {}, {}
    for n, metres in HEIGHT.items():
        m = u.load_asset('%s/%s' % (DIR, n)); need(m, 'import ' + n)
        fix[n] = metres * 100.0 / (m.get_bounds().box_extent.z * 2)
        for i, st in enumerate(list(m.static_materials)):
            path = SLOT.get(str(st.material_slot_name))
            if path and eal.does_asset_exist(path): m.set_material(i, u.load_asset(path))
            else: u.log('STCHK no material for %s slot %s' % (n, st.material_slot_name))
        eal.save_loaded_asset(m); u.log('STCHK %s fix=%.1f' % (n, fix[n])); meshes[n] = m
    return meshes, fix

class Ground:
    CELL = 1000.0
    def __init__(self, mountain):
        mesh = mountain.static_mesh_component.static_mesh
        verts, tris = u.ProceduralMeshLibrary.get_section_from_static_mesh(mesh, 0, 0)[:2]
        o = mountain.get_actor_location()
        self.v = [(p.x+o.x, p.y+o.y, p.z+o.z) for p in verts]
        self.t = [(tris[i], tris[i+1], tris[i+2]) for i in range(0, len(tris), 3)]
        self.cells = {}
        for k, tri in enumerate(self.t):
            xs = [self.v[i][0] for i in tri]; ys = [self.v[i][1] for i in tri]
            for gx in range(int(min(xs)//self.CELL), int(max(xs)//self.CELL)+1):
                for gy in range(int(min(ys)//self.CELL), int(max(ys)//self.CELL)+1):
                    self.cells.setdefault((gx, gy), []).append(k)
    def __call__(self, x, y):
        for k in self.cells.get((int(x//self.CELL), int(y//self.CELL)), ()):
            (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) = (self.v[i] for i in self.t[k])
            d = (y1-y2)*(x0-x2)+(x2-x1)*(y0-y2)
            if d == 0: continue
            a = ((y1-y2)*(x-x2)+(x2-x1)*(y-y2))/d; b = ((y2-y0)*(x-x2)+(x0-x2)*(y-y2))/d; c = 1-a-b
            if min(a, b, c) >= -1e-6: return a*z0+b*z1+c*z2
        return None

def one(label_end):
    hits = [a for a in actors.get_all_level_actors() if a.get_actor_label().endswith(label_end)]
    need(len(hits) == 1, 'expected one %s, found %d' % (label_end, len(hits))); return hits[0]

def main():
    need(levels.load_level(MAP), 'load level')
    meshes, fix = import_kit()
    st = one('BaseStation'); st.static_mesh_component.set_static_mesh(meshes['SM_StationV2'])
    f = fix['SM_StationV2']; st.set_actor_scale3d(u.Vector(f, f, f))
    sh = one('GroomerShed'); sh.static_mesh_component.set_static_mesh(meshes['SM_GroomerGarage'])
    f = fix['SM_GroomerGarage']; sh.set_actor_scale3d(u.Vector(f, f, f))
    for old in [a for a in actors.get_all_level_actors() if a.get_actor_label() == 'Vento_Lodge']:
        actors.destroy_actor(old)
    S = st.get_actor_location()
    ground = Ground(next(a for a in actors.get_all_level_actors() if a.get_actor_label() == 'Vento_Mountain'))
    x, y = S.x + 2200, S.y + 5600
    z = ground(x, y); need(z is not None, 'no ground for lodge')
    lo = actors.spawn_actor_from_class(u.StaticMeshActor, u.Vector(x, y, z - 4), u.Rotator(0, 0, 0)); lo.set_actor_label('Vento_Lodge')
    lo.static_mesh_component.set_static_mesh(meshes['SM_LodgeBeside']); f = fix['SM_LodgeBeside']; lo.set_actor_scale3d(u.Vector(f, f, f))
    need(levels.save_current_level(), 'save')
    u.log('VENTO_STATIONV2_PLACED station=%s shed=%s' % (st.get_actor_location(), sh.get_actor_location()))

main()
