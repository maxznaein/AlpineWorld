"""The original game's terrain park: its lines, rails, boxes, jibs, kickers and halfpipe, and riding them (AlpineWorld 2.10, src/park.js), ported for the Unreal playable.

Units and axes are the original's: metres, seconds, radians. A course is laid out along `d` (metres down the run)
and `x` (across, + to the right looking down); `c['center'](d)` is the x of the run's middle, `c['half'](d)` its
half width, `c['middle'](d)` the height of its middle line. yaw 0 points straight down the run, + turns to +x.

Ported line for line from park.js: every export (lines, kinds, jibs, pipeSize, entrance, firstFeature, laneGap,
lane, topAt, slopeAt, local, layout with its terrain() and medal targets, wall, across, arcOf, inPipe, mount,
ride, hold, height, impact, landed, pilotSpeed, pilot) and the private helpers they use (random, topLine, sizes,
pools, pipeShape, side, aside, glance, bail, lock, enter, grind, off, pipeStep, place, launch, leavePipe).
Names stay the JS ones (snake_case for functions only); every dict key and rider field is the JS property name,
so a JS state and a Python state compare key by key.
shortcut: the module-level scratch objects `tmp`, `inSnow`, `where`, `wb` (park.js lines 288, 324, 513) are fresh
dicts here; nothing outside a call reads them.
shortcut: tricks.js is not ported (another team ports it). park.js reads from it the constants values.combo,
values.comboMax and grindValues.metre (layout's medal targets, lines 272-283) and calls tricks.arrival, land,
takeoff, presses and grind (lines 358, 407, 479, 496, 502, 543, 589). Those come in as `tricks`, a dict
    {'values': {'combo': .25, 'comboMax': 2}, 'grindValues': {'metre': 14},
     'arrival': f(r) -> 'clean'|'sketchy'|'fall', 'land': f(r, c, board) -> style or None,
     'takeoff': f(r), 'presses': f(r, u), 'grind': f(r, c, f, g, how, fell) -> style or None}
passed as the `tricks=` keyword of layout, mount and ride (default TRICKS: those three 2.10 constants copied, and
stand-ins that score nothing: arrival says 'clean', land/grind return None, takeoff/presses do nothing).
grind's `fell` is a bool here; park.js line 501 passes `how==='slip'&&(high>1||r.crash)`, which can be false,
undefined, true or the r.crash object, and tricks.js only tests it for truth.
Nothing here draws: park-view.js (the meshes) and the boards' DOM are left out.
Numbers: Math.hypot is V8's (hypot() below), so a layout is the JS's bit for bit, except each item's `dir`: atan2 is
the C library's here and fdlibm's in V8, which differ by one ulp on about one feature in six (park.js only turns
or compares with dir, never takes the sign of a difference from it). sin, cos, exp and the rest are the C library's
too: the same to 1e-9 over hours of riding, not always to the last bit.

Data shapes:
  layout(c, natural, narrow=None)  c: {'seed': int, 'length': m, 'tuning': {'jumps': %} or None,
        'kicker': {'d': lip m, 'from': m (negative, its in-run start from the lip)} or None,
        'center': f(d), 'half': f(d), 'middle': f(d)}; natural(x, d): the snow height without the park
        (trails.js terrain before the park is laid). Returns the park P as a dict with the JS keys
        (lines, items, features, pipe, boards, thin, from, to, linesEnd, scale, jumps, plain) and the callables
        P['near'](d) and P['terrain'](x, d, u, v, w, floor, y); P['pipe'] has callables 'base' and 'depth'.
  The course `c` the riding functions take: {'layout': P, 'center': f(d), 'direction': f(d) (the run's
        heading there), 'half': f(d), 'heightAt': f(x, d) (snow height with the park), 'mode': 'park'} - the
        few fields of trails.js makeCourse that park.js reads.
  The rider `r`: a dict with physics.js spawn()'s fields (x, d, y, yaw, speed, vy, contact, air, ...); fields
        the JS leaves undefined (grind, pipe, pipeAir, crash, lastFeature, ...) may be absent.
  u (input): {'steer': -1..1, 'tuck': bool, 'brake': bool, 'jump': bool}; emit(name, value) and
        tumble(r, side, emit, how) are the game's callbacks (emit('air') is called with value None).
"""
import math

abs_, min_, max_ = abs, min, max
sin, cos, sqrt, atan, atan2, asin, exp, floor = (math.sin, math.cos, math.sqrt, math.atan, math.atan2,
                                                 math.asin, math.exp, math.floor)
PI = math.pi


def hypot(*a):
    """Math.hypot as V8 (node, Chrome) computes it: the largest magnitude factored out and the squared ratios
    Kahan-summed (v8 src/builtins/math.tq MathHypot). Python's math.hypot rounds differently (on about a quarter of
    the pairs a park asks, by an ulp), which moved a feature's len / ex / ed and so the sign of a rider's
    near-zero offset `e` across it, which bail() and aside() turn into a side."""
    m, nan = 0.0, False
    for x in a:
        if x != x: nan = True
        elif abs(x) > m: m = abs(x)
    if m == math.inf: return math.inf
    if nan: return math.nan
    if m == 0: return 0.0
    s = comp = 0.0
    for x in a:
        n = abs(x) / m; summand = n * n - comp; pre = s + summand; comp = (pre - s) - summand; s = pre
    return sqrt(s) * m


def clamp(v, a=0, b=1): return a if v < a else b if v > b else v
def mix(a, b, t): return a + (b - a) * t
def smooth(a, b, v): t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t)
def damp(a, b, rate, dt): return mix(a, b, -math.expm1(-dt * rate))
def wrap(a): return math.fmod(math.fmod(a + PI, 2 * PI) + 2 * PI, 2 * PI) - PI
def sign(x): return 1 if x > 0 else -1 if x < 0 else 0          # Math.sign (NaN not needed here)


def jsround(x):
    """Math.round: halves go up (towards +infinity)."""
    f = math.floor(x)
    return f + 1 if x - f >= .5 else f


