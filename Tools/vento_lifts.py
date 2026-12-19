"""The original game's lift boarding (AlpineWorld 2.10, src/boarding.js, lifts.js, lift-plan.js), ported for the Unreal playable.

Units and axes are the original's: metres, seconds. Boarding measures `x` along the lift line, metres from
the loading line, negative while the carrier (button, T-bar, chair, cabin) is still coming. Lift placement
works in course coordinates: `x` across the run (as trails.js heightAt), `d` metres down the run from the start.

Ported line for line:
- boarding.js: `lifts` (speeds, spacings and timing windows of the button, T-bar, chair and gondola),
  `grades`, the liftie's `lines` and createBoarding() -> create_boarding(): the timed boarding state machine
  (step, press, force, cue, win, pace, canMove and the read-only can / label / hint), with trails.js random()
  (mulberry32) for the liftie's words and the first carrier's distance.
- lifts.js: `liftNames`, dragKind() -> drag_kind(), liftFor() -> lift_for(), `tiers`, createPass() ->
  create_pass() (the lift pass: rides per resort and lift kind, metres climbed, clean boardings, tier upgrades).
- lift-plan.js: `radius`, `sag`, `spanLength`, `height`, `clearance`, `legacy`, `limits`, `eased` and
  liftPlan() -> lift_plan(): where the chairlift on a run stands (side, top and bottom stations, towers,
  rope heights), the same candidate search, costs and words as the JS.
- The JS built-ins whose last bits show: Math.sin (lift-plan.js `hash`, times 43758) is V8's, fdlibm's sin ported
  as js_sin() (the C library's sin, Python's math.sin, differs in the last bit for about one argument in 40), and
  Math.hypot is V8's Kahan sum (_js_hypot). Number(), String(), JSON.stringify key order, Math.round and toFixed(2)
  are rebuilt the same way, digits being ASCII digits only, as in JS.
shortcut: the button and lift pictures, the boarding button and its sounds (boardview.js, chairlift.js) are
not here; boarding.js and lifts.js have no drawing in them. lift-plan.js line 13 imports `reach` from
trails.js: copied below as REACH (trails.js line 373), trails.js itself is not ported.
shortcut: liftPlan caches on a WeakMap keyed by the course object (lift-plan.js lines 39-45), so a plan lives as long
as its course. A Python dict can't be a weak key, so here the cache keeps the last 32 courses asked about (an LRU keyed
by id(course) that also holds the course, so the id is never reused while it is cached), and memory stays bounded in
a long session. Asking again for a course that has dropped out plans it afresh: an equal plan, not the same object.

Data shapes:
- create_boarding(kind='chair', assist=True, seed=1, gap=None): kind is a string; an unknown one is a chair, and
  one naming an inherited member such as 'toString' raises TypeError, as the JS throws at k.first[0]. Returns the
  state as a dict with the JS property names (kind, phase, x, speed, travel, n, t, since, misses, presses, slowed,
  queued, auto, spent, free, grade, clean, err, timer, note, noteFor, noteOf, gap), plus the JS methods as callables under their JS
  names: s['step'](dt) -> list of events, s['press']() -> event or None, s['force'](grade) -> event or None,
  s['cue'](), s['win'](), s['pace'](), s['canMove'](). The JS getters can / label / hint are zero-argument
  callables s['can'](), s['label'](), s['hint'](); snapshot(s) gives the state as JSON.stringify shows it.
  Events are dicts {type, say, ...} as in the JS.
- create_pass(storage, peaks, key='alpineworld.pass.v1', now=<ms clock>) -> namespace with view(), scan(peakId,
  kind, metres), clean(). `storage` is a dict (str -> str) or an object with getItem(key) / setItem(key, value)
  (either may raise, as localStorage can); `peaks` a list of dicts with 'id'; `now()` returns milliseconds.
  Counts stay Python ints while a double holds them exactly and turn into the double JS has past 2^53; rides are
  keyed by String(id), as a JS object is. A peak id that names what every JS object inherits ('toString',
  'constructor', ...; an array's 'length' too, where the saved rides are an array) finds that inherited member, as
  v.rides[id] and s.rides[id] do in the JS: a saved pass then fails to load, and a fresh one lists that peak as
  ridden, never saves its rides and counts `here` as NaN. Real mountain ids never do this.
  shortcut: scan() takes metres only as a number; JS would also take a numeric string and then string-concatenate
  it onto `climbed` (lifts.js line 59), which no caller does.
  shortcut: a peak id '__proto__' is an ordinary key here; JS reaches Object.prototype itself and so either re-parents
  the rides object or puts NaN on every object in the page (lifts.js lines 32, 57-58).
- drag_kind(c) / lift_for(c): c is a dict with 'mountain' (index), 'route' (0-6) and 'm': {'summit': metres}.
- lift_plan(c): c is a dict holding what liftPlan reads of a trails.js makeCourse course:
    'length' (m), 'seed' (number), 'mode' ('race', 'park', ...),
    'center'(d), 'half'(d), 'middle'(d) and 'heightAt'(x, d): callables as on the course,
    'identity': None or {'shape': str, 'from': d or None, 'to': d or None},
    'tow': None or {'d0': d, 'd1': d, 'at': callable d -> x}   (trails.js towLine),
    'lift': None or {'T': {'x', 'd'}, 'M': {'x', 'd'}}         (the gondola's top and middle, gondola.js).
  It returns {eased, side, from, to, spans, out, rise, nodes: [{x, d, y}], why} as the JS.
"""
import json
import math
import re
import struct
import time
from collections import OrderedDict
from decimal import Decimal, ROUND_HALF_UP
from types import SimpleNamespace


# ---------------------------------------------------------------- small JS helpers

def _to_int32(v):
    """JS ToInt32 (what `|0` does)."""
    if not isinstance(v, (int, float)) or (isinstance(v, float) and not math.isfinite(v)): return 0
    v = int(v) & 0xFFFFFFFF                       # int() truncates towards zero, as ToInt32
    return v - 0x100000000 if v >= 0x80000000 else v


def js_random(seed):
    """trails.js random(seed): mulberry32, the generator every repeatable roll in the game uses.
    `seed` is a number; the first step adds to it as a double and wraps it to 32 bits, as `(seed + ...) | 0` does."""
    a = seed
    def imul(x, y): return ((x & 0xFFFFFFFF) * (y & 0xFFFFFFFF)) & 0xFFFFFFFF
    def nxt():
        nonlocal a
        a = _to_int32(float(a) + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt


def _js_round(x):
    """Math.round: halves go up. Not floor(x + .5): that sum rounds for 0.49999999999999994 and for odd numbers
    between 2^52 and 2^53, while x - floor(x) is always exact."""
    if not math.isfinite(x): return x
    r = math.floor(x)
    r = r + 1 if x - r >= .5 else r
    return -0.0 if r == 0 and math.copysign(1, x) < 0 else _num(r)      # Math.round(-0.3) is -0


def _num(x):
    """A Python int as the JS number (a double) it stands for: kept as an int while a double holds it and any
    +/- 1 of it exactly, past that the double JS would have. Put every sum of counts through this."""
    if isinstance(x, int) and not isinstance(x, bool) and not -2 ** 53 < x < 2 ** 53: return float(x)
    return x


_JS_SPACE = ' \t\n\v\f\r\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'
_DECIMAL = re.compile(r'[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?')     # ASCII digits only, as JS: Number('٣') is NaN


def _js_number(v):
    """JS ToNumber (what Math.floor, `%` and `>=` do to their operands): null is 0, booleans 0 / 1, strings parsed as
    Number() parses them ('' is 0, junk is NaN). Arrays and objects are NaN here (JS would go through their string)."""
    if v is None: return 0
    if isinstance(v, bool): return int(v)
    if isinstance(v, (int, float)): return v
    if isinstance(v, str):
        t = v.strip(_JS_SPACE)
        if t == '': return 0
        if _DECIMAL.fullmatch(t): return float(t)
        if t in ('Infinity', '+Infinity'): return math.inf
        if t == '-Infinity': return -math.inf
        for pre, digits, base in (('0x', '0123456789abcdefABCDEF', 16), ('0o', '01234567', 8), ('0b', '01', 2)):
            if t[:2].lower() == pre and t[2:] and all(ch in digits for ch in t[2:]): return _num(int(t[2:], base))
        return math.nan
    return math.nan


def _js_floor(v):
    """Math.floor: ToNumber first, NaN and the infinities kept."""
    v = _js_number(v)
    return _num(math.floor(v)) if math.isfinite(v) else v


def _js_string(v):
    """JS String(v), which is also how a value becomes a property key (obj[5] is obj['5'])."""
    if isinstance(v, str): return v
    if v is None: return 'null'
    if isinstance(v, (bool, int, float)):
        if isinstance(v, float) and v != v: return 'NaN'
        if isinstance(v, float) and math.isinf(v): return 'Infinity' if v > 0 else '-Infinity'
        return _js_num(v)
    if isinstance(v, (list, tuple)): return ','.join('' if x is None else _js_string(x) for x in v)
    return '[object Object]'


def _js_number_is(a, b):
    """=== between two values from JSON: numbers by value (never a boolean), everything else by type and value."""
    if isinstance(a, bool) or isinstance(b, bool): return isinstance(a, bool) and isinstance(b, bool) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)): return a == b
    return type(a) is type(b) and a == b


