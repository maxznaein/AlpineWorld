"""Suncrest UE 5.9 editor pass. Reuse the installed V2 trees and animated crowd."""
from bisect import bisect_left, bisect_right
import json
import math
import os
import random

import unreal as u


MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
CROWD = '/Game/AlpineWorld/Characters/Crowd'
FOREST = 'Resort_Forest_V2_'
TREES = ('Spire', 'Drift', 'Ridge', 'Frost', 'Amber', 'Ochre')
FULL = 'Drift'  # Broad crown, heavy snow and low first boughs.
EXTRA = 'Vento_Trees_Extra'
PERSON = 'Vento_PersonX_'
HISM = u.HierarchicalInstancedStaticMeshComponent
OFF = u.CollisionEnabled.NO_COLLISION
SEED = 26036
START, END = 88000, 102000
INNER, OUTER = 1200, 6000
SPACING, ISOLATION = 420, 1500
HERO = (100462.5, -7962.8)  # V3 CSV survivor left of the r36 piste view
ROOT_SINK, BOOT_SINK = 30, 2


def need(ok, msg):
    if not ok:
        raise RuntimeError('VENTO_EXTRA ' + msg)


def one(actors, label):
    hits = [a for a in actors if a.get_actor_label() == label]
    need(len(hits) == 1, f'expected one {label}, found {len(hits)}')
    return hits[0]


def dist2(a, b):
    return (a[0]-b[0])**2 + (a[1]-b[1])**2


def segment2(x, y, ax, ay, bx, by):
    dx, dy = bx-ax, by-ay
    t = max(0, min(1, ((x-ax)*dx + (y-ay)*dy) / (dx*dx + dy*dy)))
    return (x-ax-t*dx)**2 + (y-ay-t*dy)**2


class Strip:
    """SnowKit min/max Y, retaining every cross-section for bend clearance."""
    def __init__(self, points):
        rows = {}
        for x, y in points:
            x = round(x, -2)   # lead fix: imported strip rows are not at bit-identical X; bin to 1 m
            lo, hi = rows.get(x, (y, y))
            rows[x] = min(lo, y), max(hi, y)
        rows = {x: r for x, r in rows.items() if r[0] < r[1]}
        self.xs = sorted(rows)
        self.rows = [rows[x] for x in self.xs]
        need(len(rows) > 10 and self.xs[0] <= START and self.xs[-1] >= END-1
             and all(lo < hi for lo, hi in self.rows), 'unexpected strip topology')

    def edge(self, x, y):
        i = min(len(self.xs)-1, max(1, bisect_left(self.xs, x)))
        t = (x-self.xs[i-1]) / (self.xs[i]-self.xs[i-1])
        lo, hi = [a+(b-a)*t for a, b in zip(self.rows[i-1], self.rows[i])]
        if lo <= y <= hi:
            return 0, 0
        side = -1 if y < lo else 1
        k = 0 if side < 0 else 1
        # No segment farther in X than this upper bound can be closer.
        radius = min(abs(y-lo), abs(y-hi))
        first = max(1, bisect_left(self.xs, x-radius))
        last = min(len(self.xs)-1, bisect_right(self.xs, x+radius))
        d2 = min(segment2(x, y, self.xs[j-1], self.rows[j-1][k],
                          self.xs[j], self.rows[j][k]) for j in range(first, last+1))
        return side, math.sqrt(d2)


def read_strip(actor):
    c = actor.static_mesh_component
    verts = u.ProceduralMeshLibrary.get_section_from_static_mesh(c.static_mesh, 0, 0)[0]
    xf = c.get_world_transform()
    return Strip((p.x, p.y) for p in map(xf.transform_location, verts))


