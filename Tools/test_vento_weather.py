"""Checks Tools/vento_weather.py against the original JavaScript (AlpineWorld 2.10 src/day.js, wind.js, snowpack.js,
powder.js, moguls.js) run in node.
Run: python Tools/test_vento_weather.py   (needs node; see vento_jsref.py for where the JavaScript comes from)

powder.js builds canvas textures in its constructors, so the node side gets a stand-in `document` whose canvas does
nothing (only the track texture is painted on it, which the port leaves out). Tracks' BufferAttributes are swapped for
plain Float32Array holders with the same setXYZ/setXY/count, so the vertex arrays can be read back with or without
real three.js. SnowFX's particle meshes are swapped for holders that record their draw range and uniforms (and, every
50th frame, the spindrift grains drawn), and its fly() (the SnowFlow engine, not ported) for one that only records its
arguments and sets flying/seen as fly() does. SnowFX's own Tracks run from tick(); the stance they compute in node is
handed to the Python tick() as `st` (the riders carry `time`, which stance.js reads, so the stance is a real one), and
the course's exposure() counts the spindrift grains considered. check_courses runs the same on real courses: trails.js
makeCourse in node (every mountain, several routes, modes and days), with physics.js spawn() riders; the heights and
exposures the course answers are recorded in node and replayed to the Python side. check_snowfx_nan feeds NaN, 0 and
missing rider fields through the JS `||` defaults, and check_coverage asserts every export and class member of the five
modules is either ported or named in a shortcut: line of the port's docstring.
"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import math, re
from vento_jsref import run_js, same, rand, main, Skip, has_three
import vento_weather as v

DOC = r"""
globalThis.document ??= {createElement: () => ({getContext: () => ({createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
  putImageData() {}, createRadialGradient: () => ({addColorStop() {}}), fillRect() {}})})};
