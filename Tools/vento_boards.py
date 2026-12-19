"""The original game's leaderboards on this device (AlpineWorld 2.10, src/boards.js, boards-29.js, with the bits of
goals.js and save.js they need), ported for the Unreal playable.

Units are the original's: times in seconds, park scores in points, jump heights in metres. Nothing here draws or
goes online. Every function takes the storage it reads, as boards.js does.

Storage: `s` is any dict-like store of str -> str (default: the module's in-memory dict `store`) standing in for
the browser's localStorage. It holds the SAME keys with the SAME JSON text values as the web game writes, so a
saved store can be moved either way: values are written as JSON.stringify writes them (no spaces, numbers as JS
prints them, integer-like object keys first) and read as JSON.parse reads them (NaN/Infinity words refused).
Keys: aw2.name, aw2.nickname (read only), aw2.top.<id>.<route>.<mode>.<board>, aw2.jumps.<id>.<board>,
aw2.ref29, and the save.js bests aw2.best.... (read only).

Ported in full from boards.js: today, dateText, cleanName, nameOf, setName, askName, who, nameHint, nameKey,
nameMax, lineOf (save.js), lineNow, bestOf, keptMedal, keptKnown, keptSoon, medalKnown, medalSoon, refKey, refMost,
parseBest, topKey, addRun, board, dayNote, valueText, keepGhosts, jumpKey, leastJump, jumps, highest, heightText,
jumpRun, summary, earlierLine; with save.js recordKey, day.js parseDay (+ the hour clocks and sky labels dayNote
shows), goals.js targets/medal/targetsKnown/medalNames, boards-29.js modes29/par29/jumps29 (copied verbatim), the
trails.js mountain list (id, name, snow, runs, more, all) and config.js modes.
Python names are snake_case (add_run, best_of, kept_medal, ...); every stored or returned dict keeps the JS keys.

Data shapes:
  course `c`: a dict with the fields of a trails.js makeCourse course that this file reads: mountain (index), m
    (the mountain: {'id','name'}), route, mode, tuning (the 7 studio values in makeCourse's order: powder, trees,
    pitch, bends, jumps, moguls, gates), dayKey ('' or 'h-s', 'h-sn' at night), line, layout (park; truthy for a
    2.10 park, {'jumps': n} for goals.targets), rolls (list; park), kicker (park). keptMedal also takes an object
    with `m` (one of MOUNTAINS, by identity, as the JS uses indexOf) instead of `mountain`. Give the same tuning
    wherever one piste's medal is asked: a 2.9 reference is kept under a key holding the tuning values, so a
    course without tuning (as the JS leaderboard asks, boards-view.js 33) and the full makeCourse one (home.js 110,
    117) ride and keep it twice.
  player: {'board': bool, 'prefs': {'assist': bool, 'trickassist': bool}} (main.js player).
  get(key) for best_of: reads a best, as main.js read() does; here it is handed the whole store key ('aw2.best...',
    record_key adds the 'aw2.' that save.js write/read add) and returns the stored number, or None.
  dates: today(now) takes `now` as a datetime/date or JS milliseconds since 1970 (read as local time, as new
    Date(ms): whole milliseconds, cut toward zero; NaN, an infinity or past 8.64e15 ms is an Invalid Date, shown
    'NaN-NaN-NaN'); add_run / jump_run take `now` for their default date (and jump_run its default id, ms in base
    36, where a `now` that is no time raises ValueError).
Injected, because they ride the reference rider (goals.js / physics.js are not ported here):
  par(course, board) -> seconds or 0: goals.js par(). Needed for a timed course's current-line medal (when
    keptMedal's `now` is not given) and for a 2.9 reference that must be ridden (a studio piste or a snow report).
  make_old(n, route, tuning, mode, day) -> course: the piste as 2.9 built it, i.e. trails.js
    makeCourse(n, route, tuning, mode, parseDay(day), 1), with its 'seed' (and whatever `par` reads); for a park
    it needs 'rolls' (list) and 'kicker'. As boards.js ref29 old() does, par/ride are handed a copy whose seed is
    'line1.' + seed, so a par that caches as goals.js does (by seed, mode, board, tuning values, dayKey) never takes
    the 2.9 piste for today's (trails.js gives both lines one seed).
  ride(course, board) -> {'run': run(until) -> bool, 'done': () -> par}: goals.js ride(), for kept_soon; default:
    par() at once.
  soon(key, start, live) -> result: goals.js soon() (background slices); default soon_now() runs the job at once.
  par_known(c, board) -> bool: whether goals.js's par cache already holds this course (targetsKnown); default no.
  par_soon(c, board, live): goals.js parSoon(), for medal_soon; default nothing.
  make_course(n, route, tuning, mode) for line_now(): default: LINE_VERSION (identity.js lineVersion), which is
    what lineOf(makeCourse(0, 4, {}, 'free')) gives.
shortcut: the module-level `store` getter wrapper and its private-window try/catch (boards.js lines 16-24: store,
  json, put, keys) are a dict here; a store that raises is still caught as the JS catches it.
shortcut: String.prototype.localeCompare (the tie-break on dates in order/byHeight, boards.js 182, 250) is plain
  code-point order. The game only writes today()'s 'YYYY-MM-DD' dates (or '') there, where the two agree; any other
  `t` (a date passed to add_run/jump_run, or found in a store) may order differently from ICU collation (e.g. 'a'
  vs 'E', 'B' vs '_x', accented letters), and the top ten and its stored text then differ from the JS.
shortcut: today() reads local time through the OS's time-zone rules (Python's datetime.fromtimestamp) where node
  uses ICU's. From 1970 on they agree in every zone tried; before that they can differ where the two hold different
  old rules (e.g. Europe/Amsterdam before 1937). Dates outside years 1-9999 (JS goes to 275760) raise, and so do
  times before 1970 on Windows (its fromtimestamp refuses them). The game only asks for now.
shortcut: Promises (keptSoon, medalSoon, goals.js soon/parSoon) are plain calls: kept_soon returns what soon()
  returns, or None where the JS resolves at once; medal_soon returns the two results in a list.
shortcut: cleanName's \\p{C} uses Python's unicodedata (Unicode 14.0 on 3.11, 15.1 on 3.13) where the browser
  uses its own (node 24: ICU 78, Unicode 17.0). Every code point assigned after Python's version (newer emoji and
  scripts) is unassigned (Cn, so \\p{C}) to Python and is stripped here but kept by node: 9988 code points on 3.13,
  15097 on 3.11 against node 24. Every code point Python knows is treated exactly as node does (the NFC,
  whitespace and trim steps too); test_vento_boards check_name_chars checks this over all of Unicode.
"""
import datetime as _dt
import json
import math
import re
import time
import unicodedata
from decimal import Decimal, ROUND_HALF_UP
from functools import cmp_to_key


