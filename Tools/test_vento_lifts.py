"""Checks Tools/vento_lifts.py against the original JavaScript (AlpineWorld 2.10 src/boarding.js, lifts.js, lift-plan.js) run in node.
Run: python Tools/test_vento_lifts.py   (needs node; see vento_jsref.py for where the JavaScript comes from)

liftPlan reads a trails.js makeCourse course. The course is not ported: node builds it, wraps the fields liftPlan
reads (length, seed, mode, identity, tow, lift, center, half, middle, heightAt) so every call is recorded, and runs
liftPlan on the wrapper. The Python gets the same fields, its callables answering from the recorded values, so a
point the port asks for that node never asked is an error (the port must search exactly the same candidates).
"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import json, math
from vento_jsref import run_js, same, rand, main, Skip, has_three
import vento_lifts as v

# ---------------------------------------------------------------- shared JavaScript

NUM = r"""
const num = x => x === null ? NaN : typeof x === 'string' ? Number(x) : x;
"""


def num(x):
    """The Python side of NUM: JSON null stands for NaN, 'Infinity' / '-Infinity' strings for the infinities."""
    return float('nan') if x is None else float(x) if isinstance(x, str) else x


# The recorder: wraps a course so every value liftPlan reads is written down, then runs liftPlan on it.
RECORD = r"""
const {liftPlan} = await src('lift-plan');
const record = c => {
  const H = new Map(), C = new Map(), W = new Map(), M = new Map(), A = new Map();
  const id = c.identity ? {shape: c.identity.shape ?? null, from: c.identity.from ?? null, to: c.identity.to ?? null} : null;
  const tow = c.tow ? {d0: c.tow.d0, d1: c.tow.d1, at: d => { const v = c.tow.at(d); A.set(d, v); return v; }} : null;
  const g = c.lift, lift = g && g.T && g.M ? {T: {x: g.T.x, d: g.T.d}, M: {x: g.M.x, d: g.M.d}} : null;
  const w = {length: c.length, seed: c.seed, mode: c.mode, identity: id, tow, lift,
    heightAt: (x, d) => { const v = c.heightAt(x, d); H.set(x + ',' + d, [x, d, v]); return v; },
    center: d => { const v = c.center(d); C.set(d, v); return v; },
    half: d => { const v = c.half(d); W.set(d, v); return v; },
    middle: d => { const v = c.middle(d); M.set(d, v); return v; }};
  const plan = liftPlan(w);
  const pairs = m => [...m].map(([k, v]) => [k, v]);
  return {course: {length: c.length, seed: c.seed, mode: c.mode, identity: id, lift, tow: tow && {d0: tow.d0, d1: tow.d1}},
    heights: [...H.values()], center: pairs(C), half: pairs(W), middle: pairs(M), at: pairs(A), plan};
};
"""


class Unasked(KeyError):
    pass


def table(pairs, what):
    got = {}
    for row in pairs: got[tuple(row[:-1])] = row[-1]
    def ask(*k):
        try: return got[k]
        except KeyError: raise Unasked(f'{what}{k} was never asked in node') from None
    return ask


def course_of(rec):
    """The course dict vento_lifts.lift_plan takes, answering from what node recorded."""
    c = dict(rec['course'])
    c['heightAt'] = table(rec['heights'], 'heightAt')
    c['center'], c['half'], c['middle'] = table(rec['center'], 'center'), table(rec['half'], 'half'), table(rec['middle'], 'middle')
    if c['tow']: c['tow'] = dict(c['tow'], at=table(rec['at'], 'tow.at'))
    return c


def compare_plans(recs, names):
    for rec, name in zip(recs, names):
        c = course_of(rec)
        try: py = v.lift_plan(c)
        except Unasked as e: raise AssertionError(f'{name}: {e}')
        assert v.lift_plan(c) is py, 'cached on the course'
        try: same(rec['plan'], py, path=name)
        except AssertionError as e: raise AssertionError(f'{e}\n js why: {rec["plan"]["why"]}\n py why: {py["why"]}')


# ---------------------------------------------------------------- tables

def check_tables():
    js = run_js("""
      const b = await src('boarding'), l = await src('lifts'), p = await src('lift-plan'), t = await src('trails');
      out({lifts: b.lifts, grades: b.grades, liftNames: l.liftNames, tiers: l.tiers, radius: p.radius, sag: p.sag,
        spanLength: p.spanLength, height: p.height, clearance: p.clearance, legacy: p.legacy, limits: p.limits, eased: p.eased, reach: t.reach,
        rand: [1, 2, 0, -5, 2 ** 31, 2 ** 40 + 3, 123456789012].map(s => { const r = t.random(s); return [r(), r(), r(), r()]; })});
    """)
    py = dict(lifts=v.lifts, grades=v.grades, liftNames=v.liftNames, tiers=v.tiers, radius=v.radius, sag=v.sag, spanLength=v.spanLength,
              height=v.height, clearance=v.clearance, legacy=v.legacy, limits=v.limits, eased=v.eased, reach=v.REACH,
              rand=[[r(), r(), r(), r()] for r in (v.js_random(s) for s in (1, 2, 0, -5, 2 ** 31, 2 ** 40 + 3, 123456789012))])
    same(js, py, tol=0)
    for k in js['lifts']: assert set(js['lifts'][k]) == set(v.lifts[k]), k


# ---------------------------------------------------------------- lifts.js: liftFor, dragKind

def check_lift_for():
    grid = [dict(mountain=m, route=r, m=dict(summit=s)) for m in (-3, -2, -1, 0, 1, 2, 7, 8, 9, 10, 1.5) for r in (-1, 0, 1, 2, 3, 4, 5, 6, 7)
            for s in (0, 2999, 3000, 3001, 4000)]
    js = run_js("""
      const {liftFor, dragKind} = await src('lifts'), {makeCourse} = await src('trails');
      const real = [];
      for (let n = 0; n < 9; n++) for (let r = 0; r < 7; r++) { const c = makeCourse(n, r);
        real.push({c: {mountain: c.mountain, route: c.route, m: {summit: c.m.summit}}, lift: liftFor(c), drag: dragKind(c)}); }
      out({real, grid: input.map(c => [liftFor(c), dragKind(c)])});
    """, grid)
    assert len(js['real']) == 63
    for row in js['real']: same([row['lift'], row['drag']], [v.lift_for(row['c']), v.drag_kind(row['c'])], path=str(row['c']))
    same(js['grid'], [[v.lift_for(c), v.drag_kind(c)] for c in grid])
    assert {r['lift'] for r in js['real']} == {'button', 'tbar', 'chair', 'gondola'}


# ---------------------------------------------------------------- lifts.js: createPass

PASS_JS = NUM + r"""
const {createPass} = await src('lifts');
const res = [];
for (const sc of input) {
  const store = new Map(); let fail = false, i = 0;
  if (sc.raw !== null) store.set(sc.key ?? 'alpineworld.pass.v1', sc.raw);
  const storage = {getItem: k => { if (sc.readFail) throw Error('no'); return store.has(k) ? store.get(k) : null; },
    setItem: (k, val) => { if (fail) throw Error('full'); store.set(k, val); }};
  const now = () => num(sc.nows[i++ % sc.nows.length]);
  const p = sc.key === undefined ? createPass(storage, sc.peaks, undefined, now) : createPass(storage, sc.peaks, sc.key, now);
  const trace = [[p.view(), [...store]]];
  for (const op of sc.ops) {
    let r;
    if (op[0] === 'scan') r = p.scan(op[1], op[2], num(op[3]));
    else if (op[0] === 'clean') r = p.clean();
    else if (op[0] === 'fail') { fail = op[1]; r = null; }
    trace.push([r, p.view(), [...store]]);
  }
  res.push(trace);
}
out(res);
"""


class Storage:
    def __init__(self, sc):
        self.store, self.fail, self.sc = {}, False, sc
    def getItem(self, k):
        if self.sc.get('readFail'): raise IOError('no')
        return self.store.get(k)
    def setItem(self, k, val):
        if self.fail: raise IOError('full')
        self.store[k] = val


def pass_scenarios():
    r = rand(77)
    peaks = [{'id': i} for i in ('vento', 'arolla', 'kestrel', 'asahi', 'lumiere', 'boreal', 'tasman', 'cairn', 'condor')]
    ids = [p['id'] for p in peaks] + ['nowhere', '', None]
    kinds = list(v.liftNames) + ['drag', None]
    good = json.dumps({'issued': 1766160000123, 'rides': {'vento': {'chair': 3, 'button': 1}, 'arolla': {'gondola': 7}, 'ghost': {'chair': 99}},
                       'climbed': 2345.67, 'clean': 4})
    raws = [None, good, '{', 'null', '5', '"x"', '[]', 'true', '{"issued":NaN,"rides":{},"climbed":0}',
            '{"issued":0,"rides":{},"climbed":0}', '{"issued":-1,"rides":{},"climbed":0}', '{"issued":1,"rides":{},"climbed":-0.5}',
            '{"issued":1,"rides":null,"climbed":0}', '{"issued":1,"rides":[],"climbed":0}', '{"issued":1,"rides":"x","climbed":0}',
            '{"issued":"1","rides":{},"climbed":0}', '{"issued":true,"rides":{},"climbed":0}', '{"issued":1,"rides":{},"climbed":1e400}',
            '{"issued":1,"rides":{"vento":5},"climbed":0}', '{"issued":1,"rides":{"vento":[]},"climbed":0}',
            '{"issued":1,"rides":{"vento":{"chair":1.5}},"climbed":0}', '{"issued":1,"rides":{"vento":{"chair":-1}},"climbed":0}',
            '{"issued":1,"rides":{"vento":{"chair":2.0,"tbar":null,"other":"x"}},"climbed":0}', '{"issued":1,"rides":{"vento":{"chair":"2"}},"climbed":0}',
            '{"issued":1.5,"rides":{"vento":null},"climbed":12.25,"clean":2.5}', '{"issued":1,"rides":{},"climbed":0,"clean":-3}',
            '{"issued":1,"rides":{},"climbed":0,"clean":"7"}', '{"issued":1,"rides":{},"climbed":0,"clean":7}',
            '{"issued":4.5e14,"rides":{"condor":{"gondola":120}},"climbed":0.1}', '{"issued":1e21,"rides":{},"climbed":0}']
    nows = [[1766160000123.7], [0], [-50], [0.4], [None], ['Infinity'], [4.5e14, 7], [1e21], [2 ** 31 * 9e5 + 12345]]
    metres = [100, 2500.5, 0, -10, 4999.999, 5000, 1e-9, None, 'Infinity', 0.5, 1234.5678, 333.3333333]
    out = []
    for i, raw in enumerate(raws * 2):
        ops = []
        for _ in range(12 + int(r() * 30)):
            u = r()
            if u < .72: ops.append(['scan', ids[int(r() * len(ids))] if r() < .9 else 'vento', kinds[int(r() * len(kinds))] if r() < .9 else 'chair',
                                    metres[int(r() * len(metres))]])
            elif u < .9: ops.append(['clean'])
            else: ops.append(['fail', r() < .6])
        sc = {'raw': raw, 'peaks': peaks if i % 5 else peaks[:3], 'nows': nows[i % len(nows)], 'ops': ops}
        if i % 7 == 3: sc['key'] = 'my.pass'
        if i == len(raws) + 2: sc['readFail'] = True
        out.append(sc)
    # A long one through every tier.
    out.append({'raw': None, 'peaks': peaks, 'nows': [1766160000000], 'ops': [['scan', peaks[i % 9]['id'], kinds[i % 4], 400 + i] for i in range(130)] + [['clean']] * 3})
    return out


def run_pass_py(sc):
    st = Storage(sc)
    key = sc.get('key', 'alpineworld.pass.v1')
    if sc['raw'] is not None: st.store[key] = sc['raw']
    it = iter(range(10 ** 9))
    def now(): return num(sc['nows'][next(it) % len(sc['nows'])])
    p = v.create_pass(st, sc['peaks'], key, now) if 'key' in sc else v.create_pass(st, sc['peaks'], now=now)
    trace = [[p.view(), [list(x) for x in st.store.items()]]]
    for op in sc['ops']:
        if op[0] == 'scan': res = p.scan(op[1], op[2], num(op[3]))
        elif op[0] == 'clean': res = p.clean()
        else: st.fail = op[1]; res = None
        trace.append([res, p.view(), [list(x) for x in st.store.items()]])
    return trace


def check_pass():
    scs = pass_scenarios()
    js = run_js(PASS_JS, scs)
    n = 0
    for i, (sc, jt) in enumerate(zip(scs, js)):
        pt = run_pass_py(sc)
        assert len(jt) == len(pt)
        for j, (a, b) in enumerate(zip(jt, pt)):
            same(a, b, tol=0, path=f'pass[{i}] raw={sc["raw"]!r} step {j}'); n += 1
    assert js[-1][-4][1]['tier'] == 'Lifetime pass' and n > 1500, n


def check_pass_dict_storage():
    """A plain dict works as the storage too (the Unreal side may keep the pass in a dict)."""
    d = {}
    p = v.create_pass(d, [{'id': 'vento'}], now=lambda: 1766160000000)
    p.scan('vento', 'tbar', 228); p.clean()
    js = run_js("""const {createPass} = await src('lifts'); const m = new Map();
      const p = createPass({getItem: k => m.get(k) ?? null, setItem: (k, x) => m.set(k, x)}, [{id: 'vento'}], undefined, () => 1766160000000);
      p.scan('vento', 'tbar', 228); p.clean(); out([[...m], p.view()]);""")
    same(js, [[list(x) for x in d.items()], p.view()], tol=0)


# ---------------------------------------------------------------- boarding.js

BOARD_JS = NUM + r"""
const {createBoarding} = await src('boarding');
const snap = b => { const o = {}; for (const k in b) { const x = b[k]; if (typeof x !== 'function') o[k] = x; } return o; };
const look = b => [snap(b), b.cue(), b.win(), b.pace(), b.canMove()];
const res = [];
for (const sc of input) {
  const b = createBoarding(sc.opts === null ? undefined : Object.fromEntries(Object.entries(sc.opts).map(([k, x]) => [k, k === 'seed' ? num(x) : x])));
  const trace = [look(b)], P = sc.policy;
  let pressedFor = -1, after = 0;
  for (let i = 0; i < sc.dts.length; i++) {
    let pr, fo;
    if (P.type === 'x') {
      if (b.phase === 'hold' && P.moveUp && b.can) pr = b.press();
      else if (b.phase === 'ready' && pressedFor !== b.n && b.x >= P.targets[b.n % P.targets.length]) { pressedFor = b.n; pr = b.press(); }
    } else if (P.presses.includes(i)) pr = b.press();
    if (sc.forceAt === i) fo = sc.grade === undefined ? b.force() : b.force(sc.grade);
    const ev = b.step(num(sc.dts[i]));
    trace.push([pr === undefined ? 'none' : pr, fo === undefined ? 'none' : fo, ev, ...look(b)]);
    if (b.phase === 'done' && ++after > 3) break;
  }
  res.push(trace);
}
out(res);
"""


def board_py(sc):
    opts = {} if sc['opts'] is None else {k: (num(x) if k == 'seed' else x) for k, x in sc['opts'].items()}
    b = v.create_boarding(**opts)
    def look(): return [v.snapshot(b), b['cue'](), b['win'](), b['pace'](), b['canMove']()]
    trace = [look()]; P = sc['policy']; pressed_for = -1; after = 0
    for i, dt in enumerate(sc['dts']):
        pr = fo = 'none'
        if P['type'] == 'x':
            if b['phase'] == 'hold' and P['moveUp'] and b['can'](): pr = b['press']()
            elif b['phase'] == 'ready' and pressed_for != b['n'] and b['x'] >= P['targets'][b['n'] % len(P['targets'])]:
                pressed_for = b['n']; pr = b['press']()
        elif i in P['presses']: pr = b['press']()
        if sc.get('forceAt') == i: fo = b['force']() if 'grade' not in sc else b['force'](sc['grade'])
        ev = b['step'](num(dt))
        trace.append([pr, fo, ev] + look())
        if b['phase'] == 'done':
            after += 1
            if after > 3: break
    return trace


def board_scenarios():
    r = rand(2010)
    out = []
    def dts(kind, n):
        base = [1 / 60, 1 / 30, 1 / 120, .05][int(r() * 4)]
        seq = []
        for i in range(n):
            u = r()
            seq.append(base if u < .8 else r() * .2 if u < .93 else [0, -.1, None, .5, 1e-6][int(r() * 5)])
        return seq
    targets = {'on time': [0], 'early in the window': [-.3], 'early': [-2], 'way early': [-5.8], 'late': [.55], 'good': [.25], 'missed': [99],
               'mixed': [-2, .9, 0], 'twice early then on time': [-3, -3, .05]}
    kinds = ['button', 'tbar', 'chair', 'gondola', 'sofa']
    for kind in kinds:
        for assist in (True, False):
            for name, t in targets.items():
                if kind == 'sofa' and name not in ('on time', 'missed'): continue
                seed = int(r() * 1000) + 1
                sc = {'opts': {'kind': kind, 'assist': assist, 'seed': seed}, 'policy': {'type': 'x', 'targets': t, 'moveUp': r() < .8 or name == 'on time'},
                      'dts': dts(kind, 1500), 'name': f'{kind} assist={assist} {name}'}
                if r() < .3: sc['opts']['gap'] = [.5, 1, 9, 20, 30][int(r() * 5)]
                out.append(sc)
            # Pressing at random moments: before the window, while moving up, aboard, done.
            out.append({'opts': {'kind': kind, 'assist': assist, 'seed': int(r() * 1e6)}, 'name': f'{kind} assist={assist} random presses',
                        'policy': {'type': 'sched', 'presses': sorted({int(r() * 900) for _ in range(60)})}, 'dts': dts(kind, 1000)})
            for grade in ('perfect', 'good', 'late', 'helped', 'bogus', None, 'default'):
                sc = {'opts': {'kind': kind, 'assist': assist, 'seed': int(r() * 50)}, 'name': f'{kind} force {grade}',
                      'policy': {'type': 'sched', 'presses': [3, 40, 41, 200]}, 'dts': dts(kind, 300), 'forceAt': int(r() * 60)}
                if grade != 'default': sc['grade'] = grade
                out.append(sc)
    # Odd options: no options at all, seeds 0 / NaN / negative / huge / fractional, gap at its edge.
    for opts in (None, {}, {'seed': 0}, {'seed': None}, {'seed': -7.5}, {'seed': 2 ** 40 + .5}, {'seed': 'Infinity'}, {'seed': 3.99, 'gap': 1.0001},
                 {'kind': 'gondola', 'assist': False, 'gap': 2}, {'kind': 'tbar', 'seed': 123456789}, {'assist': None, 'kind': 'chair'}):
        out.append({'opts': opts, 'policy': {'type': 'x', 'targets': [.1], 'moveUp': True}, 'dts': dts('x', 1200), 'name': f'opts {opts}'})
    return out


def check_boarding():
    scs = board_scenarios()
    steps = 0
    for part in range(0, len(scs), 60):
        chunk = scs[part:part + 60]
        js = run_js(BOARD_JS, chunk)
        for sc, jt in zip(chunk, js):
            pt = board_py(sc)
            assert len(jt) == len(pt), f'{sc["name"]}: js ran {len(jt)} steps, py {len(pt)}'
            for j, (a, b) in enumerate(zip(jt, pt)):
                same(a, b, path=f'{sc["name"]} step {j}')
            steps += len(jt)
    assert steps > 20000, steps


def check_boarding_outcomes():
    """The scenarios above really reach every outcome (so the comparison covers them all)."""
    scs = board_scenarios()
    seen = set()
    for sc in scs:
        for row in board_py(sc)[1:]:
            for e in row[2] + [x for x in row[:2] if isinstance(x, dict)]: seen.add(e['type'])
    want = {'perfect', 'good', 'late', 'helped', 'early', 'miss', 'slow', 'auto', 'wait', 'move', 'queued', 'next', 'done'}
    assert want <= seen, want - seen


# ---------------------------------------------------------------- lift-plan.js

PLAN_RUNS = RECORD + r"""
const {makeCourse} = await src('trails');
const res = [];
for (const [n, r, mode] of input) res.push(record(makeCourse(n, r, {}, mode)));
out(res);
"""


def plan_runs(cases):
    js = run_js(PLAN_RUNS, cases)
    compare_plans(js, [f'mountain {n} route {r} {mode}' for n, r, mode in cases])
    return js


def check_lift_plan_runs_0_2():
    plan_runs([[n, r, 'race'] for n in range(0, 3) for r in range(7)])


def check_lift_plan_runs_3_5():
    plan_runs([[n, r, 'race'] for n in range(3, 6) for r in range(7)])


def check_lift_plan_runs_6_8():
    plan_runs([[n, r, 'race'] for n in range(6, 9) for r in range(7)])


def check_lift_plan_park_and_modes():
    js = plan_runs([[n, (n * 3) % 7, 'park'] for n in range(9)] + [[0, 0, 'free'], [1, 2, 'downhill'], [4, 3, 'slalom'], [7, 6, 'cross']])
    assert any('park: the 2.9 line' in p['plan']['why'] for p in js) and any('park' not in p['plan']['why'] for p in js[:9])


PLAN_MORE = RECORD + r"""
const {makeCourse} = await src('trails'), {parseDay} = await src('day');
const res = [];
for (const [n, r, mode, patch, day, ver] of input)
  res.push(record(ver === null ? makeCourse(n, r, patch, mode, parseDay(day)) : makeCourse(n, r, patch, mode, parseDay(day), ver)));