"""
_MOUNTAINS = []


def mountains():
    """trails.js `mountains`, the fields the weather uses, read from node once."""
    if not _MOUNTAINS:
        _MOUNTAINS.extend(run_js("const {mountains} = await src('trails'); out(mountains.map(m => ({id: m.id, temp: m.temp, weather: m.weather, "
                                 "summit: m.summit, snow: m.snow, seed: m.seed, open: m.open, wind: m.wind ?? null, all: m.all})))"))
        for m in _MOUNTAINS:
            if m['wind'] is None: del m['wind']
    return _MOUNTAINS


def frac(x): return x - math.floor(x)


# --- tables and small functions -----------------------------------------------------------------------------------
def check_tables():
    js = run_js("""const D = await src('day'), W = await src('wind'), P = await src('powder'), F = await src('snow-flow');
      const tries = [3, 1.5, 7].map(l => { try { P.fxBudget(l); return 'ok' } catch (e) { return 'threw' } });
      out({lights: D.lights, hours: D.hours, skies: D.skies, drift: W.driftThreshold, shelter: W.shelter, limits: F.limits,
           budgets: [0, 1, 2, null, -1, -0.5, 2.0].map(P.fxBudget), tries})""")
    tries = []
    for level in (3, 1.5, 7):
        try: v.fx_budget(level); tries.append('ok')
        except TypeError: tries.append('threw')
    same(js, {'lights': v.lights, 'hours': v.hours, 'skies': v.skies, 'drift': v.driftThreshold, 'shelter': v.shelter, 'limits': v.limits,
              'budgets': [v.fx_budget(level) for level in (0, 1, 2, None, -1, -0.5, 2.0)], 'tries': tries})


def check_day_key_and_parse():
    texts = ['0-0', '4-4', '2-3', '5-1', '1-5', '0-9', 'a-b', '', '0-0\n', '\n0-0', ' 1-2', '1-2 ', '12-3', '1--2', '1-2-3', '01-2',
             '3_1', '-1-2', '4-0', '０-1', None, 3, 1.5, True, [1, 2], {'hour': 1}]
    days = [None, {'hour': 0, 'sky': 0}, {'hour': 2, 'sky': 3}, {'hour': 4, 'sky': 4}, {'hour': 1.5, 'sky': 2}, {'hour': 3}, {},
            {'hour': 10, 'sky': -2}, {'hour': 'x', 'sky': 'y'}, {'hour': None, 'sky': 1}, 0, '', False,
            # String(number) the JS way: exponents below 1e-6 and from 1e21, shortest digits for big doubles
            {'hour': 1e-7, 'sky': 1}, {'hour': 1.5e-7, 'sky': -1e-7}, {'hour': 123456789012345680000.0, 'sky': 1e21},
            {'hour': 2.0, 'sky': 3.0}, {'hour': -0.0, 'sky': .1}, {'hour': 1e-6, 'sky': 2 ** 60}, {'hour': 5e-324, 'sky': 1.7976931348623157e308},
            {'hour': .000123, 'sky': 1 / 3}, {'hour': 1e300, 'sky': -1.5e-9}, {'hour': 123.456, 'sky': -98765.4321e10},
            # arrays join with commas (null as ''), objects print as [object Object], days that are not objects
            {'hour': [1, 2], 'sky': [[1, None], 3]}, {'hour': {'a': 1}, 'sky': True}, {'hour': [], 'sky': [1e-7]}, 3, 'x', [1]]
    js = run_js("const D = await src('day'); out({p: input.texts.map(t => D.parseDay(t)), k: input.days.map(d => D.dayKey(d)),"
                " back: input.days.map(d => D.parseDay(D.dayKey(d)))})", {'texts': texts, 'days': days})
    same(js, {'p': [v.parse_day(t) for t in texts], 'k': [v.day_key(d) for d in days], 'back': [v.parse_day(v.day_key(d)) for d in days]})


def condition_cases():
    """Every hour and sky on every mountain and on made-up mountains across the temperature range, several drops."""
    days = [{'hour': h, 'sky': s} for h in range(5) for s in range(5)]
    bad = [{'hour': 5, 'sky': 0}, {'hour': 0, 'sky': 5}, {'hour': -1, 'sky': 0}, {'hour': 1.5, 'sky': 0}, {'hour': 1, 'sky': 2.5}, None, {}]
    cases = []
    for m in mountains():
        base = {k: m[k] for k in ('temp', 'weather', 'summit', 'snow')}
        for drop in (None, 0, 150, 400, 1500, -300, 228):
            for d in days + bad: cases.append([base, d, drop])
    for temp in (-25, -18, -14.5, -12, -8, -4, -1, 0.4, 2, 5, 9):
        for weather in (0, 1, 2, 3, 4, 5, None):
            for summit in (2000, 3100):
                for snow in (12, 35):
                    m = {'temp': temp, 'summit': summit, 'snow': snow}
                    if weather is not None: m['weather'] = weather
                    for d in days: cases.append([m, d, 400])
    return cases


KS = [-.5, 0, .2, .5, .8, 1, 1.6]


def check_conditions():
    cases = condition_cases()
    js = run_js("""const {conditions} = await src('day');
      out(input.cases.map(([m, d, drop]) => { const c = drop === null ? conditions(m, d) : conditions(m, d, drop);
        return c && {...c, atk: input.ks.map(k => c.at(k)), reuse: c.at(.3, {wet: 9, extra: 1})} }))""", {'cases': cases, 'ks': KS})
    py = []
    for m, d, drop in cases:
        c = v.conditions(m, d) if drop is None else v.conditions(m, d, drop)
        if c: c = dict(c, atk=[c['at'](k) for k in KS], reuse=c['at'](.3, {'wet': 9, 'extra': 1}))
        py.append(c)
    same(js, py)
    assert sum(1 for c in py if c) > 2000, 'too few real conditions compared'
    notes = {n for c in py if c for n in c['notes']}
    assert len(notes) >= 12, notes                 # every kind of piste report line came up


def check_odd_inputs():
    """Whole-number floats (as Unreal hands numbers over), explicit nulls and NaN behave as in the JS: the same result,
    or a TypeError where the JS throws."""
    days = [{'hour': h + 0.0, 'sky': s + 0.0} for h in range(5) for s in range(5)] + [{'hour': 2, 'sky': 1.0}, {'hour': -0.0, 'sky': 0}]
    days += [3, 'x', [1], True, 1.5, [], {}, -1, [2, 3]]     # days that are not objects: day.hour is undefined, so null
    cases = []
    for weather in (0.0, 1.0, 2.0, 5.0, -1, None, 1.5, 6, True, 'omit'):
        m = {'temp': -6.0, 'snow': 19.0, 'summit': 3100.0 if weather == 2.0 else 2840}
        if weather != 'omit': m['weather'] = weather
        for d in days:
            for drop in (400.0, None, 'omit'): cases.append([m, d, drop])
    ms = [{'weather': 0}, {'weather': 3.0}, {'weather': 5.0}, {'wind': [1.2, 2.5, 3.0]}]
    js = run_js("""const D = await src('day'), W = await src('wind'), S = await src('snowpack');
      const tryc = f => { try { const c = f(); return c && {...c, atk: input.ks.map(k => c.at(k))} } catch (e) { return 'threw' } };
      const p = S.makePack(), pack = [];
      p.press(1, 1, NaN); pack.push(p.size, p.read(1, 1)); p.push(2, 2, NaN); pack.push(p.size, p.read(2, 2));
      p.press(NaN, 1, .5); p.press(NaN, 1, .5); p.push(1, NaN, .3); pack.push(p.size, p.read(NaN, 1), p.read(1, NaN), p.read(NaN, NaN));
      p.press(Infinity, 0, .2); p.press(-Infinity, Infinity, .2); p.press(-Infinity, Infinity, .1); pack.push(p.size, p.read(Infinity, 0), p.read(0, NaN));
      p.press(3, 3, .4); p.settle(null); pack.push(p.size, p.read(3, 3), p.read(1, 1)); p.settle(.5); pack.push(p.read(3, 3));
      p.settle(NaN); pack.push(p.size, p.read(3, 3)); p.settle(undefined); pack.push(p.size);
      out({cond: input.cases.map(([m, d, drop]) => tryc(() => drop === 'omit' ? D.conditions(m, d) : D.conditions(m, d, drop))),
        wind: input.ms.map(m => { const w = W.makeWind(m, null);
          return {phase: w.phase, s: w.sample(3, 1, -2, null), s1: w.sample(3, 1, -2), s2: w.sample(40, -6, -90, null, {})} }),
        pack})""", {'cases': cases, 'ks': KS, 'ms': ms})
    def tryc(f):
        try: c = f()
        except TypeError: return 'threw'
        return c and dict(c, atk=[c['at'](k) for k in KS])
    nan, inf = math.nan, math.inf
    p, pack = v.make_pack(), []
    p.press(1, 1, nan); pack += [p.size, p.read(1, 1)]; p.push(2, 2, nan); pack += [p.size, p.read(2, 2)]
    p.press(nan, 1, .5); p.press(nan, 1, .5); p.push(1, nan, .3); pack += [p.size, p.read(nan, 1), p.read(1, nan), p.read(nan, nan)]
    p.press(inf, 0, .2); p.press(-inf, inf, .2); p.press(-inf, inf, .1); pack += [p.size, p.read(inf, 0), p.read(0, nan)]
    p.press(3, 3, .4); p.settle(None); pack += [p.size, p.read(3, 3), p.read(1, 1)]; p.settle(.5); pack += [p.read(3, 3)]
    p.settle(nan); pack += [p.size, p.read(3, 3)]; p.settle(); pack += [p.size]
    wind = []
    for m in ms:
        w = v.make_wind(m, None)
        wind.append({'phase': w['phase'], 's': w['sample'](3, 1, -2, None), 's1': w['sample'](3, 1, -2), 's2': w['sample'](40, -6, -90, None, {})})
    py = {'cond': [tryc(lambda m=m, d=d, drop=drop: v.conditions(m, d) if drop == 'omit' else v.conditions(m, d, drop)) for m, d, drop in cases],
          'wind': wind, 'pack': pack}
    same(js, py)
    assert sum(1 for c in py['cond'] if c == 'threw') > 50 and sum(1 for c in py['cond'] if isinstance(c, dict)) > 400, 'too few of each outcome'


# --- wind ---------------------------------------------------------------------------------------------------------
def wind_mountains():
    ms = [dict(m) for m in mountains()]
    ms += [{'weather': 7}, {}, {'wind': [1.2, 2.5, 3.0]}, {'weather': 2, 'wind': [0.5, 0.2, -3.1]}, {'weather': -1}, {'weather': 1.5}]
    return ms


def check_wind_of_and_make_wind():
    ms = wind_mountains()
    seeds = [1, 0, 7, 131, 131 + 123 * 4, -5, 2.5, 1e6 + 3, 2 ** 31 + 11]
    ts, xs, zs = [0, .3, 17, 1234.5, 86400.25], [-30, -7.5, 0, 4.2, 30], [-1500, -333.3, -40, 0, 12]
    exps = [None, 0, .5, 1, 1.7, -1]
    js = run_js("""const W = await src('wind');
      out(input.ms.map(m => ({of: W.windOf(m), w: input.seeds.map(s => { const w = W.makeWind(m, s);
        const g = [], sm = [];
        for (const t of input.ts) for (const x of input.xs) for (const z of input.zs) {
          g.push(w.gust(t, x, z));
          const e = input.exps[(g.length) % input.exps.length];
          sm.push(e === null ? w.sample(t, x, z) : w.sample(t, x, z, e)); }
        return {mean: w.mean, amp: w.amp, bearing: w.bearing, dx: w.dx, dz: w.dz, travel: w.travel, phase: w.phase, u: w.uniforms(), g, sm} }),
        dflt: (() => { const w = W.makeWind(m); return {phase: w.phase, s: w.sample(3, 1, -2)} })() })))""",
               dict(ms=ms, seeds=seeds, ts=ts, xs=xs, zs=zs, exps=exps))
    py = []
    for m in ms:
        ws = []
        for s in seeds:
            w = v.make_wind(m, s); g, sm = [], []
            for t in ts:
                for x in xs:
                    for z in zs:
                        g.append(w['gust'](t, x, z))
                        e = exps[len(g) % len(exps)]
                        sm.append(w['sample'](t, x, z) if e is None else w['sample'](t, x, z, e))
            ws.append(dict({k: w[k] for k in ('mean', 'amp', 'bearing', 'dx', 'dz', 'travel', 'phase')}, u=w['uniforms'](), g=g, sm=sm))
        w1 = v.make_wind(m)
        py.append({'of': v.wind_of(m), 'w': ws, 'dflt': {'phase': w1['phase'], 's': w1['sample'](3, 1, -2)}})
    same(js, py)


def check_wind_over_time():
    """A camera riding down each mountain for two minutes, the sample object reused frame to frame as SnowFX does."""
    ms = mountains()
    js = run_js("""const W = await src('wind');
      out(input.ms.map((m, n) => { const w = W.makeWind(m, m.seed + n * 123), air = {x: 0, z: -1, speed: 0, gust: 0}, got = [];
        let t = 0, d = 0;
        for (let i = 0; i < 1200; i++) { t += 0.1; d += 1.3; const x = 6 * Math.sin(d * .02);
          const e = 1 - Math.min(1, Math.max(0, (d - 60) / 400));
          w.sample(t, x, -d, e, air); got.push([air.x, air.z, air.gust, air.speed]); }
        return got }))""", {'ms': ms})
    py = []
    for n, m in enumerate(ms):
        w, air, got = v.make_wind(m, m['seed'] + n * 123), {'x': 0, 'z': -1, 'speed': 0, 'gust': 0}, []
        t = d = 0
        for i in range(1200):
            t += 0.1; d += 1.3; x = 6 * math.sin(d * .02)
            e = 1 - min(1, max(0, (d - 60) / 400))
            w['sample'](t, x, -d, e, air); got.append([air['x'], air['z'], air['gust'], air['speed']])
        py.append(got)
    same(js, py)
    assert any(s[3] > v.driftThreshold for run in py for s in run), 'no gust ever reached the drift threshold'


# --- snowpack -----------------------------------------------------------------------------------------------------
def pack_ops(n, seed):
    r, ops = rand(seed), []
    for i in range(n):
        u = r()
        x, d = (r() - .5) * 12, r() * 30 - 2
        if u < .45: ops.append(['press', x, d, (r() - .1) * .6])
        elif u < .85: ops.append(['push', x, d, (r() - .1) * .5])
        elif u < .9: ops.append(['settle', [0, .1, .5, .97, 1, 1.4, None][int(r() * 7)]])
        else: ops.append(['read', x, d])
    return ops


def check_snowpack_sequence():
    ops = pack_ops(4000, 77) + [['press', 0.3, 0.6, .2], ['press', -0.3, -0.6, .2], ['push', 0.29999, 0.59999, .1], ['read', 0.3, 0.6],
                                ['read', 0.9, 1.8], ['read', -0.9, -1.8], ['read', 0, 0]]
    js = run_js("""const {makePack} = await src('snowpack'); const p = makePack(), got = [];
      for (const [op, a, b, c] of input.ops) {
        if (op === 'press') p.press(a, b, c); else if (op === 'push') p.push(a, b, c);
        else if (op === 'settle') a === null ? p.settle() : p.settle(a);
        got.push([p.size, op === 'settle' ? null : p.read(a, b), p.read(0.4, 3.1)]); }
      const grid = []; for (let x = -7; x <= 7; x += .31) for (let d = -3; d <= 29; d += .57) grid.push(p.read(x, d));
      out({got, grid})""", {'ops': ops})
    p, got = v.make_pack(), []
    for op in ops:
        if op[0] == 'press': p.press(*op[1:])
        elif op[0] == 'push': p.push(*op[1:])
        elif op[0] == 'settle': p.settle() if op[1] is None else p.settle(op[1])
        got.append([p.size, None if op[0] == 'settle' else p.read(op[1], op[2]), p.read(0.4, 3.1)])
    grid, x = [], -7
    while x <= 7:
        d = -3
        while d <= 29: grid.append(p.read(x, d)); d += .57
        x += .31
    same(js, {'got': got, 'grid': grid})


def check_snowpack_limit():
    js = run_js("""const {makePack} = await src('snowpack'); const p = makePack(), got = [];
      for (let i = 0; i < 95000; i++) p.press((i % 300) * .6 - 90, Math.floor(i / 300) * 1.2, .01 * (i % 7));
      got.push(p.size, p.read(0, 0), p.read(-90, 299 * 1.2), p.read(-90, 300 * 1.2));
      p.press(500, 500, .5); p.push(500, 500, .5); got.push(p.size, p.read(500, 500));
      p.press(-90, 0, .5); p.push(-89.4, 0, .4); got.push(p.read(-90, 0), p.read(-89.4, 0));
      p.settle(.25); got.push(p.size, p.read(-90, 0), p.read(-89.4, 0)); p.settle(1); got.push(p.size, p.read(-90, 0));
      out(got)""")
    p, got = v.make_pack(), []
    for i in range(95000): p.press((i % 300) * .6 - 90, math.floor(i / 300) * 1.2, .01 * (i % 7))
    got += [p.size, p.read(0, 0), p.read(-90, 299 * 1.2), p.read(-90, 300 * 1.2)]
    p.press(500, 500, .5); p.push(500, 500, .5); got += [p.size, p.read(500, 500)]
    p.press(-90, 0, .5); p.push(-89.4, 0, .4); got += [p.read(-90, 0), p.read(-89.4, 0)]
    p.settle(.25); got += [p.size, p.read(-90, 0), p.read(-89.4, 0)]; p.settle(1); got += [p.size, p.read(-90, 0)]
    same(js, got)
    assert got[0] == v.limit


# --- moguls -------------------------------------------------------------------------------------------------------
def mogul_configs():
    cfgs = []
    for n, m in enumerate(mountains()):
        for route in range(len(m['all'])):
            k = [0, 1, 2, 3, 0, 1.5, .7][route]
            cfgs.append([m['all'][route][1], k, m['seed'] + route * 123, [1, .6, 1.4, 1.15][(n + route) % 4]])
    cfgs += [[240, 1, 5, 1], [150, 0, 9, 1], [200, 2, 11, 1], [0, 1, 3, 1], [5000, 2.55, 77, .9], [1020, 1, 131, 0]]
    return cfgs


MOGUL_JS = """const {buildMoguls} = await src('moguls');
  out(input.cfgs.map(([length, route, seed, scale]) => { const g = buildMoguls(length, route, seed, scale);
    const zone = [], bump = [], pts = [];
    for (let i = 0; i <= 300; i++) { const d = -5 + (length + 10) * i / 300; zone.push(g.zone(d)); }
    for (const band of g.bands.slice(0, 3)) for (let i = 0; i < 220; i++) {
      const half = [5.6, 8, 12.5, 3.2][i % 4], f1 = (i * .6180339887) % 1, f2 = (i * .4142135623 + band.index * .3) % 1;
      const x = (f1 * 2 - 1) * (half + 1), d = band.start - 5 + f2 * (band.finish - band.start + 10);
      pts.push([x, d, half]); bump.push(g.bump(x, d, half)); }
    for (const [x, d, half] of input.extra) { pts.push([x, d, half]); bump.push(g.bump(x, d, half)); }
    return {bands: g.bands, spacing: g.spacing, gap: g.gap, height: g.height, zone, pts, bump} }))"""


def check_moguls():
    cfgs = mogul_configs()
    extra = [[0, 10, 8], [0, -50, 8], [0, 1e5, 8], [-6.35, 120, 8], [6.35, 120, 8], [-6.36, 120, 8], [0, 300, 1.6], [1, 300, -2]]
    js = run_js(MOGUL_JS, {'cfgs': cfgs, 'extra': extra})
    py = []
    for (length, route, seed, scale), j in zip(cfgs, js):
        g = v.build_moguls(length, route, seed, scale)
        zone = [g['zone'](-5 + (length + 10) * i / 300) for i in range(301)]
        bump = [g['bump'](x, d, half) for x, d, half in j['pts']]          # the JS picks the points; both sides evaluate them
        py.append({'bands': g['bands'], 'spacing': g['spacing'], 'gap': g['gap'], 'height': g['height'], 'zone': zone, 'pts': j['pts'], 'bump': bump})
    same(js, py)
    assert sum(1 for c in py for b in c['bump'] if b) > 5000, 'too few bumps away from zero'


# --- powder.js: Tracks --------------------------------------------------------------------------------------------
TRACK_JS = DOC + r"""
const P = await src('powder'), {stance} = await src('stance'), T = await import('three');
class Attr { constructor(n, size) { this.array = new Float32Array(n * size); this.itemSize = size; this.count = n }
  setXYZ(i, x, y, z) { i *= 3; this.array[i] = x; this.array[i + 1] = y; this.array[i + 2] = z; return this }
  setXY(i, x, y) { i *= 2; this.array[i] = x; this.array[i + 1] = y; return this } }