class _Undefined:
    """JS `undefined` where it differs from null (None): a missing default, an out-of-range index."""
    __slots__ = ()
    def __repr__(self): return 'undefined'
    def __bool__(self): return False


UNDEFINED = _Undefined()

MOUNTAINS = [
    dict(id="vento", name="Vento", snow=19, runs=[["Suncrest",1020],["Falcon Ridge",1490],["La Rocca",1670],["Canalone",1760],["Strada del Bosco",2620]], more=[["Lariceto",1840],["Giro del Sasso",2160]]),
    dict(id="arolla", name="Arolla", snow=12, runs=[["Glacier View",1190],["Blue Ice",1380],["La Face",2080],["Sérac",2240],["Chemin des Mayens",2840]], more=[["La Valse",2240],["Le Bisse",1960]]),
    dict(id="kestrel", name="Kestrel", snow=27, runs=[["Golden Mile",1530],["Cedar Run",1820],["Grizzly Bowl",1910],["Avalanche Path",2050],["Homesteader",2760]], more=[["Bighorn Bend",1980],["Chinook",2310]]),
    dict(id="asahi", name="Asahi", snow=46, runs=[["Birch Path",870],["Snow Garden",1470],["White Fox",1660],["Kitakaze",1790],["Yukimichi",2480]], more=[["Tsuzura",1560],["Hayate",1940]]),
    dict(id="lumiere", name="Lumière", snow=16, runs=[["Rosée",940],["Vallon Blanc",1720],["Aiguille",2280],["Couloir Nord",2360],["Route du Lac",2900]], more=[["Le Toboggan",2060],["L’Écharpe",2420]]),
    dict(id="boreal", name="Boreal", snow=23, runs=[["North Star",1130],["Polar Line",1370],["Midnight",1700],["Fjordfall",1880],["Lantern Trail",2540]], more=[["Reindeer Bend",1760],["Snow Owl",1620]]),
    dict(id="tasman", name="Tasman", snow=31, runs=[["Tussock",1210],["Kea Traverse",1640],["Icefall",2150],["The Nor’wester",2420],["Musterer’s Track",2700]], more=[["Merino",2120],["The Southerly",2280]]),
    dict(id="cairn", name="Cairn", snow=22, runs=[["Heather Way",980],["The Corrie",1350],["Ptarmigan",1580],["Headwall",1690],["Drovers’ Road",2380]], more=[["Burnside",1460],["Stalkers’ Path",1780]]),
    dict(id="condor", name="Cóndor", snow=14, runs=[["Altiplano",1360],["Las Águilas",1810],["Cornisa",2190],["El Embudo",2480],["Camino del Valle",3100]], more=[["Curva del Puma",2380],["Viento Blanco",2640]]),
]
MODES = {"race":"Time trial","slalom":"Slalom","downhill":"Downhill","cross":"Cross","glade":"Tree run","bumps":"Moguls","park":"Snow park","free":"Free ride"}
HOURS = [{"id":"first","label":"First chair","clock":"08:40"},{"id":"morning","label":"Mid-morning","clock":"10:30"},{"id":"noon","label":"Midday","clock":"12:30"},{"id":"afternoon","label":"Afternoon","clock":"14:45"},{"id":"last","label":"Last lift","clock":"16:20"}]
SKIES = [{"id":"clear","label":"Bluebird"},{"id":"cloud","label":"Overcast"},{"id":"snow","label":"Snowing"},{"id":"thaw","label":"Spring thaw"},{"id":"frost","label":"Hard frost"}]
MODES29 = ["race","slalom","downhill","cross","glade","bumps"]
PAR29 = {
    "vento": [[57.992,60.633,59.95,62.625,51.6,53.967,57.775,60.558,56.383,59.1,80.483,83.042],[73.892,76.933,74.958,78.233,63.992,66.992,71.033,74.325,68.267,71.608,104.175,107.158],[84.458,87.067,77.192,81.608,66.95,70,73.508,76.467,70.5,73.925,105.125,107.967],[99.092,99.608,82.117,85.025,70.758,73.133,77.717,80.133,76.225,78.642,110.742,112.942],[159.158,169.683,174.65,186.858,146.2,155.025,165.733,177.4,158.492,169.158,252.725,264.325]],
    "arolla": [[58.508,61.233,64.133,79.05,54.433,56.95,59.783,62.583,58.025,60.775,84.592,86.633],[64.275,66.633,66.65,71.95,56.5,58.867,61.508,64.05,59.767,62.417,87.225,89.275],[103.75,103.892,91.592,96.092,78.108,81.692,84.167,88.042,81.017,85.167,125.592,128.683],[124.442,128.925,100.325,102.483,84.775,88.208,91.675,95.083,88.375,91.975,129.892,133.05],[148.833,157.425,168.667,184.942,137.892,144.8,153.967,162.875,147.883,156.442,226.275,233.792]],
    "kestrel": [[78.383,81.967,83.858,88.333,70.967,74.283,78.842,82.542,76.367,80.242,115.283,118.883],[87.825,91.292,89.683,93.408,76.075,79.45,83.633,87.475,80.975,84.983,124.35,127.617],[98.583,98.967,86.517,90.508,75.025,78.35,80.942,84.3,78.342,82.125,117.925,121.1],[113.358,114.917,94.95,97.708,83.033,85.117,89.7,91.867,87.642,89.933,131.983,133.708],[161.392,171.25,175.883,187.4,147.492,155.325,167.933,178.133,159.692,169.458,252.592,262.9]],
    "asahi": [[52.625,54.95,55.075,57.508,49.142,50.967,54.242,56.467,51.767,54.025,76.592,78.933],[77.042,80.117,77.358,80.533,69.608,71.925,74.475,77.683,72.783,76.008,109.025,111.942],[87.192,88.983,79.542,82.742,71.733,74.183,77.275,80.4,74.458,77.617,113.492,116.242],[105.908,106.717,90.558,91.592,81.025,81.167,87.758,88.133,85.667,86.025,127.575,127.325],[174.542,186.508,189.967,203.775,162.058,170.3,182.1,195.333,172.508,183.725,282.417,297.55]],
    "lumiere": [[49.117,51.392,52.658,54.983,46.075,48.108,50.683,52.883,49.158,51.467,72.342,74.542],[80.675,84.033,86.017,89.358,71.058,74.358,77.625,81.142,75.425,79.217,116.033,119.3],[109.2,112.542,101.483,106.058,86.975,91.175,94.7,99.267,91.308,96.008,143.3,147.183],[142.642,140.667,108.367,110.767,92.867,96.558,99.75,103.617,97.583,101.542,149.608,153.867],[160.717,171.225,177.742,189.742,147.367,156.092,165.75,175.842,159.492,169.725,261.917,272.642]],
    "boreal": [[59.725,62.433,62.858,65.525,54.217,56.617,60.15,62.875,58.267,61.192,83.625,86.042],[65.767,68.242,67.45,70.383,57.858,60.192,64.242,66.65,61.183,63.817,90.083,92.375],[86.45,87.45,77.492,80.442,65.917,68.642,72.158,75.05,70,73.05,103.358,106.4],[104.475,107.708,85.875,88.608,74.908,76.825,81.433,83.433,78.95,81.042,113.908,115.492],[147.917,156.592,163.125,173.175,135.525,142.183,153.7,163.2,147.067,155.933,223.8,235.458]],
    "tasman": [[63.425,66.508,68.425,71.542,58.483,61.167,65.7,68.65,62.783,65.967,94.1,97.183],[79.883,83.292,82.1,85.725,71.233,74.342,77.7,81.383,75.667,79.4,114.65,117.742],[106.667,109.508,97.9,102.217,87.558,91.042,91.783,96.217,89.608,94.067,138.417,142.742],[141.45,141.075,111.767,114.967,98.433,100.542,106.383,108.825,103.675,106.267,156.367,159.367],[160.783,171.067,176.45,187.158,149.333,157.208,167.042,177.5,160.183,170.217,261.217,272.842]],
    "cairn": [[55.6,58.383,57.992,60.692,50.208,52.442,56.675,59.525,54.275,57.05,78.342,80.917],[67.542,70.3,69.125,72.033,59.4,62.025,67.125,69.75,63.508,66.55,92.975,95.292],[79,80.983,73.517,76.408,64.075,66.592,69.567,72.492,66.392,69.5,99.242,102.125],[101.983,100.55,78.5,81.033,68.217,70.15,74.967,77,72.492,74.842,105.142,109.658],[155.892,167.342,169.967,182.317,145.117,152.867,166.233,178.342,155.758,165.992,241.492,252.817]],
    "condor": [[63.775,66.342,70.192,90.775,56.533,58.975,62.95,65.475,61.3,63.925,85.267,87.483],[79.467,82.383,89.75,117.158,68.817,71.875,74.958,78.025,72.608,75.908,105.133,107.758],[112.825,114,103.6,106.9,80.267,83.583,85.425,89.067,82.908,86.708,121.267,124.283],[148.367,143.933,111.908,112.55,90.742,93.867,96.883,100.2,93.742,97.158,134.217,137.025],[151.358,159.65,182.492,219.7,139.15,146.408,156.133,164.092,150.258,158.6,224.883,231.042]],
}
JUMPS29 = {"vento":[6,9,10,11,17],"arolla":[7,8,13,14,18],"kestrel":[9,11,12,12,18],"asahi":[5,9,10,11,15],"lumiere":[5,10,14,15,19],"boreal":[6,8,10,11,17],"tasman":[7,10,14,16,17],"cairn":[5,8,10,10,15],"condor":[8,11,14,16,20]}
for _m in MOUNTAINS: _m['all'] = _m['runs'] + _m['more']
SHARED = 5                       # trails.js `shared`: routes 5 and 6 (`more`) are this copy's own
LINE_VERSION = 2                 # identity.js lineVersion
MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
MEDAL_NAMES = ['Gold', 'Silver', 'Bronze']
TOP = 10
EARLIER_LINE = 'Earlier line'
NAME_KEY, NAME_MAX = 'aw2.name', 16
REF_KEY, REF_MOST = 'aw2.ref29', 400
LEAST_JUMP = .5

