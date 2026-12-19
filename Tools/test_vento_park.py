"""Checks Tools/vento_park.py against the original JavaScript (AlpineWorld 2.10 src/park.js) run in node.
Run: python Tools/test_vento_park.py   (needs node; see vento_jsref.py for where the JavaScript comes from)

How the two sides meet. park.js takes a course built by trails.js makeCourse and calls tricks.js; neither is
ported, so the JavaScript is run with two module hooks registered from inside the script (node:module register):
  - park.js imported by trails.js or physics.js is a proxy that re-exports park.js and wraps layout(), mount(),
    ride(), hold(), height(), impact() and landed() so each call can be recorded;
  - tricks.js imported by park.js is a proxy that calls the real tricks.js and records what each call did to the
    rider (the fields it changed) and returned.
A recorded call holds the rider and input before, every course function it asked (center, direction, half,
heightAt, middle and the snow without the park, with their arguments and answers, in order), every tricks call,
emit and tumble, and the rider and input after. The Python side rebuilds the rider, answers the course functions
from the record in the same order (checking each argument), replays each tricks/tumble call's changes in the same
order (checking the order and the arguments the port passed), runs the port, and compares everything after with `same`.
Ports that pass tricks.js a wrong argument are replayed too and must fail (MUTANTS).
Layouts are compared for every park course (9 mountains x 7 routes) at several Studio tunings, with the lane
spacing forced both ways; geometry and the snow are compared on grids; the riding functions on grids of states,
in every call of full pilot rides through the real physics.js tick, on riders put on every feature and in the pipe
with random input under every trick-assist setting (and crashed part-way), on hand-placed riders for the branches
those don't reach (check_branches, where ports wrong in one line each must fail: SOURCE_MUTANTS), and in a park-only
driver where the Python rider evolves on its own for thousands of steps. hypot() is checked bit for bit against
Math.hypot, and each layout bit for bit but for its features' atan2 dir.
Run as a script, all the node runs start at once in the background (ahead()); the whole file takes under a minute.
"""
import sys, os, math, json, types; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from concurrent.futures import ThreadPoolExecutor
from vento_jsref import run_js, same, rand, main, Skip, has_three
import vento_park as v

# ---------------------------------------------------------------- node runs started ahead ---
# Node takes about half of this file's time. Run as a script, every check's one node run is started at once in the
# background (ahead()), so each check's Python compares while node works on the checks after it. A check gets its
# answer through js_run(), which is run_js() itself when nothing was started ahead (a check called on its own).
_AHEAD = {}          # (script, data as JSON) -> Future of run_js(script, data)
_capture = None      # while ahead() looks: the list the js_run() calls go to


class _Asked(Exception):
    """Raised by js_run() while ahead() is finding out what each check will ask node."""


def js_run(script, data=None):
    """run_js(script, data), or the answer ahead() already started for the same script and data."""
    if _capture is not None: _capture.append((script, data)); raise _Asked
    fut = _AHEAD.pop((script, json.dumps(data)), None)
    return fut.result() if fut is not None else run_js(script, data)


def ahead(checks):
    """Starts the node run of each check, in order, a few at a time. Each check is called once with js_run() recording
    its arguments and stopping it there: every check's first act is its one js_run() call."""
    global _capture
    asked = []
    for f in checks:
        _capture = []
        try: f()
        except _Asked: asked += _capture
        except Exception: pass          # it fails again, and is reported, when main() runs it
        finally: _capture = None
    pool = ThreadPoolExecutor(max(1, min(3, (os.cpu_count() or 2) - 1)))
    for script, data in asked: _AHEAD[(script, json.dumps(data))] = pool.submit(run_js, script, data)
    pool.shutdown(wait=False)

# ---------------------------------------------------------------- the JavaScript side's recorder ---
HARNESS = r"""
const {register} = await import('node:module');
const PROXY = `
import * as real from './park.js';
export * from './park.js';
const R = globalThis.__parkRec;
export function layout(c, natural, opts) { return R.layout(real.layout, c, natural, opts) }
export function mount(r, c, u, emit, tumble, dt) { return R.wrap('mount', real.mount, [r, c, u, emit, tumble, dt]) }
export function ride(r, c, u, dt, emit, o, tumble) { return R.wrap('ride', real.ride, [r, c, u, dt, emit, o, tumble]) }
export function hold(r, c) { return R.wrap('hold', real.hold, [r, c]) }
export function height(r, c) { return R.wrap('height', real.height, [r, c]) }
export function impact(r, c) { return R.wrap('impact', real.impact, [r, c]) }
export function landed(r, c, fell) { return R.wrap('landed', real.landed, [r, c, fell]) }
`;
const TRICKS = `
import * as real from './tricks.js';
export * from './tricks.js';
const R = globalThis.__parkRec;
export function arrival(r) { return R.trick('arrival', real.arrival, [r]) }
export function land(r, c, board) { return R.trick('land', real.land, [r, c, board]) }
export function takeoff(r) { return R.trick('takeoff', real.takeoff, [r]) }
export function presses(r, u) { return R.trick('presses', real.presses, [r, u]) }
export function grind(r, c, f, g, how, fell) { return R.trick('grind', real.grind, [r, c, f, g, how, fell]) }
`;
const HOOK = `
const PROXY = ${JSON.stringify(PROXY)}, TRICKS = ${JSON.stringify(TRICKS)};
export async function resolve(spec, ctx, next) {
  const from = ctx.parentURL || '';
  if (spec === './park.js' && (from.endsWith('/physics.js') || from.endsWith('/trails.js')))
    return {url: new URL('park.js?vento-proxy', from).href, shortCircuit: true};
  if (spec === './tricks.js' && from.endsWith('/park.js'))
    return {url: new URL('tricks.js?vento-proxy', from).href, shortCircuit: true};
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url.endsWith('/park.js?vento-proxy')) return {format: 'module', source: PROXY, shortCircuit: true};
  if (url.endsWith('/tricks.js?vento-proxy')) return {format: 'module', source: TRICKS, shortCircuit: true};
  return next(url, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(HOOK));

const snap = v => { const o = __clean(v); if (o && typeof o === 'object' && !Array.isArray(o)) delete o.trace; return o };
// A quick copy of a rider as it is now (its ghost trace left out), cleaned for JSON only if the call is kept.
const clone = r => { const {trace, ...rest} = r; return structuredClone(rest) };
const str = v => JSON.stringify(__clean(v));
// What changed in a rider: {set: {field: value after}, del: [fields gone]}.
const diff = (a, b) => { const set = {}, del = [];
  for (const k in b) { if (k === 'trace') continue; const x = a[k], y = b[k];
    if (x === y || (typeof x !== 'object' && typeof y !== 'object' && Number.isNaN(x) && Number.isNaN(y))) continue;
    if (typeof x === 'object' && typeof y === 'object' && x && y && str(x) === str(y)) continue;
    set[k] = __clean(y) }
  for (const k in a) if (!(k in b)) del.push(k);
  return {set, del} };
const summary = v => v && typeof v === 'object' && 'fi' in v && 'kind' in v ? {fi: v.fi} : v === undefined ? null : __clean(v);
const COURSE = ['center', 'direction', 'half', 'heightAt', 'middle'];
const R = globalThis.__parkRec = {
  on: false, cur: null, depth: 0, calls: [], layouts: [], keepAll: false, count: {}, every: {},
  course(c) {
    return new Proxy(c, {get(t, k) {
      const f = Reflect.get(t, k);
      if (typeof f !== 'function' || !COURSE.includes(k)) return f;
      return (...a) => { const y = f.apply(t, a); if (R.cur && !R.depth) R.cur.course.push([k, a, y]); return y };
    }});
  },
  layout(fn, c, natural, opts) {
    if (!R.on) return fn(c, natural, opts);
    // Pure functions of exact arguments: kept as tables (argument -> answer), each asked once.
    const tables = {center: new Map(), half: new Map(), middle: new Map(), natural: new Map()};
    const rec = (k, f) => (...a) => { const key = a.join(','), t = tables[k]; if (t.has(key)) return t.get(key)[a.length]; const y = f(...a); t.set(key, [...a, y]); return y };
    const cc = {...c, center: rec('center', c.center), half: rec('half', c.half), middle: rec('middle', c.middle)};
    const P = fn(cc, rec('natural', natural), opts);
    const calls = Object.fromEntries(Object.entries(tables).map(([k, t]) => [k, [...t.values()]]));
    R.layouts.push({c: {seed: c.seed, length: c.length, tuning: c.tuning, kicker: c.kicker && {d: c.kicker.d, from: c.kicker.from}}, opts: opts || null, calls, P,
      fns: {center: c.center, half: c.half, middle: c.middle, natural}});
    return P;
  },
  // A park call: recorded with what it read and did.
  wrap(name, fn, args) {
    if (!R.on || R.cur) return fn(...args);
    const at = {mount: [0, 1, 2, 3, 4], ride: [0, 1, 2, 4, 6], pilot: [1, 0, 3]}[name] || [0, 1];
    const r = args[at[0]], u = name === 'pilot' ? args[3] : args[2];
    const r0 = clone(r), rec = {fn: name, u0: name === 'mount' || name === 'ride' || name === 'pilot' ? snap(u) : null, course: [], tricks: [], emits: [], tumbles: []};
    const a = args.slice();
    a[name === 'pilot' ? 0 : 1] = R.course(args[name === 'pilot' ? 0 : 1]);
    if (name === 'mount') { const e = args[3], t = args[4]; a[3] = R.emit(e); a[4] = R.tumble(t, e) }
    if (name === 'ride') { const e = args[4], t = args[6]; a[4] = R.emit(e); a[6] = R.tumble(t, e) }
    if (name === 'mount') rec.dt = args[5]; if (name === 'ride') { rec.dt = args[3]; rec.o = args[5] ?? null }
    if (name === 'landed') rec.fell = args[2]; if (name === 'pilot') rec.line = args[2];
    R.cur = rec;
    let ret;
    try { ret = fn(...a) } finally { R.cur = null }
    rec.ret = ret === undefined ? null : name === 'pilot' ? null : __clean(ret);
    const n = R.count[name] = (R.count[name] || 0) + 1;
    const moved = rec.tricks.some(t => t[0] !== 'presses') || rec.emits.length || rec.tumbles.length || ['grind', 'pipe', 'pipeAir', 'contact', 'crash'].some(k => !r0[k] !== !r[k]) || (name === 'mount' && ret);
    if (R.keepAll || moved || n % (R.every[name] || 1) === 0) {
      rec.r0 = snap(r0); rec.r1 = diff(r0, r);
      if (rec.u0) rec.u1 = snap(u);
      R.calls.push(rec);
    }
    return ret;
  },
  emit(e) { return (name, value) => { if (R.cur && !R.depth) R.cur.emits.push([name, summary(value)]); return e(name, value) } },
  tumble(t, e) { return (r, side, emit, how) => {
    if (!R.cur || R.depth) return t(r, side, emit, how);
    const before = clone(r); R.depth++;
    try { t(r, side, e, how) } finally { R.depth-- }
    R.cur.tumbles.push([side, __clean(how), diff(before, r)]);
  } },
  // A tricks call: what it did to the rider, what it returned, and the arguments park.js passed it besides the rider and
  // the course (land: board; presses: the input; grind: the feature's index, the grind, how, and fell as a bool, since
  // park.js passes false, undefined, true or r.crash there and tricks.js only tests it for truth).
  trick(name, fn, args) {
    if (!R.cur || R.depth) return fn(...args);
    const r = args[0], before = clone(r);
    const x = name === 'land' ? [args[2]] : name === 'presses' ? [snap(args[1])] : name === 'grind' ? [args[2].fi, snap(args[3]), args[4], !!args[5]] : [];
    R.depth++;
    let ret;
    try { ret = fn(...args) } finally { R.depth-- }
    R.cur.tricks.push([name, diff(before, r), ret === undefined ? null : __clean(ret), x]);
    return ret;
  }
};
const T = await src('trails'), park = await src('park'), physics = await src('physics');
const pilotRec = (c, r, line, u) => R.wrap('pilot', park.pilot, [c, r, line, u]);
"""