out(res);
"""


def check_lift_plan_more_modes():
    """Every mode the game builds courses in (bumps and glade too), tuning patches (pitch, bends, jumps), days and
    makeCourse's line version 1."""
    cases = [[n, (2 * n + k) % 7, mode, {}, None, None] for mode in ('bumps', 'glade') for n in range(9) for k in (0, 3)]
    cases += [[n, (n + k) % 7, mode, {}, None, None] for k, mode in enumerate(('slalom', 'downhill', 'cross', 'free')) for n in (1, 3, 5, 8)]
    cases += [[n, (n * 3 + 1) % 7, 'race', {'pitch': 80 + 10 * (n % 5), 'bends': 55 + 15 * (n % 7), 'jumps': 150 if n % 2 else 0}, None, None] for n in range(0, 9, 2)]
    cases += [[n, n % 7, ['race', 'free', 'park', 'bumps'][n % 4], {}, f'{n % 5}-{(n * 2) % 5}', None] for n in (0, 3, 6, 7)]
    cases += [[n, (n + 2) % 7, ['race', 'park', 'bumps', 'glade'][n % 4], {}, None, 1] for n in (1, 2, 4, 6, 8)]
    js = run_js(PLAN_MORE, cases)
    compare_plans(js, [f'mountain {n} route {r} {mode} patch {pa} day {d} version {ver}' for n, r, mode, pa, d, ver in cases])


