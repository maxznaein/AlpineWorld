"""Ski Passes that open the mountains: a NEW feature for the Unreal playable, not a port. Nothing like it is in
AlpineWorld 2.10 (src/); it is designed here from how 2.10 decides what is open (home.js freeSkiOpen and played,
saga.js firstLessonPassed, roam.js unlocked, tour.js, trails.js mountains, lifts.js createPass).

Pure data and functions, no units beyond piste lengths in metres (copied from trails.js `runs`/`more`).
Plain dicts and lists; JSON in and out. Python 3.11, standard library only.

How 2.10 decides what is open (the part this module reads, ported line for line so a 2.10 save is judged
exactly as the web game judges it):
- Free ski (all 9 mountains x 7 pistes = 63 pistes) opens once the first lesson is done
  ('alpineworld.lesson.v1' == '1' or saga.js firstLessonPassed), once the player tapped "Open it now"
  ('alpineworld.freeski.v1' == '1'), or for any save that has been played at all (home.js played(): a record,
  the story, One winter at Vento, the Winter Atlas, the lift pass, free roam, technique or an online room).
  Ported here as free_ski_open(), played(), first_lesson_passed().
- Free roam opens when Fall Line is won ('alpineworld.roam.v1' == '1', roam.js unlocked) -> roam_unlocked().
- The Winter Atlas (tour.js) has 18 chapters on the first three runs of the six Atlas peaks; it never changes
  what is open. The lift pass (lifts.js createPass, 'alpineworld.pass.v1') only counts rides and never gates a
  lift. Ski Passes are a separate card under a separate key and never touch either.

The design (new):
- Five passes. Every one of the 63 pistes is opened by exactly one of them (the test checks this against the
  mountain table read from trails.js in node). Routes are trails.js route numbers: 0 Easy, 1 Intermediate,
  2 Expert, 3 Itinerary, 4 Home run, 5 and 6 the two runs only this copy knows (`more`).
    valley   Valley pass      held by everyone from the first day, can never be lost. Opens all 7 pistes at
                              Vento and routes 0-2 on Arolla, Kestrel, Asahi, Lumiere and Boreal: 22 pistes,
                              which include all 18 Winter Atlas runs (routes 0-2 of the six Atlas peaks), so the
                              Atlas can always be played.
    glacier  Glacier pass     routes 3-6 on Arolla and Lumiere: 8 pistes.
    forest   Forest pass      routes 3-6 on Kestrel and Asahi: 8 pistes.
    north    North Wind pass  routes 3-6 on Boreal and all 7 at Cairn: 11 pistes.
    south    Other Winter pass  all 7 at Tasman and all 7 at Condor (the southern winter of Fall Line part 6):
                              14 pistes.
  22 + 8 + 8 + 11 + 14 = 63.
- Passes are earned, never bought (there is no money anywhere in this module). Any ONE way earns a pass, and a
  pass once held is never taken away. The ways, with every number:
    glacier: Fall Line past "Bib 41" (the junior race at Arolla, story item `juniors`, step 17)
             or Winter Atlas 6 chapters mapped (the first act, all six peaks)
             or 3 medals on Arolla and Lumiere pistes together
             or One winter at Vento past "December accounts" (item `december`, step 4)
    forest:  Fall Line past "Cancelled" (the tree run at Asahi, item `asahi`, step 20)
             or Winter Atlas 9 chapters
             or 3 medals on Kestrel and Asahi pistes together
             or One winter at Vento past "Exchange" (the week at Kestrel, item `exchange`, step 5)
    north:   Fall Line past "Twinning" (the slalom at Cairn, item `cairn`, step 15)
             or Winter Atlas 12 chapters (the second act, Storm season)
             or 3 medals on Boreal pistes
             or One winter at Vento past "Wind hold" (the race at Cairn, item `wind`, step 8)
    south:   Fall Line past "Wind hold" (the downhill at Tasman, item `tasman`, step 38)
             or Winter Atlas 18 chapters (all of it)
             or 12 medals anywhere
             or One winter at Vento past "March accounts" (item `march`, step 20: the season reaches the vote)
    every pass: Fall Line won ('alpineworld.roam.v1' == '1'); free roam can wander to any mountain, so by the time
             it opens everything is open.
  "Past item X" means the story's step is greater than X's index in the script (the job is done and the story
  has moved on). Medals count the medal held on each record (any colour), as the Records panel counts them.
- Nobody loses access (migrate): a 2.10 save in which Free ski was open (free_ski_open() true, for any of its
  reasons) had all 63 pistes, so it gets every pass, marked "Carried over from 2.10". A save in which Free ski
  was still shut had no piste open in Free ski and now gets the Valley pass (22 pistes) plus whatever its story,
  career and atlas progress earn. Vento and the 18 Atlas runs are open for everyone, always. The carry-over is
  done once, the first time a save without a pass card is migrated; the card stored then marks the save as
  moved, and after that only progress earns passes (the 2.10 reasons, such as passing the first lesson, keep
  being written by the game, so reading them again would give a new player every pass at once).
- What the passes gate: only the piste picker in Free ski. The story, One winter at Vento, the Winter Atlas,
  a co-op room and free roam take the rider where they go, as in 2.10. The Free ski lock of 2.10 (first lesson,
  home.js) stays as it is: a signpost for a first-time player, separate from the passes.
- Progress to the next pass: next_pass() picks the pass not yet held whose best way is furthest along (story and
  career by step / (milestone step + 1), atlas by chapters / needed, medals by medals / needed; ties go to the
  order above) and next_text() says it in one plain line.

Data shapes:
  save      dict of localStorage key -> raw string, as the web game wrote it (a 2.10 save).
  progress  {'saga': Fall Line step (int, 0..48), 'career': One winter at Vento step (int, 0..21),
             'atlas': Winter Atlas chapters mapped (int, 0..18), 'medals': {mountain id: medals held there},
             'won': Fall Line won (bool)}. Missing keys count as nothing done.
  state     {'passes': [pass ids held, in PASSES order], 'how': {pass id: how it was earned},
             'from210': why a 2.10 save was carried over ('' if not), 'saved': whether the last load/save worked}.
             Stored as JSON under PASSES_KEY (without 'saved').

Reading JSON: js_parse() is JSON.parse: every number is a double (a 400-digit integer is inf, as JS reads it),
  nesting of any depth parses (V8 parses without recursion), and String/Number of arrays are computed without
  recursion too. Known difference: past a few thousand levels of nesting node runs out of stack where 2.10 recurses
  (Number() of a nested array throws, so 2.10's home screen would fail on such a save; createSaga's JSON.stringify
  throws and saga.js falls back to the raw save); the Python gives the value as if the stack were deep enough.

shortcut: medals can't be read from a 2.10 save without riding each piste's reference run (home.js medalFor,
  goals.js); progress_from_save() leaves 'medals' empty and the game passes the counts in from its Records.
shortcut: no drawing, padlocks or DOM (ui.js freeSlide, roamEntry); locked_text() gives the words only.
"""
import json
import math
import re