const height = (x, d) => -.23 * d + .8 * Math.sin(.05 * d) + .02 * x * x;
const keepSt = st => ({contact: st.contact, board: st.board, travel: st.travel, skis: st.skis.map(e => ({...e, tip: {...e.tip}, tail: {...e.tail}}))});
out(input.cfgs.map(cfg => {
  const c = {m: {snow: cfg.snow, snowing: cfg.snowing}, seed: 17, heightAt: height};
  const t = new P.Tracks(new T.Group(), c);
  t.pos = new Attr(t.n * 2 * 18, 3); t.uv = new Attr(t.n * 2 * 18, 2); t.oldPos = new Attr(t.kept * 6, 3); t.oldUV = new Attr(t.kept * 6, 2);
  if (cfg.scale) t.scale = cfg.scale;
  t.reset();
  const r = {x: 0, d: 0, y: 0, yaw: 0, pitch: -.2, bank: 0, speed: 0, length: 0, board: false, edge: 0, lean: 0, carve: 0, skid: 0, slip: 0,
    land: 0, off: 0, brake: 0, ice: 0, soft: cfg.soft, sink: 0, contact: true, jump: 0, time: 0, tuck: 0, wedge: 0, switch: false, load: 1};
  const steps = [], dt = 1 / 60;
  for (let s = 0; s < cfg.steps; s++) {
    const ev = cfg.events[s] || '';
    r.time += dt;
    r.speed = ev.includes('slow') ? .4 : Math.min(cfg.top, 2 + s * .05);
    r.yaw = cfg.turn * Math.sin(s * .031) + (ev.includes('back') ? Math.PI : 0);
    r.edge = Math.max(-.97, Math.min(.97, cfg.turn * 1.4 * Math.sin(s * .031 + 1.1)));
    r.lean = r.edge * .9;
    r.carve = .5 + .5 * Math.sin(s * .017);
    r.skid = ev.includes('flat') ? 0 : ev.includes('skid') ? .6 * Math.sin(s * .05) : .05 * Math.sin(s * .07);
    r.brake = ev.includes('brake') ? 1 : 0;
    r.wedge = ev.includes('wedge') ? .8 : 0;
    r.slip = Math.abs(r.skid) * .8;
    r.land = ev.includes('land') ? .7 : 0;
    r.off = ev.includes('off') ? .6 : 0;
    r.sink = ev.includes('sink') ? .09 : 0;
    r.ice = ev.includes('ice') ? .8 : ev.includes('crust') ? .5 : 0;
    r.contact = !ev.includes('air');
    r.jump = ev.includes('air') ? .8 : 0;
    if (ev.includes('board')) r.board = true;
    if (ev.includes('skis')) r.board = false;
    if (ev.includes('switch')) r.switch = !r.switch;
    if (ev.includes('jump')) r.x += 9;
    if (ev.includes('reset')) t.reset();
    r.x += r.speed * Math.sin(r.yaw) * dt; r.d += r.speed * Math.cos(r.yaw) * dt; r.length += r.speed * dt;
    r.y = height(r.x, r.d);
    t.update(r);
    const snap = {r: {...r}, st: keepSt(t.st), i: t.i, head: t.head, oi: t.oi, written: t.written, mark: t.mark, ql: t.queue.length,
      last: t.last, now: t.now ? t.now.map(row => row.map(q => q.slice())) : null};   // copies: these arrays change later
    if (cfg.full.includes(s)) Object.assign(snap, {queue: t.queue.slice(), pos: t.pos.array.slice(), uv: t.uv.array.slice(),
      oldPos: t.oldPos.array.slice(0, Math.max(t.written, t.oi) * 3), oldUV: t.oldUV.array.slice(0, Math.max(t.written, t.oi) * 2)});
    steps.push(snap);
  }
  return {berm: t.berm, n: t.n, kept: t.kept, steps};
}));
"""


def track_cfgs():
    def events(n, spans):
        ev = [''] * n
        for (a, b), what in spans:
            for s in range(a, min(b, n)): ev[s] += ' ' + what
        return ev
    common = [((300, 330), 'air'), ((330, 334), 'land'), ((500, 560), 'ice'), ((560, 600), 'crust'), ((640, 720), 'skid brake'),
              ((700, 701), 'jump'), ((760, 840), 'back'), ((900, 960), 'wedge sink'), ((960, 1000), 'off'),
              ((1000, 1001), 'board'), ((1150, 1200), 'slow'), ((1250, 1251), 'switch'), ((1300, 1301), 'skis'),
              ((1500, 1501), 'reset'), ((1600, 1640), 'skid')]
    full = [299, 899, 1499, 1799]
    return [
        {'snow': 19, 'soft': 0, 'turn': .5, 'top': 15, 'steps': 1800, 'events': events(1800, common), 'full': full},
        {'snow': 46, 'snowing': True, 'soft': .6, 'turn': .8, 'top': 22, 'steps': 1800, 'events': events(1800, common), 'full': full, 'scale': .8},
        {'snow': 80, 'soft': .2, 'turn': .25, 'top': 9, 'steps': 1800, 'events': events(1800, [((0, 1), 'board')] + common[:9]), 'full': full},
        # straight down with flat skis: the ski's sides run exactly along the line of travel
        {'snow': 30, 'soft': 0, 'turn': 0, 'top': 11, 'steps': 600, 'events': events(600, [((0, 600), 'flat'), ((200, 260), 'back'), ((300, 301), 'board'), ((400, 401), 'skis')]), 'full': [599]},
        # a long fast run that wraps the coarse ribbon's ring buffer (37200 vertices)
        {'snow': 12, 'soft': 0, 'turn': .35, 'top': 34, 'steps': 7600, 'events': events(7600, [((4000, 4100), 'skid')]), 'full': [7599]},
    ]


def check_tracks():
    cfgs = track_cfgs()
    js = run_js(TRACK_JS, {'cfgs': cfgs}, timeout=300)
    height = lambda x, d: -.23 * d + .8 * math.sin(.05 * d) + .02 * x * x
    wrapped = False
    for cfg, j in zip(cfgs, js):
        t = v.Tracks({'m': {'snow': cfg['snow'], 'snowing': cfg.get('snowing')}, 'seed': 17, 'heightAt': height})
        same({k: j[k] for k in ('berm', 'n', 'kept')}, {'berm': t.berm, 'n': t.n, 'kept': t.kept})
        for s, step in enumerate(j['steps']):
            if 'reset' in cfg['events'][s]: t.reset()
            t.update(step['r'], step['st'])
            py = {'i': t.i, 'head': t.head, 'oi': t.oi, 'written': t.written, 'mark': t.mark, 'ql': len(t.queue), 'last': t.last, 'now': t.now}
            js_state = {k: step[k] for k in py}
            if 'pos' in step:
                n = max(t.written, t.oi)
                py.update(queue=t.queue, pos=list(t.pos), uv=list(t.uv), oldPos=list(t.oldPos[:n * 3]), oldUV=list(t.oldUV[:n * 2]))
                js_state.update({k: step[k] for k in ('queue', 'pos', 'uv', 'oldPos', 'oldUV')})
            try: same(js_state, py)
            except AssertionError as e: raise AssertionError(f'snow {cfg["snow"]} step {s} ({cfg["events"][s].strip()}): {e}') from None
        wrapped |= t.written == len(t.oldPos) // 3 and t.oi < t.written
    assert wrapped, 'the long run never wrapped the coarse ribbon'


# --- powder.js: SnowFX --------------------------------------------------------------------------------------------
FX_JS = DOC + r"""
const P = await src('powder'), {makeWind} = await src('wind'), T = await import('three');
const smooth = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k) };
const fake = (rec = {}) => ({mesh: {visible: false, geometry: {drawRange: {start: 0, count: 0}, setDrawRange(a, b) { this.drawRange = {start: a, count: b} }}},
  position: {setXYZ(i, x, y, z) { if (rec.on) rec.pos[i] = [x, y, z] }, needsUpdate: false},
  custom: {setXYZ(i, a, b, c) { if (rec.on) rec.cus[i] = [a, b, c] }, needsUpdate: false}, material: {uniforms: {focal: {value: 0}, cap: {value: 0}}}});