def check_plan_cache():
    """liftPlan's WeakMap lets a plan go with its course. The port keeps the last _PLANS_KEPT courses: a long session
    that builds a course for every run must not hold them all (nor their heightAt closures)."""
    import gc, weakref
    class Course(dict): pass                       # a dict that can be weakly referenced, to see what the cache holds
    base = dict(length=300, seed=131, mode='race', identity=None, tow=None, lift=None,
                center=lambda d: 0, half=lambda d: 16, middle=lambda d: -.3 * d, heightAt=lambda x, d: -.3 * d + .12 * abs(x))
    refs, plans = [], []
    for i in range(200):
        c = Course(base, seed=131 + i)
        p = v.lift_plan(c)
        assert v.lift_plan(c) is p, 'cached on the course'
        refs.append(weakref.ref(c)); plans.append(p)
    del c
    gc.collect()
    alive = sum(r() is not None for r in refs)
    assert alive <= 64, f'{alive} of 200 courses still held by the plan cache'
    kept = v._PLANS_KEPT
    assert alive <= kept and len(v._plans) <= kept, (alive, len(v._plans), kept)
    assert all(r() is not None for r in refs[-kept:]), 'the newest are kept'
    # Asking again for a dropped course plans it afresh, the same plan.
    again = v.lift_plan(Course(base, seed=131))
    same(plans[0], again, tol=0)