STEP = 1 / 120


# ---------------------------------------------------------------- the Python side's replay ---
def close(a, b):
    """A course-function argument the Python asked against the JS's: to the same 1e-9 as `same` (the arguments are
    rider positions; any drift would show in the rider first)."""
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool):
        return abs(a - b) <= 1e-9 * max(1.0, abs(a))
    return a == b


class Replay:
    """Answers course functions, tricks calls and tumbles from a JavaScript record, in its order."""
    def __init__(self, calls=(), tricks=(), tumbles=(), where=''):
        self.calls, self.ci = list(calls), 0
        self.tricks_log, self.ti = list(tricks), 0
        self.tumbles, self.ui = list(tumbles), 0
        self.emits, self.where = [], where

    def fn(self, name):
        def f(*a):
            assert self.ci < len(self.calls), f'{self.where}: Python asked {name}{a} after the {len(self.calls)} calls the JS made'
            k, args, y = self.calls[self.ci]
            assert k == name and len(args) == len(a) and all(close(p, q) for p, q in zip(args, a)), \
                f'{self.where}: call {self.ci}: js {k}{tuple(args)} != py {name}{a}'
            self.ci += 1
            return y
        return f

    def course(self, P, mode='park'):
        self.c = {'layout': P, 'mode': mode, **{k: self.fn(k) for k in ('center', 'direction', 'half', 'heightAt', 'middle')}}
        return self.c

    def trick(self, name):
        def f(r, *a):
            assert self.ti < len(self.tricks_log), f'{self.where}: Python called tricks.{name} after the {len(self.tricks_log)} the JS made'
            k, d, ret, x = self.tricks_log[self.ti]
            where = f'{self.where}: tricks call {self.ti} {name}'
            assert k == name, f'{self.where}: tricks call {self.ti}: js {k} != py {name}'
            # The arguments park passed, checked against the JS's (the same course; the rest as recorded).
            if name in ('land', 'grind'): assert a[0] is self.c, f'{where}: not passed the course'
            if name == 'grind':
                fi = a[1]['fi']; assert a[1] is self.c['layout']['features'][fi], f'{where}: f is not feature {fi} of the layout'
                py = [fi, a[2], a[3], bool(a[4])]
            else: py = {'land': lambda: [a[1]], 'presses': lambda: [a[0]]}.get(name, lambda: list(a))()
            same(x, py, path=where + ' arguments')
            self.ti += 1
            apply(r, d)
            return ret
        return f

    def tricks(self):
        return {**v.TRICKS, **{k: self.trick(k) for k in ('arrival', 'land', 'takeoff', 'presses', 'grind')}}

    def emit(self, name, value=None):
        self.emits.append([name, {'fi': value['fi']} if isinstance(value, dict) and 'fi' in value and 'kind' in value else value])

    def tumble(self, r, side, emit, how=None):
        assert self.ui < len(self.tumbles), f'{self.where}: Python tumbled more than the JS'
        s, h, d = self.tumbles[self.ui]
        same([s, h], [side, how], path=self.where + ' tumble')
        self.ui += 1
        apply(r, d)

    def done(self):
        assert self.ci == len(self.calls), f'{self.where}: the JS made {len(self.calls)} course calls, Python {self.ci}'
        assert self.ti == len(self.tricks_log), f'{self.where}: the JS made {len(self.tricks_log)} tricks calls, Python {self.ti}'
        assert self.ui == len(self.tumbles), f'{self.where}: the JS tumbled {len(self.tumbles)} times, Python {self.ui}'


def jcopy(x):
    """A deep copy of JSON data (dicts, lists, numbers, strings), quicker than copy.deepcopy."""
    if isinstance(x, dict): return {k: jcopy(y) for k, y in x.items()}
    if isinstance(x, list): return [jcopy(y) for y in x]
    return x


def apply(r, d):
    for k, x in d['set'].items(): r[k] = jcopy(x)
    for k in d['del']: r.pop(k, None)


def after(r0, d):
    r = jcopy(r0); apply(r, d); return r


def table(rows, name, where):
    """A course function the JS layout asked, answered from its table (argument(s) -> answer); the arguments must be
    the same doubles (the layout reaches them by plain arithmetic, so they are)."""
    t = {tuple(row[:-1]): row[-1] for row in rows}
    used = set()
    def f(*a):
        assert a in t, f'{where}: Python asked {name}{a}, which the JS layout never did'
        used.add(a)
        return t[a]
    f.unused = lambda: [k for k in t if k not in used]
    return f


def layout_of(rec, narrow=None):
    """The Python layout of a recorded JS layout call, its course functions answered from the record."""
    where = 'layout %s' % rec['c']
    fns = {k: table(rows, k, where) for k, rows in rec['calls'].items()}
    c = dict(rec['c'], center=fns['center'], half=fns['half'], middle=fns['middle'])
    P = v.layout(c, fns['natural'], **({} if narrow is None else {'narrow': narrow}))
    for k, f in fns.items(): assert not f.unused(), f'{where}: the JS asked {k}{f.unused()[0]}, Python never did'
    return P