def _includes(lst, x):
    """Array.prototype.includes (SameValueZero): === except that NaN finds NaN."""
    nan = isinstance(x, float) and x != x
    return any((isinstance(y, float) and y != y) if nan else _js_number_is(y, x) for y in lst)


def _is_index(k):
    """A property key JS treats as an array index, which own-key order lists first, in numeric order. Only ASCII
    digits: '٣' and '²' are ordinary keys to JS (str.isdigit() alone would take them)."""
    return k.isascii() and k.isdigit() and (k == '0' or k[0] != '0') and int(k) < 2 ** 32 - 1


def _own_keys(d):
    """The order Object.keys / Object.values / JSON.stringify give a plain object's keys: index keys ascending, then
    the rest in insertion order."""
    ks = [str(k) if not isinstance(k, str) else k for k in d]
    return sorted((k for k in ks if _is_index(k)), key=int) + [k for k in ks if not _is_index(k)]


def _sign(x):
    """Math.sign, with NaN as NaN."""
    if x != x: return x
    return (x > 0) - (x < 0)


def _to_fixed2(x):
    """Number.prototype.toFixed(2): ties away from zero on the exact binary value, -0 shows as 0."""
    if x == 0: return '0.00'
    if x != x: return 'NaN'
    if abs(x) >= 1e21: return _js_num(x)              # toFixed hands these to String()
    return str(Decimal(x).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))


def _js_num(x):
    """Number to string as JSON.stringify / String() write it."""
    if isinstance(x, bool): return 'true' if x else 'false'
    if isinstance(x, int):
        if abs(x) < 2 ** 53: return str(x)
        x = float(x)                                 # a JS number is a double: print it as one
    if x != x or math.isinf(x): return 'null'
    if x == 0: return '0'
    r = repr(abs(x))
    mant, _, exp = r.partition('e')
    digits = mant.replace('.', '')
    point = (mant.index('.') if '.' in mant else len(mant)) + (int(exp) if exp else 0)
    lead = len(digits) - len(digits.lstrip('0'))
    digits, point = digits.strip('0') or '0', point - lead
    k, n = len(digits), point                    # value = 0.digits * 10^n
    if k <= n <= 21: s = digits + '0' * (n - k)
    elif 0 < n <= 21: s = digits[:n] + '.' + digits[n:]
    elif -6 < n <= 0: s = '0.' + '0' * (-n) + digits
    else:
        e = n - 1
        s = digits[0] + ('.' + digits[1:] if k > 1 else '') + 'e' + ('+' if e >= 0 else '-') + str(abs(e))
    return ('-' if x < 0 else '') + s


def _js_json(v):
    """JSON.stringify for the plain data the pass saves."""
    if v is None: return 'null'
    if isinstance(v, (bool, int, float)): return _js_num(v)
    if isinstance(v, str): return json.dumps(v, ensure_ascii=False)
    if isinstance(v, (list, tuple)): return '[' + ','.join(_js_json(x) for x in v) + ']'
    keys = {_js_string(k): k for k in v}
    return '{' + ','.join(json.dumps(k, ensure_ascii=False) + ':' + _js_json(v[keys[k]]) for k in _own_keys(keys)) + '}'


def _finite(v):
    """Number.isFinite."""
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _integer(v):
    """Number.isInteger."""
    return _finite(v) and float(v).is_integer()


def _js_mod(a, b):
    """JS `%`: the sign of the dividend, NaN for an infinite dividend."""
    return math.fmod(a, b) if math.isfinite(a) else float('nan')


def _js_max(*a):
    """Math.max: NaN if any argument is NaN."""
    for v in a:
        if v != v: return v
    return max(a)


# What a plain object and an array inherit (Object.getOwnPropertyNames of Object.prototype and Array.prototype in
# node 24): obj['toString'] finds a function and arr['length'] a number even where the JSON has no such key.
# '__proto__' is left out: it reaches the prototype itself (see create_pass's shortcut).
_OBJECT_MEMBERS = frozenset(('constructor', '__defineGetter__', '__defineSetter__', 'hasOwnProperty', '__lookupGetter__', '__lookupSetter__',
                             'isPrototypeOf', 'propertyIsEnumerable', 'toString', 'valueOf', 'toLocaleString'))
_ARRAY_MEMBERS = _OBJECT_MEMBERS | frozenset((
    'length', 'at', 'concat', 'copyWithin', 'fill', 'find', 'findIndex', 'findLast', 'findLastIndex', 'lastIndexOf', 'pop', 'push', 'reverse',
    'shift', 'unshift', 'slice', 'sort', 'splice', 'includes', 'indexOf', 'join', 'keys', 'entries', 'values', 'forEach', 'filter', 'flat',
    'flatMap', 'map', 'every', 'some', 'reduce', 'reduceRight', 'toReversed', 'toSorted', 'toSpliced', 'with'))


class _Inherited:
    """What obj[key] finds on the prototype: a function (or an array's length), never null, never a plain object."""
    def __repr__(self): return '<inherited member>'


_INHERITED = _Inherited()


def _prop(obj, key):
    """obj[key] for parsed JSON: a dict by key, an array by its index string, an inherited member's name finds
    _INHERITED, anything else has nothing."""
    if isinstance(obj, dict):
        if key in obj: return obj[key]
        return _INHERITED if key in _OBJECT_MEMBERS else None
    if isinstance(obj, list) and isinstance(key, str):
        if _is_index(key): return obj[int(key)] if int(key) < len(obj) else None
        return _INHERITED if key in _ARRAY_MEMBERS else None
    return None


# ---------------------------------------------------------------- Math.sin and Math.hypot as V8 computes them
# lift-plan.js `hash` scales sin by 43758, so the last bit of sin shows. The C library's sin (Python's math.sin)
# differs from V8's in the last bit for about 1 argument in 40; V8 ships fdlibm's sin, ported here line for line
# (s_sin.c, k_sin.c, k_cos.c, e_rem_pio2.c, k_rem_pio2.c as in V8's src/base/ieee754.cc). Math.hypot is V8's
# Kahan sum over max-scaled squares, which Python's math.hypot rounds differently in a third of cases.

def _hi(x):
    """The high 32 bits of a double, as a signed int (fdlibm's GET_HIGH_WORD)."""
    return struct.unpack('>q', struct.pack('>d', x))[0] >> 32


def _with_hi(x, h):
    """x with its high word replaced (SET_HIGH_WORD)."""
    lo = struct.unpack('>Q', struct.pack('>d', x))[0] & 0xFFFFFFFF
    return struct.unpack('>d', struct.pack('>Q', ((h & 0xFFFFFFFF) << 32) | lo))[0]


def _bits_of_pi(n):
    """floor(pi * 2^n), by Machin's formula in integers."""
    one = 1 << (n + 64)
    def atan_inv(k):
        s = t = one // k; i = 1
        while t: t //= k * k; i += 2; s += -(t // i) if i % 4 == 3 else t // i
        return s
    return (16 * atan_inv(5) - 4 * atan_inv(239)) >> 64


