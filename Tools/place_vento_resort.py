"""Places the Vento resort in L_Suncrest: base station, groomer shed + two groomers, gondola towers and cabins,
safety nets along the middle third of the piste, and the forest (one instanced actor per tree type).
Inputs: the pads and gondola line of make_vento_mountain.py (Unreal cm, below), the props of import_vento_props.py,
<Kit>/strip.json (piste edges, read only) and SourceArt/Vento/vento_trees.csv (make_vento_tree_points.py).
Run import_vento_terrain.py and import_vento_props.py first, then headless:
UnrealEditor-Cmd.exe AlpineWorld.uproject -run=pythonscript -script=Tools/place_vento_resort.py -unattended
Safe to re-run: every actor it placed has a label starting with `Resort_` and is removed first.
Ground heights come from line traces against the Vento_Mountain actor's complex collision; if traces do not hit
in this process the script falls back to the mountain's vertex grid (it logs which one it used)."""
import csv, json, math, os, unreal

ROOT = '/Game/AlpineWorld'
MAP = ROOT + '/Mountains/Vento/Suncrest/L_Suncrest'
PROPS = ROOT + '/Props/Vento/'
PROJECT = unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir())
TREES_CSV = os.path.join(PROJECT, 'SourceArt', 'Vento', 'vento_trees.csv')
STRIP_JSON = os.path.normpath(os.path.join(PROJECT, '..', 'Kit', 'AlpineWorld-Kit', 'strip.json'))
PREFIX = 'Resort_'
MOUNTAIN_LABEL = 'Vento_Mountain'
TRACE_TOP, TRACE_BOTTOM = 200000.0, -200000.0

# make_vento_mountain.py, reported in Unreal cm: centre x, y, z, size x, y
PADS = {'summit_station': (-4000, 0, 0, 4000, 3000), 'gondola_top': (-4000, -7800, 0, 3000, 2400),
        'base_station': (110000, -2400, -23200, 12000, 8000), 'car_park_road': (129000, -1000, -23450, 16000, 5000),
        'groomer_shed': (107500, 8500, -23250, 5000, 3000), 'beginner_shelf': (85000, 15000, -20011, 15000, 8000)}
GONDOLA_BASE, GONDOLA_TOP = (108500.0, -6000.0), (-4000.0, -7800.0)

# Prop conventions (make_vento_props.py, Blender metres, Unreal Y = -Blender Y): origin at ground centre, line /
# travel / long axis along X. Base station: gondola bay x 12..29 m, bullwheel at local x 20 m.
BULLWHEEL_LOCAL_X = 2000.0
STATION_CABLE_Z = 650.0           # bullwheel at 6.2-6.55 m, station rails 6.9 m
TOP_CABLE_Z = 650.0               # no top-station building yet: the line ends 6.5 m above the gondola_top pad
TOWER_CABLE_Z = 1700.0            # sheaves at 16.78 m + 0.27 m radius
TOWER_SHEAVE_Y = 320.0            # sheave beams at +-3.2 m
TOWER_MAX_Z_SCALE = 2.0
CABIN_HEIGHT = 413.0              # SM_GondolaCabin: bottom at 0, hanger top at 4.13 m
CABIN_CLEARANCE = 300.0           # wanted gap between a cabin's floor and the ground
SPAN_TARGET = 17500.0             # towers every ~150-200 m
NET_OFFSET = 150.0                # nets 1.5 m outside the piste edge
NET_SPACING = 1000.0              # SM_SafetyNetSection is ~10 m long
TREE_SINK = 30.0                  # trees stand on mesh vertices; sink a little so no root floats on a slope
TREE_CLEAR_MARGIN = 600.0         # keep trees this far from building footprints

eal = unreal.EditorAssetLibrary
les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
V = unreal.Vector


def load(name):
    mesh = unreal.load_asset(PROPS + name)
    assert mesh, name + ' missing; run import_vento_props.py first'
    return mesh


def yaw_deg(dx, dy):
    return math.degrees(math.atan2(dy, dx))


