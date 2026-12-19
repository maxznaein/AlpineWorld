"""Rocks, piste props, chairlift line (Suncrest: place_vento_rocks.py, place_vento_pisteprops.py, place_vento_lift.py)."""
import math
import os
import random

import unreal as u

import ue_helpers as h
from config import need_value
from geometry import centre_line, expand, make_free, strip_blocked_cells
from steps_look import rock_instance

V = u.Vector


def rocks(cfg):
    R = need_value(cfg, 'layout', 'rocks')
    kit = cfg['defaults']['kits']['rocks']
    h.open_level(cfg)
    h.legacy_fbx()
    tasks = []
    for n in 'ABCD':
        t = u.AssetImportTask()
        t.filename = os.path.join(h.project_dir(), kit['src'], 'SM_VentoRock_%s.fbx' % n)
        t.destination_path = kit['dest']
        t.replace_existing = t.automated = t.save = True
        o = u.FbxImportUI()
        o.import_materials = o.import_textures = o.import_as_skeletal = False
        o.static_mesh_import_data.combine_meshes = True
        o.static_mesh_import_data.import_uniform_scale = 100.0
        t.options = o
        tasks.append(t)
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks(tasks)
    mi = rock_instance(cfg)
    meshes = []
    for n in 'ABCD':
        m = u.load_asset('%s/SM_VentoRock_%s' % (kit['dest'], n))
        h.need(m, 'import ' + n)
        m.set_material(0, mi)
        h.eal.save_loaded_asset(m)
        meshes.append(m)
    allact = h.actors.get_all_level_actors()
    mountain, strip = h.find(need_value(cfg, 'mountain_label')), h.find(need_value(cfg, 'strip_label'))
    ground = h.ground_of(mountain)
    sxy = h.strip_xy(strip)
    boxes = []
    for a in allact:
        lab = a.get_actor_label()
        if isinstance(a, u.StaticMeshActor) and a is not mountain and a is not strip and 'Forest' not in lab and 'Strip' not in lab:
            c, e = a.get_actor_bounds(False)
            if e.x < 15000:
                boxes.append((c.x, c.y, e.x + R['edge_box_pad_cm'], e.y + R['edge_box_pad_cm']))
    free = make_free(strip_blocked_cells(sxy), boxes)
    rng = random.Random(R['seed'])
    inst = [[] for _ in meshes]
    pts = sxy[::7]
    tries = placed = 0
    while placed < R['count'] and tries < 60000:
        tries += 1
        px, py = rng.choice(pts)
        ang, r = rng.uniform(0, 6.283), rng.uniform(*R['ring_cm'])
        x, y = px + r * math.cos(ang), py + r * math.sin(ang)
        if not free(x, y):
            continue
        z = ground(x, y)
        if z is None:
            continue
        k = rng.randrange(4)
        s = 100.0 * rng.choice(R['scales']) * rng.uniform(.85, 1.2)
        inst[k].append(u.Transform(V(x, y, z), u.Rotator(rng.uniform(-8, 8), rng.uniform(-8, 8), rng.uniform(0, 360)),
                                   V(s, s * rng.uniform(.8, 1.2), s * rng.uniform(.7, 1.1))))
        placed += 1
    holder = h.make_holder(cfg['prefix'] + '_Rocks')
    for k, mesh in enumerate(meshes):
        h.add_hism(holder, mesh, inst[k], (0, R['cull_cm']))
    h.need(h.levels.save_current_level(), 'save level')
    u.log('ROLLOUT_ROCKS_PLACED %s rocks=%d tries=%d' % (cfg['key'], placed, tries))


PROPS = {'SM_PisteMarker_Blue': 2.23, 'SM_SafetyNet_Orange_Section': 4.05, 'SM_FenceRail_Timber': 3.0,
         'SM_DrystoneWall_Section': 3.06, 'SM_FlagPole_Red': 6.06, 'SM_SnowBank_Edge': 3.03, 'SM_Boulder_Snow': 1.05,
         'SM_Bench_Timber': 0.92, 'SM_Lantern_Post': 2.82, 'SM_SnowShrub_A': 0.8, 'SM_SnowShrub_B': 0.46, 'SM_SnowShrub_C': 1.17}
PROP_LONG = {'SM_SafetyNet_Orange_Section', 'SM_FenceRail_Timber', 'SM_DrystoneWall_Section', 'SM_SnowBank_Edge'}