const keepSt = st => ({contact: st.contact, board: st.board, travel: st.travel, skis: st.skis.map(e => ({...e, tip: {...e.tip}, tail: {...e.tail}}))});
const pick = fx => ({detail: fx.detail, budget: fx.budget, i: fx.i, residue: fx.residue, billow: fx.billow, wake: fx.wake, landed: fx.landed,
  blowX: fx.blowX, blowZ: fx.blowZ, air: {...fx.air}, flying: fx.flying, seen: fx.seen, snow: fx.snow, tint: fx.tint, windTime: fx.windTime,
  flakes: fx.drift.mesh.geometry.drawRange.count, cap: fx.drift.material.uniforms.cap.value, focal: fx.drift.material.uniforms.focal.value,
  capSpray: fx.spray.material.uniforms.cap.value, snakesOn: fx.snakes.material.uniforms.focal.value !== 0,
  snakesLive: fx.snakes.mesh.geometry.drawRange.count});
class Attr { constructor(n, size) { this.array = new Float32Array(n * size); this.itemSize = size; this.count = n }
  setXYZ(i, x, y, z) { i *= 3; this.array[i] = x; this.array[i + 1] = y; this.array[i + 2] = z; return this }
  setXY(i, x, y) { i *= 2; this.array[i] = x; this.array[i + 1] = y; return this } }
