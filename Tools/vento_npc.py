"""Living piste for play_vento.py: skiers of three skill levels ski down, fall, and one gets injured (mountain rescue).
A running game cannot spawn actors from Python, so this only moves the people already placed on the piste.
shortcut: straight sine-turn paths and a rigid lie-down for falls, no real skiing animation or avoidance; upgrade with the physics port."""
import math, random, zlib

TOP, BOTTOM = 3000.0, 100000.0                         # cm along the piste
SKILLS = (('beginner', 4.0, 7.0, 5.0, 22.0), ('intermediate', 8.0, 13.0, 4.0, 32.0), ('expert', 14.0, 20.0, 3.2, 26.0))  # name, m/s lo, hi, turn period s, max heading deg
HIT_CM, STOP_M, DELIVER_X = 110.0, 4.0, 104000.0
N = {}


def _survey(strip):
    """Where the groomed strip really is: (x, centre y, half width) every 20 m, measured by tracing across it."""
    tab, z = [], 0.0
    for x in range(2000, int(BOTTOM) + 4000, 2000):
        ys = [y for y in range(-9000, 9001, 150) if strip(x, y, z) is not None]
        if ys:
            mid = (ys[0] + ys[-1]) / 2.0; z = strip(x, min(ys, key=lambda y: abs(y - mid)), z); tab.append((x, mid, (ys[-1] - ys[0]) / 2.0))
        else: z -= 420.0                                            # keep following the fall line across a gap
    if not tab: raise RuntimeError('vento_npc: no piste strip found')
    return tab


def setup(u, S, actors, ground, strip, seed=7):
    """actors: {label: actor}. Takes over 'Vento_Person_*' standing on the piste; the lift-station people stay put."""
    tab = _survey(strip)
    near = lambda x: min(tab, key=lambda r: abs(r[0] - x))
    piste_y = lambda x: near(x)[1]
    N.clear(); N.update(u=u, ground=ground, piste_y=piste_y, half=lambda x: near(x)[2] * .8, t=0.0, people=[], event=None, unlocked=set(), rng=random.Random(seed))
    N['event_at'] = N['rng'].uniform(40.0, 120.0)
    for label in sorted(actors):
        a = actors[label]
        if not label.startswith('Vento_Person') or a is S.get('boarder_body'): continue
        p, r = a.get_actor_location(), a.get_actor_rotation()
        if not (4000.0 < p.x < BOTTOM) or abs(p.y - piste_y(p.x)) > near(p.x)[2] or ground(p.x, p.y, p.z) is None: continue
        rng = random.Random(zlib.crc32(label.encode()))             # same skill for the same person every run
        a.root_component.set_mobility(u.ComponentMobility.MOVABLE); a.set_actor_rotation(u.Rotator(roll=0, pitch=0, yaw=0), False)
        ext = a.get_actor_bounds(False)[1]; yaw0 = -90.0 if ext.y > ext.x else 0.0   # skis or board are the long way: models built pointing +Y (like the hero) need a quarter turn to travel down +X (r82: they skied sideways)
        name, lo, hi, period, swing = SKILLS[rng.randrange(3)]
        a.root_component.set_mobility(u.ComponentMobility.MOVABLE)
        tracks = [actors[l] for l in sorted(actors) if l.startswith('Vento_Track_%s_' % label)]   # their pre-drawn line: reused as the line they leave while moving
        for d in tracks: d.decal.set_mobility(u.ComponentMobility.MOVABLE)
        N['people'].append(dict(a=a, label=label, skill=name, v=rng.uniform(lo, hi), period=period * rng.uniform(.85, 1.2), swing=swing,
                                phase=rng.uniform(0, 6.28), lane=(p.y - piste_y(p.x)) * .6, x=p.x, y=p.y, z=p.z, pitch=r.pitch, yaw0=yaw0,
                                down=0.0, slide=0.0, hurt=False, rng=rng, dz=p.z - ground(p.x, p.y, p.z), tracks=tracks, ti=0, last=None))   # dz: how high the model's origin sits above the snow (r70: a board sank in)
    S['npc'] = N
    lead = next((n for n in N['people'] if 'Instructor' in n['label']), None)   # ski school: pupils snake down behind an instructor, one turn after another
    if lead:
        lead.update(skill='intermediate', v=5.5, period=5.0, swing=32.0)
        pupils = sorted((n for n in N['people'] if n is not lead and 'Board' not in n['label']), key=lambda n: not any(w in n['label'] for w in ('Child', 'Boy', 'Teen')))[:3]
        for k, n in enumerate(pupils): n.update(skill='beginner', lead=lead, k=k + 1, lane=lead['lane'])
        u.log('VENTO_NPC ski school lead=%s pupils=%s' % (lead['label'], [n['label'] for n in pupils]))
    load = getattr(u, 'load_asset', None)                          # the crowd shares one skeleton: every clip fits every person
    N['clips'] = {c: load('/Game/AlpineWorld/Characters/Crowd/Anims/A_Ppl_' + c) for c in ('CarveLeft', 'CarveRight', 'Snowplough', 'Tuck', 'SnowboardRide')} if load else {}
    return len(N['people'])


