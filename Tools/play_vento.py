"""Playable test of Suncrest, driven from Python inside `UnrealEditor.exe -game` (the project has no C++ module or compiler).
Start it with Play_AlpineWorld.bat.  Keys: A/D or arrows steer, W tuck (push on the flat), S brake, C camera, E board a lift,
Shift fast-forward a lift ride, R back to the top, P to the snow park, B skis/snowboard, Space hop, Esc quit.
In the air (as in the original game): A/D spin, S backflip, W frontflip, W+A/D cork, S+A/D rodeo.
shortcut: simple slope/drag physics, NOT the original game's physics.js; port that before judging ski feel or timing.
Self-test: add -VentoAuto on the command line: it skis, rides the gondola, takes screenshots and quits (marker VENTO_PLAY AUTO_OK)."""
import json, math, os, random, sys, time
import unreal as u

MAP_WORLD = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest.L_Suncrest'
G = 9.81
START = (300.0, 500.0, 0.0)                 # x, y (cm), yaw: top of the Suncrest piste
GONDOLA = {'name': 'Gondola', 'base': (110500.0, -5968.0), 'top': (-486.0, -7744.0), 'drop': START, 'speed': 12.0, 'height': 1800.0}
BOARD_RADIUS = 3500.0                       # cm from a lift's base station to be allowed on
PARK = (38000.0, 46000.0, 54000.0, 62000.0)   # x of each kicker, in the netted part of the piste
piste_y = lambda x: -600.0 + (x - 34000.0) * 0.0351   # midway between the two net lines there
FLIP_RATE, SPIN_RATE = 300.0, 480.0         # degrees per second in the air
CAMS = [('chase', 450.0, 200.0), ('far', 1200.0, 520.0), ('first person', -25.0, 182.0)]   # name, cm behind, cm up
AUTO = '-VentoAuto' in u.SystemLibrary.get_command_line()
AUTO2 = '-VentoAuto2' in u.SystemLibrary.get_command_line()   # second self-test: snowboard, first person, chairlift, a fallen skier
S = {'t0': time.time(), 'ready': False, 'mode': 'ski', 'cam': 0, 'v': 0.0, 'lean': 0.0, 'pose': None, 'shots': 0, 'last': {},
     'air': False, 'vz': 0.0, 'flip': 0.0, 'spin': 0.0, 'cork': False, 'down': 0.0, 'msg': '', 'msg_t': 0.0, 'tricks': 0, 'board': False}


sys.path.insert(0, 'C:/AlpineWorld/Unreal/Tools'); import vento_npc, vento_physics

def log(msg): u.log('VENTO_PLAY ' + msg)


def key(name):
    k = u.Key(); k.import_text(name); return k


KEYS = {n: key(n) for n in ('A', 'D', 'W', 'S', 'Left', 'Right', 'Up', 'Down', 'C', 'E', 'R', 'LeftShift', 'Escape', 'P', 'B', 'T', 'V', 'SpaceBar')}


def auto_keys(t):
    """Scripted input for the self-test."""
    if S['mode'] == 'lift': return {'LeftShift'}
    if S.get('parkrun') and S['x'] > PARK[2] + 3000: return set() if S['air'] else {'S'}      # hard stop: spray
    if S.get('parkrun'): return ({'S'} if abs(S['flip']) < 330 else set()) if S['air'] else {'W'}
    if t < 12: return {'W'}
    if t < 14: return {'D'}
    if t < 17: return {'A'}
    if t < 20: return {'W'}
    if t < 23: return {'S'}
    return {'E'} if S.get('teleported') else set()


def down(name):
    if AUTO: return name in S['auto']
    return S['pc'].is_input_key_down(KEYS[name])


def pressed(name):
    """True on the frame a key goes down."""
    now = down(name); was = S['last'].get(name, False); S['last'][name] = now
    return now and not was


def ground(x, y, z, up=2500, drop=6000):
    """Snow height under (x, y), or None when something other than snow is there (a building, a person)."""
    hit = u.SystemLibrary.line_trace_single(S['world'], u.Vector(x, y, z + up), u.Vector(x, y, z - drop),
                                            u.TraceTypeQuery.TRACE_TYPE_QUERY1, True, S['ignore'], u.DrawDebugTrace.NONE, True)
    if hit is None: return None
    f = hit.to_tuple()
    return f[4].z if f[9] in S['snow'] else None


def strip_z(x, y, z):
    """Height of the groomed strip itself under (x, y), or None beside it."""
    hit = u.SystemLibrary.line_trace_single(S['world'], u.Vector(x, y, z + 4000), u.Vector(x, y, z - 6000),
                                            u.TraceTypeQuery.TRACE_TYPE_QUERY1, True, S['ignore'], u.DrawDebugTrace.NONE, True)
    f = hit.to_tuple() if hit else None
    return f[4].z if f and f[9] == S['snow'][0] else None


