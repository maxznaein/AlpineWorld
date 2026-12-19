"""Build Suncrest's shared snow jump in UE 5.9. Run with plain Python for geometry checks."""
import math

PARK = (38000.0, 46000.0, 54000.0, 62000.0)
TARGET = '/Game/AlpineWorld/Park/SM_Kicker'
GRADE = .21
LIP = 260.0                 # vertical cm above the piste, also the mesh pivot
TAKEOFF, LANDING = 25.0, 26.0
WALL_RUN, WALL_DROP = 60.0, 125.0
TABLE_END, KNUCKLE_RADIUS = 600.0, 400.0
HALF_WIDTH, LANDING_HALF_WIDTH = 300.0, 400.0
FLARE = .70                 # horizontal cm per vertical cm of side wall
END_X = 3650.0              # continue the landing underground for steeper sites


def need(ok, message):
    if not ok:
        raise RuntimeError(message)


def piste_y(x):
    return -600.0 + (x - 34000.0) * .0351


def profile():
    """Local (X,Z) in cm relative to lip snow. A circle tangent to both grades."""
    a, b = -math.atan(GRADE), math.radians(TAKEOFF)
    radius = LIP / (math.cos(a) - math.cos(b) + GRADE * (math.sin(b) - math.sin(a)))
    points = []
    for i in range(49):
        t = a + (b - a) * i / 48
        points.append((radius * (math.sin(t) - math.sin(b)),
                       LIP + radius * (math.cos(b) - math.cos(t))))
    table = LIP - WALL_DROP
    points.extend([(WALL_RUN, table), (TABLE_END, table)])
    angle = math.radians(LANDING)
    for i in range(1, 17):
        t = angle * i / 16
        points.append((TABLE_END + KNUCKLE_RADIUS * math.sin(t),
                       table - KNUCKLE_RADIUS * (1 - math.cos(t))))
    x, z = points[-1]
    toe = (z + x * math.tan(angle)) / (math.tan(angle) - GRADE)
    points.append((toe, -GRADE * toe))
    return points


def geometry(points):
    # Extend the same straight face past the nominal intersection. Otherwise the
    # 31% piste at jump 2 would expose a step down at the end of the mesh.
    x, z = points[-1]
    need(END_X > x, 'Landing extension too short')
    end = (END_X, z - (END_X - x) * math.tan(math.radians(LANDING)))
    vertices, triangles = [], []

    def quad(a, b, c, d):
        # UE GeometryCore uses edge2 cross edge1.
        triangles.extend([(a, b, c), (a, c, d)])

    for x, z in points + [end]:
        fraction = min(1, max(0, (x - WALL_RUN) / (TABLE_END - WALL_RUN)))
        w = HALF_WIDTH + fraction * (LANDING_HALF_WIDTH - HALF_WIDTH)
        base = -.32 * x - 200
        need(base < z, 'Underside crosses the top')
        foot = w + FLARE * (z - base)
        i = len(vertices)
        vertices.extend([(x, -w, z - LIP), (x, w, z - LIP),
                         (x, foot, base - LIP), (x, -foot, base - LIP)])
        if i:
            for j in range(4):
                a, b = i + j, i + (j + 1) % 4
                quad(a - 4, b - 4, b, a)
    quad(3, 2, 1, 0)
    quad(i, i + 1, i + 2, i + 3)
    return vertices, triangles


def self_check(points):
    # Linear chords against linear snow: endpoints bound the entire interval.
    clearance = [z + GRADE * x for x, z in points]
    need(abs(clearance[0]) < 1e-6 and abs(clearance[-1]) < 1e-6, 'Bad snow joins')
    need(min(clearance) >= -1e-6, 'Profile dips below snow')
    need(any(abs(x) < 1e-6 and abs(z - LIP) < 1e-6 for x, z in points), 'Bad lip')
    need(all(p[0] < q[0] for p, q in zip(points, points[1:])), 'Overhang')
    slopes = [(v - z) / (u - x) for (x, z), (u, v) in zip(points, points[1:]) if u <= 1e-6]
    need(all(a < b for a, b in zip(slopes, slopes[1:])) and 0 < slopes[-1] < .5,
         'Bad transition or play_vento.py would zero launch velocity')
    vertices, triangles = geometry(points)
    edges = set()
    for a, b, c in triangles:
        for edge in ((a, b), (b, c), (c, a)):
            need(edge not in edges, 'Duplicate oriented edge')
            edges.add(edge)
    need(all((b, a) in edges for a, b in edges), 'Open mesh')
    return vertices, triangles