_PI = _bits_of_pi(1800)
# fdlibm's two_over_pi: 2/pi in 24-bit chunks after the point; PIo2: pi/2 in 24-bit pieces (pi/2 = sum PIo2[i]).
# Worked out from pi rather than copied; they are fdlibm's tables (0xA2F983, 0x6E4E44, ... 0xC08C6B and
# 1.57079625129699707031e+00, 7.54978941586159635335e-08, ...), which the self-check below asserts.
_IPIO2 = [((2 << 1800 + 24 * 66) // _PI >> 24 * (65 - i)) & 0xFFFFFF for i in range(66)]
_PIO2 = [math.ldexp((_PI >> 1800 - (23 + 24 * i) + 1) & 0xFFFFFF, -(23 + 24 * i)) for i in range(8)]


def _kernel_rem_pio2(x, e0, nx):
    """fdlibm __kernel_rem_pio2(x, y, e0, nx, prec=2, ipio2): returns (n & 7, y0, y1)."""
    two24, twon24 = 16777216.0, 5.9604644775390625e-08
    jk = jp = 4                                   # init_jk[2]
    jx = nx - 1
    jv = max(0, (e0 - 3) // 24)                   # C's (e0-3)/24 truncates, then jv<0 is 0: the same
    q0 = e0 - 24 * (jv + 1)
    f, q, iq, fq = [0.0] * 20, [0.0] * 20, [0] * 20, [0.0] * 20
    j = jv - jx
    for i in range(jx + jk + 1):
        f[i] = 0.0 if j < 0 else float(_IPIO2[j]); j += 1
    for i in range(jk + 1):
        fw = 0.0
        for j in range(jx + 1): fw += x[j] * f[jx + i - j]
        q[i] = fw
    jz = jk
    while True:                                   # recompute:
        i, j, z = 0, jz, q[jz]
        while j > 0:
            fw = float(int(twon24 * z))
            iq[i] = int(z - two24 * fw)
            z = q[j - 1] + fw
            i += 1; j -= 1
        z = math.ldexp(z, q0)
        z -= 8.0 * math.floor(z * 0.125)
        n = int(z)
        z -= float(n)
        ih = 0
        if q0 > 0:
            i = iq[jz - 1] >> (24 - q0)
            n += i
            iq[jz - 1] -= i << (24 - q0)
            ih = iq[jz - 1] >> (23 - q0)
        elif q0 == 0: ih = iq[jz - 1] >> 23
        elif z >= 0.5: ih = 2
        if ih > 0:
            n += 1
            carry = 0
            for i in range(jz):
                j = iq[i]
                if carry == 0:
                    if j != 0: carry = 1; iq[i] = 0x1000000 - j
                else: iq[i] = 0xFFFFFF - j
            if q0 == 1: iq[jz - 1] &= 0x7FFFFF
            elif q0 == 2: iq[jz - 1] &= 0x3FFFFF
            if ih == 2:
                z = 1.0 - z
                if carry != 0: z -= math.ldexp(1.0, q0)
        if z == 0.0:
            j = 0
            for i in range(jz - 1, jk - 1, -1): j |= iq[i]
            if j == 0:
                k = 1
                while jk >= k and iq[jk - k] == 0: k += 1
                for i in range(jz + 1, jz + k + 1):
                    f[jx + i] = float(_IPIO2[jv + i])
                    fw = 0.0
                    for j in range(jx + 1): fw += x[j] * f[jx + i - j]
                    q[i] = fw
                jz += k
                continue
        break
    if z == 0.0:
        jz -= 1; q0 -= 24
        while iq[jz] == 0: jz -= 1; q0 -= 24
    else:
        z = math.ldexp(z, -q0)
        if z >= two24:
            fw = float(int(twon24 * z))
            iq[jz] = int(z - two24 * fw)
            jz += 1; q0 += 24
            iq[jz] = int(fw)
        else: iq[jz] = int(z)
    fw = math.ldexp(1.0, q0)
    for i in range(jz, -1, -1):
        q[i] = fw * iq[i]; fw *= twon24
    for i in range(jz, -1, -1):
        fw = 0.0; k = 0
        while k <= jp and k <= jz - i: fw += _PIO2[k] * q[i + k]; k += 1
        fq[jz - i] = fw
    fw = 0.0
    for i in range(jz, -1, -1): fw += fq[i]
    y0 = fw if ih == 0 else -fw
    fw = fq[0] - fw
    for i in range(1, jz + 1): fw += fq[i]
    y1 = fw if ih == 0 else -fw
    return n & 7, y0, y1


_NPIO2_HW = [_hi(n * math.pi / 2) for n in range(1, 33)]      # high words of n*pi/2, as fdlibm's npio2_hw table


def _rem_pio2(x):
    """fdlibm __ieee754_rem_pio2: (n, y0, y1) with x = n*pi/2 + y0 + y1."""
    pio2_1, pio2_1t = 1.57079632673412561417e+00, 6.07710050650619224932e-11
    pio2_2, pio2_2t = 6.07710050630396597660e-11, 2.02226624879595063154e-21
    pio2_3, pio2_3t = 2.02226624871116645580e-21, 8.47842766036889956997e-32
    hx = _hi(x); ix = hx & 0x7FFFFFFF
    if ix <= 0x3FE921FB: return 0, x, 0.0
    if ix < 0x4002D97C:                           # |x| < 3pi/4: n is +-1
        if hx > 0:
            z = x - pio2_1
            if ix != 0x3FF921FB: y0 = z - pio2_1t; return 1, y0, (z - y0) - pio2_1t
            z -= pio2_2; y0 = z - pio2_2t; return 1, y0, (z - y0) - pio2_2t
        z = x + pio2_1
        if ix != 0x3FF921FB: y0 = z + pio2_1t; return -1, y0, (z - y0) + pio2_1t
        z += pio2_2; y0 = z + pio2_2t; return -1, y0, (z - y0) + pio2_2t
    if ix <= 0x413921FB:                          # |x| up to 2^19 pi/2
        t = abs(x)
        n = int(t * 6.36619772367581382433e-01 + 0.5); fn = float(n)
        r = t - fn * pio2_1
        w = fn * pio2_1t
        y0 = r - w
        if not (n < 32 and ix != _NPIO2_HW[n - 1]):
            j = ix >> 20
            i = j - ((_hi(y0) >> 20) & 0x7FF)
            if i > 16:
                t = r; w = fn * pio2_2; r = t - w; w = fn * pio2_2t - ((t - r) - w); y0 = r - w
                i = j - ((_hi(y0) >> 20) & 0x7FF)
                if i > 49:
                    t = r; w = fn * pio2_3; r = t - w; w = fn * pio2_3t - ((t - r) - w); y0 = r - w
        y1 = (r - y0) - w
        return (-n, -y0, -y1) if hx < 0 else (n, y0, y1)
    e0 = (ix >> 20) - 1046
    z = _with_hi(x, ix - (e0 << 20))
    tx = [0.0, 0.0, 0.0]
    for i in range(2):
        tx[i] = float(int(z)); z = (z - tx[i]) * 16777216.0
    tx[2] = z
    nx = 3
    while tx[nx - 1] == 0.0: nx -= 1
    n, y0, y1 = _kernel_rem_pio2(tx, e0, nx)
    return (-n, -y0, -y1) if hx < 0 else (n, y0, y1)


def _kernel_sin(x, y, iy):
    S1, S2, S3 = -1.66666666666666324348e-01, 8.33333333332248946124e-03, -1.98412698298579493134e-04
    S4, S5, S6 = 2.75573137070700676789e-06, -2.50507602534068634195e-08, 1.58969099521155010221e-10
    if (_hi(x) & 0x7FFFFFFF) < 0x3E400000 and int(x) == 0: return x
    z = x * x; v = z * x; r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)))
    return x + v * (S1 + z * r) if iy == 0 else x - ((z * (0.5 * y - v * r) - y) - v * S1)


def _kernel_cos(x, y):
    C1, C2, C3 = 4.16666666666666019037e-02, -1.38888888888741095749e-03, 2.48015872894767294178e-05
    C4, C5, C6 = -2.75573143513906633035e-07, 2.08757232129817482790e-09, -1.13596475577881948265e-11
    ix = _hi(x) & 0x7FFFFFFF
    if ix < 0x3E400000 and int(x) == 0: return 1.0
    z = x * x; r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))))
    if ix < 0x3FD33333: return 1.0 - (0.5 * z - (z * r - x * y))
    qx = 0.28125 if ix > 0x3FE90000 else _with_hi(0.0, ix - 0x00200000)
    return (1.0 - qx) - ((0.5 * z - qx) - (z * r - x * y))


def js_sin(x):
    """Math.sin as V8 computes it (fdlibm's sin, which V8 ships as base::ieee754::sin), not the C library's."""
    x = float(x)
    ix = _hi(x) & 0x7FFFFFFF
    if ix <= 0x3FE921FB: return _kernel_sin(x, 0.0, 0)
    if ix >= 0x7FF00000: return math.nan
    n, y0, y1 = _rem_pio2(x)
    n &= 3
    return _kernel_sin(y0, y1, 1) if n == 0 else _kernel_cos(y0, y1) if n == 1 else -_kernel_sin(y0, y1, 1) if n == 2 else -_kernel_cos(y0, y1)