def replay_call(rec, P, where, wrap=None):
    """Runs one recorded JS park call on the Python side and compares it. `wrap(tricks)`, if given, changes the tricks
    dict the port is handed (to check that the replay catches a port passing tricks.js the wrong arguments)."""
    rp = Replay(rec['course'], rec['tricks'], rec['tumbles'], where)
    c = rp.course(P)
    r = jcopy(rec['r0']); u = jcopy(rec['u0'])
    n = rec['fn']
    T = rp.tricks() if wrap is None else wrap(rp.tricks())
    if n == 'mount': ret = v.mount(r, c, u, rp.emit, rp.tumble, rec['dt'], tricks=T)
    elif n == 'ride': ret = v.ride(r, c, u, rec['dt'], rp.emit, rec.get('o'), rp.tumble, tricks=T)
    elif n == 'pilot': v.pilot(c, r, rec['line'], u); ret = None
    elif n == 'landed': ret = v.landed(r, c, rec['fell'])
    else: ret = getattr(v, n)(r, c)
    rp.done()
    same(rec['ret'], ret, path=where + ' returned')
    same(after(rec['r0'], rec['r1']), r, path=where + ' rider')
    if rec['u0'] is not None: same(rec['u1'], u, path=where + ' input')
    same(rec['emits'], rp.emits, path=where + ' emits')


# Ports that pass tricks.js a wrong argument (a rider, course and everything else as the JS's): each must fail the replay.
def _swap(name, change):
    def wrap(T):
        real = T[name]
        return {**T, name: lambda *a: real(*change(list(a)))}
    return wrap
def _set(a, i, x): a[i] = x; return a
MUTANTS = {
    'grind': [('how', _swap('grind', lambda a: _set(a, 4, 'end' if a[4] != 'end' else 'pop'))),
              ('fell', _swap('grind', lambda a: _set(a, 5, not a[5]))),
              ('feature', _swap('grind', lambda a: _set(a, 2, a[1]['layout']['features'][(a[2]['fi'] + 1) % len(a[1]['layout']['features'])]))),
              ('grind state', _swap('grind', lambda a: _set(a, 3, {**a[3], 'worst': a[3]['worst'] + .3}))),
              ('course', _swap('grind', lambda a: _set(a, 1, dict(a[1]))))],
    'land': [('board', _swap('land', lambda a: _set(a, 2, not a[2]))), ('course', _swap('land', lambda a: _set(a, 1, dict(a[1]))))],
    'presses': [('input', _swap('presses', lambda a: _set(a, 1, {**a[1], 'tuck': not a[1].get('tuck')})))],
}


def mutants_caught(recs, P, where):
    """For each tricks call kind in MUTANTS: the first recorded call that makes one, replayed with each wrong-argument
    port, must fail on the tricks call's arguments (the right port passes it: the check before this one)."""
    caught = 0
    for name, ms in MUTANTS.items():
        rec = next((rec for rec in recs if any(t[0] == name for t in rec['tricks'])), None)
        if rec is None: continue
        for what, wrap in ms:
            try: replay_call(rec, P, '%s mutant %s %s' % (where, name, what), wrap)
            except AssertionError as e:
                assert 'tricks call' in str(e) and name in str(e), (name, what, str(e)[:300])
                caught += 1
            else: raise AssertionError(f'{where}: a port passing tricks.{name} the wrong {what} replays clean')
    return caught


def courses(tunings):
    return [[m, rt, t] for t in tunings for m in range(9) for rt in range(7)]


# ---------------------------------------------------------------- checks ---
def check_constants():
    """park.js's tables and constants, and the tricks.js constants it reads: TRICKS holds exactly the values / grindValues
    park.js reads (found in its source), no fewer and no more, each the same as tricks.js's."""
    js = js_run(r"""
      const p = await src('park'), t = await src('tricks');
      const text = (await import('node:fs')).readFileSync(new URL('park.js', __src), 'utf8');
      const names = re => [...new Set([...text.matchAll(re)].map(m => m[1]))].sort();
      if (!/\bTV=tricks\.values\b/.test(text)) throw new Error('park.js no longer names tricks.values TV');
      out({lines: p.lines, kinds: p.kinds, jibs: p.jibs, pipeSize: p.pipeSize, entrance: p.entrance,
           firstFeature: p.firstFeature, laneGap: p.laneGap, pilotSpeed: p.pilotSpeed, tv: t.values, gv: t.grindValues,
           reads: {values: names(/(?:\bTV|tricks\.values)\.(\w+)/g), grindValues: names(/grindValues\.(\w+)/g)}})""")
    same(js['reads'], {'values': ['combo', 'comboMax'], 'grindValues': ['metre']}, path='what park.js reads of tricks.js')
    for table in ('values', 'grindValues'):
        assert sorted(v.TRICKS[table]) == js['reads'][table], (table, sorted(v.TRICKS[table]), js['reads'][table])
    same({'lines': js['lines'], 'kinds': js['kinds'], 'jibs': js['jibs'], 'pipeSize': js['pipeSize'], 'entrance': js['entrance'],
          'firstFeature': js['firstFeature'], 'laneGap': js['laneGap'], 'pilotSpeed': js['pilotSpeed'],
          'tv': {k: js['tv'][k] for k in js['reads']['values']}, 'gv': {k: js['gv'][k] for k in js['reads']['grindValues']}},
         {'lines': v.lines, 'kinds': v.kinds, 'jibs': v.jibs, 'pipeSize': v.pipeSize, 'entrance': v.entrance, 'firstFeature': v.firstFeature,
          'laneGap': v.laneGap, 'pilotSpeed': v.pilotSpeed, 'tv': v.TRICKS['values'], 'gv': v.TRICKS['grindValues']}, tol=0)
    for k in ('lines', 'kinds', 'jibs', 'pilotSpeed'):   # and nothing Python has that the JS hasn't
        same(v.__dict__[k], js[k], tol=0, path='py ' + k)


def check_random():
    seeds = [0, 1, 131, 362, -5, 2 ** 31 - 1, 1466 * 7919 + 4111, 905 + 6 * 123]
    js = js_run("""
      function random(seed){return ()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296}}
      out(input.map(s => { const g = random((s*7919+4111)|0); return Array.from({length: 50}, g) }))""", seeds)
    py = []
    for s in seeds: g = v.random(v._int32(s * 7919 + 4111)); py.append([g() for _ in range(50)])
    same(js, py, tol=0)


TUNINGS = [{}, {'jumps': 0}, {'jumps': 150, 'pitch': 125}, {'jumps': 50, 'pitch': 80, 'bends': 135}, {'bends': 55, 'jumps': 5}]


def check_layouts_every_course():
    """Every park course (9 mountains x 7 routes) at five Studio tunings: the whole park, item by item."""
    js = js_run(HARNESS + """
      R.on = true;
      for (const [m, r, t] of input) T.makeCourse(m, r, t, 'park');
      out(R.layouts.map(l => ({c: l.c, calls: l.calls, P: l.P})))""", courses(TUNINGS))
    assert len(js) == 9 * 7 * len(TUNINGS)
    thin = 0
    for rec in js:
        P = layout_of(rec)
        same(rec['P'], P, path='layout %s' % rec['c'])
        # And bit for bit (hypot as V8's: a feature's len / ex / ed one ulp off moved the sign of a rider's e across
        # it), all but each item's dir: atan2 is libm's in Python and fdlibm's in V8, which differ by an ulp at times.
        same(no_dir(rec['P']), P, tol=0, path='layout %s exactly' % rec['c'])
        thin += P['thin']
    assert sum(len(r['P']['features']) for r in js) > 1000


def no_dir(P):
    """A JS layout without its items' dir (`same` compares only the keys the JS side has)."""
    return {**P, 'items': [{k: x for k, x in it.items() if k != 'dir'} for it in P['items']],
            'features': [{k: x for k, x in f.items() if k != 'dir'} for f in P['features']]}


def check_hypot():
    """hypot() bit for bit against node's Math.hypot: the pairs a park asks (a feature's run across and down, 1 and a
    slope, the pipe's two speeds), signs, zeros, the very small and very large, NaN and Infinity."""
    js = js_run(r"""
      seed(77);
      const R = (a, b) => a + (b - a) * Math.random(), pairs = [];
      for (let i = 0; i < 6000; i++) pairs.push([R(-8, 8), R(3, 12)], [1, R(-.6, .6)], [R(0, 20), R(-20, 20)], [R(-1, 1) * 10 ** R(-300, 300), R(-1, 1) * 10 ** R(-300, 300)]);
      pairs.push([0, 0], [-0, 0], [3, 4], [-3, -4], [0, -7], [5e-324, 5e-324], [1e-310, 3e-310], [1e300, 1e300], [1.7e308, 1.7e308], [1, 1e-17],
                 [NaN, 1], [Infinity, NaN], [-Infinity, 2], [NaN, NaN], [0, NaN]);
      out(pairs.map(([a, b]) => [a, b, Math.hypot(a, b), Math.hypot(a)]))""")
    py = [[a, b, v.hypot(a, b), v.hypot(a)] for a, b, _, _ in js]
    same(js, py, tol=0, path='hypot')
    # (Python's own math.hypot differs from these on about a quarter of the first 4000 pairs.)
    check_hypot.cases = len(js)


