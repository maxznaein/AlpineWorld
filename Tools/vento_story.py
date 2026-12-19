"""The original game's story and lessons (AlpineWorld 2.10, src/saga.js, career.js, lesson.js), ported for the Unreal playable.

Units are the original's: metres down the piste (d) and across it (x), seconds, radians, m/s; the speeds the story
asks for are km/h, as the JavaScript keeps them. No drawing here: this is the story and the lessons as state machines.

Ported, every line of data and logic:
- career.js: the engine every story runs on (create_career: view, begin, finish, choose, advance, reset, fitness,
  cancel and its save), judge, hint, month, tally, finale, roles, members, majority, cast, and the whole
  "One winter at Vento" book (`vento`, its script as `career_script` and its start numbers as `career_start`).
- saga.js: "Fall Line" (sagaKey, selection, parts, people, labels, script, book, the old step order `before`,
  stage_at, first_lesson, first_lesson_passed, create_saga and its save, cut).
- lesson.js: tries, drills, the plain lines, layout, Drill, LessonRun (begin, line, speak, passed, result, score,
  summary, report, hud, tick, pilot), start_lesson, lift_result, moved_on, move_on, lift_done.
- config.js `roamKey` and technique.js `byAge`/`full`, the only parts of those files these use.
JS names are kept (functions in snake_case: createCareer -> create_career, stageAt -> stage_at, startLesson ->
start_lesson, liftResult -> lift_result, movedOn -> moved_on, moveOn -> move_on, liftDone -> lift_done,
firstLessonPassed -> first_lesson_passed, firstLesson -> first_lesson; Drill.pass -> Drill.pass_ and the `def`
field of Drill and LessonRun -> def_, as `pass` and `def` are Python words; createCareer's closure is the Career
class). The script builders job/choice/scene/part/lesson are _job/_choice/_scene/_part/_lesson here and
career.js's own job/choice/close are _cjob/_cchoice/_cclose, as the two files' builders share names. Every dict
key and state field is the JS property name, so a JS state and a Python state compare one to one.

shortcut: lesson.js LessonRun.debrief() (lines 362-373) rewrites the DOM finish panel; left out.
shortcut: saga.js line 811 sends `alpineworld:first-lesson` on window; here create_saga(storage, on_first_lesson)
  calls on_first_lesson() at the same moment instead.
shortcut: lesson.js LessonRun.tick() calls physics.js tick() (the whole of it: position, air, crashes, park). This
  port takes the physics step as LessonRun(..., physics=f) with f(r, c, u, dt, assist, emit, o) changing r in place.
  The default, snow_tick(), runs vento_physics.tick (the on-snow part of physics.js) and moves the rider along
  (physics.js lines 79-80 for the slope, 280-281 for the move); it never leaves the ground and never falls, so
  the jump drill can't be passed with it and a fall is only seen when the caller's own physics counts r['falls'].
shortcut: snow_tick() also leaves out, from physics.js tick(): the `*(traveling?cos(r.pitch):1)` on the step along
  (line 279; it moves r.speed*dt), the bank at the piste edge that holds or bounces the rider (lines 285-299), and
  all vento_physics.py leaves out, among it the learning stages (line 93) and story form (lines 86-92): r['tech'], which
  LessonRun.begin() sets, changes nothing in it, so grip, plough and skid are a full-stage rider's. A lesson judged
  on skid or slip can come out otherwise than in the game; pass the real step as physics= to match it.

Data shapes:
- storage: any object with getItem(key) -> str or None and setItem(key, str), as window.localStorage
  (Memory below is a dict-backed one). A save is the same JSON text the web game writes. create_career(storage,
  key, book) saves under vento's key when no key is given, whichever book it runs, as createCareer does.
  A save is read and written at any depth of nesting, as V8's JSON.parse reads it. One difference is left: V8's
  JSON.stringify runs out of stack past some thousands of levels (about 4450 in node 24; the limit is the
  browser's), where saga.js's read() falls back to the raw save; this port writes it out and reads on.
- course `c` (what trails.js makeCourse gives; only these are read): a dict with 'length' (m), 'rolls' (list of
  {'d','x'} rollers, for the jump drill) and callables 'center'(d) -> x of the middle of the piste, 'half'(d) ->
  half width, 'direction'(d) -> heading of the piste in radians; snow_tick() also reads 'heightAt'(x, d) -> metres.
- rider `r`: a dict with the physics.js spawn() fields these read: d, x, yaw, speed, time, contact, down, falls,
  slip, air, land, tuck, crash, ended, result, tech (absent = every stage); spawn_rider() makes one.
- controls `u`: {'steer': -1..1, 'brake', 'tuck', 'jump'}.  emit(name, value): the game's event callback; a
  lesson sends ('work', {'text', 'level', 'seconds'}) for each coach's line.
"""
import decimal
import json
import math
import re

import vento_physics

# config.js / technique.js: the only names these files take from there.
roamKey = 'alpineworld.roam.v1'
full = 4
def by_age(age): return 0 if age <= 6 else 1 if age <= 7 else 2 if age <= 12 else 3 if age <= 14 else full


# ---- JavaScript semantics the ports lean on ----
def _truthy(v):
    """JS truthiness: {} and [] are true, 0, '', None, False and NaN are not."""
    if v is None or v is False: return False
    if isinstance(v, (int, float)): return v == v and v != 0
    if isinstance(v, str): return v != ''
    return True

# What JS trims from a string before it reads a number (StrWhiteSpaceChar): Python's str.strip() takes a different set.
_JS_SPACE = '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'
_JS_DECIMAL = re.compile(r'[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?')
_JS_RADIX = re.compile(r'0(?:([xX])([0-9a-fA-F]+)|([oO])([0-7]+)|([bB])([01]+))')

def _number(v):
    """Number(v) as JS reads it: null 0, true 1, a string by StringToNumber, an array by its text, anything else NaN.
    (A missing value, undefined, is NaN: _num() below.)"""
    if v is None: return 0
    if isinstance(v, bool): return int(v)
    if isinstance(v, int): return v if abs(v) <= 2 ** 53 else float(v)
    if isinstance(v, float): return v
    if isinstance(v, (list, tuple)): return _number(_str(v))
    if isinstance(v, str):
        s = v.strip(_JS_SPACE)
        if not s: return 0
        if s in ('Infinity', '+Infinity'): return math.inf
        if s == '-Infinity': return -math.inf
        m = _JS_RADIX.fullmatch(s)
        if m: return _number(int(m.group(2) or m.group(4) or m.group(6), 16 if m.group(1) else 8 if m.group(3) else 2))
        return float(s) if _JS_DECIMAL.fullmatch(s) else math.nan
    return math.nan

def _div(a, b):
    """a / b as JS divides: by zero gives Infinity of the right sign, or NaN for 0/0."""
    try: return a / b
    except ZeroDivisionError:
        if a != a or a == 0: return math.nan
        return math.copysign(math.inf, a) * math.copysign(1.0, b)

_MISSING = object()
def _num(o, k):
    """o[k] as a number in a JS comparison (missing -> NaN, so the comparison is false)."""
    v = o.get(k, _MISSING) if isinstance(o, dict) else _MISSING
    return math.nan if v is _MISSING else _number(v)

def _whole(v): return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and v == int(v)

def _get(o, k): return o.get(k) if isinstance(o, dict) else None

def _index(i):
    """The array index a JS property key a[i] names, or None. JS looks up the key String(i): 1, 1.0, '1' and [1]
    all name index 1; '01', '1.0' and true name none."""
    k = i if isinstance(i, str) else _str(i)
    return int(k) if k.isdigit() and k.isascii() and str(int(k)) == k else None

def _at(a, i):
    """a[i] for a JS array: None unless i names an index inside it."""
    k = _index(i)
    return a[k] if isinstance(a, (list, tuple)) and k is not None and k < len(a) else None

def _num_str(x):
    """Number.prototype.toString(): the shortest digits that read back (as repr), laid out as JS lays them out
    (whole up to 1e21, 0.000001 and up without an exponent, else 1e-7 and 1.5e+21)."""
    if x != x: return 'NaN'
    if math.isinf(x): return 'Infinity' if x > 0 else '-Infinity'
    if isinstance(x, int) and abs(x) <= 2 ** 53: return str(x)
    x = float(x)
    if x == 0: return '0'
    sign, digits, exp = decimal.Decimal(repr(abs(x))).as_tuple()
    k = ''.join(map(str, digits)).rstrip('0')
    n = len(digits) + exp
    out = (k + '0' * (n - len(k)) if len(k) <= n <= 21 else k[:n] + '.' + k[n:] if 0 < n <= 21 else
           '0.' + '0' * -n + k if -6 < n <= 0 else
           (k[0] + ('.' + k[1:] if len(k) > 1 else '')) + 'e' + ('+' if n > 0 else '-') + str(abs(n - 1)))
    return ('-' if x < 0 else '') + out

def _str(v):
    """String(v) for what the story turns into text."""
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return _num_str(v)
    if isinstance(v, (list, tuple)): return ','.join('' if e is None else _str(e) for e in v)
    if isinstance(v, dict): return '[object Object]'
    return str(v)

def _round(x):
    """Math.round: halves go up."""
    f = math.floor(x)
    return int(f + 1 if x - f >= .5 else f)

def _is(v, x): return isinstance(v, (int, float)) and not isinstance(v, bool) and v == x   # v === x for a number x
def _strict(a, b):
    """a === b: a boolean is never a number, a number never a string, NaN is not itself; containers by identity."""
    if isinstance(a, bool) or isinstance(b, bool): return type(a) is type(b) and a == b
    if isinstance(a, (int, float)) or isinstance(b, (int, float)):
        return isinstance(a, (int, float)) and isinstance(b, (int, float)) and a == b
    if isinstance(a, str) or isinstance(b, str): return isinstance(a, str) and isinstance(b, str) and a == b
    return a is b
def _sign(x): return (x > 0) - (x < 0)
def _js_len(text): return len(text.encode('utf-16-le')) // 2

def _no_constants(c): raise ValueError('JSON has no ' + c)
def _js_int(s):
    # JSON.parse reads every number as a double; past 15 digits read it as one (Python 3.11+ also refuses
    # integers of more than 4300 digits, which JS reads as a float or Infinity).
    return int(s) if len(s) <= 15 else float(s)

def _parse(raw):
    """JSON.parse (no NaN or Infinity; JSON.parse(null) is null; numbers too big for a double are Infinity), at any
    depth: json.loads gives up at about 1000 levels of nesting on Python 3.11, V8's JSON.parse never does."""
    if raw is None: return None
    try: return json.loads(raw, parse_constant=_no_constants, parse_int=_js_int)
    except RecursionError: return _parse_deep(raw)

_JSON_WS = re.compile(r'[ \t\n\r]*')
_JSON_NUM = re.compile(r'(-?(?:0|[1-9][0-9]*))(\.[0-9]+)?([eE][-+]?[0-9]+)?')

def _json_key(s, i):
    if s[i:i + 1] != '"': raise ValueError('JSON: expected a key at %d' % i)
    k, i = json.decoder.scanstring(s, i + 1, True)
    i = _JSON_WS.match(s, i).end()
    if s[i:i + 1] != ':': raise ValueError('JSON: expected : at %d' % i)
    return k, _JSON_WS.match(s, i + 1).end()

def _parse_deep(s):
    """_parse without recursion (the same values as json.loads gives, for nesting of any depth)."""
    ws = _JSON_WS.match
    i, stack = ws(s, 0).end(), []          # stack: [container, key it waits a value for]
    while True:
        c = s[i:i + 1]
        if c in ('{', '['):
            i = ws(s, i + 1).end()
            if s[i:i + 1] == ('}' if c == '{' else ']'): val, i = ({} if c == '{' else []), i + 1
            elif c == '{':
                k, i = _json_key(s, i); stack.append([{}, k]); continue
            else:
                stack.append([[], None]); continue
        elif c == '"': val, i = json.decoder.scanstring(s, i + 1, True)
        elif s.startswith('true', i): val, i = True, i + 4
        elif s.startswith('false', i): val, i = False, i + 5
        elif s.startswith('null', i): val, i = None, i + 4
        else:
            m = _JSON_NUM.match(s, i)
            if not m: raise ValueError('JSON: unexpected %r at %d' % (c, i))
            whole, frac, exp = m.groups()
            val, i = (float(whole + (frac or '') + (exp or '')) if frac or exp else _js_int(whole)), m.end()
        while True:                                       # put the value in its container, closing those that end
            i = ws(s, i).end()
            if not stack:
                if i != len(s): raise ValueError('JSON: extra data at %d' % i)
                return val
            top = stack[-1]
            if isinstance(top[0], list): top[0].append(val)
            else: top[0][top[1]] = val
            c = s[i:i + 1]
            if c == ',':
                i = ws(s, i + 1).end()
                if isinstance(top[0], dict): top[1], i = _json_key(s, i)
                break
            if c != (']' if isinstance(top[0], list) else '}'): raise ValueError('JSON: unexpected %r at %d' % (c, i))
            val, i = stack.pop()[0], i + 1

def _key_order(k):
    # A JS object lists the keys that are array indices first, in order, then the rest as they were added.
    return (0, int(k)) if k.isdigit() and k.isascii() and str(int(k)) == k and int(k) < 2 ** 32 - 1 else (1, 0)

_LONE = re.compile('[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]')
def _quote(t):
    """A string as JSON.stringify writes it: as json.dumps, but a lone surrogate written as \\uXXXX (ES2019)."""
    return _LONE.sub(lambda m: '\\u%04x' % ord(m.group()), json.dumps(t, ensure_ascii=False))

def _stringify(v):
    """JSON.stringify: numbers as JS writes them (1 for 1.0, 1e-7, null for NaN and Infinity). No recursion, so
    nesting of any depth is written (a cycle is a TypeError, as in JS)."""
    out, todo, open_ = [], [(1, v)], set()     # todo: (0, text) to write, (1, value) to write, (2, id) a container closed
    while todo:
        op, x = todo.pop()
        if op == 0: out.append(x)
        elif op == 2: open_.discard(x)
        elif x is None or isinstance(x, bool): out.append('null' if x is None else 'true' if x else 'false')
        elif isinstance(x, (int, float)): out.append(_num_str(x) if math.isfinite(x) else 'null')
        elif isinstance(x, str): out.append(_quote(x))
        elif isinstance(x, (list, tuple, dict)):
            if id(x) in open_: raise TypeError('Converting circular structure to JSON')
            open_.add(id(x))
            todo += [(2, id(x)), (0, ']' if isinstance(x, (list, tuple)) else '}')]
            if isinstance(x, dict):
                keys = sorted((str(k) for k in x), key=_key_order)
                items = {str(k): e for k, e in x.items()}
                for j in range(len(keys) - 1, -1, -1):
                    todo += [(1, items[keys[j]]), (0, _quote(keys[j]) + ':')] + ([(0, ',')] if j else [])
                out.append('{')
            else:
                for j in range(len(x) - 1, -1, -1): todo += [(1, x[j])] + ([(0, ',')] if j else [])
                out.append('[')
        else: raise TypeError('cannot stringify ' + type(x).__name__)
    return ''.join(out)

def clamp(x, a=0, b=1): return min(b, max(a, x))      # trails.js clamp


class Memory:
    """A localStorage stand-in kept in a dict (tests/lesson.test.js `memory`)."""
    def __init__(self, seed=None): self.data = dict(seed or {})
    def getItem(self, k): return self.data.get(k)
    def setItem(self, k, v): self.data[k] = _str(v) if not isinstance(v, str) else v


class _Storage:
    def __init__(self, getItem, setItem): self.getItem, self.setItem = getItem, setItem


# =====================================================================================================
# career.js: One winter at Vento, and the engine every story runs on
# =====================================================================================================
members, majority = 38, 20
cast = {
  'margit':['Margit Kofler','Operations manager'],
  'ilaria':['Ilaria Bonatti','Ticket office and accounts'],
  'davide':['Davide Zanon','Head of patrol'],
  'hannes':['Hannes Pichler','Night groomer, member no. 7'],
  'lena':['Lena Brandt','Coach, visiting race club'],
  'dana':['Dana Whitford','Patrol, Kestrel'],
  'morag':['Morag Sinclair','Lift supervisor, Cairn'],
  'kenji':['Kenji Morita','Guide, Asahi'],
  'corinne':['Corinne Aubry','Acquisitions, Valserena Group']
}
career_start = {'cash': -18400, 'guests': 610, 'votes': 9}
yieldPerVisit, weeks, running = 29, 4.3, 88000
# The hour and sky some jobs are ridden in, as a snow report key. The rest keep the mountain's own conditions.
reports = {'first': '0-0', 'poles': '0-0', 'sweep': '4-0', 'forerun': '0-0', 'snake': '1-1', 'wind': '3-1', 'zonale': '2-0', 'trees': '1-2',
           'offer': '3-0', 'cross': '1-3', 'closing': '4-0', 'coppa': '1-0'}
def _cjob(id, title, when, n, r, mode, goal, need, best, gain, brief, after):
    return {'type': 'job', 'id': id, 'title': title, 'when': when, 'n': n, 'r': r, 'mode': mode, 'day': reports.get(id) or '', 'goal': goal,
            'need': need, 'best': best, 'gain': gain, 'brief': brief, 'after': after}
def _cchoice(id, title, when, fund, brief, options):
    return {'type': 'choice', 'id': id, 'title': title, 'when': when, 'fund': fund, 'brief': brief, 'options': options}
def _cclose(id, title, when, role, brief):
    return {'type': 'close', 'id': id, 'title': title, 'when': when, 'role': role, 'brief': brief}