PASSES_KEY = 'alpineworld.skipasses.v1'      # new key; 'alpineworld.pass.v1' stays the lift pass of lifts.js

# 2.10 storage keys (home.js, saga.js, career.js, config.js, roam.js, technique.js, lifts.js, tour.js)
LESSON_KEY = 'alpineworld.lesson.v1'
OPEN_KEY = 'alpineworld.freeski.v1'
SAGA_KEY = 'alpineworld.saga.v1'
CAREER_KEY = 'alpineworld.career.v1'
ROAM_KEY = 'alpineworld.roam.v1'
ROAM_LOG_KEY = 'alpineworld.roamlog.v1'
TECHNIQUE_KEY = 'alpineworld.technique.v1'
LIFT_PASS_KEY = 'alpineworld.pass.v1'
TOUR_PREFIX = 'alpineworld.tour.v1'

# trails.js `mountains`: id, name, country, all seven pistes [name, metres] (runs then more), in game order.
MOUNTAINS = [
    ('vento', 'Vento', 'Italy', [['Suncrest', 1020], ['Falcon Ridge', 1490], ['La Rocca', 1670], ['Canalone', 1760], ['Strada del Bosco', 2620], ['Lariceto', 1840], ['Giro del Sasso', 2160]]),
    ('arolla', 'Arolla', 'Switzerland', [['Glacier View', 1190], ['Blue Ice', 1380], ['La Face', 2080], ['Sérac', 2240], ['Chemin des Mayens', 2840], ['La Valse', 2240], ['Le Bisse', 1960]]),
    ('kestrel', 'Kestrel', 'Canada', [['Golden Mile', 1530], ['Cedar Run', 1820], ['Grizzly Bowl', 1910], ['Avalanche Path', 2050], ['Homesteader', 2760], ['Bighorn Bend', 1980], ['Chinook', 2310]]),
    ('asahi', 'Asahi', 'Japan', [['Birch Path', 870], ['Snow Garden', 1470], ['White Fox', 1660], ['Kitakaze', 1790], ['Yukimichi', 2480], ['Tsuzura', 1560], ['Hayate', 1940]]),
    ('lumiere', 'Lumière', 'France', [['Rosée', 940], ['Vallon Blanc', 1720], ['Aiguille', 2280], ['Couloir Nord', 2360], ['Route du Lac', 2900], ['Le Toboggan', 2060], ['L’Écharpe', 2420]]),
    ('boreal', 'Boreal', 'Norway', [['North Star', 1130], ['Polar Line', 1370], ['Midnight', 1700], ['Fjordfall', 1880], ['Lantern Trail', 2540], ['Reindeer Bend', 1760], ['Snow Owl', 1620]]),
    ('tasman', 'Tasman', 'New Zealand', [['Tussock', 1210], ['Kea Traverse', 1640], ['Icefall', 2150], ['The Nor’wester', 2420], ['Musterer’s Track', 2700], ['Merino', 2120], ['The Southerly', 2280]]),
    ('cairn', 'Cairn', 'Scotland', [['Heather Way', 980], ['The Corrie', 1350], ['Ptarmigan', 1580], ['Headwall', 1690], ['Drovers’ Road', 2380], ['Burnside', 1460], ['Stalkers’ Path', 1780]]),
    ('condor', 'Cóndor', 'Chile', [['Altiplano', 1360], ['Las Águilas', 1810], ['Cornisa', 2190], ['El Embudo', 2480], ['Camino del Valle', 3100], ['Curva del Puma', 2380], ['Viento Blanco', 2640]]),
]
IDS = [m[0] for m in MOUNTAINS]
ATLAS_PEAKS = IDS[:6]                         # trails.js atlasPeaks = mountains.slice(0,6)
SHARED = 5                                    # trails.js `shared`: routes 5 and 6 are this copy's own
TOUR_KEY = TOUR_PREFIX + '.' + json.dumps(ATLAS_PEAKS, separators=(',', ':'))
# tour.js chapters: distinct runs each needs (need.routes || 1); 18 chapters, three acts of six.
ATLAS_ROUTES = [1, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 3, 3, 3, 3, 3, 3]

