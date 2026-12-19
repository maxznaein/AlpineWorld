"""Import Astra's SnowKit (SourceArt/Vento/SnowKit, LOD2 files) and place piste-edge banks plus off-piste drifts on Suncrest.
Run: Docs/agent-notes/run_ue.cmd <abs path> name   Marker VENTO_SNOWKIT_PLACED."""
import math, os, random
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Props/SnowKit'
SNOW = '/Game/AlpineWorld/Materials/Vento/M_Snow'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), 'SourceArt', 'Vento', 'SnowKit')
eal, actors, levels = u.EditorAssetLibrary, u.get_editor_subsystem(u.EditorActorSubsystem), u.get_editor_subsystem(u.LevelEditorSubsystem)
u.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')
# name: (length along X in metres, lowest point below grade in metres) from codex_snowkit_result.md
KIT = {'SM_BankPiste_A': (4.0, .034), 'SM_BankPiste_B': (4.0, .073), 'SM_BankPiste_C': (4.0, .087), 'SM_BankPiste_D': (4.0, .042),
       'SM_Drift_Long_A': (6.0, .044), 'SM_Drift_Long_B': (8.5, .046), 'SM_Drift_Long_C': (11.0, .042), 'SM_Drift_Long_D': (14.0, .045),
       'SM_Drift_Mound_B': (1.85, .028), 'SM_Drift_Mound_C': (2.9, .027), 'SM_Drift_Mound_D': (4.0, .029)}
BANK_STEP = 400.0      # cm, banks chain at 4 m centres
N_DRIFTS, N_MOUNDS = 70, 140
WIND_YAW = 35.0        # one wind direction so the long drifts line up

def need(ok, msg):
    if not ok: raise RuntimeError(msg)

def import_kit():
    tasks = []
    for n in KIT:
        t = u.AssetImportTask(); t.filename = os.path.join(SRC, n + '_LOD2.fbx'); t.destination_path = DIR
        need(os.path.exists(t.filename), 'missing ' + t.filename)
        t.replace_existing = True; t.automated = True; t.save = True
        o = u.FbxImportUI(); o.import_materials = False; o.import_textures = False; o.import_as_skeletal = False
        o.static_mesh_import_data.combine_meshes = True
        t.options = o; tasks.append(t)
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks(tasks)
    snow = u.load_asset(SNOW); need(snow, 'no M_Snow')
    meshes = {}
    for n, (length, below) in KIT.items():
        m = u.load_asset('%s/%s_LOD2' % (DIR, n)); need(m, 'import ' + n)
        b = m.get_bounds()
        fix = length * 100.0 / (b.box_extent.x * 2)
        for i in range(len(m.static_materials)): m.set_material(i, snow)
        eal.save_loaded_asset(m)
        # z offset that puts the mesh's lowest point `below` under the ground whatever the pivot is
        meshes[n] = (m, fix, -below * 100.0 - (b.origin.z - b.box_extent.z) * fix)
        u.log('SNOWKITCHK %s fix=%.2f' % (n, fix))
    return meshes

class Ground:
    CELL = 1000.0
    def __init__(self, actor):
        verts, tris = u.ProceduralMeshLibrary.get_section_from_static_mesh(actor.static_mesh_component.static_mesh, 0, 0)[:2]
        o = actor.get_actor_location()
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

def piste_edges(strip_verts):
    """[(x, ymin, ymax)] every BANK_STEP along X. shortcut: assumes the strip is one band running along X, redo per-spline when a run doubles back."""
    bins = {}
    for x, y, _ in strip_verts:
        k = int(x // BANK_STEP); lo, hi = bins.get(k, (y, y)); bins[k] = (min(lo, y), max(hi, y))
    return [((k + .5) * BANK_STEP, lo, hi) for k, (lo, hi) in sorted(bins.items())]

def spawn(meshes, name, x, y, z, yaw, pitch, label):
    m, fix, dz = meshes[name]
    a = actors.spawn_actor_from_class(u.StaticMeshActor, u.Vector(x, y, z + dz), u.Rotator(0, pitch, yaw))
    a.set_actor_label(label); a.set_folder_path('SnowKit'); a.set_actor_scale3d(u.Vector(fix, fix, fix))
    a.static_mesh_component.set_static_mesh(m)
    a.static_mesh_component.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)   # looks only: the run's collision must not change

def main():
    need(levels.load_level(MAP), 'load level')
    meshes = import_kit()
    by = {a.get_actor_label(): a for a in actors.get_all_level_actors()}
    ground, strip = Ground(by['Vento_Mountain']), Ground(by['Suncrest_Strip'])
    for old in [a for l, a in by.items() if l.startswith('Vento_SK_')]: actors.destroy_actor(old)
    rnd = random.Random(11)
    edges = piste_edges(strip.v)
    need(len(edges) > 10, 'strip edges')
    n = 0
    banks = ['SM_BankPiste_A', 'SM_BankPiste_B']
    for i in range(1, len(edges) - 1):
        (xa, la, ha), (x, lo, hi), (xb, lb, hb) = edges[i-1], edges[i], edges[i+1]
        for side, y, ya, yb in ((0, lo, la, lb), (1, hi, ha, hb)):
            y += (-60 if side == 0 else 60)                       # sit just outside the groomed edge
            z = ground(x, y)
            if z is None: continue
            za, zb = ground(xa, ya) or z, ground(xb, yb) or z
            yaw = math.degrees(math.atan2(yb - ya, xb - xa)) + (180 if side else 0)
            pitch = math.degrees(math.atan2(zb - za, xb - xa)) * (-1 if side else 1)
            name = 'SM_BankPiste_C' if i == 1 else 'SM_BankPiste_D' if i == len(edges) - 2 else rnd.choice(banks)
            spawn(meshes, name, x, y, z, yaw, pitch, 'Vento_SK_Bank_%d_%d' % (i, side)); n += 1
    def scatter(names, count, tag, wind):
        done = 0
        for _ in range(count * 4):
            if done >= count: break
            x, lo, hi = rnd.choice(edges)
            y = lo - rnd.uniform(400, 3000) if rnd.random() < .5 else hi + rnd.uniform(400, 3000)
            z = ground(x, y)
            if z is None: continue
            yaw = WIND_YAW + rnd.uniform(-15, 15) if wind else rnd.uniform(0, 360)
            spawn(meshes, rnd.choice(names), x + rnd.uniform(-200, 200), y, z, yaw, 0, 'Vento_SK_%s_%d' % (tag, done)); done += 1
        return done
    n += scatter(['SM_Drift_Long_A', 'SM_Drift_Long_B', 'SM_Drift_Long_C', 'SM_Drift_Long_D'], N_DRIFTS, 'Drift', True)
    n += scatter(['SM_Drift_Mound_B', 'SM_Drift_Mound_C', 'SM_Drift_Mound_D'], N_MOUNDS, 'Mound', False)
    need(levels.save_current_level(), 'save')
    u.log('VENTO_SNOWKIT_PLACED n=%d edges=%d x=%.0f..%.0f' % (n, len(edges), edges[0][0], edges[-1][0]))

main()