# A line is [speaker, text]. The speaker "note" is paper left by Hannes and "text" is a message on the staff phone.
career_script = tuple([
  _cjob('first','First chair','6 December · 06:50',0,0,'free',
    'Ski Suncrest from top to bottom before the lifts open.',{},None,
    {'good':{'votes':1}},
    [['margit','You’re the one from the advert. Good. You’re also the only one from the advert.'],
     ['margit','Hannes groomed Suncrest at four. He says it’s perfect. He has said that every morning since 1994.'],
     ['margit','Ski it before the first chair, top to bottom. If it’s scraped anywhere I want to know which tower it’s next to. Not “somewhere near the middle”.'],
     ['ilaria','And wave at the webcam on the mid-station. It’s our whole marketing budget.']],
    {'good':[['margit','Tower six, left side. You slowed down there, I watched you on the camera. That’s the leaking snow gun. Good eyes.'],
      ['note','Tower 6 is the gun, not the grooming. H.'],
      ['margit','He leaves notes. You’ll get used to it. Your jacket’s too big because the last piste hand was too big. Lunch is at half eleven.']]}),
  _cjob('poles','Thirty poles','11 December · 08:15',0,1,'slalom',
    'Ski your own slalom on Falcon Ridge. Miss no more than two gates.',{'misses':2},{'misses':0},
    {'ok':{'cash':4200},'good':{'cash':4200,'guests':15,'votes':1}},
    [['lena','I booked a slalom lane, nine till twelve, six mornings. Thirty-one kids, all under sixteen, all awake since five. I was promised a course.'],
     ['margit','There is a course. It’s that bundle of poles on the sledge.'],
     ['margit','Set it down Falcon Ridge, then ski it yourself. If you can’t get through it, neither will a fourteen-year-old who had three hot chocolates for breakfast.'],
     ['lena','Two gates out is my limit. After that I reset it myself, and I charge for my time.']],
    {'fail':[['lena','That’s three. I’m not sending children down something the person who set it can’t ski.'],
      ['margit','Move eleven and twelve half a metre and go again.']],
     'ok':[['lena','It runs. Gate eleven is tight for the little ones, but they need to learn that life has a gate eleven.'],
      ['ilaria','She paid for the week. In advance. I’ve framed the transfer.']],
     'good':[['lena','Clean. All right. I’ll be honest, I came here because the big place down the valley wanted double. I might come back because of the course.'],
      ['ilaria','She’s asked about February. I said yes before she finished the sentence.']]}),
  _cjob('sweep','Sweep','17 December · 16:15',0,2,'glade',
    'Sweep the trees on La Rocca at closing. Touch no more than two.',{'hits':2},{'hits':0},
    {'ok':{'votes':1},'good':{'votes':2}},
    [['davide','Four fifteen. Lifts stop at half past. After that somebody skis every line and makes sure nobody’s sitting in the trees with a twisted knee and no signal.'],
     ['davide','Today somebody is you. Take the trees beside La Rocca. Go slowly enough that you’d actually see a person.'],
     ['davide','And don’t hit anything. If staff hit a tree I have to fill in a form. It’s four pages.']],
    {'fail':[['davide','That’s a lot of bark on your jacket. Go again, and look where you want to go, not at the trunk. You steer at what you stare at.']],
     'ok':[['davide','You found the trees, then. Nobody in there?'],
      ['davide','Fine. I’ll leave the form in your locker. Page three is where you draw the tree.']],
     'good':[['davide','Nothing? Not a branch?'],
      ['davide','I told Hannes you’d come out with half a larch down your collar. Now I owe him a beer, and he’ll tell the whole bar why.']]}),
  _cchoice('christmas','Christmas week','20 December · Ticket office',14000,
    [['ilaria','Season passes are in. After the diesel bill and the insurance there’s fourteen thousand euros I can’t immediately see a hole for. This has not happened since I started.'],
     ['margit','The nursery drag lift has been dead since the motor went in March. Half this village learned to ski on that thing.'],
     ['davide','Or we pay Hannes and a second driver to groom twice a night over the holidays. People forgive a small hill if the snow’s still good at two in the afternoon.'],
     ['ilaria','Or we leave it exactly where it is, and for once I walk into the bank in January without practising my face in the car.'],
     ['margit','You’ve been on the snow every day this month. What would you do?']],
    [{'label':'Groom twice a night until Epiphany','detail':'€6,500 in overtime and diesel. Better snow in the afternoons.','cost':6500,'gain':{'guests':45},
      'reply':[['note','Twice a night. Finally somebody asks the snow what it wants. H.'],['ilaria','Afternoon tickets are up. I checked twice.']]},
     {'label':'Get the nursery drag lift running','detail':'€11,000 for a rebuilt motor. Beginners, and the families who own shares.','cost':11000,'gain':{'guests':15,'votes':3},
      'reply':[['margit','It ran at nine this morning. Six children and one grandfather, who says he’s supervising.']]},
     {'label':'Leave it in the bank','detail':'Nothing spent. The overdraft shrinks.','cost':0,'gain':{'votes':1},
      'reply':[['ilaria','The man at the bank offered me a coffee. A real one, from the machine behind the counter.']]}]),
  _cclose('december','December accounts','31 December','Patroller',
    [['margit','Davide wants you on patrol from January. He asked nicely, which worried me. The red jacket’s in your locker.']]),
  _cjob('exchange','Exchange','9 January · Kestrel, Canada',2,1,'bumps',
    'Ski the mogul field on Cedar Run to the bottom.',{},{'medal':True},
    {'ok':{'cash':1500},'good':{'cash':3000,'votes':1}},
    [['davide','Patrol exchange. Kestrel, five days. They send us somebody who’s never seen a drag lift, we send them you.'],
     ['dana','Welcome. We don’t groom Cedar Run after a storm. We let it bump up. People drive four hours for those bumps, and it saves me a cat driver three nights a week.'],
     ['dana','Ski it before you tell your boss it’s a good idea. Knees soft. Look three bumps ahead, not at the one you’re on.']],
    {'ok':[['dana','You got down. Slowly, but you picked the line yourself. That’s most of it.'],
      ['text','Margit: Davide says you want to stop grooming La Rocca on Thursdays. Fine. One night of diesel. Don’t tell Hannes it was your idea.']],
     'good':[['dana','OK, that was properly quick. You sure you people don’t have bumps at home?'],
      ['text','Margit: No grooming on La Rocca Thursdays and Sundays from now on. Hannes says it’s laziness. Ilaria says it’s nine hundred a month.']]}),
  _cjob('forerun','Forerunner','16 January · 09:30',0,2,'downhill',
    'Forerun the downhill on La Rocca. Miss no more than one gate.',{'misses':1},{'misses':0,'trap':90},
    {'ok':{'guests':20},'good':{'guests':35,'votes':1}},
    [['margit','The regional committee is here to decide whether La Rocca can hold a downhill again. The last one was 2009. There’s a man with a clipboard and a woman with a speed gun.'],
     ['ilaria','A race weekend is two hundred entries, plus parents, and everybody eats.'],
     ['margit','They need a forerunner so they can watch the line and get a number off the speed trap. Stay inside the gates. And for once, don’t brake where I can see you.']],
    {'fail':[['margit','You went outside two gates. He wrote it down. He underlined it.'],
      ['margit','They’re here until three. Go back up.']],
     'ok':[['margit','Clipboard says the course is “acceptable”. Speed gun says you were having a careful day.'],
      ['margit','Acceptable gets us the race. I’ll take acceptable.']],
     'good':[['margit','The woman with the gun showed me the number and raised her eyebrows. In a good way, I think. She’s from Belluno, it’s hard to tell.'],
      ['ilaria','They’ve confirmed the last weekend of February. I’m ordering more bread.']]}),
  _cjob('snake','School week','22 January · 10:00',0,0,'free',
    'Lead the school group down Suncrest. Stay under 45 km/h the whole way.',{'top':45},{'top':40},
    {'ok':{'cash':5400},'good':{'cash':5400,'guests':25,'votes':2}},
    [['ilaria','School week. Sixty-two children from Trieste, most of whom saw snow for the first time on Monday.'],
     ['davide','Instructors go in the line, patrol goes in front and sets the speed. That’s you. Suncrest, one run, everybody together.'],
     ['davide','If your speedometer says more than forty-five, there are children behind you doing fifty with their eyes shut. Keep the brakes on. It’s harder than going fast.']],
    {'fail':[['davide','You went over the limit on the steep part and the front ten followed you. Nobody fell.'],
      ['davide','Nobody fell, so we’re both going to stop shaking and do it again properly.']],
     'ok':[['davide','Forty-four and a bit on the steep part. I’m choosing not to have seen that.'],
      ['ilaria','The teacher has paid. Sixty-two lift passes, sixty-two lunches, one lost glove.']],
     'good':[['davide','Dead steady. One of them asked me if you were a robot.'],
      ['ilaria','The teacher wants the same week next year and she’s bringing the other class. I gave her a calendar and a pen before she could change her mind.']]}),
  _cjob('wind','Wind hold','27 January · Cairn, Scotland',7,1,'race',
    'Finish the staff race on The Corrie.',{},{'medal':True},
    {'ok':{'guests':5},'good':{'guests':10,'votes':1}},
    [['margit','Twice this month the wind has shut our top lift and stripped the ridge to stones. Cairn has it worse and they still open. Go and find out how. I spoke to their lift supervisor on the phone. I understood about half.'],
     ['morag','It’s blowing forty. That’s a nice day. See the chestnut paling along the piste edge? Fences. The snow drops out of the wind behind them and stays where we want it.'],
     ['morag','Staff race is on regardless, and you’re entered. Keep low on the top section. The gusts come from your left.']],
    {'ok':[['morag','You finished, which puts you ahead of two of my lifties and the chef.'],
      ['morag','I’ll email your boss the fence drawings. Tell her it’s posts and wire, not a moon landing.']],
     'good':[['morag','Third. In that. On hired kit. I’ll be hearing about this in the staff room till Easter.'],
      ['morag','Fence drawings are in your bag. Tell your boss a kilometre of fence costs less than one day shut.']]}),
  _cchoice('subsidy','The subsidy','30 January · Ticket office',22000,
    [['ilaria','The province has paid the lift subsidy. Twenty-two thousand. It’s three months late, so I’m treating it as a surprise.'],
     ['margit','Morag’s fences. Four hundred metres along the ridge, and the top lift stops closing every time somebody sneezes in Austria.'],
     ['ilaria','Lena’s club would come every winter if we had our own timing. Start gate, finish beam, a display board. We could hire the lane out properly.'],
     ['note','Pay the bank. My father signed that loan. H.']],
    [{'label':'Snow fences on the ridge','detail':'€19,000 for posts, paling and a week of labour. The top stays open in wind.','cost':19000,'gain':{'guests':40,'votes':1},
      'reply':[['davide','Top lift ran all day in a north wind. I stood there and watched it like a man at a christening.']]},
     {'label':'Timing for the race lane','detail':'€9,000, second-hand from a club that folded. Clubs can book the lane.','cost':9000,'gain':{'guests':30,'cash':4000},
      'reply':[['ilaria','Two clubs have booked for March. One asked if there’s a discount for groups. I said this is the discount.']]},
     {'label':'Pay down the overdraft','detail':'All of it stays with the bank. The older members sleep better.','cost':0,'gain':{'votes':2},
      'reply':[['note','Good. H.'],['margit','That’s the longest letter he’s ever written about money.']]}]),
  _cclose('january','January accounts','31 January','Race office',
    [['margit','I’m sixty in April and my knees are seventy. I’ve told the board I’m going after this season. Don’t make a face.'],
     ['margit','From Monday you’re in the race office, and you sit in on the board meetings with me.']]),
  _cjob('zonale','The Zonale','22 February · 13:40',0,1,'race',
    'Race the staff category on Falcon Ridge. Miss no more than one gate.',{'misses':1},{'misses':1,'medal':True},
    {'ok':{'guests':20},'good':{'guests':35,'votes':2}},
    [['ilaria','Two hundred and fourteen entries. I’ve sold out of bread twice and it’s ten o’clock.'],
     ['margit','The staff category runs last. Every lift company in the valley sends somebody. We haven’t sent anybody since Davide’s knee.'],
     ['davide','My knee is fine. It’s a tactical retirement.'],
     ['margit','You’re our entry. I don’t need you to win. I need you not to ski out in front of two hundred parents holding phones.']],
    {'fail':[['margit','You straddled a gate. It happens. They’ve given you a rerun because the timing beam “may have been faulty”. It was not faulty. Go.']],
     'ok':[['margit','Mid-table. Respectable. The man from the Sass Alto cable car came last and blamed his wax.'],
      ['ilaria','Nobody will remember your time. They’ll remember that the car park worked.']],
     'good':[['margit','Podium in the staff race. There’s a salami and a certificate. The salami is yours. The certificate goes on the wall of the ticket office.'],
      ['note','Saw it from the cat. Not bad. H.']]}),
  _cjob('park','Small jumps','25 February · 08:30',0,0,'park',
    'Test the new park line on Suncrest. Land at least one clean jump.',{'landings':1},{'landings':1,'points':700},
    {'ok':{'guests':15},'good':{'guests':30,'votes':1}},
    [['davide','The teenagers have built a jump behind the mid-station out of snow and a pallet. I’ve knocked it down three times. They rebuild it by lunch.'],
     ['margit','So we build them a proper one where patrol can see it. Hannes shaped three tables on the side of Suncrest last night. Complained the whole time. Did it beautifully.'],
     ['davide','Somebody over twenty-five has to test it before we open it. Land one clean and I’ll sign it off.']],
    {'fail':[['davide','You’re meant to land on your feet. Again, and stay over the middle.']],
     'ok':[['davide','One clean landing. Signed off. The second table’s a bit short, I’ll tell Hannes.'],
      ['davide','Actually, you tell Hannes.']],
     'good':[['davide','All right, show-off. There are fourteen-year-olds over there pretending they weren’t watching.'],
      ['ilaria','Under-eighteen day passes are up a third this week. I’m not saying it’s the jumps. It’s the jumps.']]}),
  _cjob('trees','Tree skiing','27 February · Asahi, Japan',3,1,'glade',
    'Ski Snow Garden through the trees. Touch no more than two.',{'hits':2},{'hits':0},
    {'ok':{'guests':10},'good':{'guests':20,'votes':1}},
    [['margit','The board wants to know why people fly to Japan to ski between trees when we have trees. Kenji at Asahi has agreed to show you. Take notes. Bring back tea.'],
     ['kenji','We don’t cut runs here. We thin the birch a little in summer, mark a way in and a way out, and the snow does the rest. Guests pay extra to go in with a guide.'],
     ['kenji','Follow my track, then choose your own. Don’t look at the trees. Look at the white between them.']],
    {'fail':[['kenji','That was several trees. Sit down for a minute. Then we go again, and this time you breathe out in the turn.']],
     'ok':[['kenji','A little contact. The birch forgives. In your larch forest, I think, less.'],
      ['kenji','A marked entry, a marked exit, a guide. People like to know it’s on purpose.']],
     'good':[['kenji','Clean. You skied the gaps. Most visitors ski the trees and are surprised when they arrive.'],
      ['kenji','I’ve written down how we mark the gates. Give it to your patrol leader. And here is the tea.']]}),
  _cjob('offer','The offer','28 February · 15:00',0,3,'free',
    'Guide Corinne Aubry down Canalone.',{},None,
    {'good':{'votes':1}},
    [['corinne','I’m the person everybody in this village has been told not to talk to. I’d like to see the top. Margit says you’re the one who skis Canalone.'],
     ['margit','Take her. If she’s buying it she should know what it is.'],
     ['corinne','I’m not here to close it. We’d put in a six-seater and a car park, and it would make money for the first time in twenty years. I’d just like to see what’s up there before somebody draws on it.']],
    {'good':[['corinne','That’s better than anything we own. And you can’t put two thousand people a day down it, which is why we’d never open it.'],
      ['corinne','The offer is fair. Your members should read it properly. Tell them I said that as well.'],
      ['margit','Well?'],
      ['margit','No, don’t tell me. Tell the assembly.']]}),
  _cchoice('assembly','Before the assembly','1 March · Board room',0,
    [['margit','The assembly is the thirtieth of March. Thirty-eight households, one vote each, twenty to keep the lifts. Half of them haven’t seen the accounts since 2015, because nobody dared show them.'],
     ['ilaria','I’d show them. Every page. It’s bad, but it’s less bad than what they’re imagining, and it’s been getting better since December.'],
     ['davide','Or give them something to vote for. The other eight mountains on the exchange want a shared season pass. One pass, nine hills. Our name on the same list as Arolla.'],
     ['margit','There’s a third way. Corinne would take a minority stake instead. A hundred and twenty thousand in the account by Friday, and a stranger at every board meeting for ever.']],
    [{'label':'Open the books to every member','detail':'No cost. Every household gets the accounts and an evening to ask questions.','cost':0,'gain':{'votes':3},
      'reply':[['ilaria','Three hours. Forty-one questions. Old Pichler asked what a “deferred liability” was, and then explained it to the man next to him better than I had.']]},
     {'label':'Sign the nine-mountain pass','detail':'€6,000 joining fee. Visitors from eight other resorts.','cost':6000,'gain':{'guests':60,'votes':1},
      'reply':[['ilaria','First pass scanned at the gate this morning. A couple from Norway. They asked where the rest of the resort was, and then they stayed all day.']]},
     {'label':'Take the minority investment','detail':'€120,000 comes in. Some members will call it selling by the back door.','cost':-120000,'gain':{'votes':-3},
      'reply':[['ilaria','The money arrived at nine. By eleven I’d had four phone calls from members, and none of them wanted to know the balance.']]}]),
  _cclose('february','February accounts','2 March','Acting operations manager',
    [['margit','I’ve a hospital appointment about the knee on Monday, and after that I’m on a stick. You run the hill for March.'],
     ['margit','I’ll be in the office, pretending not to watch.']]),
  _cjob('cross','Föhn','9 March · 08:40',0,1,'cross',
    'Test the Vento Cross course on Falcon Ridge before the village races it.',{},{'medal':True},
    {'ok':{'guests':25,'votes':1},'good':{'guests':40,'votes':2}},
    [['davide','Föhn’s in. Plus nine at the top station at seven this morning. It’ll be ice till ten and soup after two.'],
     ['ilaria','And it’s the Vento Cross today. Banked turns, rollers, a barbecue. A hundred and forty entries, including the mayor.'],
     ['margit','Your call. You’re running the hill.'],
     ['davide','I’d go at nine, while it’s firm. Somebody should ride it first so we know the berms hold. You gave the order, so that’s you.']],
    {'ok':[['davide','Berms held. The third roller’s soft on the landing, I’ll put a fence across it.'],
      ['ilaria','The mayor came ninety-first. He’s delighted. He thinks there were more people.']],
     'good':[['davide','That’ll do. The berms held, and you’ve set a time the teenagers will spend all day failing to beat.'],
      ['ilaria','The mayor came ninety-first and bought a round. He’s asked what else the lift company needs. I have a list.']]}),
  _cjob('closing','Closing','21 March · 16:40',0,3,'glade',
    'Sweep the Canalone trees at closing. Touch no more than three.',{'hits':3},{'hits':1},
    {'ok':{'votes':1},'good':{'votes':2}},
    [['ilaria','Davide’s broken his wrist.'],
     ['davide','On my own front steps. Carrying the recycling. Thirty years of skiing and I’m taken out by a box of bottles.'],
     ['davide','Somebody has to sweep Canalone tonight. There were tracks going into the trees at three, and I counted fewer coming out.'],
     ['margit','I can’t. You can.']],
    {'fail':[['davide','You’re no use to them wrapped round a larch. Slower. They’re not going anywhere.']],
     'ok':[['davide','Two snowboarders from Padova, sitting on a log, eating crisps. Lost, apparently. With a view of the car park.'],
      ['davide','You got them down. That’s the job.']],
     'good':[['davide','Two snowboarders from Padova, sitting on a log, eating crisps. You were in and out in twenty minutes and you didn’t touch a thing.'],
      ['davide','I’ve done that sweep for eleven years. I’m telling the assembly you can have it.']]}),
  _cjob('coppa','Coppa Vento','30 March · 10:00',0,2,'downhill',
    'Open the Coppa Vento on La Rocca. Miss no more than one gate.',{'misses':1},{'misses':1,'medal':True},
    {'ok':{'votes':1},'good':{'votes':3}},
    [['margit','Last day of the season. The Coppa Vento goes down La Rocca at ten, the assembly sits at four. Every member will be at both.'],
     ['hannes','I groomed it twice. I don’t usually come out in daylight.'],
     ['margit','He wants you to open the course. It’s the driver’s choice who goes first. It’s been Davide since 2011.'],
     ['hannes','Don’t brake at the compression. It was fine in 1994 and it’s fine now.']],
    {'fail':[['margit','Two gates. They’ll let the opener go again, nobody’s started the clock. Hannes is pretending he didn’t see.']],
     'ok':[['hannes','You braked at the compression.'],
      ['hannes','Everybody does. You got down it. That’s enough for today.']],
     'good':[['hannes','You didn’t brake.'],
      ['margit','That’s the most he’s said to anyone since his wedding. Go and get changed. The assembly starts at four and you’re sitting at the front.']]}),
  _cclose('march','March accounts','30 March · 15:30','Acting operations manager',
    [['ilaria','That’s the season. I’m reading these numbers out at four, exactly as they are.']]),
  {'type':'vote','id':'vote','title':'The assembly','when':'30 March · Village hall'}
])
roles = ['Piste hand', 'Patroller', 'Race office', 'Acting operations manager']


def judge(item, result):
    """What a run has to show for each tier ('fail', 'ok' or 'good'). Limits are "no more than" except landings,
    points and the speed trap, which are "at least"."""
    if not isinstance(result, dict) or result.get('finished') is not True: return 'fail'
    r = result
    def meets(rule):
        if not _truthy(rule): return False
        n = lambda k: _num(rule, k)
        v = lambda k: _num(r, k)
        trap = r.get('trap')
        cover = r.get('cover')
        medal = r.get('medal', _MISSING)
        return not (n('misses') < v('misses') or n('hits') < v('hits') or n('falls') < v('falls') or n('top') < v('top') * 3.6 or
                    n('landings') > v('landings') or n('points') > v('points') or
                    n('trap') > (_number(trap) if _truthy(trap) else 0) * 3.6 or
                    (_truthy(rule.get('medal')) and not (_num(r, 'medal') >= 0)) or
                    (_truthy(rule.get('gold')) and not (medal is not _MISSING and isinstance(medal, (int, float)) and not isinstance(medal, bool) and medal == 0)) or
                    # Work jobs: share of the lane groomed (percent, at least), jolts to the sled and seconds taken (no more than).
                    # A run that measured none of these (the job ridden as a plain descent) is not failed on them.
                    n('cover') > (n('cover') if cover is None else _number(cover)) or n('jolts') < v('jolts') or n('time') < v('time'))
    if not meets(item.get('need')): return 'fail'
    best = item.get('best')
    return 'good' if not _truthy(best) or meets(best) else 'ok'