class Ground:
    """Keep mask and positions in one LOD0 ID space, as in reshape_vento_rock_v4."""
    def __init__(self, mountain):
        c = mountain.static_mesh_component
        lod = u.GeometryScriptMeshReadLOD(lod_type=u.GeometryScriptLODType.SOURCE_MODEL)
        opts = u.GeometryScriptCopyMeshFromAssetOptions(request_tangents=False)
        mesh, outcome = u.GeometryScript_AssetUtils.copy_mesh_from_static_mesh(
            c.static_mesh, u.DynamicMesh(), opts, lod)
        need(outcome == u.GeometryScriptOutcomePins.SUCCESS, 'read mountain')
        q, lists = u.GeometryScript_MeshQueries, u.GeometryScript_List
        _, positions, gaps = q.get_all_vertex_positions(mesh, False)
        need(not gaps, 'sparse terrain vertices')
        _, colors, valid, gaps = u.GeometryScript_VertexColors.get_mesh_per_vertex_colors(mesh, False)
        need(valid and not gaps, 'missing mountain mask')
        _, triangles, gaps = q.get_all_triangle_indices(mesh, False)
        need(not gaps, 'sparse terrain triangles')
        xf = c.get_world_transform()
        points = [(p.x, p.y, p.z) for p in map(xf.transform_location,
                                              lists.convert_vector_list_to_array(positions))]
        mask = lists.convert_color_list_to_array(colors)
        need(len(mask) == len(points) and any(m.b > 0 for m in mask), 'invalid piste mask')
        # Sample actual vertices. The authored green fades almost to zero at the base.
        self.sites = [p for p, m in zip(points, mask)
                      if START <= p[0] <= 115000 and -16000 <= p[1] <= 8500
                      and m.g > 0 and m.b == 0 and m.r <= .5]
        # Only the plaza needs interpolation. Clip the triangle list to its vicinity.
        self.faces = []
        for tri in lists.convert_triangle_list_to_array(triangles):
            a, b, d = points[tri.x], points[tri.y], points[tri.z]
            if (min(a[0], b[0], d[0]) <= 114000 and max(a[0], b[0], d[0]) >= 106000
                    and min(a[1], b[1], d[1]) <= -7000 and max(a[1], b[1], d[1]) >= -11000):
                self.faces.append((a, b, d))
        need(self.faces and self.sites, 'empty ground or tree zone')

    def __call__(self, x, y):
        for (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) in self.faces:
            d = (y1-y2)*(x0-x2) + (x2-x1)*(y0-y2)
            if not d:
                continue
            a = ((y1-y2)*(x-x2) + (x2-x1)*(y-y2))/d
            b = ((y2-y0)*(x-x2) + (x0-x2)*(y-y2))/d
            if min(a, b, 1-a-b) >= -1e-6:
                return a*z0 + b*z1 + (1-a-b)*z2
        raise RuntimeError(f'no plaza ground at {x},{y}')


def obstacles(actors):
    boxes = []
    for actor in actors:
        if isinstance(actor, u.StaticMeshActor):
            center, extent = actor.get_actor_bounds(False)
            if extent.x < 15000 and extent.y < 15000 and center.x + extent.x >= START-600:
                boxes.append((center.x, center.y, extent.x, extent.y))
        elif actor.get_actor_label() == 'Vento_Rocks':
            for comp in actor.get_components_by_class(HISM):
                for i in range(comp.get_instance_count()):
                    p = comp.get_instance_transform(i, True).translation
                    boxes.append((p.x, p.y, 0, 0))
    return boxes


def clear_lifts(x, y):
    # Authored centre lines from place_vento_resort and place_vento_lift.
    # Include both travel directions, cabin/chair width and crown clearance.
    if segment2(x, y, 108500, -6000, -4000, -7800) < 1350**2:
        return False
    towers = [(106500-11000*i, 4800+600*math.sin(.7*i)) for i in range(3)]
    return all(segment2(x, y, *a, *b) >= 1150**2 for a, b in zip(towers, towers[1:]))


def candidates(sites, strip, boxes, existing):
    pools = {-1: [], 1: [], 0: []}
    for p in sorted(sites):
        x, y, _ = p
        if START <= x <= END and abs(y) <= 8800:
            side, clearance = strip.edge(x, y)
            if not INNER <= clearance <= OUTER:
                continue
        elif 103000 <= x <= 114500 and -15800 <= y <= -11000:
            side = 0  # behind the depot, ticket and patrol huts, outside the plaza
        else:
            continue
        if not clear_lifts(x, y):
            continue
        if any(abs(x-cx) < ex+520 and abs(y-cy) < ey+520 for cx, cy, ex, ey in boxes):
            continue
        if all(dist2(p, q) >= SPACING**2 for q in existing):
            pools[side].append(p)
    return pools