def pisteprops(cfg):
    P = need_value(cfg, 'layout', 'pisteprops')
    kit = cfg['defaults']['kits']['pisteprops']
    h.open_level(cfg)
    meshes, fix = h.import_fbx_kit(os.path.join(h.project_dir(), kit['src']), kit['dest'], PROPS, long_names=PROP_LONG)
    ground = h.ground_of(h.find(need_value(cfg, 'mountain_label')))
    centre = centre_line(h.strip_xy(h.find(need_value(cfg, 'strip_label'))))
    rng = random.Random(P['seed'])
    T = {k: [] for k in PROPS}

    def put(name, x, y, yaw, s=1.0, sink=5.0):
        z = ground(x, y)
        if z is None:
            return
        f = fix[name] * s
        T[name].append(u.Transform(V(x, y, z - sink), u.Rotator(rng.uniform(-3, 3), rng.uniform(-3, 3), yaw), V(f, f, f)))
    half = P['half_cm']
    for k in sorted(centre):
        if not (P['x_min_cm'] <= k * 1000 <= P['x_max_cm']):
            continue
        x, cy = k * 1000 + 500, centre[k]
        yaw = math.degrees(math.atan2((centre.get(k + 1, cy) - centre.get(k - 1, cy)) / 2000.0, 1.0))
        for side in (1, -1):
            if k % 4 == 0:
                put('SM_PisteMarker_Blue', x, cy + side * (half + 100), yaw + (90 if side > 0 else -90))
            if side > 0 and k * 1000 > P['net_from_cm'] and k % 3 != 0:
                put('SM_SafetyNet_Orange_Section', x, cy + side * (half + 250), yaw)
            if rng.random() < .35:
                put('SM_SnowBank_Edge', x + rng.uniform(-300, 300), cy + side * (half + rng.uniform(250, 450)), yaw + rng.uniform(-15, 15), rng.uniform(.8, 1.4), 20)
            if rng.random() < .6:
                nm = rng.choice(('SM_SnowShrub_A', 'SM_SnowShrub_B', 'SM_SnowShrub_C', 'SM_Boulder_Snow'))
                put(nm, x + rng.uniform(-400, 400), cy + side * (half + rng.uniform(400, 1500)), rng.uniform(0, 360), rng.uniform(.7, 1.3), 15)
    for item in P['yard']:
        for xx in expand(item, 'x'):
            for yy in expand(item, 'y'):
                put(item['mesh'], xx, yy, item['yaw'], item.get('scale', 1.0))
    holder = h.make_holder(cfg['prefix'] + '_PisteProps')
    for name, tr in T.items():
        if tr:
            h.add_hism(holder, meshes[name], tr, (0, 90000))
    h.need(h.levels.save_current_level(), 'save level')
    u.log('ROLLOUT_PISTEPROPS_PLACED %s ' % cfg['key'] + ' '.join('%s=%d' % (n[3:], len(t)) for n, t in T.items()))


LIFT = {'SM_LiftTower_A': 14.32, 'SM_LiftTower_B': 9.32, 'SM_LiftChair_Red': 2.3, 'SM_LiftChair_Riders': 2.3,
        'SM_LiftCable': 10.0, 'SM_LiftTerminal': 4.03}


def lift(cfg):
    P = need_value(cfg, 'layout', 'lift')
    kit = cfg['defaults']['kits']['lift']
    h.open_level(cfg)
    meshes, fix = h.import_fbx_kit(os.path.join(h.project_dir(), kit['src']), kit['dest'], LIFT, y_names=('SM_LiftCable',))
    ground = h.ground_of(h.find(need_value(cfg, 'mountain_label')))
    n = int((P['start_cm'] - P['end_cm']) // P['span_cm'])
    every, cable_z, arm = P['tower_b_every'], P['cable_z_cm'], P['arm_cm']
    pts = []
    for i in range(n + 1):
        x = P['start_cm'] - i * P['span_cm']
        y = P['side_y_cm'] + P['wiggle_cm'] * math.sin(i * .7)
        z = ground(x, y)
        h.need(z is not None, 'no ground at %d,%d' % (x, y))
        pts.append((x, y, z))
    T = {k: [] for k in LIFT}

    def xf(name, loc, yaw, pitch=0.0, sy=1.0):
        f = fix[name]
        T[name].append(u.Transform(V(*loc), u.Rotator(0, pitch, yaw), V(f, f * sy, f)))
    for i, (x, y, z) in enumerate(pts):
        j = min(i + 1, n)
        dx, dy = pts[j][0] - pts[max(j - 1, 0)][0], pts[j][1] - pts[max(j - 1, 0)][1]
        yaw = math.degrees(math.atan2(dy, dx)) - 90.0
        xf('SM_LiftTower_A' if i % every else 'SM_LiftTower_B', (x, y, z - 30), yaw)
        pts[i] = (x, y, z, math.radians(yaw))
    rng = random.Random(P['seed'])
    for i in range(n):
        x0, y0, z0, yw = pts[i]
        x1, y1, z1, _ = pts[i + 1]
        ux, uy = x1 - x0, y1 - y0
        ln0 = math.hypot(ux, uy)
        ux, uy = ux / ln0, uy / ln0
        rx, ry = -uy, ux
        h0 = cable_z if i % every else cable_z - 500
        h1 = cable_z if (i + 1) % every else cable_z - 500
        for side in (1, -1):
            a = V(x0 + rx * arm * side, y0 + ry * arm * side, z0 + h0)
            b = V(x1 + rx * arm * side, y1 + ry * arm * side, z1 + h1)
            d = b - a
            ln = d.length()
            yaw = math.degrees(math.atan2(d.y, d.x)) - 90.0
            pitch = math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))
            f = fix['SM_LiftCable']
            T['SM_LiftCable'].append(u.Transform((a + b) * .5, u.Rotator(0, pitch, yaw), V(f, ln / 1000.0 * f, f)))
            for k in range(1, int(ln // 2800) + 1):
                p = a + (b - a) * (k * 2800 / ln)
                xf('SM_LiftChair_Riders' if rng.random() < .4 else 'SM_LiftChair_Red', (p.x, p.y, p.z), yaw + (0 if side > 0 else 180))
    holder = h.make_holder(cfg['prefix'] + '_ChairLift')
    for name, tr in T.items():
        if tr:
            h.add_hism(holder, meshes[name], tr)
    h.need(h.levels.save_current_level(), 'save level')
    u.log('ROLLOUT_LIFT_PLACED %s towers=%d cables=%d' % (cfg['key'], len(T['SM_LiftTower_A']) + len(T['SM_LiftTower_B']), len(T['SM_LiftCable'])))
