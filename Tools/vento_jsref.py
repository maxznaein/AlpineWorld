"""Runs the original game's JavaScript (AlpineWorld 2.10, src/) in node so the vento_*.py ports can be checked
against it. Only the test_vento_*.py checks use this; the ports themselves never import it.

Where the JavaScript comes from, first match wins:
  ALPINEWORLD_SRC=<folder>   a folder holding src/ (or src itself), e.g. a checkout of the web game's main branch;
  ALPINEWORLD_REF=<git ref>  a commit, tag or branch of this repo, unpacked once with `git archive` (default: the first
                             of origin/main, github/main, main that holds 2.10; run `git fetch` if none does).
Node 20.6 or newer must be on PATH (or named in NODE=). three.js is used when node can find it (NODE_PATH, or a
node_modules next to src/ as in a web-game checkout after `npm ci`); otherwise a stand-in is loaded, which is
enough for the logic these ports cover (has_three() tells the two apart).

    from vento_jsref import run_js, same
    got = run_js("const {sky} = await src('day'); out(sky(0.5))")
    same(got, my_port_value)            # raises AssertionError naming the first value that differs

Inside the script: `src(name)` imports src/<name>.js, `out(value)` sends a value back (call it once),
`input` holds the `data` argument, `seed(n)` makes Math.random repeatable (mulberry32, see rand() below),
and localStorage is an in-memory stand-in. JSON can't carry Infinity, NaN or -0: they come back as the
Python floats, and typed arrays come back as lists.
"""
import json, math, os, shutil, subprocess, sys, tarfile, tempfile, io, hashlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
REFS = ('origin/main', 'github/main', 'main', 'origin/claude/mountain-detail', 'github/claude/mountain-detail')
MARK = 'src/lift-plan.js'        # new in 2.10: a ref without it is an older web game


class Skip(Exception):
    """node or the 2.10 JavaScript isn't available here."""


def node():
    exe = os.environ.get('NODE') or shutil.which('node')
    if not exe: raise Skip('node is not on PATH (set NODE=)')
    return exe


def _git(*a):
    return subprocess.run(['git', '-C', str(REPO), *a], capture_output=True, check=True).stdout


def js_src():
    """The folder that holds the 2.10 src/*.js."""
    own = os.environ.get('ALPINEWORLD_SRC')
    if own:
        p = Path(own).resolve()
        p = p / 'src' if (p / 'src').is_dir() else p
        if not (p / 'trails.js').exists(): raise Skip(f'ALPINEWORLD_SRC has no trails.js: {p}')
        return p
    refs = [os.environ['ALPINEWORLD_REF']] if os.environ.get('ALPINEWORLD_REF') else REFS
    for ref in refs:
        try: sha = _git('rev-parse', '--verify', '-q', ref + '^{commit}').decode().strip()
        except (subprocess.CalledProcessError, FileNotFoundError): continue
        try: _git('cat-file', '-e', sha + ':' + MARK)
        except subprocess.CalledProcessError: continue
        out = Path(tempfile.gettempdir()) / f'alpineworld-src-{sha[:12]}'
        if not (out / 'src' / 'trails.js').exists():
            tmp = Path(tempfile.mkdtemp(prefix='alpineworld-src-'))
            with tarfile.open(fileobj=io.BytesIO(_git('archive', sha, 'src', 'package.json'))) as t:
                t.extractall(tmp, filter='data') if sys.version_info >= (3, 12) else t.extractall(tmp)
            try: tmp.rename(out)
            except OSError: shutil.rmtree(tmp, ignore_errors=True)
        return out / 'src'
    raise Skip('no 2.10 JavaScript: set ALPINEWORLD_SRC to a web-game checkout or ALPINEWORLD_REF to its commit '
               f'(tried {", ".join(refs)})')


PRELUDE = r"""
const __src = %(src)s;
globalThis.src = name => import(__src + name + '.js');
globalThis.input = JSON.parse(%(data)s);
let __out = false;
const __clean = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? (Object.is(v, -0) ? 0 : v) : {'$num': String(v)};
  if (ArrayBuffer.isView(v)) return Array.from(v, __clean);
  if (v instanceof Map) return Object.fromEntries([...v].map(([k, x]) => [k, __clean(x)]));
  if (v instanceof Set) return [...v].map(__clean);
  if (Array.isArray(v)) return v.map(__clean);
  if (v && typeof v === 'object') { const o = {}; for (const k in v) { const x = v[k]; if (typeof x !== 'function' && x !== undefined) o[k] = __clean(x); } return o; }
  return v;
};
globalThis.out = v => { if (__out) throw new Error('out() called twice'); __out = true; process.stdout.write('\n@@VENTO@@' + JSON.stringify(__clean(v)) + '\n'); };
globalThis.seed = n => { let a = n >>> 0; Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const __store = new Map();
globalThis.localStorage ??= { getItem: k => __store.has(k) ? __store.get(k) : null, setItem: (k, v) => __store.set(k, String(v)),
  removeItem: k => __store.delete(k), clear: () => __store.clear(), key: i => [...__store.keys()][i] ?? null, get length() { return __store.size; } };
"""