def check_layouts_narrow_and_wide():
    """The lane spacing forced both ways (narrow: True / False) on every course."""
    js = js_run(HARNESS + """
      R.on = true;
      for (const [m, r, t] of input) T.makeCourse(m, r, t, 'park');
      const made = R.layouts.slice(); R.layouts.length = 0;
      made.forEach((l, i) => { for (const narrow of i % 5 === 2 ? [true, false] : i % 5 === 0 ? [true] : []) R.layout(park.layout, {...l.c, ...l.fns}, l.fns.natural, {narrow}) });
      out(R.layouts.map(l => ({c: l.c, opts: l.opts, calls: l.calls, P: l.P})))""", courses([{}, {'jumps': 0}]))
    n = 0
    for rec in js:
        P = layout_of(rec, narrow=rec['opts']['narrow'])
        same(rec['P'], P, path='layout %s narrow %s' % (rec['c'], rec['opts']['narrow']))
        n += 1
    assert n == 26 + 25 * 2, n
    check_layouts_narrow_and_wide.cases = n


def same_flat(js, py, tol=1e-9, path='$'):
    """`same` for long flat lists of numbers: a quick pass, and `same` on the first that differs (for its message)."""
    assert len(js) == len(py), f'{path}: js has {len(js)} items, py {len(py)}'
    for i, (a, b) in enumerate(zip(js, py)):
        if not (a == b or abs(a - b) <= tol * max(1.0, abs(a))): same(a, b, tol, f'{path}[{i}]')


def check_terrain_and_geometry():
    """P.terrain over grids down every park and around every item, and topAt / slopeAt / local on every feature,
    wall / across / arcOf and the pipe's base and depth, on every course (and the courses without kickers)."""
    js = js_run(HARNESS + """
      R.on = true;
      const res = [];
      for (const [m, rt, t] of input.courses) {
        const c = T.makeCourse(m, rt, t, 'park'), P = c.layout, l = R.layouts.at(-1), pipe = P.pipe;
        const dense = input.dense.some(([a, b]) => a === m && b === rt) && !t.jumps;
        // The snow: rows down the run [d, center, half, middle, [offsets], [height]]; the base snow y = middle + .01 u^2.
        const rows = [];
        const row = (d, us) => { const cx = c.center(d), w = c.half(d), fl = c.middle(d);
          rows.push([d, cx, w, fl, us, us.map(u => P.terrain(cx + u, d, u, Math.abs(u), w, fl, fl + .01 * u * u))]) };
        const grid = (a, b, step, lo, hi, du) => { for (let d = a; d <= b; d += step) { const us = []; for (let u = lo; u <= hi; u += du) us.push(u); row(d, us) } };
        grid(P.from - 3, P.to + 3, dense ? 3.1 : 7.7, -10, 10, dense ? 1.25 : 2.5);
        for (const it of P.items) {
          const mid = it.jib ? null : it.x;
          for (let d = it.from - 1.5; d <= it.to + 1.5; d += dense ? .45 : 3.3) {
            const at = mid ?? (it.d0 <= d ? it.oa + (it.ob - it.oa) * Math.min(1, (d - it.d0) / (it.d1 - it.d0)) : it.oa);
            row(d, (dense ? [-4.5, -3.3, -2.4, -2, -1.6, -1.2, -.95, -.6, -.2, 0, .3, .9, 1.1, 1.5, 1.9, 2.3, 3.2, 4.4] : [-2.1, -1, -.3, .4, 1.5]).map(e => at + e));
          }
        }
        grid(pipe.a - 4, pipe.b + 4, dense ? 1.3 : 4.1, -(pipe.edge + 6), pipe.edge + 6, dense ? .35 : 1.1);
        // Each jib feature's top line, slope and frame.
        const feats = P.features.map(f => { const ts = [], loc = [];
          for (let t = -.15; t <= 1.15; t += dense ? .0125 : .05) ts.push(t, park.topAt(f, t), park.slopeAt(f, t));
          if (dense || f.fi % 4 === 0) for (const t of [-1.2, -.2, 0, .3, .5, .9, 1, 1.4]) for (const e of [-1.5, -.3, 0, .2, 2]) {
            const x = f.xa + f.ex * t * f.len + f.ed * e, d = f.d0 + f.ed * t * f.len - f.ex * e, o = park.local(f, x, d); loc.push(x, d, o.q, o.e) }
          return {ts, loc} });
        const w = [], a = [], o = [];
        for (let s = -pipe.edge - 2; s <= pipe.edge + 2; s += .05) w.push(s, park.wall(pipe, s));
        for (let s = -pipe.S - 1; s <= pipe.S + 1; s += .07) { const q = park.across(pipe, s); a.push(s, q.u, q.y, q.th, q.side) }
        for (let u = -pipe.lip - 1; u <= pipe.lip + 1; u += .09) for (const y of [null, -pipe.H, -pipe.V - .1, -pipe.V, -.3, 0, .4]) o.push([u, y, park.arcOf(pipe, u, y ?? undefined)]);
        const depth = [];
        for (let d = pipe.a - 3; d <= pipe.b + 3; d += 1.9) depth.push(d, pipe.base(d), pipe.depth(d));
        res.push({c: l.c, calls: l.calls, rows, feats, wall: w, across: a, arcOf: o, depth});
      }
      out(res)""", {'courses': courses([{}]) + [[m, 2, {'jumps': 0}] for m in range(9)], 'dense': [[0, 0], [4, 2]]})
    nsnow = 0
    for rec in js:
        where = 'course %s' % rec['c']
        P = layout_of(rec)
        pipe = P['pipe']; terrain = P['terrain']
        jsv, pyv = [], []
        for d, cx, w, fl, us, ys in rec['rows']:
            jsv += ys; pyv += [terrain(cx + u, d, u, abs(u), w, fl, fl + .01 * u * u) for u in us]
        same_flat(jsv, pyv, path=where + ' terrain')
        nsnow += len(jsv)
        for f, fr in zip(P['features'], rec['feats']):
            ts = fr['ts']; py = []
            for i in range(0, len(ts), 3): py += [ts[i], v.topAt(f, ts[i]), v.slopeAt(f, ts[i])]
            same_flat(ts, py, path=where + ' feature %d top/slope' % f['fi'])
            lo = fr['loc']; py = []
            for i in range(0, len(lo), 4): o = v.local(f, lo[i], lo[i + 1]); py += [lo[i], lo[i + 1], o['q'], o['e']]
            same_flat(lo, py, path=where + ' feature %d local' % f['fi'])
        wl = rec['wall']; same_flat(wl, [z for i in range(0, len(wl), 2) for z in (wl[i], v.wall(pipe, wl[i]))], path=where + ' wall')
        ac = rec['across']; py = []
        for i in range(0, len(ac), 5): q = v.across(pipe, ac[i]); py += [ac[i], q['u'], q['y'], q['th'], q['side']]
        same_flat(ac, py, path=where + ' across')
        same(rec['arcOf'], [[u, y, v.arcOf(pipe, u, y)] for u, y, _ in rec['arcOf']], path=where + ' arcOf')
        dp = rec['depth']; same_flat(dp, [z for i in range(0, len(dp), 3) for z in (dp[i], pipe['base'](dp[i]), pipe['depth'](dp[i]))], path=where + ' pipe base/depth')
    assert nsnow > 200000, nsnow
    check_terrain_and_geometry.cases = nsnow