def fit(height, x, start):
    """Match the lip and foot without changing either circular arc or the lip tangent."""
    y = piste_y(x)
    snow = height(x, y)
    need(snow is not None, f'No strip at lip {x}')
    z = snow + LIP
    # The fourth approach grazes the low-Y strip edge. Aim slightly across
    # the run there so its foot centre still samples the strip.
    yaw = math.radians(-4) if x == PARK[-1] else math.atan(.0351)
    c, s = math.cos(yaw), math.sin(yaw)
    fx, fz = start[0], start[1] - LIP
    roll = 0.0

    def gap(scale, across):
        # UE positive roll lowers +Y. Scale X and Z together, keep width fixed.
        dx = scale * fx
        dy = across * math.cos(roll) + scale * fz * math.sin(roll)
        dz = scale * fz * math.cos(roll) - across * math.sin(roll)
        ground = height(x + c * dx - s * dy, y + s * dx + c * dy)
        return None if ground is None else z + dz - ground

    def solve():
        lo, hi = .6, 1.8
        for _ in range(22):
            scale = (lo + hi) / 2
            delta = gap(scale, 0)
            need(delta is not None, f'Foot off strip at {x}')
            if delta > -1.5:     # small inset prevents a proud leading edge
                lo = scale
            else:
                hi = scale
        return scale

    scale = solve()
    left, right = gap(scale, -HALF_WIDTH), gap(scale, HALF_WIDTH)
    need(right is not None, f'No strip on high-Y side at {x}')
    roll = math.atan((right - gap(scale, 0)) / HALF_WIDTH if left is None
                     else (right - left) / (2 * HALF_WIDTH))
    scale = solve()
    gaps = [gap(scale, HALF_WIDTH * j / 12) for j in range(-12, 13)]
    worst = max(abs(d) for d in gaps if d is not None)
    need(worst <= 5 and abs(roll) < math.radians(5), f'Foot fit failed at {x}: {worst:.2f} cm')
    return (x, y, z), math.degrees(roll), math.degrees(yaw), scale, worst


def build_mesh(u, vertices, triangles, snow):
    assets = u.EditorAssetLibrary
    flag = u.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE
    dynamic = u.DynamicMesh()
    buffers = u.GeometryScriptSimpleMeshBuffers()
    buffers.vertices = [u.Vector(*p) for p in vertices]
    buffers.triangles = [u.IntVector(*t) for t in triangles]
    # the piste material expects the strip's own UVs: u across its 23.4 m width, v along its 1020 m length. Metre UVs tiled the grooves ~500x too small, which read as a pale slab (r65)
    buffers.uv0 = [u.Vector2D(.5 + y / 2340, (x - .2 * z) / 102000) for x, y, z in vertices]
    u.GeometryScript_MeshEdits.append_buffers_to_mesh(dynamic, buffers)
    need(dynamic.get_triangle_count() == len(triangles), 'Incomplete kicker mesh')
    # Smooth the two arcs, keep the lip and side-wall creases sharp.
    u.GeometryScript_Normals.compute_split_normals(
        dynamic, u.GeometryScriptSplitNormalsOptions(), u.GeometryScriptCalculateNormalsOptions())
    if assets.does_asset_exist(TARGET):
        mesh = u.load_asset(TARGET)
        need(isinstance(mesh, u.StaticMesh), 'Expected static mesh at ' + TARGET)
    else:
        create = u.GeometryScriptCreateNewStaticMeshAssetOptions(
            enable_collision=True, collision_mode=flag, enable_recompute_tangents=True)
        mesh, outcome = u.GeometryScript_NewAssetUtils.create_new_static_mesh_asset_from_mesh(
            dynamic, TARGET, create)
        need(mesh and outcome == u.GeometryScriptOutcomePins.SUCCESS, 'Cannot create ' + TARGET)
    need(mesh.get_path_name().split('.')[0] == TARGET, 'Unexpected mesh path')
    options = u.GeometryScriptCopyMeshToAssetOptions(
        enable_recompute_normals=False, enable_recompute_tangents=True, replace_materials=True,
        new_materials=[snow], new_material_slot_names=['Snow'], emit_transaction=False)
    _, outcome = u.GeometryScript_AssetUtils.copy_mesh_to_static_mesh(
        dynamic, mesh, options, u.GeometryScriptMeshWriteLOD())
    need(outcome == u.GeometryScriptOutcomePins.SUCCESS, 'Cannot write kicker LOD0')
    need(mesh.get_num_triangles(0) == len(triangles) and mesh.get_num_sections(0) == 1
         and mesh.get_material(0) == snow, 'Bad kicker LOD0 or snow slot')
    body = mesh.get_editor_property('body_setup')
    need(body, 'No kicker physics body')
    body.set_editor_property('collision_trace_flag', flag)
    need(body.get_editor_property('collision_trace_flag') == flag, 'No complex kicker collision')
    need(assets.save_loaded_asset(mesh, False), 'Cannot save ' + TARGET)
    return mesh