def setup(world, pc):
    S.update(world=world, pc=pc)
    actors = {a.get_actor_label(): a for a in u.GameplayStatics.get_all_actors_of_class(world, u.Actor)}
    S['snow'] = [actors['Suncrest_Strip'], actors['Vento_Mountain']] + [a for l, a in actors.items() if l.startswith(('Vento_SK', 'Vento_Park_'))]   # SK = snow drifts and plaza snow; Park = kickers from place_vento_park.py
    S['ignore'] = [a for l, a in actors.items() if l.startswith(('Vento_Person', 'Vento_Hero', 'Vento_FP', 'Gate_', 'Resort_Net'))]
    hero = actors['Vento_Hero']; S['hero'] = hero
    hero.root_component.set_mobility(u.ComponentMobility.MOVABLE)
    # the four poses already saved on the hero and its three demo copies
    clip = lambda l: actors[l].skeletal_mesh_component.get_editor_property('animation_data').get_editor_property('anim_to_play')
    S['clips'] = {'left': (clip('Vento_Hero'), .25), 'right': (clip('Vento_HeroDemo_1'), .6),
                  'tuck': (clip('Vento_HeroDemo_2'), .75), 'brake': (clip('Vento_HeroDemo_3'), .25)}
    for l in ('Vento_FP_Rider', 'Vento_FP_Rider_Skis', 'Vento_HeroDemo_1', 'Vento_HeroDemo_2', 'Vento_HeroDemo_3'):
        if l in actors: actors[l].set_actor_hidden_in_game(True)
    # first-person arms, poles and skis: place_vento_fp_rider.py posed them for a camera at pitch -14, yaw -11; keep that pose relative to the moving camera
    ref_rot = u.Rotator(roll=0, pitch=-14, yaw=-11); S['fp'] = []
    for l in ('Vento_FP_Rider', 'Vento_FP_Rider_Skis'):
        if l not in actors: continue
        a = actors[l]; a.root_component.set_mobility(u.ComponentMobility.MOVABLE)
        if not S['fp']: S['fp_eye'] = a.get_actor_location() + ref_rot.get_forward_vector() * 4 - ref_rot.get_up_vector() * 14
        S['fp'].append((a, u.MathLibrary.make_relative_transform(a.get_actor_transform(), u.Transform(location=S['fp_eye'], rotation=ref_rot))))
    pawn = u.GameplayStatics.get_player_pawn(world, 0); S['pawn'] = pawn
    mover = pawn.get_movement_component()
    if mover: mover.deactivate()                      # the default fly-camera must not move on WASD
    pawn.set_actor_enable_collision(False)
    boarder = actors.get('Vento_Person_12_M_StockyBoarder')
    S['boarder_body'] = boarder
    log('npc skiers=%d' % vento_npc.setup(u, S, actors, ground, lambda x, y, z: strip_z(x, y, z)))
    vento_npc.N['park'] = PARK
    if boarder: boarder.root_component.set_mobility(u.ComponentMobility.MOVABLE)
    S['bodies'] = {False: hero, True: boarder}
    sun = actors['Sun'].get_component_by_class(u.DirectionalLightComponent) if 'Sun' in actors else None; fog = actors['HeightFog'].get_component_by_class(u.ExponentialHeightFogComponent) if 'HeightFog' in actors else None
    S['wx'] = dict(sun=sun, fog=fog, sun0=sun.get_editor_property('intensity') if sun else 0, fog0=fog.get_editor_property('fog_density') if fog else 0); S['weather'] = 0
    S['snd'] = {n: actors['Vento_Snd_' + n].audio_component for n in ('Wind', 'Carve') if 'Vento_Snd_' + n in actors}; log('sounds=%s' % sorted(S['snd']))
    S['face'] = {b: u.Rotator(roll=0, pitch=0, yaw=a.get_actor_rotation().yaw) for b, a in S['bodies'].items() if a}   # each was placed facing down the run (+x)
    log('facing yaw hero=%.0f boarder=%.0f' % (S['face'][False].yaw, S['face'][True].yaw if boarder else 0))
    # snow as in the original game (powder.js, snow-flow.js): the rider's own line, and spray off the edge. Pool from place_vento_play_pool.py
    S['trail'] = [a for l, a in sorted(actors.items()) if l.startswith('Vento_Play_Trail_')]
    S['puffs'] = [{'a': a, 'life': 0.0} for l, a in sorted(actors.items()) if l.startswith('Vento_Play_Puff_')]
    S['grains'] = [{'a': a, 'life': 0.0} for l, a in sorted(actors.items()) if l.startswith('Vento_Play_Grain_')]   # from place_vento_play_grains.py
    S['trail_mats'] = {b: u.load_asset('/Game/AlpineWorld/Materials/Vento/M_SkiTrailDecal' + ('_Board' if b else '')) for b in (False, True)}
    S['trail_mats']['scrape'] = u.load_asset('/Game/AlpineWorld/Materials/Vento/M_SkiTrailDecal_Scrape')
    S.update(trail_i=0, trail_from=None, spray=0.0, side=1)
    lifts = [GONDOLA]
    chair = actors.get('Vento_ChairLift')
    if chair:                                         # the chairlift is one actor of instanced parts: its towers give the line
        comps = [c for c in chair.get_components_by_class(u.InstancedStaticMeshComponent) if 4 <= c.get_instance_count() <= 20]
        if comps:
            c = min(comps, key=lambda c: abs(c.get_instance_count() - 10))
            pts = sorted((c.get_instance_transform(i, True).translation for i in range(c.get_instance_count())), key=lambda p: -p.x)
            lifts.append({'name': 'Chairlift', 'base': (pts[0].x, pts[0].y), 'top': (pts[-1].x, pts[-1].y),
                          'drop': (pts[-1].x - 1500, pts[-1].y, 0.0), 'speed': 5.0, 'height': 600.0})
            log('chairlift base=(%.0f, %.0f) top=(%.0f, %.0f) towers=%d' % (pts[0].x, pts[0].y, pts[-1].x, pts[-1].y, len(pts)))
    S['lifts'] = lifts
    place(*START)
    u.SystemLibrary.execute_console_command(world, 'r.MotionBlurQuality 0')
    S['ready'] = True
    for i in (1, 2):
        if '-VentoWeather%d' % i in u.SystemLibrary.get_command_line(): weather(i)   # lets a self-test photograph the other weathers
    log('ready auto=%s lifts=%s' % (AUTO, [l['name'] for l in lifts]))