# saga.js `script` ids in order (Fall Line, 49 items), `firstLesson`, and `before` (the order of an older save).
SAGA = ['box', 'button', 'cones', 'road', 'snake', 'poles', 'together', 'roller', 'befana', 'arcs', 'club', 'spray',
        'corridor', 'pitch', 'groom', 'cairn', 'sled', 'juniors', 'school', 'boreal', 'asahi', 'face', 'watch',
        'kitchen', 'inspect', 'line', 'lumiere', 'ward', 'knee', 'road2', 'barn', 'same', 'sides', 'stopagain',
        'edges', 'sled2', 'rocca', 'coppa', 'tasman', 'condor', 'kestrel', 'test', 'again', 'pick', 'named', 'trap',
        'training', 'games', 'end']
FIRST_LESSON = 'box'
SAGA_BEFORE = ['road', 'poles', 'befana', 'club', 'groom', 'cairn', 'sled', 'juniors', 'school', 'boreal', 'asahi',
               'face', 'watch', 'kitchen', 'inspect', 'line', 'lumiere', 'ward', 'knee', 'road2', 'barn', 'sides',
               'sled2', 'coppa', 'tasman', 'condor', 'kestrel', 'test', 'again', 'pick', 'named', 'training', 'games', 'end']
# career.js `vento.script` ids in order (One winter at Vento, 22 items).
CAREER = ['first', 'poles', 'sweep', 'christmas', 'december', 'exchange', 'forerun', 'snake', 'wind', 'subsidy',
          'january', 'zonale', 'park', 'trees', 'offer', 'assembly', 'february', 'cross', 'closing', 'coppa', 'march', 'vote']
# createCareer's checks on a saved story: the numbers each book starts with and their range (book.range).
SAGA_RANGE = {'form': (0, 100), 'points': (0, 9999)}
CAREER_RANGE = {'cash': (-5e6, 5e6), 'guests': (0, 5000), 'votes': (-20, 80)}

# What createCareer accepts for a save left in 'debrief': a job needs a tier its `after` has text for (most have
# 'ok' and 'good'; GOOD_ONLY only 'good'), a choice a pick among its options; any other item none.
SAGA_CHOICES = {'school': 2, 'line': 2, 'knee': 3, 'test': 2}
SAGA_OTHER = {'kitchen', 'ward', 'named', 'end'}
SAGA_GOOD_ONLY = {'inspect', 'lumiere', 'pick', 'games'}
CAREER_CHOICES = {'christmas': 3, 'subsidy': 3, 'assembly': 3}
CAREER_OTHER = {'december', 'january', 'february', 'march', 'vote'}
CAREER_GOOD_ONLY = {'first', 'offer'}

# Story milestones the passes use: (title in the script, mountain index or None). The test reads both from the JS.
SAGA_MILESTONES = {'cairn': ('Twinning', 7), 'juniors': ('Bib 41', 1), 'asahi': ('Cancelled', 3), 'tasman': ('Wind hold', 6)}
CAREER_MILESTONES = {'december': ('December accounts', None), 'exchange': ('Exchange', 2), 'wind': ('Wind hold', 7),
                     'march': ('March accounts', None)}

ALL7 = [0, 1, 2, 3, 4, 5, 6]
FIRST3 = [0, 1, 2]
REST = [3, 4, 5, 6]
PASSES = [
    dict(id='valley', name='Valley pass', blurb='Everyone’s first pass. Vento, and the first three runs on the five Atlas peaks.',
         opens={'vento': ALL7, 'arolla': FIRST3, 'kestrel': FIRST3, 'asahi': FIRST3, 'lumiere': FIRST3, 'boreal': FIRST3},
         ways=[]),
    dict(id='glacier', name='Glacier pass', blurb='The high faces of Arolla and Lumière, and the long roads home.',
         opens={'arolla': REST, 'lumiere': REST},
         ways=[dict(kind='saga', item='juniors'), dict(kind='atlas', chapters=6),
               dict(kind='medals', on=['arolla', 'lumiere'], count=3), dict(kind='career', item='december')]),
    dict(id='forest', name='Forest pass', blurb='Deep trees at Kestrel and Asahi, all the way down.',
         opens={'kestrel': REST, 'asahi': REST},
         ways=[dict(kind='saga', item='asahi'), dict(kind='atlas', chapters=9),
               dict(kind='medals', on=['kestrel', 'asahi'], count=3), dict(kind='career', item='exchange')]),
    dict(id='north', name='North Wind pass', blurb='The rest of Boreal, and the whole of Cairn.',
         opens={'boreal': REST, 'cairn': ALL7},
         ways=[dict(kind='saga', item='cairn'), dict(kind='atlas', chapters=12),
               dict(kind='medals', on=['boreal'], count=3), dict(kind='career', item='wind')]),
    dict(id='south', name='Other Winter pass', blurb='Tasman and Cóndor, where it snows in August.',
         opens={'tasman': ALL7, 'condor': ALL7},
         ways=[dict(kind='saga', item='tasman'), dict(kind='atlas', chapters=18),
               dict(kind='medals', on=None, count=12), dict(kind='career', item='march')]),
]
PASS_IDS = [p['id'] for p in PASSES]
BY_ID = {p['id']: p for p in PASSES}
FREE = 'valley'
PISTE_COUNT = {'valley': 22, 'glacier': 8, 'forest': 8, 'north': 11, 'south': 14}


# ---- the 2.10 rules, ported (home.js played/freeSkiOpen, saga.js firstLessonPassed, roam.js unlocked) ----

class _Undefined:
    def __repr__(self): return 'undefined'
UNDEF = _Undefined()


_JWS = re.compile(r'[ \t\n\r]*')
_JNUM = re.compile(r'-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?')
_JSTR = re.compile(r'"[^"\\\x00-\x1f]*(?:\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})[^"\\\x00-\x1f]*)*"')


