"""Import the lift kit (SourceArt/Vento/Lift) and build a chairlift line beside the Suncrest piste.
Run: Docs/agent-notes/run_ue.cmd <abs path> name   Marker VENTO_LIFT_PLACED."""
import math, os, random
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Props/Lift'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), 'SourceArt', 'Vento', 'Lift')
HISM = u.HierarchicalInstancedStaticMeshComponent
eal, actors, levels = u.EditorAssetLibrary, u.get_editor_subsystem(u.EditorActorSubsystem), u.get_editor_subsystem(u.LevelEditorSubsystem)
u.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')
# expected size in metres (Z, or Y for the cable) -> import scale is measured, not assumed
NAMES = {'SM_LiftTower_A': 14.32, 'SM_LiftTower_B': 9.32, 'SM_LiftChair_Red': 2.3, 'SM_LiftChair_Riders': 2.3,
         'SM_LiftCable': 10.0, 'SM_LiftTerminal': 4.03}
START, END, SIDE_Y, SPAN = 106500.0, 5000.0, 4800.0, 11000.0   # cm; line runs from base towards the summit
ARM, CABLE_Z = 350.0, 1380.0                                   # sheave offset and cable height on tower A (cm)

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
        size = (e.y if n == 'SM_LiftCable' else e.z) * 2
        fix[n] = metres * 100.0 / size          # 1.0 when the import is already centimetres
        u.log('LIFTCHK %s size=%.2f fix=%.3f' % (n, size, fix[n]))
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
    mountain = next(a for a in actors.get_all_level_actors() if a.get_actor_label() == 'Vento_Mountain')
    ground = Ground(mountain)
    n = int((START-END)//SPAN)
    pts = []
    for i in range(n+1):
        x = START - i*SPAN
        y = SIDE_Y + 600*math.sin(i*.7)
        z = ground(x, y); need(z is not None, 'no ground at %d,%d' % (x, y))
        pts.append((x, y, z))
    T = {k: [] for k in NAMES}
    V = u.Vector
    def xf(name, loc, yaw, pitch=0.0, sy=1.0):
        f = fix[name]
        T[name].append(u.Transform(V(*loc), u.Rotator(0, pitch, yaw), V(f, f*sy, f)))
    # towers (arm along local X, line along local Y)
    for i, (x, y, z) in enumerate(pts):
        j = min(i+1, n); dx, dy = pts[j][0]-pts[max(j-1, 0)][0], pts[j][1]-pts[max(j-1, 0)][1]
        yaw = math.degrees(math.atan2(dy, dx)) - 90.0
        xf('SM_LiftTower_A' if i % 3 else 'SM_LiftTower_B', (x, y, z-30), yaw)
        pts[i] = (x, y, z, math.radians(yaw))
    # two cables (up and down line) and chairs
    rng = random.Random(5)
    for i in range(n):
        x0, y0, z0, yw = pts[i]; x1, y1, z1, _ = pts[i+1]
        px, py = -math.sin(yw), math.cos(yw)                        # unused direction guard
        ux, uy = x1-x0, y1-y0; L = math.hypot(ux, uy); ux, uy = ux/L, uy/L
        rx, ry = -uy, ux                                             # right of travel (local +X)
        h0 = CABLE_Z if i % 3 else CABLE_Z - 500
        h1 = CABLE_Z if (i+1) % 3 else CABLE_Z - 500
        for side in (1, -1):
            a = V(x0+rx*ARM*side, y0+ry*ARM*side, z0+h0); b = V(x1+rx*ARM*side, y1+ry*ARM*side, z1+h1)
            d = b-a; ln = d.length(); yaw = math.degrees(math.atan2(d.y, d.x)) - 90.0
            pitch = math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))
            f = fix['SM_LiftCable']
            T['SM_LiftCable'].append(u.Transform((a+b)*.5, u.Rotator(0, pitch, yaw), V(f, ln/1000.0*f, f)))
            for k in range(1, int(ln//2800)+1):
                t = k*2800/ln
                p = a+(b-a)*t
                name = 'SM_LiftChair_Riders' if rng.random() < .4 else 'SM_LiftChair_Red'
                cy = yaw + (0 if side > 0 else 180)
                xf(name, (p.x, p.y, p.z), cy)
    holder = make_holder('Vento_ChairLift')
    for name, tr in T.items():
        if tr: add_comp(holder, meshes[name], tr)
    need(levels.save_current_level(), 'save')
    u.log('VENTO_LIFT_PLACED towers=%d cables=%d chairs=%d' % (len(T['SM_LiftTower_A'])+len(T['SM_LiftTower_B']), len(T['SM_LiftCable']),
          len(T['SM_LiftChair_Red'])+len(T['SM_LiftChair_Riders'])))

main()