def _js_hypot(*a):
    """Math.hypot as V8 computes it (builtins math.tq): Infinity wins over NaN, then a Kahan sum of (|x|/max)^2."""
    a = [abs(float(x)) for x in a]
    if any(math.isinf(x) for x in a): return math.inf
    if any(x != x for x in a): return math.nan
    m = max(a, default=0.0)
    if m == 0: return 0.0
    s = c = 0.0
    for x in a:
        n = x / m; sm = n * n - c; p = s + sm; c = (p - s) - sm; s = p
    return math.sqrt(s) * m


# ---------------------------------------------------------------- boarding.js

# Speeds and spacings at the loading line. The drag lift is the owner's own resort, 2.4 m/s with a hanger about
# every 12 m; chairs pass at 2.3 m/s; cabins creep through the station with the doors open. Windows are in seconds
# and become metres at that speed: `early` before the line, `clean` after it, and up to `rough` the grab still holds.
drag = dict(speed=2.4, rush=2.4, gap=12, lead=6.2, out=2.6, first=[5.8, 8.4], perfect=.1, early=.24, clean=.2, rough=.46, easy=1.6, slow=.6, settle=1.6)
lifts = {
    'button': dict(drag, verb='Grab', ask='Grab the button as it reaches you'),
    'tbar': dict(drag, verb='Grab', ask='Grab the T-bar as it reaches you'),
    # Two beats: up to the load line once the chair in front has gone, then sit.
    'chair': dict(speed=2.3, rush=2.3, gap=14, lead=6.2, out=3, first=[.9, 1.5], perfect=.1, early=.24, clean=.2, rough=.44, easy=1.6, slow=.6, settle=1.5,
                  hold=True, move=1.1, back=.8, clear=.9, verb='Sit', ask='Sit as the chair arrives'),
    # A cabin is easy to catch and a closed door only makes you wait.
    'gondola': dict(speed=.7, rush=4.5, gap=13, lead=1.5, out=1.3, first=[2.2, 3], perfect=.47, early=1.43, clean=.94, rough=1.43, easy=1, easySpeed=.75, slow=.8, settle=1.8,
                    patient=True, verb='Step in', ask='Step in while the doors are open'),
}


def _one(k): return 'cabin' if k == 'gondola' else 'chair' if k == 'chair' else 'T-bar' if k == 'tbar' else 'button'


# What the liftie says. Short, and never unkind.
lines = {
    'perfect': {'button': ['Textbook. Off you go.', 'Smooth as you like.', 'That is how it is done.'],
                'chair': ['Lovely. Bar down, enjoy the ride.', 'Perfect sit. Down comes the bar.', 'You have done this before.'],
                'gondola': ['Right on cue. Mind your poles.', 'In you go. Plenty of room.', 'Perfect. Doors closing behind you.']},
    'good': {'button': ['On you go.', 'Nicely caught.'], 'chair': ['On you get. Bar down.', 'Nicely done.'], 'gondola': ['In you go.', 'Welcome aboard.']},
    'late': {'button': ['Late grab. Hold tight!', 'That one tugged. Hang on!'], 'chair': ['Bit of a bump. You are on!', 'Scrambled on. Sit back!'], 'gondola': ['Just made it. Doors closing!', 'Squeezed in!']},
    'helped': {'button': ['There you go. Up you go.', 'Got you. Hold on.'], 'chair': ['There you go. Sit back.', 'Got you. Bar down.'], 'gondola': ['In you go. I have the doors.', 'There you go.']},
    'early': {'button': ['Too soon. Let it come to you.', 'Early. The next one is yours.'], 'chair': ['Too soon. Step back for the next chair.', 'Early. Wait for the next one.']},
    'miss': {'button': ['Missed it. Another is right behind.', 'Gone. Next one is yours.'], 'chair': ['Missed it. Step back, another is coming.', 'That one got away. Next chair.'], 'gondola': ['Doors closed. Next cabin.', 'Missed it. Another cabin is coming.']},
    'slow': {'button': ['No rush. I will slow it down.'], 'chair': ['No rush. I will slow the lift.'], 'gondola': ['No rush. I will hold the doors.']},
    'auto': {'button': ['I will hand you the next one.'], 'chair': ['Stand there. I will sit you on.'], 'gondola': ['Step this way. I have the doors.']},
}
grades = ['perfect', 'good', 'late', 'helped']
_GETTERS = ('can', 'label', 'hint')
_METHODS = ('step', 'press', 'force', 'cue', 'win', 'pace', 'canMove')
_UNSET = object()


