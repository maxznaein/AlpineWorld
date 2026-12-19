"""Forest HISMs + run lanes + shrubs/boulders (Suncrest: place_vento_forest_v3.py) and tree wind (vento_wind_v3.py)."""
import csv
import math
import os
import random

import unreal as u

import ue_helpers as h
from config import need_value
from geometry import Lanes, smooth
from steps_look import rock_instance


def candidates(cfg, mountain, F, lanes, x_end):
    """Yield (x_m, y_m, z_m, is_apron). CSV points like Suncrest when F['tree_csv'] exists, else Poisson points on the
    mountain's own vertices (no Blender step)."""
    off = mountain.get_actor_location()
    boxes = F['building_keepouts_m']
    cells = {}

    def insert(x, y):
        gx, gy = int(x // 7), int(y // 7)
        for i in range(gx - 1, gx + 2):
            for j in range(gy - 1, gy + 2):
                if any((x - a) ** 2 + (y - b) ** 2 < 49 for a, b in cells.get((i, j), ())):
                    return False
        cells.setdefault((gx, gy), []).append((x, y))
        return True

    def blocked(x, y):
        return any(x0 < x < x1 and y0 < y < y1 for x0, x1, y0, y1 in boxes)

    csv_path = os.path.join(h.project_dir(), F.get('tree_csv') or '')
    verts = u.ProceduralMeshLibrary.get_section_from_static_mesh(mountain.static_mesh_component.static_mesh, 0, 0)[0]
    if F.get('tree_csv') and os.path.isfile(csv_path):
        with open(csv_path, newline='', encoding='utf8') as f:
            for row in csv.DictReader(f):
                x, y, z = (float(row[k + '_cm']) / 100 for k in 'xyz')
                if not blocked(x, y) and lanes.clear(x, y) and insert(x, y):
                    yield x, y, z, False
    else:
        pts = [((v.x + off.x) / 100, (v.y + off.y) / 100, v.z / 100) for v in verts]
        random.Random(F['apron']['seed'] if F.get('apron') else 1).shuffle(pts)
        for x, y, z in pts:
            if 0 <= x <= x_end and not blocked(x, y) and lanes.clear(x, y) and insert(x, y):
                yield x, y, z, False
    A = F.get('apron')
    if not A:
        return
    apron = set()
    for v in verts:
        x = (v.x + off.x) / 100
        if A['x_min_m'] <= x <= A['x_max_m']:
            y = (v.y + off.y) / 100
            if A['lane_lo_m'] < abs(y + A['y_centre_m']) < A['lane_hi_m'] and \
               abs(abs(y + A['y_centre_m']) - A['lane_mid_m'] - A['lane_amp_m'] * math.sin(x / A['lane_period_m'])) > A['lane_half_width_m']:
                apron.add((x, y, v.z / 100))
    points = sorted(apron)
    random.Random(A['seed']).shuffle(points)
    for x, y, z in points:
        if insert(x, y):
            yield x, y, z, True


def plan(cfg, mountain, F, lanes, x_end, names):
    conifers, larches = names['conifers'], names['larches']
    share, count = cfg['art']['larch_share'], cfg['tree_count']
    tl = F['treeline']
    rng = random.Random(F['tree_seed'])
    ranked = []
    for x, y, z, apron in candidates(cfg, mountain, F, lanes, x_end):
        a = x + 38 * math.sin(y / 60)
        b = y + 27 * math.sin(x / 49)
        grove = (math.sin(a / 72) * math.cos(b / 51) + .55 * math.sin((a + b) / 29)
                 + .32 * math.cos((2 * a - b) / 37) + rng.uniform(-.41, .41))
        ranked.append((grove - tl['penalty'] * smooth((z + tl['z0_m']) / tl['span_m']) + (.35 if apron else 0), x, y, z, apron))
    ranked.sort(reverse=True)
    h.need(len(ranked) > count * 1.2, 'insufficient placement candidates: %d for %d trees' % (len(ranked), count))
    groups = {n: [] for n in conifers + larches + ['Shrub', 'Boulder']}
    young = base = 0
    drop = mountain.get_actor_location().z
    shrub_to = count + F['shrub_extra_to']
    for i, (_, x, y, z, apron) in enumerate(ranked):
        tilt, sink = 3, 30
        if i < count:
            name = rng.choice(larches if rng.random() < share and larches else conifers)
            s = rng.uniform(.6, .8) if rng.random() < .19 else rng.triangular(.8, 1.5, 1.04)
            young += s < .8
            base += apron
            scale = (s, s, s)
        elif rng.random() < (F['shrub_p_near'] if i < shrub_to else F['shrub_p_far']):
            tilt = 16
            if rng.random() < .63:
                name, s = 'Shrub', rng.uniform(.19, .37)
                scale, sink = (s, s * .87, s * .32), 12
            else:
                name, s = 'Boulder', rng.uniform(.65, 2.35)
                scale, sink = (s, s * rng.uniform(.55, .92), s * rng.uniform(.51, .95)), 6
        else:
            continue
        rot = u.Rotator(rng.uniform(-tilt, tilt), rng.uniform(-tilt, tilt), rng.uniform(0, 360))
        groups[name].append(u.Transform(u.Vector(x * 100, y * 100, z * 100 + drop - sink), rot, u.Vector(*scale)))
    groups = {n: g for n, g in groups.items() if g}
    u.log('ROLLOUT_FOREST planned young=%d apron_trees=%d counts=%s' % (young, base, {n: len(g) for n, g in groups.items()}))
    h.need(all(n in groups for n in conifers) and 'Shrub' in groups and 'Boulder' in groups, 'incomplete placement')
    return groups


def component_for(label):
    for actor in h.actors.get_all_level_actors():
        if actor.get_actor_label() == label:
            comp = actor.get_component_by_class(h.HISM)
            h.need(comp, 'missing component ' + label)
            return comp
    actor = h.actors.spawn_actor_from_class(u.Actor, u.Vector(0, 0, 0))
    actor.set_actor_label(label)
    actor.set_folder_path('Resort/Forest')
    return h.add_hism(actor)


def forest(cfg):
    lay = need_value(cfg, 'layout')
    F, x_end = lay['forest'], need_value(cfg, 'layout', 'x_end_m')
    kit = cfg['defaults']['kits']['trees']
    h.open_level(cfg)
    mountain = h.find(need_value(cfg, 'mountain_label'))
    lanes = Lanes(F, x_end)
    groups = plan(cfg, mountain, F, lanes, x_end, kit)
    meshes = {n: u.load_asset(kit['root'] + n) for n in kit['conifers'] + kit['larches']}
    meshes.update(Shrub=meshes[kit['conifers'][1]], Boulder=u.load_asset('/Engine/BasicShapes/Sphere'))
    rock = rock_instance(cfg)
    h.need(rock and all(meshes.values()), 'missing mesh or rock material (run the V2 tree import first)')
    label_of = lambda n: ('Resort_Forest_V3_' if n in ('Shrub', 'Boulder') else 'Resort_Forest_V2_') + n

    def build(check_only):
        for name, tr in groups.items():
            comp = component_for(label_of(name))
            if check_only:
                h.need(comp.get_instance_count() == len(tr) and comp.get_editor_property('static_mesh') == meshes[name], 'component ' + name)
                for i in range(comp.get_instance_count()):
                    p = comp.get_instance_transform(i, True).translation
                    h.need(lanes.clear(p.x / 100, p.y / 100), 'blocked run ' + name)
                continue
            comp.modify()
            comp.clear_instances()
            comp.set_static_mesh(meshes[name])
            if name == 'Boulder':
                comp.set_material(0, rock)
            comp.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
            comp.set_cull_distances(*((35000, 50000) if name in ('Shrub', 'Boulder') else (180000, 220000)))
            comp.add_instances(tr, False, True)
            h.need(comp.get_instance_count() == len(tr), 'placement ' + name)
    build(False)
    build(True)
    h.need(h.levels.save_current_level(), 'save level')
    h.need(h.levels.load_level(cfg['level']), 'reload level')
    build(True)
    u.log('ROLLOUT_FOREST_OK %s %s' % (cfg['key'], {n: len(g) for n, g in groups.items()}))