MADE_UP = RECORD + r"""
const H = {
  even: (x, d) => -.3 * d + .12 * Math.abs(x),
  wall: (x, d) => -.3 * d + 3 * Math.abs(x),
  bank: (x, d) => -.3 * d + 1.3 * Math.max(0, Math.abs(x) - 14),
  tilt: (x, d) => -.25 * d + .35 * x + .1 * Math.abs(x) + 2 * Math.sin(d / 37),
  bumpy: (x, d) => -.28 * d + .2 * Math.abs(x) + 1.9 * Math.sin(x * .7) * Math.cos(d * .31),
  ripple: (x, d) => -.3 * d + .1 * Math.abs(x) + .6 * Math.sin(d * .05),
};
const make = o => ({length: o.length ?? 1200, seed: o.seed ?? 131, mode: o.mode ?? 'race', identity: o.identity ?? null,
  center: d => o.wind ? o.wind * Math.sin(d / 90) : 0, half: d => o.half ?? 16 + 3 * Math.sin(d / 140),
  middle: d => -.3 * d - (o.cliff ? 40 * Math.tanh((d - o.cliff) / 30) : 0),
  heightAt: H[o.h ?? 'even'], tow: o.tow ? {d0: o.tow[0], d1: o.tow[1], at: d => o.tow[2] + (o.wind ? o.wind * Math.sin(d / 90) : 0)} : null,
  lift: o.lift ? {T: {x: o.lift[0], d: o.lift[1]}, M: {x: o.lift[2], d: o.lift[3]}} : null});
out(input.map(o => record(make(o))));
"""