out(input.cfgs.map(cfg => {
  const m = cfg.m, len = cfg.length;
  // exposure() runs once for the wind at the camera and once for each spindrift grain considered: that counts the grains.
  let calls = 0;
  const c = {m, seed: cfg.seed, mode: cfg.mode, wind: makeWind(m, cfg.seed), exposure: d => { calls++; return 1 - smooth(len * .1, len * .3 + 36, d) },
    heightAt: (x, d) => -.23 * d + .02 * x * x};
  const fx = new P.SnowFX(new T.Group(), c, {noise: null}, null, {});
  const rec = {on: false, pos: [], cus: []};
  fx.spray = fake(); fx.drift = fake(); fx.snakes = fake(rec); fx.shed = fake();
  // The real Tracks run from tick(); the stance it computes is handed to the Python side.
  const tr = fx.tracks;
  tr.pos = new Attr(tr.n * 2 * 18, 3); tr.uv = new Attr(tr.n * 2 * 18, 2); tr.oldPos = new Attr(tr.kept * 6, 3); tr.oldUV = new Attr(tr.kept * 6, 2);
  tr.reset();
  const update = tr.update.bind(tr);
  fx.tracks.update = r => { update(r); fx.tracked = keepSt(fx.tracks.st) };
  fx.fly = function (dt, cam, r, high, focal, cap, windX, windZ) { this.flying = true; this.seen = true; this.flown = {high, focal, cap, windX, windZ} };
  const steps = [pick(fx)], grains = fx.grains;
  for (const [s, f] of input.frames.entries()) {
    for (const e of f.events) {
      if (e[0] === 'detail') e[1] === 'undef' ? fx.setDetail() : fx.setDetail(e[1]);
      else if (e[0] === 'reset') fx.reset();
      else if (e[0] === 'windTime') fx.windTime = e[1] === null ? undefined : e[1];
    }
    fx.flown = null; fx.snakes.material.uniforms.focal.value = 0;    // set again only when the snow snakes blow
    fx.tracked = null; calls = 0; rec.on = s % input.drawEvery === 0; rec.pos = []; rec.cus = [];
    fx.tick(f.dt, f.t, {position: f.cam, fov: f.fov}, f.r, f.ride, f.angle, f.height, f.high, f.enabled);
    const t = fx.tracks;
    steps.push({...pick(fx), flown: fx.flown, st: fx.tracked, grains: calls - 1,
      tracks: {i: t.i, head: t.head, oi: t.oi, written: t.written, mark: t.mark, ql: t.queue.length, last: t.last},
      draws: rec.on ? rec.pos.slice(0, fx.snakes.mesh.geometry.drawRange.count).map((p, i) => [...p, ...rec.cus[i]]) : null});
  }
  return {grains, steps};
}));
"""


def fx_frames(n, seed):
    """A ride with every input SnowFX reads moving: turns, skids, landings, deep snow, ice, a fall, the air, lift rides
    (ride off), a menu (enabled off), detail changes, resets and a fixed wind clock."""
    r_ = rand(seed)
    frames, t, d, x, land_at, length = [], 0.0, 20.0, 0.0, 0, 0.0
    for s in range(n):
        dt = [1 / 60, 1 / 30, 1 / 120, .1, 0, 1 / 60, 1 / 60][s % 7]
        t += dt
        phase = (s // 150) % 8
        speed = [12, 25, 3, 6, 18, 31, 8, 15][phase] * (.8 + .4 * r_())
        d += speed * dt; x = 5 * math.sin(d * .03); length += speed * dt
        if r_() < .02: land_at = s
        land = max(0, .9 - .15 * (s - land_at)) if s - land_at < 8 else 0
        r = {'x': x, 'd': d, 'y': -.23 * d, 'yaw': .4 * math.sin(s * .02), 'pitch': -.2, 'bank': .1 * math.sin(s * .05), 'ground': -.23 * d,
             'jump': .5 if phase == 2 and s % 150 < 30 else 0, 'speed': speed, 'carve': r_(), 'edge': (r_() - .5) * 1.8,
             'land': land, 'off': [0, .4, 0, 0, 1, 0, .2, 0][phase], 'brake': 1 if phase == 3 else 0,
             'contact': not (phase == 2 and s % 150 < 30), 'board': phase in (5, 6), 'length': length,
             'time': t % 20}                                    # stance.js reads r.time (a slow start crawls)
        if phase != 7: r['load'] = [1.3, 0, 2.1, 1, .7, 1.8, 1][phase]
        if phase in (1, 4, 5): r['skid'] = (r_() - .5) * 1.4
        if phase in (1, 5): r['slip'] = r_() * .7
        if phase in (4, 6): r['soft'] = .8; r['sink'] = r_() * .12
        if phase == 0: r['ice'] = .7 if s % 150 > 90 else 0
        if phase == 6: r['wet'] = .6
        if phase == 3: r['down'] = 1.2 if s % 150 < 60 else 0
        events = []
        if s == 0: events.append(['detail', 0])
        if s in (400, 1500): events.append(['detail', 1])
        if s == 700: events.append(['detail', 2])
        if s in (800, 1600): events.append(['detail', 0])
        if s == 1100: events.append(['detail', 'undef'])
        if s == 1200: events.append(['detail', None])
        if s == 1300: events.append(['detail', 0])
        if s in (450, 1350, 1900): events.append(['reset'])
        if s == 1000: events.append(['windTime', 55.5])
        if s == 1050: events.append(['windTime', None])
        frames.append({'dt': dt, 't': t, 'r': r, 'cam': {'x': x * .7, 'y': r['y'] + 2.2, 'z': -(d - 5)}, 'fov': [55, 70][s // 333 % 2],
                       'ride': not (1700 <= s < 1760 or 1540 <= s < 1570), 'angle': .3, 'height': [1080, 720, 300, 2000, 333][s // 211 % 5],
                       'high': s // 97 % 3 != 0, 'enabled': not (1800 <= s < 1850 or 1200 <= s < 1230), 'events': events})
    return frames


def check_snowfx():
    ms = {m['id']: m for m in mountains()}
    def mtn(name, **k): m = dict(ms[name]); m.update(k); return m
    cfgs = [{'m': mtn('vento'), 'seed': 131, 'mode': 'race', 'length': 1020},
            {'m': mtn('asahi'), 'seed': 446 + 123, 'mode': 'free', 'length': 1470},
            {'m': mtn('cairn', wind=[9.4, 7.2, -1.32]), 'seed': 1187, 'mode': 'race', 'length': 980},
            {'m': mtn('boreal', snowing=True, snow=45), 'seed': 769, 'mode': 'free', 'length': 1130},
            {'m': mtn('asahi', snowing=False), 'seed': 9, 'mode': 'park', 'length': 870}]
    frames, every = fx_frames(2000, 5), 50
    js = run_js(FX_JS, {'cfgs': cfgs, 'frames': frames, 'drawEvery': every}, timeout=300)
    totals = {'spray': 0, 'blowing': 0, 'fly': 0, 'bursts': 0, 'draws': 0, 'tracked': 0, 'rows': 0}
    for cfg, run in zip(cfgs, js):
        steps, grains = run['steps'], run['grains']
        m, ln = cfg['m'], cfg['length']
        c = {'m': m, 'seed': cfg['seed'], 'mode': cfg['mode'], 'wind': v.make_wind(m, cfg['seed']),
             'exposure': lambda d, ln=ln: 1 - v.smooth(ln * .1, ln * .3 + 36, d), 'heightAt': lambda x, d: -.23 * d + .02 * x * x}
        fx = v.SnowFX(c)
        def pick(got):
            return {'detail': fx.detail, 'budget': fx.budget, 'i': fx.i, 'residue': fx.residue, 'billow': fx.billow, 'wake': fx.wake,
                    'landed': fx.landed, 'blowX': fx.blowX, 'blowZ': fx.blowZ, 'air': fx.air, 'flying': fx.flying, 'seen': fx.seen,
                    'snow': fx.snow, 'tint': fx.tint, 'windTime': fx.windTime,
                    'flakes': got['flakes'] if got else 0, 'cap': got['cap'] if got else 0, 'focal': got['focal'] if got else 0,
                    'capSpray': got['cap'] if got else 0, 'flown': got['fly'] if got else None, 'snakesOn': bool(got) and got['blowing'] > .01}
        steps[0].pop('snakesLive'); same(steps[0], pick(None))
        for s, f in enumerate(frames):
            for e in f['events']:
                if e[0] == 'detail': fx.set_detail(None if e[1] == 'undef' else e[1])
                elif e[0] == 'reset': fx.reset()
                elif e[0] == 'windTime': fx.windTime = e[1]
            want = dict(steps[s + 1]); live = want.pop('snakesLive'); st = want.pop('st'); tracks = want.pop('tracks')
            draws = want.pop('draws'); grains_js = want.pop('grains')
            assert (st is not None) == f['ride'], (m['id'], s)
            # The stance node hands over must be a real one, or the Tracks comparison below is NaN against NaN.
            assert st is None or not any(e[a][b] != e[a][b] for e in st['skis'] for a in ('tip', 'tail') for b in ('x', 'd')), (m['id'], s, st)
            got = fx.tick(f['dt'], f['t'], {'position': f['cam'], 'fov': f['fov']}, f['r'], f['ride'], f['angle'], f['height'], f['high'], f['enabled'], st=st)
            assert live <= got['grains'], (m['id'], s, live, got['grains'])
            t = fx.tracks
            try:
                same(want, pick(got))
                same(grains_js, got['grains'])
                same(tracks, {'i': t.i, 'head': t.head, 'oi': t.oi, 'written': t.written, 'mark': t.mark, 'ql': len(t.queue), 'last': t.last})
                if draws is not None: same(draws, snake_draws(fx, got, c, grains, f)); same(live, len(draws))
            except AssertionError as e: raise AssertionError(f'{m["id"]} frame {s}: {e}') from None
            totals['draws'] += len(draws or []); totals['tracked'] += t.written
            if t.last and all(x == x for row in t.last['rows'] for p in row for x in p): totals['rows'] += 1
            totals['spray'] += got['spray']; totals['blowing'] += got['blowing'] > .01; totals['fly'] += got['fly'] is not None
            totals['bursts'] += got['spray'] > 20
    assert totals['spray'] > 5000 and totals['blowing'] > 100 and totals['fly'] > 500 and totals['bursts'] > 5, totals
    assert totals['draws'] > 1000 and totals['tracked'] > 0 and totals['rows'] > 3000, totals


def snake_draws(fx, got, c, grains, f):
    """The spindrift grains powder.js tick() draws (lines 590-603, not ported), worked out in the test from the port's
    blowing level, grain count, wind sample and blow offsets, so a wrong `blowing` or `grains` shows as wrong draws."""
    if got['blowing'] <= .01: return []
    air, t, flake, out = fx.air, f['t'], got['flake'], []
    sx, sz = f['cam']['x'], f['cam']['z']
    ax, az = -air['z'], air['x']
    def modulo(x, span): return x - span * math.floor(x / span)
    for x, z, k, j in grains[:got['grains']]:
        carry = .7 + .5 * k
        px = modulo(x + fx.blowX * carry - sx, 44) - 22
        pz = modulo(z + fx.blowZ * carry - sz, 52) - 41
        wx, wz = sx + px, sz + pz
        band = v.smooth(.3, .92, .5 + .5 * math.sin((wx * ax + wz * az) * .42 + t * .55 + 1.7 * math.sin((wx * air['x'] + wz * air['z']) * .11 + j * 3)))
        fade = v.clamp((pz + 41) / 6) * v.clamp((11 - pz) / 5) * v.clamp((22 - abs(px)) / 5)
        alpha = got['blowing'] * band * fade * (.07 + .19 * k) * v.mix(.25, 1, c['exposure'](-wz)) * flake
        if alpha < .004: continue
        out.append([wx, c['heightAt'](wx, -wz) + .06 + j * j * .5 + .05 * math.sin(t * 3.1 + k * 9), wz, .42 + .66 * j, alpha, k])
    return out


# NaN and zero in the fields the JS reads with `||` (r.load||1, this.billow||0, this.wake||0, r.sink||0 ...): JS treats
# NaN as falsy. JSON can't carry NaN, so the frames say 'NaN' and both sides turn it into a NaN.
NAN_JS = DOC + r"""
const P = await src('powder'), {makeWind} = await src('wind'), T = await import('three');
const fake = () => ({mesh: {visible: false, geometry: {drawRange: {start: 0, count: 0}, setDrawRange(a, b) { this.drawRange = {start: a, count: b} }}},
  position: {setXYZ() {}}, custom: {setXYZ() {}}, material: {uniforms: {focal: {value: 0}, cap: {value: 0}}}});