def hint(item):
    """A few words for the start gate."""
    n = _get(item, 'need')
    if not _truthy(n): return ''
    if _truthy(n.get('top')): return 'Stay under ' + _str(n['top']) + ' km/h'
    if 'hits' in n: return 'Touch no more than ' + _str(n['hits']) + (' tree' if _is(n['hits'], 1) else ' trees')
    if 'misses' in n: return 'No more than ' + _str(n['misses']) + ' missed ' + ('gate' if _is(n['misses'], 1) else 'gates')
    if _truthy(n.get('landings')): return 'Land one jump cleanly'
    if _truthy(n.get('cover')): return 'Groom at least ' + _str(n['cover']) + '% of the lane'
    if 'jolts' in n: return 'No more than ' + _str(n['jolts']) + ' hard ' + ('knock' if _is(n['jolts'], 1) else 'knocks') + ' to the sled'
    if _truthy(n.get('time')): return 'Down inside ' + _str(math.floor(n['time'] / 60)) + ':' + _str(math.fmod(n['time'], 60)).rjust(2, '0')
    if _truthy(n.get('gold')): return 'Only a gold-medal time wins'
    if 'falls' in n: return ('No more than ' + _str(n['falls']) + (' fall' if _is(n['falls'], 1) else ' falls')) if _truthy(n['falls']) else 'Stay on your feet'
    return ''


def month(guests):
    takings = _round(guests * weeks * yieldPerVisit / 100) * 100
    return {'takings': takings, 'running': running, 'net': takings - running}


def tally(state):
    bank = -2 if state['cash'] < 0 else 1 if state['cash'] >= 40000 else 0
    votes = max(0, min(members, state['votes'] + bank))
    return {'votes': votes, 'against': members - votes, 'bank': bank, 'kept': votes >= majority}


def finale(result, cash):
    """The last scene depends on the count and on what the account looked like when Ilaria read it out."""
    count = _str(result['votes']) + ' to ' + _str(result['against'])
    bank = [['ilaria', 'I had to read out the overdraft. Two people at the back changed their minds while I was still on the page.']] if result['bank'] < 0 else \
        [['ilaria', 'I read out the balance twice, because the first time nobody believed me.']] if result['bank'] > 0 else []
    if result['kept']:
        return [*bank,
                ['ilaria', count + '. The lifts stay with the village.'],
                ['margit', 'The board has one more item. I’m retiring, which you know. They need an operations manager, and I’ve told them I’m not training another one.'],
                ['hannes', 'I proposed you. Davide seconded. He used his good hand.'],
                ['margit', 'Keys are on the hook. The radio’s on the other hook. Lunch is still at half eleven.']]
    return [*bank,
            ['ilaria', count + '. The offer is accepted.'],
            ['margit', 'It’s not the worst thing. They’ll build the six-seater and the car park, and people will come. It just won’t be ours.'],
            ['corinne', 'I meant what I said about the offer being fair. I also need somebody to run this mountain who knows where tower six leaks. The job’s yours if you want it.'],
            ['davide', 'Take it. Somebody has to tell them where not to put the car park.']]


# A book is one story for the engine below: its script, where the numbers start, how far a saved number may stray
# (range) and where a gain stops (hold), plus whatever its month ends and its last scene need.
def _vento_role(step, s=None):
    name = roles[0]
    for i in range(step):
        if career_script[i]['type'] == 'close': name = career_script[i]['role']
    return name
def _vento_close(s): s['cash'] += month(s['guests'])['net']
def _vento_view(out, s, item, *_):
    if item['type'] == 'close': out['statement'] = month(s['guests'])
    if item['type'] == 'vote':
        out['result'] = tally(s); out['lines'] = finale(out['result'], s['cash'])
vento = {'id': 'vento', 'title': 'One winter at Vento', 'key': 'alpineworld.career.v1', 'script': career_script, 'start': career_start,
         'range': {'cash': [-5e6, 5e6], 'guests': [0, 5000], 'votes': [-20, 80]}, 'hold': {'guests': [0, math.inf]},
         'role': _vento_role, 'close': _vento_close, 'view': _vento_view}


def _last(item):
    """The last item of a script is its ending: the vote, or "end"."""
    return item['type'] == 'vote' or item['type'] == 'end'


class Career:
    """createCareer's closure as an object: the same methods, and the state as .s, .saved, .active."""
    def __init__(self, storage, key=None, book=None):
        book = vento if book is None else book
        self.storage, self.key, self.book = storage, (vento['key'] if key is None else key), book   # key=vento.key, whatever the book
        self.script, self.range = book['script'], book['range']
        self.names = list(book['start'])
        self.s, self.saved, self.active = self._fresh(), True, None
        script, names, rng = self.script, self.names, self.range
        try:
            raw = storage.getItem(self.key)
            if raw is not None:
                v = _parse(raw)
                if not isinstance(v, dict): raise ValueError()
                step, stage, tier, pick = v.get('step', _MISSING), v.get('stage'), v.get('tier', _MISSING), v.get('pick', _MISSING)
                if (not _whole(step) or step < 0 or step >= len(script) or stage not in ('brief', 'fail', 'debrief') or
                        not isinstance(tier, str) or tier not in ('', 'ok', 'good') or not _whole(pick) or
                        not all(_whole(v.get(k)) and rng[k][0] <= v[k] <= rng[k][1] for k in names) or
                        not isinstance(v.get('picks'), (dict, list)) or not isinstance(v.get('tiers'), (dict, list))):
                    raise ValueError()
                item = script[int(step)]
                if stage == 'debrief' and (not _truthy(item['after'].get(tier)) if item['type'] == 'job' else
                                           _at(item['options'], pick) is None if item['type'] == 'choice' else True):
                    raise ValueError()
                s = {'step': int(step), 'stage': stage, 'tier': tier, 'pick': int(pick), 'picks': {}, 'tiers': {}}
                for k in names: s[k] = int(v[k])
                for it in script:
                    p = _get(v['picks'], it['id'])
                    if it['type'] == 'choice' and _whole(p) and _at(it['options'], p) is not None: s['picks'][it['id']] = int(p)
                    t = _get(v['tiers'], it['id'])
                    if it['type'] == 'job' and isinstance(t, str) and t in ('ok', 'good'): s['tiers'][it['id']] = t
                self.s = s
        except Exception:
            self.saved = False
        self._unlock()

    def _fresh(self):
        return {'step': 0, 'stage': 'brief', 'tier': '', 'pick': -1, **self.book['start'], 'picks': {}, 'tiers': {}}

    # Winning the main story opens free roam, for good.
    def _unlock(self):
        if _truthy(self.book.get('unlock')) and self.script[self.s['step']]['type'] == 'end':
            try: self.storage.setItem(self.book['unlock'], '1')
            except Exception: pass

    def _save(self):
        try: self.storage.setItem(self.key, _stringify(self.s)); self.saved = True
        except Exception: self.saved = False

    def _apply(self, gain):
        s, hold = self.s, self.book.get('hold') or {}
        for k in self.names:
            if isinstance(gain, dict) and _truthy(gain.get(k)):
                low, high = hold.get(k) or [-math.inf, math.inf]
                s[k] = max(low, min(high, s[k] + gain[k]))

    # "knee:2" is true when that decision went that way, "last:good" when that job ended on that tier, and "!"
    # turns either round. A line or a whole job can depend on one.
    def _met(self, rule):
        no = rule[0] == '!'
        parts_ = rule[int(no):].split(':')
        id, value = parts_[0], (parts_[1] if len(parts_) > 1 else None)
        got = self.s['picks'].get(id)
        if got is None: got = self.s['tiers'].get(id)
        if got is None: got = ''
        return (_str(got) == value) != no

    def _said(self, lines):
        return [[l[0], l[1]] for l in lines if len(l) < 3 or not _truthy(l[2]) or self._met(l[2])]

    # A job that is only for one branch of a decision, or for a rider short of a number.
    def _skipped(self, it):
        if _truthy(it.get('only')) and not self._met(it['only']): return True
        skip = it.get('skip')
        return _truthy(skip) and all(k in self.s and self.s[k] >= skip[k] for k in skip)

    def view(self):
        s, script, book = self.s, self.script, self.book
        item = script[s['step']]
        def counted(i): return i['type'] == 'job' and (not (_truthy(i.get('only')) or _truthy(i.get('skip'))) or _truthy(s['tiers'].get(i['id'])) or i is item)
        out = {'book': book['id'], 'title': book['title'], 'step': s['step'], 'total': len(script), 'item': item, 'stage': s['stage'], 'tier': s['tier'],
               'pick': s['pick'], 'role': book['role'](s['step'], s), 'saved': self.saved,
               'jobs': sum(1 for i in script if counted(i)), 'done': sum(1 for i in script[:s['step']] if counted(i))}
        for k in self.names: out[k] = s[k]
        if item['type'] == 'job':
            if s['stage'] == 'debrief':
                g = item['gain'].get(s['tier'])
                out['gain'] = g if _truthy(g) else None
            after = item['after']
            out['lines'] = self._said(after[s['tier']] if s['stage'] == 'debrief' else after['fail'] if s['stage'] == 'fail' and _truthy(after.get('fail')) else item['brief'])
        elif item['type'] == 'choice':
            o = _at(item['options'], s['pick'])
            if s['stage'] == 'debrief':
                if 'cash' in s: out['gain'] = {**(o.get('gain') or {}), 'cash': ((o.get('gain') or {}).get('cash') or 0) + item['fund'] - o['cost']}
                else: out['gain'] = o['gain'] if _truthy(o.get('gain')) else None
            out['lines'] = self._said(o['reply'] if s['stage'] == 'debrief' else item['brief'])
        elif _truthy(item.get('brief')):
            out['lines'] = self._said(item['brief'])
            if _truthy(item.get('gain')): out['gain'] = item['gain']
        if book.get('view'): book['view'](out, s, item, self._said)
        return out

    # Call only from the story's own start action and keep the handle with that run, so an ordinary ride can
    # never move the story on. `run` is {'n', 'r', 'mode'} (a story item will do).
    def begin(self, run):
        self.active = None
        item = self.script[self.s['step']]
        if item['type'] != 'job' or not all(_strict(item[k], run.get(k, _MISSING)) for k in ('n', 'r', 'mode')): return None
        self.active = {'id': item['id']}
        return self.active

    def finish(self, handle, result):
        s = self.s
        if self.active is None or self.active is not handle: return {'status': 'ignored'}
        self.active = None
        item = self.script[s['step']]
        tier = judge(item, result)
        if tier == 'fail':
            # A worse second attempt never takes away a result already earned.
            if s['stage'] != 'debrief': s['stage'] = 'fail'; self._save()
            return {'status': 'retry', 'tier': tier}
        if s['stage'] != 'debrief' or tier == 'good': s['stage'] = 'debrief'; s['tier'] = tier; self._save()
        return {'status': 'done', 'tier': s['tier']}

    def choose(self, i):
        s = self.s
        item = self.script[s['step']]
        if item['type'] != 'choice' or s['stage'] != 'brief' or _at(item['options'], i) is None: return False
        o = _at(item['options'], i)
        s['pick'] = i; s['picks'][item['id']] = i; s['stage'] = 'debrief'
        if 'cash' in s: s['cash'] += (item.get('fund') or 0) - (o.get('cost') or 0)
        self._apply(o.get('gain'))
        self._save()
        return True

    def advance(self):
        s = self.s
        item = self.script[s['step']]
        if _last(item): return False
        if item['type'] == 'job':
            if s['stage'] != 'debrief': return False
            s['tiers'][item['id']] = s['tier']
            self._apply(item['gain'].get(s['tier']))
        elif item['type'] == 'choice':
            if s['stage'] != 'debrief': return False
        elif item['type'] == 'close': self.book['close'](s)
        else: self._apply(item.get('gain'))
        s['step'] += 1
        while self._skipped(self.script[s['step']]): s['step'] += 1
        s['stage'] = 'brief'; s['tier'] = ''; s['pick'] = -1
        self._save()
        self._unlock()
        return True

    def reset(self):
        self.s = self._fresh()
        self.active = None
        self._save()

    def fitness(self):
        """How much of their strength the rider has on a job: 1, unless the book keeps a form."""
        return self.book['fitness'](self.s) if self.book.get('fitness') else 1

    def cancel(self): self.active = None


def create_career(storage, key=None, book=None):
    return Career(storage, key, book)


# =====================================================================================================
# saga.js: Fall Line. Sixteen years, from the button lift at Vento to the Olympic downhill on the face where
# your father's racing stopped. It runs on the engine above and keeps its own save. Two numbers carry it:
# form (0 to 100, what the legs have) and ranking points.
# =====================================================================================================
sagaKey = 'alpineworld.saga.v1'
selection = 200                  # points on the list that put a name forward for the Games
parts = ['Home', 'The club', 'The circuit', 'Lumière', 'The knee', 'The way back', 'The Games']
# One world: the people of the lift company are the people of "One winter at Vento". Parents are called what the
# rider calls them.
people = {**cast, **{
  'dad':['Dad','Ivo Rainer. Rental shop, Vento'],
  'mum':['Mum','Giulia Demetz. Radiographer'],
  'lena':['Lena Brandt','Coach'],
  'hannes':['Hannes Pichler','Night groomer'],
  'ilaria':['Ilaria Bonatti','Ticket office'],
  'gamper':['Andrea Gamper','Teammate'],
  'gerard':['Gérard Montel','Chef de piste, Lumière'],
  'marta':['Marta Deluca','Physiotherapist'],
  'pip':['Pip Carmody','Race secretary, Tasman']
}}
# Paper is a note from Dad in the kit bag. A text names its sender.
labels = {'note': 'Note in the kit bag', 'text': 'Phone'}
def _job(id, age, title, when, n, r, mode, day, goal, need, best, gain, brief, after, more=None):
    return {'type': 'job', 'id': id, 'age': age, 'title': title, 'when': when, 'n': n, 'r': r, 'mode': mode, 'day': day, 'goal': goal, 'need': need,
            'best': best, 'gain': gain, 'brief': brief, 'after': after, **(more or {})}
def _choice(id, age, title, when, brief, options):
    return {'type': 'choice', 'id': id, 'age': age, 'title': title, 'when': when, 'brief': brief, 'options': options}
def _scene(id, age, title, when, brief, gain=None, more=None):
    return {'type': 'scene', 'id': id, 'age': age, 'title': title, 'when': when, 'brief': brief, 'gain': gain, **(more or {})}
def _part(no, items): return [{**i, 'part': no} for i in items]
# A lesson is a job ridden as a drill (lesson.js) on an ordinary run. `coach` teaches it and `say` is what they
# answer each fault with (`board` where a snowboard is told something else). Done on any of its three tries it is
# "good"; "ok" is moved on from. Passing it brings the story to stage `teach`. A child is drawn at a child's size,
# as on the childhood jobs.
def _lesson(id, age, title, when, n, r, day, drill, coach, teach, goal, brief, after, say, board=None, gain=None):
    board = {} if board is None else board
    gain = {} if gain is None else gain
    return {'type': 'job', 'id': id, 'age': age, 'title': title, 'when': when, 'n': n, 'r': r, 'mode': 'free', 'day': day, 'goal': goal,
            'need': {}, 'best': {'misses': 2}, 'gain': {'ok': gain.get('ok') or {}, 'good': gain.get('good') or {}}, 'brief': brief, 'after': after,
            'lesson': drill, 'coach': coach, 'who': people[coach][0], 'teach': teach, 'say': say, 'board': board,
            **({'small': [.6, .66, .72, .76, .8, .82, .84][age - 6]} if age < 13 else {})}
# What gets said whichever way a run went, after the lines about the run.
lift=[['margit','The chairlift also works, Ivo. You’ve had a pass for it for eight years.'],['dad','I like this lift.']]
split=[['lena','I was at Lumière the day your father went. I’d raced the day before. We were all at the finish.'],
  ['lena','He was green at the second split. Four tenths up. Then the clock kept running and nobody came round the corner.'],
  ['lena','That’s what I saw. I’m telling you now so somebody in France doesn’t tell you first.']]
panda=[['hannes','I drove to Lumière. That March. Nine hours in the old Panda.'],
  ['hannes','He was asleep. I left the newspaper on the bed and drove back.'],
  ['hannes','Don’t tell him. He thinks the nurse brought it.']]
tenths=[['dad','I was up four tenths at the split. You can feel that. You don’t need the board to tell you.'],
  ['dad','So I thought, straight.'],
  ['dad','That’s all it was. I’ve had twenty-five years to find something else and there isn’t anything.'],
  ['dad','Same again tomorrow. Shop’s quiet till four.']]
handles=[['davide','Who had the handles when they brought you off at Lumière?'],['davide','No. I never saw mine either.']]
auckland=[['lena','I’ve entered you for New Zealand in August. The federation’s paying for the flight and nothing else.']]
walked=[['mum','He came. He drove, I slept. This morning he walked up to the Verrou. He wouldn’t take the skidoo. It took him an hour.'],
  ['gerard','He stood where I stand. We talked about the fence. Then about wax. He says it will be minus eight on Sunday.'],
  ['gerard','It will be minus four.']]