def made_up_cases():
    cases = []
    for h in ('even', 'wall', 'bank', 'tilt', 'bumpy', 'ripple'):
        for seed in (131, 254, 1466, 0, -369, 7.5):
            cases.append({'h': h, 'seed': seed})
    cases += [
        {'h': 'even', 'mode': 'park'}, {'h': 'wall', 'mode': 'park'}, {'h': 'bumpy', 'mode': 'park', 'seed': 256},
        {'h': 'even', 'identity': {'shape': 'frozen lake', 'from': 200, 'to': 900}, 'cliff': 500},
        {'h': 'ripple', 'identity': {'shape': 'dam wall'}, 'cliff': 640},
        {'h': 'even', 'identity': {'shape': 'couloir'}, 'cliff': 420},
        {'h': 'tilt', 'identity': {'shape': 'chute', 'from': 300, 'to': 700}, 'cliff': 520},
        {'h': 'even', 'identity': {'shape': 'funnel', 'from': 500, 'to': 520}},            # no 60 m to measure: steep stays null
        {'h': 'tilt', 'identity': {'shape': 'traverse'}}, {'h': 'tilt', 'identity': {'shape': 'sidehill road'}, 'seed': 254},
        {'h': 'even', 'identity': {'shape': 'ledge'}, 'wind': 25}, {'h': 'even', 'identity': {'shape': ''}},
        {'h': 'even', 'identity': {'shape': 'buttress', 'from': None}},
        {'h': 'even', 'tow': [995, 1172, -30]}, {'h': 'even', 'tow': [995, 1172, 0]},       # a tow exactly on the centre line: sign 0, so left
        {'h': 'even', 'tow': [995, 1172, 30], 'seed': 254}, {'h': 'even', 'tow': [100, 1100, -30]}, {'h': 'even', 'tow': [100, 1100, 30], 'seed': 254},
        {'h': 'even', 'lift': [-20, 60, -45, 1100]}, {'h': 'bumpy', 'lift': [20, 1100, 45, 60], 'seed': 254},
        {'h': 'even', 'lift': [-20, 78, -45, 382]}, {'h': 'even', 'lift': [20, 78, 45, 382], 'seed': 254}, {'h': 'even', 'lift': [0, 600, 0, 300]},
        {'h': 'bank', 'lift': [-20, 78, -45, 382], 'tow': [995, 1172, -30]},
        {'h': 'even', 'wind': 30}, {'h': 'bumpy', 'wind': 18, 'seed': 905}, {'h': 'even', 'length': 520}, {'h': 'even', 'length': 300},
        {'h': 'even', 'length': 3100, 'seed': 1466}, {'h': 'even', 'half': 40}, {'h': 'tilt', 'length': 2400, 'wind': 12, 'seed': 1187},
    ]
    return cases


REACH_JS = RECORD + r"""
const make = o => { const mid = d => o.a * Math.sin(d / o.p) + (o.a2 ?? 0) * Math.sin(d / (o.p2 ?? 7));
  return {length: 1200, seed: o.seed ?? 131, mode: 'race', identity: null, tow: null, lift: null, center: mid,
    half: d => 16 + (o.h ?? 0) * Math.sin(d / (o.hp ?? 9)), middle: d => -.3 * d,
    heightAt: (x, d) => -.3 * d + (o.k ?? .12) * Math.abs(x - mid(d))}; };
out(input.map(o => record(make(o))));
"""


def check_lift_plan_reach_band():
    """Courses that wind or narrow faster than short()'s 15 samples per span see, so a span's chair track dips into
    the band a rider can reach between towers: check()'s 'the band a rider can reach' (strict and last-resort)."""
    cases = [{'a': 8, 'p': 3, 'seed': 190}, {'a': 15, 'p': 5, 'seed': 241}, {'a': 4, 'p': 3, 'seed': 162}, {'a': 0, 'p': 1, 'h': 10, 'hp': 1.1},
             {'a': 3, 'p': 2.1, 'a2': 3, 'p2': 1.3}, {'a': 30, 'p': 12, 'k': 2.5}, {'a': 1, 'p': .9, 'h': 12, 'hp': .7, 'k': 3}]
    js = run_js(REACH_JS, cases)
    line = next(i for i, t in enumerate(open(v.__file__, encoding='utf-8'), 1) if "k['fault'] = 'the band a rider can reach'" in t)
    hits = [0]
    def local(frame, event, arg):
        if event == 'line' and frame.f_lineno == line: hits[0] += 1
        return local
    def tracer(frame, event, arg):
        return local if frame.f_code.co_name == 'check' and frame.f_code.co_filename == v.__file__ else None
    sys.settrace(tracer)
    try: compare_plans(js, [f'reach band {c}' for c in cases])
    finally: sys.settrace(None)
    assert hits[0] > 100, hits[0]
    assert any(p['plan']['why'] == 'nothing else fits' for p in js) and any(not p['plan']['eased'] for p in js)


def check_lift_plan_made_up():
    """Made-up courses for every branch: eased limits, the last-resort 2.9 line, park, dam, run-out, uphill, tow, gondola."""
    cases = made_up_cases()
    js = run_js(MADE_UP, cases)
    compare_plans(js, [f'made-up {c}' for c in cases])
    whys = ' | '.join(p['plan']['why'] for p in js)
    for bit in ('nothing else fits', 'limits eased', 'park: the 2.9 line', 'beside the dam', 'along the run-out', 'uphill side',
                'has the drag lift there', 'has the gondola there', 'at its own place'):
        assert bit in whys, bit
    assert any(p['plan']['eased'] for p in js) and any(not p['plan']['eased'] for p in js)