def random(seed):
    """park.js random(seed): mulberry32 on the park's own stream."""
    s = seed & 0xFFFFFFFF
    def imul(a, b): return ((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF)) & 0xFFFFFFFF
    def nxt():
        nonlocal s
        s = (s + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(s ^ (s >> 15), 1 | s)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt


def _int32(n): n = int(n) & 0xFFFFFFFF; return n - 0x100000000 if n >= 0x80000000 else n


def _gt0(v): return v is not None and v is not False and v > 0


# tricks.js: only the three constants park.js reads (copied from 2.10, tricks.js lines 30 and 259), and stand-ins
# for its calls. The rest of tricks.js's values / grindValues tables are scoring, left to the tricks.js port.
TRICKS = {
    'values': {'combo': .25, 'comboMax': 2},
    'grindValues': {'metre': 14},
    'arrival': lambda r: 'clean',
    'land': lambda r, c, board: None,
    'takeoff': lambda r: None,
    'presses': lambda r, u: None,
    'grind': lambda r, c, f, g, how, fell: None,
}

# The three lines, as real parks sign them. `side` is where the lane is across the run, looking down it.
lines = [
    {'id': 'S', 'name': 'Small', 'color': '#2f9e57', 'side': -1, 'mult': .75},
    {'id': 'M', 'name': 'Medium', 'color': '#2468d0', 'side': 0, 'mult': 1},
    {'id': 'L', 'name': 'Large', 'color': '#15181d', 'side': 1, 'mult': 1.35},
]
# What each feature is called, what it is to ride (jib: the contact it gives), and its points.
kinds = {
    'box': {'name': 'Flat box', 'jib': 'box', 'points': 80},
    'downbox': {'name': 'Down box', 'jib': 'box', 'points': 110},
    'cbox': {'name': 'C-box', 'jib': 'box', 'points': 130},
    'rail': {'name': 'Flat rail', 'jib': 'rail', 'points': 120},
    'downrail': {'name': 'Down rail', 'jib': 'rail', 'points': 160},
    'kink': {'name': 'Kinked rail', 'jib': 'rail', 'points': 200},
    'rainbow': {'name': 'Rainbow rail', 'jib': 'rail', 'points': 180},
    'log': {'name': 'Log jib', 'jib': 'log', 'points': 90},
    'tube': {'name': 'Tube jib', 'jib': 'tube', 'points': 100},
    'wall': {'name': 'Wall-ride', 'jib': 'wall', 'points': 120},
    'kicker': {'name': 'Kicker'},
    'rollers': {'name': 'Rollers'},
}
# Half the width of what the rider stands on, how far off its line a rider can still get on, and how quickly a
# lean runs away (1/s) on each contact.
jibs = {
    'box': {'w': .3, 'lock': .5, 'tip': .95, 'drag': .8},
    'rail': {'w': .035, 'lock': .36, 'tip': 1.35, 'drag': .55},
    'log': {'w': .2, 'lock': .42, 'tip': 1.2, 'drag': .9},
    'tube': {'w': .33, 'lock': .55, 'tip': 1.25, 'drag': .75},
    'wall': {'w': .3, 'lock': .55, 'tip': 1, 'drag': .95},
}
# Sizes by line (S, M, L; None where a line has none).
sizes = {
    'box': [{'h': .32, 'len': 6}, {'h': .55, 'len': 8}, None],
    'downbox': [{'deck': .75, 'e': .22, 'len': 6.5}, {'deck': 1.15, 'e': .3, 'len': 8}, None],
    'cbox': [{'h': .25, 'arch': .3, 'len': 6}, {'h': .4, 'arch': .5, 'len': 8}, None],
    'rail': [None, {'h': .62, 'len': 8}, {'h': .95, 'len': 10}],
    'downrail': [None, None, {'deck': 1.65, 'e': .45, 'len': 10}],
    'kink': [None, {'deck': .85, 'e': .3, 'len': 9, 'flat': 3.5}, {'deck': 1.4, 'e': .45, 'len': 11, 'flat': 4}],
    'rainbow': [None, None, {'h': .75, 'arch': .75, 'len': 10}],
    'log': [{'h': .38, 'len': 6}, None, None],
    'tube': [None, {'h': .62, 'len': 7}, {'h': .85, 'len': 8}],
    'wall': [None, {'h': .35, 'arch': 1, 'len': 8, 'tall': 2.4}, {'h': .4, 'arch': 1.45, 'len': 9, 'tall': 3}],
    'kicker': [{'size': 1}, {'size': 1.75}, {'size': 2.55}],
    'rollers': [{'size': .5, 'n': 3}, {'size': .75, 'n': 3}, None],
}
# What each line is built from. Every kind comes round before any repeats.
pools = [
    ['box', 'log', 'cbox', 'downbox', 'rollers', 'kicker'],
    ['box', 'rail', 'downbox', 'kink', 'cbox', 'tube', 'wall', 'rollers', 'kicker'],
    ['rail', 'downrail', 'kink', 'rainbow', 'tube', 'wall', 'kicker'],
]
# The halfpipe: metres of full depth by the run's length, the drop-in deck, the exit, and the blend either side.
pipeSize = {'min': 150, 'max': 210, 'share': .15, 'drop': 30, 'exit': 24, 'blend': 20, 'vert': .45}
# Where the park starts and the boards stand.
entrance, firstFeature = 86, 100
# Lanes this far apart or more sit side by side; closer, the lines follow one another down the middle.
laneGap = 4.6


def lane(c, line, d, narrow=False):
    if narrow: return 0
    return lines[line]['side'] * clamp(.58 * c['half'](d), laneGap, 7.6)


def topLine(kind, s, nA, nB, natural, f):
    """The top line of a jib feature: a polyline of [t, y] (t 0..1 along it, y world height)."""
    pts = []
    if s.get('deck') is not None and kind == 'kink':
        tk = s['flat'] / s['len']; nK = natural(mix(f['xa'], f['xb'], tk), mix(f['d0'], f['d1'], tk))
        pts += [[0, nA + s['deck'] + .03], [tk, nK + s['deck'] + .03], [1, nB + s['e']]]
    elif s.get('deck') is not None: pts += [[0, nA + s['deck'] + .03], [1, nB + s['e']]]
    elif s.get('arch'):
        for i in range(13): t = i / 12; pts.append([t, mix(nA, nB, t) + s['h'] + s['arch'] * sin(PI * t)])
    else: pts += [[0, nA + s['h']], [1, nB + s['h']]]
    return pts


def topAt(f, t):
    p = f['pts']
    if t <= p[0][0]: return p[0][1]
    for i in range(1, len(p)):
        if t <= p[i][0]: a, b = p[i - 1], p[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0])
    return p[-1][1]


def slopeAt(f, t):
    """Rise per metre along the top at t."""
    p = f['pts']
    i = 1
    while i < len(p) - 1 and t > p[i][0]: i += 1
    return (p[i][1] - p[i - 1][1]) / ((p[i][0] - p[i - 1][0]) * f['len'])


def local(f, x, d, out=None):
    """Along (q, metres from the start) and across (e, + to the right looking down the feature) a feature's line."""
    if out is None: out = {}
    rx, rd = x - f['xa'], d - f['d0']
    out['q'] = rx * f['ex'] + rd * f['ed']
    out['e'] = rx * f['ed'] - rd * f['ex']
    return out