const m = {snow: 30, weather: 0}, c = {m, seed: 1, mode: 'free', wind: makeWind(m, 1), exposure: () => 1, heightAt: () => 0};
const fx = new P.SnowFX(new T.Group(), c, {noise: null}, null, {});
fx.spray = fake(); fx.drift = fake(); fx.snakes = fake(); fx.shed = fake(); fx.tracks.update = () => {}; fx.setDetail(0);
const nan = r => Object.fromEntries(Object.entries(r).map(([k, x]) => [k, x === 'NaN' ? NaN : x]));
out(input.map((r, s) => { fx.tick(1 / 60, s / 60, {position: {x: 0, y: 2, z: -45}, fov: 60}, nan(r), true, 0, 1080);
  return {i: fx.i, residue: fx.residue, billow: fx.billow, wake: fx.wake, landed: fx.landed} }));
"""


def check_snowfx_nan():
    base = {'x': 0, 'd': 50, 'y': 0, 'yaw': 0, 'pitch': -.2, 'bank': 0, 'speed': 15, 'carve': .5, 'edge': .5, 'land': 0, 'off': 0,
            'brake': 0, 'contact': True, 'load': 1.3, 'soft': .6, 'sink': .05}
    # A NaN speed or edge makes the residue NaN for good (it has no `||`), so those come last; billow and wake recover.
    odd = [{'load': 'NaN'}, {'load': 0}, {'load': None}, {}, {'sink': 'NaN'}, {'soft': 'NaN'}, {'skid': 'NaN', 'slip': 'NaN'},
           {'ice': 'NaN', 'wet': 'NaN'}, {'load': .8}, {'edge': 'NaN'}, {'load': 'NaN', 'speed': 'NaN'}, {'load': .8}]
    frames = []
    for k, o in enumerate(odd):
        for s in range(15): r = dict(base, **o); r['carve'] = .3 + .05 * (s % 7); frames.append(r)
    frames = [{k: x for k, x in r.items() if x is not None} for r in frames]     # None here means the field is missing
    js = run_js(NAN_JS, frames)
    m = {'snow': 30, 'weather': 0}
    fx = v.SnowFX({'m': m, 'seed': 1, 'mode': 'free', 'wind': v.make_wind(m, 1), 'exposure': lambda d: 1, 'heightAt': lambda x, d: 0}, tracks=False)
    fx.set_detail(0)
    py = []
    for s, r in enumerate(frames):
        fx.tick(1 / 60, s / 60, {'position': {'x': 0, 'y': 2, 'z': -45}, 'fov': 60}, {k: math.nan if x == 'NaN' else x for k, x in r.items()}, True, 0, 1080)
        py.append({'i': fx.i, 'residue': fx.residue, 'billow': fx.billow, 'wake': fx.wake, 'landed': fx.landed})
    same(js, py)
    assert py[134]['i'] > 200 and py[134]['residue'] == py[134]['residue'], py[134]  # still spraying after the NaN loads
    assert py[-1]['billow'] == py[-1]['billow'] and py[-1]['wake'] == py[-1]['wake'] and py[-1]['i'] > py[-16]['i'], py[-16:]


# --- real courses: trails.js makeCourse run in node, its m after the day, seed, mode, wind, exposure and heightAt ----
COURSE_JS = DOC + r"""
const {makeCourse} = await src('trails'), P = await src('powder'), T = await import('three');
// Keyed to a micrometre: the port's sin/cos can land an ulp away from V8's, so exact keys would miss.
const key = (...a) => a.map(x => Math.round(x * 1e6)).join(',');
const fake = () => ({mesh: {visible: false, geometry: {drawRange: {start: 0, count: 0}, setDrawRange(a, b) { this.drawRange = {start: a, count: b} }}},
  position: {setXYZ() {}}, custom: {setXYZ() {}}, material: {uniforms: {focal: {value: 0}, cap: {value: 0}}}});
