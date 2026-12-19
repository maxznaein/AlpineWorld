"""Import the small-buildings kit (SourceArt/Vento/SmallBuildings), assign Vento materials per slot, place around the Suncrest base.
Run: Docs/agent-notes/run_ue.cmd <abs path> name   Marker VENTO_SMALLBLD_PLACED."""
import math, os, random
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Props/SmallBuildings'
MD = '/Game/AlpineWorld/Materials/Vento/'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), 'SourceArt', 'Vento', 'SmallBuildings')
eal, actors, levels = u.EditorAssetLibrary, u.get_editor_subsystem(u.EditorActorSubsystem), u.get_editor_subsystem(u.LevelEditorSubsystem)
u.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')
HEIGHT = {'SM_TicketHut': 3.96, 'SM_PatrolHut': 4.41, 'SM_SkiDepot': 3.55, 'SM_SnowCannon': 5.34, 'SM_ChairliftQueueMaze': 1.13,
          'SM_TrailMapBoard': 3.37, 'SM_IceHutBar': 4.91, 'SM_ToiletCabin': 2.93, 'SM_FirewoodStack': 1.82, 'SM_TimberWaterTrough': 1.62,
          'SM_AlpineFountain': 2.46, 'SM_BellTowerChapel': 8.61, 'SM_SnowFence_Wood': 1.78, 'SM_AvalancheBeacon_Sign': 2.75}
SLOT = {'M_Timber': MD+'MI_Glulam', 'M_Stone': MD+'MI_StoneWall', 'M_Roof': MD+'M_Concrete', 'M_Metal': MD+'M_Steel',
        'M_Glass': MD+'M_Glass', 'M_WindowLit': '/Game/AlpineWorld/Props/Chalet/M_Chalet_Light', 'M_Snow': MD+'M_Snow',
        'M_Rubber': MD+'M_Rubber', 'M_Cloth': MD+'M_Cloth', 'M_Paint_Red': MD+'M_RedPaint', 'M_Paint_Yellow': MD+'M_PaddingOrange'}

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
        sm = list(m.static_materials)
        for i, st in enumerate(sm):
            path = SLOT.get(str(st.material_slot_name))
            mat = u.load_asset(path) if path and eal.does_asset_exist(path) else None
            if mat: m.set_material(i, mat)
            else: u.log('SBCHK no material for %s slot %s' % (n, st.material_slot_name))
        eal.save_loaded_asset(m)
        u.log('SBCHK %s fix=%.1f' % (n, fix[n]))
        meshes[n] = m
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

def find(sub):
    hits = [a for a in actors.get_all_level_actors() if sub in a.get_actor_label()]
    need(hits, 'no actor like ' + sub); return hits

def main():
    need(levels.load_level(MAP), 'load level')
    meshes, fix = import_kit()
    ground = Ground(next(a for a in actors.get_all_level_actors() if a.get_actor_label() == 'Vento_Mountain'))
    S = find('BaseStation')[0].get_actor_location()
    chal = [a.get_actor_location() for a in find('Vento_Chalet_')]
    C = u.Vector(sum(c.x for c in chal)/len(chal), sum(c.y for c in chal)/len(chal), 0)
    for old in [a for a in actors.get_all_level_actors() if a.get_actor_label().startswith('Vento_SB_')]:
        actors.destroy_actor(old)
    rng = random.Random(7)
    spots = [('SM_TicketHut', S.x-1500, S.y-1900, 180), ('SM_SkiDepot', S.x-3200, S.y-2600, 170), ('SM_TrailMapBoard', S.x-600, S.y-3300, 200),
             ('SM_IceHutBar', C.x+2600, C.y-2200, 160), ('SM_ToiletCabin', C.x+4800, C.y+1800, 200), ('SM_FirewoodStack', C.x+1500, C.y+1200, 180),
             ('SM_TimberWaterTrough', C.x-700, C.y-1500, 90), ('SM_AlpineFountain', C.x-2400, C.y-2600, 0), ('SM_BellTowerChapel', C.x-5200, C.y+4200, 160),
             ('SM_PatrolHut', S.x+2600, S.y-3200, 190), ('SM_AvalancheBeacon_Sign', S.x+800, S.y-4200, 160), ('SM_SnowFence_Wood', C.x+3200, C.y+3000, 90)]
    spots += [('SM_SnowCannon', 90500 + 3300*i, 2100 + rng.uniform(-150, 150), rng.uniform(0, 360)) for i in range(5)]
    n = 0
    for name, x, y, yaw in spots:
        z = ground(x, y)
        if z is None: u.log('SBCHK no ground for %s at %d,%d' % (name, x, y)); continue
        a = actors.spawn_actor_from_class(u.StaticMeshActor, u.Vector(x, y, z - 4 - (meshes[name].get_bounds().origin.z - meshes[name].get_bounds().box_extent.z) * fix[name]), u.Rotator(roll=0, pitch=0, yaw=yaw))
        a.set_actor_label('Vento_SB_%d_%s' % (n, name)); n += 1
        a.static_mesh_component.set_static_mesh(meshes[name]); a.set_actor_scale3d(u.Vector(fix[name], fix[name], fix[name]))
    need(levels.save_current_level(), 'save')
    u.log('VENTO_SMALLBLD_PLACED n=%d' % n)

main()