def clumps(pools, hero):
    rng = random.Random(SEED)
    layout = random.Random(SEED+1)
    result = []

    def plant(side, target, size, limit):
        pool = pools[side]
        best = []   # lead fix: plant the biggest clump that fits instead of failing the whole run
        # Pick a loose cluster around a real eligible stem, retrying sparse borders.
        for center in sorted(pool, key=lambda p: dist2(p, target)):
            if dist2(center, target) > limit**2:
                break
            nearby = [p for p in pool if dist2(center, p) <= 1250**2]
            rng.shuffle(nearby)
            group = [center]
            for p in nearby:
                if all(dist2(p, q) >= SPACING**2 for q in group):
                    group.append(p)
                    if len(group) == size:
                        result.append((side, group))
                        pools[side] = [v for v in pool if all(dist2(v, q) >= SPACING**2 for q in group)]
                        return
            if len(group) > len(best): best = group
        if len(best) >= 3:
            result.append((side, best))
            pools[side] = [v for v in pool if all(dist2(v, q) >= SPACING**2 for q in best)]
        u.log(f'VENTO_EXTRA warning: wanted {size} trees near {target} side {side}, planted {len(best) if len(best) >= 3 else 0}')

    plant(-1, hero, 7, 1100)
    for side in (-1, 1):
        sizes = [5, 7, 4, 8, 6, 3, 9, 5, 6, 8]  # 61, plus seven on each side
        if side == 1:
            sizes.append(7)
        layout.shuffle(sizes)
        for i, size in enumerate(sizes):
            x = START + (i+layout.uniform(.25, .75))*(END-START)/len(sizes)
            band = (3000, 4300) if i % 3 != 1 else (7000, 8000)
            y = side*layout.uniform(*band)
            plant(side, (x, y), size, 6500)
    for x, y, size in [(103700, -11400, 7), (106300, -13700, 6),
                       (109700, -14100, 5), (112900, -14000, 6)]:
        plant(0, (x, y), size, 3000)
    return result


def read_forest(actors):
    comps, meshes, nearby = {}, {}, []
    for name in TREES:
        comp = one(actors, FOREST+name).get_component_by_class(HISM)
        need(comp and comp.get_collision_enabled() == OFF, 'expected visual HISM ' + name)
        mesh = comp.get_editor_property('static_mesh')
        need(mesh and mesh.get_name() == 'SM_'+name, 'unexpected tree mesh ' + name)
        comps[name], meshes[name] = comp, mesh
        for i in range(comp.get_instance_count()):
            xf = comp.get_instance_transform(i, True)
            p = xf.translation
            if START-ISOLATION <= p.x <= 116000 and -17000 <= p.y <= 11000:
                nearby.append(((p.x, p.y), name, i, xf))
    need(nearby, 'no foreground trees')
    return comps, meshes, nearby


def foreground(nearby, strip):
    # Ignore the extra actor on repeat runs. Measure isolation in the original forest.
    hero = min((p for p, *_ in nearby), key=lambda p: dist2(p, HERO))
    need(dist2(hero, HERO) < 700**2, 'cannot identify the r36 fir')
    swaps = {}
    for p, name, i, xf in nearby:
        if name == FULL or not 94000 <= p[0] <= END or abs(p[1]) > 9000:
            continue
        if not INNER <= strip.edge(*p)[1] <= OUTER:
            continue
        if all(dist2(p, q) >= ISOLATION**2 for q, *_ in nearby if q != p):
            swaps.setdefault(name, []).append((i, xf))
    return hero, swaps


def apply_swaps(comps, swaps):
    # A HISM shares one mesh. Transfer just the isolated transforms to the
    # existing Drift HISM, preserving the original planting depth and total.
    additions = []
    for name, items in swaps.items():
        comp = comps[name]
        comp.modify()
        for i, xf in items:
            additions.append(xf)
            p = xf.translation
            u.log(f'VENTO_EXTRA foreground ({p.x:.1f},{p.y:.1f}) {name} -> {FULL}')
        need(comp.remove_instances([i for i, _ in items]), 'remove isolated ' + name)
    if additions:
        comps[FULL].modify()
        comps[FULL].add_instances(additions, False, True)