def check_lane_and_inpipe():
    """lane() for every line, narrow or not, and inPipe() across and along the pipe, on every course."""
    js = js_run(HARNESS + """
      R.on = true;
      const res = [];
      for (const [m, rt, t] of input) {
        const c = T.makeCourse(m, rt, t, 'park'), l = R.layouts.at(-1), P = c.layout, pipe = P.pipe;
        const lanes = [], inp = [];
        for (let d = 0; d <= c.length; d += 9.7) { const row = [d, c.half(d)]; for (let line = 0; line < 3; line++) for (const nar of [false, true]) row.push(park.lane(c, line, d, nar)); lanes.push(row) }
        for (let d = pipe.p0 - 3; d <= pipe.p1 + 3; d += d < pipe.p0 + 2 || d > pipe.p1 - 2 ? .25 : 4.3) {
          const cx = c.center(d), us = [];
          for (let u = -pipe.lip - .5; u <= pipe.lip + .5; u += .37) us.push(u);
          for (const u of [-pipe.lip + .05, -pipe.lip + .0499, pipe.lip - .05, pipe.lip - .0501]) us.push(u);
          inp.push([d, cx, us, us.map(u => park.inPipe(c, cx + u, d) ? 1 : 0).join('')]);
        }
        res.push({c: l.c, calls: l.calls, lanes, inp});
      }
      out(res)""", courses([{}]))
    n = 0
    for rec in js:
        jsv, pyv = [], []
        for row in rec['lanes']:
            d, h = row[0], row[1]; c = {'half': lambda dd: h}
            jsv += row[2:]; pyv += [v.lane(c, line, d, nar) for line in range(3) for nar in (False, True)]
        same_flat(jsv, pyv, path='lane %s' % rec['c'])
        P = layout_of(rec)
        for d, cx, us, bits in rec['inp']:
            c = {'layout': P, 'center': lambda dd: cx}
            same(bits, ''.join('1' if v.inPipe(c, cx + u, d) else '0' for u in us), path='inPipe %s d %s' % (rec['c'], d))
            n += len(us)
        n += len(jsv)
    same(False, v.inPipe({'layout': None}, 0, 0)); same(False, v.inPipe({}, 0, 0))
    check_lane_and_inpipe.cases = n


RIDES = [[0, 2, 1, False], [5, 2, 2, False], [3, 4, 0, True], [8, 0, 1, True], [1, 1, 2, False], [6, 3, 0, False], [4, 0, 2, True]]


def check_full_rides():
    """Every park call (and the pilot) of full rides down a line through the real physics.js tick: lines S, M and L, ski and
    board, from the top to the end of the big air. Each recorded call is replayed from the JS rider before it."""
    js = js_run(HARNESS + """
      const res = [];
      R.every = {mount: 23, ride: 3, pilot: 29, height: 11, hold: 2, impact: 1, landed: 1};
      for (const [m, rt, line, board] of input) {
        R.on = true; R.calls.length = 0; R.layouts.length = 0; R.count = {};
        const c = T.makeCourse(m, rt, {}, 'park'), l = R.layouts.at(-1), r = physics.spawn(c, board), u = {steer: 0};
        let steps = 0;
        for (; steps < 200000 && !r.ended; steps++) {
          pilotRec(c, r, line, u);
          physics.tick(r, c, u, physics.step, false, () => {}, {trickassist: true, gentle: true});
        }
        res.push({c: l.c, calls: l.calls, rec: R.calls.slice(), steps, count: R.count, points: r.points, ended: r.ended});
        R.on = false;
      }
      out(res)""", RIDES)
    total, kinds = 0, {}
    for (m, rt, line, board), ride in zip(RIDES, js):
        assert ride['ended'] and ride['points'] > 0, (m, rt, ride['steps'])
        P = layout_of(ride)
        for i, rec in enumerate(ride['rec']):
            replay_call(rec, P, 'ride %d-%d line %d %s call %d %s at d %.1f' % (m, rt, line, 'board' if board else 'ski', i, rec['fn'], rec['r0']['d']))
            kinds[rec['fn']] = kinds.get(rec['fn'], 0) + 1
            for t in rec['tricks']: kinds['tricks.' + t[0]] = kinds.get('tricks.' + t[0], 0) + 1
            for e in rec['emits']: kinds['emit ' + e[0]] = kinds.get('emit ' + e[0], 0) + 1
            kinds['tumble'] = kinds.get('tumble', 0) + len(rec['tumbles'])
        total += len(ride['rec'])
    for k in ('mount', 'ride', 'pilot', 'hold', 'height', 'impact', 'landed', 'tricks.takeoff', 'tricks.grind', 'tricks.presses', 'emit grind', 'emit style', 'emit air', 'emit land'):
        assert kinds.get(k), (k, kinds)
    check_full_rides.cases = total
    check_full_rides.kinds = kinds


def check_mount_grid():
    """mount() on a grid of riders around features: on the line or off it, turned, above or below the top, rolling on
    or coming down from the air with clean, sketchy and fallen tricks (real tricks.js grading), and into the side fast and slow."""
    js = js_run(HARNESS + """
      const res = [];
      R.keepAll = true;
      for (const [m, rt, board] of input) {
        R.on = true; R.calls.length = 0; R.layouts.length = 0;
        const c = T.makeCourse(m, rt, {}, 'park'), l = R.layouts.at(-1), P = c.layout;
        let k = 0;
        for (const f of P.features.filter((f, i) => i % 3 === 0)) for (const t of [-.05, -.02, .1, .45, .79, .85]) for (const e of [-f.w - .15, -f.lock + .02, -.1, 0, .2, f.lock + .05])
          for (const head of [0, .4, -.7]) for (const dy of [-.6, -.2, 0, .25, .5]) {
            k++;
            if (k % 3) continue;
            const r = physics.spawn(c, board), q = t * f.len;
            r.x = f.xa + f.ex * q + f.ed * e; r.d = f.d0 + f.ed * q - f.ex * e;
            r.yaw = f.dir + head; r.y = park.topAt(f, Math.max(0, t)) + dy; r.speed = [3, 6, 9, 14][k % 4]; r.time = 20 + k;
            const air = k % 7 > 2;
            r.contact = !air; r.vy = air ? [-3, -1, 0, .5][k % 4] : 0; r.air = air ? [.1, .5, 1.2][k % 3] : 0;
            r.spin = air ? [0, Math.PI, 2 * Math.PI, Math.PI / 2, .3][k % 5] : 0; r.flip = air ? [0, 0, Math.PI, 1][k % 4] : 0; r.axis = air ? k % 4 : 0;
            r.grab = air && k % 5 === 0 ? 1 : 0; r.switch = k % 6 === 0; r.collision = k % 9 === 0 ? .3 : 0;
            if (k % 11 === 0) { r.lastFeature = f.fi; r.lastAt = r.time - (k % 2 ? .5 : 2) }
            const u = {steer: [0, .7, -.8, .3][k % 4], tuck: k % 5 === 1, brake: k % 5 === 2, jump: false};
            park.mount && R.wrap('mount', park.mount, [r, c, u, () => {}, physics.tumble, physics.step]);
          }
        // Into the pipe from the deck, rolling, at angles and speeds.
        const pipe = P.pipe;
        for (const d of [pipe.p0 - .5, pipe.p0 + 1, (pipe.p0 + pipe.p1) / 2, pipe.p1 - .2]) for (const u0 of [-pipe.lip + .2, -pipe.F - 1, 0, 2, pipe.lip - .1]) for (const yaw of [-.5, 0, .3]) {
          const r = physics.spawn(c, board); r.d = d; r.x = c.center(d) + u0; r.y = c.heightAt(r.x, d); r.yaw = c.direction(d) + yaw; r.speed = 7 + Math.abs(u0);
          R.wrap('mount', park.mount, [r, c, {steer: 0}, () => {}, physics.tumble, physics.step]);
        }
        // Down, crashed, ended, already on a feature or outside the park: nothing.
        for (const why of ['down', 'crash', 'ended', 'grind', 'far']) {
          const f = P.features[0], r = physics.spawn(c, board); r.x = f.xa; r.d = f.d0 + .2; r.yaw = f.dir; r.y = park.topAt(f, 0); r.speed = 8;
          if (why === 'down') r.down = .5; if (why === 'crash') r.crash = {kind: 'x'}; if (why === 'ended') r.ended = true; if (why === 'grind') r.grind = {fi: 0}; if (why === 'far') r.d = P.linesEnd + 30;
          R.wrap('mount', park.mount, [r, c, {steer: 0}, () => {}, physics.tumble, physics.step]);
        }
        res.push({c: l.c, calls: l.calls, rec: R.calls.slice()});
      }
      R.keepAll = false;
      out(res)""", [[0, 1, False], [2, 4, True], [7, 3, False]])
    seen, total = {}, 0
    for course in js:
        P = layout_of(course)
        for i, rec in enumerate(course['rec']):
            replay_call(rec, P, 'mount %s #%d' % (course['c']['seed'], i))
            for e in rec['emits']: seen[e[0]] = seen.get(e[0], 0) + 1
            if rec['tumbles']: seen['tumble'] = seen.get('tumble', 0) + 1
            for t in rec['tricks']: seen[t[0] + ' ' + str(t[2])] = seen.get(t[0] + ' ' + str(t[2]), 0) + 1
            if rec['ret']: seen['on'] = seen.get('on', 0) + 1
        total += len(course['rec'])
        seen['mutants caught'] = seen.get('mutants caught', 0) + mutants_caught(course['rec'], P, 'mount %s' % course['c']['seed'])
    for k in ('grind', 'jib', 'land', 'tumble', 'arrival fall', 'arrival sketchy', 'arrival clean', 'on', 'mutants caught'):
        assert seen.get(k), (k, seen)
    check_mount_grid.cases = total