# ---- level, cleanup ---------------------------------------------------------------------------------------------
assert les.load_level(MAP), 'load L_Suncrest failed'
removed = 0
for a in eas.get_all_level_actors():
    if a.get_actor_label().startswith(PREFIX):
        eas.destroy_actor(a)
        removed += 1
actors = eas.get_all_level_actors()
mountain = next((a for a in actors if a.get_actor_label() == MOUNTAIN_LABEL), None)
assert mountain, 'Vento_Mountain actor missing; run import_vento_terrain.py first'
world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
ignore = [a for a in actors if a != mountain]


# ---- ground height: trace, else the mountain's vertex grid -------------------------------------------------------
def parse_hit(result):
    if result is None:
        return None
    if isinstance(result, tuple):
        result = next((r for r in result if isinstance(r, unreal.HitResult)), None)
        if result is None:
            return None
    items = result.to_tuple()
    point = next((i for i in items if isinstance(i, unreal.Vector)), None)
    actor = next((i for i in items if isinstance(i, unreal.Actor)), None)
    if not items[0] or point is None:
        return None
    return point, actor


def trace_z(x, y):
    hit = parse_hit(unreal.SystemLibrary.line_trace_single(
        world, V(x, y, TRACE_TOP), V(x, y, TRACE_BOTTOM), unreal.TraceTypeQuery.ECC_VISIBILITY, True, ignore,
        unreal.DrawDebugTrace.NONE, True))
    if hit is None or (hit[1] is not None and hit[1] != mountain):
        return None
    return hit[0].z


class VertexGrid:
    """Height of the mountain's own triangles (the render mesh = its complex collision): a point-in-triangle search
    through a hash grid, then barycentric Z. Used when traces return nothing (UE 5.9 commandlet: they do)."""
    CELL = 1000.0

    def __init__(self):
        mesh = mountain.static_mesh_component.static_mesh
        verts, tris = unreal.ProceduralMeshLibrary.get_section_from_static_mesh(mesh, 0, 0)[:2]
        off = mountain.get_actor_location()
        self.v = [(p.x + off.x, p.y + off.y, p.z + off.z) for p in verts]
        self.t = [(tris[i], tris[i + 1], tris[i + 2]) for i in range(0, len(tris), 3)]
        self.cells = {}
        c = self.CELL
        for k, (a, b, d) in enumerate(self.t):
            xs = (self.v[a][0], self.v[b][0], self.v[d][0])
            ys = (self.v[a][1], self.v[b][1], self.v[d][1])
            for gx in range(int(math.floor(min(xs) / c)), int(math.floor(max(xs) / c)) + 1):
                for gy in range(int(math.floor(min(ys) / c)), int(math.floor(max(ys) / c)) + 1):
                    self.cells.setdefault((gx, gy), []).append(k)
        unreal.log('VENTO_RESORT_GROUND vertex_grid verts=%d tris=%d cells=%d' % (len(self.v), len(self.t), len(self.cells)))

    def __call__(self, x, y):
        key = (int(math.floor(x / self.CELL)), int(math.floor(y / self.CELL)))
        for k in self.cells.get(key, ()):
            (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) = (self.v[i] for i in self.t[k])
            det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if det == 0:
                continue
            l0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / det
            l1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / det
            l2 = 1 - l0 - l1
            if min(l0, l1, l2) >= -1e-6:
                return l0 * z0 + l1 * z1 + l2 * z2
        raise ValueError('(%.0f, %.0f) is outside the mountain mesh' % (x, y))


probe = trace_z(PADS['base_station'][0], PADS['base_station'][1])
if probe is not None:
    GROUND_SOURCE = 'trace'
    misses = [0]

    def ground(x, y):
        z = trace_z(x, y)
        if z is None:
            misses[0] += 1
            z = fallback(x, y)
        return z
    fallback_grid = []

    def fallback(x, y):
        if not fallback_grid:
            fallback_grid.append(VertexGrid())
        return fallback_grid[0](x, y)
else:
    GROUND_SOURCE = 'vertex_grid'
    misses = [0]
    ground = VertexGrid()