def tree_transforms(groups, meshes):
    rng = random.Random(SEED+2)
    bottom = {}
    for name, mesh in meshes.items():
        b = mesh.get_bounds()
        bottom[name] = b.origin.z-b.box_extent.z
    result = {}
    for side, group in groups:
        # A snow-heavy anchor, a shorter neighbour, then an uneven canopy.
        for i, (x, y, z) in enumerate(group):
            if i == 0:
                name, scale = FULL, rng.uniform(1.04, 1.26)
            elif i == 1:
                name, scale = rng.choice(('Frost', FULL)), rng.uniform(.6, .77)
            else:
                name = rng.choices((FULL, 'Frost', 'Ridge', 'Spire', 'Amber', 'Ochre'),
                                   weights=(37, 20, 16, 9, 11, 7))[0]
                scale = rng.triangular(.65, 1.32, .91)
            rot = u.Rotator(roll=rng.uniform(-2.5, 2.5), pitch=rng.uniform(-2.5, 2.5),
                            yaw=rng.uniform(0, 360))
            pos = u.Vector(x, y, z-ROOT_SINK-bottom[name]*scale)
            xf = u.Transform(pos, rot, u.Vector(scale, scale, scale))
            result.setdefault(name, []).append(xf)
    return result


def spawn_trees(editor, meshes, transforms):
    actor = editor.spawn_actor_from_class(u.Actor, u.Vector(0, 0, 0))
    need(actor, 'spawn tree holder')
    actor.set_actor_label(EXTRA)
    actor.set_folder_path('Resort/Forest')
    sub = u.get_engine_subsystem(u.SubobjectDataSubsystem)
    lib = u.SubobjectDataBlueprintFunctionLibrary
    for name, items in transforms.items():
        root = sub.k2_gather_subobject_data_for_instance(actor)[0]
        handle, reason = sub.add_new_subobject(u.AddNewSubobjectParams(parent_handle=root, new_class=HISM))
        comp = lib.get_object(lib.get_data(handle))
        need(comp, str(reason))
        comp.set_static_mesh(meshes[name])
        comp.set_collision_enabled(OFF)
        comp.set_cull_distances(180000, 220000)
        comp.add_instances(items, False, True)


def plaza(station):
    # Offsets in world cm on the -Y apron. Two pairs, four waiting, then family.
    s = station.get_actor_location()
    yaw = math.radians(station.get_actor_rotation().yaw)
    # StationV2 steps span local X 4..14 m and project to local +Y 14.38 m.
    # Offset a little across the tread to leave space beside the ticket hut.
    def step(x, y):
        return x*math.cos(yaw)-y*math.sin(yaw), x*math.sin(yaw)+y*math.cos(yaw)

    spots = []

    def pair(tag, a, b):
        for (name, clip, x, y), (_, _, tx, ty) in ((a, b), (b, a)):
            spots.append((tag, name, clip, x, y, math.degrees(math.atan2(ty-y, tx-x))))

    # Both on boots here. The snow falls about 24 cm across this pair.
    pair('Depot', ('K_OlderMan', 'IdleBoots', -2160, -2890),
         ('I_WomanWalker', 'IdleBoots', -1970, -2780))
    pair('Friends', ('J_TeenChairRider', 'IdleBoots', 180, -2350),
         ('B_WomanSkier', 'Idle', 335, -2510))
    for i, (name, dx) in enumerate([('I_WomanWalker', 0), ('C_ManTourer', 17),
                                    ('K_OlderMan', -13), ('H_ManWalker', 8)]):
        x, y = step(912+dx, 1650+179*i)
        clip = 'WalkCarrySkis' if i == 3 else 'IdleBoots'
        spots.append(('Steps', name, clip, x, y, math.degrees(yaw)-90))
    pair('Family', ('G_Instructor', 'IdleBoots', -355, -2800),
         ('F_Child', 'Idle', -205, -2715))
    return [(f'{PERSON}{i:02d}_{tag}_{name}', name, clip, s.x+x, s.y+y, heading)
            for i, (tag, name, clip, x, y, heading) in enumerate(spots)]