def run_js(script, data=None, timeout=120):
    """Runs `script` (an ES module body) against the 2.10 src/ and returns what it passed to out()."""
    exe, src = node(), js_src()
    body = PRELUDE % dict(src=json.dumps(src.as_uri() + '/'), data=json.dumps(json.dumps(data))) + script
    with tempfile.TemporaryDirectory(prefix='vento-js-') as d:
        f = Path(d) / 'run.mjs'
        f.write_text(body)
        reg = Path(d) / 'hooks.mjs'
        reg.write_text("import {register} from 'node:module';\nregister(%s);\n" % json.dumps((HERE / 'vento_jsref_hooks.mjs').as_uri()))
        env = dict(os.environ)
        mods = [str(src.parent / 'node_modules'), str(src.parent.parent / 'node_modules')]
        env['NODE_PATH'] = os.pathsep.join([*mods, *filter(None, [env.get('NODE_PATH')])])
        p = subprocess.run([exe, '--import', reg.as_uri(), str(f)], capture_output=True, text=True, timeout=timeout, env=env, cwd=d)
    if p.returncode: raise RuntimeError(f'node failed ({p.returncode}):\n{p.stderr[-4000:]}')
    tag = p.stdout.rfind('\n@@VENTO@@')
    if tag < 0: raise RuntimeError('the script never called out()\n' + p.stdout[-2000:] + p.stderr[-2000:])
    return _numbers(json.loads(p.stdout[tag + 10:].splitlines()[0]))


def _numbers(v):
    if isinstance(v, dict):
        if len(v) == 1 and '$num' in v: return float(v['$num'].replace('Infinity', 'inf'))
        return {k: _numbers(x) for k, x in v.items()}
    if isinstance(v, list): return [_numbers(x) for x in v]
    return v


def has_three():
    """True when node loads the real three.js (a check that needs real vector maths can raise Skip without it)."""
    return run_js("const T = await import('three'); out(typeof T.REVISION === 'string')") is True


def same(js, py, tol=1e-9, path='$'):
    """Asserts a JS result (from run_js) and a Python one match: numbers to `tol` (relative above 1, absolute
    below), bools exactly, dict keys by name (keys Python doesn't have are reported), tuples as lists."""
    if isinstance(py, tuple): py = list(py)
    if isinstance(js, bool) or isinstance(py, bool):
        assert js == py, f'{path}: js {js!r} != py {py!r}'
    elif isinstance(js, (int, float)) and isinstance(py, (int, float)):
        if math.isnan(js) or math.isnan(py): assert math.isnan(js) and math.isnan(py), f'{path}: js {js} != py {py}'
        elif math.isinf(js) or math.isinf(py): assert js == py, f'{path}: js {js} != py {py}'
        else: assert abs(js - py) <= tol * max(1.0, abs(js)), f'{path}: js {js!r} != py {py!r}'
    elif isinstance(js, dict) and isinstance(py, dict):
        missing = sorted(set(js) - set(py))
        assert not missing, f'{path}: Python has no {missing}'
        for k in js: same(js[k], py[k], tol, f'{path}.{k}')
    elif isinstance(js, list) and isinstance(py, list):
        assert len(js) == len(py), f'{path}: js has {len(js)} items, py {len(py)}'
        for i, (a, b) in enumerate(zip(js, py)): same(a, b, tol, f'{path}[{i}]')
    else:
        assert js == py, f'{path}: js {js!r} != py {py!r}'


def rand(n):
    """The same repeatable Math.random that seed(n) installs in node (mulberry32), for ports that take an rng."""
    a = n & 0xFFFFFFFF
    def imul(x, y): return ((x & 0xFFFFFFFF) * (y & 0xFFFFFFFF)) & 0xFFFFFFFF
    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt


def main(checks):
    """Runs a test file's checks: python Tools/test_vento_x.py [-k name]. Prints one line each; exits 1 on a failure,
    0 with SKIP if node or the JavaScript isn't here (ALPINEWORLD_STRICT=1 turns a skip into a failure)."""
    want = sys.argv[sys.argv.index('-k') + 1] if '-k' in sys.argv else ''
    bad = 0
    for f in checks:
        if want not in f.__name__: continue
        try: f(); print('ok  ', f.__name__)
        except Skip as e:
            print('SKIP', f.__name__, '-', e)
            if os.environ.get('ALPINEWORLD_STRICT'): bad += 1
        except Exception as e:
            bad += 1; print('FAIL', f.__name__, '-', type(e).__name__, str(e)[:2000])
    sys.exit(1 if bad else 0)