unreal.log('VENTO_RESORT_GROUND source=%s probe_base_station_z=%s' % (GROUND_SOURCE, probe))

# ---- plan everything first (traces would otherwise hit the newly placed props) ---------------------------------
plan = []                                     # (label, mesh name, location, rotator, scale, folder)
footprints = []                               # (cx, cy, half x, half y, yaw deg) kept clear of trees


def place(label, mesh, loc, rot=(0, 0, 0), scale=(1, 1, 1), folder='Resort'):
    plan.append((PREFIX + label, mesh, loc, rot, scale, folder))


def footprint_z(cx, cy, hx, hy, yaw):
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    zs = [ground(cx + c * u - s * v, cy + s * u + c * v) for u in (-hx, 0, hx) for v in (-hy, 0, hy)]
    return min(zs), max(zs)


# Base station: turned 180 deg so the gondola bay faces up the line (-X); the bullwheel sits on the line's base end.
line_dx, line_dy = GONDOLA_TOP[0] - GONDOLA_BASE[0], GONDOLA_TOP[1] - GONDOLA_BASE[1]
line_len = math.hypot(line_dx, line_dy)
line_yaw = yaw_deg(line_dx, line_dy)
st_yaw = line_yaw
ux, uy = line_dx / line_len, line_dy / line_len
st_x, st_y = GONDOLA_BASE[0] - ux * BULLWHEEL_LOCAL_X, GONDOLA_BASE[1] - uy * BULLWHEEL_LOCAL_X
station = load('SM_BaseStation')
sb = station.get_bounding_box()
st_lo, st_hi = footprint_z(st_x, st_y, (sb.max.x - sb.min.x) / 2, (sb.max.y - sb.min.y) / 2, st_yaw)
st_z = ground(st_x, st_y)
place('BaseStation', 'SM_BaseStation', (st_x, st_y, st_z), (0, 0, st_yaw), folder='Resort/Buildings')
footprints.append((st_x, st_y, (sb.max.x - sb.min.x) / 2, (sb.max.y - sb.min.y) / 2, st_yaw))
unreal.log('VENTO_RESORT_STATION at=(%.0f, %.0f, %.0f) yaw=%.1f ground_under_footprint=[%.0f, %.0f] bbox_y=[%.0f, %.0f]' % (
    st_x, st_y, st_z, st_yaw, st_lo, st_hi, sb.min.y, sb.max.y))

# Groomer shed on its pad (open bays face +Y in Unreal), two groomers parked in front of the outer bays, facing out.
sx, sy = PADS['groomer_shed'][0], PADS['groomer_shed'][1]
shed = load('SM_GroomerShed')
hb = shed.get_bounding_box()
sh_lo, sh_hi = footprint_z(sx, sy, (hb.max.x - hb.min.x) / 2, (hb.max.y - hb.min.y) / 2, 0)
place('GroomerShed', 'SM_GroomerShed', (sx, sy, ground(sx, sy)), folder='Resort/Buildings')
footprints.append((sx, sy, (hb.max.x - hb.min.x) / 2, (hb.max.y - hb.min.y) / 2, 0))
groomer = load('SM_Groomer')
gb = groomer.get_bounding_box()
front_y = sy + hb.max.y                       # open side of the shed
for i, bay_x in enumerate((-1240.0, 1240.0)):
    gx, gy = sx + bay_x, front_y + 150.0 - gb.min.x       # rear of the groomer 1.5 m out of the bay
    place('Groomer_%d' % (i + 1), 'SM_Groomer', (gx, gy, ground(gx, gy)), (0, 0, 90.0), folder='Resort/Buildings')
    footprints.append((gx, gy, (gb.max.x - gb.min.x) / 2, (gb.max.y - gb.min.y) / 2, 90.0))
unreal.log('VENTO_RESORT_SHED at=(%.0f, %.0f) ground_under_footprint=[%.0f, %.0f] groomers_front_y=%.0f' % (
    sx, sy, sh_lo, sh_hi, front_y))