store = {}                       # boards.js `store` (localStorage): str -> JSON text
BEFORE = {}                      # boards.js `before`: the 2.9 targets worked out in this run, by ref29 key


# ---- JavaScript values, as the original sees them ----
def _is_num(v): return isinstance(v, (int, float)) and not isinstance(v, bool)
def _is_int(v): return _is_num(v) and math.isfinite(v) and v == math.floor(v)          # Number.isInteger


def _truthy(v):
    if v is None or v is UNDEFINED or v is False: return False
    if _is_num(v): return v == v and v != 0
    if isinstance(v, str): return v != ''
    return True


def _num_str(x):
    """Number.prototype.toString(): the shortest digits that read back, in JS's layout."""
    if isinstance(x, bool): return 'true' if x else 'false'
    if isinstance(x, int):
        if abs(x) < 10 ** 21: return str(x)
        x = float(x)
    if x != x: return 'NaN'
    if math.isinf(x): return 'Infinity' if x > 0 else '-Infinity'
    if x == 0: return '0'
    t = Decimal(repr(abs(x))).normalize().as_tuple()
    digits = ''.join(map(str, t.digits)); k = len(digits); n = k + t.exponent
    if k <= n <= 21: s = digits + '0' * (n - k)
    elif 0 < n <= 21: s = digits[:n] + '.' + digits[n:]
    elif -6 < n <= 0: s = '0.' + '0' * -n + digits
    else:
        e = n - 1
        s = digits[0] + ('.' + digits[1:] if k > 1 else '') + 'e' + ('+' if e > 0 else '-') + str(abs(e))
    return ('-' if x < 0 else '') + s


def _js_str(v):
    """String(v)."""
    if v is None: return 'null'
    if v is UNDEFINED: return 'undefined'
    if isinstance(v, str): return v
    if isinstance(v, (bool, int, float)): return _num_str(v)
    if isinstance(v, (list, tuple)): return ','.join('' if x is None or x is UNDEFINED else _js_str(x) for x in v)
    if isinstance(v, dict): return '[object Object]'
    return str(v)


def _join(parts, sep='.'):
    """Array.prototype.join: null and undefined are empty."""
    return sep.join('' if p is None or p is UNDEFINED else _js_str(p) for p in parts)


_SPACE = '\t\n\x0b\x0c\r \xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'
_SPACES = re.compile('[' + _SPACE + ']+')
_DECIMAL = re.compile(r'[+-]?(?:(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?|Infinity)')


def _tidy(f):
    """A float that is a whole number comes back as an int (JSON and same() read them alike)."""
    if f == f and not math.isinf(f) and f == int(f) and abs(f) < 2 ** 53 and not (f == 0 and math.copysign(1, f) < 0):
        return int(f)
    return f


def _to_number(s):
    """Number(string)."""
    s = s.strip(_SPACE)
    if s == '': return 0
    m = re.fullmatch(r'0([xXoObB])([0-9a-fA-F]+)', s)
    if m:
        base = {'x': 16, 'o': 8, 'b': 2}[m.group(1).lower()]
        try: return _tidy(float(int(m.group(2), base)))
        except ValueError: return math.nan
    if not _DECIMAL.fullmatch(s): return math.nan
    if s.endswith('Infinity'): return -math.inf if s[0] == '-' else math.inf
    return _tidy(float(s))


def _plus(v):
    """Unary +."""
    if isinstance(v, bool): return int(v)
    if _is_num(v): return v
    if v is None: return 0
    if v is UNDEFINED: return math.nan
    if isinstance(v, str): return _to_number(v)
    if isinstance(v, (list, tuple)): return _to_number(_js_str(v))      # ToPrimitive: +[] is 0, +[1] and +['1'] are 1
    return math.nan