def create_boarding(kind='chair', assist=True, seed=1, gap=None):
    """boarding.js createBoarding({kind, assist, seed, gap}). Returns the state dict described in the module docstring."""
    if isinstance(kind, str) and (kind in _OBJECT_MEMBERS or kind == '__proto__'):
        # lifts[kind] finds what every object inherits, so JS keeps the kind and then k.first[0] throws.
        raise TypeError(f"createBoarding: lifts[{kind!r}] is an inherited member, not a lift")
    if kind not in lifts: kind = 'chair'
    k = lifts[kind]
    fs = _js_floor(seed)                                       # Math.floor(null) and Math.floor('') are 0
    rng = js_random(1 if fs == 0 or fs != fs else fs)          # Math.floor(seed)||1 (0 and NaN are falsy)
    family = 'button' if kind == 'tbar' else kind

    def say(type_):
        lst = lines[type_].get(family)
        return lst[math.floor(rng() * len(lst))].replace('button', 'T-bar' if kind == 'tbar' else 'button', 1) if lst else ''

    s = dict(kind=kind, phase='hold' if k.get('hold') else 'ready', x=0, speed=k['speed'], travel=0, n=0, t=0, since=0, misses=0, presses=0,
             slowed=False, queued=False, auto=False, spent=False, free=bool(k.get('hold')), grade='', clean=False, err=0, timer=0, note='',
             noteFor=0, noteOf='', gap=gap if isinstance(gap, (int, float)) and not isinstance(gap, bool) and gap > 1 else k['gap'])
    s['x'] = -(k['first'][0] + (k['first'][1] - k['first'][0]) * rng())

    # The carrier's speed through the loading zone, and the window in metres.
    def pace():
        return k['speed'] * ((k.get('easySpeed') or 1) if assist else 1) * (k['slow'] if s['slowed'] else 1)

    def win():
        g = k['speed'] * (k['easy'] if assist else 1) * (1.5 if s['slowed'] else 1)
        return {'perfect': k['perfect'] * g, 'early': k['early'] * g, 'clean': k['clean'] * g, 'rough': k['rough'] * g}

    # The chair in front has gone by, and the one behind is not yet on top of the line.
    # (Lifts without `clear` / `move` compare with undefined / NaN in the JS: always false.)
    def can_move():
        return (k.get('clear') is not None and s['x'] > k['clear']) or \
               (k.get('move') is not None and s['x'] < -(k['move'] * pace() + win()['early'] + .6))

    def tell(type_, extra=None, text=_UNSET):
        if text is _UNSET: text = say(type_) if type_ in lines else ''
        if text:
            s['note'] = text; s['noteFor'] = 3.2 if type_ in ('slow', 'auto') else 1.5 if type_ == 'wait' else 2.4; s['noteOf'] = type_
        return dict({'type': type_, 'say': text}, **(extra or {}))

    def miss(type_, out):
        s['spent'] = True
        s['misses'] += 1
        if k.get('hold') and s['phase'] in ('ready', 'move'): s['phase'] = 'back'; s['timer'] = k['back']
        out.append(tell(type_))
        if s['misses'] >= 2 and not s['slowed']: s['slowed'] = True; out.append(tell('slow'))
        if s['misses'] >= 3 and not s['auto']: s['auto'] = s['queued'] = True; out.append(tell('auto'))

    def board(grade):
        s['phase'] = 'aboard'; s['grade'] = grade; s['err'] = s['x']; s['since'] = 0; s['timer'] = k['settle']; s['queued'] = False
        s['clean'] = grade in ('perfect', 'good')
        return tell(grade, {'grade': grade, 'clean': s['clean'], 'misses': s['misses']})

    def step(dt):
        out = []
        if not (isinstance(dt, (int, float)) and dt > 0) or s['phase'] == 'done': return out
        s['t'] += dt
        # A note lasts a moment, and "wait" not a moment longer than the waiting.
        if s['noteFor'] > 0:
            s['noteFor'] -= dt
            if (s['noteFor'] <= 0 or (s['noteOf'] == 'wait' and can())) and s['phase'] != 'aboard': s['note'] = ''
        if s['phase'] == 'aboard':
            # The line runs on at full speed and takes the rider with it.
            s['speed'] += max(-4 * dt, min(4 * dt, k['speed'] - s['speed']))
            s['x'] += s['speed'] * dt; s['travel'] += s['speed'] * dt; s['since'] += dt
            s['timer'] -= dt
            if s['timer'] <= 0: s['phase'] = 'done'; out.append({'type': 'done', 'grade': s['grade']})
            return out
        if s['phase'] in ('move', 'back'):
            s['timer'] -= dt
            if s['timer'] <= 0: s['phase'] = 'ready' if s['phase'] == 'move' else 'hold'
        # Slow through the loading zone, quicker in between, braking in time to arrive at the zone speed.
        v = pace(); zone = -k['lead'] < s['x'] < k['out']
        want = v if zone else max(v, min(k['rush'], math.sqrt(v * v + 2 * 3 * max(0, -k['lead'] - s['x']))))
        s['speed'] += max(-4 * dt, min(4 * dt, want - s['speed']))
        dx = s['speed'] * dt
        s['x'] += dx; s['travel'] += dx
        # Once the lift is slowed the liftie waves a waiting rider up to the line.
        if s['phase'] == 'hold' and (s['slowed'] or s['queued']) and not s['spent'] and can_move() and s['x'] < 0:
            s['phase'] = 'move'; s['timer'] = k['move']; out.append({'type': 'move', 'say': ''})
        if s['phase'] == 'ready' and not s['spent']:
            if s['queued'] and s['x'] >= -win()['perfect']: out.append(board('helped'))
            elif s['x'] > win()['rough']: miss('miss', out)
        if s['phase'] != 'aboard' and s['x'] > k['out']:
            # A carrier nobody tried for still counts: a rider who never presses is loaded in the end.
            if not s['spent'] and not s['free']: miss('miss', out)
            s['x'] -= s['gap']; s['n'] += 1; s['spent'] = False; s['free'] = False
            out.append({'type': 'next', 'say': ''})
        return out

    def press():
        if s['phase'] in ('aboard', 'done'): return None
        s['presses'] += 1
        if s['phase'] == 'hold':
            if not can_move(): return tell('wait', {}, 'Wait for the chair to pass.')
            s['phase'] = 'move'; s['timer'] = k['move']
            if s['x'] > k['clear']: s['spent'] = True
            return tell('move')
        if s['phase'] != 'ready': return None
        w = win()
        if not s['spent'] and -w['early'] <= s['x'] <= w['rough']:
            return board('perfect' if abs(s['x']) <= w['perfect'] else 'good' if s['x'] <= w['clean'] else 'late')
        # With the lift slowed, asking is enough: the liftie loads the next one.
        if s['slowed']: s['queued'] = True; s['note'] = ''; return tell('queued')
        if s['spent'] or s['x'] < -k['lead']: return tell('wait')
        if k.get('patient'): return tell('wait', {}, 'The doors are still closed.')
        out = []
        miss('early', out)
        return out[0]

    # For tests, bots and a skipped boarding: on, now, with the given grade.
    def force(grade='perfect'):
        if s['phase'] in ('aboard', 'done'): return None
        if grade not in grades: grade = 'helped'
        w = win()
        s['x'] = w['clean'] * .8 if grade == 'good' else (w['clean'] + w['rough']) / 2 if grade == 'late' else 0
        s['phase'] = 'ready'; s['spent'] = False
        return board(grade)

    # Everything the timing strip draws, as fractions of its length.
    def cue():
        w = win(); span = k['lead'] + k['out']
        def f(x): return max(0, min(1, (x + k['lead']) / span))
        live = s['phase'] not in ('aboard', 'done') and -k['lead'] <= s['x'] <= k['out']
        return {'at': f(s['x']) if live else None, 'line': f(0), 'from': f(-w['early']), 'clean': f(w['clean']), 'to': f(w['rough']),
                'sweet': [f(-w['perfect']), f(w['perfect'])],
                'open': live and s['phase'] == 'ready' and not s['spent'] and -w['early'] <= s['x'] <= w['rough']}

    # Whether pressing now can do any good, for the look of the button.
    def can():
        return can_move() if s['phase'] == 'hold' else (s['phase'] == 'ready' and (not s['spent'] or s['slowed']))

    def label():
        return 'Move up' if s['phase'] in ('hold', 'move', 'back') else k['verb']

    def hint():
        if s['note'] and not (s['noteOf'] == 'wait' and can()): return s['note']
        if s['phase'] == 'hold': return 'Move up to the load line' if can_move() else 'Wait here until the chair has passed'
        if s['phase'] == 'move': return 'Up to the load line'
        if s['phase'] == 'back': return 'Back to the wait line'
        if s['phase'] == 'ready': return 'Stand still. The liftie has the next ' + _one(kind) if s['queued'] else k['ask']
        return ''

    s.update(step=step, press=press, force=force, cue=cue, win=win, pace=pace, canMove=can_move, can=can, label=label, hint=hint)
    return s


def snapshot(s):
    """The boarding state as JSON.stringify(s) shows it: data fields and the can / label / hint getters, no methods."""
    return {k: (v() if k in _GETTERS else v) for k, v in s.items() if k in _GETTERS or not callable(v)}


# ---------------------------------------------------------------- lifts.js

# Which lift takes a rider back to the top of a run, and the pass that opens its gate. Nursery slopes have a drag
# lift, a button on some mountains and a T-bar on others. The main pistes are served by the chair. The
# itineraries, and the top runs of the highest mountains, start from the gondola.
liftNames = {'button': 'Button lift', 'tbar': 'T-bar', 'chair': 'Chairlift', 'gondola': 'Gondola'}


def drag_kind(c):
    m = _js_mod(_js_number(c.get('mountain', math.nan)), 2)  # a missing mountain is undefined: NaN
    return 'tbar' if m and m == m else 'button'               # NaN % 2 is NaN, which is falsy


def lift_for(c):
    r = c.get('route')                                         # === : route False or '0' is not 0
    if _js_number_is(r, 0) or _js_number_is(r, 4): return drag_kind(c)
    if _js_number_is(r, 3) or (_js_number_is(r, 2) and _js_number(c['m'].get('summit', math.nan)) >= 3000): return 'gondola'
    return 'chair'


# The pass is a keepsake, not a gate: every lift is open from the first day. It counts what the rider has done
# and is upgraded as they ride.
tiers = [{'name': 'Day pass', 'rides': 0}, {'name': 'Week pass', 'rides': 8}, {'name': 'Season pass', 'rides': 30}, {'name': 'Lifetime pass', 'rides': 100}]
_kinds = list(liftNames)


def _no_constant(name): raise ValueError(name)          # JSON.parse has no NaN / Infinity