def check_ride_grid():
    """ride() on riders put on every feature and in the pipe, stepped with random input (steer, tuck, brake, jump) under
    every trick-assist setting the game passes (o undefined, null, {}, {trickassist: false}, {trickassist: true}), and
    crashed or knocked down part-way along a feature or the pipe (off it with a slip). The tricks.js calls' arguments
    are checked by the replay; a port passing them wrong must fail it."""
    js = js_run(HARNESS + """
      const res = [];
      R.keepAll = true;
      let s = 12345; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 };
      const os = [undefined, {trickassist: false}, {trickassist: true}, {}, null];
      for (const [m, rt, board] of input) {
        R.on = true; R.calls.length = 0; R.layouts.length = 0; R.count = {};
        const c = T.makeCourse(m, rt, {}, 'park'), l = R.layouts.at(-1), P = c.layout;
        for (const f of P.features) for (let rep = 0; rep < 3; rep++) {
          const r = physics.spawn(c, board), t = rnd() * .85, q = t * f.len;
          r.x = f.xa + f.ex * q; r.d = f.d0 + f.ed * q; r.y = park.topAt(f, t); r.yaw = f.dir; r.speed = 2 + rnd() * 14; r.time = 30; r.contact = false;
          r.grind = {fi: f.fi, q, t, off: (rnd() - .5) * .4, at: 29.5 + rnd(), armed: rnd() < .5, bal: (rnd() - .5) * 1.6, worst: rnd() * .5,
            slide: rnd() < .3 ? Math.PI / 2 : 0, press: [0, 1, -1][rep], switch: rnd() < .5, landed: rnd() < .5};
          const o = os[(f.fi * 3 + rep) % 5], hit = 20 + (f.fi * 7 + rep * 13) % 60;
          for (let k = 0; k < 240 && r.grind; k++) {
            const u = {steer: (rnd() - .5) * 2.4, tuck: rnd() < .3, brake: rnd() < .4, jump: rnd() < .01};
            if (k === hit && (f.fi + rep) % 4 === 1) r.crash = {kind: 'x'};
            if (k === hit && (f.fi + rep) % 4 === 2) r.down = .3;
            r.time += 1/120;
            R.wrap('ride', park.ride, [r, c, u, 1/120, () => {}, o, physics.tumble]);
          }
        }
        const pipe = P.pipe;
        for (let rep = 0; rep < 15; rep++) {
          const r = physics.spawn(c, board);
          r.d = pipe.p0 + rnd() * (pipe.p1 - pipe.p0 - 20); r.y = pipe.base(r.d) - 3; r.speed = 8; r.time = 40;
          r.pipe = {s: (rnd() - .5) * 2 * pipe.S * .95, vs: (rnd() - .5) * 20, va: 1 + rnd() * 15};
          r.wobble = rnd(); r.turn = rnd() - .5;
          const o = os[rep % 5];
          for (let k = 0; k < 300 && r.pipe; k++) {
            const u = {steer: (rnd() - .5) * 2.4, tuck: rnd() < .5, brake: rnd() < .3, jump: rnd() < .02};
            if (k === 150 && rep % 5 === 3) r.crash = {kind: 'x'};
            if (k === 150 && rep % 5 === 4) r.down = .2;
            r.time += 1/120;
            R.wrap('ride', park.ride, [r, c, u, 1/120, () => {}, o, physics.tumble]);
          }
        }
        res.push({c: l.c, calls: l.calls, rec: R.calls.slice()});
      }
      R.keepAll = false;
      out(res)""", [[0, 1, False], [7, 3, True]])
    seen, total = {}, 0
    def count(k): seen[k] = seen.get(k, 0) + 1
    for course in js:
        P = layout_of(course)
        for i, rec in enumerate(course['rec']):
            replay_call(rec, P, 'ride grid %s #%d' % (course['c']['seed'], i))
            r0, u0, o = rec['r0'], rec['u0'], rec['o']
            g = r0.get('grind')
            if g:
                count('grind o %s' % ('none' if o is None else o.get('trickassist', 'unset')))
                if u0.get('brake') and P['features'][g['fi']]['jib'] == 'rail': count('brake on a rail')
                if r0.get('crash'): count('crash on a feature')
                if (r0.get('down') or 0) > 0: count('down on a feature')
            elif r0.get('pipe'):
                count('pipe o %s' % ('none' if o is None else o.get('trickassist', 'unset')))
                if r0.get('crash') or (r0.get('down') or 0) > 0: count('crash in the pipe')
            for t in rec['tricks']:
                if t[0] == 'grind': count('grind ' + t[3][2])
        total += len(course['rec'])
        seen['mutants caught'] = seen.get('mutants caught', 0) + mutants_caught(course['rec'], P, 'ride grid %s' % course['c']['seed'])
    for k in ('grind o none', 'grind o False', 'grind o True', 'grind o unset', 'pipe o none', 'pipe o False', 'pipe o unset',
              'brake on a rail', 'crash on a feature', 'down on a feature', 'crash in the pipe', 'grind slip', 'grind end', 'grind pop'):
        assert seen.get(k), (k, seen)
    assert seen['mutants caught'] >= 2 * len(MUTANTS['grind'] + MUTANTS['presses']), seen
    check_ride_grid.cases = total
    check_ride_grid.seen = seen


def check_air_grid():
    """hold(), height(), impact() and landed() on a grid of riders over, beside and in the pipe, and off it."""
    js = js_run(HARNESS + """
      const res = [];
      R.keepAll = true;
      for (const [m, rt] of input) {
        R.on = true; R.calls.length = 0; R.layouts.length = 0;
        const c = T.makeCourse(m, rt, {}, 'park'), l = R.layouts.at(-1), pipe = c.layout.pipe;
        let k = 0;
        for (const d of [pipe.a + 3, pipe.d0 - .1, pipe.d0 + 5, pipe.p0 + .5, (pipe.p0 + pipe.p1) / 2, pipe.p1 - .3, pipe.p1 + 2, pipe.d1 + .5, pipe.b - 2, 300])
          for (const u0 of [-pipe.edge - .5, -pipe.lip - .1, -pipe.lip + .3, -pipe.F - 2, -1, 0, pipe.F + .5, pipe.lip - .2, pipe.lip + .04, pipe.edge + .2])
            for (const up of [-1, .2, 1.5, 4]) {
              k++;
              const r = physics.spawn(c, false); r.d = d; r.x = c.center(d) + u0; r.ground = c.heightAt(r.x, d); r.y = r.ground + up; r.jump = up;
              r.vy = [-9, -3, 0, 2][k % 4]; r.speed = [2, 8, 12][k % 3]; r.air = [0, .2, .45, 1][k % 4]; r.contact = false;
              if (k % 3) r.pipeAir = {side: u0 < 0 ? -1 : 1};
              if (k % 13 === 0) r.down = .4; if (k % 17 === 0) r.crash = {kind: 'x'}; r.switch = k % 2 === 0;
              R.wrap('hold', park.hold, [r, c]); R.wrap('height', park.height, [r, c]);
              if (r.pipeAir) R.wrap('impact', park.impact, [r, c]);
              R.wrap('landed', park.landed, [r, c, [-6, -2.5, 0][k % 3]]);
            }
        res.push({c: l.c, calls: l.calls, rec: R.calls.slice()});
      }
      R.keepAll = false;
      out(res)""", [[0, 0], [4, 4], [8, 2], [5, 6]])
    seen, total = {}, 0
    for course in js:
        P = layout_of(course)
        for i, rec in enumerate(course['rec']):
            replay_call(rec, P, 'air %s #%d %s' % (course['c']['seed'], i, rec['fn']))
            if rec['fn'] == 'landed' and 'pipe' in rec['r1']['set'] and rec['r1']['set']['pipe']: seen['into pipe'] = 1
        total += len(course['rec'])
    assert seen.get('into pipe')
    check_air_grid.cases = total