def js_parse(raw):
    """JSON.parse(raw): None (getItem of a missing key) parses as null; anything JSON.parse refuses raises
    ValueError. Written without recursion, as V8's JSON.parse is, so any depth of nesting parses (Python's json
    gives up at about 1000 levels on 3.11). Every number is a double, as in JS: a 400-digit integer is inf."""
    if raw is None: return None
    s = str(raw); n = len(s)
    ws = lambda i: _JWS.match(s, i).end()

    def key_at(i):
        m = _JSTR.match(s, i)
        if not m: raise ValueError('key at %d' % i)
        i = ws(m.end())
        if s[i:i + 1] != ':': raise ValueError(': at %d' % i)
        return json.loads(m.group(0)), ws(i + 1)

    stack, i = [], ws(0)                     # stack: [open object or array, key a value goes under]
    while True:
        c = s[i:i + 1]
        if c in ('{', '['):
            i = ws(i + 1)
            if s[i:i + 1] == ('}' if c == '{' else ']'): val, i = ({} if c == '{' else []), i + 1
            else:
                key = None
                if c == '{': key, i = key_at(i)
                stack.append([{} if c == '{' else [], key]); continue
        elif c == '"':
            m = _JSTR.match(s, i)
            if not m: raise ValueError('string at %d' % i)
            val, i = json.loads(m.group(0)), m.end()   # one string literal: escapes and surrogate pairs as JSON.parse
        elif s.startswith('true', i): val, i = True, i + 4
        elif s.startswith('false', i): val, i = False, i + 5
        elif s.startswith('null', i): val, i = None, i + 4
        else:
            m = _JNUM.match(s, i)
            if not m: raise ValueError('value at %d' % i)
            val, i = float(m.group(0)), m.end()
        while True:                          # put the value in its container; close containers that end here
            if not stack:
                if ws(i) != n: raise ValueError('text after the value at %d' % i)
                return val
            top = stack[-1]
            if isinstance(top[0], dict): top[0][top[1]] = val
            else: top[0].append(val)
            i = ws(i); c = s[i:i + 1]
            if c == ',':
                i = ws(i + 1)
                if isinstance(top[0], dict): top[1], i = key_at(i)
                break
            if c != ('}' if isinstance(top[0], dict) else ']'): raise ValueError('%r at %d' % (c, i))
            val, i = stack.pop()[0], i + 1


def js_json(save, key):
    """home.js `json`: JSON.parse(s.getItem(k)), null on any error."""
    try: return js_parse(save.get(key))
    except (ValueError, TypeError): return None


def prop(v, k):
    """v[k] as JS reads it from a JSON value (null and undefined have no properties; this never throws for them
    here because every 2.10 read of a property on a maybe-null value is guarded)."""
    if isinstance(v, dict): return v.get(k, UNDEF)
    if isinstance(v, (list, str)) and k == 'length': return len(v)
    if isinstance(v, list) and isinstance(k, str) and k.isdigit() and str(int(k)) == k and int(k) < len(v): return v[int(k)]
    return UNDEF


def truthy(v):
    if v is None or v is UNDEF or v is False: return False
    if isinstance(v, int) and not isinstance(v, bool): return v != 0
    if isinstance(v, float): return not (v == 0 or math.isnan(v))
    if isinstance(v, str): return v != ''
    return True


_WS = '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'
_DEC = re.compile(r'[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?\Z')    # ASCII digits only, as JS Number()


def _str_number(s):
    s = s.strip(_WS)
    if s == '': return 0.0
    if s in ('Infinity', '+Infinity'): return math.inf
    if s == '-Infinity': return -math.inf
    for p, b in (('0x', 16), ('0X', 16), ('0o', 8), ('0O', 8), ('0b', 2), ('0B', 2)):
        if s.startswith(p):
            if not re.fullmatch(r'[0-9a-fA-F]+', s[2:]): return math.nan
            try: return float(int(s[2:], b))
            except ValueError: return math.nan
            except OverflowError: return math.inf        # past the largest double: Infinity, as JS
    return float(s) if _DEC.match(s) else math.nan


def _scalar_string(v):
    if v is None or v is UNDEF: return ''              # only reached for array elements (join)
    if v is True: return 'true'
    if v is False: return 'false'
    if isinstance(v, (int, float)):                    # same value back through Number()
        x = to_number(v)
        return ('-' if x < 0 else '') + 'Infinity' if math.isinf(x) else repr(x)
    if isinstance(v, str): return v
    return '[object Object]'


def _js_string(v):
    """String(v) of a JSON value; arrays joined with ',' at every depth (without recursion)."""
    if not isinstance(v, list): return _scalar_string(v)
    parts, stack = [], [[v, 0]]
    while stack:
        top = stack[-1]
        if top[1] == len(top[0]): stack.pop(); continue
        if top[1] > 0: parts.append(',')
        x = top[0][top[1]]; top[1] += 1
        if isinstance(x, list): stack.append([x, 0])
        else: parts.append(_scalar_string(x))
    return ''.join(parts)


def to_number(v):
    """JS ToNumber for a JSON value."""
    if v is UNDEF: return math.nan
    if v is None or v is False: return 0.0
    if v is True: return 1.0
    if isinstance(v, float): return v
    if isinstance(v, int):
        try: return float(v)
        except OverflowError: return math.inf if v > 0 else -math.inf
    if isinstance(v, str): return _str_number(v)
    if isinstance(v, list): return _str_number(_js_string(v))
    return math.nan


def gt0(v): return to_number(v) > 0
def is_integer(v):
    if isinstance(v, bool): return False
    if isinstance(v, int): return True                 # only from Python callers: js_parse gives floats
    return isinstance(v, float) and math.isfinite(v) and v.is_integer()
