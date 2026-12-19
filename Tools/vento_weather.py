"""The original game's weather and snow state (AlpineWorld 2.10, src/day.js, wind.js, snowpack.js, powder.js, moguls.js), ported for the Unreal playable.

Units and axes are the original's: metres, seconds, radians, degrees C for air and snow temperatures. A course point is
(x across the piste, d metres down it); three.js world space is x across, y up, z = -d. On Suncrest that is
Unreal +Y (x) and +X (d), with Unreal Z = y. Bearings and yaws: 0 is straight down the run, positive turns towards +x.

Ported line for line:
- day.js: lights, hours, skies, dayKey, parseDay, conditions (with its light() and feel() helpers and the `at(k)`
  sampler); the dawn and dusk light sets.
- wind.js: climate, driftThreshold, shelter, windOf, makeWind (gust, sample, uniforms).
- snowpack.js: makePack (read, press, push, settle, size).
- moguls.js: buildMoguls (bands, zone, bump, spacing, gap, height).
- powder.js: fxBudget (with snow-flow.js `limits`), Tracks (the groove geometry from the skis: berm, rows, the fine
  ribbon behind the skis and the coarse ribbon it hands rows to: update, keep, lift, reset, as float32 arrays laid
  out exactly as the JS BufferAttributes), and the state of SnowFX: setDetail/budget, capFor, reset, the wind
  sample at the camera and the blown-snow offsets (blowX/blowZ), how much spray each frame starts (residue, billow,
  wake, burst, the running particle index `i`), how many falling flakes and spindrift grains are drawn and the
  `blowing` level of the snow snakes.
shortcut: windGLSL (wind.js lines 63-75, shader text) is not ported; uniforms() gives the same values as plain dicts.
shortcut: Tracks' canvas texture and material (powder.js lines 21-49), its geometries and meshes (lines 51-61, 68-75,
  78) and the needsUpdate / setDrawRange calls (lines 53, 55, 67, 100-101, 107, 188) are left out; the vertex and uv
  arrays are kept as array('f') and `written` is the old ribbon's draw range.
shortcut: Tracks.update takes the stance (src/stance.js stance(r, {scale}), powder.js lines 166-168) as an argument
  `st` instead of computing it, so `scale` is the caller's business.
shortcut: SnowFX particles are not flown: the shader text and particles() (lines 200-244), the meshes and tables made
  in the constructor (lines 259-261, 263-266, 268-270, 272-279, 284-293: the rng, the contact shadow, the
  spray/drift/snakes/shed particle sets and their flake, grain and clump tables), build() and feet() (lines 313-336),
  fly() (lines 346-373: SnowFlow, SnowClouds, SnowCurl, SnowBanks; only its flying/seen flags are kept), clearAir's
  engine resets (lines 338-341), the setDetail particle and engine resets (lines 303-308), reset's particle clears
  (lines 377-379), the `live` getter (lines 385-388), burst()'s particles (lines 392-406), puff() (lines 410-423), and
  in tick() the contact shadow (lines 431-434), mesh visibility (lines 436-437), each spray particle's
  position/velocity/size and what only they use (ca/sa, deep, mistShare: lines 455, 460, 462, 465-494, 506-520,
  527-537, 539-557), the per-flake and per-grain positions (lines 560-561, 565-582, 584, 586, 589-606) and the clumps
  (lines 607-625), and dispose() (line 627, frees the meshes). SnowFX keeps no rng, so the counts it reports are the JS counts but no particle is drawn.
shortcut: JavaScript's string-to-number coercion is not modelled: pass numbers (a numeric string such as '2' for an
  hour, sky, weather or detail level is looked up as a key, not converted). None stands for JS null where it is
  passed explicitly (drop, seed, exposure, settle's k, as the JS treats null: 0), and a missing argument for the
  JS default.

Data shapes (plain dicts, JS property names):
  mountain m: {'temp', 'weather', 'summit', 'snow', optional 'wind': [mean, amp, bearing], 'snowing'}
              (trails.js `mountains` rows; a course's m after makeCourse for SnowFX/Tracks).
  day: {'hour': 0..4, 'sky': 0..4} or None (any other value, as in the JS, gives no conditions).
  course c (Tracks, SnowFX): {'m': mountain, 'seed': int, 'heightAt': f(x, d) -> y, 'exposure': f(d) -> 0..1,
              'wind': make_wind(m, seed), 'mode': 'race' | 'free' | ...} (trails.js makeCourse fields used here).
  rider r: physics.js state, keys x, d, y, yaw, pitch, bank, speed, length, contact, board, edge, carve, load, skid,
              slip, land, off, brake, ice, soft, sink, wet, down, ground, jump (missing or NaN optional keys count as
              0, a missing, 0 or NaN load as 1, as the JS `||` does).
  stance st: stance.js stance() output: {'contact', 'board', 'travel', 'skis': [{'side', 'heading', 'skid', 'edge',
              'bite', 'width', 'length', 'tip': {'x', 'd'}, 'tail': {'x', 'd'}}, ...]}.
  camera cam: {'position': {'x', 'y', 'z'}, 'fov': degrees}.
"""
import math
import re
from decimal import Decimal
from array import array

INF = math.inf


# --- helpers that behave like the JS ones (trails.js clamp/mix/smooth/random, Math.round) --------------------------
def _min(a, b): return a if a != a else b if b != b else min(a, b)      # Math.min/max: NaN wins, as in the JS
def _max(a, b): return a if a != a else b if b != b else max(a, b)
def clamp(x, a=0.0, b=1.0): return _min(b, _max(a, x))
def mix(a, b, k): return a + (b - a) * k
def smooth(a, b, v): k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k)
def js_round(x):
    """Math.round: halves go up (towards +infinity)."""
    if x != x or x in (INF, -INF): return x
    f = math.floor(x)
    return f + 1 if x - f >= .5 else f
def _int32(x):
    if x != x or x in (INF, -INF): return 0
    x = int(x) & 0xFFFFFFFF
    return x - 0x100000000 if x >= 0x80000000 else x