def layout(c, natural, narrow=None, tricks=None):
    T = TRICKS if tricks is None else tricks
    rng = random(_int32(c['seed'] * 7919 + 4111))
    jumps = (c.get('tuning') or {}).get('jumps')
    scale = (100 if jumps is None else jumps) / 100
    K = c.get('kicker')
    # The pipe ends a run-out above the big air's in-run.
    end = K['d'] + K['from'] - clamp((c['length'] - 900) * .2, 20, 80) if K else c['length'] - 110
    full = jsround(clamp(c['length'] * pipeSize['share'], pipeSize['min'], pipeSize['max']))
    b = end; d1 = b - pipeSize['blend']; p1 = d1 - pipeSize['exit']; p0 = p1 - full; d0 = p0 - pipeSize['drop']; a = d0 - pipeSize['blend']
    linesEnd = a - 8
    # Side by side where the run is wide enough all the way down the lines.
    thin = narrow
    if thin is None:
        thin = False
        d = firstFeature
        while d < linesEnd:
            if .58 * c['half'](d) < laneGap: thin = True
            d += 10
    items, features = [], []
    def at(line, d): return lane(c, line, d, thin)
    def clash(it):
        return any(o['from'] < it['to'] + 2 and it['from'] < o['to'] + 2 and o['lo'] < it['hi'] + .6 and it['lo'] < o['hi'] + .6 for o in items)
    def inside(x, frm, to, reach):
        h = 99
        d = frm
        while d <= to: h = min_(h, c['half'](d)); d += 4
        lim = max_(0, min_(h, c['half'](to)) - reach - .3)
        return clamp(x, -lim, lim)
    def make(kind, line, start):
        s = sizes[kind][line]
        if kind == 'kicker':
            size = s['size'] * scale; sc = clamp(size / 2.4, .55, 1.1); lip = start + 14 * sc; core = 1.5 + .45 * s['size']; to = lip + 3.7 * sc + 12 + 6 * s['size']
            x = inside(at(line, lip), start, to, core + 1.8)
            return {'kind': kind, 'line': line, 'name': kinds[kind]['name'], 'd': lip, 'x': x, 'size': size, 'sc': sc, 'core': core,
                    'fo': 1.8, 'from': start, 'to': to, 'lo': x - core - 1.8, 'hi': x + core + 1.8}
        if kind == 'rollers':
            core = 2.2; to = start + s['n'] * 7.5 + 4; x = inside(at(line, start + 10), start, to, core + 1.4)
            return {'kind': kind, 'line': line, 'name': kinds[kind]['name'], 'd': start, 'x': x, 'n': s['n'], 'size': s['size'], 'core': core,
                    'fo': 1.4, 'from': start, 'to': to, 'lo': x - core - 1.4, 'hi': x + core + 1.4}
        jib = kinds[kind]['jib']; J = jibs[jib]; down = s.get('deck') is not None
        rise = s['deck'] if down else s['h']; lr = max_(4, rise * 7.5); deck = 2.6 if down else .8
        f0 = start + lr + deck; f1 = f0 + s['len']
        oa = at(line, f0); ob = at(line, f1)
        xa = c['center'](f0) + oa; xb = c['center'](f1) + ob
        f = {'kind': kind, 'line': line, 'name': kinds[kind]['name'], 'jib': jib, **J, 'd0': f0, 'd1': f1, 'xa': xa, 'xb': xb, 'oa': oa, 'ob': ob,
             'len': 0, 'ex': 0, 'ed': 1, 'dir': 0, 's': s,
             'ramp': {'len': lr, 'deck': deck, 'rise': rise - (0 if down else .02), 'core': .9 if jib == 'rail' else 1.05, 'fo': 1},
             'from': start, 'to': f1 + 7, 'lo': min_(oa, ob) - 1.8, 'hi': max_(oa, ob) + 1.8}
        dx = xb - xa; dd = f1 - f0
        f['len'] = hypot(dx, dd); f['ex'] = dx / f['len']; f['ed'] = dd / f['len']; f['dir'] = atan2(dx, dd)
        # A wall stands on the outside of the lane, just off the line ridden.
        if jib == 'wall': f['wallSide'] = -1 if line == 0 else 1; f['tall'] = s['tall']
        nA = natural(xa, f0); nB = natural(xb, f1)
        f['pts'] = topLine(kind, s, nA, nB, natural, f)
        f['snowA'] = nA; f['snowB'] = nB
        f['high'] = max_(y - mix(nA, nB, t) for t, y in f['pts'])
        return f
    for line in range(3):
        d = firstFeature + line * 7; bag = []; tries = 0
        while d < linesEnd and tries < 40:
            if not bag:
                bag = pools[line][:]
                for i in range(len(bag) - 1, 0, -1):
                    j = floor(rng() * (i + 1)); bag[i], bag[j] = bag[j], bag[i]
            kind = bag.pop()
            if kind == 'kicker' and scale <= 0: continue
            it = make(kind, line, d)
            while clash(it) and it['to'] < linesEnd: it = make(kind, line, it['from'] + 3)
            tries += 1
            if it['to'] > linesEnd:
                if tries > len(pools[line]): break
                continue
            tries = 0
            items.append(it)
            d = it['to'] + 5 + rng() * 9
    items.sort(key=lambda it: it['from'])
    for i, it in enumerate(items):
        it['i'] = i
        if it.get('jib'): it['fi'] = len(features); features.append(it)
    # The pipe follows the run's middle, laid straight from end to end.
    wmin = 99
    d = d0
    while d <= d1: wmin = min_(wmin, c['half'](d)); d += 4
    R = clamp(.36 * wmin + 1.05, 4.1, 5.2); V = pipeSize['vert']; F = clamp(wmin - 1.6 - R - .15, 1.6, 4.5)
    ya = c['middle'](a); yb = c['middle'](b)
    pipe = {'a': a, 'd0': d0, 'p0': p0, 'p1': p1, 'd1': d1, 'b': b, 'F': F, 'R': R, 'V': V, 'H': R + V, 'lip': F + R, 'edge': F + R + .15,
            'S': F + PI * R / 2 + V, 'ya': ya, 'yb': yb, 'length': full, 'pitch': (ya - yb) / (b - a)}
    pipe['base'] = lambda d: ya + (yb - ya) * (d - a) / (b - a)
    def depth(d):
        H = pipe['H']
        return 0 if d < d0 or d > d1 else H * (1 - cos(PI * (d - d0) / (p0 - d0))) / 2 if d < p0 else H * (1 + cos(PI * (d - p1) / (d1 - p1))) / 2 if d > p1 else H
    pipe['depth'] = depth
    # Buckets of ten metres, so the snow under any point asks only what is near.
    frm = items[0]['from'] - 2 if items else a; to = b
    buckets = {}
    for it in items:
        for k in range(floor((it['from'] - 2) / 10), floor((it['to'] + 2) / 10) + 1): buckets.setdefault(k, []).append(it)
    none = []
    def near(d): return buckets.get(floor(d / 10)) or none
    # The boards at the entrance: one over each lane.
    boards = [{'line': i, 'id': L['id'], 'name': L['name'], 'color': L['color'], 'd': entrance, 'x': c['center'](entrance) + at(i, entrance)} for i, L in enumerate(lines)]
    def terrain(x, d, u, v, w, floor_, y):
        if d < frm or d > to: return y
        if d >= a: return pipeShape(pipe, d, u, v, w, y)
        inSnow = {}
        for it in near(d):
            if d < it['from'] - 1 or d > it['to'] + 1: continue
            if it['kind'] == 'kicker':
                dz = d - it['d']; sc = it['sc']
                if dz > -14 * sc and dz < 3.7 * sc:
                    y += it['size'] * smooth(-14 * sc, 1.62 * sc, dz) ** 2.42 * (1 - smooth(-.54 * sc, 3.7 * sc, dz)) * (1 - smooth(it['core'], it['core'] + it['fo'], abs_(u - it['x'])))
            elif it['kind'] == 'rollers':
                k = d - it['d']
                if k > 0 and k < it['n'] * 7.5: y += it['size'] * .5 * (1 - cos(k * 2 * PI / 7.5)) * (1 - smooth(it['core'], it['core'] + it['fo'], abs_(u - it['x'])))
            else:
                m = it['ramp']; o = local(it, x, d, inSnow); q = o['q']
                if q < -m['len'] - m['deck'] or q > 1.8: continue
                lat = 1 - smooth(m['core'], m['core'] + m['fo'], abs_(o['e']))
                if not lat: continue
                k = smooth(-m['len'] - m['deck'], -m['deck'], q) if q < -m['deck'] else 1 - smooth(0, 1.8, q)
                y += m['rise'] * k * lat
        return y
    P = {'lines': lines, 'items': items, 'features': features, 'pipe': pipe, 'boards': boards, 'thin': thin, 'near': near,
         'from': frm, 'to': to, 'linesEnd': linesEnd, 'scale': scale, 'jumps': 0, 'plain': 0, 'terrain': terrain}
    # Medals (goals.js): measured on the line worth most; plain 50-50s chain too (tricks.js combo).
    TV = T['values']; metre = T['grindValues']['metre']
    def chained(i):
        total = 0; k = 0; end_ = -1e9
        for it in sorted([it for it in items if it['line'] == i], key=lambda it: it['from']):
            f = it if it.get('jib') else None
            k = k + 1 if (f['d0'] if f else it['d']) - end_ <= 35 else 1
            total += ((kinds[f['kind']]['points'] + metre * f['len']) * lines[i]['mult'] if f else 100 if it['kind'] == 'kicker' else 0) * min_(TV['comboMax'], 1 + TV['combo'] * (k - 1))
            end_ = f['d1'] if f else it['d'] + 13 if it['kind'] == 'kicker' else it['to']
        return total
    def worth(i, L):
        s = 0
        for f in features:
            if f['line'] == i: s = s + kinds[f['kind']]['points'] + metre * f['len']
        return max_(s * L['mult'] + len([it for it in items if it['line'] == i and it['kind'] == 'kicker']) * 100, .6 * chained(i))
    plain = max_(worth(i, L) for i, L in enumerate(lines)) + 6 * pipe['length'] + 300
    P['plain'] = jsround(plain)
    P['jumps'] = max_(1, jsround(1.4 * plain / 330) - (2 if K else 0))
    return P