def _at(lst, i):
    """lst[i] for a JS array: undefined unless i is a whole number in range."""
    if isinstance(lst, (list, tuple)) and _is_num(i) and math.isfinite(i) and i == int(i) and 0 <= i < len(lst): return lst[int(i)]
    return UNDEFINED


def _mountain(n): return _at(MOUNTAINS, n)


def _js_round(x):
    """Math.round: halves go up; -0.5 <= x < 0 gives -0."""
    if x != x or math.isinf(x): return x
    f = math.floor(x)
    r = f + 1 if x - f >= .5 else f
    if r == 0 and (x < 0 or math.copysign(1.0, x) < 0): return -0.0
    return r


def _to_fixed(x, f):
    """Number.prototype.toFixed(f): the exact binary value rounded half up."""
    if x != x: return 'NaN'
    if math.isinf(x) or abs(x) >= 1e21: return _num_str(x)
    d = Decimal(abs(x)).quantize(Decimal(1).scaleb(-f), rounding=ROUND_HALF_UP)
    return ('-' if x < 0 else '') + format(d, 'f')


def _locale_int(r):
    """Math.round(v).toLocaleString('en-US') for a whole number."""
    if r != r: return 'NaN'
    if math.isinf(r): return '∞' if r > 0 else '-∞'
    if r == 0: return '-0' if math.copysign(1.0, r) < 0 else '0'
    whole = int(Decimal(repr(float(r)))) if abs(r) >= 2 ** 53 else int(r)
    return f'{whole:,}'


def _cmp_text(a, b): return (a > b) - (a < b)        # localeCompare, see shortcut


# ---- JSON as JSON.stringify writes it and JSON.parse reads it ----
def _index_key(k): return re.fullmatch(r'0|[1-9][0-9]*', k) is not None and int(k) < 4294967295


def _js_keys(keys):
    """A JS object's own key order: integer-like keys first, ascending, then the rest as inserted."""
    return sorted((k for k in keys if _index_key(k)), key=int) + [k for k in keys if not _index_key(k)]


def _quote(s):
    out = ['"']
    for ch in s:
        o = ord(ch)
        if ch == '"': out.append('\\"')
        elif ch == '\\': out.append('\\\\')
        elif ch == '\b': out.append('\\b')
        elif ch == '\f': out.append('\\f')
        elif ch == '\n': out.append('\\n')
        elif ch == '\r': out.append('\\r')
        elif ch == '\t': out.append('\\t')
        elif o < 0x20 or 0xD800 <= o <= 0xDFFF: out.append('\\u%04x' % o)
        else: out.append(ch)
    out.append('"')
    return ''.join(out)


def dumps(v):
    """JSON.stringify(v)."""
    if v is None or v is UNDEFINED: return 'null'
    if v is True: return 'true'
    if v is False: return 'false'
    if _is_num(v): return _num_str(v) if math.isfinite(v) else 'null'
    if isinstance(v, str): return _quote(v)
    if isinstance(v, (list, tuple)): return '[' + ','.join(dumps(x) for x in v) + ']'
    if isinstance(v, dict):
        pairs = {(k if isinstance(k, str) else _js_str(k)): x for k, x in v.items() if x is not UNDEFINED and not callable(x)}
        return '{' + ','.join(_quote(k) + ':' + dumps(pairs[k]) for k in _js_keys(list(pairs))) + '}'
    raise TypeError(f'not JSON: {v!r}')


def _object(pairs):
    d = {}
    for k, x in pairs: d[k] = x
    ks = list(d); order = _js_keys(ks)
    return d if order == ks else {k: d[k] for k in order}


def _parse_int(s):
    if s == '-0': return -0.0
    v = int(s)
    return v if abs(v) < 2 ** 53 else float(s)


def _refuse(word): raise ValueError('not JSON: ' + word)


def loads(text):
    """JSON.parse(text); JSON.parse(null) is null."""
    if text is None: return None
    return json.loads(text, object_pairs_hook=_object, parse_int=_parse_int, parse_constant=_refuse)


def _json(s, k):
    try: return loads(s.get(k))
    except Exception: return None


def _put(s, k, v):
    try:
        s[k] = dumps(v)
        return True
    except Exception:
        return False


def _keys(s):
    out = []
    try:
        for k in list(s.keys()): out.append(k)
    except Exception:
        pass
    return [k for k in out if isinstance(k, str)]


# ---- dates ----
def _clip(ms):
    """new Date(ms)'s TimeClip: whole milliseconds, toward zero; None for an Invalid Date (not finite, or past
    8.64e15 ms either side of 1970)."""
    if not math.isfinite(ms) or abs(ms) > 8.64e15: return None
    return int(ms)


def _date_of(t):
    if t is None: return _dt.datetime.now()
    if isinstance(t, _dt.date): return t
    ms = _clip(t)
    if ms is None: return None
    sec, ms = divmod(ms, 1000)
    return _dt.datetime.fromtimestamp(sec) + _dt.timedelta(milliseconds=ms)


def today(t=None):
    """Today on this device, as 2026-12-18. Only ever shown, never simulated."""
    t = _date_of(t)
    if t is None: return 'NaN-NaN-NaN'          # an Invalid Date: getFullYear() and the rest are NaN
    return str(t.year) + '-' + str(t.month).zfill(2) + '-' + str(t.day).zfill(2)


def date_text(t):
    text = t if isinstance(t, str) else ''
    if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', text): return ''
    month = _at(MONTHS, int(text[5:7]) - 1)
    return _num_str(int(text[8:])) + ' ' + _js_str(month) + ' ' + text[:4]


# ---- the player's name ----
def clean_name(v):
    text = unicodedata.normalize('NFC', '' if v is None or v is UNDEFINED else _js_str(v))
    text = ''.join(ch for ch in text if not unicodedata.category(ch).startswith('C') and ch not in '<>&"`\\')
    text = _SPACES.sub(' ', text).strip(_SPACE)
    return text[:NAME_MAX].strip(_SPACE)


def name_of(s=None):
    v = _json(store if s is None else s, NAME_KEY)
    return clean_name(v) if isinstance(v, str) else None


def set_name(v, s=None): return _put(store if s is None else s, NAME_KEY, clean_name(v))
def ask_name(s=None): return name_of(s) is None


def who(entry, s=None):
    n = entry.get('n') if isinstance(entry, dict) else None
    return n if _truthy(n) else (name_of(s) or 'You')


def name_hint(s=None):
    s = store if s is None else s
    nick = _json(s, 'aw2.nickname')
    return name_of(s) or clean_name(nick if _truthy(nick) else '')