# A line is [speaker, text] or [speaker, text, rule]. A rule such as "line:0" keeps the line for one branch of a decision.
script = tuple([
  *_part(1,[
  _lesson('box',6,'The box','26 December · 15:20',0,4,'3-0','stop','dad',0,
    'Glide down Strada del Bosco to the box Dad has stamped out, and stop inside it.',
    [['mum','Santo Stefano. The shop’s shut, so he’s been out there since two. Go and see before he comes in for you.'],
     ['dad','See the box? Four poles. I stamped it out with my boots.'],
     ['dad','You go down to it and you stop in it. Not before, not after. In.'],
     ['dad','Miss it and there’s another one further down. And one after that. I made three.'],
     ['mum','He made four. One’s in the car park. Don’t ask.']],
    {'fail':[['dad','Three boxes. You went through all three. It’s all right, they’re only boxes.'],
      ['dad','We walk up. Same boxes. I’ll stamp them again.']],
     'ok':[['dad','We’ll leave the boxes. They’ll be there tomorrow.'],
      ['mum','He means it. He’ll go out with a torch and stamp them again.']],
     'good':[['dad','Box.'],
      ['dad','You stopped where you said you’d stop. People can’t do that at forty.'],
      ['mum','Hot chocolate. He’s paying.']]},
    {'open':'Tips close, heels out. Make it a wedge.','fast':['Wider. Push your heels out.','Hands where I can see them. And heels out.'],
     'over':['Past it. That’s all right, there’s another one.','Past again. Push before the box, not in it.'],'short':'You stopped early. Let go a bit and slide in.',
     'wide':'That’s nobody’s box. Mine’s the one with the poles.','pass':['Box.','Stopped. In it.','That’s the one.'],
     'again':['Next box. Same again.','Last box. I didn’t make a fourth. I did, but it’s in the car park.'],'fall':'Up. Skis across the hill first, then stand.'},
    {'open':'Heel edge. Let it slide, then press to stop.','fast':['Sit into your heels. More.','Hands where I can see them. Heels.'],'fall':'Up. Sit, board across the hill, then stand.'}),
  _lesson('button',6,'The button','27 December · 10:00',0,4,'3-0','lift','dad',0,
    'Ride the button lift at the bottom of Strada del Bosco. Take the button as it reaches you.',
    [['dad','We’re not walking up again. Button lift.'],
     ['dad','It comes round behind you. You don’t grab it early. You don’t sit on it. It’s a button, not a chair.'],
     ['margit','Ivo. Six years old. I’ll slow it down.'],
     ['dad','Don’t slow it down.'],
     ['margit','I’ve slowed it down.']],
    {'ok':[['margit','You got there. Nobody gets the first one. Your father didn’t.'],
      ['dad','I was four.']],
     'good':[['margit','First one, clean. Your father fell off his first one. I was holding it.'],
      ['dad','I was four.'],
      ['margit','You were five.']]},{}),
  _lesson('cones',6,'Four cones','27 December · 11:30',0,4,'3-0','cones','dad',0,
    'Go round the outside of Dad’s cones on Strada del Bosco, one each way in turn.',
    [['dad','Cones. From the shop. Margit doesn’t know.'],
     ['dad','Round the outside of every one. Left of this one, right of the next. Look at the next cone, not the one you’re at.'],
     ['dad','Turning is just leaning on one foot. The other one comes with you.'],
     ['mum','He learned on a road. He wants you to know that.']],
    {'fail':[['dad','You did the left ones. The right ones you went straight at.'],
      ['dad','Everybody has a side. Mine’s left. Yours isn’t decided yet. Again.']],
     'ok':[['dad','Cones again tomorrow. And the day after. They don’t go anywhere.']],
     'good':[['dad','Four. Both ways.'],
      ['dad','I turn properly one way. You turn both. Don’t tell your mother, she’ll frame it.']]},
    {'open':'Lean on the outside foot. Look at the cone after.','fast':['Too quick. Heels out, then turn.','Hands where I can see them. Slower.'],
     'inside':['Wrong side. Round the outside of it.','Other side. Look past it, not at it.'],'hit':'That was my cone. Round it, not through it.',
     'wide':'Too far out. You’re not going round the barn.','pass':'Four. Both ways.','again':['Next four. Same.','Last lot. I ran out of cones.'],
     'fall':'Up. Skis across the hill first.'},
    {'open':'Heel edge, drift across. Then toes, drift back.','fall':'Up. Sit, board across the hill, then stand.'}),
  _job('road',6,'The forest road','27 December · 15:10',0,4,'free','3-0',
    'Follow Dad down Strada del Bosco as far as the hay barn. Stay under 30 km/h.',{'top':30},{'top':24},
    {'ok':{'form':2},'good':{'form':4}},
    [['dad','Shop’s quiet till four. Boots on. No. Other feet.'],
     ['dad','Button lift up, then the forest road down as far as the hay barn. I go first. You stay in my tracks.'],
     ['dad','I only turn properly one way. You’ll see. Don’t copy that bit.'],
     ['dad','If it gets fast, turn up the hill. The hill does the braking.'],
     ['dad','And hands where you can see them. If you can’t see them, I can’t either.'],
     ['mum','He’s had two coffees and no lunch. If he says “one more”, the answer is no. You’re six. You’re allowed to say no to him.']],
    {'fail':[['dad','You passed me at the second bend. I’ve got one good leg and I was still in front until then.'],
      ['dad','Behind. Again.']],
     'ok':[['dad','You were on my heels at the trough. I could hear you.'],
      ['dad','Further back tomorrow. It’s a road, there’s room.']],
     'good':[['dad','Barn.'],
      ['dad','You didn’t pass me and you didn’t sit down. That’s the lesson. Tomorrow it’s the same lesson.'],
      ['mum','He told the whole shop you turned both ways. He told a man from Rotterdam twice.']]},{'until':0.2,'small':0.6}),
  _lesson('snake',7,'No stopping','30 January · 15:10',0,4,'3-0','link','dad',1,
    'Link six turns down Strada del Bosco without stopping between them.',
    [['dad','You stop after every turn. Turn, stop, think, turn. Like a tram.'],
     ['dad','Today no stopping. Six, one into the next. When one’s finishing, the next one’s already started.'],
     ['dad','Don’t wait for permission. Nobody’s going to give it.'],
     ['margit','He told me you’re ready for the chair. I said finish his road first.']],
    {'fail':[['dad','You stopped at four every time. Four’s not a number, it’s a habit.'],
      ['dad','Again.']],
     'ok':[['dad','We’ll come back to it. The road isn’t going anywhere.']],
     'good':[['dad','Six.'],
      ['dad','You didn’t stop once. I had to ski properly to keep up.'],
      ['mum','He’s lying on the floor. He says it’s his back. It isn’t his back.']]},
    {'open':'Turn, and turn again. Don’t stop.','stop':['You stopped. Keep it moving.','Stopped again. Nothing’s wrong. Keep going.'],
     'straight':'Turn. You’re going straight at the barn.','fast':'Too fast. Finish the turn, up the hill a bit.','shallow':'Further round. Finish it.',
     'few':'Not six. Again from the flags.','pass':'Six. That’s skiing.','again':['Next flags. Same.','Last flags. Then we eat.'],'fall':'Up. Skis across the hill first.'},
    {'open':'Heel, toe, heel. Don’t stop on an edge.','pass':'Six. That’s riding.','fall':'Up. Sit, board across the hill, then stand.'}),
  _job('poles',7,'Twelve poles','6 February · 15:20',0,4,'race','3-1',
    'Follow Dad’s turns through the twelve gates on Strada del Bosco. Miss no more than three.',{'misses':3},{'misses':0},
    {'ok':{'form':2},'good':{'form':4}},
    [['dad','Twelve gates, down to the barn. They’re rental poles. The broken ones.'],
     ['margit','Ivo. Are those my poles?'],
     ['dad','They were in the skip.'],
     ['margit','They were next to the skip.'],
     ['dad','Turn where I turned. Not after. Where.'],
     ['dad','Red, blue, red, blue. Two reds in a row and one of us has gone wrong.']],
    {'fail':[['dad','You went from four straight to nine. That’s a different sport.'],
      ['dad','Again. Look at the next one. The one you’re at is finished.']],
     'ok':[['dad','You missed the blue by the water trough. Everybody misses that one. I put it there on purpose.'],
      ['margit','He did. I watched him pace it out.'],*lift],
     'good':[['dad','Twelve.'],
      ['margit','All twelve? At seven?'],
      ['margit','Keep the poles. I never saw them.'],*lift]},{'until':0.35,'small':0.66}),
  _lesson('together',8,'No brakes','28 December · 15:10',0,4,'3-0','match','dad',2,
    'Six turns on Strada del Bosco with no braking and enough speed to let them run.',
    [['dad','Befana race on the sixth. Forty-four children and some of them can ski.'],
     ['dad','So no more braking. Six turns, and the speed comes off in the turn, not in between them.'],
     ['dad','You know how to stop. That was last winter. Now you don’t need to.'],
     ['mum','He’s been reading a book about it. From the library. He hid it in the van.']],
    {'fail':[['dad','You brake when you get scared. Everybody does. Scared means you’re going fast enough.'],
      ['dad','Again.']],
     'ok':[['dad','We’ll do it at the race. You find out quick at a race.']],
     'good':[['dad','Six.'],
      ['dad','I watched your feet the whole way down. Nothing to say. That doesn’t happen.']]},
    {'open':'Let them come together. Both skis, same way.','brake':['That was the brake. No brake.','Braked again. Trust the turn.'],
     'slow':'Faster. Let them run, they want to.','fast':'Too quick. Finish the turn round.','straight':'Turn.','stop':'No stopping either.',
     'shallow':'Further round.','pass':'Six. Skis together. That’s parallel.','again':['Next flags.','Last flags.'],'fall':'Up. Skis across the hill first.'},
    {'open':'Edge to edge. No skidding to a stop.','pass':'Six. No brakes.','fall':'Up. Sit, board across the hill, then stand.'}),
  _lesson('roller',8,'The roll by the trough','2 January · 15:00',0,4,'3-0','jump','dad',2,
    'Slow to the cones on Strada del Bosco, jump the roll and land quietly.',
    [['dad','There’s a roll above the trough. The big ones jump it. You’ve been watching them.'],
     ['dad','You come to it slow. Slower than you want. Hop off the top and land soft, like there’s eggs.'],
     ['mum','Ivo.'],
     ['dad','It’s this high.'],
     ['mum','I know how high it is. I X-ray the people who jump it.']],
    {'fail':[['dad','Every one of those landed like a bag of cement.'],
      ['dad','Bend. Everything. Again.']],
     'ok':[['dad','Your mother’s at the window. We’ll leave it there.']],
     'good':[['dad','Didn’t hear it.'],
      ['mum','I heard it. I heard him shouting.'],
      ['dad','Cheering. That was cheering.']]},
    {'open':'Slow to the cones. Then hop.','fast':['Too fast. Brake before the cones.','Slower. It’s not a race.'],'slow':'Bit more speed or you won’t get off it.',
     'ground':['You didn’t leave the ground. Hop.','Hop. Up. Like a frog.'],'hard':['That was loud. Bend everything when you land.','Knees. Soft.'],
     'float':'Too much air. Slower in.','pass':'Quiet. Didn’t hear a thing.','again':['There’s another roll. Same.','Last one.'],'fall':'Up. Skis across the hill first.'},
    {'fall':'Up. Sit, board across the hill, then stand.'}),
  _job('befana',8,'Bib 31','6 January · 10:30',0,0,'race','1-0',
    'Race the Befana cup on Suncrest.',{},{'misses':1,'medal':True},
    {'ok':{'form':2},'good':{'form':4}},
    [['ilaria','Befana race. Under-tens. Forty-four children at eleven euros, and every one of them gets a sock with a mandarin in it.'],
     ['ilaria','You’re bib thirty-one. Your father wore thirty-one at the Olympics. I looked it up. He came eleventh.'],
     ['dad','From thirty-one. On a course that was finished by bib twenty.'],
     ['dad','I did the edges last night. Don’t look at the others. Half of them fall at the third gate, it’s on a roll.'],
     ['mum','He’s not coming up. He’ll watch from the shop door. You can see the last four gates from the shop door.'],
     ['dad','I’ve got customers.'],
     ['mum','It’s the sixth of January. You’ve got one customer and he’s asleep on the boot bench.']],
    {'ok':[['ilaria','You finished. Eleven didn’t. Here’s your sock.'],
      ['dad','You went round the outside of some of those. The clock doesn’t care how polite you are.'],
      ['mum','He saw the last four gates. He says those were the good ones.']],
     'good':[['ilaria','Fastest of the eights. There’s a cup. It’s plastic, don’t squeeze it.'],
      ['dad','You were late on the third one.'],
      ['mum','Ivo.'],
      ['dad','And it was good. I said it was good.'],
      ['mum','You didn’t.'],
      ['dad','I’m saying it now.']]},{'small':0.72})]),
  *_part(2,[
  _lesson('arcs',12,'Railway lines','20 March · 15:00',0,0,'3-0','carve','dad',3,
    'Two clean arcs each way on Suncrest, on the edge, with almost no skid.',
    [['dad','Lena Brandt’s taking the thirteens next winter. Your mother’s filled the form in.'],
     ['dad','She’ll want edges. I’d rather you got them from me than from her. She’ll only say I taught you wrong.'],
     ['dad','Railway lines. You go up on the edge and you stay on it. Thin lines in the snow, no smudge.'],
     ['mum','He’s been practising saying “Lena Brandt” in the van. He says it like it’s a dentist.']],
    {'fail':[['dad','I went and looked. It smudges in the same place every turn. That’s you pushing it round.'],
      ['dad','Again. Before she sees it.']],
     'ok':[['dad','Close. She can have the rest of it.']],
     'good':[['dad','Lines. Go and look at them.'],
      ['dad','You only see your first ones once. Margit skied over mine before I could show anybody.']]},
    {'open':'Roll the ankles. Then wait.','skid':['You’re pushing the tails. Roll the ankles and wait.','Skidded. Don’t steer it, tip it.','Still pushing. Less. Let it do the work.'],
     'brake':'No brakes in this one.','slow':'More speed. It won’t bend that slow.','shallow':'Further. Stay on it longer.','straight':'Tip it. Go on.',
     'pass':'Lines. Thin ones.','again':['Next flags.','Last time. Then I want to see the tracks.']},
    {'open':'Toe edge, heel edge, no slide.','skid':['That’s sliding. Get on the edge and stay there.','Tail’s going. Knees in, and wait.']}),
  _job('club',13,'Tuesdays','9 December · 14:45',0,1,'slalom','3-4',
    'Ride Lena’s slalom on Falcon Ridge. Miss no more than three gates.',{'misses':3},{'misses':1},
    {'ok':{'form':3},'good':{'form':5}},
    [['lena','You’re Rainer’s. I know. Everybody’s told me. Twice.'],
     ['lena','It doesn’t get you anything. I’ve twenty-two in the thirteens and nine start numbers for the Zonale.'],
     ['lena','Slalom, Falcon Ridge. More than three out and you train with the Thursdays. The Thursdays are lovely. They have biscuits.'],
     ['dad','She’ll want you further forward. She’s right. Don’t tell her I said she’s right.']],
    {'fail':[['lena','More than three out. Thursdays.'],
      ['lena','Or you go back up now, while I’m looking at my clipboard.']],
     'ok':[['lena','It’ll do. You ride like somebody taught you on a road. Everything’s round.'],
      ['lena','Tuesdays and Saturdays. Bring your own drill, I’m not lending mine again.']],
     'good':[['lena','Hm.'],
      ['lena','Who taught you to look that far ahead? No. I know who.'],
      ['lena','Tuesdays and Saturdays. Sixty a start, ninety for the licence, and I need the form signed by Friday.'],
      ['mum','Sixty a start. I’ve counted the starts. Tell your father the dates, don’t tell him the number.']]},{'small':0.88}),
  _lesson('spray',13,'The line','16 December · 14:45',0,0,'3-4','hockey','lena',2,
    'Come down Suncrest fast to Lena’s line, then stop in the box below it.',
    [['lena','First Tuesday. Everybody stops. Nobody stops in the same place twice. That’s my problem with all of you.'],
     ['lena','A line and a box. Fast to the line. Then everything goes sideways at once and you’re stopped before the box runs out.'],
     ['lena','Brake before the line and it doesn’t count. I’m standing on it. I’ll know.'],
     ['lena','I did this drill with your father when we were fifteen. He stopped short every time and said the line was in the wrong place.']],
    {'fail':[['lena','You come to the line like a pensioner, or you go straight through the box. Find a third thing.'],
      ['lena','Again.']],
     'ok':[['lena','We’ll leave it. It comes. It always comes in March.']],
     'good':[['lena','Hm. Snow on my boots.'],
      ['lena','That’s how I know it was a stop.']]},
    {'open':'Fast to the line. Then sideways.','early':['You braked before the line. Doesn’t count.','Early again. I said the line.'],
     'slow':'That isn’t fast. Faster to the line.','fast':'Not that fast. That box isn’t long enough.',
     'over':['Through the box. Hips round, edges in, harder.','Through again. It has to bite.'],'wide':'You stopped in the next valley. In the box.',
     'short':'Stopped short. You let go of it early.','pass':'That’s a stop.','again':['Next line.','Last line. Then biscuits for nobody.']},
    {'open':'Fast to the line, then heel edge hard.','over':['Through the box. Heels, harder, all at once.','Through again. Sit into it.']}),
  _lesson('corridor',13,'Corridor','13 January · 14:45',0,1,'3-4','short','lena',2,
    'Eight short turns down Lena’s corridor of poles on Falcon Ridge, in time and inside it.',
    [['lena','Corridor. Poles both sides, five metres apart. Eight turns inside it.'],
     ['lena','The same rhythm, every turn. I’ll clap. Don’t listen to me clap, I can’t clap in time.'],
     ['lena','Your father used to sing in this drill. Don’t.']],
    {'fail':[['lena','You start in time and then you start thinking. It goes wrong when you think.'],
      ['lena','Again.']],
     'ok':[['lena','Rhythm comes or it doesn’t. We’ll see in February.']],
     'good':[['lena','Eight. In time.'],
      ['lena','Don’t sing.']]},
    {'open':'Plant, turn. Plant, turn.','late':['Quicker. Plant and go.','Too long in that one. Plant earlier.'],'rush':'Finish each one. Don’t snatch the end.',
     'out':['Out of the corridor. Inside the poles.','Out again. Shorter turns, not wider ones.'],'fast':'Too fast. More turn, less straight.',
     'straight':'Turn.','shallow':'Further round.','pass':'Eight. In time. Mostly.','again':['Next corridor.','Last one. Then lunch.']},
    {'open':'Heel, toe, quick. Stay inside the poles.'}),
  _lesson('pitch',15,'The top of La Rocca','12 December · 14:45',0,2,'3-4','steep','lena',4,
    'Eight round turns down the steep top of La Rocca without going over 60 km/h.',
    [['lena','La Rocca. The top half. Steeper than anything you’ve skied on purpose.'],
     ['lena','The speed comes off in the shape of the turn. Round turns. If you’re braking in a straight line you’ve already lost it.'],
     ['lena','Eight, under sixty. Then we go to Scotland and it won’t matter, you won’t see anything.'],
     ['dad','I’ll be at the bottom. I’m not watching. I’m just at the bottom.']],
    {'fail':[['lena','Four turns and then the hill wins. It always wins at five.'],
      ['lena','Again.']],
     'ok':[['lena','Scotland’s flatter. We’ll come back to it.']],
     'good':[['lena','Under sixty the whole way.'],
      ['dad','Fifty-seven at the bottom. I had the gun.'],
      ['lena','He wasn’t watching.']]},
    {'open':'Round. Finish every turn uphill.','fast':['Too fast. Finish it uphill, then the next.','Over sixty. Rounder.'],'straight':'Turn. It’s steep, it won’t wait for you.',
     'shallow':['Further round. A C, not a comma.','Rounder.'],'stop':'Don’t stop. Keep turning.','pass':'Eight. Under sixty. On La Rocca.','again':['Next flags.','Last time.']}),
  _job('groom',15,'Second driver','28 December · 21:30',0,0,'free','4-4',
    'Groom the marked lane on Suncrest with Hannes. Cover at least 70% of it.',{'cover':70},{'cover':90},
    {'ok':{'form':2},'good':{'form':4}},
    [['margit','You’re fifteen, so you’re not driving anything. You’re “assisting the operator”. The operator’s second driver has flu and it’s Christmas week.'],
     ['margit','Forty euros a night. Ilaria writes it down as snow clearing. That’s two thirds of a start.'],
     ['hannes','Tiller down before you move. Up before you turn.'],
     ['hannes','Overlap a hand’s width. Leave a strip and it’s ice by nine and somebody’s grandmother finds it.'],
     ['hannes','I did La Rocca for your father at three every morning. Two winters. He was on it at six.'],
     ['hannes','Then France.'],
     ['hannes','Don’t talk to me on the steep bit.']],
    {'fail':[['hannes','You left stripes. It looks like a shirt.'],
      ['hannes','Again. Hand’s width.']],
     'ok':[['hannes','It’ll ski.'],
      ['hannes','There’s a strip under tower four. I’ll get it on the way down. Forty’s in the glovebox.']],
     'good':[['hannes','Corduroy. Wall to wall.'],
      ['hannes','He used to walk it at six with a torch and tell me which pass was crooked. He was right about one in three.'],
      ['hannes','Forty’s in the glovebox. Don’t tell Margit you did the steep bit.']]},{'work':'groom'}),
  _job('cairn',15,'Twinning','14 February · Cairn, Scotland',7,2,'slalom','1-2',
    'Race the twinning slalom on Ptarmigan. Miss no more than six gates.',{'misses':6},{'misses':3,'medal':True},
    {'ok':{'points':10,'form':2},'good':{'points':25,'form':3}},
    [['lena','Twinning race. Their club comes to us for the sun. We come to them for character.'],
     ['lena','It’s blowing sideways. You won’t see gate three until you’re at gate two. This is useful.'],
     ['morag','It’s only forty. We run the tow till sixty. Pull that buff over your nose, the snow comes up as much as down.'],
     ['morag','One of you’s the downhiller’s, is that right? Rainer? My husband’s got him on a video. The Lumière one.'],
     ['lena','We don’t do that one.'],
     ['morag','Ach. No. Right. Gates are red and blue, same as yours.']],
    {'fail':[['lena','More than six out. I know you couldn’t see them. Neither could the girl who won.'],
      ['lena','Second run’s at one. Go and stand in the hut.']],
     'ok':[['morag','You got down it. Two of ours didn’t, and they live here.'],
      ['lena','Mid-field. Ten points. Points are points.']],
     'good':[['morag','A podium in a white-out. The last visitor who managed that was a Norwegian, and he was lost.'],
      ['lena','Twenty-five points. Don’t smile, it’s a twinning race.'],
      ['lena','All right. Smile a bit.']]}),
  _job('sled',16,'The tail rope','3 January · 14:50',0,2,'free','3-2',
    'Bring the rescue sled down La Rocca with Davide. No more than three hard knocks.',{'jolts':3},{'jolts':1},
    {'ok':{'form':2},'good':{'form':4}},
    [['davide','Volunteer patrol starts at sixteen. You’re sixteen. Margit says you need the money, and I need somebody who can hold an edge for a kilometre and a half.'],
     ['davide','Man from Verona, wrist, top of La Rocca. He’s fine. He’s also ninety kilos.'],
     ['davide','I’m on the handles. You’re the brake on the tail rope. Every bump you don’t slow for, he gets twice. Once going up and once coming down.'],
     ['davide','Your father could tell you about that. He won’t, so I am.']],
    {'fail':[['davide','He counted them. Out loud. In dialect.'],
      ['davide','There’s a dummy in the patrol hut that weighs the same. You, me and the dummy, La Rocca, until it’s smooth.']],
     'ok':[['davide','He’ll live. He says the last one was “unnecessary”.'],
      ['davide','Slower into the rolls. Nobody in a sled is in a hurry.'],
      ['ilaria','I’ve put it down as piste services. That’s the licence paid.']],
     'good':[['davide','He fell asleep. Wrist and everything.'],
      ['davide','That’s the job. Nobody claps. Eleven euros an hour.'],
      ['ilaria','I’ve put it down as piste services. That’s the licence and two starts.']]},{'work':'rescue'}),
  _job('juniors',16,'Bib 41','12 March · Arolla, Switzerland',1,1,'race','0-4',
    'Race the international juniors on Blue Ice. Miss no more than two gates.',{'misses':2},{'misses':1,'medal':True},
    {'ok':{'points':20,'form':2},'good':{'points':45,'form':3}},
    [['lena','International juniors. Sixteen countries. There’s a start list with flags on it and you’re bib forty-one.'],
     ['lena','It rained yesterday and froze last night. The run’s called Blue Ice. Today that’s a description.'],
     ['note','87 on the side for ice. Not 88. Don’t let their service man near them. I.'],
     ['lena','What’s 87? No. Don’t explain. Stand on it early and don’t fight it.']],
    {'fail':[['lena','More than two. On that, I’d have missed more than you.'],
      ['lena','They’re running the last thirty again after the break. You’re in it.']],
     'ok':[['lena','Thirty-third. Twenty points. You rode it like it was going to bite.'],
      ['lena','It was. But still.']],
     'good':[['lena','Eleventh. From forty-one. On that.'],
      ['lena','A man from the federation asked me who does your edges. I said a rental shop. He thought I was being rude.']]}),
  _choice('school',16,'The place','2 June · Kitchen',
    [['lena','The sport school over the pass has a place for September. Boarding. Snow five days a week, a gym, a proper service room. I put your name in. I should have asked first.'],
     ['mum','Four hundred and ten a month with the bursary. I’ve done it on the back of the electricity bill. It works if I take the Saturday shifts.'],
     ['dad','They’ll have you on a bicycle in a cellar. You learn on snow. La Rocca’s there. Hannes would do it at three if I asked him.'],
     ['mum','You haven’t asked him for anything in twenty years.'],
     ['dad','I’d ask him.'],
     ['lena','The ones who make the team at eighteen nearly all come out of that school. I’m not selling it. That’s the list.']],
    [{'label':'Take the place at the sport school','detail':'Away from September. More gates, more starts, more points.','gain':{'points':30,'form':3},
      'reply':[['text','Mum: Your father drove behind the bus as far as the pass. He says he was going that way anyway. There is nothing that way.'],
       ['lena','You’re in the Tuesday speed group. No biscuits here either.']]},
     {'label':'Stay at Vento','detail':'La Rocca at six with Dad’s stopwatch, and nights and weekends on the hill for the fees.','gain':{'form':10},
      'reply':[['hannes','Three o’clock. He asked. He stood in the yard ten minutes first.'],
       ['dad','Six sharp. If you’re on time you’re late.'],
       ['lena','Fine. I’ll write the sessions. If there’s one made-up number in the log I’ll know.']]}])]),
  *_part(3,[
  _job('boreal',18,'Under lights','24 November · Boreal, Norway',5,1,'slalom','',
    'Race the night slalom on Polar Line. Miss no more than three gates.',{'misses':3},{'misses':1,'medal':True},
    {'ok':{'points':20,'form':2},'good':{'points':45,'form':3}},
    [['lena','The federation’s given me the speed group. Six of you. Don’t congratulate me, it’s a van and a budget for four.'],
     ['lena','Dark at two. They race under lights. There’s a shadow in every rut, so feel for it, don’t look for it.'],
     ['gamper','Two years on the same corridor and now the same room. I get up at five. You know that. That whole corridor knew that.','school:0'],
     ['gamper','You’re the one who stayed at home. Lena read your La Rocca times out to us at breakfast. Nobody enjoyed it.','school:1'],
     ['gamper','There are four photographers at the finish. They haven’t come to Norway for a slalom.'],
     ['gamper','I’m bib nine. You’re bib thirty. Guess whose name they asked me to spell.']],
    {'fail':[['lena','More than three out. The ruts were knee deep by thirty, I’ll give you that.'],
      ['lena','Second race tomorrow. Same hill, same dark.']],
     'ok':[['lena','Twenty-second. Twenty points.'],
      ['gamper','Seventh. They photographed you anyway.']],
     'good':[['lena','Fifth. From thirty. In ruts.'],
      ['gamper','Seventh.'],
      ['gamper','I’m not saying anything. I’m getting up at five.']]}),
  _job('asahi',19,'Cancelled','8 February · Asahi, Japan',3,1,'glade','1-2',
    'Follow Kenji through the trees on Snow Garden. Touch no more than two.',{'hits':2},{'hits':0},
    {'ok':{'form':3},'good':{'form':5}},
    [['lena','Sixty centimetres since midnight. The jury’s cancelled the downhill and the rerun. I’ve six of you and no race, which is how accidents with scooters happen.'],
     ['lena','So you’re going into the trees with a guide. You won’t hit one. I have to sign for you at the airport.'],
     ['kenji','Rainer. I thought so, from the list. Your father raced here. Fourth. He told the newspaper our snow was too soft.'],
     ['kenji','He was correct. For a downhill it is too soft. For this it is right. Follow me, then choose your own. Look at the white.']],
    {'fail':[['kenji','That is too many trees. Your father also didn’t listen.'],
      ['kenji','Again. Breathe out when you turn.']],
     'ok':[['kenji','A little birch on your shoulder. It’s good luck. I made that up.'],
      ['kenji','Your father sent a card to say sorry about the newspaper. It came in April.']],
     'good':[['kenji','Nothing. Good.'],
      ['kenji','Your father sent a card to say sorry about the newspaper. It came in April. He’d spelled the mountain wrong.'],
      ['kenji','Tell him the snow is still too soft.']]}),
  _job('face',20,'Bib 52','14 December · Arolla, Switzerland',1,2,'downhill','1-0',
    'Race the downhill on La Face. Miss no more than one gate.',{'misses':1},{'misses':1,'medal':True},
    {'ok':{'points':30,'form':2},'good':{'points':60,'form':3}},
    [['lena','First downhill on the tour. Bib fifty-two of fifty-eight. By then the line’s a trench. Stay in it.'],
     ['gamper','Next month is Lumière. Six of us, four starts. Today decides two.'],
     ['gamper','I’d like one before anybody remembers whose kid you are. That isn’t personal.'],
     ['lena','It’s a bit personal.'],
     ['gamper','It’s a bit personal.']],
    {'fail':[['lena','More than one gate. At this level that’s a disqualification, they don’t add seconds.'],
      ['lena','There’s a second downhill tomorrow. You’re in it because four others did the same.']],
     'ok':[['lena','Thirty-eighth. Thirty points. And a start at Lumière, because Moser has flu and I’m out of names.'],*split],
     'good':[['lena','Nineteenth. From fifty-two. You’ve a start at Lumière and nobody did you a favour.'],
      ['gamper','Twelfth. I’ve got one too.'],*split]}),
  _job('watch',20,'The stopwatch','2 January · 07:40',0,2,'downhill','0-4',
    'Run the downhill on La Rocca for Dad’s stopwatch.',{},{'trap':112},
    {'ok':{'form':3},'good':{'form':6}},
    [['mum','He was up at four. He’s found the stopwatch. I didn’t know we still had the stopwatch.'],
     ['mum','Ilaria rang me from the ticket office. He took the chair.'],
     ['dad','I’m at the compression. Left side, the fence post with the paint on.'],
     ['dad','Hannes did it at three. It’s hard. Good. Lumière’s harder.'],
     ['dad','Don’t stand up before the timing line. I’ll see.']],
    {'ok':[['dad','You stood up.'],
      ['dad','Everybody stands up there. Go again if you want. I’m here till the lifts open.']],
     'good':[['dad','Fast enough. I had to check the watch.'],
      ['dad','It’s an old watch.'],
      ['mum','He came in and ate two breakfasts. That’s all I’m going to say about it.']]})]),
  *_part(4,[
  _scene('kitchen',20,'The night before','9 January · Kitchen',
    [['mum','He’s in the shop doing your edges. He’s done them three times. I’d leave him.'],
     ['mum','You’ll hear things in France. So. It was the hip first, then the knee twice. Five weeks over there and four months on that sofa.'],
     ['mum','The winter after, he entered one race. A small one, at Arolla. He stood in the gate, took his bib off, gave it to the starter and drove home.'],
     ['mum','We’ve been married twenty-three years and that’s the whole conversation we’ve had about it. I’m not complaining. I’m telling you how much you’re going to get.'],
     ['note','88. Green wax, it will be minus eight. Bring the files back. I.']]),
  _job('inspect',20,'The Verrou','12 January · 08:40 · Lumière, France',4,2,'downhill','0-1',
    'Inspect Aiguille with Gérard as far as the Verrou. Stay under 70 km/h.',{'top':70},None,
    {'good':{'form':2}},
    [['gerard','Rainer. Yes. I saw the list. I was on this hill that day. I was twenty-two and I had a shovel.'],
     ['gerard','Inspection is slow. You look, you don’t race. Over seventy and the jury takes your bib, and they enjoy it.'],
     ['gerard','I’ll stop you below the Verrou. It’s a rock bar. The piste goes over it and turns left while you’re in the air. You can’t see the gate from above. Nobody can.'],
     ['lena','Count the gates down to it. You want to know where you are without looking.'],
     ['gerard','And it is minus four. Who told you minus eight?']],
    {'fail':[['gerard','Over seventy. The jury has your number. I’ve told them my radar is old.'],
      ['gerard','Again. Slowly. It’s a hill, it will wait.']],
     'good':[['gerard','Here. Stand here. You see the blue dye goes left before the lip? That’s the round line. It costs two tenths.'],
      ['gerard','Your father was bib seven. He was four tenths up at the split above us. He didn’t need two more.'],
      ['gerard','He went straight off the lip, and the gate was a metre further left than he was. The fence was there, where the paint stops.'],
      ['gerard','It took us forty minutes. He was polite the whole time. He said sorry to the doctor.'],
      ['gerard','We shave the lip every night now, and the nets are better. It’s still the Verrou.']]},{'until':0.64}),
  _choice('line',20,'The line','13 January · Hotel corridor',
    [['lena','Round. Two tenths is nothing from bib thirty-four. You’re here to finish and score.'],
     ['gamper','The whole top ten goes straight. Go round and you’ve decided you’re thirtieth before you leave the gate.'],
     ['gerard','Thirty-four starts after one o’clock. The sun’s behind the Aiguille by then. In flat light you don’t see the lip. I would go round. But I have a shovel, not a bib.'],
     ['text','Dad: clear and cold tomorrow. i can see it from here'],
     ['text','Mum: He asked me how to send that. It took twenty minutes. He is four hundred kilometres from where you are.']],
    [{'label':'Straight off the lip','detail':'The fast line. Blind, and two tenths quicker.',
      'reply':[['gamper','Good. See you at the bottom.'],
       ['lena','Then you’re low and you’re early, or you don’t do it. Say it back to me.']]},
     {'label':'Round, on the blue','detail':'Two tenths slower. You see the gate the whole way.',
      'reply':[['lena','Good.'],
       ['gamper','Your choice.'],
       ['gamper','I mean that. It’s yours.']]}]),
  _job('lumiere',20,'Bib 34','14 January · 13:22 · Lumière, France',4,2,'downhill','3-1',
    'Race the downhill on Aiguille.',{},None,
    {'good':{}},
    [['lena','Thirty-four. Two minutes. Gamper’s down, fourteenth. The course is holding up.'],
     ['lena','The light’s gone flat below the second split. They’re not stopping it. I asked.'],
     ['lena','Straight means low and early. Say it.','line:0'],
     ['lena','Blue line. You’ll see the dye, even in this.','line:1'],
     ['text','Mum: We’re in the Bar Sport. Ilaria has shut the ticket office. Your father is outside checking the car.']],
    {'good':[['gerard','Don’t move. No. Leave the helmet on.'],
      ['gerard','You’re at the Verrou. You’re in the net. It did its job. Squeeze my hand. Good. The other one.'],
      ['gerard','You were a metre right of the gate. I don’t need to tell you who else was.','line:0'],
      ['gerard','You were on the blue. I watched you. The lip wasn’t where your eyes put it. That’s the light.','line:1'],
      ['lena','It’s the knee. The left one. The sled’s here. I’m coming in the ambulance, I’ve told them I’m your aunt.'],
      ['text','Mum: We saw. Your father is driving. Don’t let them tell you anything until I’ve looked at the pictures.']]},{'crash':0.62})]),
  *_part(5,[
  _scene('ward',20,'Room 214','15 January · Hospital, Lumière',
    [['mum','I’ve seen the scan. The ligament’s gone and the meniscus is torn. The bone’s fine. That’s the good news and I’ve checked it twice.'],
     ['dad','The wheel on this bed doesn’t lock. Somebody should have told them.'],
     ['dad','I’ve fixed it. Zip tie.'],
     ['gamper','Fourteenth. I’m supposed to say I’d swap. I wouldn’t.'],
     ['gamper','I brought your bag from the hotel. The files are in it. All of them. Your father rang the hotel to ask.'],
     ['lena','Your ranking’s protected for a year. After that most of the points go. I’ve read the rule three times looking for another one.']],
    {'form':-55,'points':-80},{'drop':2}),
  _choice('knee',20,'The knee','17 January · Room 214',
    [['mum','The surgeon here has a slot on Thursday. She’s good, I’ve looked her up. It’s the quickest way back. Operate while it’s swollen, though, and it can heal stiff.'],
     ['mum','Or we take you home, you bend it for six weeks until it’s quiet, and they do it at my hospital. Slower. A better knee.'],
     ['lena','Or nobody cuts anything. There are downhillers racing in a brace with no ligament at all. You’d be on snow first. It’ll never be a tight knee.'],
     ['dad','They did mine the next morning. Nobody asked me.'],
     ['dad','It’s your leg.']],
    [{'label':'Operate on Thursday','detail':'The quickest way back to a start gate. It can heal stiff.','gain':{'form':-5,'points':10},
      'reply':[['mum','Done. Two hours ten. She let me see the pictures. It’s tidy.'],
       ['dad','I’ve put the seat down in the car. You’re in the back with the leg up. Seven hours. We stop when I say.']]},
     {'label':'Go home, wait, then operate','detail':'Six weeks of bending it first. Slower, and a better knee.','gain':{'form':6,'points':-15},
      'reply':[['marta','Marta. I’m your physio. Ninety degrees by Friday or I ring your mother. I have her number. Everybody in this building has her number.'],
       ['mum','Twelfth of March, eight o’clock, theatre two. I’m not allowed in. I’ll be in the corridor.']]},
     {'label':'No operation. Brace and gym','detail':'On snow soonest, with the points you have. The knee stays loose.','gain':{'form':-12,'points':30},
      'reply':[['marta','Marta. I’m your physio. No operation, fine. Then the muscle is the ligament and I’m in charge of the muscle. Six days a week.'],
       ['mum','I measured you for the brace myself. It squeaks. They all squeak.']]}]),
  _job('road2',21,'Flat','2 December · 22:10',0,4,'free','4-4',
    'Groom the marked lane on Strada del Bosco with Hannes. Cover at least 70% of it.',{'cover':70},{'cover':90},
    {'ok':{'form':4},'good':{'form':7}},
    [['marta','You can sit and you can push two levers. You can’t jump down from the cab or carry anything he hands you. I’ve told him. He nodded, which means nothing.'],
     ['hannes','The road tonight. Bosco. It’s narrow. Don’t clip the banks.'],
     ['hannes','Your father’s on it on the twenty-seventh. With you. He came out to the yard to tell me.'],
     ['hannes','So it wants to be flat.']],
    {'fail':[['hannes','You left a step at the trough bend. He’d find that with the bad leg.'],
      ['hannes','Again.']],
     'ok':[['hannes','Flat enough.'],*panda],
     'good':[['hannes','Flat.'],*panda]},{'work':'groom'}),
  _job('barn',21,'The hay barn','27 December · 15:10',0,4,'free','3-0',
    'Follow Dad down Strada del Bosco as far as the hay barn. Stay under 35 km/h.',{'top':35},{'top':28},
    {'ok':{'form':5},'good':{'form':8}},
    [['marta','One green run. To the barn, not past it. If it’s swollen tonight you’re back on the bike for a week.'],
     ['mum','He’s waxed everything in the house. Yours and his. His haven’t seen wax since the lira.'],
     ['dad','Shop’s quiet till four.'],
     ['dad','I go first. You stay in my tracks. I’m not fast, so that’s your limit.'],
     ['dad','Hands.']],
    {'fail':[['dad','You passed me. On a leg and a half.'],
      ['dad','I know it feels slow. It’s meant to. Behind.']],
     'ok':[['dad','You were pushing me at the trough. I could hear you.'],
      ['dad','It’ll hold. You don’t have to test it every turn.'],*tenths],
     'good':[['dad','Barn.'],*tenths]},{'until':0.2}),
  _lesson('same',21,'Same both ways','10 January · 14:45',0,0,'3-1','even','marta',2,
    'Six turns on Suncrest for Marta, the same shape to the left as to the right.',
    [['marta','I’m from Bari. I’ve never stood on this stuff and these are my sister’s boots. So make it worth the trip.'],
     ['marta','Six turns. I want to see it take weight both ways. Left, right, same shape. If one side’s prettier I’ll know.'],
     ['marta','And no snowplough. It twists the knee inwards. I’ve spent a year stopping it doing that.'],
     ['dad','I’m at the bottom. I’m not allowed to say anything. She said.']],
    {'fail':[['marta','Left turns are fine. Right turns you’re off it before it’s finished. The knee doesn’t do that. You do.'],
      ['marta','Again.']],
     'ok':[['marta','We stop. The knee’s had enough for one day, even if you haven’t.']],
     'good':[['marta','Same both ways. I’ll put that in the notes and underline it.'],
      ['dad','She underlines things. I’ve seen the notes.']]},
    {'open':'Six. Same both ways. I’m counting.','uneven':['Not the same. One side you’re getting off it quick.','Still quicker one way. Stay on it. It holds.'],
     'fast':'Slower. I want to look, not blink.','stop':'Don’t stop. Stopping is for the bottom.','straight':'Turn. That’s what we came for.',
     'shallow':'Further round. Both ways.','pass':'Same. Both sides. I’d sign that.','again':['Again. Next flags.','Last flags. Then ice on it.'],
     'fall':'Stay down a second. Now up, over the good side.'},{},{'ok':{'form':1},'good':{'form':2}}),
  _job('sides',21,'Both sides','20 January · 14:45',0,0,'race','3-1',
    'Ride Dad’s gates on Suncrest for Marta. Miss no more than two.',{'misses':2},{'misses':0},
    {'ok':{'form':5},'good':{'form':8}},
    [['marta','Gates now. Same turns as last week, only now there’s something to hit.'],
     ['marta','Both ways. If one side’s prettier I’ll know. I’ve got my sister’s boots on again, I’m not coming up for nothing.'],
     ['dad','I’ve put fifteen down Suncrest. Proper poles. I bought them.'],
     ['margit','He did. I’ve seen the receipt. I’ve kept the receipt.']],
    {'fail':[['marta','You went round half of them on the good leg. I know nothing about gates and I saw it.'],
      ['marta','Again. Both legs.']],
     'ok':[['marta','Left turns are fine. Right turns you’re guarding it.'],
      ['marta','That goes in the notes. Monday, single leg, until it’s boring.']],
     'good':[['marta','Same both sides. I couldn’t tell you which knee it was, and I’ve had my hands on it for a year.'],
      ['marta','How do I get down from here?'],
      ['dad','Button lift goes up. You walk down.'],
      ['margit','I’ll get the skidoo.']]}),
  _lesson('stopagain',21,'The stop','27 January · 15:00',0,0,'3-1','hockey','marta',2,
    'Fast to the line on Suncrest, then stop in the box. On both legs.',
    [['marta','The stop. Fast, then sideways, then nothing. That’s the movement that did it. I want to see it before a gate does.'],
     ['lena','I’ll set the line. She can’t, she doesn’t know what fast is.'],
     ['marta','I know what fast is. I drive in Bari.']],
    {'fail':[['marta','You trust it slow. Above that you let go early. That’s normal. It’s also why we’re here.'],
      ['marta','Again.']],
     'ok':[['marta','Enough. We’ll try it again when it’s stronger. Next week.']],
     'good':[['marta','Snow on Lena’s boots.'],
      ['lena','On my boots. Yes.'],
      ['marta','Is that good?'],
      ['lena','That’s good.']]},
    {'open':'Fast to the line. Then stop. Both legs.','early':['You braked early. It won’t go at the line, I promise.','Early again. It held slow. Let it hold fast.'],
     'slow':'That’s not fast. Lena says faster.','fast':'Too fast for the box. Lena says, not me.','over':['Through the box. Commit to it.','Through again. Hips round, all at once.'],
     'wide':'Stopped, but not in the box. Again.','short':'Stopped short. Let it run to the box.','pass':'Stopped. The knee says nothing. Good.','again':['Next line.','Last one.']},
    {'over':['Through the box. Heels, all at once.','Through again. Sit into it.']},{'ok':{'form':1},'good':{'form':2}}),
  _lesson('edges',21,'Lines again','3 February · 14:45',0,0,'3-1','carve','lena',3,
    'Two clean arcs each way on Suncrest, on the edge, with almost no skid.',
    [['lena','Railway lines. Your father taught you those at twelve. You’ll be worse at them now than you were then.'],
     ['lena','It isn’t the knee. You’ve been careful for a year, and careful skids.'],
     ['marta','The knee is fine on the edge. I checked it this morning. Twice.']],
    {'fail':[['lena','Smudges. Every turn on the right. That’s you guarding it.'],
      ['lena','Again.']],
     'ok':[['lena','Close. We’ll leave it there for today.']],
     'good':[['lena','Lines.'],
      ['lena','I’d forgotten you could. So had you.']]},
    {'open':'Roll the ankles. Wait.','skid':['You’re pushing the tails. Roll the ankles and wait.','Skid. You’re still guarding it. Tip it and trust it.'],
     'brake':'No brakes in this one.','slow':'More speed. It won’t bend slow.','shallow':'Stay on it longer.','straight':'Tip it.','pass':'Lines. Like twelve.','again':['Next flags.','Last time.']},
    {'open':'Toe edge, heel edge, no slide.','skid':['That’s sliding. Get on the edge and stay there.','Tail’s going. You’re guarding it. Knees in, and wait.']},{'ok':{'form':1},'good':{'form':2}}),
  _job('sled2',21,'The handles','14 February · 15:40',0,1,'free','3-2',
    'Bring the rescue sled down Falcon Ridge. No more than two hard knocks.',{'jolts':2},{'jolts':0},
    {'ok':{'form':4},'good':{'form':7}},
    [['davide','Girl from the school group, fourteen, knee, top of Falcon Ridge. She’s frightened and she’s pretending she isn’t.'],
     ['davide','You’ve been in one of these now. So you take the handles and I take the rope. You know what she can feel.'],
     ['davide','I’ll do the talking. I do football. She won’t care, it’s the noise that helps.'],
     ['davide','Same knee as mine, yours. I did mine in the staff race at the Zonale. At least yours was on television.']],
    {'fail':[['davide','We swapped at the mid-station. I took the handles.'],
      ['davide','There’s another call on Falcon Ridge. There’s always another call on Falcon Ridge. Go.']],
     'ok':[['davide','She felt that. She says you shouted first. That’s the right way round.'],*handles],
     'good':[['davide','Not one. She asked if it’s always that smooth. I said no.'],*handles]},{'work':'rescue'}),
  _lesson('rocca',21,'The top half','20 March · 14:45',0,2,'3-4','steep','lena',4,
    'Eight round turns down the top of La Rocca without going over 60 km/h.',
    [['lena','La Rocca, the top. Eight round turns under sixty. Same as at fifteen.'],
     ['lena','In ten days you race it with no turns in it at all. That’s why.'],
     ['dad','I’ll be at the bottom with the gun.'],
     ['marta','He showed me the gun. It’s a hairdryer with a screen.']],
    {'fail':[['lena','Four good turns and then you stop finishing them.'],
      ['lena','Again.']],
     'ok':[['lena','Enough for today. The race is still on.']],
     'good':[['lena','Eight. Under sixty.'],
      ['dad','Fifty-four. It’s a good gun.']]},
    {'open':'Round. Finish every turn.','fast':['Over sixty. Rounder.','Too fast. The hill’s winning.'],'shallow':'Rounder. A C, not a comma.',
     'straight':'Turn.','stop':'Keep moving.','pass':'Under sixty. Eight.','again':['Next flags.','Last time.']},{},{'ok':{'form':1},'good':{'form':2}}),
  _job('coppa',21,'Coppa Vento','30 March · 10:00',0,2,'downhill','1-0',
    'Race the Coppa Vento on La Rocca. Miss no more than one gate.',{'misses':1},{'misses':1,'trap':105},
    {'ok':{'points':10,'form':5},'good':{'points':20,'form':8}},
    [['margit','Coppa Vento. Sixty entries, and one of them has a national team jacket, so the other fifty-nine have been complaining since eight.'],
     ['lena','It’s a village race. It’s also the first time you’ve gone over a hundred since last January. I’m here for the second thing.'],
     ['hannes','I did it twice. Don’t brake at the compression. It was fine in 1994.'],
     ['dad','I’m at the compression. Same post.']],
    {'fail':[['lena','More than one gate. You were watching the knee.'],
      ['margit','They’ll let you go again. Nobody had started the clock. Hannes didn’t see anything.']],
     'ok':[['lena','You finished a downhill. That’s today done.'],
      ['dad','You stood up at the line. Next time don’t.'],*auckland],
     'good':[['dad','I didn’t look at the watch. I was looking at the knee.'],
      ['dad','It didn’t do anything.'],
      ['margit','You won, by the way. There’s a salami.'],*auckland]})]),
  *_part(6,[
  _job('tasman',21,'Wind hold','19 August · Tasman, New Zealand',6,2,'downhill','2-1',
    'Race the downhill on Icefall. Miss no more than one gate.',{'misses':1},{'misses':1,'medal':True},
    {'ok':{'points':25,'form':3},'good':{'points':55,'form':5}},
    [['pip','Wind hold till eleven. It’s the nor’wester, it’ll drop or it won’t. Tea’s in the hut. The urn’s the one that isn’t on fire.'],
     ['lena','Southern races. Small fields, full points. Half the tour’s down here for the same reason you are.'],
     ['gamper','Two of the four names for the Olympic downhill are gone on results. Two left. That’s you, me, Moser and Hofer, and Moser’s got a back.'],
     ['gamper','Seven years on this team. Nobody’s held a start for me because of my surname. If I’m quicker, I go. You’d say the same.'],
     ['lena','Two hundred points on the list puts a name forward. That’s all I look at.']],
    {'fail':[['pip','More than the one gate. It was gusting sixty at the top, I’ll give you that.'],
      ['lena','Second race Thursday.']],
     'ok':[['lena','Sixteenth. Twenty-five points.'],
      ['text','Marta: Photo of the knee tonight. Both knees in the same photo, so I can compare. Not from above.']],
     'good':[['lena','Fourth. Fifty-five points.'],
      ['gamper','Third. By six hundredths. You had the gust at the top and I didn’t, I watched the flags.'],
      ['text','Dad: watched it on the computer. it kept stopping. hands']]}),
  _job('condor',21,'Thin air','8 September · Cóndor, Chile',8,2,'race','2-0',
    'Race the super-G on Cornisa. Miss no more than two gates.',{'misses':2},{'misses':1,'medal':True},
    {'ok':{'points':25,'form':3},'good':{'points':55,'form':5}},
    [['lena','Three thousand six hundred at the start. You’ll be out of breath doing your boots up. Don’t warm up twice.'],
     ['lena','Super-G. One look, no training run. The roll at gate nineteen has nothing behind it but sky.'],
     ['gamper','I’ve been sick since Santiago. Don’t tell Lena.'],
     ['lena','Lena knows. Lena shared a van with you.'],
     ['text','Marta: Ice it after. Twenty minutes. I’ll know.']],
    {'fail':[['lena','More than two out. You stopped breathing at nineteen. I could see your shoulders.'],
      ['lena','Second race tomorrow. Same hill, they’re moving six gates.']],
     'ok':[['lena','Twelfth. Twenty-five points. You went over the roll like you were carrying shopping.']],
     'good':[['lena','Second. Fifty-five points. At this height, on that knee.'],
      ['gamper','Did not finish. I was sick at gate four. On gate four.'],
      ['gamper','Don’t look at me like that. I’d have beaten you.']]}),
  _job('kestrel',22,'Tape','28 November · Kestrel, Canada',2,2,'downhill','0-4',
    'Race the downhill on Grizzly Bowl. Miss no more than one gate.',{'misses':1},{'misses':1,'medal':True},
    {'ok':{'points':30,'form':3},'good':{'points':60,'form':5}},
    [['dana','Minus eighteen at the start. Tape on your nose and cheeks or the doctor pulls you. She’s standing right there with the tape.'],
     ['lena','First tour start since Lumière. Bib forty-four. Nobody expects anything. Enjoy that, it’s the last time.'],
     ['gamper','Moser’s out. Back surgery. So it’s three of us for two names.'],
     ['gamper','I went to see Moser. I took grapes. That’s what you’re supposed to take.']],
    {'fail':[['dana','You missed gates and you waved at my fence. Don’t wave at my fence.'],
      ['lena','Second downhill tomorrow.']],
     'ok':[['lena','Twenty-sixth. Thirty points.'],
      ['dana','You’re the one from Lumière. We had that on in the patrol room. That was good net work. I notice nets.']],
     'good':[['lena','Ninth. Sixty points. From forty-four.'],
      ['gamper','Eleventh.'],
      ['gamper','I’d rather you’d been bad. It’d be simpler.']]}),
  _choice('test',22,'The test event','4 January · Team van',
    [['lena','The tour’s at Lumière on the eighteenth. Same course as the Games, three weeks before. Everybody who wants a look is going.'],
     ['lena','You don’t have to. The points count if you do. Selection closes that night either way.'],
     ['marta','The knee doesn’t know what hill it’s on. The rest of you does. I’d train at home and go there once.'],
     ['gamper','I’m going. I want to know where that gate is before it counts.'],
     ['gamper','If you stay home I’ll finish ahead of you on the list. I’d rather do that with you in the race.'],
     ['dad','I’d go.'],
     ['dad','I’m not telling you to.']],
    [{'label':'Race Lumière before the Games','detail':'One more start on Aiguille. Points if it goes well, and the Verrou at race speed.',
      'reply':[['lena','Bib twenty-eight. Earlier than last time. You’ll have the light.'],
       ['note','88. It will be warmer than they say. I.']]},
     {'label':'Stay home and train','detail':'Three weeks on La Rocca at six. No points. A stronger leg.','gain':{'form':8},
      'reply':[['hannes','Three o’clock, then.'],
       ['marta','Good. Leg press Monday. Don’t cheer.'],
       ['text','Gamper: Sixth at Lumière. The Verrou’s fine. It’s a left.']]}]),
  _job('again',22,'Bib 28','18 January · 11:48 · Lumière, France',4,2,'downhill','1-0',
    'Race the downhill on Aiguille, top to bottom.',{},{'misses':1,'medal':True},
    {'ok':{'points':20,'form':2},'good':{'points':50,'form':4}},
    [['gerard','You came back. Good. I shaved the lip myself. Twice.'],
     ['gerard','Sun’s on it till one. You’ll see everything. Some say that’s worse.'],
     ['lena','Nobody’s counting today. Get to the bottom and tell me what the Verrou is at a hundred and ten.']],
    {'ok':[['gerard','You stood up before the lip. Everybody saw. Nobody minds.'],
      ['lena','Twenty-fourth. Twenty points. And you’ve been through it.']],
     'good':[['lena','Eighth. Fifty points.'],
      ['gerard','You went over it like it was a Tuesday.'],
      ['gamper','Sixth.'],
      ['gamper','It’s a left. I told you.']]},{'only':'test:0'}),
  _job('pick',22,'The fourth name','25 January · Arolla, Switzerland',1,2,'downhill','1-1',
    'Race the downhill on La Face for the last place. A bronze-medal time or better.',{'medal':True},None,
    {'good':{'points':40,'form':2}},
    [['lena','You’re short on the list. So the fourth name is a coaches’ pick, and the head coach says he’ll pick off one race. Arolla, Saturday.'],
     ['lena','He wants a “competitive” time. I’ve worked for him six years. It means top thirty.'],
     ['gamper','I’m on the list already. I’m racing anyway and I’m not slowing down.'],
     ['gamper','I’ll radio up what the top’s like, though.']],
    {'fail':[['lena','Thirty-ninth. That’s not it.'],
      ['lena','There’s a second downhill on Sunday. He’s agreed to look at that one as well. Don’t ask what I said to him.']],
     'good':[['lena','Twenty-second. He’s written your name down. In pen. I watched him do it.'],
      ['gamper','Was the top grippy? I said it was grippy.'],
      ['gamper','Good.']]},{'skip':{'points':selection}}),
  _scene('named',22,'The list','27 January · Ticket office',
    [['ilaria','It’s on the federation’s page. Four names for the Olympic downhill. I’ve printed it twice. One’s for the window.'],
     ['ilaria','You’re third on it. Gamper’s fourth.','!pick:good'],
     ['ilaria','You’re the fourth name. It’s still a name.','pick:good'],
     ['margit','The whole village wants to go. I’ve hired one bus. It has fifty-two seats and I’ve ninety names. Hannes isn’t one of them. He says he’s grooming.'],
     ['mum','I’ve booked a room in Lumière. Two beds. He hasn’t said he’s coming. He hasn’t said he isn’t. He’s sharpened everything in the shop.']])]),
  *_part(7,[
  _lesson('trap',22,'Split to trap','7 February · 10:00 · Vento',0,2,'1-0','tuck','lena',4,
    'Hold the tuck on La Rocca from the first pair of flags to the second, with no braking.',
    [['lena','Last week at home. Nothing new. You don’t learn anything a week before the Games, you find out what you know.'],
     ['lena','Flags at the top of the schuss, flags at the bottom. Tuck from one to the other. Don’t come up.'],
     ['lena','At Lumière that’s the split to the trap. That’s where your father was four tenths up.'],
     ['dad','Hands in front. Where you can see them.']],
    {'fail':[['lena','You come up in the same place every time. Where it gets rough. That’s where it pays to stay down.'],
      ['lena','Again.']],
     'ok':[['lena','Fine. On Sunday you’ll stay down. You’ll have a reason.']],
     'good':[['lena','Down the whole way.'],
      ['lena','That’s all of it. There isn’t anything else.']]},
    {'open':'Down. Stay down.','stood':['You came up. Down.','Up again. Hands in front, chin down.'],'brake':'No braking. Not here.',
     'slow':'Too slow at the end. Lower.','pass':'Stayed down. That’s the time.','again':['Next flags.','Last time.']}),
  _job('training',22,'Training run','11 February · 11:00 · Lumière, France',4,2,'downhill','1-1',
    'Ride the official training run on Aiguille.',{},{'trap':110},
    {'ok':{'form':2},'good':{'form':4}},
    [['lena','Official training. The times mean nothing and everybody reads them anyway.'],
     ['gerard','They’ve brought a hundred people to do my job. They gave me a jacket and a pass and told me where to stand. I said I stand at the Verrou. Nobody argued.'],
     ['lena','You haven’t been over it at speed since. Today is for that and nothing else.','test:1'],
     ['lena','You’ve been over it once at speed. Do that again. Same line.','test:0'],
     ['gamper','I’m four ahead of you on Sunday. I’ll leave you a line.'],
     ['gamper','That’s a joke. I’m going to win it.']],
    {'ok':[['lena','Twenty-first. You sat up from the split to the trap. Fine. You’ve seen it. Sunday you stay down.'],*walked],
     'good':[['lena','Third in training. Stop it. Nobody wants to be third in training.'],
      ['gamper','Fifth.'],
      ['gamper','Sunday’s different.'],*walked]}),
  _job('games',22,'The downhill','14 February · 11:30 · Lumière, France',4,2,'downhill','1-0',
    'Win the Olympic downhill on Aiguille. Only a gold-medal time will do.',{'gold':True},None,
    {'good':{'points':100}},
    [['lena','Bib eleven. Sun on the whole course. Aasen of Norway leads. Gamper’s second, eight hundredths back.'],
     ['lena','I’ve nothing to tell you. I’ve told you everything since you were thirteen. Some of it twice.'],
     ['note','88. I was wrong, it’s minus four, your mother checked. I had the green on. I took it off. It’s the right one now. I.'],
     ['gerard','Your father is beside me at the fence. He’s brought his own stopwatch. I told him there’s a television. He says the television is late.']],
    {'fail':[['lena','They’ve stopped it. Fog on the top section. Your run doesn’t count, and from the split down you wouldn’t want it to.'],
      ['lena','Restart at half past. Stay in your tuck from the split to the trap. That’s where the time is.']],
     'good':[['lena','Green. Green at every split. Four tenths at the second.'],
      ['lena','There’s nobody left up there who can do that. I’m going to sit down.'],
      ['gamper','Fourth. Three hundredths off a medal.'],
      ['gamper','Don’t say anything nice. Go and stand on the box.'],
      ['gerard','He started the watch and never looked at it. He watched you over the lip and round the gate. Then he said “hands”. I don’t know what that means.'],
      ['mum','He’s walking down. He won’t take the skidoo. You’ve about an hour before he gets here, so do the television first.']]}),
  {'type':'end','id':'end','age':22,'title':'Shop’s quiet till four','when':'2 March · 15:10 · Vento',
    'brief':[['text','Ilaria: Hannes watched it in the Bar Sport. Standing up. He says “not bad” and I’m to write it exactly like that.'],
     ['margit','There’s a sign going up at the bottom of the button lift. It has your name on it and the word “learned”. Your father made us take his name off.'],
     ['dad','It’s a lift. It doesn’t need two names.'],
     ['mum','The medal’s in the shop. On the nail where the long files go. He says that’s so it doesn’t get lost.'],
     ['dad','The edges were mine, though. Eighty-eight. I’m only saying.'],
     ['dad','Bosco, as far as the barn. You go first. I want to look at your hands.']]}])
])