def wall(pipe, v):
    """The pipe's cross-section: a flat bottom, a quarter circle and a short vertical to the lip."""
    F, R, V, H = pipe['F'], pipe['R'], pipe['V'], pipe['H']
    if v <= F: return -H
    if v < F + R: return -H + R - sqrt(max_(0, R * R - (v - F) * (v - F)))
    if v < F + R + .15: return -V * (1 - (v - F - R) / .15)
    return 0


def pipeShape(pipe, d, u, v, w, y):
    k = smooth(pipe['a'], pipe['d0'], d) * (1 - smooth(pipe['d1'], pipe['b'], d))
    if not k: return y
    base = pipe['base'](d); depth = pipe['depth'](d)
    cut = max_(-depth, wall(pipe, v)) if depth > 0 and v < pipe['edge'] else 0
    # The decks are flat across to the run's edge, then the banks take over.
    keep = 1 if v < pipe['edge'] else 1 - smooth(w + .5, w + 4.5, v)
    return mix(y, base + cut, k * keep)


def across(pipe, s, out=None):
    """Arc length across the pipe (s, 0 in the middle) to offset and height, and the wall's angle there."""
    if out is None: out = {}
    F, R, V, H = pipe['F'], pipe['R'], pipe['V'], pipe['H']; side = -1 if s < 0 else 1; a = abs_(s); arc = PI * R / 2
    if a <= F: out['u'] = s; out['y'] = -H; out['th'] = 0
    elif a <= F + arc: p = (a - F) / R; out['u'] = side * (F + R * sin(p)); out['y'] = -H + R * (1 - cos(p)); out['th'] = p
    else: out['u'] = side * (F + R); out['y'] = -V + min_(V, a - F - arc); out['th'] = PI / 2
    out['side'] = side
    return out


def arcOf(pipe, u, y=None):
    """From an offset (and on the vertical, a height) back to arc length."""
    F, R, V = pipe['F'], pipe['R'], pipe['V']; side = -1 if u < 0 else 1; a = abs_(u); arc = PI * R / 2
    if a <= F: return u
    if y is not None and y > -V: return side * (F + arc + clamp(y + V, 0, V))
    return side * (F + R * asin(clamp((a - F) / R, 0, 1)))


def inPipe(c, x, d):
    """Inside the pipe's full depth, between its walls."""
    p = (c.get('layout') or {}).get('pipe')
    return not not p and d >= p['p0'] and d <= p['p1'] and abs_(x - c['center'](d)) < p['lip'] - .05


# ------------------------------------------------------------ riding it ---

def mount(r, c, u, emit, tumble, dt=1 / 120, tricks=None):
    """After the rider has moved: onto a feature, or into the pipe."""
    T = TRICKS if tricks is None else tricks
    P = c.get('layout')
    if not P or r.get('grind') or r.get('pipe') or r.get('crash') or _gt0(r.get('down')) or r.get('ended'): return False
    if r.get('contact') and inPipe(c, r['x'], r['d']): return enter(r, c, u, dt)
    if r['d'] < P['from'] or r['d'] > P['linesEnd'] + 10: return False
    o = {}
    for it in P['near'](r['d']):
        if not it.get('jib'): continue
        f = it
        if r.get('lastFeature') == f['fi'] and r['time'] - r['lastAt'] < 1.2: continue
        local(f, r['x'], r['d'], o)
        t = o['q'] / f['len']
        if t < -.03 or t > .8: continue
        head = wrap(r['yaw'] - f['dir'])
        top = topAt(f, max_(0, t)); dy = r['y'] - top
        if abs_(o['e']) <= f['lock'] and abs_(head) < .6:
            # Rolled on from the ramp, or come down onto it from a pop or off the ramp's lip.
            fall = r['vy'] - r['speed'] * slopeAt(f, max_(0, t))
            on = abs_(dy) < .3 if r.get('contact') else dy < .45 and dy > -.5 and fall <= .3
            if on:
                how = 'clean' if r.get('contact') else T['arrival'](r)
                if how == 'fall': bail(r, c, f, o, emit, tumble, T); return False
                if how == 'sketchy': glance(r, f, o, emit); return False
                lock(r, c, f, o, head, u, emit); return True
        # Into its side below the top: pushed off, or a fall when fast.
        side(r, c, f, o, dy, emit, tumble)
    return False