def _some(v): return truthy(v) and isinstance(v, (dict, list)) and len(v) > 0
def _told(v): return truthy(v) and isinstance(v, (dict, list)) and (gt0(prop(v, 'step')) or prop(v, 'stage') == 'debrief' or _some(prop(v, 'tiers')) or _some(prop(v, 'picks')))


def played(save):
    """home.js played(): what in this save shows somebody has already played ('' for a brand-new one)."""
    keys = [k for k in save if isinstance(k, str)]
    if any(k.startswith('aw2.best.') or k.startswith('aw2.ghost') for k in keys): return 'record'
    if _told(js_json(save, SAGA_KEY)): return 'story'
    if _told(js_json(save, CAREER_KEY)): return 'career'
    for k in keys:
        if not k.startswith(TOUR_PREFIX): continue
        v = js_json(save, k)
        if truthy(v) and (gt0(prop(v, 'index')) or (isinstance(prop(v, 'runs'), list) and len(prop(v, 'runs')) > 0)): return 'atlas'
    p = js_json(save, LIFT_PASS_KEY)
    if truthy(p) and (gt0(prop(p, 'issued')) or gt0(prop(p, 'climbed')) or _some(prop(p, 'rides'))): return 'pass'
    log = js_json(save, ROAM_LOG_KEY)
    if save.get(ROAM_KEY) == '1' or (log is not None and gt0(prop(log, 'days'))): return 'roam'
    t = js_json(save, TECHNIQUE_KEY)
    if truthy(t) and (gt0(prop(t, 'ski')) or gt0(prop(t, 'board'))): return 'technique'
    if any(truthy(js_json(save, k)) for k in ('aw2.room', 'aw2.resort', 'aw2.nickname')): return 'online'
    return ''


def first_lesson_passed(save):
    """saga.js firstLessonPassed(): true once the first lesson of Fall Line is passed."""
    try: v = js_parse(save.get(SAGA_KEY))
    except (ValueError, TypeError): return False
    if not truthy(v) or not is_integer(prop(v, 'step')): return False
    at = prop(v, 'at')
    step = (SAGA.index(at) if at in SAGA else -1) if isinstance(at, str) else (math.inf if gt0(prop(v, 'step')) else -1)
    first = SAGA.index(FIRST_LESSON)
    return step > first or (step == first and prop(v, 'stage') == 'debrief') or truthy(prop(prop(v, 'tiers'), FIRST_LESSON))


def free_ski_open(save):
    """home.js freeSkiOpen(): 2.10 opened all of Free ski (63 pistes) for this save."""
    return save.get(LESSON_KEY) == '1' or first_lesson_passed(save) or save.get(OPEN_KEY) == '1' or bool(played(save))


def roam_unlocked(save):
    """roam.js unlocked(): Fall Line has been won."""
    return save.get(ROAM_KEY) == '1'


def why_open_210(save):
    """The reason free_ski_open() is true, in the order home.js asks ('' when Free ski was shut)."""
    if save.get(LESSON_KEY) == '1': return 'lesson'
    if first_lesson_passed(save): return 'first lesson'
    if save.get(OPEN_KEY) == '1': return 'opened'
    return played(save)


# ---- reading progress from a 2.10 save ----

def _story_ok(v, script, rng, choices, other, good_only):
    """career.js createCareer: whether a saved story is taken (otherwise it starts again at step 0)."""
    if not is_integer(prop(v, 'step')) or not 0 <= prop(v, 'step') < len(script): return False
    if prop(v, 'stage') not in ('brief', 'fail', 'debrief') or prop(v, 'tier') not in ('', 'ok', 'good'): return False
    if not is_integer(prop(v, 'pick')): return False
    for k, (lo, hi) in rng.items():
        x = prop(v, k)
        if not is_integer(x) or not lo <= x <= hi: return False
    if not isinstance(prop(v, 'picks'), (dict, list)) or not isinstance(prop(v, 'tiers'), (dict, list)): return False
    if v['stage'] == 'debrief':
        item = script[int(v['step'])]
        if item in other: return False
        if item in choices: return 0 <= v['pick'] < choices[item]
        return v['tier'] in (('good',) if item in good_only else ('ok', 'good'))
    return True


def saga_step(save):
    """The step Fall Line stands at, as saga.js createSaga reads it (an older save is moved by id), 0 if none."""
    v = js_json(save, SAGA_KEY)
    if not isinstance(v, dict): return 0
    if is_integer(v.get('step')):
        at = v.get('at')
        step = (SAGA.index(at) if at in SAGA else -1) if isinstance(at, str) else -1
        if step < 0 and not isinstance(at, str) and 0 <= v['step'] < len(SAGA_BEFORE): step = SAGA.index(SAGA_BEFORE[int(v['step'])])
        if step >= 0: v = dict(v, step=step)
    return int(v['step']) if _story_ok(v, SAGA, SAGA_RANGE, SAGA_CHOICES, SAGA_OTHER, SAGA_GOOD_ONLY) else 0


def career_step(save):
    """The step One winter at Vento stands at (career.js createCareer), 0 if none."""
    v = js_json(save, CAREER_KEY)
    return int(v['step']) if isinstance(v, dict) and _story_ok(v, CAREER, CAREER_RANGE, CAREER_CHOICES, CAREER_OTHER, CAREER_GOOD_ONLY) else 0


def atlas_index(save):
    """Winter Atlas chapters mapped (tour.js createTour), 0 if none."""
    try: s = js_parse(save.get(TOUR_KEY))
    except (ValueError, TypeError): return 0
    if s is None: return 0
    i, runs = prop(s, 'index'), prop(s, 'runs')
    if not is_integer(i) or i < 0 or i > len(ATLAS_ROUTES) or not isinstance(runs, list): return 0
    if len(runs) >= (ATLAS_ROUTES[int(i)] if i < len(ATLAS_ROUTES) else 1): return 0
    if any(not isinstance(r, str) or not r.strip(_WS) for r in runs): return 0
    return int(i)