def create_pass(storage, peaks, key='alpineworld.pass.v1', now=lambda: time.time() * 1000):
    """lifts.js createPass(storage, peaks, key, now). See the module docstring for the shapes."""
    ids = [p['id'] for p in peaks]
    if isinstance(storage, dict):
        get_item, set_item = storage.get, storage.__setitem__
    else:
        get_item, set_item = (lambda k: storage.getItem(k)), (lambda k, v: storage.setItem(k, v))
    st = {'issued': 0, 'rides': {}, 'climbed': 0, 'clean': 0}
    saved = True
    try:
        raw = get_item(key)
        if raw is not None:
            v = json.loads(raw, parse_constant=_no_constant, parse_int=lambda t: _num(int(t)))   # JSON numbers are doubles
            if v is None: raise TypeError('null')                       # v.issued of null throws
            issued, climbed, rides_in = _prop(v, 'issued'), _prop(v, 'climbed'), _prop(v, 'rides')
            if not _finite(issued) or issued < 0 or not _finite(climbed) or climbed < 0 or not isinstance(rides_in, (dict, list)): raise ValueError()
            rides = {}
            for i in ids:
                r = _prop(rides_in, _js_string(i))                      # v.rides[id]: the id as a property key
                if r is None: continue                                  # (an inherited member is a function: it throws below)
                if not isinstance(r, (dict, list)) or any(_prop(r, k) is not None and not (_integer(_prop(r, k)) and _prop(r, k) >= 0) for k in _kinds): raise ValueError()
                rides[_js_string(i)] = {k: (_prop(r, k) or 0) for k in _kinds}
            # Passes from before boarding was timed have no count of clean boardings.
            cl = _prop(v, 'clean')
            st = {'issued': issued, 'rides': rides, 'climbed': climbed, 'clean': cl if _integer(cl) and cl > 0 else 0}
    except Exception:
        saved = False

    def save():
        nonlocal saved
        try: set_item(key, _js_json(st)); saved = True
        except Exception: saved = False

    # s.rides[id]: own rides, or for an id like 'toString' the function every object inherits (truthy, never saved).
    def ride(key):
        r = st['rides'].get(key)
        return _INHERITED if r is None and key in _OBJECT_MEMBERS else r

    # Sums as the JS reduce adds: left to right, in own-key order, each step a double (sum() of floats is not that
    # on Python 3.12+, and Python ints never round).
    def here(r):
        if r is _INHERITED: return math.nan                     # undefined + undefined ...: NaN
        m = 0
        for k in _kinds: m = _num(m + r[k])
        return m

    def total():
        n = 0
        for key in _own_keys(st['rides']): n = _num(n + here(st['rides'][key]))
        return n

    def by(k):
        m = 0
        for key in _own_keys(st['rides']): m = _num(m + st['rides'][key][k])
        return m

    def tier_of(n):
        for t in reversed(tiers):
            if n >= t['rides']: return t
        return None

    def view():
        n = total(); tier = tier_of(n); i = tiers.index(tier); nxt = tiers[i + 1] if i + 1 < len(tiers) else None
        # The number on the card comes from the moment it was first scanned.
        iss = st['issued']
        number = ('AW ' + str(_to_int32(1e6 + _js_mod(iss, 9e5)))[1:4] + ' ' + str(int(1e6 + _js_mod(_to_int32(iss / 9e5), 9e5)))[-3:]) if iss and iss == iss else ''
        return {'number': number, 'issued': iss, 'total': n, 'climbed': _js_round(st['climbed']), 'tier': tier['name'], 'level': i,
                'next': {'name': nxt['name'], 'left': nxt['rides'] - n} if nxt else None,
                'resorts': [x for x in ids if ride(_js_string(x))], 'count': len(ids),
                'by': {k: by(k) for k in _kinds}, 'clean': st['clean'], 'saved': saved}

    # One ride through the gate. Returns what the reader would show.
    def scan(peakId, kind, metres):
        if not _includes(ids, peakId) or kind not in _kinds or not isinstance(metres, (int, float)) or not (0 < metres < 5000): return {'ok': False}
        key = _js_string(peakId)
        before = tier_of(total()); first = not ride(key)
        if not st['issued'] or st['issued'] != st['issued']:
            st['issued'] = _js_max(1, _js_floor(now()))                # Math.floor(null) is 0, so a null clock gives 1
        r = ride(key)
        if r is None: r = st['rides'][key] = {k: 0 for k in _kinds}
        if r is not _INHERITED: r[kind] = _num(r[kind] + 1)      # (JS sets NaN on the inherited function: nothing saved)
        st['climbed'] = _num(st['climbed'] + metres)
        save()
        after = tier_of(total())
        return {'ok': True, 'first': first, 'here': here(r), 'total': total(), 'tier': after['name'], 'upgraded': after is not before}

    # Got on first time and in time, without the liftie slowing the lift.
    def clean():
        st['clean'] = _num(st['clean'] + 1)
        save()
        return st['clean']

    return SimpleNamespace(view=view, scan=scan, clean=clean)


# ---------------------------------------------------------------- lift-plan.js

def _clamp(x, a=0, b=1): return min(b, max(a, x))


REACH = 3.45 + .75          # trails.js `reach`: beyond this, measured from the piste edge, no rider ever stands
# The two chair tracks either side of the tower line (the bullwheel radius), and how much each rope hangs
# mid-span: more on the loaded side going up.
radius, sag = 2.32, {'loaded': 6.2, 'slack': 4.9}
# Towers 56 m apart, the rope 13.8 m over the snow at each, the chairs at least 7.5 m over it between them.
spanLength, height, clearance = 56, 13.8, 7.5
_step, _outs, _spans = 8, [6.7, 8.2, 9.7, 11.2], [6, 5, 7]
# What the 2.9 lift was everywhere: right, top station 52 m down, six spans, 6.7 m out.
legacy = {'side': 1, 'from': 52, 'spans': 6, 'out': 6.7}
# Tower foot: cross slope (rise per metre outward over 5 m), and the height range under its 1.65 m plinth.
# Station and queue ground: the plane through it, and how far the snow strays from that plane. Where nothing
# fits, the same search again with every limit eased by `eased`.
limits = {'foot': {'low': -.45, 'high': 1.15, 'range': 2.8}, 'station': {'across': [-.55, 1.1], 'along': .8, 'res': 1.05},
          'queue': {'across': [-.75, 1.3], 'res': 2.3}, 'rise': 4.5}
eased = 1.3
# The summit gondola's ropes (scenery.js Lift): tower at (-69, 87), end at (51, -7), 2.76 m either side.
_summit = {'x': -69, 'd': 87, 'ex': 120, 'ed': -94, 'gap': 2.76}
_plans = OrderedDict()          # id(course) -> (course, plan), the most recently asked last
_PLANS_KEPT = 32


def _hash(a, b):
    v = js_sin(a * 12.9898 + b * 78.233) * 43758.5453
    return v - math.floor(v)


def lift_plan(c):
    """lift-plan.js liftPlan(c): the plan for a course, cached on it (here: on the last _PLANS_KEPT courses asked about)."""
    got = _plans.get(id(c))
    if got is None or got[0] is not c:
        p = _plan(c, 1) or _plan(c, eased) or _plan(c, 0)
        got = _plans[id(c)] = (c, p)
        while len(_plans) > _PLANS_KEPT: _plans.popitem(last=False)
    _plans.move_to_end(id(c))
    return got[1]


