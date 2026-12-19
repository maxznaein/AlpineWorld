"""The original game's riding physics (AlpineWorld 2.10, src/physics.js tick()), ported for the Unreal playable.

Units and axes are the original's: metres, seconds, radians. yaw 0 is straight down the run and positive
yaw turns towards +x (across); on Suncrest that is Unreal +X (down) and +Y (across), so
yaw_rad = radians(unreal yaw) and a slope is passed in as `fall` (down the run) and `cross`
(height on the -x side minus the +x side), both rise over run as physics.js measures them over 0.9 m.

Ported line for line from tick(): braking and its pivot, tuck, steering (manual and with the steering
aid), how much an edge holds, the wash-out of a skidded turn, drag, friction, the push from a stop.
shortcut: no moguls, wind, remembered snowpack, learning stages, story form, trees or rails here
(physics.js lines 72-78, 100-124, 236-260, 301-345); the air and the tricks stay in play_vento.py.
Port tricks.js and crash.js next to this when the rest of the original game moves over.
"""
import math

STEP = 1 / 120            # physics.js `step`
SNOW = 19                 # resorts: Vento `snow: 19` (cm of loose snow on the mountain, c.m.snow)
TOP_SPEED = 43.0


def clamp(x, a=0.0, b=1.0): return min(b, max(a, x))
def mix(a, b, k): return a + (b - a) * k
def damp(a, b, rate, dt): return mix(a, b, -math.expm1(-dt * rate))
def smooth(a, b, v): k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k)
def sign(x): return (x > 0) - (x < 0)


def spawn(board=False):
    return dict(yaw=0.0, turn=0.0, edge=0.0, speed=0.0, tuck=0.0, brake=0.0, off=0.0, time=0.0, board=board, switch=False,
                skid=0.0, skidSide=1, lean=0.0, wash=0.0, slip=0.0, washTime=0.0, load=1.0, wobble=0.0, carve=0.0,
                hands=0.0, free=0, lane=None)


def tick(r, steer, brake, tuck, fall, cross, dt, assist=False, offset=0.0, half=1e9, ahead=None, down=False):
    """One step on the snow. steer -1..1; fall/cross as above; offset = metres from the middle of the piste and
    half its half width; ahead(reach) = how far the middle of the piste moves sideways over the next `reach` metres
    (only read with the steering aid). Changes r in place, as the original does."""
    manual = not assist
    board, speed = r['board'], r['speed']
    r['time'] += dt
    speedK = smooth(1, 16, speed)
    rising = r['time'] < .48
    r['wobble'] = damp(r['wobble'], 0, 2.3, dt)
    brake = brake and not down
    poling = manual and tuck and not brake and not down and speed < 5
    tuck = tuck and not brake and not down and not poling
    if brake and r['brake'] < .05: r['skidSide'] = (-1 if r['switch'] else 1) if board else (sign(r['turn']) or sign(r['edge']) or 1)
    r['brake'] = damp(r['brake'], 1 if brake else 0, 8, dt)
    check = 1.10 if board else .91 * smooth(5, 15, speed)
    drift = 0.0 if down else sign(r['edge']) * r['wash'] * (.3 if board else .25)
    r['skid'] = damp(r['skid'], check * r['skidSide'] if brake else drift, 5 if brake else 7.1, dt)
    r['tuck'] = damp(r['tuck'], 1 if tuck else 0, 5, dt)
    r['turn'] = damp(r['turn'], 0 if down else clamp(steer, -1, 1) * (1 - .3 * r['wobble']), 6.4 if board else 8.8, dt)
    steer = r['turn']
    side = sign(offset)
    aim = math.atan(cross * .55)
    if assist and ahead:
        r['hands'] = 1 if abs(steer) > .02 else damp(r['hands'], 0, 6, dt)
        hands = r['hands']; reach = mix(clamp(speed * 1.1, 8, 23), 23, hands); moved = ahead(reach)
        if abs(steer) > .02 or hands > .05: r['free'] = 1
        elif r['free'] and abs(r['yaw'] - math.atan(moved / reach)) < .03: r['free'] = 0
        if r['free'] or r['lane'] is None: r['lane'] = offset
        aim = math.atan(moved / mix(reach, 30, hands) + (mix(clamp(r['lane'], -half * .6, half * .6), 0, hands) - offset) / 30)
    turnLimit = .975 if board else .894
    pressure = (1 - r['tuck'] * .18) * (1 - r['brake'] * .24)
    if manual:
        swing = -math.sin(r['yaw'] - math.atan2(cross, max(.04, fall))) * min(1, math.hypot(fall, cross) * 2.5) * smooth(1, 8, speed) * (1 - abs(steer)) * .03
        target = clamp(r['yaw'] + steer * turnLimit * pressure * .45 + swing, -1.5, 1.5)
    else:
        wall = smooth(half * .67, half + 3.15, abs(offset))
        target = clamp(aim * (1 - abs(steer) * .85) + steer * turnLimit * pressure, -1.08, 1.08)
        target = mix(target, -side * .75, wall * wall)
    maxRate = (1.43 if board else 1.62) * (1 - .39 * speedK) * dt
    twist = clamp(damp(r['yaw'], target, 3.80, dt) - r['yaw'], -maxRate, maxRate)
    hold = 9.81 * (2.1 if board else 2.3) * (1 - .28 * r['off'])
    demand = speed * abs(twist) / dt
    if demand > hold * 1.22: twist *= hold * 1.22 / demand; demand = hold * 1.22
    r['yaw'] += twist
    climb = smooth(1.25, 1.5, abs(r['yaw'])) * clamp(steer * sign(r['yaw'])) if manual else 0
    lateral = speed * twist / dt
    carved = (8.4 if board else 15.5) * math.cos(min(1.25, math.atan(demand / 9.81) * 1.12 + .1))
    pivot = smooth(1.15, 2.7, carved * demand / max(1, speed * speed)) if demand > .6 else 0
    slide = smooth(.8, 1.22, demand / hold)
    r['wash'] = damp(r['wash'], max(slide, .55 * pivot * speedK), 11, dt)
    r['slip'] = damp(r['slip'], clamp(max(r['wash'], abs(r['skid']) * .8)), 13, dt)
    r['load'] = damp(r['load'], clamp(math.hypot(1, lateral / 9.81), .2, 3.4), 10, dt)
    r['washTime'] = r['washTime'] + dt if slide > .92 and speed > 15 else max(0, r['washTime'] - 2 * dt)
    if r['washTime'] > .2: r['wobble'] = max(r['wobble'], .5)
    requested = clamp(math.atan(lateral / 12) * .75 + steer * .25, -.97, .97)
    r['edge'] = damp(r['edge'], requested * (.27 + speedK * .73), 9.4, dt)
    r['lean'] = damp(r['lean'], r['edge'], 9, dt)
    r['off'] = damp(r['off'], smooth(-.6, 2.9, abs(offset) - half), 9, dt)
    r['carve'] = clamp(abs(twist / dt) * .66 + abs(steer) * .48 + r['brake'] * .88)
    along = fall * math.cos(r['yaw']) + cross * math.sin(r['yaw'])
    drag = (.00345 if board else .00312) * (1 - .43 * r['tuck']) * speed * abs(speed)
    turning = demand * (.03 + .07 * r['slip'])
    friction = ((.34 if board else .29) + SNOW * .0021) + r['off'] * (1.2 + .08 * speed) + turning + (3.1 if down else 0)
    gravity = 9.81 * along / math.hypot(1, along)
    resistance = (SNOW / 75) * (.12 + .88 * r['off']) * speed * (.029 + .083 * abs(r['skid']) + .035 * r['carve'])
    accel = gravity - drag - friction - resistance - r['brake'] * (6.6 + .18 * speed)
    if manual:
        accel -= climb * (4 + .1 * speed)
        if speed < .3 and not poling and gravity < 1.2: accel = min(accel, 0)
    if not brake and (rising or not manual): accel += max(0, 1 - speed / 5) * (10.4 if rising else 5.5)
    elif poling: accel += (1 - speed / 5) * (4.4 if board else 5.5)
    if brake and speed < .09: accel = -10
    r['speed'] = clamp(speed + accel * dt, 0, TOP_SPEED)