# Gondola: towers evenly along the line; raise (scale Z) any tower whose spans would bring a cabin too close.
n_spans = max(1, round(line_len / SPAN_TARGET))
base_z = ground(*GONDOLA_BASE) + STATION_CABLE_Z
top_z = ground(*GONDOLA_TOP) + TOP_CABLE_Z
supports = [(0.0, base_z, None)]              # (distance along line, cable z, tower ground z)
for k in range(1, n_spans):
    d = line_len * k / n_spans
    gz = ground(GONDOLA_BASE[0] + ux * d, GONDOLA_BASE[1] + uy * d)
    supports.append((d, gz + TOWER_CABLE_Z, gz))
supports.append((line_len, top_z, None))
samples = []
d = 0.0
while d <= line_len:
    samples.append((d, ground(GONDOLA_BASE[0] + ux * d, GONDOLA_BASE[1] + uy * d)))
    d += 1000.0


def cable_at(d):
    for (d0, z0, _), (d1, z1, _) in zip(supports, supports[1:]):
        if d0 <= d <= d1:
            return z0 + (z1 - z0) * (d - d0) / (d1 - d0)
    return supports[-1][1]


for _ in range(20):                            # straight chords between sheaves (no sag modelled)
    worst = min(((cable_at(d) - CABIN_HEIGHT - gz) - CABIN_CLEARANCE, d) for d, gz in samples)
    if worst[0] >= 0:
        break
    k = next(i for i in range(len(supports) - 1) if supports[i][0] <= worst[1] <= supports[i + 1][0])
    raisable = [i for i in (k, k + 1) if supports[i][2] is not None and
                supports[i][1] - supports[i][2] < TOWER_CABLE_Z * TOWER_MAX_Z_SCALE - 1]
    if not raisable:                           # both ends at full height (or a station): add a tower at the low point
        gz = dict(samples)[worst[1]]
        supports.insert(k + 1, (worst[1], gz + TOWER_CABLE_Z, gz))
        continue
    for i in raisable:
        d0, z0, gz = supports[i]
        if gz is not None and z0 - gz < TOWER_CABLE_Z * TOWER_MAX_Z_SCALE:
            supports[i] = (d0, min(z0 - worst[0] + 50.0, gz + TOWER_CABLE_Z * TOWER_MAX_Z_SCALE), gz)
min_clear = min(cable_at(d) - CABIN_HEIGHT - gz for d, gz in samples)
tower_scales = []
for k, (d, cz, gz) in enumerate(supports[1:-1]):
    zs = (cz - gz) / TOWER_CABLE_Z
    tower_scales.append(zs)
    place('GondolaTower_%02d' % (k + 1), 'SM_GondolaTower',
          (GONDOLA_BASE[0] + ux * d, GONDOLA_BASE[1] + uy * d, gz), (0, 0, line_yaw), (1, 1, zs), 'Resort/Gondola')
# Cabins: one in the middle of each span, alternating between the two ropes (+-3.2 m).
lx, ly = -uy, ux
cabins = 0
for k, ((d0, _, _), (d1, _, _)) in enumerate(zip(supports, supports[1:])):
    d = (d0 + d1) / 2 + (d1 - d0) * (0.12 if k % 2 else -0.12)
    side = 1 if k % 2 else -1
    cx, cy = GONDOLA_BASE[0] + ux * d + lx * side * TOWER_SHEAVE_Y, GONDOLA_BASE[1] + uy * d + ly * side * TOWER_SHEAVE_Y
    place('GondolaCabin_%02d' % (k + 1), 'SM_GondolaCabin', (cx, cy, cable_at(d) - CABIN_HEIGHT),
          (0, 0, line_yaw if side > 0 else line_yaw + 180.0), folder='Resort/Gondola')
    cabins += 1
unreal.log('VENTO_RESORT_GONDOLA length_m=%.0f spans=%d nominal_span_m=%.0f towers=%d tower_z_scales=%s cabins=%d '
           'cabin_floor_min_clearance_m=%.1f base_cable_z=%.0f top_cable_z=%.0f' % (
               line_len / 100, len(supports) - 1, line_len / n_spans / 100, len(supports) - 2,
               ','.join('%.2f' % s for s in tower_scales), cabins, min_clear / 100, base_z, top_z))