def check_plan_helpers():
    """The helpers that stand in for JS built-ins in the port."""
    xs = [0.125, -0.125, 0.375, 2.675, -2.675, 1.005, -0.001, 0.0, 1e21, 123.455, -7.995, 5e-324, 0.5, 1 / 3, -0.0, 1.0049999999999999]
    nums = [0, 1, -1, 0.1, 1e21, 1e-7, 123456789012345680000, 1.5e-7, 1e20, 2 ** 53, -1e-6, 5e-324, 1.7976931348623157e308, 0.000001, 1234.5678, 1e100]
    js = run_js("out({fixed: input.xs.map(x => x.toFixed(2)), str: input.nums.map(x => String(x)), round: [-2.5, -0.5, 0.5, 1.5, 2.5, -1.4999].map(Math.round),"
                "hash: [[1, 4.1], [131 * .317, 4.1], [1466 * .317, 4.1], [-369 * .317, 4.1]].map(([a, b]) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); })})",
                {'xs': xs, 'nums': nums})
    same(js['fixed'], [v._to_fixed2(x) for x in xs])
    same(js['str'], [v._js_num(x) for x in nums])
    same(js['round'], [v._js_round(x) for x in (-2.5, -0.5, 0.5, 1.5, 2.5, -1.4999)])
    same(js['hash'], [v._hash(a, b) for a, b in ((1, 4.1), (131 * .317, 4.1), (1466 * .317, 4.1), (-369 * .317, 4.1))], tol=0)


def check_js_sin_and_hypot():
    """Math.sin and Math.hypot to the last bit. lift-plan.js `hash` multiplies sin by 43758, so with the C library's
    sin (math.sin) one seed in 40 gives a `place` off by up to 7e-12 (seed -4965 among them). Every seed a course can
    have and far beyond, random arguments of every size (fdlibm's large-argument reduction too), and the hypot of
    toSummit, all at tol 0."""
    r = rand(4242)
    seeds = list(range(-5000, 60000)) + [int((r() - .5) * 2e9) for _ in range(4000)]
    xs = [(r() - .5) * 10 ** (r() * 7) for _ in range(30000)] + [(r() - .5) * 10 ** (r() * 300) for _ in range(15000)]
    xs += [n * math.pi / 2 + e for n in range(-40, 41) for e in (0, 1e-12, -1e-9)] + [0.0, 5e-324, 1e-8, 0.7853981633974483, 2.356194490192345,
                                                                                         823549.6, 823550, 1e22, 1.7976931348623157e308]
    ps = [[(r() - .5) * 400, (r() - .5) * 600] for _ in range(30000)] + [[3, 4], [0, 0], [1e-300, 1e-300], [1e300, 1e300], [-0.0, 2]]
    js = run_js("""const h = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
      out({hash: input.seeds.map(s => h(s * .317, 4.1)), sin: input.xs.map(Math.sin), hyp: input.ps.map(([a, b]) => Math.hypot(a, b))});""",
                {'seeds': seeds, 'xs': xs, 'ps': ps})
    same(js['hash'], [v._hash(s * .317, 4.1) for s in seeds], tol=0, path='hash')
    same(js['sin'], [v.js_sin(x) for x in xs], tol=0, path='sin')
    same(js['hyp'], [v._js_hypot(a, b) for a, b in ps], tol=0, path='hypot')
    # Without the port these would differ (so the check has teeth): math.sin and math.hypot do, here.
    assert sum(j != math.sin(x) for j, x in zip(js['sin'], xs)) > 100 and sum(j != math.hypot(*p) for j, p in zip(js['hyp'], ps)) > 1000
    assert v.js_sin(float('inf')) != v.js_sin(float('inf')) and v._js_hypot(float('inf'), float('nan')) == math.inf


# ---------------------------------------------------------------- JS numbers and types at the edges

def check_math_round():
    """Math.round on the doubles where floor(x + .5) is wrong: just under a half, odd numbers past 2^52, -0."""
    r = rand(5353)
    xs = [0.49999999999999994, -0.49999999999999994, 0.5, -0.5, 1.5, 2.5, -2.5, -1.4999, -0.3, 0.0, -0.0, 5e-324, -5e-324, 1e300, -1e300,
          2 ** 52 + 1, 2 ** 52 + 3, 2 ** 53 - 1, -(2 ** 52 + 1), 2 ** 53, 4503599627370495.5, -4503599627370495.5, 6524179276311521, 1.7976931348623157e308]
    xs += [(r() - .5) * 10 ** int(r() * 20) for _ in range(600)] + [float(2 ** 52 + int(r() * 2 ** 52)) for _ in range(300)]
    xs += [int(r() * 1000) + .5 for _ in range(100)] + [-(int(r() * 1000) + .5) for _ in range(100)]
    js = run_js("out(input.map(Math.round))", xs)
    same(js, [v._js_round(x) for x in xs], tol=0)
    assert v._js_round(-0.3) == 0 and math.copysign(1, v._js_round(-0.3)) < 0          # -0, which JSON can't show


