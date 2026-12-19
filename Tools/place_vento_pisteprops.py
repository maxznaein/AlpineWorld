"""Import the piste furniture kit (SourceArt/Vento/PisteProps) and place it along the Suncrest piste and chalets.
Run: Docs/agent-notes/run_ue.cmd <abs path> name   Marker VENTO_PISTEPROPS_PLACED."""
import math, os, random
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Props/PisteProps'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), 'SourceArt', 'Vento', 'PisteProps')
HISM = u.HierarchicalInstancedStaticMeshComponent
eal, actors, levels = u.EditorAssetLibrary, u.get_editor_subsystem(u.EditorActorSubsystem), u.get_editor_subsystem(u.LevelEditorSubsystem)
u.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')
# expected size in metres (Z, or Y for the cable) -> import scale is measured, not assumed
NAMES = {'SM_PisteMarker_Blue': 2.23, 'SM_SafetyNet_Orange_Section': 4.05, 'SM_FenceRail_Timber': 3.0,
         'SM_DrystoneWall_Section': 3.06, 'SM_FlagPole_Red': 6.06, 'SM_SnowBank_Edge': 3.03, 'SM_Boulder_Snow': 1.05,
         'SM_Bench_Timber': 0.92, 'SM_Lantern_Post': 2.82, 'SM_SnowShrub_A': 0.8, 'SM_SnowShrub_B': 0.46, 'SM_SnowShrub_C': 1.17}
LONG = {'SM_SafetyNet_Orange_Section', 'SM_FenceRail_Timber', 'SM_DrystoneWall_Section', 'SM_SnowBank_Edge'}  # sized on X/Y, others on Z

def need(ok, msg):
    if not ok: raise RuntimeError(msg)

def import_kit():
    tasks = []
    for n in NAMES:
        t = u.AssetImportTask(); t.filename = os.path.join(SRC, n + '.fbx'); t.destination_path = DIR
        t.replace_existing = True; t.automated = True; t.save = True
        o = u.FbxImportUI(); o.import_materials = False; o.import_textures = False; o.import_as_skeletal = False
        o.static_mesh_import_data.combine_meshes = True
        t.options = o; tasks.append(t)
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks(tasks)
    meshes, fix = {}, {}
    for n, metres in NAMES.items():
        m = u.load_asset('%s/%s' % (DIR, n)); need(m, 'import ' + n)
        e = m.get_bounds().box_extent
        size = (max(e.x, e.y) if n in LONG else e.z) * 2
        fix[n] = metres * 100.0 / size
        u.log('PROPCHK %s size=%.3f fix=%.1f' % (n, size, fix[n]))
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

def make_holder(label):
    for old in [a for a in actors.get_all_level_actors() if a.get_actor_label() == label]:
        actors.destroy_actor(old)
    holder = actors.spawn_actor_from_class(u.Actor, u.Vector(0, 0, 0)); holder.set_actor_label(label)
    return holder

def add_comp(holder, mesh, transforms, cull=150000):
    sub = u.get_engine_subsystem(u.SubobjectDataSubsystem)
    root = sub.k2_gather_subobject_data_for_instance(holder)[0]
    h, why = sub.add_new_subobject(u.AddNewSubobjectParams(parent_handle=root, new_class=HISM))
    lib = u.SubobjectDataBlueprintFunctionLibrary
    comp = lib.get_object(lib.get_data(h)); need(comp, str(why))
    comp.set_static_mesh(mesh); comp.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
    comp.set_cull_distances(0, cull); comp.add_instances(transforms, False, True)

def main():
    need(levels.load_level(MAP), 'load level')
    meshes, fix = import_kit()
    allact = actors.get_all_level_actors()
    mountain = next(a for a in allact if a.get_actor_label() == 'Vento_Mountain')
    ground = Ground(mountain)
    strip = next(a for a in allact if a.get_actor_label().endswith('Suncrest_Strip'))
    sv = u.ProceduralMeshLibrary.get_section_from_static_mesh(strip.static_mesh_component.static_mesh, 0, 0)[0]
    so = strip.get_actor_location()
    # piste centre line: mean y per 10 m x-bin of the strip (cm, world)
    bins = {}
    for p in sv:
        bins.setdefault(int((p.x+so.x)//1000), []).append(p.y+so.y)
    centre = {k: sum(v)/len(v) for k, v in bins.items()}
    keys = sorted(centre)
    rng = random.Random(21)
    V = u.Vector
    T = {k: [] for k in NAMES}
    def put(name, x, y, yaw, s=1.0, sink=5.0):
        z = ground(x, y)
        if z is None: return
        f = fix[name]*s
        T[name].append(u.Transform(V(x, y, z-sink), u.Rotator(rng.uniform(-3, 3), rng.uniform(-3, 3), yaw), V(f, f, f)))
    HALF = 1350.0                                   # 13.5 m from the centre line = just outside the 23.4 m strip
    for k in keys:
        if not (9500 <= k*1000 <= 118000): continue
        x = k*1000+500
        cy = centre[k]
        slope = (centre.get(k+1, cy)-centre.get(k-1, cy))/2000.0
        yaw = math.degrees(math.atan2(slope, 1.0))
        for side in (1, -1):
            if k % 4 == 0: put('SM_PisteMarker_Blue', x, cy+side*(HALF+100), yaw + (90 if side > 0 else -90), 1.0)
            if side > 0 and k*1000 > 80000 and k % 3 != 0:
                put('SM_SafetyNet_Orange_Section', x, cy+side*(HALF+250), yaw)
            if rng.random() < .35:
                put('SM_SnowBank_Edge', x+rng.uniform(-300, 300), cy+side*(HALF+rng.uniform(250, 450)), yaw+rng.uniform(-15, 15), rng.uniform(.8, 1.4), 20)
            if rng.random() < .6:
                nm = rng.choice(('SM_SnowShrub_A', 'SM_SnowShrub_B', 'SM_SnowShrub_C', 'SM_Boulder_Snow'))
                put(nm, x+rng.uniform(-400, 400), cy+side*(HALF+rng.uniform(400, 1500)), rng.uniform(0, 360), rng.uniform(.7, 1.3), 15)
    # chalet yard: fences, wall, flag, lantern, benches (chalets at x~114400-114900, y~-3900..320)
    for yy in range(-4200, 700, 300):
        put('SM_FenceRail_Timber', 113400, yy, 90)
    for xx in range(113400, 115600, 300):
        put('SM_DrystoneWall_Section', xx, -4400, 0)
    put('SM_FlagPole_Red', 113000, -1500, 0); put('SM_FlagPole_Red', 113000, 800, 0, .8)
    for yy in (-3600, -1500, 500): put('SM_Lantern_Post', 113700, yy, 0)
    for yy in (-2600, -500): put('SM_Bench_Timber', 113900, yy, 90)
    holder = make_holder('Vento_PisteProps')
    for name, tr in T.items():
        if tr: add_comp(holder, meshes[name], tr, 90000)
    need(levels.save_current_level(), 'save')
    u.log('VENTO_PISTEPROPS_PLACED ' + ' '.join('%s=%d' % (n[3:], len(t)) for n, t in T.items()))

main()