def plan_people(actors, ground):
    station = one(actors, 'Resort_BaseStation')
    project = u.Paths.convert_relative_path_to_full(u.Paths.project_dir())
    with open(os.path.join(project, 'SourceArt', 'Vento', 'Crowd', 'people.json'), encoding='utf8') as f:
        people = json.load(f)
    occupied = []
    for actor in actors:
        if actor.get_actor_label().startswith('Vento_Person_'):
            p = actor.get_actor_location()
            occupied.append((p.x, p.y))
    boxes = [a.get_actor_bounds(False) for a in actors if a == station or
             a.get_actor_label().startswith(('Vento_SB_', 'Vento_Chalet_'))]
    result = {}
    for label, name, clip, x, y, heading in plaza(station):
        need(all(dist2((x, y), p) > 125**2 for p in occupied), 'crowded ' + label)
        need(all(abs(x-p.x) > e.x+60 or abs(y-p.y) > e.y+60 for p, e in boxes), 'blocked ' + label)
        occupied.append((x, y))
        info = people[name]
        mesh = u.load_asset(CROWD+'/'+os.path.splitext(info['fbx'])[0])
        anim = u.load_asset(CROWD+'/Anims/A_Ppl_'+clip)
        need(mesh and anim and anim.get_editor_property('skeleton') == mesh.get_editor_property('skeleton'),
             'missing or incompatible assets for ' + label)
        scale = info['component_scale']
        bounds = mesh.get_imported_bounds()
        # Ski tips extend farther forward than tails in the bind pose. Infer
        # imported forward from their asymmetric bounds (+Y in this kit).
        origin = bounds.origin
        need(math.hypot(origin.x, origin.y) > 5, 'check crowd forward axis ' + name)
        yaw = heading-math.degrees(math.atan2(origin.y, origin.x))
        # The clips lift the bind-pose pole tips (or child's ski base) to
        # put the supporting boot/ski at root Z. See make_vento_crowd.py.
        bottom = origin.z-bounds.box_extent.z
        contact = bottom + (9.534 if info['poles'] else 7.2)
        need(abs(contact) < 1, f'unexpected bind bottom {name} {bottom}')
        z = ground(x, y)-contact*scale-BOOT_SINK
        result[label] = (mesh, anim, scale, u.Vector(x, y, z), yaw)
    return result


def spawn_people(editor, people):
    for i, (label, (mesh, anim, scale, pos, yaw)) in enumerate(people.items()):
        actor = editor.spawn_actor_from_class(u.SkeletalMeshActor, pos, u.Rotator(roll=0, pitch=0, yaw=yaw))
        need(actor, 'spawn ' + label)
        actor.set_actor_label(label)
        actor.set_actor_scale3d(u.Vector(scale, scale, scale))
        comp = actor.skeletal_mesh_component
        comp.set_skeletal_mesh_asset(mesh)
        comp.set_collision_enabled(OFF)
        comp.set_editor_property('animation_mode', u.AnimationMode.ANIMATION_SINGLE_NODE)
        ad = comp.get_editor_property('animation_data')
        ad.set_editor_property('anim_to_play', anim)
        ad.set_editor_property('saved_looping', True)
        ad.set_editor_property('saved_playing', True)
        ad.set_editor_property('saved_position', (.37*i) % anim.get_editor_property('sequence_length'))
        ad.set_editor_property('saved_play_rate', .91+.03*(i % 7))
        comp.set_editor_property('animation_data', ad)
        u.log(f'VENTO_EXTRA {label} {anim.get_name()} xyz=({pos.x:.0f},{pos.y:.0f},{pos.z:.1f}) yaw={yaw:.1f}')