def side(r, c, f, o, dy, emit, tumble):
    """A rider in the feature's footprint below its top has hit its side."""
    t = o['q'] / f['len']; e = o['e']
    if t < 0 or t > 1 or dy > -.12 or abs_(e) > f['w'] + .2: return
    if r['y'] < c['heightAt'](r['x'], r['d']) - .05: return
    into = r['speed'] * sin(r['yaw'] - f['dir']) * -sign(e or 1)
    s = sign(e) or 1
    r['x'] += (f['w'] + .3 - abs_(e)) * s * f['ed']
    r['d'] -= (f['w'] + .3 - abs_(e)) * s * f['ex']
    if _gt0(r.get('collision')): return
    r['collision'] = .8
    emit('jib', f)
    if abs_(into) > 4.5:
        speed = r['speed']
        r['speed'] *= .4
        tumble(r, s, emit, {'kind': 'solid', 'speed': speed, 'dir': 'side'})
    else: r['wobble'] = 1; r['speed'] *= .7; r['yaw'] = f['dir'] + s * .12


def aside(r, f, s, by): r['x'] += s * by * f['ed']; r['d'] -= s * by * f['ex']


def glance(r, f, o, emit):
    """Come down a little off: it glances off the top with a stagger."""
    s = sign(o['e']) or 1
    aside(r, f, s, f['w'] + .3 - abs_(o['e']))
    r['lastFeature'] = f['fi']; r['lastAt'] = r['time']
    r['wobble'] = 1; r['speed'] *= .8
    emit('jib', f)


def bail(r, c, f, o, emit, tumble, T=TRICKS):
    """Come down on it upside down or turned across: the landing is a fall."""
    s = sign(r['spin'] - PI * jsround(r['spin'] / PI)) or sign(o['e']) or 1
    aside(r, f, sign(o['e']) or s, f['w'] + .45 - abs_(o['e']))
    r['lastFeature'] = f['fi']; r['lastAt'] = r['time']
    emit('land', r['air'])
    style = T['land'](r, c, not not r.get('board'))
    r['speed'] *= .62; r['land'] = 1
    tumble(r, s, emit, {'kind': 'land', 'speed': r['speed'] / .62, 'dir': 'side'})
    r['dropped'] = True
    if style: emit('style', style)


def lock(r, c, f, o, head, u, emit):
    steer = u.get('steer') or 0; air = not r.get('contact') and r['air'] > .12
    if air: emit('land', r['air'])
    # A half-turn onto it is ridden switch, as a landing would be.
    if not r.get('contact') and math.fmod(jsround(r['spin'] / PI), 2): r['switch'] = not r.get('switch')
    r['grind'] = {'fi': f['fi'], 'q': max_(0, o['q']), 't': max_(0, o['q'] / f['len']), 'off': o['e'], 'at': r['time'], 'armed': False,
                  'bal': clamp(o['e'] / f['lock'] * .5 + head * .75, -.85, .85), 'worst': 0,
                  'slide': 0 if f['jib'] == 'wall' else sign(steer) * PI / 2 if abs_(steer) > .5 else 0,
                  'press': 0 if f['jib'] == 'wall' or abs_(steer) > .5 else 1 if u.get('tuck') else -1 if u.get('brake') else 0,
                  'switch': not not r.get('switch'), 'landed': air}
    r['contact'] = False; r['air'] = 0; r['vy'] = 0; r['spin'] = 0; r['spinVelocity'] = 0; r['flip'] = 0; r['flipVelocity'] = 0; r['axis'] = 0; r['grab'] = 0
    r['speed'] *= cos(min_(.6, abs_(head)))
    emit('grind', f)


def enter(r, c, u, dt):
    """Into the pipe from the drop-in, or back into it off the lip."""
    p = c['layout']['pipe']; dir_ = c['direction'](r['d']); x = r['x'] - c['center'](r['d'])
    s = arcOf(p, x); w = across(p, s)
    hx = r['speed'] * sin(r['yaw'] - dir_); va = r['speed'] * cos(r['yaw'] - dir_)
    r['pipe'] = {'s': s, 'vs': clamp(hx / max_(.3, cos(w['th'])), -25, 25), 'va': max_(1, va)}
    place(r, c, u, dt)
    return True


def ride(r, c, u, dt, emit, o=None, tumble=None, tricks=None):
    """Riding a feature or the pipe, in place of the snow. True if it did."""
    T = TRICKS if tricks is None else tricks
    if r.get('crash') or _gt0(r.get('down')):
        if r.get('grind'): off(r, c, 'slip', emit, tumble, o, T)
        r['pipe'] = None; return False
    if r.get('grind'): return grind(r, c, u, dt, emit, o, tumble, T)
    if r.get('pipe'): return pipeStep(r, c, u, dt, emit, o, T)
    return False