FINISH_X = 104000.0                         # cm: the bottom station end of the piste
RECORDS = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_saved_dir()), 'vento_records.json')


def record(key, value, lower):
    """Leaderboard for this PC: Fastest and Highest Jump, skis and snowboard kept apart. Returns the best after this try."""
    try: table = json.load(open(RECORDS))
    except (OSError, ValueError): table = {}
    mine = table.setdefault('board' if S['board'] else 'ski', {})
    if key not in mine or (value < mine[key] if lower else value > mine[key]):
        mine[key] = round(value, 2); json.dump(table, open(RECORDS, 'w')); log('record %s %s=%.2f' % ('board' if S['board'] else 'ski', key, value))
    return mine[key]


WEATHER = (('Clear', 1.0, 1.0, .24, 8500.0), ('Hazy', .6, 5.0, .6, 3000.0), ('Flat light', .18, 12.0, .88, 800.0))   # name, sun x, fog density x, fog max opacity, fog start cm


def weather(i):
    """V cycles the weather: the sun dims and the valley fog thickens. shortcut: no falling snow or wind yet, add a snowfall effect when weather becomes dynamic."""
    w = S['wx']; name, sun, fog, cap, start = WEATHER[i % len(WEATHER)]
    if w.get('sun'): w['sun'].set_intensity(w['sun0'] * sun)
    if w.get('fog'): w['fog'].set_fog_density(w['fog0'] * fog); w['fog'].set_fog_max_opacity(cap); w['fog'].set_start_distance(start)
    S['weather'] = i % len(WEATHER); log('weather %s' % name)
    return name