def check_pass_big_numbers():
    """Stored passes whose numbers only a double rounds (2^53 and up), Math.round of the metres, and peak ids that are not
    strings (a property key is the id's String(), and own keys list index-like ones first)."""
    big = [
        ('{"issued":1,"rides":{},"climbed":0.49999999999999994}', ['vento'], [['scan', 'vento', 'chair', 1e-9]]),
        ('{"issued":1,"rides":{},"climbed":4503599627370497}', ['vento'], [['scan', 'vento', 'chair', 1]] * 2),
        ('{"issued":1,"rides":{},"climbed":9007199254740993}', ['vento'], [['scan', 'vento', 'chair', 1]] * 3),
        ('{"issued":1,"rides":{"vento":{"chair":9007199254740992}},"climbed":0}', ['vento'], [['scan', 'vento', 'chair', 10]] * 3),
        ('{"issued":1,"rides":{"vento":{"chair":9007199254740990}},"climbed":0}', ['vento'], [['scan', 'vento', 'chair', 10]] * 4),
        ('{"issued":1,"rides":{"vento":{"chair":9007199254740991},"arolla":{"tbar":9007199254740991}},"climbed":0}', ['vento', 'arolla'],
         [['scan', 'arolla', 'tbar', 10], ['scan', 'vento', 'button', 10]]),
        ('{"issued":1,"rides":{"vento":{"chair":1e300,"tbar":1}},"climbed":0}', ['vento'], [['scan', 'vento', 'tbar', 10]]),
        ('{"issued":12345678901234567890,"rides":{},"climbed":0}', ['vento'], [['scan', 'vento', 'chair', 10]]),
        ('{"issued":9007199254740993,"rides":{},"climbed":0,"clean":9007199254740992}', ['vento'], [['clean'], ['clean'], ['scan', 'vento', 'gondola', 1]]),
        ('{"issued":1,"rides":{"5":{"chair":2},"10":{"tbar":1},"2":{"button":3},"null":{"gondola":1},"1.5":{"chair":1},"true":{"chair":4}},"climbed":0}',
         [5, 'b', '10', 2.0, None, 1.5, True, 'a', 'z'],
         [['scan', 5.0, 'chair', 1], ['scan', '5', 'chair', 1], ['scan', 'z', 'tbar', 1], ['scan', True, 'chair', 1], ['scan', 1, 'chair', 1],
          ['scan', None, 'button', 1], ['scan', 'a', 'gondola', 1], ['scan', 2, 'tbar', 1], ['scan', 'b', 'chair', 1]]),
    ]
    scs = [{'raw': raw, 'peaks': [{'id': i} for i in ids], 'nows': [1766160000000], 'ops': ops} for raw, ids, ops in big]
    scs.append({'raw': None, 'peaks': [{'id': 'vento'}], 'nows': [5], 'ops': [['scan', 'vento', 'chair', 0.49999999999999994]]})
    scs.append({'raw': None, 'peaks': [{'id': i} for i in ('z', '7', 'a', '3', '03', '4294967295', '4294967294')], 'nows': [5],
                'ops': [['scan', i, 'chair', 1] for i in ('z', '7', 'a', '3', '03', '4294967295', '4294967294')]})
    js = run_js(PASS_JS, scs)
    for i, (sc, jt) in enumerate(zip(scs, js)):
        pt = run_pass_py(sc)
        assert len(jt) == len(pt)
        for j, (a, b) in enumerate(zip(jt, pt)): same(a, b, tol=0, path=f'big[{i}] raw={sc["raw"]!r} step {j}')


def check_pass_odd_ids():
    """Ids and strings JS reads differently from Python. Digits are ASCII digits only: '٣' (Arabic-Indic three), '３'
    (full-width) and '²' are not array indices (so not listed first among own keys) and Number() of them is NaN.
    And an id naming what every object inherits ('toString', 'constructor', ...; an array's 'length' or 'map')
    finds that member through v.rides[id] / s.rides[id], so a saved pass with it fails to load and a fresh pass
    lists it as ridden with `here` NaN."""
    def sc(raw, ids, ops=None):
        return {'raw': raw, 'peaks': [{'id': i} for i in ids], 'nows': [5], 'ops': ops if ops is not None else [['scan', i, 'chair', 1] for i in ids] + [['clean']]}
    scs = [sc(None, ['²', 'vento']), sc(None, ['٣', '3', 'a']), sc(None, ['３', '١٢', '12', 'z', '0']),
           sc('{"issued":1,"rides":{"٣":{"chair":2},"3":{"tbar":1},"²":{"button":4}},"climbed":0}', ['٣', '3', '²']),
           sc('{"issued":1,"rides":[{"chair":2},{"tbar":1}],"climbed":0}', [0, '1', 'vento'], [['scan', 0, 'chair', 1], ['scan', 'vento', 'tbar', 1]]),
           sc('{"issued":1,"rides":[{"chair":2},{"tbar":1}],"climbed":0}', ['٠', '01', '2']),
           sc('{"issued":1,"rides":[{"chair":2}],"climbed":0}', ['length']), sc('{"issued":1,"rides":[{"chair":2}],"climbed":0}', ['map', '0']),
           sc('{"issued":1,"rides":{},"climbed":0}', ['toString']), sc('{"issued":1,"rides":{"vento":{"chair":3}},"climbed":0}', ['vento', 'hasOwnProperty']),
           sc('{"issued":1,"rides":{"constructor":{"chair":3},"valueOf":{"gondola":1}},"climbed":0}', ['constructor', 'valueOf', 'vento']),
           sc('{"issued":1,"rides":{"vento":{"chair":3}},"climbed":0}', ['vento', 'length', 'map']),
           sc(None, ['constructor', 'vento', 'toString', 'isPrototypeOf', '__lookupGetter__', 'toLocaleString', 'length']),
           sc(None, ['valueOf'], [['scan', 'valueOf', k, 10] for k in v.liftNames] * 3)]
    js = run_js(PASS_JS, scs)
    for i, (c, jt) in enumerate(zip(scs, js)):
        pt = run_pass_py(c)
        assert len(jt) == len(pt)
        for j, (a, b) in enumerate(zip(jt, pt)): same(a, b, tol=0, path=f'odd ids {[p["id"] for p in c["peaks"]]} raw={c["raw"]} step {j}')
    assert js[12][0][0]['resorts'] == ['constructor', 'toString', 'isPrototypeOf', '__lookupGetter__', 'toLocaleString'] and not js[8][0][0]['saved']
    # Number() of strings: seeds, mountains, and the names every object and array inherits, as node lists them.
    strs = ['٣', '３', '²', '١٢', '3', ' 3 ', '0x1F', '0x١', '1e٣', '.5', '5.', '+.5e-3', '-0', '1_0', '\u00a07\u3000', '0b2', 'Infinity', '-Infinity', '+inf']
    js = run_js("""const {createBoarding} = await src('boarding'), {dragKind} = await src('lifts');
      out({num: input.map(t => { const n = Number(t); return Number.isNaN(n) ? 'NaN' : n; }), x: input.map(t => createBoarding({kind: 'gondola', seed: t}).x),
        drag: input.map(t => dragKind({mountain: t})), keys: Object.keys(Object.fromEntries(input.map((t, i) => [t, i]))),
        obj: Object.getOwnPropertyNames(Object.prototype), arr: Object.getOwnPropertyNames(Array.prototype),
        kinds: ['toString', 'constructor', '__proto__', 'valueOf', 'sofa', 'chair'].map(kind => { try { return createBoarding({kind}).kind; } catch (e) { return e.name; } })});""", strs)
    same(js['num'], ['NaN' if x != x else x for x in map(v._js_number, strs)], tol=0, path='Number()')
    same(js['x'], [v.create_boarding(kind='gondola', seed=t)['x'] for t in strs], tol=0, path='seed')
    same(js['drag'], [v.drag_kind({'mountain': t}) for t in strs], tol=0, path='dragKind')
    same(js['keys'], v._own_keys({t: i for i, t in enumerate(strs)}), tol=0, path='own keys')
    assert set(js['obj']) == v._OBJECT_MEMBERS | {'__proto__'} and set(js['arr']) | set(js['obj']) - {'__proto__'} == v._ARRAY_MEMBERS, \
        (set(js['obj']) ^ (v._OBJECT_MEMBERS | {'__proto__'}), (set(js['arr']) | set(js['obj']) - {'__proto__'}) ^ v._ARRAY_MEMBERS)
    def kind_of(kind):
        try: return v.create_boarding(kind=kind)['kind']
        except TypeError: return 'TypeError'
    same(js['kinds'], [kind_of(k) for k in ['toString', 'constructor', '__proto__', 'valueOf', 'sofa', 'chair']], tol=0, path='createBoarding kind')