def _plan(c, e):
    """`e` eases the limits; 0 is the last resort: the 2.9 line, whatever it meets."""
    q = e or 1; F, S, Q = limits['foot'], limits['station'], limits['queue']
    foot = {'low': F['low'] * q, 'high': F['high'] * q, 'range': F['range'] * q}; rise = limits['rise'] * q
    station = {'across': [v * q for v in S['across']], 'along': S['along'] * q, 'res': S['res'] * q, 'name': 'steep ground for a station'}
    queue = {'across': [v * q for v in Q['across']], 'res': Q['res'] * q, 'name': 'no room for the queue'}
    L = c['length']; H = c['heightAt']; center = c['center']; half = c['half']
    def edge(s, d): return center(d) + s * half(d)
    def off(x, d): return abs(x - center(d)) - half(d)
    memo = {}
    def seen(k, f):
        v = memo.get(k)
        if v is None: v = memo[k] = f()
        return v
    # The drag lift and the gondola: which side they are on and the stretch they take there.
    busy = []
    tow = c.get('tow')
    if tow: busy.append({'s': _sign(tow['at'](tow['d1']) - center(tow['d1'])) or -1, 'a': tow['d0'] - 24, 'b': tow['d1'] + 16, 'why': 'drag lift'})
    g = c.get('lift')
    if g and g.get('T') and g.get('M'):
        T, M = g['T'], g['M']
        busy.append({'s': _sign(T['x'] - center(T['d'])) or -1, 'a': min(T['d'], M['d']) - 30, 'b': max(T['d'], M['d']) + 40, 'why': 'gondola'})
    for b in busy:
        if b['s'] != b['s']: b['s'] = -1                      # Math.sign(NaN) || -1 is -1 (NaN is falsy in JS, not in Python)
    # Below the start arch and its trail board, and clear of the finish area.
    top, bottom = 44, L - 60

    def to_summit(x, d):
        sm = _summit
        t = _clamp(((x - sm['x']) * sm['ex'] + (d - sm['d']) * sm['ed']) / (sm['ex'] ** 2 + sm['ed'] ** 2))
        return _js_hypot(sm['x'] + sm['ex'] * t - x, sm['d'] + sm['ed'] * t - d) - sm['gap']

    # A tower at (x, d) on side s: 0 is good, more is worse, and where it cannot stand, what is in the way (a string).
    def tower(s, x, d):
        def f():
            def h(u): return H(x + s * u, d)
            y = h(0); sl = (h(2.5) - h(-2.5)) / 5
            fs = [y, h(-1), h(1), H(x, d - 1), H(x, d + 1)]; rng = max(fs) - min(fs)
            if sl > foot['high']: return 'a rock wall'
            if sl < foot['low']: return 'a drop'
            if rng > foot['range']: return 'broken ground'
            if to_summit(x, d) < 12: return 'the summit gondola'
            return max(0, sl - .95) * 6 + max(0, -.25 - sl) * 6 + max(0, rng - 2.2) * 2
        return seen(('t', s, d, _to_fixed2(x)), f)

    # A plane through the ground across (u outward from x) and along (w down the run).
    def flat(s, x, d, us, ws, lim):
        P = []
        for u in us:
            for w in ws: P.append((u, w, H(x + s * u, d + w)))
        n = len(P)
        mu = mw = my = 0
        for u, w, y in P: mu += u / n; mw += w / n; my += y / n
        uu = ww = uw = uy = wy = 0
        for u, w, y in P:
            uu += (u - mu) ** 2; ww += (w - mw) ** 2; uw += (u - mu) * (w - mw); uy += (u - mu) * (y - my); wy += (w - mw) * (y - my)
        det = uu * ww - uw * uw; a = (uy * ww - wy * uw) / det; b = (wy * uu - uy * uw) / det
        res = 0
        for u, w, y in P: res = max(res, abs(y - my - a * (u - mu) - b * (w - mw)))
        if a < lim['across'][0] or a > lim['across'][1] or res > lim['res'] or abs(b) > lim.get('along', 9): return lim['name']
        return max(0, a - .8) * 3 + max(0, -.2 - a) * 3 + max(0, res - .6 * lim['res']) * 3

    # The top station and its attendant; the bottom station with the loading gates, both huts, the queue lanes
    # and the walker's path, all on the outside.
    def upper(s, x, d): return seen(('u', s, d, _to_fixed2(x)), lambda: flat(s, x, d, [-3, 0, 2, 4.5], [-4, 0, 4], station))

    def lower(s, x, d):
        def f():
            a = flat(s, x, d, [-3, 0, 3], [-3, 0, 3], station)
            b = a if isinstance(a, str) else flat(s, x, d, [2, 5, 8, 11, 14], [-8, -2, 4], queue)
            return b if isinstance(b, str) else a + b
        return seen(('l', s, d, _to_fixed2(x)), f)

    # What the run's shape asks for, as metres across or down the run.
    ident = c.get('identity') or {}
    shape = ident.get('shape') or ''
    want = 'dam' if re.search('lake|dam', shape) else 'uphill' if re.search('traverse|sidehill|road|ledge|buttress', shape) else \
        'runout' if re.search('couloir|chute|funnel|gap|serac|avalanche|icefall', shape) else ''
    # The end of the steepest 60 m of the signature (a couloir's run-out starts there), and the head of its
    # flattest (a frozen lake: the dam stands where the flat begins), along the centre line.
    steep = dam = None
    if want in ('runout', 'dam'):
        mid = c['middle']
        a = ident.get('from'); a = 110 if a is None else a
        b = ident.get('to'); b = L - 90 if b is None else b
        def gr(u): return (mid(u - 10) - mid(u + 10)) / 20
        hi, lo, still = -1, 1e9, a
        d = a
        while d <= b - 60:
            k = (mid(d) - mid(d + 60)) / 60
            if k > hi: hi = k; steep = d + 60
            if k < lo: lo = k; still = d + 30
            d += 10
        dam = still
        while dam > a and gr(dam - 10) < gr(still) + .06: dam -= 10

    def higher(s, d): return seen(('h', s, d), lambda: H(edge(s, d) + s * 8, d) - H(edge(-s, d) - s * 8, d))
    # The run's own leaning, the same in every mode: a side and a place.
    lean = -1 if math.floor(c['seed'] / 123) % 2 else 1
    place = _hash(c['seed'] * .317, 4.1)
    # (A run-out with no 60 m to measure leaves `steep` null, which JS arithmetic reads as 0.)
    target = dam - 60 if want == 'dam' else (steep if steep is not None else 0) if want == 'runout' else top + place * max(0, min(L * .5, 1000) - top)

    # The towers of a candidate, pushed out where a straight span cuts the corner of a bend toward the piste.
    def short(s, o, d):
        def f():
            a = edge(s, d) + s * o; b = edge(s, d + spanLength) + s * o
            need = 0
            for j in range(15):
                t = j / 14; u = d + spanLength * t; need = max(need, REACH + .3 - off(a + (b - a) * t - s * radius, u))
            return need
        return seen(('n', s, o, d), f)

    def line(s, d0, n, o):
        nodes = []
        for k in range(n + 1):
            d = d0 + k * spanLength
            p1 = short(s, o, d - spanLength) if k else 0
            p2 = short(s, o, d) if k < n else 0
            nodes.append({'d': d, 'x': edge(s, d) + s * (o + max(p1, p2))})
        return nodes

    # What a candidate costs whatever the ground: its side, its place, its length and how far out it stands.
    def plain(s, d0, n, o): return (o - _outs[0]) * .35 + abs(n - 6) * .8 + (0 if s == lean else 2.2) + abs(d0 - target) / 160
    least = -3 if want == 'uphill' else 0

    # With the towers, the line and what the run's shape wants.
    def cost(s, d0, n, o):
        d1 = d0 + n * spanLength; why = []
        for b in busy:
            if b['s'] == s and d1 + 12 > b['a'] and d0 - 8 < b['b']: return {'fault': 'the ' + b['why']}
        nodes = line(s, d0, n, o)
        v = plain(s, d0, n, o)
        for p in nodes:
            t = tower(s, p['x'], p['d'])
            if isinstance(t, str): return {'fault': t}
            v += t
        # Pushed out on a bend: a little worse.
        for p in nodes: v += max(0, off(p['x'], p['d']) - o - 1) * .5
        if want == 'uphill':
            k = 0
            for p in nodes: k += higher(s, p['d']) / len(nodes)
            v -= 3 * _clamp(k / 4, -1, 1)
            if k > .5: why.append('uphill side')
        elif want == 'runout' and steep is not None:
            v += 3 * _clamp((steep - d0) / 250)
            if d0 >= steep - 20: why.append('along the run-out')
        elif want == 'dam' and dam is not None:
            ms = max(0, d0 + 15 - (dam - 30), (dam + 60) - (d1 - 15))
            v += 3 * _clamp(ms / 150)
            if not ms: why.append('beside the dam and lake')
        return {'s': s, 'd0': d0, 'd1': d1, 'n': n, 'o': o, 'nodes': nodes, 'v': v, 'why': why}

    # Raise each span until both tracks clear the snow; a line whose towers would have to stand much taller is
    # out. `strict` False (the last resort) surveys the line all the same.
    def check(k, strict=True):
        ys = [H(p['x'], p['d']) + height for p in k['nodes']]; base = list(ys)
        for i in range(1, len(k['nodes'])):
            a, b = k['nodes'][i - 1], k['nodes'][i]
            up = 0
            for j in range(29):
                t = j / 28; x = a['x'] + (b['x'] - a['x']) * t; d = a['d'] + (b['d'] - a['d']) * t; y = ys[i - 1] + (ys[i] - ys[i - 1]) * t
                for ee in (-1, 1):
                    if off(x + ee * radius, d) < REACH:
                        k['fault'] = 'the band a rider can reach'
                        if strict: return False
                    up = max(up, H(x + ee * radius, d) + clearance + sag['loaded'] * t * (1 - t) - y)
            ys[i - 1] += up; ys[i] += up
        k['ys'] = ys
        k['rise'] = max(y - base[i] for i, y in enumerate(ys))
        if k['rise'] > rise: k['fault'] = 'banks above the chairs'
        return k['rise'] <= rise

    # With them: the stations, the queue and the survey of every span.
    def full(k):
        u = upper(k['s'], k['nodes'][0]['x'], k['d0'])
        l = u if isinstance(u, str) else lower(k['s'], k['nodes'][k['n']]['x'], k['d1'])
        if isinstance(l, str): k['fault'] = l; return math.inf
        return k['v'] + u + l if check(k) else math.inf

    # Why a line cannot stand there (None: it can, it is only worse).
    def fault(s, d0, n, o):
        k = cost(s, d0, n, o)
        return k.get('fault') or (None if full(k) < math.inf else k.get('fault'))

    # In words, for the notes: what the shape asked for, and what kept the lift off the run's own side and away
    # from its own place.
    def done(k, why):
        say = list(why)
        def name(s): return 'right' if s > 0 else 'left'
        if e and not re.search('park', ','.join(why)):
            if k['s'] != lean:
                f = fault(lean, k['d0'], k['n'], k['o'])
                say.append(f"{name(lean)} side {'has ' + f + ' there' if f else 'fits less well there'}")
            else: say.append(f'its own {name(lean)} side')
            t = top + _step * _js_round((target - top) / _step)
            if not want and abs(k['d0'] - t) > 100:
                f = fault(k['s'], t, 6, k['o'])
                say.append(f"{f if f else 'a worse fit'} at its own place ({_js_num(t)} m)")
        return {'eased': e != 1, 'side': k['s'], 'from': k['d0'], 'to': k['d1'], 'spans': k['n'], 'out': k['o'], 'rise': k['rise'],
                'nodes': [{'x': p['x'], 'd': p['d'], 'y': k['ys'][i]} for i, p in enumerate(k['nodes'])], 'why': '; '.join(say)}

    # The park keeps the 2.9 lift where it still fits.
    if c.get('mode') == 'park':
        k = cost(legacy['side'], legacy['from'], legacy['spans'], legacy['out'])
        if not k.get('fault') and full(k) < math.inf: return done(k, ['park: the 2.9 line'])
    cands = []
    for s in (1, -1):
        for n in _spans:
            for o in _outs:
                d0 = top
                while d0 + n * spanLength <= bottom:
                    # Not where the drag lift or the gondola already stands on that side.
                    if not any(b['s'] == s and d0 + n * spanLength + 12 > b['a'] and d0 - 8 < b['b'] for b in busy):
                        cands.append((plain(s, d0, n, o) + least, s, d0, n, o))
                    d0 += _step
    cands.sort()
    # Best first, and stop once nothing left can beat the best found.
    best, bv = None, math.inf
    for qb, s, d0, n, o in cands:
        if qb >= bv: break
        k = cost(s, d0, n, o)
        if k.get('fault') or k['v'] >= bv: continue
        v = full(k)
        if v < bv: bv = v; best = k
    if best: return done(best, best['why'] + ['steep banks, limits eased'] if e > 1 else best['why'])
    if e: return None
    # Nothing fits even so (a made-up course): the 2.9 line, surveyed as ever.
    k = {'d0': legacy['from'], 'd1': legacy['from'] + legacy['spans'] * spanLength, 'n': legacy['spans'], 'o': legacy['out'], 's': legacy['side'],
         'nodes': line(1, legacy['from'], legacy['spans'], legacy['out'])}
    check(k, False)
    return done(k, ['nothing else fits'])