def verify(actors, expected, transforms, people, swapped):
    comps, meshes, nearby = read_forest(actors)
    need({n: c.get_instance_count() for n, c in comps.items()} == expected, 'forest totals changed')
    drift = [p for p, name, *_ in nearby if name == FULL]
    for xy in swapped:
        need(any(dist2(xy, p) < 1 for p in drift), f'missing foreground Drift at {xy}')
    extra = one(actors, EXTRA).get_components_by_class(HISM)
    need(len(extra) == len(transforms), 'extra HISM count')
    for name, items in transforms.items():
        comp = next((c for c in extra if c.get_editor_property('static_mesh') == meshes[name]), None)
        need(comp and comp.get_instance_count() == len(items) and comp.get_collision_enabled() == OFF,
             'extra HISM mismatch ' + name)
        for i, xf in enumerate(items):
            actual = comp.get_instance_transform(i, True)
            need((actual.translation-xf.translation).length() < 1, f'tree moved {name} {i}')
    need(sum(a.get_actor_label().startswith(PERSON) for a in actors) == len(people), 'extra crowd count')
    for label, (mesh, anim, _, pos, _) in people.items():
        actor = one(actors, label)
        c = actor.skeletal_mesh_component
        data = c.get_editor_property('animation_data')
        need((actor.get_actor_location()-pos).length() < 1 and c.get_collision_enabled() == OFF
             and c.get_skeletal_mesh_asset() == mesh
             and c.get_editor_property('animation_mode') == u.AnimationMode.ANIMATION_SINGLE_NODE
             and data.get_editor_property('anim_to_play') == anim
             and data.get_editor_property('saved_looping') and data.get_editor_property('saved_playing'),
             'crowd mismatch ' + label)


def main():
    levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    editor = u.get_editor_subsystem(u.EditorActorSubsystem)
    need(levels.load_level(MAP), 'load Suncrest')
    actors = editor.get_all_level_actors()
    old_trees = [a for a in actors if a.get_actor_label() == EXTRA]
    old_people = [a for a in actors if a.get_actor_label().startswith(PERSON)]
    old_count = sum(c.get_instance_count() for a in old_trees for c in a.get_components_by_class(HISM))

    # Complete all asset checks and placement searches before changing the level.
    strip = read_strip(one(actors, 'Suncrest_Strip'))
    ground = Ground(one(actors, 'Vento_Mountain'))
    comps, meshes, nearby = read_forest(actors)
    hero, swaps = foreground(nearby, strip)
    pools = candidates(ground.sites, strip, obstacles(actors), [p for p, *_ in nearby])
    u.log(f'VENTO_EXTRA green sites by side {[(k, len(v)) for k, v in pools.items()]} hero={hero}')
    groups = clumps(pools, hero)
    transforms = tree_transforms(groups, meshes)
    people = plan_people(actors, ground)
    count = sum(map(len, transforms.values()))
    need(count >= 100 and len(people) == 10, 'incomplete layout')
    before = {name: c.get_instance_count() for name, c in comps.items()}
    expected = before.copy()
    swapped = set()
    for name, items in swaps.items():
        expected[name] -= len(items)
        expected[FULL] += len(items)
        swapped.update((xf.translation.x, xf.translation.y) for _, xf in items)
    need(hero in swapped or any(p == hero and name == FULL for p, name, *_ in nearby),
         'r36 tree outside isolated foreground selection')
    swapped.add(hero)
    u.log(f'VENTO_EXTRA forest {before} -> {expected}')
    u.log(f'VENTO_EXTRA trees {old_count} -> {count} clumps={len(groups)} '
          f'variants={[(k, len(v)) for k, v in transforms.items()]} people {len(old_people)} -> {len(people)}')
    for actor in old_trees + old_people:
        need(editor.destroy_actor(actor), 'remove previous extras')
    apply_swaps(comps, swaps)
    spawn_trees(editor, meshes, transforms)
    spawn_people(editor, people)
    verify(editor.get_all_level_actors(), expected, transforms, people, swapped)
    need(levels.save_current_level(), 'save Suncrest')
    need(levels.load_level(MAP), 'reload Suncrest')
    verify(editor.get_all_level_actors(), expected, transforms, people, swapped)
    u.log(f'VENTO_EXTRA_OK trees={count} people={len(people)}')


if __name__ == '__main__':
    main()