# ---- lines and bests (save.js) ----
def line_of(c):
    """save.js lineOf: 2.9 is line 1; a course says its line, and a 2.10 park is line 2."""
    if not isinstance(c, dict): return 1
    if _is_int(c.get('line')): return max(1, c['line'])
    return 2 if _truthy(c.get('layout')) else 1


def record_key(c, mode, player):
    """save.js recordKey, with the 'aw2.' the store key has (save.js write adds it)."""
    prefs, l = player['prefs'], line_of(c)
    parts = ['best', c['m']['id'], c['route'], mode, _plus(player.get('board', UNDEFINED)), _plus(prefs.get('assist', UNDEFINED)),
             *c['tuning'].values()]
    if _truthy(c.get('dayKey')): parts.append('day' + _js_str(c['dayKey']))
    if mode == 'park' and l > 1 and _truthy(prefs.get('trickassist')): parts.append('trick')
    if l > 1: parts.append('l' + _num_str(l))
    return 'aw2.' + _join(parts)


_line = 0


def line_now(make_course=None):
    global _line
    if not _line: _line = line_of(make_course(0, 4, {}, 'free')) if make_course else LINE_VERSION
    return _line


def _stock_of(n, tuning):
    for k, v in (tuning if _truthy(tuning) else {}).items():
        if not (_is_num(v) and v == (_mountain(n)['snow'] if k == 'powder' else 100)): return False
    return True


def best_of(c, mode, player, get):
    """Which best a piste shows: this line with the player's steering setting, this line with the assist, then
    the same two from the earlier line. {'v', 'assist', 'earlier'} (+ 'trick' for park points with Trick assist)."""
    prefs = player['prefs']
    own = bool(_truthy(prefs.get('assist')))
    old = dict(c, line=1) if line_of(c) > 1 else None

    def at(course, assist):
        v = get(record_key(course, mode, dict(player, prefs=dict(prefs, assist=assist))))
        return v if _is_num(v) and v > 0 else 0
    tries = [(c, own)] + ([] if own else [(c, True)])
    if old is not None: tries += [(old, own)] + ([] if own else [(old, True)])
    for course, assist in tries:
        v = at(course, assist)
        if v:
            out = {'v': v, 'assist': assist and not own, 'earlier': course is old}
            if mode == 'park' and course is not old and line_of(course) > 1 and _truthy(prefs.get('trickassist')): out['trick'] = True
            return out
    return {'v': 0, 'assist': False, 'earlier': False}


# ---- medals (goals.js targets/medal, boards.js keptMedal and the 2.9 references) ----
def _need(f, what):
    if f is None: raise ValueError(f'this course needs `{what}` (a reference ride; see the module docstring)')
    return f


def _find(t, ok):
    for i, g in enumerate(t):
        if ok(g): return i
    return -1


def targets(c, board, par=None):
    """goals.js targets: gold, silver and bronze, seconds to beat or points to reach in the park."""
    mode = c.get('mode')
    if mode == 'free': return None
    if mode == 'park':
        layout = c.get('layout')
        j = layout.get('jumps') if isinstance(layout, dict) else None
        jumps = (len(c['rolls']) if j is None else j) + (2 if _truthy(c.get('kicker')) else 0)
        return [jumps * 330, jumps * 200, jumps * 60]
    t = _need(par, 'par')(c, board)
    return [t * .965, t * 1.05, t * 1.18] if _truthy(t) else None


def medal(c, board, value, par=None):
    """goals.js medal: 0 gold, 1 silver, 2 bronze, -1 none."""
    t = targets(c, board, par) if value > 0 else None
    if not t: return -1
    return _find(t, lambda g: value >= g if c.get('mode') == 'park' else value <= g)


def targets_known(c, board, par_known=None):
    return c.get('mode') in ('free', 'park') or bool(par_known is not None and par_known(c, board))


def _better(a, b): return b if a < 0 else a if b < 0 else min(a, b)
def _park29(old): j = len(old['rolls']) + (2 if _truthy(old.get('kicker')) else 0); return [j * 330, j * 200, j * 100]
def _timed29(p): return [p * .965, p * 1.05, p * 1.18] if _truthy(p) else None


def _ref29(c, board, make_old=None):
    """Which 2.9 reference a best needs: [frozen targets] or {'key', 'park', 'old'} for one to ride."""
    n = c.get('mountain')
    if n is None: n = next((i for i, x in enumerate(MOUNTAINS) if x is c.get('m')), -1)
    m = _mountain(n)
    ident = m['id'] if m else UNDEFINED
    mode, route = c.get('mode'), c.get('route')
    day = re.sub(r'n\Z', '', c['dayKey'] if _truthy(c.get('dayKey')) else '')
    if not ident: return [None]
    if _stock_of(n, c.get('tuning')) and not day:
        if mode == 'park':
            j = _at(JUMPS29[ident], route)
            return [[j * 330, j * 200, j * 100] if _truthy(j) else None]
        i = MODES29.index(mode) if mode in MODES29 else -1
        return [_timed29(0 if i < 0 else _at(_at(PAR29[ident], route) or [], i * 2 + (1 if _truthy(board) else 0)))]
    if mode == 'free' or not _truthy(_at(m['runs'], route)): return [None]
    tuning = c.get('tuning') if _truthy(c.get('tuning')) else {}
    # Its own seed for goals.js's cache (par keyed by seed, mode, board, tuning and day), which would otherwise take
    # it for today's piste: trails.js gives line 1 and line 2 the same seed. A copy; make_old's course is not changed.
    def old():
        course = _need(make_old, 'make_old')(n, route, tuning, mode, day)
        return dict(course, seed='line1.' + _js_str(course.get('seed', UNDEFINED)))
    return {'key': _join([ident, route, mode, _plus(board), *tuning.values(), day]), 'park': mode == 'park', 'old': old}


def _ref_read(s, key):
    every = _json(s, REF_KEY)
    v = every.get(key, UNDEFINED) if isinstance(every, dict) else UNDEFINED
    return v if _is_num(v) and v >= 0 and math.isfinite(v) else UNDEFINED


def _ref_keep(s, key, p):
    every = _json(s, REF_KEY)
    o = every if isinstance(every, dict) else {}
    o.pop(key, None); o[key] = p
    ks = _js_keys(list(o))
    for k in ks[:max(0, len(ks) - REF_MOST)]: del o[k]
    _put(s, REF_KEY, o)


def _targets29(c, board, ride=True, s=None, par=None, make_old=None):
    """UNDEFINED: it would need a ride and `ride` is false."""
    s = store if s is None else s
    ref = _ref29(c, board, make_old)
    if isinstance(ref, list): return ref[0]
    key = ref['key']
    if key not in BEFORE:
        if ref['park']: BEFORE[key] = _park29(ref['old']())
        else:
            p = _ref_read(s, key)
            if p is UNDEFINED:
                if not ride: return UNDEFINED
                p = _need(par, 'par')(ref['old'](), board)
                _ref_keep(s, key, p)
            BEFORE[key] = _timed29(p)
    return BEFORE[key]


