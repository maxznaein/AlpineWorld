"""Import SM_VentoRock_A..D, scatter them (and a few more tiny ones) around the Suncrest piste and base apron.
Run: Docs/agent-notes/run_ue.cmd <abs path> name   Marker VENTO_ROCKS_PLACED."""
import math, os, random
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Props/Rocks'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), 'SourceArt', 'Vento', 'Rocks')
HISM = u.HierarchicalInstancedStaticMeshComponent
eal, actors, levels = u.EditorAssetLibrary, u.get_editor_subsystem(u.EditorActorSubsystem), u.get_editor_subsystem(u.LevelEditorSubsystem)
u.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')

def need(ok, msg):
    if not ok: raise RuntimeError(msg)

def import_rocks():
    tasks = []
    for n in 'ABCD':
        t = u.AssetImportTask(); t.filename = os.path.join(SRC, 'SM_VentoRock_%s.fbx' % n)
        t.destination_path = DIR; t.replace_existing = True; t.automated = True; t.save = True
        o = u.FbxImportUI(); o.import_materials = False; o.import_textures = False; o.import_as_skeletal = False
        o.static_mesh_import_data.combine_meshes = True; o.static_mesh_import_data.import_uniform_scale = 100.0
        t.options = o; tasks.append(t)
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks(tasks)
    rock = u.load_asset('/Game/AlpineWorld/Materials/Vento/MI_Rock'); need(rock, 'MI_Rock')
    meshes = []
    for n in 'ABCD':
        m = u.load_asset('%s/SM_VentoRock_%s' % (DIR, n)); need(m, 'import ' + n)
        m.set_material(0, rock); eal.save_loaded_asset(m); meshes.append(m)
    return meshes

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

def main():
    need(levels.load_level(MAP), 'load level')
    meshes = import_rocks()
    all_actors = actors.get_all_level_actors()
    mountain = next(a for a in all_actors if a.get_actor_label() == 'Vento_Mountain')
    ground = Ground(mountain)
    # keep-out: piste strip vertices (4 m cells) and every prop/building actor footprint
    blocked = set()
    strip = next(a for a in all_actors if a.get_actor_label().endswith('Suncrest_Strip'))
    m = strip.static_mesh_component.static_mesh
    sv = u.ProceduralMeshLibrary.get_section_from_static_mesh(m, 0, 0)[0]
    so = strip.get_actor_location()
    for p in sv:
        blocked.add((int((p.x+so.x)//600), int((p.y+so.y)//600)))
    boxes = []
    for a in all_actors:
        lab = a.get_actor_label()
        if isinstance(a, u.StaticMeshActor) and a is not mountain and a is not strip and 'Forest' not in lab and 'Strip' not in lab:
            c, e = a.get_actor_bounds(False)
            if e.x < 15000: boxes.append((c.x, c.y, e.x+900, e.y+900))
    def free(x, y):
        gx, gy = int(x//600), int(y//600)
        if any((gx+i, gy+j) in blocked for i in (-1, 0, 1) for j in (-1, 0, 1)): return False
        return not any(abs(x-cx) < ex and abs(y-cy) < ey for cx, cy, ex, ey in boxes)
    # sample positions in the base apron and along the piste edges (cm, world)
    rng = random.Random(77)
    xs = [v[0] for v in ground.v]; ys = [v[1] for v in ground.v]
    inst = [[] for _ in meshes]
    sv_pts = [((p.x+so.x), (p.y+so.y)) for p in list(sv)[::7]]
    tries = placed = 0
    while placed < 220 and tries < 60000:
        tries += 1
        if rng.random() < 1.01:  # piste-edge band only (open base apron stays clean)
            px, py = rng.choice(sv_pts); ang = rng.uniform(0, 6.283); r = rng.uniform(1300, 2600)
            x, y = px+r*math.cos(ang), py+r*math.sin(ang)
        else:                    # open base apron
            x, y = rng.uniform(98000, 118000), rng.uniform(-14000, 16000)
        if not free(x, y): continue
        z = ground(x, y)
        if z is None: continue
        k = rng.randrange(4); s = 100.0 * rng.choice((.3, .45, .6, .8, 1.2, 1.8)) * rng.uniform(.85, 1.2)  # meshes import at 1 cm per metre
        inst[k].append(u.Transform(u.Vector(x, y, z), u.Rotator(rng.uniform(-8, 8), rng.uniform(-8, 8), rng.uniform(0, 360)),
                                   u.Vector(s, s*rng.uniform(.8, 1.2), s*rng.uniform(.7, 1.1))))
        placed += 1
    for old in [a for a in actors.get_all_level_actors() if a.get_actor_label() == 'Vento_Rocks']:
        actors.destroy_actor(old)
    holder = actors.spawn_actor_from_class(u.Actor, u.Vector(0, 0, 0)); holder.set_actor_label('Vento_Rocks')
    sub = u.get_engine_subsystem(u.SubobjectDataSubsystem)
    root = sub.k2_gather_subobject_data_for_instance(holder)[0]
    for k, mesh in enumerate(meshes):
        h, why = sub.add_new_subobject(u.AddNewSubobjectParams(parent_handle=root, new_class=HISM))
        lib = u.SubobjectDataBlueprintFunctionLibrary
        comp = lib.get_object(lib.get_data(h)); need(comp, str(why))
        comp.set_static_mesh(mesh); comp.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
        comp.set_cull_distances(0, 90000); comp.add_instances(inst[k], False, True)
    need(levels.save_current_level(), 'save')
    u.log('VENTO_ROCKS_PLACED rocks=%d tries=%d' % (placed, tries))

main()
