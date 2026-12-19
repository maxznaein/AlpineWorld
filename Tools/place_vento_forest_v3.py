"""Rebuild only Suncrest's forest HISMs after the V2 import. Layout units are metres."""
import csv
import math
import os
import random

import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
ROOT = '/Game/AlpineWorld/Trees/V2/SM_'
TREES = ('Spire', 'Drift', 'Ridge', 'Frost', 'Amber', 'Ochre')
LABELS = {'Resort_Forest_V2_' + n: n for n in TREES}
LABELS.update(Resort_Forest_V3_Shrub='Shrub', Resort_Forest_V3_Boulder='Boulder')
HISM = u.HierarchicalInstancedStaticMeshComponent
actors = u.get_editor_subsystem(u.EditorActorSubsystem)
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)


def check(ok, msg):
    if not ok:
        raise RuntimeError(msg)


def smooth(t):
    t = min(1, max(0, t))
    return t*t*(3-2*t)


def routes(x):
    # Fan out above the nets and gather at the foot, upstream of buildings.
    spread = (0.34 + 0.66*smooth(x/265)) * (1 - 0.88*smooth((x-660)/360))
    for i, offset in enumerate((-258, -191, -126, 82, 159, 236)):
        bend = 20*math.sin(x/73 + i*.72) + 8*math.sin(x/39 - i*.45)
        yield spread*(offset + bend), (16, 14, 16, 17, 15, 18)[i]


# Sample discs with a 5 m crown allowance. Test in XY, including across turns.
LINES = {x: tuple(routes(x)) for x in range(0, 1021, 4)}


def clear(x, y):
    for k in range(max(0, math.ceil((x-24)/4)*4), min(1021, int(x+24)+1), 4):
        for cy, radius in LINES[k]:
            if (x-k)**2 + (y-cy)**2 < (radius+5)**2:
                return False
    return True