# JS names, for a reader diffing against the original.
createBoarding, createPass, dragKind, liftFor, liftPlan = create_boarding, create_pass, drag_kind, lift_for, lift_plan


if __name__ == '__main__':                      # python -I vento_lifts.py : hand-derived checks against the JS
    # Boarding: a rider who never presses is loaded by the liftie after three misses.
    for kind in ('button', 'tbar', 'chair', 'gondola'):
        s = create_boarding(kind=kind, seed=7); ev = []
        for _ in range(4000):
            ev += s['step'](1 / 60)
            if s['phase'] == 'done': break
        types = [e['type'] for e in ev]
        assert s['phase'] == 'done' and s['grade'] == 'helped' and s['misses'] == 3 and s['slowed'] and s['auto'], (kind, s['misses'], types)
        assert 'slow' in types and 'auto' in types and types[-1] == 'done', types
    # Pressing as the carrier reaches the line is perfect; a press far too early is a miss (or a wait for a cabin).
    for kind in ('button', 'chair', 'gondola'):
        s = create_boarding(kind=kind, seed=3); got = None
        for _ in range(4000):
            if s['phase'] == 'hold' and s['can'](): s['press']()
            if s['phase'] == 'ready' and s['x'] >= -.02 and got is None: got = s['press']()
            s['step'](1 / 120)
            if s['phase'] == 'done': break
        assert got and got['type'] == 'perfect' and got['clean'] and s['grade'] == 'perfect', (kind, got)
    s = create_boarding(kind='button', seed=3); s['x'] = -3
    assert s['press']()['type'] == 'early' and s['spent'] and s['misses'] == 1
    s = create_boarding(kind='gondola', seed=3); s['x'] = -1.4
    assert s['press']() == {'type': 'wait', 'say': 'The doors are still closed.'}
    s = create_boarding(kind='tbar', seed=1)
    assert s['force']('late')['say'] in ('Late grab. Hold tight!', 'That one tugged. Hang on!') and s['label']() == 'Grab'
    assert create_boarding(kind='nope')['kind'] == 'chair' and create_boarding()['hint']() == 'Wait here until the chair has passed'
    # The pass: tiers go up at 8, 30 and 100 rides, and the card is saved as JSON.
    store = {}
    p = create_pass(store, [{'id': 'vento'}, {'id': 'arolla'}], now=lambda: 1766160000000)
    ups = [p.scan('vento' if i % 3 else 'arolla', _kinds[i % 4], 250.5)['upgraded'] for i in range(100)]
    assert [i for i, u in enumerate(ups) if u] == [7, 29, 99] and p.view()['tier'] == 'Lifetime pass'
    assert p.scan('nowhere', 'chair', 10) == {'ok': False} and p.scan('vento', 'chair', 5000) == {'ok': False}
    v = p.view(); assert v['climbed'] == 25050 and v['number'] == 'AW 000 400' and json.loads(store['alpineworld.pass.v1'])['climbed'] == 25050
    assert create_pass(store, [{'id': 'vento'}]).view()['total'] == 66 and not create_pass({'alpineworld.pass.v1': '{'}, []).view()['saved']
    assert lift_for({'mountain': 1, 'route': 0, 'm': {'summit': 3420}}) == 'tbar' and lift_for({'mountain': 1, 'route': 2, 'm': {'summit': 3420}}) == 'gondola'
    # Lift plan on a made-up even slope: the lift fits on the run's own side and clears the reach band.
    c = dict(length=1200, seed=131, mode='race', identity=None, tow=None, lift=None,
             center=lambda d: 0, half=lambda d: 16, middle=lambda d: -.3 * d, heightAt=lambda x, d: -.3 * d + .12 * abs(x))
    plan = lift_plan(c)
    assert plan is lift_plan(c) and not plan['eased'] and plan['side'] == -1 and plan['spans'] == 6 and plan['rise'] <= 4.5, plan
    assert all(abs(p['x']) - 16 - radius > REACH for p in plan['nodes']) and plan['why'] == 'its own left side', plan     # seed 131: lean left
    wall = dict(c, heightAt=lambda x, d: -.3 * d + 3 * abs(x))
    assert lift_plan(wall)['why'] == 'nothing else fits' and lift_plan(wall)['from'] == 52
    # The cache keeps the last 32 courses, the newest asked about included, and no more.
    shorts = [dict(c, length=300) for _ in range(40)]
    first = [lift_plan(x) for x in shorts]
    assert len(_plans) == _PLANS_KEPT and lift_plan(shorts[-1]) is first[-1]
    assert lift_plan(shorts[0]) is not first[0] and lift_plan(shorts[0]) == first[0]
    # fdlibm's tables, and V8's last bits: Math.sin(-4965*.317*12.9898 + 4.1*78.233)*43758.5453 % 1 in node 24.
    assert _IPIO2[:3] + _IPIO2[-2:] == [0xA2F983, 0x6E4E44, 0x1529FC, 0x60E27B, 0xC08C6B] and _PIO2[:2] == [1.57079625129699707031, 7.54978941586159635335e-08]
    assert _hash(-4965 * .317, 4.1) == 0.8954029827800696 and js_sin(1e22) == -0.8522008497671888 and js_sin(-0.0) == 0 and _js_hypot(3, 4) == 5
    # Only ASCII digits are digits to JS; and what every object inherits is found by name.
    assert _js_number('٣') != _js_number('٣') and _js_number('３') != _js_number('３') and not _is_index('²') and _own_keys({'٣': 1, '3': 2}) == ['3', '٣']
    p = create_pass({}, [{'id': 'toString'}, {'id': '²'}], now=lambda: 5)
    assert p.view()['resorts'] == ['toString'] and p.scan('toString', 'chair', 10)['here'] != p.scan('²', 'chair', 10)['here']
    assert not create_pass({'alpineworld.pass.v1': '{"issued":1,"rides":{},"climbed":0}'}, [{'id': 'valueOf'}]).view()['saved']
    print('vento_lifts self-check ok: plan left side from %g m to %g m, %d towers; three misses then helped on every lift; pass tiers at 8/30/100'
          % (plan['from'], plan['to'], len(plan['nodes'])))