def _put(n, heading, lean, lying):
    u = N['u']
    rot = u.Rotator(roll=0.0, pitch=78.0, yaw=heading + 20.0) if lying else u.Rotator(roll=lean, pitch=n['pitch'], yaw=heading)
    rot = u.Rotator(roll=0.0, pitch=0.0, yaw=n['yaw0']).combine(rot)   # turn the model to face forward first, then lean and steer
    n['a'].set_actor_location_and_rotation(u.Vector(n['x'], n['y'], n['z'] + n['dz'] + (22.0 if lying else 0.0)), rot, False, False)
    if not lying:                                                # ski like a person: plough if a beginner, tuck on the straight bits, otherwise carve the way they are turning
        clip = 'SnowboardRide' if 'Board' in n['label'] else 'Snowplough' if n['skill'] == 'beginner' else 'Tuck' if n['skill'] == 'expert' and abs(lean) < 4 else 'CarveRight' if lean > 0 else 'CarveLeft'
        anim = N.get('clips', {}).get(clip)
        if anim and n.get('clip') != clip: n['clip'] = clip; n['a'].skeletal_mesh_component.override_animation_data(anim, True, True, 0.0, 1.0)
    if lying or not n['tracks']: n['last'] = None; return
    if n['last'] is None or abs(n['x'] - n['last'][0]) > 800: n['last'] = (n['x'], n['y']); return      # just got up, or went back to the top
    dist = math.hypot(n['x'] - n['last'][0], n['y'] - n['last'][1])
    if dist >= 100:                                              # one more metre of line, oldest piece reused
        d = n['tracks'][n['ti'] % len(n['tracks'])]; n['ti'] += 1
        d.set_actor_location_and_rotation(u.Vector((n['x'] + n['last'][0]) / 2, (n['y'] + n['last'][1]) / 2, n['z']),
                                          u.Rotator(roll=0, pitch=-90, yaw=math.degrees(math.atan2(n['y'] - n['last'][1], n['x'] - n['last'][0]))), False, False)
        d.set_actor_scale3d(u.Vector(1, 1, dist / 2 / max(1.0, d.decal.get_editor_property('decal_size').z)))
        n['last'] = (n['x'], n['y'])


def _fall(n, seconds):
    n['down'], n['slide'] = seconds, n['v']