def kept_medal(c, board, value, now=UNDEFINED, s=None, par=None, make_old=None):
    """The medal a best set on the earlier line keeps: what it won there, or what it is worth now (`now`, default
    goals.js medal) if that is better."""
    if now is UNDEFINED: now = medal(c, board, value, par)
    t = _targets29(c, board, True, s, par, make_old) if value > 0 else None
    was = _find(t, lambda g: value >= g if c.get('mode') == 'park' else value <= g) if t else -1
    return _better(was, now)


def kept_known(c, board, s=None, make_old=None):
    return _targets29(c, board, False, s, None, make_old) is not UNDEFINED


def soon_now(key, start, live=None):
    """goals.js soon() without the background: runs the job at once, unless live() says nobody wants it."""
    if live is not None and not live(): return None
    job = start()
    while not job['run'](math.inf): pass
    return job['done']()


def kept_soon(c, board, live=None, s=None, par=None, make_old=None, soon=None, ride=None):
    """keptSoon: rides the 2.9 reference (once) if kept_medal would need it, and keeps it under aw2.ref29."""
    s = store if s is None else s
    if kept_known(c, board, s, make_old): return None
    ref = _ref29(c, board, make_old)

    def start():
        old = ref['old']()
        g = ride(old, board) if ride else {'run': lambda until=math.inf: True, 'done': lambda: _need(par, 'par')(old, board)}

        def done():
            p = g['done']()
            _ref_keep(s, ref['key'], p)
            BEFORE[ref['key']] = _timed29(p)
        return {'run': g['run'], 'done': done}
    return (soon or soon_now)('ref29.' + ref['key'], start, live)


def medal_known(c, board, earlier, s=None, par_known=None, make_old=None):
    return targets_known(c, board, par_known) and (not _truthy(earlier) or kept_known(c, board, s, make_old))


def medal_soon(c, board, earlier, live=None, s=None, par_soon=None, **kept):
    return [par_soon(c, board, live) if par_soon else None, kept_soon(c, board, live, s, **kept) if _truthy(earlier) else None]


# ---- the save.js best keys ----
def parse_best(key):
    """aw2.best.<mountain>.<route>.<mode>.<board>.<assist>.<7 tuning values>[.day<key>][.trick][.l<line>]"""
    if not isinstance(key, str) or not key.startswith('aw2.best.'): return None
    p = key[9:].split('.')
    get = lambda i: p[i] if i < len(p) else UNDEFINED
    n = next((i for i, m in enumerate(MOUNTAINS) if m['id'] == p[0]), -1)
    route = _plus(get(1)); mode = get(2)
    if n < 0 or not _truthy(_at(MOUNTAINS[n]['all'], route)) or mode not in MODES or not re.fullmatch('[01]', get(3) or '') \
            or not re.fullmatch('[01]', get(4) or ''):
        return None
    tuning = [_to_number(x) for x in p[5:12]]
    if len(tuning) < 7 or any(not math.isfinite(v) for v in tuning): return None
    rest, day, l, trick = p[12:], '', 1, False
    if (rest[0] if rest else '').startswith('day'): day = rest[0][3:]; rest = rest[1:]
    if rest and rest[0] == 'trick': trick = True; rest = rest[1:]
    if re.fullmatch('l[0-9]+', rest[0] if rest else ''): l = _to_number(rest[0][1:]); rest = rest[1:]
    if rest or trick and (mode != 'park' or l < 2): return None
    out = {'n': n, 'route': route, 'mode': mode, 'board': p[3] == '1', 'assist': p[4] == '1'}
    if trick: out['trick'] = True
    out.update(day=day, line=l, stock=all(v == (MOUNTAINS[n]['snow'] if i == 0 else 100) for i, v in enumerate(tuning)))
    return out


# ---- the top ten of a piste ----
def top_key(n, route, mode, board):
    return 'aw2.top.' + _mountain(n)['id'] + '.' + _js_str(route) + '.' + _js_str(mode) + '.' + _num_str(_plus(board))


def _ok_entry(e): return isinstance(e, dict) and _is_num(e.get('v')) and e['v'] > 0 and math.isfinite(e['v'])


def _order(mode):
    def cmp(a, b):
        d = b['v'] - a['v'] if mode == 'park' else a['v'] - b['v']
        return d if _truthy(d) else _cmp_text(a['t'] if _truthy(a.get('t')) else '', b['t'] if _truthy(b.get('t')) else '')
    return cmp_to_key(cmp)


def _stored(s, n, route, mode, board):
    lst = _json(s, top_key(n, route, mode, board))
    if not isinstance(lst, list): return []
    out = []
    for e in lst:
        if not _ok_entry(e): continue
        x = {'v': e['v'], 'n': clean_name(e['n']) if isinstance(e.get('n'), str) else '', 't': e['t'] if isinstance(e.get('t'), str) else '',
             'a': _truthy(e.get('a')), 'l': e['l'] if _is_int(e.get('l')) and e['l'] > 0 else 1,
             'd': e['d'] if isinstance(e.get('d'), str) else '', 'm': e['m'] if _is_int(e.get('m')) else -1}
        if e.get('k') is True: x['k'] = True
        out.append(x)
    return out


def _trim(lst, mode):
    """Ten a line, best first."""
    count, out = {}, []
    for e in sorted(lst, key=_order(mode)):
        count[e['l']] = count.get(e['l'], 0) + 1
        if count[e['l']] <= TOP: out.append(e)
    return out


def _ranked(lst, mode):
    """Tied values share a place."""
    srt = sorted(lst, key=_order(mode))
    return [dict(e, rank=1 + sum(1 for o in srt if (o['v'] > e['v'] if mode == 'park' else o['v'] < e['v']))) for e in srt]


def add_run(s, c, mode, board, assist=False, trick=False, value=UNDEFINED, medal=-1, date=UNDEFINED, name=UNDEFINED, now=None):
    """A finished run goes on the board if it makes the top ten of its line. Returns its place, or 0."""
    if date is UNDEFINED: date = today(now)
    if name is UNDEFINED: name = name_of(s)
    if not (_is_num(value) and value > 0) or not math.isfinite(value) or not _stock_of(c.get('mountain'), c.get('tuning')): return 0
    n = c['mountain']
    entry = {'v': value, 'n': name if _truthy(name) else '', 't': date, 'a': _truthy(assist), 'l': line_of(c),
             'd': c['dayKey'] if _truthy(c.get('dayKey')) else '', 'm': medal}
    if mode == 'park' and _truthy(trick): entry['k'] = True
    lst = _trim(_stored(s, n, c['route'], mode, board) + [entry], mode)
    if not any(e is entry for e in lst) or not _put(s, top_key(n, c['route'], mode, board), lst): return 0
    shown = _board(s, {'n': n, 'route': c['route'], 'mode': mode, 'board': board}, entry['l'])['now']
    return next((e['rank'] for e in shown if not e.get('old') and e['v'] == entry['v'] and e['t'] == entry['t']), 0) or 0