class Attr { constructor(n, size) { this.array = new Float32Array(n * size); this.count = n }
  setXYZ(i, x, y, z) { i *= 3; this.array[i] = x; this.array[i + 1] = y; this.array[i + 2] = z; return this }
  setXY(i, x, y) { i *= 2; this.array[i] = x; this.array[i + 1] = y; return this } }
out(input.specs.map(([mtn, route, mode, day]) => {
  const c = makeCourse(mtn, route, {}, mode, day);
  // Every heightAt and exposure the course answers is recorded by its exact arguments, for the Python side to replay.
  const H = {}, E = {}, c2 = Object.create(c); let first = false;
  c2.heightAt = (x, d) => { const y = c.heightAt(x, d); H[key(x, d)] = y; return y };
  c2.exposure = d => { const e = c.exposure(d); if (first) E[key(d)] = e; first = false; return e };
  const fx = new P.SnowFX(new T.Group(), c2, {noise: null}, null, {});
  fx.spray = fake(); fx.drift = fake(); fx.snakes = fake(); fx.shed = fake();
  const tr = fx.tracks; tr.pos = new Attr(tr.n * 36, 3); tr.uv = new Attr(tr.n * 36, 2); tr.oldPos = new Attr(tr.kept * 6, 3); tr.oldUV = new Attr(tr.kept * 6, 2); tr.reset();
  const upd = tr.update.bind(tr); let st = null;
  tr.update = r => { upd(r); const s = tr.st; st = {contact: s.contact, board: s.board, travel: s.travel, skis: s.skis.map(e => ({...e, tip: {...e.tip}, tail: {...e.tail}}))} };
  fx.fly = function () { this.flying = true; this.seen = true };
  const steps = [];
  for (const f of input.frames) {
    for (const e of f.events) { if (e[0] === 'detail') e[1] === 'undef' ? fx.setDetail() : fx.setDetail(e[1]); else if (e[0] === 'reset') fx.reset();
      else if (e[0] === 'windTime') fx.windTime = e[1] === null ? undefined : e[1]; }
    st = null; first = true;
    const r = {...f.r, d: f.r.d % (c.length - 10)};
    fx.tick(f.dt, f.t, {position: {...f.cam, z: -(r.d - 5)}, fov: f.fov}, r, f.ride, f.angle, f.height, f.high, f.enabled);
    steps.push({st, i: fx.i, residue: fx.residue, billow: fx.billow, wake: fx.wake, landed: fx.landed, blowX: fx.blowX, blowZ: fx.blowZ,
      air: {...fx.air}, flakes: fx.drift.mesh.geometry.drawRange.count, cap: fx.drift.material.uniforms.cap.value, tint: fx.made.tint, snow: fx.snow,
      tracks: {i: tr.i, head: tr.head, oi: tr.oi, written: tr.written, mark: tr.mark, ql: tr.queue.length, last: tr.last}});
  }
  const n = Math.max(tr.oi, tr.written);
  return {m: {temp: c.m.temp, summit: c.m.summit, snow: c.m.snow, weather: c.m.weather, snowing: c.m.snowing, wind: c.m.wind},
    seed: c.seed, mode: c.mode, length: c.length, H, E, steps, pos: tr.pos.array, uv: tr.uv.array,
    oldPos: tr.oldPos.array.slice(0, 3 * n), oldUV: tr.oldUV.array.slice(0, 2 * n)};
}));
"""


def check_courses():
    """SnowFX with its own Tracks on real courses (every mountain; race, free and bumps; no day and five days, so the
    day's weather, snowing, fresh snow and wind on m are used), ridden by physics.js spawn() riders through
    fx_frames()' ride. State every frame, the track geometry at the end."""
    days = [None, {'hour': 0, 'sky': 0}, {'hour': 2, 'sky': 2}, {'hour': 3, 'sky': 3}, {'hour': 4, 'sky': 1}, {'hour': 1, 'sky': 4}]
    specs = [[mtn, route, mode, days[(mtn + route) % 6]] for mtn in range(9) for route, mode in (((mtn % 3), 'race'), (2, 'bumps'))]
    frames = fx_frames(700, 3)
    base = run_js("const {spawn} = await src('physics'); const r = spawn({heightAt: () => 0}); delete r.trace; out(r)")
    for f in frames: f['r'] = dict(base, **f['r'])
    js = run_js(COURSE_JS, {'specs': specs, 'frames': frames}, timeout=300)
    def key(*a): return ','.join('%d' % v.js_round(x * 1e6) for x in a)
    seen = set()
    for spec, j in zip(specs, js):
        m = {k: x for k, x in j['m'].items() if x is not None}
        H, E = j['H'], j['E']
        c = {'m': m, 'seed': j['seed'], 'mode': j['mode'], 'wind': v.make_wind(m, j['seed']),
             'exposure': lambda d, E=E: E[key(d)], 'heightAt': lambda x, d, H=H: H[key(x, d)]}
        fx = v.SnowFX(c)
        seen.add((m.get('weather'), m.get('snowing'), j['mode']))
        for s, (f, want) in enumerate(zip(frames, j['steps'])):
            for e in f['events']:
                if e[0] == 'detail': fx.set_detail(None if e[1] == 'undef' else e[1])
                elif e[0] == 'reset': fx.reset()
                elif e[0] == 'windTime': fx.windTime = e[1]
            r = dict(f['r'], d=math.fmod(f['r']['d'], j['length'] - 10))
            st = want.pop('st')
            assert (st is not None) == f['ride'] and (st is None or all(e['tip']['x'] == e['tip']['x'] for e in st['skis'])), (spec, s)
            try:
                got = fx.tick(f['dt'], f['t'], {'position': dict(f['cam'], z=-(r['d'] - 5)), 'fov': f['fov']}, r, f['ride'], f['angle'], f['height'],
                              f['high'], f['enabled'], st=st)
                t = fx.tracks
                same(want, {'i': fx.i, 'residue': fx.residue, 'billow': fx.billow, 'wake': fx.wake, 'landed': fx.landed, 'blowX': fx.blowX,
                            'blowZ': fx.blowZ, 'air': fx.air, 'flakes': got['flakes'], 'cap': got['cap'], 'tint': fx.tint, 'snow': fx.snow,
                            'tracks': {'i': t.i, 'head': t.head, 'oi': t.oi, 'written': t.written, 'mark': t.mark, 'ql': len(t.queue), 'last': t.last}})
            except (AssertionError, KeyError) as e: raise AssertionError(f'course {spec} frame {s}: {type(e).__name__} {e}') from None
        n = max(t.oi, t.written)
        assert n > 100, (spec, n)
        same({k: j[k] for k in ('pos', 'uv', 'oldPos', 'oldUV')},
             {'pos': list(t.pos), 'uv': list(t.uv), 'oldPos': list(t.oldPos[:3 * n]), 'oldUV': list(t.oldUV[:2 * n])})
    assert len({w for w, sn, mode in seen}) >= 4 and any(sn for w, sn, mode in seen), seen


# --- every export and class member of the JS modules is ported or named in a shortcut: line ------------------------
def check_coverage():
    js = run_js(DOC + """const r = {}; for (const n of ['day', 'wind', 'snowpack', 'powder', 'moguls']) r[n] = Object.keys(await src(n));
      const P = await src('powder'); for (const k of ['Tracks', 'SnowFX']) r[k] = Object.getOwnPropertyNames(P[k].prototype).filter(n => n !== 'constructor');
      out(r)""")
    shortcuts = ' '.join(part.split('\n\n')[0] for part in v.__doc__.split('shortcut:')[1:])
    def snake(n): return re.sub('([A-Z])', r'_\1', n).lower()
    missing = []
    for where, names in js.items():
        home = getattr(v, where) if where in ('Tracks', 'SnowFX') else v
        for n in names:
            if not any(hasattr(home, a) for a in (n, snake(n), '_' + snake(n))) and not re.search(r'\b%s\b' % n, shortcuts):
                missing.append(f'{where}.{n}')
    assert not missing, f'neither ported nor named in a shortcut: line: {missing}'


def check_cap_for():
    heights = [0, 1, 100, 228, 229, 230, 369, 370, 371, 720, 1080, 1440, 2160, 4000, 159.99, 160.5]
    js = run_js(DOC + """const P = await src('powder'), T = await import('three'), {makeWind} = await src('wind');
      const m = {snow: 19, weather: 0}; const fx = new P.SnowFX(new T.Group(), {m, seed: 1, wind: makeWind(m), exposure: () => 1, heightAt: () => 0}, {noise: null});
      const got = []; for (const l of [0, 1, 2, 1.5, -3, 7, null]) { fx.setDetail(l); got.push([fx.detail, input.h.map(h => fx.capFor(h))]); } out(got)""",
                {'h': heights})
    m = {'snow': 19, 'weather': 0}
    fx = v.SnowFX({'m': m, 'seed': 1, 'wind': v.make_wind(m), 'exposure': lambda d: 1, 'heightAt': lambda x, d: 0})
    got = []
    for level in (0, 1, 2, 1.5, -3, 7, None):
        fx.set_detail(level); got.append([fx.detail, [fx.cap_for(h) for h in heights]])
    same(js, got)


if __name__ == '__main__':
    main([check_tables, check_day_key_and_parse, check_conditions, check_odd_inputs, check_wind_of_and_make_wind, check_wind_over_time,
          check_snowpack_sequence, check_snowpack_limit, check_moguls, check_tracks, check_snowfx, check_snowfx_nan,
          check_courses, check_cap_for, check_coverage])