# Ports wrong in one line each, on branches only check_branches runs: each must fail its replay. (name, the tags of
# the calls that run the branch, the line as the port has it, the wrong line). The last is Python's own math.hypot.
SOURCE_MUTANTS = [
    ('pipe: held at the top of the wall coming back down', 'D', "        p['s'] = side_ * S\n", "        pass\n"),
    ('lock: a half-turn onto it rides switch', 'B', "math.fmod(jsround(r['spin'] / PI), 2)", "False"),
    ('mount: from the air only under .45', 'A', "dy < .45 and dy > -.5", "dy < .9 and dy > -.5"),
    ('lock: press from tuck and brake', 'C', "1 if u.get('tuck') else -1 if u.get('brake') else 0", "-1 if u.get('tuck') else 1 if u.get('brake') else 0"),
    ('bail: the side from e when the spin is whole half-turns', 'E', "or sign(o['e']) or 1\n", "or -sign(o['e']) or 1\n"),
    ('pilot: a crashed rider', 'F', "if r.get('crash'): out['steer'] = 1; return out", "if r.get('crash'): out['steer'] = -1; return out"),
    ('hypot: math.hypot', 'BE', "    return sqrt(s) * m\n", "    return math.hypot(*a)\n"),
]


def mutant(old, new):
    """vento_park with one piece of its source changed, as a fresh module."""
    src = open(v.__file__).read()
    assert src.count(old) == 1, ('not once in vento_park.py', old)
    m = types.ModuleType('vento_park_mutant'); m.__file__ = v.__file__
    exec(compile(src.replace(old, new), v.__file__, 'exec'), m.__dict__)
    return m


def check_branches():
    """Branches the rides and grids above don't reach, each run on both sides and compared call by call: mount from the
    air just under and over .45 above the top (A); onto it from the air with whole half-turns of spin, ridden switch
    or not (B); rolled on pressing with tuck, brake or both (C); a fall onto its very line (e 0 or near: its sign picks
    the side when the spin is whole half-turns) (E); in the pipe at and past the top of the vertical, going up and coming
    back down (D); the pilot of a crashed rider (F); pilot, hold, height and landed on courses with no park (G). Then
    SOURCE_MUTANTS: each wrong port must fail."""
    global v
    js = js_run(HARNESS + """
      const res = []; R.keepAll = true;
      for (const [m, rt, board] of input) {
        R.on = true; R.calls.length = 0; R.layouts.length = 0;
        const c = T.makeCourse(m, rt, {}, 'park'), l = R.layouts.at(-1), P = c.layout, pipe = P.pipe, tag = [];
        const W = (name, fn, args, t) => { tag.push(t); R.wrap(name, fn, args) };
        const put = (f, t, e) => { const r = physics.spawn(c, board), q = t * f.len; r.x = f.xa + f.ex * q + f.ed * e; r.d = f.d0 + f.ed * q - f.ex * e; r.yaw = f.dir; r.time = 50; return r };
        for (const f of P.features) {
          for (const dy of [.3, .44, .46, .6, 1.2]) for (const vy of [-4, 0, .29, .31, 2]) {
            const r = put(f, .3, 0); r.y = park.topAt(f, .3) + dy; r.speed = 8; r.contact = false; r.vy = vy; r.air = .5; r.spin = 0;
            W('mount', park.mount, [r, c, {steer: 0}, () => {}, physics.tumble, physics.step], 'A');
          }
          for (const spin of [Math.PI, -Math.PI, 3 * Math.PI, 2 * Math.PI, -2 * Math.PI, Math.PI * .97, Math.PI * 1.04]) for (const flip of [0, 2 * Math.PI, Math.PI]) {
            const r = put(f, .2, 0); r.y = park.topAt(f, .2) + .1; r.speed = 8; r.contact = false; r.vy = -2; r.air = 1.1;
            r.spin = spin; r.flip = flip; r.axis = flip ? 1 : 0; r.switch = !!(f.fi % 2);
            W('mount', park.mount, [r, c, {steer: 0}, () => {}, physics.tumble, physics.step], 'B');
          }
          for (const u of [{steer: 0, tuck: true}, {steer: .4, brake: true}, {steer: -.2, tuck: true, brake: true}, {steer: .6, tuck: true}]) {
            const r = put(f, .01, 0); r.yaw = f.dir + .1; r.y = park.topAt(f, .01); r.speed = 8; r.contact = true;
            W('mount', park.mount, [r, c, u, () => {}, physics.tumble, physics.step], 'C');
          }
          for (const spin of [0, Math.PI, 2 * Math.PI, .2]) for (const e of [0, .1, -.1]) {
            const r = put(f, .4, e); r.y = park.topAt(f, .4) + .05; r.speed = 9; r.contact = false; r.vy = -3; r.air = 1;
            r.spin = spin; r.flip = Math.PI; r.axis = 1;
            W('mount', park.mount, [r, c, {steer: 0}, () => {}, physics.tumble, physics.step], 'E');
          }
        }
        for (const s of [pipe.S, -pipe.S, pipe.S + .3, -pipe.S - .2, pipe.S - .001]) for (const vs of [-3, -.01, 0, .01, 3]) {
          const r = physics.spawn(c, board); r.d = (pipe.p0 + pipe.p1) / 2; r.y = pipe.base(r.d); r.speed = 8; r.time = 60; r.pipe = {s, vs, va: 7};
          W('ride', park.ride, [r, c, {steer: .3, tuck: true}, 1/120, () => {}, {trickassist: true}, physics.tumble], 'D');
        }
        { const r = physics.spawn(c, board); r.crash = {kind: 'x'}; W('pilot', park.pilot, [c, r, 1, {steer: 0}], 'F') }
        res.push({c: l.c, calls: l.calls, rec: R.calls.slice(), tag});
      }
      const nopark = [];
      for (const mode of ['race', 'free', 'slalom']) {
        R.calls.length = 0; const c = T.makeCourse(2, 1, {}, mode);
        if (c.layout) throw new Error(mode + ' has a park');
        for (let k = 0; k < 6; k++) {
          const r = physics.spawn(c, k % 2 === 0); r.d = 200 + 40 * k; r.x = c.center(r.d) + k - 2; r.y = c.heightAt(r.x, r.d) + (k % 3); r.jump = k % 3; r.contact = k % 3 === 0;
          r.speed = 5 + k; r.yaw = .1 * k; if (k === 4) r.pipeAir = {side: 1};
          R.wrap('pilot', park.pilot, [c, r, k % 3, {steer: 0}]); R.wrap('hold', park.hold, [r, c]); R.wrap('height', park.height, [r, c]); R.wrap('landed', park.landed, [r, c, -3]);
        }
        nopark.push({mode, rec: R.calls.slice()});
      }
      R.keepAll = false;
      out({res, nopark})""", [[0, 1, False], [4, 3, True], [7, 5, True]])
    seen, total = {}, 0
    def count(k): seen[k] = seen.get(k, 0) + 1
    for course in js['res']:
        assert len(course['tag']) == len(course['rec'])
        P = layout_of(course)
        for i, (t, rec) in enumerate(zip(course['tag'], course['rec'])):
            replay_call(rec, P, 'branches %s %s #%d %s' % (course['c']['seed'], t, i, rec['fn']))
            r0, set_ = rec['r0'], rec['r1']['set']
            if t == 'A': count('A on' if rec['ret'] else 'A not on')
            if t == 'B' and rec['ret'] and 'switch' in set_: count('B switch toggled')
            if t == 'C' and set_.get('grind'): count('C press %s' % set_['grind']['press'])
            if t == 'E' and rec['tumbles'] and r0['spin'] - math.pi * v.jsround(r0['spin'] / math.pi) == 0: count('E side from e')
            if t == 'D': count('D launch' if set_.get('pipeAir') else 'D held' if 'pipe' in set_ and set_['pipe'] and abs(set_['pipe']['s']) == P['pipe']['S'] else 'D')
        total += len(course['rec'])
    for g in js['nopark']:
        for i, rec in enumerate(g['rec']):
            replay_call(rec, None, 'no park %s #%d %s' % (g['mode'], i, rec['fn']))
            count('G ' + rec['fn'])
        total += len(g['rec'])
    for k in ('A on', 'A not on', 'B switch toggled', 'C press 1', 'C press -1', 'E side from e', 'D launch', 'D held',
              'G pilot', 'G hold', 'G height', 'G landed'):
        assert seen.get(k), (k, seen)
    real = v
    for name, tags, old, new in SOURCE_MUTANTS:
        v = mutant(old, new)
        try:
            for course in js['res']:
                P = layout_of(course)
                for i, (t, rec) in enumerate(zip(course['tag'], course['rec'])):
                    if t in tags: replay_call(rec, P, 'mutant')
        except AssertionError: count('mutants caught')
        else: raise AssertionError(f'a port with "{name}" wrong replays clean')
        finally: v = real
    check_branches.cases = total
    check_branches.seen = seen