def grind(r, c, u, dt, emit, o, tumble, T=TRICKS):
    g = r['grind']; f = c['layout']['features'][g['fi']]
    assist = True if (o or {}).get('trickassist') is None else o['trickassist']
    steer = clamp(u.get('steer') or 0, -1, 1)
    if not g['armed'] and (abs_(steer) < .25 or r['time'] - g['at'] > .4): g['armed'] = True
    r['turn'] = damp(r['turn'], steer if g['armed'] else 0, 9, dt)
    # Balance: a lean runs away by itself; steer leans back against it. Trick assist holds the rider up.
    chatter = .22 * sin(g['q'] * 2.7 + f['fi'] * 1.7) * smooth(4, 12, r['speed'])
    tip = f['tip'] * (.6 if u.get('brake') else 1)
    g['bal'] += ((-1.1 if assist else tip) * g['bal'] + (.25 if assist else 1) * chatter - 2.6 * r['turn']) * dt
    g['worst'] = max_(g['worst'], abs_(g['bal']))
    # Down the top line: gravity along it, the slide's own friction and drag.
    sl = slopeAt(f, g['t']); along = -sl / hypot(1, sl)
    acc = 9.81 * along - f['drag'] - .0031 * r['speed'] * r['speed'] - (2.2 if u.get('brake') else 0)
    r['speed'] = clamp(r['speed'] + acc * dt, .5, 40)
    dq = r['speed'] * dt / hypot(1, sl)
    g['q'] += dq; g['t'] = g['q'] / f['len']; r['length'] += dq
    g['off'] = damp(g['off'], 0, 10, dt)
    lat = g['off'] + .12 * g['bal'] * f['w'] / .3
    r['x'] = f['xa'] + f['ex'] * g['q'] + f['ed'] * lat
    r['d'] = f['d0'] + f['ed'] * g['q'] - f['ex'] * lat
    y = topAt(f, min_(1, g['t'])); ground = c['heightAt'](r['x'], r['d'])
    r['vy'] = r['speed'] * sl / hypot(1, sl); r['y'] = y; r['ground'] = min_(ground, y); r['jump'] = y - r['ground']
    r['yaw'] = f['dir']; r['pitch'] = damp(r['pitch'], atan(sl), 20, dt)
    # On the wall the board or skis are on the boards, the body leaning in.
    r['bank'] = damp(r['bank'], -f['wallSide'] * 1.05 * smooth(0, .25, g['t']) * smooth(1, .8, g['t']) if f['jib'] == 'wall' else .3 * g['bal'], 14, dt)
    r['slide'] = damp(r.get('slide') or 0, g['slide'], 16, dt)
    r['edge'] = r['lean'] = 0; r['skid'] = 0; r['tuck'] = damp(r['tuck'], .35, 6, dt); r['brake'] = damp(r['brake'], 0, 8, dt)
    r['wobble'] = damp(r['wobble'], abs_(g['bal']) * .6, 6, dt)
    r['press'] = damp(r['press'], .4 + .2 * abs_(g['press']), 8, dt)
    r['top'] = max_(r['top'], r['speed'])
    T['presses'](r, u)
    if abs_(g['bal']) >= 1: off(r, c, 'slip', emit, tumble, o, T)
    elif g['t'] >= 1: off(r, c, 'end', emit, tumble, o, T)
    elif u.get('jump') and g['armed'] and g['t'] > .05: off(r, c, 'pop', emit, tumble, o, T)
    u['jump'] = False
    return True


def off(r, c, how, emit, tumble, o, T=TRICKS):
    """Off a feature: ridden off its end, popped off with jump, or slipped off its side."""
    g = r['grind']; f = c['layout']['features'][g['fi']]
    r['grind'] = None
    r['lastFeature'] = g['fi']; r['lastAt'] = r['time']
    sl = slopeAt(f, min_(1, g['t'])); vy = r['speed'] * sl / hypot(1, sl)
    r['contact'] = False; r['air'] = 0; r['lastTakeoff'] = r['time']; r['takeoff'] = 1 if how == 'pop' else .5
    r['vy'] = vy + (3.4 if how == 'pop' else .4 if how == 'slip' else 0)
    r['spin'] = 0; r['spinVelocity'] = 0; r['grabTime'] = 0
    T['takeoff'](r)
    # Off the end or side, the way down is a drop, not a jump (tricks.land).
    r['dropped'] = how != 'pop'
    r['fromSwitch'] = g['switch']
    high = r['y'] - c['heightAt'](r['x'], r['d'])
    falls = how == 'slip' and (high > 1 or bool(r.get('crash')))
    style = T['grind'](r, c, f, g, how, falls)
    if how == 'slip':
        s = sign(g['bal']) or 1
        r['x'] += s * (f['w'] + .45) * f['ed']; r['d'] -= s * (f['w'] + .45) * f['ex']
        r['speed'] *= .8; r['wobble'] = 1
        r['slide'] = 0
    if how == 'pop': emit('air', None)
    emit('style', style)
    if falls and not r.get('crash'): tumble(r, sign(g['bal']) or 1, emit, {'kind': 'solid', 'speed': r['speed'], 'dir': 'side'})


def pipeStep(r, c, u, dt, emit, o, T=TRICKS):
    P = c['layout']['pipe']; p = r['pipe']; board = r.get('board')
    # Out of the bottom of the pipe: back onto the run.
    if r['d'] > P['p1']: leavePipe(r, c); return False
    wb = across(P, p['s'])
    side_ = wb['side']; th = wb['th']
    r['turn'] = damp(r['turn'], clamp(u.get('steer') or 0, -1, 1) * (1 - .3 * (r.get('wobble') or 0)), 6.4 if board else 8.8, dt)
    # Steer turns the line across the wall. The steeper the wall, the less an edge can turn on it.
    V = hypot(p['va'], p['vs'])
    phi = atan2(p['vs'], p['va'])
    phi = clamp(phi + r['turn'] * (1.43 if board else 1.62) * (1 - .3 * smooth(1, 16, V)) * (.3 + .7 * cos(th)) * dt, -1.45, 1.45)
    p['va'] = V * cos(phi); p['vs'] = V * sin(phi)
    # Down the pipe it is the run's pitch; across, the wall pulls the rider back down.
    p['va'] += 9.81 * sin(atan(P['pitch'])) * dt
    p['vs'] -= 9.81 * sin(th) * side_ * dt
    # Tuck on the way down a wall pumps the transition for speed.
    coming = p['vs'] * side_ < 0
    if u.get('tuck') and coming and abs_(p['s']) > P['F']: p['vs'] -= side_ * 2.6 * sin(2 * th) * dt
    W = hypot(p['va'], p['vs'])
    loss = ((.34 if board else .29) + .0032 * W * W + (5.5 if u.get('brake') else 0)) * dt
    if W > .01: k = max_(0, W - loss) / W; p['va'] *= k; p['vs'] *= k
    # Carving from wall to wall scrubs the speed down the pipe.
    p['va'] -= (.0015 * p['va'] * p['va'] + .016 * p['va'] * abs_(p['vs'])) * dt
    p['va'] = max_(p['va'], 1.5)
    p['s'] += p['vs'] * dt
    r['d'] += p['va'] * dt
    r['length'] += hypot(p['va'], p['vs']) * dt
    T['presses'](r, u)
    S = P['S']
    if abs_(p['s']) >= S:
        if p['vs'] * side_ > 0: launch(r, c, emit, T); return True
        p['s'] = side_ * S
    place(r, c, u, dt)
    u['jump'] = False
    return True