if __name__ == '__main__':                      # python -I vento_physics.py : hand-derived checks against physics.js
    def run(seconds, fall, **k):
        r = spawn(k.pop('board', False)); r.update(k.pop('start', {}))
        for _ in range(int(seconds / STEP)): tick(r, k.get('steer', 0), k.get('brake', False), k.get('tuck', False), fall, 0, STEP)
        return r
    def terminal(fall, tuck):                   # gravity = drag + friction + resistance, straight down, no turn
        g = 9.81 * fall / math.hypot(1, fall); a = .00312 * (1 - .43 * tuck); b = SNOW / 75 * .12 * .029; c = .29 + SNOW * .0021 - g
        return (-b + math.sqrt(b * b - 4 * a * c)) / (2 * a)
    for deg in (12, 25):
        f = math.tan(math.radians(deg))
        stand, tucked = run(90, f)['speed'], run(90, f, tuck=True)['speed']
        assert abs(stand - min(TOP_SPEED, terminal(f, 0))) < .05 and abs(tucked - min(TOP_SPEED, terminal(f, 1))) < .05, (deg, stand, tucked)
        assert tucked >= stand
    r = spawn(); r['speed'] = 15.0; d = 0.0                                    # full brake on a 12 degree slope stops in a sensible distance
    while r['speed'] > 0 and r['time'] < 20: tick(r, 0, True, False, math.tan(math.radians(12)), 0, STEP); d += r['speed'] * STEP
    assert r['speed'] == 0 and 8 < d < 40, d
    r = run(3, .2, steer=1, start=dict(speed=20.0, time=1))                    # held steer turns towards +x and is limited by what the edge holds
    assert .3 < r['yaw'] <= 1.5 and r['load'] <= 3.4, r['yaw']
    assert run(2, .2, steer=1, board=True, start=dict(speed=10.0, time=1))['yaw'] != run(2, .2, steer=1, start=dict(speed=10.0, time=1))['yaw']   # a board turns differently from skis
    still = run(5, 0.0, start=dict(time=1))                                    # manual: nothing pushes a rider standing on the flat
    assert still['speed'] == 0, still['speed']
    assert run(5, 0.0, tuck=True, start=dict(time=1))['speed'] > 3             # ...until they pole with Tuck
    print('vento_physics self-check ok: terminal 12deg %.1f m/s, 25deg %.1f m/s, stop from 15 m/s in %.1f m' % (terminal(math.tan(math.radians(12)), 0), min(TOP_SPEED, terminal(math.tan(math.radians(25)), 0)), d))