def tick(S, dt):
    """Advance everyone one frame. Returns True when the player has just run into somebody."""
    N['t'] += dt
    px, py, pv = S['x'], S['y'], S['v']
    ev, hit = N['event'], False
    if ev is None and N['t'] > N['event_at'] and N['people']:
        n = N['rng'].choice(N['people'])
        n['hurt'], n['lane'] = True, N['half'](n['x']) * N['rng'].choice((-1, 1))
        n['y'] = N['piste_y'](n['x']) + n['lane']; _fall(n, 1e9)
        ev = N['event'] = dict(kind='injured', who=n, state='waiting')
    for n in N['people']:
        if n['hurt']:
            if ev['state'] == 'waiting' and pv < 2.0 and math.hypot(px - n['x'], py - n['y']) < STOP_M * 100: ev['state'] = 'carried'
            if ev['state'] == 'carried':
                c, s = math.cos(math.radians(S['yaw'])), math.sin(math.radians(S['yaw']))
                n['x'], n['y'] = px - c * 250 - s * 220, py - s * 250 + c * 220; g = N['ground'](n['x'], n['y'], S['z']); n['z'] = S['z'] if g is None else g
                if px > DELIVER_X:
                    ev['state'] = 'delivered'; N['unlocked'].add('mountain_rescue'); n['hurt'] = False; n['down'] = 2.0; n['slide'] = 0.0
            _put(n, 0.0, 0.0, ev['state'] != 'carried')   # once you reach them they get up and follow you down
            continue
        if math.hypot(px - n['x'], py - n['y']) < HIT_CM and abs(S['z'] - n['z']) < 150 and n['down'] <= 0:
            hit = True; _fall(n, n['rng'].uniform(4.0, 8.0))
        if n['down'] > 0:                                           # lying in the snow, sliding to a stop
            n['down'] -= dt; n['slide'] = max(0.0, n['slide'] - 6.0 * dt); n['x'] += n['slide'] * 100 * dt
            g = N['ground'](n['x'], n['y'], n['z']); n['z'] = g if g is not None else n['z']
            _put(n, 0.0, 0.0, True)
            continue
        if n['skill'] == 'beginner' and n['rng'].random() < dt / 90.0: _fall(n, n['rng'].uniform(4.0, 8.0)); continue   # about one fall every 90 s
        lead = n.get('lead'); gap = (lead['x'] - n['k'] * 450.0 - n['x']) if lead else 0.0
        if lead and abs(gap) < 15000: n.update(period=lead['period'], swing=lead['swing'], phase=lead['phase'] - n['k'] * .9 - dt * 6.283 / lead['period'], v=lead['v'] * max(.4, min(1.8, 1 + gap / 800.0)))   # same turns as the instructor, 4.5 m behind the one in front
        n['phase'] += dt * 6.283 / n['period']
        off = n['y'] - N['piste_y'](n['x'])
        half = N['half'](n['x'])
        lane = max(-half * .7, min(half * .7, n['lane']))
        if any(-4000 < n['x'] - k < 2500 for k in N.get('park', ())): lane = math.copysign(min(half * .9, 780.0), off or lane or 1.0)   # the jumps sit mid-piste (r101: the ski school rode over one): pass on the side they are already on
        heading = n['swing'] * math.cos(n['phase']) - 25.0 * (off - lane) / half   # weave, pulled back toward their own lane
        if abs(off) > half: heading = -math.copysign(30.0, off)
        dx, dy, vv = px - n['x'], py - n['y'], n['v']
        if -1200 < dx < 1500 and abs(dy) < 350:                     # also moves out of the line of a player coming up behind, so nobody blocks the run                         # the skier below has right of way: steer round the player, and slow down right behind them (r84: they ran the player over at the start)
            heading -= math.copysign(28.0, dy or 1.0)
            if 0 < dx < 600: vv = min(vv, pv + 6.0 * max(0.0, dx - 250) / 350)   # stops 2.5 m short of a player who has stopped...
        nx = n['x'] + vv * 100 * dt * math.cos(math.radians(heading)); ny = n['y'] + vv * 100 * dt * math.sin(math.radians(heading))
        if 0 < dx < 600 and abs(dy) < 350: ny -= math.copysign(150.0 * dt, dy or 1.0)   # ...and sidesteps until there is room to pass
        g = N['ground'](nx, ny, n['z'])
        if g is None: ny = n['y']; g = N['ground'](nx, ny, n['z'])   # never steer onto something that is not snow
        n['x'], n['y'], n['z'] = nx, ny, g if g is not None else n['z']
        if n['x'] > BOTTOM:                                         # back to the top for another run
            n['x'] = TOP + n['rng'].uniform(0, 3000); n['y'] = N['piste_y'](n['x']) + n['lane']
            g = N['ground'](n['x'], n['y'], 0.0); n['z'] = g if g is not None else 0.0
        _put(n, heading, -n['swing'] * math.sin(n['phase']) * .7, False)
    return hit