def _saga_role(step, s=None):
    it = script[step]
    return 'Age ' + _str(it['age']) + ' · Part ' + _str(it['part']) + ' of ' + _str(len(parts)) + ', ' + parts[it['part'] - 1]
# Full strength from 80 up. At 20 the legs have as little as the physics allows for.
def _saga_fitness(s): return clamp((s['form'] - 20) / 60)
def _saga_view(out, s, *_):
    out['selection'] = selection
    out['named'] = s['step'] > next((i for i, it in enumerate(script) if it['id'] == 'named'), -1)
book = {'id': 'saga', 'title': 'Fall Line', 'key': sagaKey, 'script': script, 'start': {'form': 50, 'points': 0},
        'range': {'form': [0, 100], 'points': [0, 9999]}, 'hold': {'form': [0, 100], 'points': [0, 9999]}, 'unlock': roamKey,
        'role': _saga_role, 'fitness': _saga_fitness, 'view': _saga_view}
# The order of the script before the lessons were written in. A save from then holds a step by position; it is
# moved to the same item by id.
before = ['road', 'poles', 'befana', 'club', 'groom', 'cairn', 'sled', 'juniors', 'school', 'boreal', 'asahi', 'face', 'watch', 'kitchen', 'inspect', 'line',
          'lumiere', 'ward', 'knee', 'road2', 'barn', 'sides', 'sled2', 'coppa', 'tasman', 'condor', 'kestrel', 'test', 'again', 'pick', 'named', 'training',
          'games', 'end']