# The park-only driver: the same few lines in both languages. On a feature or in the pipe park.ride moves the rider;
# anywhere else a plain step (straight on at the pilot's heading, gravity in the air, the snow under it) and then
# mount(); hold/height in the air, impact/landed on touching down. The Python rider runs on its own: only the course
# functions and the tricks/tumble calls are answered from the record.
DRIVER_JS = r"""
const {sin, cos, max, min, abs} = Math, dt = 1/120;
const clampD = (v, a, b) => v < a ? a : v > b ? b : v;
function drive(c, r, line, n, emit, tumble, o, pk) {
  const u = {steer: 0, tuck: false, brake: false, jump: false}, states = [];
  for (let k = 0; k < n && !r.ended; k++) {
    pk.pilot(c, r, line, u);
    if (k % 97 === 50) u.jump = true;
    r.time += dt;
    if (!pk.ride(r, c, u, dt, emit, o, tumble)) {
      r.yaw = clampD(r.yaw + clampD(u.steer, -1, 1) * .9 * dt, -1.4, 1.4);
      if (r.contact) r.speed = max(0, r.speed + (u.brake ? -3 : u.tuck ? 1.2 : .6) * dt);
      r.x += sin(r.yaw) * r.speed * dt; r.d += cos(r.yaw) * r.speed * dt;
      const ground = c.heightAt(r.x, r.d);
      if (r.contact) { r.vy = (ground - r.y) / dt; r.y = ground; r.ground = ground; r.jump = 0 }
      else {
        r.air += dt; r.vy -= 9.81 * dt; r.y += r.vy * dt; r.ground = ground;
        if (r.pipeAir) pk.hold(r, c);
        r.jump = r.y - ground; r.peak = max(r.peak || 0, pk.height(r, c));
        if (r.y <= ground) { const fell = r.vy; r.y = ground; r.contact = true; r.air = 0; r.land = r.pipeAir ? pk.impact(r, c) : 0; pk.landed(r, c, fell) }
      }
      pk.mount(r, c, u, emit, tumble, dt);
    }
    states.push([r.x, r.d, r.y, r.yaw, r.speed, r.vy, r.contact, r.air, r.grind ? {...r.grind} : null, r.pipe ? {...r.pipe} : null, r.pipeAir || null,
      r.points, r.switch, r.turn, r.bank, r.pitch, r.wobble, r.length, r.top, r.lastFeature ?? null, u.steer, u.tuck, u.brake]);
  }
  return states;
}
const simpleTumble = (r, side, emit, how) => { r.wobble = 1; r.speed *= .5; r.downSide = side };
"""


def drive_py(c, r, line, n, emit, tumble, o, tricks):
    clampD = lambda x, a, b: a if x < a else b if x > b else x
    dt = 1 / 120
    u = {'steer': 0, 'tuck': False, 'brake': False, 'jump': False}; states = []
    for k in range(n):
        if r.get('ended'): break
        v.pilot(c, r, line, u)
        if k % 97 == 50: u['jump'] = True
        r['time'] += dt
        if not v.ride(r, c, u, dt, emit, o, tumble, tricks=tricks):
            r['yaw'] = clampD(r['yaw'] + clampD(u['steer'], -1, 1) * .9 * dt, -1.4, 1.4)
            if r['contact']: r['speed'] = max(0, r['speed'] + (-3 if u['brake'] else 1.2 if u['tuck'] else .6) * dt)
            r['x'] += math.sin(r['yaw']) * r['speed'] * dt; r['d'] += math.cos(r['yaw']) * r['speed'] * dt
            ground = c['heightAt'](r['x'], r['d'])
            if r['contact']: r['vy'] = (ground - r['y']) / dt; r['y'] = ground; r['ground'] = ground; r['jump'] = 0
            else:
                r['air'] += dt; r['vy'] -= 9.81 * dt; r['y'] += r['vy'] * dt; r['ground'] = ground
                if r.get('pipeAir'): v.hold(r, c)
                r['jump'] = r['y'] - ground; r['peak'] = max(r.get('peak') or 0, v.height(r, c))
                if r['y'] <= ground:
                    fell = r['vy']; r['y'] = ground; r['contact'] = True; r['air'] = 0
                    r['land'] = v.impact(r, c) if r.get('pipeAir') else 0; v.landed(r, c, fell)
            v.mount(r, c, u, emit, tumble, dt, tricks=tricks)
        states.append([r['x'], r['d'], r['y'], r['yaw'], r['speed'], r['vy'], r['contact'], r['air'], dict(r['grind']) if r.get('grind') else None,
                       dict(r['pipe']) if r.get('pipe') else None, r.get('pipeAir') or None, r['points'], r['switch'], r['turn'], r['bank'], r['pitch'],
                       r['wobble'], r['length'], r['top'], r.get('lastFeature'), u['steer'], u['tuck'], u['brake']])
    return states


DRIVES = [[0, 2, 0, False, 'lines'], [0, 2, 1, True, 'lines'], [0, 2, 2, False, 'lines'], [5, 4, 2, True, 'lines'], [3, 1, 1, False, 'lines'],
          [0, 2, 1, False, 'pipe'], [6, 2, 0, True, 'pipe'], [8, 4, 2, False, 'pipe']]


def check_driven_sequences():
    """Both riders stepped through the same thousands of steps (pilot, ride, mount, hold, height, impact, landed), the
    Python one on its own; state compared after every step."""
    js = js_run(HARNESS + DRIVER_JS + """
      // The rider's park calls are made through the recorder so the course and tricks answers are kept, in one stream.
      const res = [];
      for (const [m, rt, line, board, where] of input) {
        R.on = true; R.layouts.length = 0;
        const c = T.makeCourse(m, rt, {}, 'park'), l = R.layouts.at(-1), P = c.layout, pipe = P.pipe, r = physics.spawn(c, board);
        const stream = {course: [], tricks: [], tumbles: [], emits: [], fn: 'drive', r0: null, u0: null};
        const emits = [];
        const cc = R.course(c);
        if (where === 'lines') { const f = P.features.find(f => f.line === line); r.d = f.d0 - f.ramp.len - f.ramp.deck - 40; r.speed = park.pilotSpeed[line] }
        else { r.d = pipe.d0 - 25; r.speed = 12 }
        r.x = c.center(r.d) + park.lane(c, line, r.d, P.thin) * (where === 'lines' ? 1 : 0); r.y = c.heightAt(r.x, r.d); r.ground = r.y; r.yaw = c.direction(r.d); r.time = 5;
        const start = snap(r);
        R.cur = stream;
        const states = drive(cc, r, line, where === 'lines' ? 9000 : 5000, (name, value) => emits.push([name, summary(value)]), R.tumble(simpleTumble, () => {}), {trickassist: true}, park);
        R.cur = null; R.on = false;
        res.push({c: l.c, calls: l.calls, start, states, stream, emits});
      }
      out(res)""", DRIVES)
    steps = 0
    for (m, rt, line, board, where), rec in zip(DRIVES, js):
        tag = 'drive %d-%d line %d %s %s' % (m, rt, line, 'board' if board else 'ski', where)
        P = layout_of(rec)
        s = rec['stream']
        rp = Replay(s['course'], s['tricks'], s['tumbles'], tag)
        c = rp.course(P)
        r = jcopy(rec['start'])
        states = drive_py(c, r, line, len(rec['states']), rp.emit, rp.tumble, {'trickassist': True}, rp.tricks())
        for i, (a, b) in enumerate(zip(rec['states'], states)):
            same(a, b, path='%s step %d' % (tag, i))
        assert len(states) == len(rec['states'])
        rp.done()
        same(rec['emits'], rp.emits, path=tag + ' emits')
        names = {e[0] for e in rec['emits']}
        assert ('grind' in names) if where == 'lines' else ('air' in names), (tag, names)
        steps += len(states)
    check_driven_sequences.cases = steps


CHECKS = [check_constants, check_random, check_hypot, check_layouts_every_course, check_layouts_narrow_and_wide,
          check_terrain_and_geometry, check_lane_and_inpipe, check_full_rides, check_mount_grid, check_ride_grid, check_air_grid,
          check_branches, check_driven_sequences]

if __name__ == '__main__':
    ahead([f for f in CHECKS if (sys.argv[sys.argv.index('-k') + 1] if '-k' in sys.argv else '') in f.__name__])
    main(CHECKS)