def hud(S):
    ev = N.get('event')
    if not ev: return ''
    if ev['state'] == 'waiting':
        d = (ev['who']['x'] - S['x']) / 100
        return 'Injured skier %d m %s. Stop next to them.' % (abs(d), 'below' if d > 0 else 'above')
    return 'They are following you. Lead them down to the station.' if ev['state'] == 'carried' else 'Mountain rescue job unlocked!'


if __name__ == '__main__':                                          # python -I vento_npc.py : self-check without Unreal
    class V:
        def __init__(s, x=0, y=0, z=0): s.x, s.y, s.z = x, y, z
    class R:
        def __init__(s, roll=0, pitch=0, yaw=0): s.roll, s.pitch, s.yaw = roll, pitch, yaw
        def combine(s, o): return R(s.roll + o.roll, s.pitch + o.pitch, s.yaw + o.yaw)
    class A:
        def __init__(s, x, y): s.p, s.r, s.root_component = V(x, y, 0), R(), s
        def set_mobility(s, m): pass
        def get_actor_location(s): return s.p
        def get_actor_rotation(s): return s.r
        def set_actor_location_and_rotation(s, p, r, a, b): s.p, s.r = p, r
        def set_actor_rotation(s, r, t): s.r = r
        def get_actor_bounds(s, c): return V(), V(30, 100, 90)
    class U: Vector, Rotator = V, R; ComponentMobility = type('M', (), {'MOVABLE': 1})
    py = lambda x: -600.0 + (x - 34000.0) * 0.0351
    acts = {'Vento_Person_%d' % i: A(8000 + i * 6000, py(8000 + i * 6000) + (i % 3 - 1) * 500) for i in range(10)}
    acts['Vento_Person_Station'] = A(110000, -5900); acts['Tree'] = A(20000, 0)
    S = dict(x=500.0, y=py(500), z=0.0, yaw=0.0, v=15.0)
    assert setup(U, S, acts, lambda x, y, z: -x * .21, lambda x, y, z: -x * .21 if abs(y - py(x)) < 1500 else None) == 10
    bands = {k: (lo, hi) for k, lo, hi, _, _ in SKILLS}
    for i in range(300 * 30):
        ev = N['event']
        if ev and ev['state'] == 'waiting':                         # scripted rescue: go to them and stop
            S.update(x=ev['who']['x'] - 100, y=ev['who']['y'], v=0.0)
        elif ev and ev['state'] == 'carried': S.update(x=S['x'] + 600, v=18.0)
        else: S.update(x=(S['x'] + 500) % 100000, v=15.0)
        tick(S, 1 / 30)
        for n in N['people']:
            assert n['hurt'] or abs(n['y'] - py(n['x'])) <= 1500, (n['label'], n['y'] - py(n['x']))
            assert bands[n['skill']][0] <= n['v'] <= bands[n['skill']][1]
    assert N['event']['state'] == 'delivered' and 'mountain_rescue' in N['unlocked'], N['event']['state']
    assert len({n['skill'] for n in N['people']}) >= 2
    print('vento_npc self-check ok:', sorted((n['label'][-1], n['skill']) for n in N['people']))