def stage_at(step, floor=0):
    """The technique stage a story job is ridden at (physics.js `stages`): what the lessons behind it taught, less
    what the knee took. `floor` is what an older save already had from its age, never taken away."""
    level = 0
    # script.slice(0, Math.max(0, step)): the end as a number, NaN as 0, cut toward zero, Infinity the whole script.
    end = _number(step)
    end = 0 if end != end or end <= 0 else len(script) if math.isinf(end) else int(end)
    for it in script[:end]:
        if it.get('teach') is not None: level = max(level, it['teach'])
        if it.get('drop') is not None: level = min(level, it['drop'])
    floor = _number(floor)
    return floor if floor != floor else max(level, floor)    # Math.max(level, floor): NaN if floor is


def _find(id):
    return next((i for i, it in enumerate(script) if it['id'] == id), -1)

first_lesson = next(i for i in script if _truthy(i.get('lesson')))['id']
_first = _find(first_lesson)
def _past(v, step):
    return step > _first or step == _first and v.get('stage') == 'debrief' or _truthy(_get(v.get('tiers'), first_lesson))


def first_lesson_passed(storage):
    """For the menus: true once the first lesson is passed, so Free ski can open."""
    try:
        v = _parse(storage.getItem(sagaKey))
        if not isinstance(v, dict) or not _whole(v.get('step')): return False
        # A save from before the lessons is past them once it has begun.
        at = v.get('at')
        return _past(v, _find(at) if isinstance(at, str) else math.inf if v['step'] > 0 else -1)
    except Exception:
        return False