def place(r, c, u, dt):
    """Where the pipe puts the rider, and how they are turned on the wall."""
    P = c['layout']['pipe']; p = r['pipe']; w = across(P, p['s']); dir_ = c['direction'](r['d'])
    y = P['base'](r['d']) + w['y']
    r['x'] = c['center'](r['d']) + w['u']
    r['vy'] = (y - r['y']) / dt; r['y'] = y; r['ground'] = y; r['jump'] = 0
    r['contact'] = True; r['air'] = 0
    hx = p['vs'] * cos(w['th']); hy = p['vs'] * sin(w['th']) * w['side']; V = hypot(p['va'], p['vs'])
    r['speed'] = V; r['top'] = max_(r['top'], V)
    r['yaw'] = clamp(dir_ + atan2(hx, p['va']), -1.5, 1.5)
    beta = asin(clamp(hy / max_(V, .01), -1, 1))
    # The wall's normal, turned with the pipe, against the heading's own up and right.
    ys = r['yaw']; ca = cos(dir_); sa = sin(dir_)
    n = [-sin(w['th']) * w['side'] * ca, cos(w['th']), sin(w['th']) * w['side'] * sa]
    right = [cos(ys), 0, -sin(ys)]; up = [-sin(beta) * sin(ys), cos(beta), -sin(beta) * cos(ys)]
    gamma = atan2(-(n[0] * right[0] + n[2] * right[2]), n[0] * up[0] + n[1] * up[1] + n[2] * up[2])
    r['pitch'] = damp(r['pitch'], beta, 30, dt); r['bank'] = damp(r['bank'], gamma, 30, dt)
    r['edge'] = damp(r['edge'], clamp(r['turn'] * .5, -.6, .6), 9, dt); r['lean'] = damp(r['lean'], r['edge'], 9, dt)
    r['tuck'] = damp(r['tuck'], .7 if u.get('tuck') else 0, 5, dt); r['brake'] = damp(r['brake'], 1 if u.get('brake') else 0, 8, dt)
    r['skid'] = damp(r['skid'], 0, 7, dt); r['spin'] = damp(r['spin'], 0, 14, dt)
    r['wobble'] = damp(r['wobble'], 0, 2.3, dt); r['land'] = damp(r['land'], 0, 5.8, dt); r['takeoff'] = damp(r['takeoff'], 0, 9, dt)
    r['carve'] = clamp(abs_(r['turn']) * .6); r['slide'] = 0


def launch(r, c, emit, T=TRICKS):
    """Off the top of the vertical: straight up, and the lip is held under the rider (hold)."""
    P = c['layout']['pipe']; p = r['pipe']; side_ = -1 if p['s'] < 0 else 1
    r['pipe'] = None
    r['pipeAir'] = {'side': side_}
    r['contact'] = False
    r['x'] = c['center'](r['d']) + side_ * P['lip']
    r['y'] = P['base'](r['d'])
    r['vy'] = abs_(p['vs'])
    r['speed'] = p['va']
    r['yaw'] = c['direction'](r['d'])
    r['air'] = 0; r['spin'] = 0; r['spinVelocity'] = 0; r['lastTakeoff'] = r['time']; r['takeoff'] = 1; r['grabTime'] = 0
    T['takeoff'](r)
    emit('air', None)


def hold(r, c):
    """In the air off the lip: carried a little in over the transition, facing down the pipe."""
    P = (c.get('layout') or {}).get('pipe'); a = r.get('pipeAir')
    if not P or not a: return
    r['x'] = c['center'](r['d']) + a['side'] * (P['lip'] - .45 * smooth(0, .45, r['air']))
    r['yaw'] = c['direction'](r['d'])


def height(r, c):
    """How high a rider in the air is; over the halfpipe it counts from the coping."""
    P = (c.get('layout') or {}).get('pipe')
    if not P or r['d'] < P['d0'] or r['d'] > P['d1'] or abs_(r['x'] - c['center'](r['d'])) > P['edge']: return r['jump']
    return r['y'] - max_(r['ground'], P['base'](r['d']))


def impact(r, c):
    """How hard a landing back on the wall is: only the part across the snow."""
    P = c['layout']['pipe']; u = r['x'] - c['center'](r['d'])
    th = across(P, arcOf(P, u))['th']
    return clamp(abs_(r['vy'] * cos(th)) / 8)


def landed(r, c, fell):
    """Back on the snow. Off the lip, or anywhere in the pipe, the wall takes it."""
    a = r.get('pipeAir')
    r['pipeAir'] = None
    if not (c.get('layout') or {}).get('pipe') or r.get('crash') or _gt0(r.get('down')): return
    if not a and not inPipe(c, r['x'], r['d']): return
    if r['d'] > c['layout']['pipe']['p1'] or r['d'] < c['layout']['pipe']['p0']: return
    P = c['layout']['pipe']; u = r['x'] - c['center'](r['d']); y = c['heightAt'](r['x'], r['d']) - P['base'](r['d'])
    s = arcOf(P, u, y); w = across(P, s)
    r['pipe'] = {'s': s, 'vs': fell * sin(w['th']) * w['side'], 'va': max_(1.5, r['speed'])}
    # Straight up and straight back down is backwards: unless it spun.
    if a: r['switch'] = not r.get('switch')


def leavePipe(r, c):
    P = c['layout']['pipe']; p = r['pipe']; w = across(P, p['s']); dir_ = c['direction'](r['d'])
    r['pipe'] = None
    # Out the bottom the rider straightens up to run on down the middle.
    hx = .3 * p['vs'] * cos(w['th'])
    r['speed'] = hypot(p['va'], hx)
    r['yaw'] = clamp(dir_ + atan2(hx, p['va']), -1.4, 1.4)
    r['x'] = c['center'](r['d']) + w['u']
    y = c['heightAt'](r['x'], r['d']); ahead = c['heightAt'](r['x'] + sin(r['yaw']) * r['speed'] / 120, r['d'] + cos(r['yaw']) * r['speed'] / 120)
    r['y'] = y; r['ground'] = y; r['vy'] = (ahead - y) * 120; r['contact'] = True


# ------------------------------------------------------------ the pilot ---

pilotSpeed = [8.5, 10.5, 12.5]