def main():
    points = profile()
    vertices, triangles = self_check(points)
    try:
        import unreal as u
    except ModuleNotFoundError as exc:
        if exc.name != 'unreal':
            raise
        print(f'Profile OK: foot={points[0]}, toe={points[-1]}, triangles={len(triangles)}')
        return

    kit = {}
    with open('C:/AlpineWorld/Unreal/Tools/place_vento_snowkit.py', encoding='utf-8') as source:
        exec(source.read().split('def piste_edges')[0], kit)
    levels, eas = kit['levels'], kit['actors']
    need(levels.load_level(kit['MAP']), 'Cannot load Suncrest')
    actors = {}
    for actor in eas.get_all_level_actors():
        label = actor.get_actor_label()
        if label.startswith('Vento_Park_'):
            need(eas.destroy_actor(actor), 'Cannot remove ' + label)
        else:
            actors[label] = actor
    strip = actors['Suncrest_Strip']
    height = kit['Ground'](strip)
    snow = strip.static_mesh_component.get_material(0)   # lead: the piste's own groomed snow, the plain drift snow read as a pale slab (r65)
    need(snow, 'No park snow material')
    placements = [fit(height, x, points[0]) for x in PARK]
    mesh = build_mesh(u, vertices, triangles, snow)
    for i, (pos, roll, yaw, scale, worst) in enumerate(placements):
        label = 'Vento_Park_Kicker_%d' % i
        actor = eas.spawn_actor_from_class(u.StaticMeshActor, u.Vector(*pos),
                                           u.Rotator(roll=roll, pitch=0, yaw=yaw))
        need(actor, 'Cannot spawn ' + label)
        actor.set_actor_label(label)
        actor.set_folder_path('SnowPark')
        actor.set_actor_scale3d(u.Vector(scale, 1, scale))
        comp = actor.static_mesh_component
        comp.set_static_mesh(mesh)
        comp.set_material(0, snow)
        comp.set_collision_profile_name('BlockAll')
        comp.set_collision_enabled(u.CollisionEnabled.QUERY_AND_PHYSICS)
        actual = actor.get_actor_location()
        size = actor.get_actor_scale3d()
        rotation = actor.get_actor_rotation()
        need(math.dist((actual.x, actual.y, actual.z), pos) < .1
             and math.dist((size.x, size.y, size.z), (scale, 1, scale)) < .0001
             and math.dist((rotation.roll, rotation.pitch, rotation.yaw), (roll, 0, yaw)) < .01,
             'Bad transform for ' + label)
        need(actor.get_actor_label() == label and comp.static_mesh == mesh and comp.get_material(0) == snow
             and comp.get_collision_enabled() == u.CollisionEnabled.QUERY_AND_PHYSICS, 'Bad ' + label)
        u.log(f'PARK {label} lip={pos} scaleXZ={scale:.4f} roll={roll:.2f} yaw={yaw:.2f} '
              f'max_strip_gap_cm={worst:.2f} material={snow.get_name()}')
    need(levels.save_current_level(), 'Cannot save Suncrest')
    u.log('VENTO_PARK_OK kickers=%d' % len(placements))


if __name__ == '__main__':
    main()