def progress_from_save(save):
    """Everything a 2.10 save says about the ways to earn a pass (medals: see the shortcut above)."""
    return {'saga': saga_step(save), 'career': career_step(save), 'atlas': atlas_index(save), 'medals': {}, 'won': roam_unlocked(save)}


# ---- the passes ----

def mountain_index(m):
    if isinstance(m, bool): return -1
    if isinstance(m, int): return m if 0 <= m < len(MOUNTAINS) else -1
    return IDS.index(m) if m in IDS else -1


def pass_for(mountain, route):
    """The one pass that opens this piste, or None for a piste that doesn't exist."""
    n = mountain_index(mountain)
    if n < 0 or isinstance(route, bool) or not isinstance(route, int) or not 0 <= route < len(MOUNTAINS[n][3]): return None
    for p in PASSES:
        if route in p['opens'].get(IDS[n], ()): return p['id']
    return None


def held(passes):
    """The pass ids held, from a state dict or any list of ids; the Valley pass always."""
    if isinstance(passes, str): passes = [passes]           # one pass id on its own
    ids = {i for i in (passes.get('passes') if isinstance(passes, dict) else passes) or () if isinstance(i, str)}
    return [i for i in PASS_IDS if i == FREE or i in ids]


def is_open(mountain, route, passes):
    """Free ski: may this piste be picked? mountain = index 0-8 or id, route = 0-6, passes = state or ids."""
    p = pass_for(mountain, route)
    return p is not None and p in held(passes)


def mountain_open(mountain, passes):
    """Any piste open on this mountain (Vento always)."""
    n = mountain_index(mountain)
    return n >= 0 and any(is_open(n, r, passes) for r in range(len(MOUNTAINS[n][3])))


def opens(pass_id):
    """[(mountain index, route)] the pass opens, in game order."""
    o = BY_ID[pass_id]['opens']
    return [(n, r) for n, m in enumerate(MOUNTAINS) for r in range(len(m[3])) if r in o.get(m[0], ())]


def open_pistes(passes):
    return [(n, r) for n, m in enumerate(MOUNTAINS) for r in range(len(m[3])) if is_open(n, r, passes)]


def _names(ids):
    names = [MOUNTAINS[IDS.index(i)][1] for i in ids]
    return names[0] if len(names) == 1 else ', '.join(names[:-1]) + ' and ' + names[-1]


def opens_text(pass_id):
    """What a pass opens, in a line: 'Glacier pass: 8 pistes, 19.0 km. Arolla: Sérac, ... Lumière: ...'"""
    p, parts, metres = BY_ID[pass_id], [], 0
    for m in MOUNTAINS:
        rs = p['opens'].get(m[0])
        if not rs: continue
        metres += sum(m[3][r][1] for r in rs)
        parts.append(m[1] + (' (all of it)' if len(rs) == len(m[3]) else '') + ': ' + ', '.join(m[3][r][0] for r in rs))
    n = len(opens(pass_id))
    return '%s: %d pistes, %.1f km. %s.' % (p['name'], n, metres / 1000, '. '.join(parts))


def locked_text(mountain, route):
    """The words on a locked piste in the picker."""
    p = pass_for(mountain, route)
    if p is None: return ''
    m = MOUNTAINS[mountain_index(mountain)]
    return '%s opens with the %s.' % (m[3][route][0], BY_ID[p]['name'])


def _get(d, k, default=None):
    return d.get(k, default) if isinstance(d, dict) else default     # progress, or its medals, not a dict: nothing done


def _n(progress, k):
    v = _get(progress, k, 0)
    return int(v) if is_integer(v) and v > 0 else 0


def medals_on(progress, on):
    got = _get(progress, 'medals')
    return sum(_n(got, i) for i in (on if on is not None else IDS))


def way_part(way, progress):
    """How far along a way is: (done, have, need)."""
    k = way['kind']
    if k == 'saga': have, need = _n(progress, 'saga'), SAGA.index(way['item']) + 1
    elif k == 'career': have, need = _n(progress, 'career'), CAREER.index(way['item']) + 1
    elif k == 'atlas': have, need = _n(progress, 'atlas'), way['chapters']
    else: have, need = medals_on(progress, way['on']), way['count']
    return have >= need, have, need


def way_text(way, progress=None):
    """One way to earn a pass, in plain words, with what is left when progress is given."""
    k = way['kind']
    done, have, need = way_part(way, progress)
    if k in ('saga', 'career'):
        title, n = (SAGA_MILESTONES if k == 'saga' else CAREER_MILESTONES)[way['item']]
        book = 'Fall Line' if k == 'saga' else 'One winter at Vento'
        return 'Finish “%s”%s in %s' % (title, ' at ' + MOUNTAINS[n][1] if n is not None else '', book)
    if k == 'atlas':
        text = 'Map %d chapters of the Winter Atlas' % need
        return text if progress is None or done else 'Map %d more %s of the Winter Atlas (%d of %d)' % (need - have, 'chapter' if need - have == 1 else 'chapters', have, need)
    where = 'anywhere' if way['on'] is None else 'on ' + _names(way['on']).replace(' and ', ' or ') + ' pistes'
    text = 'Win %d medals %s' % (need, where)
    return text if progress is None or done else 'Win %d more %s %s (%d of %d)' % (need - have, 'medal' if need - have == 1 else 'medals', where, have, need)