def check_pass_clock_types():
    """now() giving null, a boolean or a string: Math.floor turns them into numbers, null into 0 (so issued is 1)."""
    clocks = [None, '', ' 42.9 ', True, False, '0x10', '1e3', 'abc', '-7']
    js = run_js("""const {createPass} = await src('lifts');
      out(input.map(t => { const m = new Map();
        const p = createPass({getItem: k => m.get(k) ?? null, setItem: (k, x) => m.set(k, x)}, [{id: 'vento'}], 'k', () => t);
        return [p.scan('vento', 'chair', 10), p.view(), [...m], p.scan('vento', 'tbar', 5), p.view(), [...m]]; }))""", clocks)
    for t, jt in zip(clocks, js):
        d = {}
        p = v.create_pass(d, [{'id': 'vento'}], 'k', lambda: t)
        same(jt, [p.scan('vento', 'chair', 10), p.view(), [list(x) for x in d.items()], p.scan('vento', 'tbar', 5), p.view(), [list(x) for x in d.items()]],
             tol=0, path=f'now() -> {t!r}')


def _dec(x):
    """{'$': 'NaN'} and friends stand for numbers JSON can't carry; {'$': 'undef'} for a missing property."""
    return float(x['$'].replace('Infinity', 'inf')) if isinstance(x, dict) and '$' in x else x


DEC_JS = "const dec = x => x && typeof x === 'object' && '$' in x ? (x.$ === 'undef' ? undefined : Number(x.$)) : x;\n"


def check_lift_for_types():
    """dragKind's `%` truthiness (NaN % 2 is falsy) and liftFor's === (route false or '0' is not 0) on odd values."""
    U, NAN = {'$': 'undef'}, {'$': 'NaN'}
    mountains = [NAN, {'$': 'Infinity'}, {'$': '-Infinity'}, None, '3', '2', ' 5 ', '', 'x', True, False, U, 3, -3, 2.5, -0.0]
    routes = [False, True, '0', '4', '3', '2', None, 0, -0.0, 4.0, 1, 3, 2, 2.0, NAN, U]
    summits = [3000, '3000', '2999', None, U, NAN, True, 3000.5]
    cases = [(m, r, s) for m in mountains for r in routes for s in summits]
    js = run_js(DEC_JS + """const {liftFor, dragKind} = await src('lifts');
      out(input.map(([m, r, s]) => { const c = {m: {}};
        if (dec(m) !== undefined || m === null) c.mountain = dec(m); if (dec(r) !== undefined || r === null) c.route = dec(r);
        if (dec(s) !== undefined || s === null) c.m.summit = dec(s);
        return [liftFor(c), dragKind(c)]; }))""", cases)
    def mk(m, r, s):
        c = {'m': {}}
        if m != U: c['mountain'] = _dec(m)
        if r != U: c['route'] = _dec(r)
        if s != U: c['m']['summit'] = _dec(s)
        return c
    same(js, [[v.lift_for(mk(*c)), v.drag_kind(mk(*c))] for c in cases], tol=0)


def check_boarding_seed_types():
    """Seeds that are not numbers: Math.floor(seed)||1 turns '' and null into 1, '7' into 7, junk into NaN (so 1)."""
    seeds = ['', '7', ' 3 ', '0x10', 'abc', '2.9', None, True, False, '-5', '1e3', '0b11', '-0x10', '1_0', 'Infinity', 'inf']
    cases = [(k, sd) for k in ('chair', 'gondola', 'tbar') for sd in seeds]
    js = run_js("""const {createBoarding} = await src('boarding');
      const snap = b => { const o = {}; for (const k in b) { const x = b[k]; if (typeof x !== 'function') o[k] = x; } return o; };
      out(input.map(([kind, seed]) => { const b = createBoarding({kind, seed}); const s0 = snap(b);
        return [s0, b.force(), b.step(1 / 60), snap(b)]; }))""", cases)
    for (kind, sd), jt in zip(cases, js):
        b = v.create_boarding(kind=kind, seed=sd)
        s0 = v.snapshot(b)
        same(jt, [s0, b['force'](), b['step'](1 / 60), v.snapshot(b)], path=f'{kind} seed={sd!r}')


def check_liftie_words():
    """The liftie's `lines` and `one()` are not exported: take them straight from boarding.js's source."""
    from vento_jsref import js_src
    text = (js_src() / 'boarding.js').read_text()
    words = text[text.index('const lines='):text.index('export const grades')]
    one = text[text.index('const one='):text.index('const lines=')]
    js = run_js(one + words + "\nout({lines, one: ['gondola', 'chair', 'tbar', 'button', 'x'].map(one)})")
    same(js, {'lines': v.lines, 'one': [v._one(k) for k in ['gondola', 'chair', 'tbar', 'button', 'x']]}, tol=0)
    assert list(js['lines']) == list(v.lines) and all(list(js['lines'][k]) == list(v.lines[k]) for k in js['lines'])


if __name__ == '__main__':
    main([check_tables, check_lift_for, check_pass, check_pass_dict_storage, check_boarding, check_boarding_outcomes, check_plan_helpers,
          check_math_round, check_pass_big_numbers, check_pass_odd_ids, check_pass_clock_types, check_js_sin_and_hypot, check_plan_cache,
          check_lift_for_types, check_boarding_seed_types, check_liftie_words, check_lift_plan_made_up, check_lift_plan_reach_band, check_lift_plan_more_modes, check_lift_plan_park_and_modes, check_lift_plan_runs_0_2, check_lift_plan_runs_3_5, check_lift_plan_runs_6_8])