def create_saga(storage, on_first_lesson=None):
    """The save is kept by the career engine. On its way through, a step is written with the id it stands at (`at`)
    so the script can grow, and with `floor`. on_first_lesson() is called as the first lesson is passed."""
    st = {'floor': 0, 'passed': False}
    def read(key):
        raw = storage.getItem(key)
        if key != sagaKey or raw is None: return raw
        try:
            v = _parse(raw)
            if not _truthy(v) or not isinstance(v, dict) or not _whole(v.get('step')): return raw
            at = v.get('at')
            step = _find(at) if isinstance(at, str) else -1
            if step < 0 and not isinstance(at, str) and 0 <= v['step'] < len(before):
                # An older save: same place by id, and the stage its age gave it.
                step = _find(before[int(v['step'])])
                st['floor'] = by_age(script[step]['age']) if step > 0 else 0
            else:
                st['floor'] = int(max(0, min(4, v['floor']))) if _whole(v.get('floor')) else 0
            if step < 0: return raw
            st['passed'] = _past(v, step)
            return _stringify({**v, 'step': step})
        except Exception:
            return raw
    def write(key, raw):
        if key != sagaKey: return storage.setItem(key, raw)
        v = _parse(raw)
        if v['step'] == 0 and v['stage'] == 'brief' and not len(v['tiers']): st['floor'] = 0
        storage.setItem(key, _stringify({**v, 'at': script[v['step']]['id'], 'floor': st['floor']}))
        now = _past(v, v['step'])
        if now and not st['passed'] and on_first_lesson:
            try: on_first_lesson()
            except Exception: pass
        st['passed'] = now
    def own_view(out, s, item, *_):
        book['view'](out, s, item); out['tech'] = stage_at(s['step'], st['floor'])
    own = {**book, 'view': own_view}
    return create_career(_Storage(read, write), sagaKey, own)


def cut(r, c, item, emit=None):
    """A run the script ends early: at the hay barn, below the Verrou, or in the net. Past the mark a crash puts the
    rider down, lets them slide and stops the clock; a marked stop simply ends there. Neither sets a time."""
    emit = emit or (lambda *a: None)
    at = item.get('crash') if _truthy(item.get('crash')) else item.get('until')
    if not _truthy(at) or _truthy(r.get('ended')) or r['d'] < c['length'] * at: return
    if _truthy(item.get('crash')) and not _truthy(r.get('cut')):
        r['cut'] = r['time']; r['down'] = 9; r['downSide'] = _sign(r['yaw']) or 1; r['wobble'] = 1; r['falls'] += 1; emit('fall')
    if not _truthy(item.get('crash')) or r['time'] - r['cut'] > 1.8: r['ended'] = True; r['result'] = 0


# =====================================================================================================
# lesson.js: lessons on the snow. A drill is data: what is set out on the piste, what is measured from the rider's
# own physics state, and what passes. The engine is fed every physics tick and answers with the progress, the
# coach's next line (as a key: who says what is in the story) and pass or fail. A drill is set out three times down
# the hill, so a miss is tried again a little further on with something different said, and a lesson that still
# will not go can be moved on from.
# =====================================================================================================
tries = 3
# `at` is the technique stage a drill is ridden with (physics.js `stages`). Distances are metres down the piste,
# speeds m/s, slip is the share of a turn that is skidded (0 carved, 1 sideways) and `land` how hard the ground
# came up (0 to 1). `name`, `tip` and `ask` are [skis, board].
drills = {
  # Glide down to the box and stop inside it.
  'stop':{'kind':'stop','at':0,'from':62,'span':92,'run':58,'box':10,'wide':4.2,'mark':13,'cap':5.6,
    'name':['Snowplough stop','Side-slip stop'],'tip':['Glide to the box and stop inside it','Slide to the box and stop inside it']},
  # Round the outside of four cones, one each way in turn.
  'cones':{'kind':'gates','at':0,'from':58,'span':100,'lead':30,'n':4,'gap':15,'off':1.9,'wide':5.2,'cap':7.4,
    'name':['Snowplough turns','Falling leaf'],'tip':['Round the outside of each cone','Round the outside of each cone']},
  # Six turns, one into the next, without stopping.
  'link':{'kind':'turns','at':1,'from':70,'span':190,'n':6,'swing':0.34,'flow':True,'v':[0,10.5],'wait':5,'pace':[2.1,0.9],
    'name':['Linked plough turns','Heel and toe turns'],'tip':['Six turns without stopping','Six turns without stopping']},
  # Skis together through the turn: no brake, and enough speed to let them run.
  'match':{'kind':'turns','at':2,'from':80,'span':210,'n':6,'swing':0.3,'flow':True,'brake':False,'v':[4.4,14.5],'wait':5,'pace':[1.9,0.85],
    'name':['Parallel turns','Linked turns'],'tip':['Six turns, skis together, no braking','Six linked turns, no braking']},
  # Fast to the line, then sideways and stopped before the box runs out.
  'hockey':{'kind':'stop','at':2,'from':58,'span':135,'run':52,'box':24,'wide':6,'mark':0,'v':[9,17],
    'name':['Hockey stop','Heel-side stop'],'tip':['Fast to the line, then stop in the box','Fast to the line, then stop in the box']},
  # Short turns down a corridor, in time.
  'short':{'kind':'turns','at':2,'from':80,'span':200,'n':8,'swing':0.22,'row':True,'lane':5.2,'beat':[0.42,1.45],'v':[3.5,16],'wait':4,'pace':[0.92,1],
    'name':['Short turns','Quick edge changes'],'tip':['Eight short turns inside the poles','Eight quick turns inside the poles']},
  # Two clean arcs each way on the edge, with almost no skid.
  # In a row: a skidded one starts the count again.
  'carve':{'kind':'turns','at':3,'from':110,'span':290,'n':4,'swing':0.26,'row':True,'brake':False,'slip':0.16,'v':[8.5,99],'wait':7,'pace':[3.4,0.62],
    'name':['Carving','Carving'],'tip':['Four clean arcs. No skidding','Four clean arcs. No skidding']},
  # A steeper pitch, and the speed kept down by the shape of the turns.
  'steep':{'kind':'turns','at':4,'from':120,'span':280,'n':8,'swing':0.42,'row':True,'flow':True,'v':[0,16.5],'wait':4,'pace':[1.7,1],
    'name':['Speed control','Speed control'],'tip':['Eight round turns under 60 km/h','Eight round turns under 60 km/h']},
  # The same shape of turn both ways: neither side quicker or shallower.
  'even':{'kind':'turns','at':2,'from':80,'span':230,'n':6,'swing':0.3,'flow':True,'even':1.35,'v':[0,14],'wait':5,'pace':[2.1,0.85],
    'name':['Both sides','Both edges'],'tip':['Six turns, the same both ways','Six turns, the same both ways']},
  # Slow up to a roller, leave the ground and come down quietly.
  'jump':{'kind':'air','at':2,'from':120,'lead':95,'zone':12,'air':[0.25,1.25],'land':0.66,'v':[3,10.6],'pop':2,
    'name':['First jump','First jump'],'tip':['Slow to the cone, jump, land softly','Slow to the cone, jump, land softly']},
  # A tuck held from one pair of flags to the next, with no braking and enough speed at the end.
  'tuck':{'kind':'hold','at':4,'from':150,'span':330,'len':250,'lapse':0.45,'v':[21,99],
    'name':['The tuck','The tuck'],'tip':['Hold the tuck from flags to flags','Hold the tuck from flags to flags']}
}
# What is said when the story gives no line of its own.
plain={'open':'','pass':'That is it.','again':'Again.','fall':'Up you get. Again.','over':'Past the box. Stop inside it.','short':'Not yet. The box is further down.',
  'wide':'Too far out.','fast':'Too fast. Slow it down.','slow':'Faster than that.','early':'Too early.','inside':'Wrong side of the cone.','hit':'That was the cone.',
  'stop':'Keep moving between turns.','stood':'You stood up.','straight':'Turn.','shallow':'Come further round.','brake':'No braking.','skid':'That one skidded.','late':'Quicker.','rush':'Finish each turn.',
  'out':'Stay inside the poles.','uneven':'One side is not like the other.','few':'Not enough turns.','ground':'You did not leave the ground.','hard':'That landed hard.','float':'Too much air.','end':'That is the lesson area done.'}


def layout(def_, c, end=None):
    """Where the three tries stand on this piste, with what is set out at each. `marks` is for the picture: cones,
    poles, flags, lines and the coach."""
    end = c['length'] if end is None else end
    center, half = c['center'], c['half']
    out = []
    def coach(d, side=1): return {'type': 'coach', 'd': d, 'x': center(d) + side * (half(d) - 1.6)}
    if def_['kind'] == 'air':
        for roll in c['rolls']:
            if roll['d'] < def_['from'] + def_['lead'] or roll['d'] + 40 > end or len(out) >= tries: continue
            d0, x = roll['d'] - def_['lead'], roll['x']
            out.append({'d0': d0, 'd1': roll['d'] + 34, 'lip': roll['d'], 'x': x, 'marks': [
                {'type': 'cone', 'd': roll['d'] - def_['zone'], 'x': x - 3.2}, {'type': 'cone', 'd': roll['d'] - def_['zone'], 'x': x + 3.2},
                {'type': 'flag', 'd': roll['d'] + 14, 'x': x - 4.4, 'side': -1}, {'type': 'flag', 'd': roll['d'] + 14, 'x': x + 4.4, 'side': 1},
                coach(roll['d'] + 8, 1 if x < center(roll['d']) else -1)]})
        return out
    for i in range(tries):
        d0 = def_['from'] + i * def_['span']; d1 = d0 + def_['span'] - 8
        if d1 > end: break
        s = {'d0': d0, 'd1': d1, 'marks': []}
        if def_['kind'] == 'hold': s['d1'] = d0 + def_['len']; s['end'] = s['d1']
        if def_['kind'] == 'stop':
            s['box0'] = d0 + def_['run']; s['box1'] = s['box0'] + def_['box']; s['mark'] = s['box0'] - def_['mark']
            s['cx'] = center((s['box0'] + s['box1']) / 2)
            w = def_['wide']
            s['marks'].extend([{'type': 'box', 'd0': s['box0'], 'd1': s['box1'], 'x': s['cx'], 'w': w}, coach(s['box1'] + 3, -1 if i % 2 else 1)])
            # A line to be fast at, for a stop that is made from speed.
            if _truthy(def_.get('v')): s['marks'].append({'type': 'line', 'd': s['box0'], 'x': s['cx'], 'w': w + 1.5})
            for k in (-1, 1): s['marks'].extend([{'type': 'pole', 'd': s['box0'], 'x': s['cx'] + k * w}, {'type': 'pole', 'd': s['box1'], 'x': s['cx'] + k * w}])
        elif def_['kind'] == 'gates':
            s['gates'] = []
            for n in range(def_['n']):
                d = d0 + def_['lead'] + n * def_['gap']; side = 1 if (n + i) % 2 else -1; x = center(d) + side * def_['off']
                s['gates'].append({'d': d, 'x': x, 'side': side})
                s['marks'].extend([{'type': 'cone', 'd': d, 'x': x, 'red': side > 0}, {'type': 'flag', 'd': d, 'x': x + side * def_['wide'], 'side': side}])
            s['d1'] = s['gates'][-1]['d'] + 10
            s['marks'].append(coach(s['d1'], -1 if i % 2 else 1))
        else:
            # A practice lane: a pair of flags in and a pair out, and a corridor of poles where one is asked for.
            lane = def_.get('lane') if _truthy(def_.get('lane')) else min(half(d0), half(s['d1'])) - 1.5
            for d, type_ in ((d0, 'flag'), (s['d1'], 'flag')):
                for k in (-1, 1): s['marks'].append({'type': type_, 'd': d, 'x': center(d) + k * lane, 'side': k})
            if _truthy(def_.get('lane')):
                d = d0 + 9
                while d < s['d1'] - 4:
                    for k in (-1, 1): s['marks'].append({'type': 'pole', 'd': d, 'x': center(d) + k * lane})
                    d += 9
            s['marks'].append(coach(d0 + def_['span'] * .55, -1 if i % 2 else 1))
        out.append(s)
    return out


class Drill:
    """One drill on one piste: feed() it every physics tick."""
    def __init__(self, def_, c, board=False, end=None):
        self.def_, self.c, self.board, self.state, self.k, self.fails, self.fault, self.count, self.clock = def_, c, board, 'run', 0, 0, '', 0, 9
        self.say = None
        self.stations = layout(def_, c, c['length'] if end is None else end)
        self.of = def_['n'] if def_['kind'] in ('gates', 'turns') else 1
        self.fresh()

    def fresh(self):
        """Everything that is counted within one try."""
        self.count, self.g, self.told, self.rest, self.idle, self.marked, self.spoiled, self.early, self.side = 0, 0, {}, 0, 0, False, '', False, 0
        self.arc, self.arcs, self.why, self.flew, self.flight, self.land, self.was, self.v0, self.pd, self.px, self.falls = None, [], '', False, 0, 0, True, 0, None, 0, None

    @property
    def station(self): return self.stations[self.k] if self.k < len(self.stations) else None

    def warn(self, key):
        """A line that does not end the try: said once a try, and never on top of another."""
        if _truthy(self.told.get(key)) or self.clock < 2.2: return
        self.told[key] = 1; self.clock = 0
        self.say = {'key': key, 'level': ''}

    def miss(self, key):
        self.fails += 1; self.fault = key; self.k += 1
        self.clock = 0
        if self.fails >= tries or not self.station: self.state = 'fail'
        self.say = {'key': key, 'level': 'bad', 'miss': True}
        self.fresh()

    def pass_(self):
        self.state = 'pass'; self.clock = 0
        self.say = {'key': 'pass', 'level': 'good'}

    def feed(self, r, u, dt):
        """One physics tick. Returns the state, and the key of a line when one is due."""
        self.say = None
        s = self.station
        if self.state == 'run' and not s: self.state = 'fail'
        if self.state == 'run':
            self.clock += dt
            # A try starts a little above its markers; what happens between tries is not judged.
            if r['d'] >= s['d0'] - 6:
                if self.falls is None: self.falls = r.get('falls')
                if _num(r, 'falls') > (math.nan if self.falls is None else _number(self.falls)): self.miss('fall')
                else: getattr(self, self.def_['kind'])(r, u, dt, s)
            self.pd = r['d']; self.px = r['x']
        return {'state': self.state, 'say': self.say, 'count': self.count, 'of': self.of, 'fails': self.fails}

    def stop(self, r, u, dt, s):
        def_, d = self.def_, r['d']
        side = abs(r['x'] - s['cx'])
        v = def_.get('v')
        if v and not self.marked and _truthy(u.get('brake')) and d > s['d0'] + 12: self.early = True
        if not self.marked and d >= s['mark']:
            self.marked = True; self.v0 = r['speed']
            if v and r['speed'] < v[0]: self.spoiled = 'early' if self.early else 'slow'; self.warn(self.spoiled)
            elif v and r['speed'] > v[1]: self.spoiled = 'fast'; self.warn('fast')
            elif _truthy(def_.get('cap')) and r['speed'] > def_['cap'] and not _truthy(u.get('brake')): self.warn('fast')
        if d > s['box1'] + 1.2: return self.miss('wide' if side > def_['wide'] else 'over')
        still = r['speed'] < .55 and _truthy(r.get('contact')) and not (_num(r, 'down') > 0)
        self.rest = self.rest + dt if still else 0
        if self.rest > .45:
            if d < s['box0'] - .4:
                # Stopped short. Let go and it glides on; sat there, the try is over.
                # Braked away before a line that wanted speed: that is what to hear.
                why = 'early' if self.early else 'short'
                self.warn(why)
                if self.rest > 7: self.miss(why)
            elif side > def_['wide']:
                self.warn('wide')
                if self.rest > 7: self.miss('wide')
            elif self.spoiled: self.miss(self.spoiled)
            else: self.count = 1; self.pass_()

    def gates(self, r, u, dt, s):
        def_ = self.def_
        g = s['gates'][self.g] if self.g < len(s['gates']) else None
        if _truthy(def_.get('cap')) and r['speed'] > def_['cap']: self.warn('fast')
        if not g or self.pd is None or not (self.pd < g['d'] and r['d'] >= g['d']): return
        k = clamp((g['d'] - self.pd) / ((r['d'] - self.pd) or 1)); x = self.px + (r['x'] - self.px) * k; out = (x - g['x']) * g['side']
        if abs(x - g['x']) < .42: return self.miss('hit')
        if out < 0: return self.miss('inside')
        if out > def_['wide']: return self.miss('wide')
        self.g += 1; self.count = self.g
        if self.g >= len(s['gates']): self.pass_()

    def turns(self, r, u, dt, s):
        def_, c = self.def_, self.c
        if r['d'] > s['d1']: return self.miss(self.why or 'few')
        rel = r['yaw'] - c['direction'](r['d'])
        moving = _truthy(r.get('contact')) and not (_num(r, 'down') > 0)
        if _truthy(def_.get('flow')):
            self.rest = self.rest + dt if r['speed'] < .8 else 0
            if self.rest > .7 and (self.count or self.rest > 3):
                if self.count: self.count = 0; self.arcs = []; self.why = 'stop'
                self.warn('stop')
        if def_['v'][1] < 90 and r['speed'] > def_['v'][1]:
            self.warn('fast'); self.why = 'fast'
            if self.arc: self.arc['bad'] = 'fast'
            if _truthy(def_.get('row')): self.count = 0; self.arcs = []
        a = self.arc
        if a and moving:
            a['t'] += dt; a['peak'] = max(a['peak'], abs(rel)); a['slip'] += r['slip'] * dt; a['v'] += r['speed'] * dt
            if _truthy(u.get('brake')): a['braked'] = True
            if _truthy(def_.get('lane')) and abs(r['x'] - c['center'](r['d'])) > def_['lane']: a['out'] = True
        side = 1 if rel > .1 else -1 if rel < -.1 else 0
        if side and side != self.side and moving:
            if a: self.judge(a)
            self.side = side
            self.arc = {'side': side, 't': 0, 'peak': 0, 'slip': 0, 'v': 0, 'braked': False, 'out': False, 'bad': ''}
        self.idle += dt
        if self.idle > def_['wait'] and r['speed'] > 2 and self.state == 'run':
            self.idle = 0; self.told['straight'] = 0; self.warn('straight')

    def judge(self, a):
        """One arc, from the heading crossing the fall line to its crossing back."""
        def_ = self.def_
        if a['peak'] < def_['swing']:
            if a['peak'] > .17 and a['t'] > .35: self.warn('shallow')
            return
        slip, v = _div(a['slip'], a['t']), _div(a['v'], a['t'])
        beat = def_.get('beat')
        bad = a['bad'] or ('brake' if def_.get('brake') is False and a['braked'] else 'skid' if _truthy(def_.get('slip')) and slip > def_['slip'] else
                           'slow' if v < def_['v'][0] else 'late' if beat and a['t'] > beat[1] else 'rush' if beat and a['t'] < beat[0] else
                           'out' if a['out'] else '')
        self.idle = 0
        if bad:
            self.told[bad] = 0
            self.warn(bad); self.why = bad
            if _truthy(def_.get('row')): self.count = 0; self.arcs = []
            return
        self.arcs.append(a)
        self.count = len(self.arcs)
        if self.count < def_['n']: return
        if _truthy(def_.get('even')):
            # Time spent in the turns each way. A guarded side is hurried through.
            def total(k):
                n = 0
                for b in self.arcs:
                    if b['side'] == k: n = n + b['t'] * b['peak']
                return n / max(1, sum(1 for b in self.arcs if b['side'] == k))
            l, rt = total(-1), total(1)
            if max(l, rt) > def_['even'] * max(.01, min(l, rt)):
                self.weak = -1 if l < rt else 1
                self.count = 0; self.arcs = []; self.why = 'uneven'; self.told['uneven'] = 0
                self.warn('uneven')
                return
        self.pass_()

    def air(self, r, u, dt, s):
        def_, d = self.def_, r['d']
        if not self.marked and d >= s['lip'] - def_['zone']:
            self.marked = True; self.v0 = r['speed']
            if r['speed'] > def_['v'][1]: self.spoiled = 'fast'; self.warn('fast')
            elif r['speed'] < def_['v'][0]: self.spoiled = 'slow'; self.warn('slow')
        if self.marked and d < s['lip'] + 26:
            if not _truthy(r.get('contact')):
                self.flight = max(self.flight, r['air']); self.flew = self.flew or r['air'] > .12
            # The thump is read as the feet come back to the snow.
            if _truthy(r.get('contact')) and not _truthy(self.was): self.land = max(self.land, r['land'])
            self.was = r.get('contact')
        if d >= s['lip'] + 26 and _truthy(r.get('contact')):
            if self.spoiled: return self.miss(self.spoiled)
            if self.flight < def_['air'][0]: return self.miss('ground')
            if self.land > def_['land']: return self.miss('hard')
            if self.flight > def_['air'][1]: return self.miss('float')
            self.count = 1; self.pass_()

    def hold(self, r, u, dt, s):
        def_, d = self.def_, r['d']
        if d < s['d0']: return
        if d >= s['end']:
            if r['speed'] < def_['v'][0]: return self.miss('slow')
            self.count = 1
            return self.pass_()
        if _truthy(u.get('brake')): return self.miss('brake')
        # Up out of the tuck for longer than a bump takes.
        self.rest = self.rest + dt if r['tuck'] < .5 else 0
        if self.rest > (1.2 if d < s['d0'] + 14 else def_['lapse']): self.miss('stood')

    def progress(self, r):
        """A few words for the counter beside the clock."""
        def_, s = self.def_, self.station
        tryNo = 'Try ' + _str(self.fails + 1) + ' of ' + _str(tries) + ' · ' if self.fails and self.state == 'run' else ''
        if self.state == 'pass': return 'Passed'
        if self.state == 'fail' or not s: return 'Not this time'
        kind = def_['kind']
        if kind == 'stop':
            left = _round(s['box0'] - r['d'])
            return tryNo + (('Line' if _truthy(def_.get('v')) else 'Box') + ' in ' + _str(left) + ' m' if left > 0 else 'In the box' if r['d'] <= s['box1'] else 'Past the box')
        if kind == 'gates': return tryNo + 'Cone ' + _str(min(self.g + 1, self.of)) + ' of ' + _str(self.of)
        if kind == 'turns':
            return tryNo + 'Flags in ' + _str(_round(s['d0'] - r['d'])) + ' m' if r['d'] < s['d0'] else tryNo + 'Turn ' + _str(min(self.count + 1, self.of)) + ' of ' + _str(self.of)
        if kind == 'hold':
            return tryNo + 'Flags in ' + _str(_round(s['d0'] - r['d'])) + ' m' if r['d'] < s['d0'] else tryNo + 'Tuck · ' + _str(max(0, _round(s['end'] - r['d']))) + ' m'
        left = _round(s['lip'] - r['d'])
        return tryNo + ('Jump in ' + _str(left) + ' m' if left > 0 else 'Landing')