def _board(s, piste, line=None):
    """What the board for one piste ({'n', 'route', 'mode', 'board'}) shows: this line's top ten and, labelled,
    the earlier line's. {'line', 'now': [...], 'earlier': [...]}"""
    if line is None: line = line_now()
    n, route, mode, b = piste['n'], piste['route'], piste['mode'], piste.get('board')
    own = _stored(s, n, route, mode, b)
    every = list(own)
    for key in _keys(s):
        p = parse_best(key)
        if not p or p['n'] != n or p['route'] != route or p['mode'] != mode or p['board'] != _truthy(b) or not p['stock']: continue
        v = _json(s, key)
        if not (_is_num(v) and v > 0): continue
        if any(e['v'] == v and e['a'] == p['assist'] and bool(e.get('k')) == bool(p.get('trick')) and e['l'] == p['line'] and e['d'] == p['day'] for e in own):
            continue
        x = {'v': v, 'n': '', 't': '', 'a': p['assist'], 'l': p['line'], 'd': p['day'], 'm': -1, 'old': True}
        if p.get('trick'): x['k'] = True
        every.append(x)
    part = lambda keep: _ranked([e for e in every if keep(e)], mode)[:TOP]
    return {'line': line, 'now': part(lambda e: e['l'] >= line), 'earlier': part(lambda e: e['l'] < line)}


board = _board


def parse_day(text):
    """day.js parseDay: 'h-s' -> {'hour', 'sky'}."""
    m = re.fullmatch('([0-4])-([0-4])', text if isinstance(text, str) else '')
    return {'hour': int(m.group(1)), 'sky': int(m.group(2))} if m else None


def day_note(d):
    """What a snow report adds to a row: the hour and the sky, or night."""
    text = d if _truthy(d) else ''
    p = parse_day(re.sub(r'n\Z', '', text))
    parts = [HOURS[p['hour']]['clock'] + ' ' + SKIES[p['sky']]['label'].lower() if p else '', 'night' if re.search(r'n\Z', text) else '']
    return ' · '.join(x for x in parts if x)


def value_text(mode, v, elapsed=None):
    return _locale_int(_js_round(v)) + ' pts' if mode == 'park' else elapsed(v)


# ---- ghosts ----
def _line_of_key(k):
    m = re.search(r'\.l([0-9]+)\Z', k)
    return _to_number(m.group(1)) if m else 1


def keep_ghosts(lst, key, most=12):
    """Which ghosts to let go when one is kept under `key`: the oldest past a dozen on the same line."""
    kept = [k for k in lst if isinstance(k, str) and k != key]
    gone, now = [], _line_of_key(key)
    kept.append(key)
    while sum(1 for k in kept if _line_of_key(k) == now) > most:
        gone.append(kept.pop(next(i for i, k in enumerate(kept) if _line_of_key(k) == now)))
    return {'kept': kept, 'gone': gone}


# ---- the Highest Jump board ----
def jump_key(ident, board): return 'aw2.jumps.' + _js_str(ident) + '.' + _num_str(_plus(board))


def _ok_jump(e):
    return isinstance(e, dict) and _is_num(e.get('h')) and 0 < e['h'] < 200 and _is_int(e.get('r')) and _at(MOUNTAINS[0]['all'], e['r']) is not UNDEFINED


def _by_height(a, b):
    d = b['h'] - a['h']
    return d if _truthy(d) else _cmp_text(a['t'] if _truthy(a.get('t')) else '', b['t'] if _truthy(b.get('t')) else '')


def _jump_list(s, ident, board):
    lst = _json(s, jump_key(ident, board))
    if not isinstance(lst, list): return []
    return [{'h': e['h'], 'n': clean_name(e['n']) if isinstance(e.get('n'), str) else '', 't': e['t'] if isinstance(e.get('t'), str) else '',
             'r': e['r'], 'o': e['o'] if isinstance(e.get('o'), str) and e['o'] in MODES else 'free',
             'l': e['l'] if _is_int(e.get('l')) else 1, 'k': e['k'] if isinstance(e.get('k'), str) else '', 'id': ident}
            for e in lst if _ok_jump(e)]


def jumps(s, n=None, board=UNDEFINED):
    """One mountain (index) or, with n=None, every mountain: the best ten, ranked. `board` left out reads the
    'aw2.jumps.<id>.NaN' board, as the JS's undefined does."""
    every = [e for m in MOUNTAINS for e in _jump_list(s, m['id'], board)] if n is None or n is UNDEFINED else _jump_list(s, _mountain(n)['id'], board)
    srt = sorted(every, key=cmp_to_key(_by_height))[:TOP]
    return [dict(e, mountain=next((i for i, m in enumerate(MOUNTAINS) if m['id'] == e['id']), -1), rank=1 + sum(1 for o in srt if o['h'] > e['h']))
            for e in srt]


def highest(s, n=None, board=UNDEFINED):
    j = jumps(s, n, board)
    return j[0]['h'] if j and _truthy(j[0]['h']) else 0


def height_text(h): return _to_fixed(h, 1) + ' m'


def _base36(n):
    digits, out, neg = '0123456789abcdefghijklmnopqrstuvwxyz', '', n < 0
    n = abs(n)
    while True:
        n, r = divmod(n, 36); out = digits[r] + out
        if not n: break
    return ('-' if neg else '') + out


def _ms(now):
    if now is None: return int(time.time() * 1000)
    if isinstance(now, _dt.datetime): return int(now.timestamp() * 1000)
    if isinstance(now, _dt.date): return int(_dt.datetime(now.year, now.month, now.day).timestamp() * 1000)
    ms = _clip(now)
    if ms is None: raise ValueError('now is not a time: %r' % (now,))
    return ms


class JumpRun(dict):
    """boards.js jumpRun's object: the dict holds its state (h, record, said, peak, all); land() as the JS."""

    def __init__(self, s, c, board, mode, name, date, ident):
        self._s, self._c, self._board, self._mode, self._name, self._date, self._id = s, c, board, mode, name, date, ident
        self._m = c['m']['id']
        super().__init__(h=0, record='', said=0, peak=highest(s, c['mountain'], board), all=highest(s, None, board))

    def land(self, r, style=None):
        # A fall is not a jump landed.
        if isinstance(style, dict) and style.get('landing') == 'fall': return ''
        peak = r.get('peak') if isinstance(r, dict) else None
        h = _js_round((peak if _truthy(peak) else 0) * 100) / 100
        if not (h >= LEAST_JUMP) or not math.isfinite(h) or h <= self['h']: return ''
        self['h'] = h
        c, s = self._c, self._s
        lst = [e for e in _jump_list(s, self._m, self._board) if e['k'] != self._id]
        lst.append({'h': h, 'n': self._name if _truthy(self._name) else '', 't': self._date, 'r': c['route'], 'o': self._mode, 'l': line_of(c), 'k': self._id})
        lst = sorted(lst, key=cmp_to_key(_by_height))[:TOP]
        _put(s, jump_key(self._m, self._board), [{k: x for k, x in e.items() if k != 'id'} for e in lst])
        # A first jump on a mountain is a record only once it is a real one.
        if h <= max(self['peak'], 1) or h < self['said'] + .2: return ''
        self['said'] = h
        self['record'] = 'all' if h > self['all'] else 'peak'
        return ('New highest jump' if self['record'] == 'all' else 'Highest jump on ' + c['m']['name']) + ' · ' + height_text(h)