# Safety nets: piste edges (strip.json columns 0 and 32) on the middle third, 1.5 m outward, a post every 10 m.
with open(STRIP_JSON, encoding='utf8') as f:
    rows = json.load(f)
n = len(rows)
thirds = [(0, n // 3), (n // 3, 2 * n // 3), (2 * n // 3, n - 1)]
grades = []
for a, b in thirds:
    c0, c1 = rows[a][16], rows[b][16]
    grades.append(math.degrees(math.atan2(c0[2] - c1[2], math.hypot(c1[0] - c0[0], c1[1] - c0[1]))))
net_rows = range(thirds[1][0], thirds[1][1] + 1)
section = load('SM_SafetyNetSection')
nb = section.get_bounding_box()
net_len_mesh = nb.max.x - nb.min.x
nets = posts = 0
for side, col in (('L', 0), ('R', 32)):
    edge = []
    for r in net_rows:
        ex, ey, _ = rows[r][col]
        mx, my, _ = rows[r][16]
        ox, oy = ex - mx, ey - my
        ol = math.hypot(ox, oy) or 1.0
        edge.append((ex + ox / ol * NET_OFFSET, ey + oy / ol * NET_OFFSET))
    pts = [edge[0]]                                  # resample the polyline every NET_SPACING
    carry = 0.0
    for (x0, y0), (x1, y1) in zip(edge, edge[1:]):
        seg = math.hypot(x1 - x0, y1 - y0)
        t = NET_SPACING - carry
        while t <= seg:
            pts.append((x0 + (x1 - x0) * t / seg, y0 + (y1 - y0) * t / seg))
            t += NET_SPACING
        carry = seg - (t - NET_SPACING)
    pts = [(x, y, ground(x, y)) for x, y in pts]
    for i, (x, y, z) in enumerate(pts):
        place('NetPost_%s_%03d' % (side, i), 'SM_SafetyNetPost', (x, y, z), folder='Resort/Nets')
        posts += 1
    for i, ((x0, y0, z0), (x1, y1, z1)) in enumerate(zip(pts, pts[1:])):
        h = math.hypot(x1 - x0, y1 - y0)
        yaw = yaw_deg(x1 - x0, y1 - y0)
        pitch = math.degrees(math.atan2(z1 - z0, h))
        length = math.hypot(h, z1 - z0)
        mid = ((sum(v) / 2) for v in ((x0, x1), (y0, y1), (z0, z1)))
        place('Net_%s_%03d' % (side, i), 'SM_SafetyNetSection', tuple(mid), (0, pitch, yaw),
              (length / net_len_mesh, 1, 1), 'Resort/Nets')
        nets += 1
unreal.log('VENTO_RESORT_NETS strip_rows=%d net_rows=%d..%d grade_deg_thirds=%s sections=%d posts=%d' % (
    n, net_rows[0], net_rows[-1], ','.join('%.1f' % g for g in grades), nets, posts))

# ---- spawn the single props --------------------------------------------------------------------------------------
meshes = {}
for label, name, loc, rot, scale, folder in plan:
    if name not in meshes:
        meshes[name] = load(name)
    a = eas.spawn_actor_from_class(unreal.StaticMeshActor, V(*loc), unreal.Rotator(*rot))
    assert a, 'spawn failed for ' + label
    a.static_mesh_component.set_static_mesh(meshes[name])
    a.set_actor_scale3d(V(*scale))
    a.set_actor_label(label)
    a.set_folder_path(folder)


# ---- forest: one actor per tree type with a HierarchicalInstancedStaticMeshComponent ---------------------------
def add_hism(actor):
    """Returns (component, method). The SubobjectDataSubsystem adds it as a saved instance component."""
    try:
        sds = unreal.get_engine_subsystem(unreal.SubobjectDataSubsystem)
        if sds:
            handles = sds.k2_gather_subobject_data_for_instance(actor)
            params = unreal.AddNewSubobjectParams(parent_handle=handles[0],
                                                  new_class=unreal.HierarchicalInstancedStaticMeshComponent,
                                                  blueprint_context=None)
            handle, reason = sds.add_new_subobject(params)
            lib = unreal.SubobjectDataBlueprintFunctionLibrary
            comp = lib.get_object(lib.get_data(handle))
            if comp:
                return comp, 'SubobjectDataSubsystem'
            unreal.log_warning('VENTO_RESORT_FOREST subobject add failed: %s' % reason)
    except Exception as err:
        unreal.log_warning('VENTO_RESORT_FOREST SubobjectDataSubsystem: %s' % str(err)[:200])
    comp = actor.add_component_by_class(unreal.HierarchicalInstancedStaticMeshComponent, False, unreal.Transform(), False)
    return comp, 'add_component_by_class'


def in_footprint(x, y):
    for cx, cy, hx, hy, yaw in footprints:
        c, s = math.cos(math.radians(-yaw)), math.sin(math.radians(-yaw))
        u, v = c * (x - cx) - s * (y - cy), s * (x - cx) + c * (y - cy)
        if abs(u) < hx + TREE_CLEAR_MARGIN and abs(v) < hy + TREE_CLEAR_MARGIN:
            return True
    return False


drop = mountain.get_actor_location().z
trees = {}
cleared = 0
with open(TREES_CSV, newline='', encoding='utf8') as f:
    for row in csv.DictReader(f):
        x, y = float(row['x_cm']), float(row['y_cm'])
        if in_footprint(x, y):
            cleared += 1
            continue
        s = float(row['scale'])
        trees.setdefault(row['type'], []).append(unreal.Transform(
            V(x, y, float(row['z_cm']) + drop - TREE_SINK), unreal.Rotator(0, 0, float(row['yaw_deg'])), V(s, s, s)))
forest_counts, method = {}, None
for name in sorted(trees):
    actor = eas.spawn_actor_from_class(unreal.Actor, V(0, 0, 0))
    assert actor, 'spawn failed for forest actor ' + name
    actor.set_actor_label(PREFIX + 'Forest_' + name)
    actor.set_folder_path('Resort/Forest')
    comp, method = add_hism(actor)
    assert comp, 'could not add an instanced component to ' + name
    comp.set_static_mesh(load(name))
    comp.add_instances(trees[name], False, True)
    forest_counts[name] = comp.get_instance_count()
unreal.log('VENTO_RESORT_FOREST method=%s csv_rows=%d cleared_near_buildings=%d %s' % (
    method, sum(len(v) for v in trees.values()) + cleared, cleared,
    ' '.join('%s=%d' % kv for kv in forest_counts.items())))

assert les.save_current_level(), 'save failed'

# ---- verify by reloading the saved level ----------------------------------------------------------------------
assert les.load_level(MAP), 'reload failed'
kinds, reloaded_trees = {}, {}
for a in eas.get_all_level_actors():
    label = a.get_actor_label()
    if not label.startswith(PREFIX):
        continue
    if label.startswith(PREFIX + 'Forest_'):
        comp = a.get_component_by_class(unreal.HierarchicalInstancedStaticMeshComponent)
        reloaded_trees[label[len(PREFIX) + 7:]] = comp.get_instance_count() if comp else -1
    else:
        kind = label[len(PREFIX):].rsplit('_', 1)[0] if label[-1].isdigit() else label[len(PREFIX):]
        kind = kind.split('_')[0]
        kinds[kind] = kinds.get(kind, 0) + 1
unreal.log('VENTO_RESORT_OK removed_previous=%d ground=%s trace_misses=%d %s trees=%d %s' % (
    removed, GROUND_SOURCE, misses[0], ' '.join('%s=%d' % kv for kv in sorted(kinds.items())),
    sum(v for v in reloaded_trees.values() if v > 0), ' '.join('%s=%d' % kv for kv in sorted(reloaded_trees.items()))))