def spawn_rider(board=False):
    """A rider for snow_tick(): vento_physics.spawn() and the physics.js spawn() fields the lessons read."""
    return {**vento_physics.spawn(board), 'x': 0.0, 'd': 0.0, 'contact': True, 'air': 0.0, 'land': 0.0, 'down': 0.0, 'falls': 0,
            'ended': False, 'result': 0, 'crash': None}


def snow_tick(r, c, u, dt, assist=True, emit=None, o=None):
    """The default physics step for a LessonRun: vento_physics.tick on the course's own slope, then the move along
    the piste (physics.js lines 79-80 and 280-281). No air, no falls, no cos(pitch) on the move, no bank at the
    piste edge, no learning stages (r['tech'] is not read): see the shortcuts above."""
    if _truthy(r.get('ended')): return
    x, d = r['x'], r['d']
    c0, w, h = c['center'](d), c['half'](d), c['heightAt']
    fall = (h(x, d - .45) - h(x, d + .45)) / .9
    cross = (h(x - .45, d) - h(x + .45, d)) / .9
    vento_physics.tick(r, u.get('steer', 0), bool(u.get('brake')), bool(u.get('tuck')), fall, cross, dt, assist, x - c0, w,
                       (lambda reach: c['center'](d + reach) - c0) if assist else None)
    ds = r['speed'] * dt
    r['x'] += math.sin(r['yaw']) * ds
    r['d'] += math.cos(r['yaw']) * ds


def _noop(*a): pass


class LessonRun:
    """A lesson as a run: it steps the rider with the physics, feeds the drill and hands the coach's lines to the
    HUD. `item` is the story's lesson; its `say` holds the lines for each key, a string or a list to take a
    different one each try, and `board` the ones that differ on a snowboard. `area` keeps the tries above that share
    of the piste. physics(r, c, u, dt, assist, emit, o) is the step (physics.js tick in the original)."""
    def __init__(self, c, item, board=False, who=None, physics=None):
        self.kind = 'lesson'
        self.c, self.item, self.board = c, item, bool(board)
        self.who = (item.get('who') or '') if who is None else who
        self.physics = physics or snow_tick
        self.def_ = drills[item['lesson']]
        self.drill = Drill(self.def_, c, board, c['length'] * item['area'] - 12 if _truthy(item.get('area')) else c['length'])
        self.name = self.def_['name'][int(self.board)]
        self.tip = self.def_['tip'][int(self.board)]
        self.failed, self.last, self.over, self.opened = '', '', 0, False
        self.again = None; self.t0 = None; self.r = None

    def begin(self, r):
        self.r = r
        # A lesson is where the next stage is first ridden.
        t = _num(r, 'tech')     # r.tech>=0 as JS compares it: null, false and '' are 0, true and '1' are 1
        if t >= 0 and t < self.def_['at']: r['tech'] = self.def_['at']
        return self

    def line(self, key, n=0):
        """The words for a key: the story's own for this sport, or the plain ones."""
        own = _get(self.item.get('board'), key) if self.board else None
        if own is None: own = _get(self.item.get('say'), key)
        if own is None: own = plain.get(key)
        if own is None: own = ''
        return own[n % len(own)] if isinstance(own, (list, tuple)) else own

    def speak(self, key, level, emit, n=0):
        text = self.line(key, n)
        if not text: return
        self.last = text
        emit('work', {'text': (self.who + ': ' if self.who else '') + text, 'level': level, 'seconds': clamp(1.6 + _js_len(text) * .055, 2.4, 5.2)})

    @property
    def passed(self): return self.drill.state == 'pass'
    # `misses` is the tries it took: a lesson is done properly on any of the three.
    def result(self): return {'finished': self.passed, 'misses': self.drill.fails, 'time': self.r['time']}
    def score(self): return {'success': self.passed, 'stars': 3 - min(2, self.drill.fails) if self.passed else 0, 'detail': self.summary()}
    def summary(self):
        if self.passed: return self.name + (': passed on try ' + _str(self.drill.fails + 1) if self.drill.fails else ': passed first time')
        return self.name + ': not yet'
    def report(self): return {'kind': 'lesson', 'fails': self.drill.fails, 'passed': self.passed}
    def hud(self, r): return self.drill.progress(r)

    def tick(self, r, c, u, dt, assist=True, emit=None, o=None):
        emit = emit or _noop
        if _truthy(r.get('ended')): return
        self.physics(r, c, u, dt, assist, emit, o)
        if self.over > 0:
            self.over -= dt
            if self.over <= 0: r['ended'] = True; r['result'] = 0
            return
        # The first instruction waits for the start to clear.
        if not self.opened and r['time'] > 2.7: self.opened = True; self.speak('open', '', emit)
        d = self.drill; was = d.fails; out = d.feed(r, u, dt)
        say = out['say']
        if say: self.speak(say['key'], say['level'], emit, was if say.get('miss') else d.k)
        if out['state'] != 'run':
            self.over = 1.5 if out['state'] == 'pass' else 2.4
            if out['state'] == 'fail': self.failed = self.line(d.fault, was) or plain['again']
        elif say and say.get('miss'): self.again = 1.9
        # After a miss, a word about the next one once the first has been heard.
        if self.again is not None and self.again > 0:
            self.again -= dt
            if self.again <= 0 and d.state == 'run': self.speak('again', '', emit, d.fails - 1)

    def pilot(self, r, care=1):
        """A scripted rider that does the drill properly, for tests and for setting the marks. care 0 just rides down
        the middle."""
        # Down in the snow (crash.js) it holds a control to get up and walk to its skis.
        if _truthy(r.get('crash')): return {'steer': 1, 'brake': False, 'tuck': False, 'jump': False}
        c, def_, d = self.c, self.def_, self.drill
        s = d.station or (d.stations[-1] if d.stations else None)
        def to(x, look=18): return clamp(math.atan((x - r['x']) / look) * 2.4 - (r['yaw'] - c['direction'](r['d'])) * 1.3, -1, 1)
        u = {'steer': to(c['center'](r['d'] + 18)), 'brake': False, 'tuck': False, 'jump': False}
        if not care or not s or d.state != 'run': return u
        kind = def_['kind']
        if kind == 'stop':
            u['steer'] = to(s['cx'])
            need = r['speed'] * r['speed'] / 15 + .25 * r['speed']
            u['brake'] = r['d'] >= s['box0'] + .5 if _truthy(def_.get('v')) else r['d'] + need >= s['box0'] + def_['box'] * .45
            if r['d'] > s['box1']: u['brake'] = False
        elif kind == 'gates':
            g = s['gates'][d.g] if d.g < len(s['gates']) else None
            if g: u['steer'] = clamp(math.atan2(g['x'] + g['side'] * 2.2 - r['x'], max(3, g['d'] - r['d'])) * 2 - (r['yaw'] - c['direction'](r['d'])) * .5, -1, 1)
            u['brake'] = r['speed'] > def_['cap'] - .8
        elif kind == 'turns':
            period, amp = def_['pace']
            if r['d'] >= s['d0'] - 4:
                t = r['time']
                if self.t0 is None: self.t0 = r['time']
                wave = math.sin((t - self.t0) * math.pi / period)
                home = clamp((c['center'](r['d'] + 12) - r['x']) / (def_['lane'] if _truthy(def_.get('lane')) else c['half'](r['d'])), -1, 1)
                u['steer'] = clamp((wave if _truthy(def_.get('slip')) else _sign(wave)) * amp + home * (.55 if _truthy(def_.get('lane')) else .35), -1, 1)
                u['brake'] = def_.get('brake') is not False and def_['v'][1] < 90 and r['speed'] > def_['v'][1] - 2.6
            else:
                self.t0 = None; u['brake'] = def_['v'][1] < 90 and r['speed'] > def_['v'][1] - 2.6
        elif kind == 'hold':
            u['tuck'] = r['d'] >= s['d0'] - 30
        else:
            u['steer'] = to(s['x'], 14)
            u['tuck'] = _truthy(def_.get('tuck')) and r['d'] < s['lip'] + 30
            u['brake'] = def_['v'][1] < 90 and r['speed'] > def_['v'][1] - 1.6 and r['d'] < s['lip'] - 1
            u['jump'] = bool(_truthy(r.get('contact')) and r['d'] >= s['lip'] - def_['pop'] and r['d'] < s['lip'] - def_['pop'] + 1.2 and not d.flew)
        return u


def start_lesson(item, c, r, board=False, physics=None):
    """The lesson a story item asks for, or None. The item's `who` is the coach's name as it is shown."""
    if item and _truthy(item.get('lesson')) and item['lesson'] in drills: return LessonRun(c, item, board, physics=physics).begin(r)
    return None


def lift_result(m):
    """Riding the lift is a lesson too. The timing is boarding.js; this is only what the story makes of it. Nobody is
    left at the bottom, so it always passes: clean and first time is done properly, anything else will do."""
    clean = _truthy(m) and m.get('grade') in ('perfect', 'good') and not _truthy(m.get('misses')) and not _truthy(m.get('slowed'))
    return {'finished': True, 'misses': 0 if clean else tries, 'falls': 0, 'hits': 0, 'grade': (m.get('grade') if m else None) or 'helped', 'clean': bool(clean)}


def moved_on():
    """Moving on from a lesson that will not go: it counts, as scraped through."""
    return {'finished': True, 'misses': tries, 'falls': 0, 'hits': 0, 'moved': True}


def move_on(story):
    """The story's lesson after a failed run, closed as moved on. `story` is a Career; true when it is now at the
    lesson's debrief."""
    v = story.view(); it = v['item']
    if not it or it.get('type') != 'job' or not _truthy(it.get('lesson')) or v['stage'] != 'fail': return False
    return story.finish(story.begin(it), moved_on())['status'] == 'done'


def lift_done(story, m):
    """The same for the lift lesson, with what boarding.js made of the boarding."""
    v = story.view(); it = v['item']
    if not it or it.get('type') != 'job' or it.get('lesson') != 'lift': return False
    return story.finish(story.begin(it), lift_result(m))['status'] == 'done'


if __name__ == '__main__':                      # python vento_story.py : plain checks, no node
    ace = {'finished': True, 'misses': 0, 'hits': 0, 'falls': 0, 'top': 0, 'landings': 1, 'points': 9999, 'trap': 99, 'medal': 0,
           'cover': 100, 'jolts': 0, 'time': 0}

    def scraped(it):
        """A run right on the limits the job sets: enough for it, and short of its best."""
        n = it['need'] or {}
        return {'finished': True, 'misses': n.get('misses', 0), 'hits': n.get('hits', 0), 'top': n.get('top', 0) / 3.6, 'landings': n.get('landings', 0),
                'cover': n.get('cover', 100), 'jolts': n.get('jolts', 0), 'medal': -1, 'points': 0, 'trap': 0, 'falls': 0, 'time': 0}

    def play(car, pick, well=True):
        """Every job ridden well (or scraped through), every decision `pick(item)`, to the end; returns the last view."""
        while True:
            it = car.view()['item']
            if it['type'] == 'job': assert car.finish(car.begin(it), ace if well else scraped(it))['status'] == 'done', it['id']
            elif it['type'] == 'choice': assert car.choose(pick(it))
            if not car.advance(): return car.view()

    assert len(career_script) == 22 and career_script[-1]['type'] == 'vote' and len(script) == 49 and first_lesson == 'box'
    assert judge(career_script[1], {'finished': True, 'misses': 3}) == 'fail' and judge(career_script[1], {'finished': True, 'misses': 1}) == 'ok'
    assert judge(career_script[1], None) == 'fail' and hint(career_script[1]) == 'No more than 2 missed gates' and month(610)['net'] == -11900
    mem = Memory()
    end = play(create_career(mem), lambda it: 0)
    assert end['item']['type'] == 'vote' and end['result']['votes'] + end['result']['against'] == members and end['lines'], end
    again = create_career(mem)                                  # the save brings it back exactly where it was
    assert again.view() == end and again.saved and not again.advance()
    order = [c['id'] for c in career_script if c['type'] == 'choice']
    voted = {play(create_career(Memory()), lambda it, k=k: k // 3 ** order.index(it['id']) % 3, well)['result']['kept'] for k in range(27) for well in (True, False)}
    assert voted == {True, False}, voted                        # both endings can be reached
    events, mem = [], Memory()
    saga = create_saga(mem, lambda: events.append('first-lesson'))
    lift = saga.view()['item']
    assert lift['lesson'] == 'stop' and saga.view()['tech'] == 0 and saga.fitness() == clamp(30 / 60)
    end = play(saga, lambda it: len(it['options']) - 1)
    assert end['item']['id'] == 'end' and mem.getItem(roamKey) == '1' and events == ['first-lesson'] and end['named'] and end['tech'] == 4
    # Lessons teach 1 (snake, 4), 2 (together, 6), 3 (arcs, 9), 4 (pitch, 13); the knee (ward, 27) drops to 2; edges (34) and rocca (36) win it back.
    assert [stage_at(i) for i in (0, 5, 7, 10, 14, 28, 35, 37, 49)] == [0, 1, 2, 3, 4, 2, 3, 4, 4] and stage_at(28, 3) == 3
    assert first_lesson_passed(mem) and not first_lesson_passed(Memory())
    assert [stage_at(s) for s in (2.5, 1e9, math.inf, -math.inf, math.nan, 7.9999)] == [0, 4, 4, 0, 0, 2]
    # A save nested past Python's recursion limit is read as the game reads it: by its `at`, and saved.
    deep = '{"step":3,"stage":"brief","tier":"","pick":-1,"form":60,"points":0,"picks":{},"tiers":{},"at":"cones","junk":%s}' % ('[' * 3000 + ']' * 3000)
    assert create_saga(Memory({sagaKey: deep})).view()['step'] == _find('cones') and _stringify(_parse('[' * 3000 + ']' * 3000)) == '[' * 3000 + ']' * 3000
    assert create_saga(Memory()).begin({'n': 0, 'r': 4, 'mode': 'free'}) == {'id': 'box'} and create_saga(Memory()).begin({'n': False, 'r': 4, 'mode': 'free'}) is None
    mem = Memory(); create_career(mem, None, book).reset(); assert list(mem.data) == [vento['key']]
    # A lesson ridden by its own pilot on vento_physics (snow_tick), on a straight 10 degree piste.
    slope = math.tan(math.radians(10))
    c = {'length': 1000, 'rolls': [], 'center': lambda d: 0.0, 'half': lambda d: 15.0, 'direction': lambda d: 0.0, 'heightAt': lambda x, d: -d * slope}
    story = create_saga(Memory())
    it = story.view()['item']
    r = spawn_rider()
    run = start_lesson(it, c, r)
    said = []
    while not r['ended'] and r['time'] < 300: run.tick(r, c, run.pilot(r), vento_physics.STEP, True, lambda n, v: said.append(v['text']))
    assert run.passed and run.score()['stars'] == 3 and said[0] == 'Dad: Tips close, heels out. Make it a wedge.' and said[-1] == 'Dad: Box.', said
    assert story.finish(story.begin(it), run.result())['tier'] == 'good' and story.advance() and lift_done(story, {'grade': 'late', 'misses': 1})
    assert story.view()['tier'] == 'ok' and start_lesson(story.view()['item'], c, r) is None and not move_on(story)
    print('vento_story self-check ok: %d Vento items, %d Fall Line items, both votes reached, Fall Line to the end, box lesson passed in %.1f s'
          % (len(career_script), len(script), r['time']))