def _imul(a, b): return ((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF)) & 0xFFFFFFFF
def random(seed):
    """trails.js random(seed): mulberry32, the same numbers as the JS for the same seed."""
    state = [seed]
    def nxt():
        s = _int32(state[0] + 0x6D2B79F5)
        state[0] = s
        u = s & 0xFFFFFFFF
        t = _imul(u ^ (u >> 15), 1 | u)
        t = ((t + _imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt
def _truthy(v): return not (v is None or v is False or v == 0 or v == '' or (isinstance(v, float) and v != v))
def _num(v): return 0 if v is None or v != v else v       # `v || 0` for a number that may be missing
def _gt(v, b): return v is not None and v > b                 # `v > b` where undefined compares false
def _lt(v, b): return v is not None and v < b
def _ge(v, b): return v is not None and v >= b
def _index(lst, i):
    """lst[i] the JS way: undefined (None) unless i is a whole number in range."""
    if isinstance(i, bool) or not isinstance(i, (int, float)) or i != i or i < 0 or i >= len(lst) or i != int(i): return None
    return lst[int(i)]
def _js_num_str(x):
    """Number::toString: the shortest digits that read back as x (Python's repr finds the same ones), laid out the
    JS way: plain from 1e-7 up to 1e21, else 1.5e+21 / 1e-7."""
    if x != x: return 'NaN'
    if x in (INF, -INF): return 'Infinity' if x > 0 else '-Infinity'
    if x == 0: return '0'
    if x < 0: return '-' + _js_num_str(-x)
    _, ds, exp = Decimal(repr(x)).as_tuple()
    n = len(ds) + exp                                       # x = 0.<digits> * 10**n
    digits = ''.join(map(str, ds)).rstrip('0')
    k = len(digits)
    if k <= n <= 21: return digits + '0' * (n - k)
    if 0 < n <= 21: return digits[:n] + '.' + digits[n:]
    if -6 < n <= 0: return '0.' + '0' * -n + digits
    e = n - 1
    return (digits if k == 1 else digits[0] + '.' + digits[1:]) + 'e' + ('+' if e >= 0 else '-') + str(abs(e))
def _js_str(v):
    """String(v) as the JS writes it for `v + '-'`: numbers, booleans, null, arrays joined by commas, plain objects."""
    if v is None: return 'null'
    if v is True: return 'true'
    if v is False: return 'false'
    if isinstance(v, int):
        try: v = float(v)                                   # a JS number is a double
        except OverflowError: return 'Infinity' if v > 0 else '-Infinity'
    if isinstance(v, float): return _js_num_str(v)
    if isinstance(v, (list, tuple)): return ','.join('' if e is None else _js_str(e) for e in v)
    if isinstance(v, dict): return '[object Object]'
    return str(v)


# --- day.js -------------------------------------------------------------------------------------------------------
# Sky top, horizon, mist, sky fill, reflected fill, direct light, haze, sun, azimuth, altitude, diffuse and
# directional intensities, forest exposure. Sets 2 and 4 are the sunset and sunrise mountains.
lights = [
    ['#034486', '#bbdbfc', '#a0bfdf', '#bbd7ff', '#d0e3ff', '#fff2d9', .0068, '#fff5cf', 24.5, 12.6, 1.67, 3.45, '#ffffff'],
    ['#0a3c87', '#c3e3ff', '#afcbe7', '#bddaff', '#c5ddfe', '#fff6e5', .0057, '#fff9df', 24, 19, 1.78, 3.16, '#f0f6ff'],
    ['#2b5cab', '#ffd9a4', '#98acd8', '#8caef4', '#bcc6e8', '#ffd08e', .0062, '#fff0b8', 28, 11, 2.1, 4.6, '#dcd8e8'],
    ['#657997', '#d5e4f0', '#c1d2e2', '#c4dffa', '#b1c6d7', '#f3f7ff', .0125, '#fff9f2', -31, 17, 2.45, 1.08, '#dbebff'],
    ['#3a58ad', '#ffcbac', '#9eaad8', '#8dacf2', '#b4c3ec', '#ffcc98', .0062, '#ffefc4', 32, 10, 2, 4.8, '#e4d4e4'],
    ['#031028', '#3864a3', '#2b4c78', '#5e95da', '#5e75b4', '#93c7ff', .0088, '#d9efff', -27, 17, 1.28, 1.89, '#819ddd'],
]
# The ends of a bluebird day in midwinter.
dawn = ['#3f69c0', '#7ab6fb', '#9dbfee', '#86aaf0', '#a4baf0', '#ffe2b0', .0048, '#fff3d0', 29, 10.5, 2.2, 4.5, '#c2cff0']
dusk = ['#3a62b8', '#80b6f8', '#9ab8e8', '#80a2ee', '#9fb4ea', '#ffd094', .005, '#ffeabc', -30, 8.5, 2.1, 4.7, '#b9c6ea']
# Sun strength on the snow, how far the air has warmed since mid-morning and how many people have been down.
hours = [
    {'id': 'first', 'label': 'First chair', 'clock': '08:40', 'sun': .22, 'warm': -3, 'traffic': 0},
    {'id': 'morning', 'label': 'Mid-morning', 'clock': '10:30', 'sun': .7, 'warm': 0, 'traffic': .3},
    {'id': 'noon', 'label': 'Midday', 'clock': '12:30', 'sun': 1, 'warm': 3.5, 'traffic': .58},
    {'id': 'afternoon', 'label': 'Afternoon', 'clock': '14:45', 'sun': .72, 'warm': 4.5, 'traffic': .85},
    {'id': 'last', 'label': 'Last lift', 'clock': '16:20', 'sun': .08, 'warm': -1.5, 'traffic': 1},
]
skies = [
    {'id': 'clear', 'label': 'Bluebird', 'type': 'sun', 'cloud': 0, 'warm': 0, 'wind': 1},
    {'id': 'cloud', 'label': 'Overcast', 'type': 'snow', 'cloud': .85, 'warm': .8, 'wind': 1.1},
    {'id': 'snow', 'label': 'Snowing', 'type': 'snow', 'cloud': 1, 'warm': -1.5, 'wind': 1.3},
    {'id': 'thaw', 'label': 'Spring thaw', 'type': 'sun', 'cloud': .15, 'warm': 7.5, 'wind': .9},
    {'id': 'frost', 'label': 'Hard frost', 'type': 'sun', 'cloud': 0, 'warm': -7, 'wind': .8},
]


def day_key(day):
    """dayKey: '<hour>-<sky>', or '' with no day."""
    if not _truthy(day): return ''
    def part(k): return _js_str(day[k]) if isinstance(day, dict) and k in day else 'undefined'
    return part('hour') + '-' + part('sky')


def parse_day(text):
    """parseDay: '2-3' -> {'hour': 2, 'sky': 3}; anything else -> None."""
    m = re.fullmatch(r'([0-4])-([0-4])', text if isinstance(text, str) else '')
    return {'hour': int(m.group(1)), 'sky': int(m.group(2))} if m else None


def _hex(c): return [int(c[i:i + 2], 16) for i in (1, 3, 5)]
def _blend(a, b, k):
    return ['#' + ''.join(format(int(js_round(mix(n, _hex(b[i])[j], k))), '02x') for j, n in enumerate(_hex(v))) if isinstance(v, str)
            else mix(v, b[i], k) for i, v in enumerate(a)]


def _light(m, hour, sky):
    """The light for an hour under a given sky (day.js light())."""
    w = m.get('weather')
    if w == 5: return {'set': lights[5], 'look': 5}
    # `m.weather<2`: a missing weather compares false, a null one as 0. lights[w] is undefined unless w is a whole
    # number in range (2.0 is fine), and the JS then throws where it uses noon; so does this (TypeError).
    below = ('weather' in m) if w is None else _lt(w, 2)
    noon = _index(lights, w if below else 1 if _gt(m.get('summit'), 3000) else 0)
    if sky['cloud'] > .5:
        dim = [.8, .95, 1, .93, .7][hour]
        set_ = list(lights[3])
        set_[6] = .0135 if sky['id'] == 'snow' else .0092
        set_[10] *= dim; set_[11] *= dim * (1 if sky['id'] == 'snow' else 1.3)
        return {'set': set_, 'look': 3}
    look = 0
    if hour == 0: set_ = list(dawn); look = 4
    elif hour == 1: set_ = list(noon)
    elif hour == 2: set_ = list(noon); set_[8] = 7; set_[9] = 27; set_[11] *= 1.06
    elif hour == 3: set_ = _blend(noon, dusk, .3); set_[8] = -26; set_[9] = 15
    else: set_ = list(dusk); look = 2
    # Meltwater in the air on a thaw, hard clarity in a frost.
    if sky['id'] == 'thaw': set_[6] *= 1.18
    if sky['id'] == 'frost': set_[6] *= .82
    return {'set': set_, 'look': look}


def _feel(m, sky, h):
    """How warm the snow surface runs: air temperature plus what the sun adds."""
    return m['temp'] + sky['warm'] + h['warm'] * (1 - .6 * sky['cloud']) + 3.5 * h['sun'] * (1 - .85 * sky['cloud'])


def conditions(m, day, drop=400):
    """day.js conditions(m, day, drop): the snow, light, wind and piste report for an hour and sky, or None.
    The result's 'at'(k, out=None) samples the wet and refrozen shares at k = 0 (top station) .. 1 (bottom)."""
    if not _truthy(day): return None
    if not isinstance(day, dict): return None               # 3, 'x', [1], true: day.hour is undefined, so null
    h, sky = _index(hours, day.get('hour')), _index(skies, day.get('sky'))
    if not h or not sky: return None
    hour = int(day['hour'])                                 # a whole number by now (2.0 counts as 2, as in the JS)
    air = js_round(m['temp'] + sky['warm'] + h['warm'] * (1 - .6 * sky['cloud']))
    now = _feel(m, sky, h)
    peak = -99
    i = 0
    while i <= hour: peak = max(peak, _feel(m, sky, hours[i])); i += 1
    # The valley end of a run is about two thirds of a degree warmer for every hundred metres it drops.
    lapse = (0 if drop is None else drop) * .0065           # an explicit null is 0, as in the JS

    def at(k, out=None):
        if out is None: out = {}
        shift = (k - .5) * lapse; t = now + shift
        wet = smooth(0, 5, t)
        thawed = 1 if sky['id'] == 'frost' else smooth(0, 5, peak + shift)
        out['wet'] = wet
        # Snow that was wet and has dropped back below freezing sets hard.
        out['refrozen'] = clamp(thawed - wet) * smooth(2.5, -2.5, t) * (1 - .55 * h['sun'] if sky['id'] == 'frost' else 1)
        return out
    fresh = 8 + 4 * hour if sky['id'] == 'snow' else 0
    traffic = h['traffic'] * (.6 if sky['id'] == 'snow' else 1)
    mid, low, high = at(.5), at(1), at(0)
    lit = _light(m, hour, sky)
    # What a piste report would say, worst news first.
    notes = []
    if fresh: notes.append(_js_str(fresh) + ' cm of new snow and still falling')
    if low['refrozen'] > .45 and high['refrozen'] > .45: notes.append('Refrozen and rock hard from top to bottom')
    elif low['refrozen'] > .45: notes.append('Refrozen and icy low down')
    elif high['refrozen'] > .45: notes.append('Refrozen and icy up top')
    if low['wet'] > .5 and high['wet'] > .5: notes.append('Wet, heavy snow all the way down')
    elif low['wet'] > .5: notes.append('Slush on the lower piste')
    if not fresh and traffic > .7 and m['snow'] < 30 and mid['wet'] < .4: notes.append('Scraped to ice on the steeps')
    elif not fresh and traffic > .5: notes.append('Chopped up, with soft piles at the sides')
    if traffic < .1 and not fresh and mid['refrozen'] < .3: notes.append('Fresh corduroy, nobody on it yet')
    if air <= -14: notes.append('Cold, dry and slow')
    if sky['cloud'] > .5 and not fresh: notes.append('Flat light')
    if not notes: notes.append('Packed and grippy')
    return {'day': day, 'key': day_key(day), 'hour': h, 'sky': sky, 'air': air, 'sun': h['sun'] * (1 - .85 * sky['cloud']),
            'cloud': sky['cloud'], 'fresh': fresh, 'traffic': traffic, 'snowing': sky['id'] == 'snow', 'at': at,
            'wet': mid['wet'], 'refrozen': mid['refrozen'], 'wetTop': high['wet'], 'wetBottom': low['wet'],
            'cold': smooth(-11, -18, air), 'wind': sky['wind'] * (1.1 if hour == 3 else 1), 'set': lit['set'], 'look': lit['look'],
            'label': h['label'] + ' \u00b7 ' + sky['label'], 'clock': h['clock'], 'notes': notes}


# --- wind.js ------------------------------------------------------------------------------------------------------
# Mean speed and gust amplitude in m/s, then the bearing the air travels toward, from the fall line.
climate = [
    [3.1, 3.3, 1.86],    # Vento: sunny valley breeze across the slope
    [6.4, 5.9, 1.22],    # Arolla: clear and exposed, steady glacier wind
    [2.3, 2.5, -1.74],   # Kestrel: calm evening with the odd puff
    [4.4, 4.6, -2.13],   # Asahi: snow showers pushed along the hill
    [3.5, 4.0, 2.42],    # Lumiere: cold air draining at sunrise
    [7.0, 6.6, -1.13],   # Boreal: arctic night, long strong gusts
]
driftThreshold = 5.6     # m/s: snow starts to move along the surface
shelter = .34            # share of the open-slope wind that reaches the piste inside mature forest


def wind_of(m):
    """windOf: [mean, gust, bearing] for a mountain, before the day's weather scales it."""
    if m.get('wind') is not None: return m['wind']
    c = _index(climate, m.get('weather'))
    return c if c is not None else climate[0]


def make_wind(m, seed=1):
    """makeWind(m, seed): one deterministic wind field per course. Returns a dict with the JS fields and the
    functions gust(t, x, z) -> 0..1 and sample(t, x, z, exposure=1, out=None) -> {'x', 'z', 'gust', 'speed'}
    (x, z are three.js world coordinates: z = -d)."""
    mean, amp, bearing = wind_of(m)
    rng = random((0 if seed is None else seed) * 29 + 7)       # null counts as 0, as in the JS
    phase = [rng() * 6.283, rng() * 6.283, rng() * 6.283]
    dx, dz = math.sin(bearing), -math.cos(bearing)
    travel = max(3, mean * 1.25)

    def gust(t, x, z):
        u = t - (x * dx + z * dz) / travel
        n = .55 * math.sin(.39 * u + phase[0]) + .30 * math.sin(.97 * u + phase[1]) + .15 * math.sin(2.3 * u + phase[2])
        return smooth(-.2, .86, n)

    def sample(t, x, z, exposure=1, out=None):
        if out is None: out = {}
        g = gust(t, x, z)
        u = t - (x * dx + z * dz) / travel
        veer = .2 * math.sin(.11 * u + phase[1]) + .09 * math.sin(.53 * u + phase[2])
        c, s = math.cos(veer), math.sin(veer)
        out['x'] = dx * c - dz * s
        out['z'] = dx * s + dz * c
        out['gust'] = g
        out['speed'] = (mean * (.74 + .07 * math.sin(.071 * u + phase[0])) + amp * g) * mix(shelter, 1, clamp(0 if exposure is None else exposure))
        return out

    def uniforms():
        return {'windDir': {'value': [dx, dz]}, 'windMean': {'value': mean}, 'windAmp': {'value': amp},
                'windTravel': {'value': travel}, 'windPhase': {'value': phase}, 'windTime': {'value': 0}}
    return {'mean': mean, 'amp': amp, 'bearing': bearing, 'dx': dx, 'dz': dz, 'travel': travel, 'phase': phase,
            'gust': gust, 'sample': sample, 'uniforms': uniforms}


# --- snowpack.js --------------------------------------------------------------------------------------------------
across, along, limit = .6, 1.2, 90000


class Pack:
    """makePack(): what riders have done to the snow, in cells .6 m across by 1.2 m along the piste."""
    def __init__(self): self.cells = {}

    @staticmethod
    def key(x, d):
        k = float(js_round(d / along)) * 8192 + float(js_round(x / across)) + 4096     # a double, as the JS Map key
        return 'NaN' if k != k else k            # a Map finds a NaN key again (SameValueZero); a dict would not

    def cell(self, x, d):
        k = self.key(x, d)
        c = self.cells.get(k)
        if not c:
            if len(self.cells) >= limit: return None
            c = {'pack': 0, 'pile': 0}
            self.cells[k] = c
        return c

    def read(self, x, d, out=None):
        """Fills and returns `out` with the packing (0..1) and loose pile (0..1) at a point."""
        if out is None: out = {}
        c = self.cells.get(self.key(x, d))
        out['pack'] = c['pack'] if c else 0; out['pile'] = c['pile'] if c else 0
        return out

    def press(self, x, d, amount):
        """A base slides over the snow and presses it down. A pile is flattened."""
        c = self.cell(x, d)
        if not c: return
        c['pack'] = _min(1, c['pack'] + amount)
        c['pile'] = _max(0, c['pile'] - amount * 1.6)

    def push(self, x, d, amount):
        """Loose snow thrown off an edge lands here."""
        c = self.cell(x, d)
        if c: c['pile'] = _min(1, c['pile'] + amount)

    def settle(self, k=1):
        """New snow or the groomer wipes the slate: k of 1 clears everything."""
        if k is None: k = 0                       # an explicit null: 1 - null is 1, nothing changes
        if k >= 1: self.cells.clear(); return
        for c in self.cells.values(): c['pack'] *= 1 - k; c['pile'] *= 1 - k

    @property
    def size(self): return len(self.cells)


def make_pack(): return Pack()


# --- moguls.js ----------------------------------------------------------------------------------------------------
def build_moguls(length, route, seed, scale=1):
    """buildMoguls(length, route, seed, scale): the staggered bump field. Returns {'bands', 'zone'(d), 'bump'(x, d, half),
    'spacing', 'gap', 'height'}; bump is metres of extra height at course point (x, d) on a piste `half` wide."""
    rng = random(seed * 704 + 112)
    bands = []
    spacing = 7.45 - route * .77
    gap = 4.82 - route * .334
    phase = rng() * math.pi * 2
    height = (.59 + route * .113) * scale
    d = 62
    while d < length - 86:
        rows = 11 + route * 2 + math.floor(rng() * 5)
        finish = min(length - 58, d + spacing * rows)
        if finish - d > spacing * 3: bands.append({'start': d, 'finish': finish, 'index': len(bands)})
        d = finish + 25 + math.floor(rng() * 27)

    def zone(d):
        for band in bands:
            if d <= band['start']: return 0
            if d < band['finish']: return smooth(band['start'], band['start'] + 10, d) * (1 - smooth(band['finish'] - 10, band['finish'], d))
        return 0

    def bump(x, d, half):
        if abs(x) > half - 1.65: return 0
        strength = zone(d) * smooth(1.68, 3.78, half - abs(x))
        if not strength or strength != strength: return 0
        row = d / spacing + .087 * math.sin(d * .148 + phase) + .115 * math.sin(x * .46 + phase)
        mid = math.floor(row)
        elevation = 0
        for k in (mid, mid + 1):
            side = x / gap + math.fmod(k, 2) * .5 + .12 * math.sin(k * 2.42 + phase) + .135 * math.sin(d * .045 + phase)
            lane = js_round(side)
            lateral = side - lane
            dz = (row - k) + .057 * math.cos(lane * 2.45 + k * 6.567)
            amount = 1 + .138 * math.cos(k * .87 + lane * 2.34 + phase) + .067 * math.sin(lane * 6.47 - k * .651)
            # A steeper downhill face, a rounded cap and a long approach trough.
            rx = lateral * (1.78 + .096 * math.sin(lane + k * .95))
            rz = dz * (1.78 if dz > 0 else 1.33)
            radius = clamp(1 - rx * rx - rz * rz)
            elevation += radius * radius * (1.17 - .17 * radius) * amount
        return strength * height * (elevation - .153)
    return {'bands': bands, 'zone': zone, 'bump': bump, 'spacing': spacing, 'gap': gap, 'height': height}


# --- powder.js ----------------------------------------------------------------------------------------------------
limits = [252, 1152, 160]                     # snow-flow.js: the most mist, grains and clods alive
flowBudget = [None, [144, 632, 84], limits]
tints = ['#f7fdff', '#eef5ff', '#ffe9cf', '#fdfdff', '#ffe4ea', '#acc8fb']


def fx_budget(level):
    """fxBudget(level): particle budgets for detail 0 (lite), 1 (standard), 2 (full)."""
    if _gt(level, 0):
        b = _index(flowBudget, level)
        if b is None: raise TypeError("Cannot read properties of undefined (reading '0')")   # as the JS throws
        return {'spray': b[0] + b[1] + b[2], 'flow': b, 'flakes': 1800, 'grains': 460, 'clumps': 280, 'share': 1, 'cap': .3 if level > 1 else .21}
    return {'spray': 430, 'flakes': 900, 'grains': 230, 'clumps': 140, 'share': .5, 'cap': .13}


def _zeros(n): return array('f', bytes(4 * n))


class Tracks:
    """powder.js Tracks: a pair of shallow, broken grooves (one wide one for a board) laid from where stance.js puts
    the skis. pos/uv are the fine ribbon (n*2*18 vertices, xyz / uv), oldPos/oldUV the coarse ribbon of rows handed
    on from earlier in the descent (kept*6 vertices), `written` of them drawn."""
    def __init__(self, c):
        self.course = c
        # Height of the pushed-up edge: a hint on hardpack, a real lip in deep snow.
        self.berm = .012 + .085 * clamp(c['m']['snow'] / 55)
        self.n = 276
        self.pos = _zeros(self.n * 2 * 18 * 3)
        self.uv = _zeros(self.n * 2 * 18 * 2)
        self.kept = 6200
        self.oldPos = _zeros(self.kept * 6 * 3)
        self.oldUV = _zeros(self.kept * 6 * 2)
        self.oi = 0; self.written = 0; self.queue = []; self.mark = -9
        self.corner = [[0, 0], [0, 0], [0, 0], [0, 0]]
        self.now = None; self.st = None
        self.reset()

    def keep(self, until):
        """Hand rows that the fine ribbon has moved past to the coarse one."""
        q = self.queue
        count = len(self.oldPos) // 3
        wrote = False
        while len(q) > 1 and q[1]['length'] < until:
            a = q.pop(0); b = q[0]
            if len(a['rows']) != len(b['rows']) or b['d'] - a['d'] > 6 or b['d'] < a['d']: continue
            for s in range(len(a['rows'])):
                p, q2 = a['rows'][s]; u, v = b['rows'][s]
                for point, side, ln in ((p, 0, a['length']), (q2, 1, a['length']), (u, 0, b['length']), (u, 0, b['length']), (q2, 1, a['length']), (v, 1, b['length'])):
                    o = self.oi
                    self.oldPos[o * 3] = point[0]; self.oldPos[o * 3 + 1] = point[1]; self.oldPos[o * 3 + 2] = point[2]
                    self.oldUV[o * 2] = side; self.oldUV[o * 2 + 1] = ln * .82
                    self.oi = (self.oi + 1) % count
                self.written = min(count, self.written + 6)
            wrote = True
        return wrote

    def reset(self):
        self.keep(INF)
        del self.queue[:]; self.mark = -9
        self.last = None; self.head = 0; self.i = 0; self.pos[:] = _zeros(len(self.pos))

    def lift(self):
        """Leave the snow: the stretch drawn up to the skis stays where it is."""
        self.i = (self.i + self.head) % (len(self.pos) // 3)
        self.head = 0; self.last = None

    def rows(self, r, st, out):
        """One row across each ski's mark (or the board's), at its trailing edge: [x, y, z, u, v] for a lip, the
        floor, the floor and the other lip (x, y, z in three.js world space)."""
        yaw = st['travel']; tx, td, nx, nd = math.sin(yaw), math.cos(yaw), math.cos(yaw), -math.sin(yaw); q = self.corner
        soft = _num(r.get('soft')); loose = 1 + .45 * soft + .5 * _num(r.get('off')) + 2.2 * _num(r.get('sink'))
        displaced = .24 * abs(_num(r.get('skid'))) + .043 * _num(r.get('carve')) + .056 * _num(r.get('land')) + .05 * _num(r.get('slip'))
        for i in range(len(st['skis'])):
            e, row = st['skis'][i], out[i]
            # The cut: the whole base when it skids flat, a slot at the loaded edge when the edge bites.
            bx, bd = math.cos(e['heading']), -math.sin(e['heading'])
            w = e['width'] * (1 - .72 * e['bite']) * min(1.7, loose); shift = e['edge'] * (e['width'] - w) / 2
            for j in range(4):
                end = e['tail'] if j < 2 else e['tip']; side = shift + (-w / 2 if j == 0 or j == 3 else w / 2)
                x = end['x'] + bx * side - r['x']; d = end['d'] + bd * side - r['d']
                q[j][0] = x * nx + d * nd; q[j][1] = x * tx + d * td
            lo, hi = INF, -INF
            for p in q: lo = min(lo, p[0]); hi = max(hi, p[0])

            def behind(u):
                """The back of the footprint at a lateral offset: where the ski has just been."""
                s = INF
                for j in range(4):
                    a, b = q[j], q[(j + 1) % 4]; du = b[0] - a[0]
                    if abs(du) < 1e-6:
                        if abs(u - a[0]) < 1e-4: s = min(s, a[1], b[1])
                        continue
                    t = (u - a[0]) / du
                    if -1e-6 <= t <= 1 + 1e-6: s = min(s, a[1] + t * (b[1] - a[1]))
                return s if s < INF else q[0][1]
            # Bend the row along the ski only once the sweep beyond the base shows.
            back = min(q[0][1], q[1][1], q[2][1], q[3][1]); bend = smooth(.06, .24, e['length'] * abs(math.sin(e['skid'])))
            s0 = back + (behind(lo) - back) * bend; s1 = back + (behind(hi) - back) * bend
            # Raised lips just outside the cut.
            margin = ((.05 if st['board'] else .03) + (.7 if st['board'] else .34) * displaced) * loose + .012 * math.sin(r['length'] * 2.6 + e['side']) * (1 - e['bite'])
            lift = self.berm * (.55 + .45 * min(1, (hi - lo + 2 * margin) / .3)) * (1 - .7 * e['bite']) * min(2.2, loose + .6 * soft)
            loaded = e['edge'] * (bx * nx + bd * nd)
            v = r['length'] * .82 + e['side'] * .31
            for j in range(4):
                u = lo - margin if j == 0 else lo if j == 1 else hi if j == 2 else hi + margin; s = s0 if j < 2 else s1
                up = 0 if j == 1 or j == 2 else lift * (1 if loaded == 0 else 1.25 if (j == 0) == (loaded < 0) else .45)
                x = r['x'] + nx * u + tx * s; d = r['d'] + nd * u + td * s; p = row[j]
                p[0] = x; p[1] = self.course['heightAt'](x, d) + .014 + up; p[2] = -d
                p[3] = 0 if j == 0 else .29 if j == 1 else .71 if j == 2 else 1; p[4] = v + s * .82
        return out

    def update(self, r, st):
        """One frame on the snow. `st` = stance.js stance(r, {scale}) for this frame."""
        self.st = st
        # Edges leave almost nothing on ice, so the line breaks across a patch.
        if not st['contact'] or r['d'] < .28 or _gt(r.get('ice'), .62): self.lift(); return
        n = len(st['skis'])
        if self.now is None: self.now = [[[0, 0, 0, 0, 0] for _ in range(4)] for _ in range(2)]
        now = self.rows(r, st, self.now)
        last = self.last
        if last and (len(last['rows']) != n or math.hypot(r['x'] - last['x'], r['d'] - last['d']) > 6): self.lift(); last = None

        def copy(): return {'x': r['x'], 'd': r['d'], 'length': r['length'], 'rows': [[list(p) for p in row] for row in now[:n]]}
        if not last: self.last = copy(); return
        # The newest stretch runs from the last row laid down to the skis as they are this frame.
        k = self.i; count = len(self.pos) // 3
        for s in range(n):
            a, row = last['rows'][s], now[s]
            for q in range(3):
                for x, y, z, u, v in (a[q], a[q + 1], row[q], row[q], a[q + 1], row[q + 1]):
                    self.pos[k * 3] = x; self.pos[k * 3 + 1] = y; self.pos[k * 3 + 2] = z
                    self.uv[k * 2] = u; self.uv[k * 2 + 1] = v
                    k = (k + 1) % count
        self.head = n * 18
        if r['length'] - last['length'] < .156: return
        # Far enough: keep this stretch and start the next from here.
        self.i = k; self.head = 0
        self.last = copy(); rows = self.last['rows']
        if r['length'] - self.mark >= 1:
            self.mark = r['length']
            self.queue.append({'d': r['d'], 'length': r['length'], 'rows': [[row[0], row[3]] for row in rows]})
            self.keep(r['length'] - 46)


class SnowFX:
    """powder.js SnowFX, the snow state only (see the shortcuts above). tick() returns what the frame should draw:
    {'focal', 'cap', 'windX', 'windZ', 'spray' (spray particles started this frame), 'flakes' (falling flakes drawn),
    'flake' (their size factor), 'blowing' (0..1 snow snakes), 'grains' (spindrift grains considered), 'fly'
    (standard/full detail: the arguments the JS passes to fly(), else None)}."""
    def __init__(self, c, tracks=True):
        self.c = c
        self.tint = _index(tints, c['m'].get('weather'))
        self.tracks = Tracks(c) if tracks else None
        sn = c['m'].get('snowing')
        self.snow = sn if sn is not None else c['m'].get('weather') == 3
        self.air = {'x': 0, 'z': -1, 'speed': 0, 'gust': 0}
        self.blowX = self.blowZ = 0
        self.i = 0
        self.residue = 0
        self.billow = self.wake = self.landed = None          # undefined in the JS until the first lite frame or reset()
        self.flying = self.seen = None
        self.windTime = None
        self.detail = None; self.budget = None
        self.set_detail(1)

    def set_detail(self, level):
        """0 lite, 1 standard, 2 full (None counts as 1)."""
        level = 2 if _ge(level, 2) else 1 if _ge(level, 1) or level is None else 0
        if level == self.detail: return
        self.detail = level
        self.budget = fx_budget(level)
        if not level: self.clear_air()

    def clear_air(self): self.flying = self.seen = False

    def reset(self):
        if self.tracks: self.tracks.reset()
        self.clear_air()
        self.landed = 0
        self.residue = self.wake = self.billow = 0

    def cap_for(self, height): return max(48, js_round(height * self.budget['cap']))

    def _burst(self, n):
        n = math.ceil(n * self.budget['share'])
        self.i += n
        return n

    def tick(self, dt, t, cam, r, ride, angle, height, high=True, enabled=True, st=None):
        """One frame. `angle` only turns the contact shadow (not ported); `st` (stance) lays the tracks when given."""
        focal = height * .5 / math.tan(cam['fov'] * math.pi / 360)
        c, budget = self.c, self.budget; share = budget['share']
        p0 = cam['position']
        # One sample of the course wind at the camera moves every loose particle.
        air = c['wind']['sample'](self.windTime if self.windTime is not None else t, p0['x'], p0['z'], c['exposure'](-p0['z']), self.air)
        windX, windZ = air['x'] * air['speed'], air['z'] * air['speed']
        self.blowX += windX * dt; self.blowZ += windZ * dt
        flow = self.detail > 0
        if ride and st is not None and self.tracks: self.tracks.update(r, st)
        out = {'focal': focal, 'windX': windX, 'windZ': windZ, 'spray': 0, 'fly': None}
        i0 = self.i
        if flow:
            if ride and enabled:
                self.flying = True; self.seen = True
                out['fly'] = {'high': high, 'focal': focal, 'cap': self.cap_for(height), 'windX': windX, 'windZ': windZ}
            elif self.flying: self.clear_air()
        elif ride:
            k = clamp(r['speed'] / 22)
            load = clamp(c['m']['snow'] / 54)
            # How much snow the edges move.
            ice, soft, slip = _num(r.get('ice')), _num(r.get('soft')), _num(r.get('slip'))
            down = 1 if _gt(r.get('down'), 0) else 0; wet = _num(r.get('wet')); skid = abs(_num(r.get('skid'))); sink = _num(r.get('sink'))
            rl = r.get('load') if _truthy(r.get('load')) else 1   # `r.load||1`: a NaN or 0 load counts as 1
            p = clamp(.5 * r['carve'] + .3 * abs(r['edge']) * rl + r['land'] * 1.19 + r['off'] * .82 + .35 * skid + .62 * slip + down)
            depth = (.6 + load * .8) * (1.37 if c.get('mode') == 'free' else 1) * (1 + .9 * soft + .5 * r['off'] + 1.6 * sink) * (1 - .72 * ice) * (1 - .3 * wet)
            rate = (108 + 598 * p + 315 * r['land'] + 500 * down) * k * (1.22 if r.get('board') else 1) * (1 if high else .55) * (.59 + depth * .51) * (1 - .45 * ice)
            if r.get('contact') and enabled: self.residue += rate * share * (1 + .5 * clamp(1.3 * max(slip, skid) + r['brake'])) * dt
            # The moment of landing throws a ring of snow out from under the feet.
            if r['land'] > .3 and _lt(self.landed, .12) and enabled: self._burst(22 + js_round(40 * r['land'] * (.5 + depth * .5)))
            self.landed = r['land']
            wall = clamp(1.3 * max(slip, skid) + r['brake'] + down)
            dry = (1 - ice) * (1 - wet)
            while self.residue >= 1: self.residue -= 1; self.i += 1
            # The cloud itself: big soft puffs off a turn in deep snow.
            turn = clamp(.8 * abs(r['edge']) * rl + .8 * wall + .3 * r['carve'])
            deepK = clamp(.75 * soft + 4 * sink + .5 * r['off']) * dry
            puffs = k * ((10 + 38 * turn) * deepK + 22 * turn * (1 - deepK) * (1 - .7 * ice) * (1 - wet)) if r.get('contact') and enabled else 0
            self.billow = _num(self.billow) + puffs * share * dt
            while self.billow >= 1: self.billow -= 1; self.i += 1
            # Sunk in loose snow, the legs push a bow wave that boils up round the shins.
            sunk = clamp(sink * 7) * clamp(r['speed'] / 5) if r.get('contact') and enabled else 0
            self.wake = _num(self.wake) + sunk * 150 * share * dt
            while self.wake >= 1: self.wake -= 1; self.i += 1
            out.update(p=p, depth=depth, rate=rate, wall=wall, turn=turn, deepK=deepK, sunk=sunk)
        out['spray'] = self.i - i0
        out['cap'] = self.cap_for(height)
        count = (((1800 if high else 890) if self.snow else 210 if high else 100)) if enabled else 0
        out['flakes'] = js_round(clamp(count * (.82 + c['m']['snow'] / 83) * share, 0, budget['flakes']))
        out['flake'] = 1.6 - .6 * share
        # Snow snakes. Transport starts near 6 m/s and loose, deep snow feeds it.
        blowing = clamp((air['speed'] - driftThreshold) / 3.4) * clamp(.5 + c['m']['snow'] / 46) if enabled else 0
        out['blowing'] = blowing
        out['grains'] = js_round((460 if high else 170) * share) if blowing > .01 else 0
        return out


if __name__ == '__main__':                      # python vento_weather.py : hand-derived checks against the JS
    vento = {'temp': -6, 'snow': 19, 'weather': 0, 'summit': 2840}
    assert parse_day('2-3') == {'hour': 2, 'sky': 3} and parse_day('5-1') is None and parse_day('2-3\n') is None and parse_day(23) is None
    assert day_key({'hour': 2, 'sky': 3}) == '2-3' and day_key(None) == '' and conditions(vento, None) is None
    assert conditions(vento, 3) is None and conditions(vento, [1]) is None and conditions(vento, 'x') is None
    assert conditions(vento, {'hour': 5, 'sky': 0}) is None
    # Whole-number floats work as in the JS, an explicit null drop is no lapse, NaN stays NaN in the snowpack.
    assert conditions(dict(vento, weather=1.0), {'hour': 2.0, 'sky': 1.0})['look'] == 3 and conditions(dict(vento, weather=0.0), {'hour': 1.0, 'sky': 0})['set'] == lights[0]
    assert day_key({'hour': 1e-7, 'sky': [1, 2]}) == '1e-7-1,2' and day_key({'hour': 2.0, 'sky': 1e21}) == '2-1e+21'
    assert conditions(vento, {'hour': 3, 'sky': 0}, None)['wetTop'] == conditions(vento, {'hour': 3, 'sky': 0}, None)['wetBottom']
    pn = make_pack(); pn.press(math.nan, 0, .5); pn.press(0, math.nan, .5); pn.push(1, 1, math.nan)
    assert pn.size == 2 and pn.read(math.nan, 1)['pack'] == 1 and math.isnan(pn.read(1, 1)['pile'])
    noon = conditions(vento, {'hour': 2, 'sky': 0})          # -6 + 0 + 3.5 = -2.5 C air, sun lights the snow
    assert noon['air'] == -2 and noon['set'][8] == 7 and noon['look'] == 0 and noon['label'] == 'Midday \u00b7 Bluebird', noon['air']
    thaw = conditions(vento, {'hour': 3, 'sky': 3})
    assert thaw['wet'] > .5 and 'Wet, heavy snow all the way down' in thaw['notes'] and thaw['set'][0].startswith('#')
    snowing = conditions(vento, {'hour': 4, 'sky': 2})
    assert snowing['fresh'] == 24 and snowing['notes'][0] == '24 cm of new snow and still falling' and snowing['look'] == 3
    first = conditions({'temp': -14, 'snow': 19, 'weather': 1}, {'hour': 0, 'sky': 0})
    assert 'Fresh corduroy, nobody on it yet' in first['notes'] and first['air'] <= -14 and first['cold'] > .9
    assert js_round(2.5) == 3 and js_round(-2.5) == -2 and js_round(.49999999999999994) == 0
    r = random(1); assert abs(r() - 0.6270739405881613) < 1e-15        # mulberry32(1) first draw
    w = make_wind(vento, 1)
    assert w['mean'] == 3.1 and w['travel'] == 3.875 and wind_of({'weather': 9}) == climate[0]
    for t in range(0, 600, 7):
        s = w['sample'](t * .37, t % 13 - 6, -t)
        assert 0 <= s['gust'] <= 1 and abs(math.hypot(s['x'], s['z']) - 1) < 1e-12 and 0 < s['speed'] < 3.1 * .81 + 3.3
    assert w['sample'](5, 0, 0, 0)['speed'] < w['sample'](5, 0, 0, 1)['speed']
    pk = make_pack(); pk.press(1, 10, .5); pk.press(1.1, 10.1, .7); pk.push(3, 10, .3); pk.push(3, 10, .9)
    assert pk.read(1.05, 10)['pack'] == 1 and pk.read(3, 10)['pile'] == 1 and pk.size == 2
    pk.settle(.5); assert pk.read(3, 10)['pile'] == .5; pk.settle(); assert pk.size == 0
    mg = build_moguls(1490, 1, 131 + 123)
    assert mg['bands'] and all(b['finish'] - b['start'] > mg['spacing'] * 3 for b in mg['bands'])
    b0 = mg['bands'][0]; mid = (b0['start'] + b0['finish']) / 2
    bumps = [mg['bump'](x * .3, mid + dd * .25, 9) for x in range(-20, 21) for dd in range(-30, 30)]
    assert max(bumps) > .3 and min(bumps) < 0 and mg['bump'](0, 10, 9) == 0 and mg['bump'](8, mid, 9) == 0
    assert fx_budget(0)['spray'] == 430 and fx_budget(1)['spray'] == 860 and fx_budget(2)['spray'] == 1564
    # Tracks: two parallel skis running straight down lay a ribbon and hand rows on after 46 m.
    c = {'m': dict(vento), 'seed': 131, 'heightAt': lambda x, d: -.2 * d, 'exposure': lambda d: 1, 'wind': w, 'mode': 'race'}
    tr = Tracks(c)
    def ski(side, x, d): return {'side': side, 'heading': 0, 'skid': 0, 'edge': 0, 'bite': 0, 'width': .103, 'length': 1.85,
                                 'tip': {'x': x, 'd': d + .85}, 'tail': {'x': x, 'd': d - 1}}
    for step in range(1200):
        d = 1 + step * .1
        rider = {'x': 0, 'd': d, 'length': d, 'speed': 6}
        tr.update(rider, {'contact': True, 'board': False, 'travel': 0, 'skis': [ski(-1, -.19, d), ski(1, .19, d)]})
    assert tr.written > 0 and tr.oi == tr.written and len(tr.queue) <= 48 and abs(tr.last['rows'][0][0][2] + tr.last['d'] - 1) < 1e-9
    fx = SnowFX(c); fx.set_detail(0)
    rider = {'speed': 15, 'carve': .5, 'edge': .4, 'load': 1.3, 'land': 0, 'off': 0, 'brake': 0, 'contact': True, 'x': 0, 'd': 50, 'y': 0}
    got = [fx.tick(1 / 60, k / 60, {'position': {'x': 0, 'y': 2, 'z': -45}, 'fov': 60}, rider, True, 0, 1080) for k in range(120)]
    assert fx.i > 100 and 0 <= fx.residue < 1 and got[-1]['flakes'] == js_round(210 * (.82 + 19 / 83) * .5) and got[-1]['cap'] == 140
    fn = SnowFX(c, tracks=False); fn.set_detail(0)           # `r.load||1`, `this.billow||0`: a NaN load counts as 1
    for k in range(60): fn.tick(1 / 60, k / 60, {'position': {'x': 0, 'y': 2, 'z': -45}, 'fov': 60}, dict(rider, load=math.nan, speed=math.nan if k == 5 else 15), True, 0, 1080)
    assert fn.i > 8 and fn.billow == fn.billow and fn.wake == fn.wake and fn.residue != fn.residue   # residue has no `||`: NaN stays
    print('vento_weather self-check ok: noon air %d C, thaw notes %d, wind %.2f m/s, %d mogul bands, %d coarse track vertices, %d spray in 2 s'
          % (noon['air'], len(thaw['notes']), w['sample'](0, 0, 0)['speed'], len(mg['bands']), tr.written, fx.i))