def pilot(c, r, line=1, out=None):
    """A scripted rider for a line (0 small, 1 medium, 2 large): down its lane, on every feature, the pipe, the big air."""
    if out is None: out = {'steer': 0, 'tuck': False, 'brake': False, 'jump': False}
    P = c.get('layout')
    out['jump'] = False; out['tuck'] = False; out['brake'] = False
    if r.get('crash'): out['steer'] = 1; return out
    if r.get('grind'):
        g = r['grind']
        out['steer'] = clamp(g['bal'] * 1.6, -1, 1) if g['armed'] else 0
        return out
    if r.get('pipe'):
        p = r['pipe']; side_ = -1 if p['s'] < 0 else 1; P2 = P['pipe']
        if abs_(p['vs']) > .5: out['side'] = sign(p['vs'])
        if out.get('side') is None: out['side'] = 1
        heading = out['side']
        # Across the flat to the next wall at about fifty degrees, then let it carry, pumping down each wall.
        phi = atan2(p['vs'], p['va'])
        need = sqrt(2 * 9.81 * (P2['H'] + 1.2)); V = hypot(p['va'], p['vs'])
        out['steer'] = clamp((heading * asin(clamp(need / V, 0, .95)) - phi) * 2.4, -1, 1) if abs_(p['s']) < P2['F'] else 0
        out['tuck'] = p['vs'] * side_ < 0 and abs_(p['s']) > P2['F'] and abs_(p['s']) < P2['F'] + P2['R'] * 1.3
        out['brake'] = V > 16.5
        return out
    if not r.get('contact'): out['steer'] = 0; return out
    # Where to be: on the line's lane, and lined up on the next feature well before its ramp.
    x = c['center'](r['d']) + lane(c, line, r['d'], P.get('thin') if P else None); dir_ = c['direction'](r['d'] + 6); fast = pilotSpeed[line]; near = False
    if P:
        pipe = P['pipe']
        # Down the middle into the pipe, out of it, and over the big air.
        if r['d'] > P['linesEnd'] - 4: x = c['center'](r['d']); fast = 13.5 if r['d'] < pipe['b'] + 20 else 99
        # Kickers and rollers kept in from the edge: over their middle.
        for it in P['items']:
            if it['line'] == line and not it.get('jib') and r['d'] > it['from'] - 30 and r['d'] < it['to']:
                x = mix(x, c['center'](r['d']) + it['x'], smooth(it['from'] - 30, it['from'] - 12, r['d']))
        for f in P['features']:
            if f['line'] != line or f['d1'] < r['d']: continue
            start = f['d0'] - f['ramp']['len'] - f['ramp']['deck']
            if start - 30 < r['d']:
                k = smooth(start - 30, start - 12, r['d'])
                x = mix(x, f['xa'] + f['ex'] * (r['d'] - f['d0']) / f['ed'], k); dir_ = mix(dir_, f['dir'], k); near = r['d'] > start - 3
            break
        # Rollers are ridden over, not jumped: under ten metres a second.
        for it in P['items']:
            if it['kind'] == 'rollers' and it['line'] == line and r['d'] > it['d'] - 25 and r['d'] < it['to']: fast = min_(fast, 8.5)
    want = dir_ + clamp((x - r['x']) * 1.8 / max_(r['speed'], 6), -.5, .5)
    out['steer'] = clamp((want - r['yaw']) * 3, -1, 1)
    out['brake'] = not near and r['speed'] > fast + 1.2
    out['tuck'] = r['speed'] < 4
    return out


if __name__ == '__main__':                      # python vento_park.py : hand-made checks, no node
    # hypot as V8's (values node gives; Python's math.hypot gives the first two an ulp off).
    assert hypot(3, 4) == 5 and hypot(0, 0) == 0 and hypot(-3, 0) == 3 and hypot(math.inf, math.nan) == math.inf
    assert hypot(.25, 1.25) == 1.2747548783981963 and hypot(.25, 1.5) == 1.5206906325745546 and hypot(1e300, 1e300) == 1.4142135623730952e300
    # A straight, even run: 14 m half width, falling 0.2 per metre, the snow flat across.
    half = lambda d: 14.0
    center = lambda d: 0.0
    middle = lambda d: -.2 * d
    natural = lambda x, d: middle(d)
    course = {'seed': 131, 'length': 1600, 'tuning': {'jumps': 100}, 'kicker': {'d': 1335, 'from': -150}, 'center': center, 'half': half, 'middle': middle}
    P = layout(course, natural)
    assert not P['thin'] and P['items'] and P['features'], 'a wide run has side-by-side lines'
    assert all(P['items'][i]['from'] <= P['items'][i + 1]['from'] for i in range(len(P['items']) - 1))
    for line in range(3):                       # no two items of a line overlap down the run
        its = [it for it in P['items'] if it['line'] == line]
        assert all(a['to'] <= b['from'] for a, b in zip(its, its[1:])), line
    pipe = P['pipe']
    assert pipe['p1'] - pipe['p0'] == 210 and abs(pipe['pitch'] - .2) < 1e-12
    assert wall(pipe, 0) == -pipe['H'] and wall(pipe, pipe['F'] + pipe['R'] + 1) == 0
    for s in (-9.0, -3.0, 0.0, 2.0, pipe['F'] + .5, pipe['S'] - .1):   # arc length out and back
        w = across(pipe, s); assert abs(arcOf(pipe, w['u'], w['y'] if abs(w['th'] - PI / 2) < 1e-12 else None) - s) < 1e-9, s
    f = P['features'][0]
    assert topAt(f, -1) == f['pts'][0][1] and topAt(f, 2) == f['pts'][-1][1] and abs(local(f, f['xb'], f['d1'])['q'] - f['len']) < 1e-9
    c = {'layout': P, 'center': center, 'direction': lambda d: 0.0, 'half': half, 'mode': 'park',
         'heightAt': lambda x, d: P['terrain'](x, d, x - center(d), abs(x - center(d)), half(d), middle(d), natural(x, d))}
    # Roll straight onto the first feature at 9 m/s and ride it to the end.
    t0 = -.02
    r = {'x': f['xa'] + f['ex'] * t0 * f['len'], 'd': f['d0'] + f['ed'] * t0 * f['len'], 'yaw': f['dir'], 'speed': 9.0, 'vy': 0.0, 'contact': True,
         'air': 0, 'time': 10.0, 'turn': 0.0, 'pitch': 0.0, 'bank': 0.0, 'tuck': 0.0, 'brake': 0.0, 'wobble': 0.0, 'press': 0.0, 'top': 0.0,
         'length': 0.0, 'spin': 0.0, 'switch': False, 'board': False, 'ground': 0.0, 'jump': 0.0, 'edge': 0.0, 'lean': 0.0,
         'skid': 0.0, 'land': 0.0, 'takeoff': 0.0, 'carve': 0.0, 'slide': 0.0}
    r['y'] = topAt(f, 0)
    events = []
    emit = lambda name, v=None: events.append(name)
    tumble = lambda *a: events.append('tumble')
    assert mount(r, c, {'steer': 0}, emit, tumble) and r['grind']['fi'] == 0 and events == ['grind']
    n = 0
    while r.get('grind') and n < 2000:
        u = pilot(c, r, f['line']); assert ride(r, c, u, 1 / 120, emit, {'trickassist': True}, tumble); n += 1
    assert not r['grind'] and events[-1] == 'style' and r['lastFeature'] == 0 and not r['contact'], events
    # Drop into the pipe and ride it with the pilot: it launches off the walls.
    d = (pipe['p0'] + pipe['p1']) / 2
    r.update(x=0.0, d=d, y=pipe['base'](d) - pipe['H'], yaw=0.0, speed=10.0, contact=True, grind=None, pipe=None, lastFeature=None)
    assert mount(r, c, {'steer': 0}, emit, tumble) and r['pipe']
    airs = 0
    for _ in range(1200):
        if not r.get('pipe'): break
        u = pilot(c, r, 1, u); ride(r, c, u, 1 / 120, emit, {'trickassist': True}, tumble)
        if r.get('pipeAir'): airs += 1; break
    assert airs, 'the pilot gets air out of the pipe'
    print('vento_park self-check ok: %d items, %d features, pipe %d m (R %.2f, F %.2f), jumps %d, plain %d, rode feature 0 in %d steps'
          % (len(P['items']), len(P['features']), pipe['length'], pipe['R'], pipe['F'], P['jumps'], P['plain'], n))