def clock(t): return '%d:%05.2f' % (t // 60, t % 60)   # the original's elapsedText


def place(x, y, yaw):
    z = ground(x, y, 3000.0, 0, 40000)            # whole height of the mountain
    if z is None: raise RuntimeError('no snow under (%.0f, %.0f)' % (x, y))
    S.update(x=x, y=y, z=z, yaw=yaw, v=0.0, cam_yaw=yaw, mode='ski', air=False, vz=0.0, flip=0.0, spin=0.0, cork=False, down=0.0, trail_from=None)
    S['run_t'] = 0.0 if x < 2000 else None      # the clock runs only on a run begun at the top gate (the original game's timed descent)
    S['hero'].set_actor_hidden_in_game(CAMS[S['cam']][0] == 'first person')


def pose(name):
    if S['board'] or S['pose'] == name: return        # the snowboarder keeps the pose it was placed with
    S['pose'] = name
    anim, pos = S['clips'][name]
    S['hero'].skeletal_mesh_component.override_animation_data(anim, False, False, pos, 1.0)


def land():
    """Name the trick as the original game does, or fall when the rider is not close to upright and in line."""
    flips, spin = round(S['flip'] / 360.0), int(round(abs(S['spin']) / 180.0) * 180)
    clean = abs((S['flip'] + 180) % 360 - 180) < 60 and abs((S['spin'] + 90) % 180 - 90) < 50
    kind = ('Double ' if abs(flips) > 1 else '') + ('Backflip' if flips > 0 else 'Frontflip')
    name = 'Cork %d' % spin if S['cork'] and spin >= 360 else ('%s %d' % ('Rodeo' if flips > 0 else 'Misty', spin) if spin else kind) if flips else str(spin) if spin else ''
    if not clean: S.update(down=1.5, v=0.0, msg='Fell', msg_t=3.0)
    elif name: S.update(msg=name, msg_t=3.0, tricks=S['tricks'] + 1)
    if clean and S.get('air_top', 0) > 150: S.update(msg=(name + '   ' if name else '') + 'jump %.1f m (best %.1f)' % (S['air_top'] / 100, record('highest_jump_m', S['air_top'] / 100, False)), msg_t=3.0)
    if name or not clean: log('landed %s clean=%s flip=%.0f spin=%.0f' % (name, clean, S['flip'], S['spin']))
    S.update(air=False, flip=0.0, spin=0.0, cork=False)


def snow(dt, steer, back, c, s):
    """The rider's line in the snow, and mist thrown from the outside edge: most in a hard stop, some in a carve."""
    v = S['v']
    if S['air'] or not S['trail']: S['trail_from'] = None
    elif S['trail_from'] is None: S['trail_from'] = (S['x'], S['y'])
    else:
        fx, fy = S['trail_from']
        dist = math.hypot(S['x'] - fx, S['y'] - fy)
        if dist >= 100:                       # one 1 m piece of trail, oldest piece reused
            d = S['trail'][S['trail_i'] % len(S['trail'])]; S['trail_i'] += 1
            scrape = back and S['board'] and S['trail_mats']['scrape']        # a board stops sideways and shaves one wide band; skis keep their two lines (Max, 19 Dec)
            d.decal.set_decal_material(S['trail_mats']['scrape' if scrape else S['board']])
            d.set_actor_location_and_rotation(u.Vector((S['x'] + fx) / 2, (S['y'] + fy) / 2, S['z']), u.Rotator(roll=0, pitch=-90, yaw=math.degrees(math.atan2(S['y'] - fy, S['x'] - fx))), False, True)
            d.set_actor_scale3d(u.Vector(1, 1.7 if scrape else 1, dist / 100))   # no gaps (widening it in a stop pushed the two lines apart, off the skis)
            S['trail_from'] = (S['x'], S['y'])
    if steer: S['side'] = steer
    S['spray'] += dt * (min(40.0, v * (3.0 if back else 1.0)) if not S['air'] and v > 3 and (back or steer) else 0.0)
    for p in S['puffs']:
        if p['life'] <= 0:
            if S['spray'] < 1: continue
            S['spray'] -= 1; r = random.random
            out, fwd = S['side'] * (150 + 250 * r()), v * 100 * (.75 if back else .45) * (.7 + .6 * r())
            p.update(life=1.0, age=0.0, x=S['x'] - s * S['side'] * 35 + c * 60 * (r() - .5), y=S['y'] + c * S['side'] * 35 + s * 60 * (r() - .5), z=S['z'] + 6,
                     vx=c * fwd - s * out, vy=s * fwd + c * out, vz=60 + 140 * r() * (1.5 if back else 1.0))
        p['age'] += dt; k = p['age'] / 0.6
        if k >= 1: p['life'] = 0.0; p['a'].set_actor_location(u.Vector(0, 0, -60000), False, True); continue
        drag = max(0.0, 1 - 2.5 * dt)                                         # mist hangs: it slows fast and falls slowly
        p['vx'] *= drag; p['vy'] *= drag; p['vz'] = p['vz'] * drag - 300 * dt
        p['x'] += p['vx'] * dt; p['y'] += p['vy'] * dt; p['z'] += p['vz'] * dt
        p['a'].set_actor_location(u.Vector(p['x'], p['y'], p['z']), False, True)
        size = 0.2 + 0.9 * k
        p['a'].set_actor_scale3d(u.Vector(size, size, size * .5))
        p['a'].static_mesh_component.set_custom_primitive_data_float(0, 1 - k)

    S['grit'] = S.get('grit', 0.0) + dt * (min(110.0, v * (9.0 if back else 3.0)) if not S['air'] and v > 3 and (back or steer) else 0.0)
    for p in S['grains']:                                                     # thrown grains and small clods: fly out, arc, drop back on the snow
        if p['life'] <= 0:
            if S['grit'] < 1: continue
            S['grit'] -= 1; r = random.random
            out, fwd = S['side'] * (80 + 260 * r()), v * 100 * (.7 if back else .45) * (.6 + .6 * r())
            size = .03 + .07 * r() ** 3                                       # soft-edged clumps of 3-10 cm (r71: hard 1-6 cm spheres flew head-high and read as dark specks)
            p.update(life=1.0, x=S['x'] - s * S['side'] * 30 + c * 90 * (r() - .5), y=S['y'] + c * S['side'] * 30 + s * 90 * (r() - .5), z=S['z'] + 4,
                     vx=c * fwd - s * out, vy=s * fwd + c * out, vz=50 + 170 * r() * (1.4 if back else 1.0))
            p['a'].set_actor_scale3d(u.Vector(size * (.7 + .8 * r()), size, size * (.5 + .6 * r())))
        p['vz'] -= 980 * dt
        p['x'] += p['vx'] * dt; p['y'] += p['vy'] * dt; p['z'] += p['vz'] * dt
        if p['vz'] < 0 and p['z'] < S['z'] - 40: p['life'] = 0.0; p['a'].set_actor_location(u.Vector(0, 0, -60000), False, True); continue
        p['a'].set_actor_location(u.Vector(p['x'], p['y'], p['z']), False, True)


def ski(dt):
    steer = (1 if down('D') or down('Right') else 0) - (1 if down('A') or down('Left') else 0)
    tuck, back = down('W') or down('Up'), down('S') or down('Down')
    S['down'] = max(0.0, S['down'] - dt); S['msg_t'] = max(0.0, S['msg_t'] - dt)
    if S['down'] > 0: steer, tuck, back = 0, False, False                   # lying in the snow after a fall
    v, air, grade = S['v'], S['air'], S.get('grade', 0.0)
    c, s = math.cos(math.radians(S['yaw'])), math.sin(math.radians(S['yaw']))
    if not air:
        # the original game's riding physics (vento_physics.py = physics.js), fed with this mountain's real slope
        r = S.setdefault('phys', vento_physics.spawn()); r['board'], r['speed'], r['yaw'] = S['board'], v, math.radians(S['yaw'])
        def h(dx, dy): g = ground(S['x'] + dx, S['y'] + dy, S['z']); return S['z'] if g is None else g
        fall, cross = (h(-45, 0) - h(45, 0)) / 90.0, (h(0, -45) - h(0, 45)) / 90.0
        N = vento_npc.N; mid = N['piste_y'](S['x'])
        n = max(1, math.ceil(dt / vento_physics.STEP))
        for _ in range(n):
            vento_physics.tick(r, steer, back, tuck, fall, cross, dt / n, S.get('assist', False), (S['y'] - mid) / 100.0, N['half'](S['x']) / 80.0,
                               lambda reach: (N['piste_y'](S['x'] + reach * 100.0) - mid) / 100.0, S['down'] > 0)
        v = r['speed']; S['yaw'] = math.degrees(r['yaw'])
        c, s = math.cos(r['yaw']), math.sin(r['yaw'])
        grade = -(fall * c + cross * s); S['grade'] = grade                  # negative is downhill
    nx, ny = S['x'] + c * v * 100 * dt, S['y'] + s * v * 100 * dt
    g = ground(nx, ny, S['z'])
    if g is None: v, nx, ny, g = 0.0, S['x'], S['y'], ground(S['x'], S['y'], S['z']) or S['z']   # a wall or a person: stop
    z = S['z'] + S['vz'] * 100 * dt                                          # where a free flight would put the rider
    rise = (g - S['z']) / max(1.0, v * 100 * dt)                            # slope of the step just ridden
    if z > g + (0 if air else 5) or (not air and v * rise < S['vz'] - 2.0):   # second test: a sharp edge (the lip), whatever the frame timing
        z = max(z, g)
        if not air: S.update(air=True, flip=0.0, spin=0.0, cork=False, air_z0=S['z'], air_top=0.0); log('takeoff x=%.0f v=%.1f vz=%.1f' % (nx, v, S['vz']))
        S['vz'] -= G * dt; S['air_top'] = max(S.get('air_top', 0.0), z - g)        # height above the snow under the rider
        if z < g + 100: steer, tuck, back = 0, False, False                  # a small hop over a roller is not a trick
        S['spin'] += steer * SPIN_RATE * dt
        if steer and tuck: S['cork'] = True                                  # tuck + steer rolls the spin off its axis
        else: S['flip'] += ((1 if back else 0) - (1 if tuck else 0)) * FLIP_RATE * dt
    else:
        if air: land(); v = S['v'] if S['down'] else v
        S['vz'] = (v * rise if -1.0 < rise < 0.5 else 0.0)                  # a sudden step up (drift edge) must not launch the rider + (3.5 if pressed('SpaceBar') and S['down'] == 0 else 0.0)
        z = g
    S.update(x=nx, y=ny, z=z, v=v)
    snow(dt, steer, back, c, s)
    S['lean'] += (steer * min(1.0, v / 8.0) * 22.0 - S['lean']) * min(1.0, 6 * dt)
    pose('brake' if back and v > .5 else 'tuck' if tuck else 'right' if steer > 0 else 'left')
    tilt = 55.0 * abs(math.sin(math.radians(S['spin'] / 2))) if S['cork'] else 0.0
    rot = u.Rotator(roll=90.0 * min(1.0, S['down'] / 0.6) if S['down'] else tilt if S['air'] else S['lean'], pitch=math.degrees(math.atan(grade)) + S['flip'], yaw=S['yaw'] + S['spin'])
    hips = 90.0 if S['air'] else 0.0
    up = u.MathLibrary.get_up_vector(rot)
    rot = u.MathLibrary.compose_rotators(S['face'][S['board']], rot)        # the model's own facing first, then the ride                                    # turn about the hips (90 cm up), not the feet
    S['hero'].set_actor_location_and_rotation(u.Vector(S['x'] - up.x * hips, S['y'] - up.y * hips, S['z'] + 8 + hips - up.z * hips), rot, False, True)
    if S['air']: return 'In the air:  A/D spin   S backflip   W frontflip   W+A/D cork   S+A/D rodeo'
    if S['msg_t'] > 0: return S['msg']
    near = [l for l in S['lifts'] if math.hypot(S['x'] - l['base'][0], S['y'] - l['base'][1]) < BOARD_RADIUS]
    if near and v < 4.0 and pressed('E'):
        l = near[0]
        S.update(mode='lift', lift=l, ride=0.0, snow_z=S['z'], length=math.hypot(l['top'][0] - l['base'][0], l['top'][1] - l['base'][1]) / 100.0)
        S['hero'].set_actor_hidden_in_game(True)
        log('boarded %s length=%.0fm' % (l['name'], S['length']))
    return 'E: ride the %s' % near[0]['name'] if near and v < 4.0 else 'Slow down to board the %s' % near[0]['name'] if near else ''


def lift(dt):
    l = S['lift']
    S['ride'] += l['speed'] * (8 if down('LeftShift') else 1) * dt / S['length']
    k = min(1.0, S['ride'])
    x, y = (l['base'][i] + (l['top'][i] - l['base'][i]) * k for i in (0, 1))
    g = ground(x, y, 3000.0, 0, 40000)                                    # None over a station roof: keep the last snow height
    if g is not None: S['snow_z'] += (g - S['snow_z']) * min(1.0, 2 * dt * l['speed'] / 5)
    S.update(x=x, y=y, z=S['snow_z'] + l['height'], yaw=math.degrees(math.atan2(l['top'][1] - l['base'][1], l['top'][0] - l['base'][0])))
    if k >= 1.0:
        S['rides'] = S.get('rides', 0) + 1
        log('arrived top of %s' % l['name'])
        place(*l['drop'])
    return 'Riding the %s  %d%%   (hold Shift to fast-forward)' % (l['name'], k * 100)


def camera(dt):
    name, back, up = CAMS[S['cam']]
    if S['mode'] == 'lift':
        c, s = math.cos(math.radians(S['yaw'])), math.sin(math.radians(S['yaw']))
        loc, rot = u.Vector(S['x'] - s * 350, S['y'] + c * 350, S['z']), u.Rotator(roll=0, pitch=-12 if S['lift']['height'] > 1000 else -6, yaw=S['yaw'] + (25 if S['lift']['height'] > 1000 else 8))   # gondola: out over the valley; low chair: up the line (r70 stared at the snow)
    else:
        S['cam_yaw'] += ((S['yaw'] - S['cam_yaw'] + 180) % 360 - 180) * min(1.0, 4 * dt)
        cy = S['yaw'] if name == 'first person' else S['cam_yaw']
        c, s = math.cos(math.radians(cy)), math.sin(math.radians(cy))
        k = min(1.0, S['v'] / 30.0); back += 120 * k * (name != 'first person')   # speed feel: the chase camera drops back and the view widens as you go faster
        fov = round((105 if name == 'first person' else 90) + 12 * k)
        if fov != S.get('fov'): S['fov'] = fov; u.SystemLibrary.execute_console_command(S['world'], 'fov %d' % fov)
        loc = u.Vector(S['x'] - c * back, S['y'] - s * back, S['z'] + up)
        g = ground(loc.x, loc.y, loc.z)
        if g is not None and loc.z < g + 60: loc.z = g + 60                 # never under the snow uphill of the skier
        ahead = ground(S['x'] + c * 300, S['y'] + s * 300, S['z']) if name == 'first person' and not S['air'] else None
        S['fp_slope'] = S.get('fp_slope', 0.0) + ((math.degrees(math.atan2(ahead - S['z'], 300)) if ahead is not None else 0.0) - S.get('fp_slope', 0.0)) * min(1.0, 5 * dt)
        lean = max(-5.0, min(5.0, ((S['yaw'] - S['cam_yaw'] + 180) % 360 - 180) * .2)) if S['mode'] == 'ski' and name != 'first person' else 0.0   # the view banks a little into the turn
        rot = u.Rotator(roll=lean, pitch=-14 + S['fp_slope'] if name == 'first person' else math.degrees(math.atan2(S['z'] + 110 - loc.z, back)), yaw=cy)
    S['pawn'].set_actor_location(loc, False, True)
    S['pc'].set_control_rotation(rot)
    show = (name == 'first person' and S['mode'] == 'ski' and not S['board']) or (S['mode'] == 'lift' and S['lift']['height'] <= 1000)   # on the chairlift you see your own hands and dangling skis        # the rig is a skier's: no first-person snowboard yet
    for a, rel in S['fp']:
        a.set_actor_hidden_in_game(not show)
        if show: a.set_actor_transform(u.MathLibrary.compose_transforms(rel, u.Transform(location=loc, rotation=u.Rotator(roll=0, pitch=rot.pitch + 4, yaw=rot.yaw))), False, True)


def autopilot2(t):
    """Checks what the first self-test does not: board mode and its stop mark, first person, the chairlift, a fallen skier."""
    shot = lambda: (u.SystemLibrary.execute_console_command(S['world'], 'HighResShot 1920x1080'), S.update(shots=S['shots'] + 1))
    k, n = set(), S['shots']
    if S['mode'] == 'lift':
        S['lift_t'] = S.get('lift_t', t)
        if t > S['lift_t'] + 3 and n == 2: log('on %s ride=%.2f' % (S['lift']['name'], S['ride'])); shot()
        if n > 2: k = {'LeftShift'}
    elif t < 1: pass
    elif t < 1.3: k = {'B'}
    elif t < 9: k = {'W'}
    elif t < 13:
        k = {'S'}
        if n == 0 and 1 < S['v'] < 7: log('board=%s stop v=%.1f' % (S['board'], S['v'])); shot()
    elif t < 13.3: k = {'C', 'B'}                                                 # chase -> far, and back onto skis
    elif 13.8 < t < 14.1: k = {'C'}                                               # far -> first person
    elif t < 18: k = {'W'}
    elif t < 19:
        if n == 1: log('first person cam=%s' % CAMS[S['cam']][0]); shot()
    elif t < 19.3: k = {'C'}                                                      # back to chase view
    elif not S.get('at_chair'):
        chair = [l for l in S['lifts'] if l['name'] == 'Chairlift'][0]; S['at_chair'] = True
        for dx, dy in ((-1500, 0), (-1500, 1500), (-1500, -1500), (0, 2500), (0, -2500)):
            try: place(chair['base'][0] + dx, chair['base'][1] + dy, 0.0); break
            except RuntimeError: pass
    elif n == 2: k = {'E'} if int(t * 4) % 2 else set()
    elif n == 3 and S.get('rides') and not S.get('npc_t'):
        m = min(S['npc']['people'], key=lambda m: abs(m['x'] - S['x'])); vento_npc._fall(m, 20.0); m['slide'] = 0.0
        place(m['x'] - 600, m['y'] + 120, 0.0); S['npc_t'] = t
    elif n == 3 and S.get('npc_t') and t > S['npc_t'] + 1.5: shot()
    elif n >= 4:                                                                  # mountain rescue: find the injured skier, stop, take them down
        N = vento_npc.N; ev = N['event']; k = {'S'}
        if ev is None: N['event_at'] = 0.0
        elif ev['state'] == 'waiting':
            w = ev['who']; place(w['x'] - 250, w['y'] - math.copysign(150, w['lane']), 0.0); S['v'] = 0.0
        elif ev['state'] == 'carried' and n == 4:
            S['carry_t'] = S.get('carry_t', t)
            if t > S['carry_t'] + 1.2: log('rescue: carrying %s, hud=%s' % (ev['who']['label'], vento_npc.hud(S))); shot()
        elif ev['state'] == 'carried': place(vento_npc.DELIVER_X + 800, N['piste_y'](vento_npc.DELIVER_X + 800), 0.0)
    S['auto'] = k
    done = n == 5 and 'mountain_rescue' in vento_npc.N['unlocked']
    if done or t > 125:
        log('AUTO2_OK' if done and S.get('rides') == 1 else 'AUTO2_FAIL shots=%d rides=%s mode=%s event=%s' % (n, S.get('rides'), S['mode'], vento_npc.N['event'] and vento_npc.N['event']['state']))
        u.unregister_slate_post_tick_callback(handle); u.SystemLibrary.execute_console_command(S['world'], 'quit')


def autopilot(t):
    if AUTO2: return autopilot2(t)
    S['auto'] = auto_keys(t)
    shot = lambda: (u.SystemLibrary.execute_console_command(S['world'], 'HighResShot 1920x1080'), S.update(shots=S['shots'] + 1))
    if t > 19 and S['shots'] == 0: log('ski x=%.0f y=%.0f v=%.1f m/s' % (S['x'], S['y'], S['v'])); shot()
    if t > 23 and not S.get('teleported'):
        S['teleported'] = True
        for dx, dy in ((-1500, -1500), (-2500, 0), (-1500, 1500), (0, 2500)):
            try: place(GONDOLA['base'][0] + dx, GONDOLA['base'][1] + dy, 0.0); break
            except RuntimeError: pass
        log('at gondola base z=%.0f' % S['z'])
    if t > 29 and S['shots'] == 1: log('lift mode=%s ride=%.2f' % (S['mode'], S.get('ride', -1))); shot()
    if t > 45 and S['shots'] == 2: log('after ride mode=%s x=%.0f y=%.0f' % (S['mode'], S['x'], S['y'])); shot()
    if t > 46 and not S.get('parkrun'): S['parkrun'] = True; place(PARK[0] - 7000, piste_y(PARK[0] - 7000), 2.0)
    if S['air'] and abs(S['flip']) > 150 and S['shots'] == 3: shot()
    if S.get('parkrun') and S['x'] > PARK[2] + 3000 and S['shots'] == 4 and 1 < S['v'] < 11: log('spray puffs alive=%d trail pieces=%d' % (sum(p['life'] > 0 for p in S['puffs']), S['trail_i'])); shot()
    crowd = S['npc']['people']
    if t > 74 and S['shots'] == 5 and len(crowd) > 1 and not S.get('npc_t'):      # look at the moving skiers: one skiing, one fallen
        n = min((m for m in crowd if m['down'] <= 0), key=lambda m: (m.get('k') != 2 if '-VentoSchool' in u.SystemLibrary.get_command_line() else 'Board' not in m['label'], m['v'])); vento_npc._fall(crowd[0] if crowd[0] is not n else crowd[1], 9.0)
        place(n['x'] - 700, n['y'] + 380, 0.0); S['v'] = n['v']; S['npc_t'] = t
        log('npc view of %s (%s) z=%.0f my z=%.0f' % (n['label'], n['skill'], n['z'], S['z']))
    if S.get('npc_t') and t > S['npc_t'] + 1.2 and S['shots'] == 5: shot()
    if t > 80:
        log('AUTO_OK' if S['mode'] == 'ski' and S.get('rides') == 1 and S['tricks'] >= 1 and S['shots'] == 6 else 'AUTO_FAIL tricks=%d' % S['tricks'])
        u.unregister_slate_post_tick_callback(handle); u.SystemLibrary.execute_console_command(S['world'], 'quit')


def tick(dt):
    try:
        if not S['ready']:
            w = u.find_object(None, MAP_WORLD)
            pc = u.GameplayStatics.get_player_controller(w, 0) if w else None
            if pc and time.time() - S['t0'] > 8 and u.GameplayStatics.get_player_pawn(w, 0): setup(w, pc); S['t1'] = time.time()
            return
        t, dt = time.time() - S['t1'], min(dt, 0.05)
        if AUTO: autopilot(t)
        if pressed('C'):
            S['cam'] = (S['cam'] + 1) % len(CAMS)
            S['hero'].set_actor_hidden_in_game(CAMS[S['cam']][0] == 'first person' or S['mode'] == 'lift')
        if pressed('R'): place(*START)
        if pressed('P'): place(PARK[0] - 7000, piste_y(PARK[0] - 7000), 2.0)
        if pressed('T'): S['assist'] = not S.get('assist', False); S['msg'], S['msg_t'] = 'Steering assist ' + ('ON' if S['assist'] else 'OFF'), 2.5
        if pressed('V'): S['msg'], S['msg_t'] = 'Weather: ' + weather(S['weather'] + 1), 3.0
        if pressed('B') and S['bodies'][True] and S['mode'] == 'ski':
            S['hero'].set_actor_hidden_in_game(True); S['board'] = not S['board']; S['hero'] = S['bodies'][S['board']]
            S['hero'].set_actor_hidden_in_game(CAMS[S['cam']][0] == 'first person')
        if not AUTO and down('Escape'): u.SystemLibrary.execute_console_command(S['world'], 'quit'); return
        hint = ski(dt) if S['mode'] == 'ski' else lift(dt)
        if vento_npc.tick(S, dt) and S['mode'] == 'ski' and S['down'] <= 0:       # ran into somebody: both go down
            S['down'], S['v'] = 2.0, S['v'] * 0.3; log('collision with a skier')
        hint = (vento_npc.hud(S) + '   ' + hint).strip()
        camera(dt)
        S['frames'] = S.get('frames', 0) + 1
        k = min(1.0, S['v'] / 30.0); r = S.get('phys') or {}; riding = S['mode'] == 'ski' and not S['air']
        for n, vol, pitch in (('Wind', .05 + .95 * k * k, .7 + .8 * k), ('Carve', (min(1.0, .15 + r.get('slip', 0) + r.get('carve', 0)) * min(1.0, S['v'] / 6.0)) if riding else 0.0, .8 + .5 * k)):
            if n in S['snd']: S['snd'][n].set_volume_multiplier(max(.001, vol)); S['snd'][n].set_pitch_multiplier(pitch)   # wind grows with speed; the hiss with how hard the edges work
        if int(t / 2) != S.get('beat'): S['beat'] = int(t / 2); log('state mode=%s x=%.0f y=%.0f v=%.1f cam=%s fps=%.0f' % (S['mode'], S['x'], S['y'], S['v'], CAMS[S['cam']][0], S['frames'] / max(.1, t)))
        if S['mode'] == 'ski' and S.get('run_t') is not None:
            if S['v'] > .5 or S['run_t'] > 0: S['run_t'] += dt
            if S['x'] > FINISH_X:
                S['best'] = record('fastest_s', S['run_t'], True); S['msg'], S['msg_t'] = 'Finish! %s   best %s' % (clock(S['run_t']), clock(S['best'])), 8.0
                log('finish time=%.2f' % S['run_t']); S['run_t'] = None
        text = '%d km/h   %s   camera: %s   %s' % (S['v'] * 3.6, clock(S['run_t']) if S.get('run_t') is not None else '', CAMS[S['cam']][0], hint)
        if t < 20: text += '\nA/D steer   W tuck or push   S brake   Space hop   C camera   E lift   P snow park   B skis/board   T steering assist   R restart   Esc quit'
        u.SystemLibrary.print_string(S['world'], text, True, False, u.LinearColor(1, 1, 1, 1), 0.0, 'vento_hud')
    except Exception as e:                                                   # never let one bad frame kill the session silently
        if S.get('err') != str(e): S['err'] = str(e); u.log_error('VENTO_PLAY error: %r' % e)


handle = u.register_slate_post_tick_callback(tick)
log('registered')