def how_earned(pass_id, progress):
    """Why the pass is due now ('' if it isn't): the first way met, in the order listed."""
    if pass_id == FREE: return 'Everyone has one'
    if _get(progress, 'won') is True: return 'Fall Line won'
    for w in BY_ID[pass_id]['ways']:
        if way_part(w, progress)[0]:
            k = w['kind']
            if k == 'saga': return 'Fall Line: ' + SAGA_MILESTONES[w['item']][0]
            if k == 'career': return 'One winter at Vento: ' + CAREER_MILESTONES[w['item']][0]
            if k == 'atlas': return 'Winter Atlas: %d chapters' % w['chapters']
            return '%d medals %s' % (w['count'], 'anywhere' if w['on'] is None else 'on ' + _names(w['on']))
    return ''


def fresh():
    return {'passes': [FREE], 'how': {FREE: how_earned(FREE, None)}, 'from210': '', 'saved': True}


def grant(state, pass_id, how):
    """Adds a pass (never removes one). True if it is new."""
    if pass_id not in BY_ID or pass_id in state['passes']: return False
    state['passes'] = [i for i in PASS_IDS if i in state['passes'] or i == pass_id]
    state['how'][pass_id] = how
    return True


def earn(state, progress):
    """Gives every pass the progress has earned. Returns the new ones: [{'id', 'name', 'how', 'opens'}]."""
    new = []
    for p in PASSES:
        how = how_earned(p['id'], progress)
        if how and grant(state, p['id'], how):
            new.append({'id': p['id'], 'name': p['name'], 'how': how, 'opens': opens_text(p['id'])})
    return new


def next_pass(state, progress):
    """The pass not yet held that is closest, and its best way: (pass id, way) or (None, None) when all are held."""
    best = (None, None, -1.0)
    for p in PASSES:
        if p['id'] in held(state): continue
        for w in p['ways']:
            _, have, need = way_part(w, progress)
            f = 1.0 if have >= need else have / need      # (have may be too big for a float)
            if f > best[2]: best = (p['id'], w, f)
    return best[0], best[1]


def next_text(state, progress):
    """One plain line about the next pass."""
    pid, way = next_pass(state, progress)
    if pid is None: return 'Every pass is yours. All nine mountains are open.'
    p = BY_ID[pid]
    return 'Next: the %s. %s %s.' % (p['name'], p['blurb'], way_text(way, progress))


def migrate(save):
    """The passes for a save (dict of localStorage key -> raw string), each time the game starts.
    The carry-over from 2.10 happens ONCE, for a save that has no pass card yet (PASSES_KEY missing, or so broken
    that load() can't read it): if 2.10 had Free ski open it gets every pass, so nobody loses a piste. A save
    that already has a card keeps it and only earns more from its progress: the 2.10 reasons (first lesson,
    "Open it now", any play) are written by the game after the move too, so reading them again would hand a
    new player everything. The caller must store the card migrate returns (save(state, storage)) before the
    next call; that card is what marks the save as moved."""
    raw = save.get(PASSES_KEY)
    state = load(raw)
    first = raw is None or not state['saved']
    if not state['saved']: state = fresh()
    why = why_open_210(save) if first else ''
    if why:
        state['from210'] = why
        for i in PASS_IDS: grant(state, i, 'Carried over from 2.10')
    earn(state, progress_from_save(save))
    return state


def to_json(state):
    return json.dumps({'passes': held(state), 'how': {i: state['how'].get(i, '') for i in held(state)},
                       'from210': state.get('from210', '')}, ensure_ascii=False, separators=(',', ':'))


def save(state, storage):
    """Writes the passes into `storage` (a dict of key -> string). Sets and returns state['saved']."""
    try: storage[PASSES_KEY] = to_json(state); state['saved'] = True
    except Exception: state['saved'] = False
    return state['saved']


def load(raw):
    """The passes from their JSON. None: a fresh card. Not an object with a 'passes' list: a fresh card with
    saved False. Otherwise every pass id in the list is kept; entries that aren't pass ids, and a 'how' or
    'from210' of the wrong type, are dropped one by one (a bad entry never costs the passes next to it)."""
    s = fresh()
    if raw is None: return s
    try: v = js_parse(raw)
    except (ValueError, TypeError): v = None
    if not isinstance(v, dict) or not isinstance(v.get('passes'), list):
        s['saved'] = False; return s
    how = v.get('how') if isinstance(v.get('how'), dict) else {}
    for i in v['passes']:
        if isinstance(i, str) and i in BY_ID: grant(s, i, how.get(i) if isinstance(how.get(i), str) else '')
    s['from210'] = v.get('from210') if isinstance(v.get('from210'), str) else ''
    return s