def candidates(mountain):
    path = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()),
                        'SourceArt', 'Vento', 'vento_trees.csv')
    off = mountain.get_actor_location()
    cells = {}

    def insert(x, y):
        gx, gy = int(x//7), int(y//7)
        for i in range(gx-1, gx+2):
            for j in range(gy-1, gy+2):
                if any((x-a)**2+(y-b)**2 < 49 for a, b in cells.get((i, j), ())):
                    return False
        cells.setdefault((gx, gy), []).append((x, y))
        return True

    with open(path, newline='', encoding='utf8') as f:
        for row in csv.DictReader(f):
            x, y, z = (float(row[k+'_cm'])/100 for k in 'xyz')
            if 1028 < x < 1130 and -90 < y < 133:
                continue
            if clear(x, y) and insert(x, y):
                yield x, y, z, False

    # Replant the empty flat apron around the road. Leave the centre for
    # access and two curving snow lanes between the outer islands.
    verts = u.ProceduralMeshLibrary.get_section_from_static_mesh(mountain.static_mesh_component.static_mesh, 0, 0)[0]
    apron = set()
    for v in verts:
        x = (v.x+off.x)/100
        if 1135 <= x <= 1380:
            y = (v.y+off.y)/100
            if 53 < abs(y+10) < 175 and abs(abs(y+10) - 109 - 16*math.sin(x/37)) > 18:
                apron.add((x, y, v.z/100))
    points = sorted(apron)
    random.Random(313).shuffle(points)
    for x, y, z in points:
        if insert(x, y):
            yield x, y, z, True


def plan(mountain):
    rng = random.Random(18359)
    ranked = []
    for x, y, z, apron in candidates(mountain):
        # Warp the smaller patches around broad ridges. Above the summit
        # progressively favour open snow, even at the centre of a grove.
        a = x + 38*math.sin(y/60)
        b = y + 27*math.sin(x/49)
        grove = (math.sin(a/72)*math.cos(b/51) + .55*math.sin((a+b)/29)
                 + .32*math.cos((2*a-b)/37) + rng.uniform(-.41, .41))
        score = grove - 1.65*smooth((z+55)/202) + (.35 if apron else 0)
        ranked.append((score, x, y, z, apron))
    ranked.sort(reverse=True)
    check(len(ranked) > 12000, 'insufficient placement candidates')
    groups = {n: [] for n in LABELS.values()}
    young = base = 0
    drop = mountain.get_actor_location().z
    for i, (_, x, y, z, apron) in enumerate(ranked):
        tilt = 3
        sink = 30
        if i < 10000:
            name = rng.choice(TREES[4:] if rng.random() < .15 else TREES[:4])
            s = rng.uniform(.6, .8) if rng.random() < .19 else rng.triangular(.8, 1.5, 1.04)
            young += s < .8
            base += apron
            scale = (s, s, s)
        elif rng.random() < (.28 if i < 13200 else .025):
            # Reuse a squat, broad conifer as dwarf pine and half bury
            # irregularly scaled engine spheres with the resort rock material.
            tilt = 16
            if rng.random() < .63:
                name = 'Shrub'
                s = rng.uniform(.19, .37)
                scale = (s, s*.87, s*.32)
                sink = 12
            else:
                name = 'Boulder'
                s = rng.uniform(.65, 2.35)
                scale = (s, s*rng.uniform(.55, .92), s*rng.uniform(.51, .95))
                sink = 6
        else:
            continue
        rot = u.Rotator(rng.uniform(-tilt, tilt), rng.uniform(-tilt, tilt), rng.uniform(0, 360))
        groups[name].append(u.Transform(u.Vector(x*100, y*100, z*100+drop-sink), rot, u.Vector(*scale)))
    u.log('VENTO_V3 planned young=%d new_apron_trees=%d counts=%s' %
          (young, base, {n: len(g) for n, g in groups.items()}))
    check(base > 0 and all(groups.values()), 'incomplete placement')
    return groups


def existing():
    found = {}
    for actor in actors.get_all_level_actors():
        label = actor.get_actor_label()
        if label in LABELS:
            check(label not in found, 'duplicate ' + label)
            found[label] = actor.get_component_by_class(HISM)
            check(found[label], 'missing component ' + label)
    check(set(TREES).issubset(LABELS[k] for k in found), 'run the V2 tree import first')
    return found


def new_component(label):
    actor = actors.spawn_actor_from_class(u.Actor, u.Vector(0, 0, 0))
    actor.set_actor_label(label)
    actor.set_folder_path('Resort/Forest')
    sub = u.get_engine_subsystem(u.SubobjectDataSubsystem)
    parent = sub.k2_gather_subobject_data_for_instance(actor)[0]
    handle, reason = sub.add_new_subobject(u.AddNewSubobjectParams(parent_handle=parent, new_class=HISM))
    lib = u.SubobjectDataBlueprintFunctionLibrary
    comp = lib.get_object(lib.get_data(handle))
    check(comp, str(reason))
    return comp


def verify(groups, meshes):
    saved = existing()
    for label, name in LABELS.items():
        comp = saved[label]
        check(comp.get_instance_count() == len(groups[name]) and
              comp.get_editor_property('static_mesh') == meshes[name], 'component ' + name)
        for i in range(comp.get_instance_count()):
            p = comp.get_instance_transform(i, True).translation
            check(clear(p.x/100, p.y/100), 'blocked run ' + name)


def main():
    check(levels.load_level(MAP), 'load level')
    found = existing()
    mountain = next(a for a in actors.get_all_level_actors() if a.get_actor_label() == 'Vento_Mountain')
    groups = plan(mountain)
    meshes = {n: u.load_asset(ROOT+n) for n in TREES}
    meshes.update(Shrub=meshes['Drift'], Boulder=u.load_asset('/Engine/BasicShapes/Sphere'))
    rock = u.load_asset('/Game/AlpineWorld/Materials/Vento/MI_Rock')
    check(rock and all(meshes.values()), 'missing mesh or rock material')
    for label, name in LABELS.items():
        comp = found.get(label) or new_component(label)
        comp.modify()
        comp.clear_instances()
        comp.set_static_mesh(meshes[name])
        if name == 'Boulder':
            comp.set_material(0, rock)
        comp.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
        distances = (180000, 220000) if name in TREES else (35000, 50000)
        comp.set_cull_distances(*distances)
        comp.add_instances(groups[name], False, True)
        check(comp.get_instance_count() == len(groups[name]), 'placement ' + name)
    verify(groups, meshes)
    u.log('VENTO_V3 verified all instance counts, meshes and run clearances before save')
    check(levels.save_current_level(), 'save level')
    check(levels.load_level(MAP), 'reload level')
    verify(groups, meshes)
    u.log('VENTO_FOREST_V3_OK trees=10000 runs=6 shrubs=%d boulders=%d' %
          (len(groups['Shrub']), len(groups['Boulder'])))


main()