def jump_run(s, c, board, mode=UNDEFINED, name=UNDEFINED, date=UNDEFINED, id=UNDEFINED, now=None):
    """Measures one run's biggest air: call .land(r, style) on every landing (r['peak'] = the flight's height)."""
    if mode is UNDEFINED: mode = c.get('mode')
    if name is UNDEFINED: name = name_of(s)
    if date is UNDEFINED: date = today(now)
    if id is UNDEFINED: id = _base36(_ms(now))
    return JumpRun(s, c, board, mode, name, date, id)


def summary(s=None, b=False):
    """The line on the home slide's Leaderboards row."""
    s = store if s is None else s
    h, name = highest(s, None, b), name_of(s)
    return ' · '.join(['Playing as ' + name if name else 'Top ten on this device', 'Highest jump ' + height_text(h) if h else 'skis and snowboard apart'])


if __name__ == '__main__':                      # python -I vento_boards.py : hand-derived checks against boards.js
    s = {}
    assert ask_name(s) and name_of(s) is None and who({}, s) == 'You'
    assert set_name('  <Ada>\t\u0007 Lovelace & co, the first programmer ', s) and s[NAME_KEY] == '"Ada Lovelace co,"'
    assert name_of(s) == 'Ada Lovelace co,' and not ask_name(s) and who({'n': 'Bo'}, s) == 'Bo' and name_hint(s) == 'Ada Lovelace co,'
    vento = dict(mountain=0, m=MOUNTAINS[0], route=0, mode='race', line=2, dayKey='',
                 tuning=dict(powder=19, trees=100, pitch=100, bends=100, jumps=100, moguls=100, gates=100))
    places = [add_run(s, vento, 'race', False, value=v, date='2026-12-%02d' % (i + 1)) for i, v in enumerate([60.5, 58.25, 61.0, 58.25])]
    assert places == [1, 1, 3, 1], places                                       # a tie shares the place
    top = loads(s['aw2.top.vento.0.race.0'])
    assert [e['v'] for e in top] == [58.25, 58.25, 60.5, 61] and s['aw2.top.vento.0.race.0'].count('"l":2') == 4 and '61.0' not in s['aw2.top.vento.0.race.0']
    s['aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100'] = '57.5'           # a 2.9 best joins the earlier line, labelled
    b = board(s, {'n': 0, 'route': 0, 'mode': 'race', 'board': False}, 2)
    assert [e['rank'] for e in b['now']] == [1, 1, 3, 4] and b['earlier'][0]['old'] and b['earlier'][0]['v'] == 57.5
    assert add_run(s, dict(vento, tuning=dict(vento['tuning'], pitch=120)), 'race', False, value=50.0) == 0    # a studio piste is another piste
    # Vento Suncrest on skis in 2.9: par 57.992 s, so gold is 3.5 % under it; a 2.10 bronze keeps its 2.9 gold.
    old = dict(vento, line=1)
    assert kept_medal(old, False, 55.9, now=2) == 0 and kept_medal(old, False, 56.0, now=2) == 1 and kept_medal(old, False, 80, now=-1) == -1
    assert kept_known(old, False) and kept_known(dict(old, dayKey='1-2'), False) is False
    kept = kept_medal(dict(old, dayKey='1-2'), True, 60.0, now=-1, s=s, par=lambda c, b: 61.0, make_old=lambda *a: {})
    line1 = dict(old, seed=131)
    assert _ref29(dict(old, dayKey='1-2'), True, lambda *a: line1)['old']() == dict(old, seed='line1.131') and line1['seed'] == 131   # goals.js cache
    assert _plus([]) == 0 and _plus(['1']) == 1 and _plus([1, 2]) != _plus([1, 2]) and jump_key('x', [1]) == 'aw2.jumps.x.1'
    assert kept == 1 and loads(s[REF_KEY]) == {'vento.0.race.1.19.100.100.100.100.100.100.1-2': 61} and kept_known(dict(old, dayKey='1-2'), True, s)
    assert parse_best('aw2.best.vento.0.park.1.0.19.100.100.100.100.100.100.trick.l2') == dict(n=0, route=0, mode='park', board=True, assist=False, trick=True, day='', line=2, stock=True)
    assert parse_best('aw2.best.vento.0.race.1.0.19.100.100.100.100.100.100.trick.l2') is None
    j = jump_run(s, dict(vento, m=MOUNTAINS[0]), False, name='Ada', date='2026-12-19', id='a')
    said = [j.land({'peak': p}) for p in (.4, 1.2, 1.3, 2.004, 3.25)] + [j.land({'peak': 9}, {'landing': 'fall'})]
    assert said == ['', 'New highest jump · 1.2 m', '', 'New highest jump · 2.0 m', 'New highest jump · 3.3 m', ''], said   # 3.25 m shows 3.3 (toFixed)
    assert highest(s, 0, False) == 3.25 and len(loads(s['aw2.jumps.vento.0'])) == 1 and summary(s) == 'Playing as Ada Lovelace co, · Highest jump 3.3 m'
    assert keep_ghosts(['g%d' % i for i in range(13)] + ['x.l2'], 'new')['gone'] == ['g0', 'g1']
    eve = _dt.datetime(1969, 12, 31).timestamp() * 1000          # new Date(ms) cuts to whole ms toward zero
    assert today(eve - .5) == '1969-12-31' and today(float('nan')) == today(8.640000000000002e15) == 'NaN-NaN-NaN'
    assert day_note('1-2n') == '10:30 snowing · night' and date_text('2026-12-18') == '18 Dec 2026' and value_text('park', 12345.5, str) == '12,346 pts'
    assert dumps({'b': 1.0, '2': [1e21, 1e-7, .1], 'a': 'x\u2028"'}) == '{"2":[1e+21,1e-7,0.1],"b":1,"a":"x\u2028\\""}'
    print('vento_boards self-check ok: top ten places %s, Suncrest 2.9 gold under %.3f s, jump calls %d' % (places, PAR29['vento'][0][0] * .965, sum(1 for x in said if x)))