if __name__ == '__main__':                   # python3 -I vento_passes.py : checks on the design, no node
    every = [(n, r) for n, m in enumerate(MOUNTAINS) for r in range(len(m[3]))]
    assert len(MOUNTAINS) == 9 and len(every) == 63
    cover = {}
    for p in PASS_IDS:
        for x in opens(p): cover.setdefault(x, []).append(p)
        assert len(opens(p)) == PISTE_COUNT[p], (p, len(opens(p)))
    assert sorted(cover) == every and all(len(v) == 1 for v in cover.values())          # each piste: exactly one pass
    assert sum(PISTE_COUNT.values()) == 63
    atlas18 = [(n, r) for n in range(6) for r in range(3)]
    assert all(is_open(n, r, []) for n, r in atlas18) and all(is_open('vento', r, None) for r in range(7))
    assert len(open_pistes([])) == 22 and not mountain_open('cairn', []) and mountain_open('arolla', [])
    assert not is_open(9, 0, PASS_IDS) and not is_open(0, 7, PASS_IDS) and not is_open(-1, 0, PASS_IDS) and not is_open('x', 0, PASS_IDS)
    assert not is_open(True, 0, PASS_IDS) and not is_open(0, 1.0, PASS_IDS) and is_open('cairn', 0, 'north') and not is_open('cairn', 0, 'south')
    assert len(open_pistes(PASS_IDS)) == 63
    assert migrate({})['passes'] == ['valley']                                            # a brand-new player
    for k, v in ((LESSON_KEY, '1'), (OPEN_KEY, '1'), (ROAM_KEY, '1'), ('aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100', '61.2'),
                 (SAGA_KEY, '{"step":1,"at":"button"}'), ('aw2.nickname', '"Pip"'), (LIFT_PASS_KEY, '{"issued":0,"climbed":3,"rides":{}}')):
        s = migrate({k: v})
        assert s['passes'] == PASS_IDS and s['from210'], (k, s)                           # anyone 2.10 let into Free ski keeps it all
    assert migrate({SAGA_KEY: '{"step":0,"at":"box","stage":"brief","tiers":{}}'})['passes'] == ['valley']
    assert migrate({'aw2.room': 'null', 'aw2.nickname': '""', ROAM_LOG_KEY: '{"days":0}'})['passes'] == ['valley']
    st = fresh()
    assert earn(st, {'atlas': 5}) == [] and next_pass(st, {'atlas': 5}) == ('glacier', BY_ID['glacier']['ways'][1])
    assert 'Map 1 more chapter of the Winter Atlas (5 of 6)' in next_text(st, {'atlas': 5})
    got = earn(st, {'atlas': 6, 'medals': {'boreal': 3}, 'career': 9})
    assert [g['id'] for g in got] == ['glacier', 'forest', 'north']
    assert st['passes'] == ['valley', 'glacier', 'forest', 'north'], st
    assert st['how'] == {'valley': 'Everyone has one', 'glacier': 'Winter Atlas: 6 chapters', 'forest': 'One winter at Vento: Exchange', 'north': '3 medals on Boreal'}, st['how']
    assert earn(st, {'medals': {'vento': 5, 'cairn': 7}})[0]['id'] == 'south' and next_text(st, {}).startswith('Every pass is yours')
    assert earn(fresh(), {'won': True})[-1]['how'] == 'Fall Line won'
    assert [g['id'] for g in earn(fresh(), {'saga': SAGA.index('juniors') + 1})] == ['glacier', 'north']   # Twinning comes before Bib 41
    assert [g['id'] for g in earn(fresh(), {'saga': SAGA.index('juniors')})] == ['north']
    back = load(to_json(st)); back.pop('saved'); st.pop('saved')
    assert back == st and load('{"passes":["north","bogus"]}')['passes'] == ['valley', 'north']
    assert load('not json')['saved'] is False and load('[1]')['saved'] is False and load(None)['saved'] is True
    store = {}; assert save(st, store) and migrate(store)['passes'] == st['passes']        # a saved card is kept by migrate
    store = {}; save(migrate(store), store)                                               # a new player: Valley, card stored
    for k, x in ((SAGA_KEY, '{"step":1,"at":"button","stage":"brief","tier":"","pick":-1,"form":50,"points":0,"picks":{},"tiers":{"box":"ok"}}'),
                 (OPEN_KEY, '1'), (LESSON_KEY, '1'), ('aw2.nickname', '"Pip"')):
        store[k] = x; s = migrate(store); save(s, store)                                  # 2.10 reasons after the move earn nothing
        assert s['passes'] == ['valley'] and s['from210'] == '', (k, s)
    store[SAGA_KEY] = '{"step":18,"at":"school","stage":"brief","tier":"","pick":-1,"form":50,"points":0,"picks":{},"tiers":{}}'
    s = migrate(store); assert s['passes'] == ['valley', 'glacier', 'north'] and s['how']['glacier'] == 'Fall Line: Bib 41', s
    assert migrate({OPEN_KEY: '1', PASSES_KEY: 'garbage'})['passes'] == PASS_IDS                # an unreadable card counts as none
    assert load('{"passes":["north",["x"],{"a":1}],"how":null}')['passes'] == ['valley', 'north']   # bad entries are dropped one by one
    assert earn(fresh(), {'medals': [1, 2]}) == [] and earn(fresh(), [1]) == [] and len(earn(fresh(), {'atlas': 10 ** 400})) == 4
    assert next_pass(fresh(), {'medals': {'arolla': 10 ** 400}})[0] == 'glacier'                 # no OverflowError
    assert js_parse('[' * 100000 + ']' * 100000) and js_parse('1' + '0' * 5000) == math.inf and js_parse('{"a":[1,{"b":"\\u00e9"}]}') == {'a': [1.0, {'b': 'é'}]}
    for bad in ('', ' ', '01', '1.', '-', '[1,]', '{"a":1,}', '{a:1}', "'x'", 'NaN', '"\t"', '[1 2]', '{"a" 1}', 'nul', '"\\x"'):
        try: js_parse(bad); raise AssertionError(bad)
        except ValueError: pass
    assert to_number('\u0661') != to_number('\u0661') and to_number('\uff11') != to_number('\uff11') and to_number('0x' + 'f' * 300) == math.inf
    assert to_number([[[[2]]]]) == 2 and to_number([[1, 2], [3]]) != to_number([[1, 2], [3]])
    deep = [3]
    for _ in range(5000): deep = [deep]
    assert to_number(deep) == 3
    assert locked_text('cairn', 1) == 'The Corrie opens with the North Wind pass.'
    assert opens_text('glacier').startswith('Glacier pass: 8 pistes, 19.0 km. Arolla: Sérac')
    print('vento_passes self-check ok: %d pistes, %s, %d open on day one; %s' % (
        len(every), ' + '.join('%s %d' % (p, PISTE_COUNT[p]) for p in PASS_IDS), len(open_pistes([])), next_text(fresh(), {'atlas': 3})))
