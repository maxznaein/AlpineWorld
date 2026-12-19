"""Checks Tools/vento_boards.py against the original JavaScript (AlpineWorld 2.10 src/boards.js, boards-29.js, goals.js,
save.js) run in node. Every scenario runs on both sides with its own store (a Map with localStorage's methods in node,
a dict in Python), seeded alike; the results and the JSON text left in both stores are compared.
Run: python Tools/test_vento_boards.py   (needs node; see vento_jsref.py for where the JavaScript comes from)"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import json, math
from vento_jsref import run_js, same, rand, main, Skip, has_three
import vento_boards as v

HEAD = r"""
const B = await src('boards'), T = await src('trails'), D = await src('day'), G = await src('goals'), S = await src('save');
const mk = (pairs = []) => { const m = new Map(pairs);
  return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, x) => m.set(k, String(x)), removeItem: k => m.delete(k),
          key: i => [...m.keys()][i] ?? null, get length() { return m.size }, dump: () => [...m]} };
// vento_jsref reads node's output with splitlines(), which also splits at U+2028, U+2029 and U+0085, characters
// JSON.stringify leaves as they are: results holding them are sent as escaped JSON text (read back with unjson).
const safe = v => JSON.stringify(v).replace(/[\u2028\u2029\u0085]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const num = x => typeof x === 'string' && /^-?(Infinity|NaN)$/.test(x) ? Number(x) : x;
"""
SPECIAL = {'Infinity': math.inf, '-Infinity': -math.inf, 'NaN': math.nan}
num = lambda x: SPECIAL.get(x, x) if isinstance(x, str) else x
dump = lambda s: [[k, x] for k, x in s.items()]
unjson = json.loads

# ---- real courses, made by trails.js makeCourse and cut down to the fields boards.js reads ----
SPECS = [  # mountain, route, studio patch, mode, day ('' none), version (2 = 2.10 line, 1 = as 2.9 built it)
    (0, 0, {}, 'race', '', 2), (0, 0, {}, 'race', '', 1), (0, 1, {}, 'slalom', '', 2), (1, 2, {}, 'downhill', '1-2', 2),
    (2, 0, {}, 'park', '', 2), (2, 0, {}, 'park', '', 1), (3, 5, {}, 'race', '', 2), (0, 0, {'pitch': 120}, 'race', '', 2),
    (4, 4, {}, 'bumps', '4-0', 2), (5, 3, {}, 'glade', '', 1), (6, 1, {}, 'cross', '0-3', 1), (7, 6, {}, 'park', '', 2),
    (8, 2, {}, 'free', '', 2), (8, 4, {'jumps': 50}, 'park', '', 1), (1, 0, {}, 'race', '2-2', 1), (3, 3, {}, 'slalom', '', 2),
]
_courses = None


def courses():
    global _courses
    if _courses is None:
        _courses = run_js(HEAD + r"""
out(input.map(([n, r, patch, mode, day, version]) => { const c = T.makeCourse(n, r, patch, mode, D.parseDay(day), version);
  return {mountain: c.mountain, route: c.route, m: {id: c.m.id, name: c.m.name}, tuning: c.tuning, mode: c.mode, dayKey: c.dayKey,
          line: c.line, layout: c.layout ? {jumps: c.layout.jumps ?? null} : null, rolls: Array(c.rolls.length).fill(0), kicker: !!c.kicker} }))
""", SPECS)
        for c in _courses:
            if c['layout'] is not None and c['layout']['jumps'] is None: del c['layout']['jumps']
    return _courses


def check_text():
    """dateText, today, dayNote, heightText, valueText, cleanName, lineOf, keepGhosts, keys, constants, JSON text."""
    r = rand(7)
    names = [None, '', 'Ada', '  Ada   Lovelace  ', '<b>Bob</b> & "Al" `x` \\y', 'e\u0301toile', 'Zoë\u200d\u200b',
             'a\u0085b\u0007c\u00ad', '\ue000priv', '\ud800lone', '\U0001F600 grin \U0001F3C2', '日本語の名前です長い名前テストです',
             'abcdefghijklmnopqrstuvwxyz', '123456789012345 7', '1234567890123456 7', '\u2028x\u2029\u00a0y\u3000z\t\n', ' \ufeff ',
             12, 1.5, -0.0, 1e21, True, False, [1, None, 'a'], {'a': 1}, 'ﬁ ﬂ Å Ω', 'x' * 40, '\u00a0\u00a0lead']
    dates = ['2026-12-18', '2026-01-05', '2026-13-01', '2026-00-01', '0999-02-03', '2026-12-18x', '2026-1-18', '', None,
             'abcd-ef-gh', '2026-12-18\n', '٢٠٢٦-١٢-١٨', '2000-02-29', '2026-12-31']
    notes = ['', None, '0-0', '4-4n', '1-2', '5-0', '1-2nn', 'n', '3-1 n', '2-3N', '0-4n', '4-0']
    heights = [.25, .35, .05, 1.45, 2.675, 0, -.04, 199.95, 12.345, .15, 1e21, 3.0000000000000004, 1.005, 'Infinity', 'NaN', -1.25] + \
              [r() * 30 for _ in range(60)] + [round(r() * 1000) / 100 + .005 for _ in range(40)]
    values = [.4, -.4, -.5, .5, 1234.5, 2.5, -2.5, 999999.5, 1e21, 1e23, 123456789.49, 'Infinity', 'NaN', 0, -1234567.5] + [r() * 1e6 for _ in range(40)]
    stamps = [0, 1766102400000, 1766145599999, 1766145600000, 951782400000, -86400000 * 400, 1e12, 4102444800000] + [int(r() * 4e12) for _ in range(40)]
    # new Date(ms) keeps whole milliseconds, cut toward zero (TimeClip): half a millisecond before this time zone's
    # 31 Dec 1969 is still the 31st. Not finite, or past 8.64e15 ms: an Invalid Date, 'NaN-NaN-NaN'.
    import datetime as dt
    eve = dt.datetime(1969, 12, 31).timestamp() * 1000
    stamps += [eve - .5, eve + .5, eve - 1, -.5, .999, -1.5, 1766145599999.9, 'NaN', 'Infinity', '-Infinity', 8.640000000000002e15, -8.640000000000002e15]
    lines = [{'line': 2}, {'line': 0}, {'line': -3}, {'line': 2.5, 'layout': 1}, {'layout': {}}, {'layout': 0}, None, {}, {'line': '2'},
             {'line': 7.0}, {'layout': ''}, {'layout': []}]
    keys = ['aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100', 'a.l2', 'b.l10', 'c.l', 'd.l0', 'e.l2x', 'f.L2']
    ghosts = []
    for i in range(40):
        lst = [keys[int(r() * len(keys))] + str(int(r() * 3)) if r() < .3 else 'g%d.l%d' % (int(r() * 30), 1 + int(r() * 2)) for _ in range(int(r() * 30))]
        if r() < .2: lst += [5, None]
        key = lst[int(r() * len(lst))] if lst and r() < .4 else 'k%d.l%d' % (i, 1 + int(r() * 2))
        ghosts.append([lst, key, int(r() * 14)])
    tricky = [1e21, 1e-7, 123e-20, .1 + .2, 5e-324, 1.7976931348623157e308, -0.0, 100.0, 1e20, 123456.789e3, 2 ** 53,
              {'10': 1, 'a': 2, '2': 3, '-1': 4, '01': 5, '4294967295': 6, '4294967294': 7}, '\u2028\ud800\x00\x1f\x7f é"\\/',
              [None, True, False, {}, []], {'v': 61.0, 'n': 'Ada', 'k': True}]
    data = dict(names=names, dates=dates, notes=notes, heights=heights, values=values, stamps=stamps, lines=lines, ghosts=ghosts,
                tricky=tricky, texts=[v.dumps(x) for x in tricky], tops=[[n, r_, m, b] for n in range(9) for r_ in (0, 6) for m in ('race', 'park') for b in (False, True, 0, 1)] +
                # unary + on what is not a boolean: arrays go through ToPrimitive (+[] is 0, +[1] and +['1'] are 1)
                [[0, 0, 'race', b] for b in ([], [1], ['1'], [' 2 '], [1, 2], [[0]], [[[3]]], [None], ['x'], [True], {}, None, '', ' 1 ', '0x1f', 'a')])
    js = unjson(run_js(HEAD + r"""
const I = input;
out(safe({names: I.names.map(x => B.cleanName(x)), dates: I.dates.map(x => B.dateText(x)), notes: I.notes.map(x => B.dayNote(x)),
     heights: I.heights.map(x => B.heightText(num(x))), values: I.values.map(x => [B.valueText('park', num(x)), B.valueText('race', num(x), v => 't' + v)]),
     today: I.stamps.map(t => B.today(new Date(num(t)))), lines: I.lines.map(c => B.lineOf(c)),
     ghosts: I.ghosts.map(([l, k, most]) => [B.keepGhosts(l, k), B.keepGhosts(l, k, most)]),
     stringify: I.tricky.map(x => JSON.stringify(x)), restringify: I.texts.map(t => JSON.stringify(JSON.parse(t))),
     tops: I.tops.map(([n, r, m, b]) => [B.topKey(n, r, m, b), B.jumpKey(T.mountains[n].id, b)]),
     consts: [B.nameKey, B.nameMax, B.refKey, B.refMost, B.leastJump, B.earlierLine, B.lineNow(), G.medalNames]}))
""", data))
    py = dict(names=[v.clean_name(x) for x in names], dates=[v.date_text(x) for x in dates], notes=[v.day_note(x) for x in notes],
              heights=[v.height_text(num(x)) for x in heights], values=[[v.value_text('park', num(x)), v.value_text('race', num(x), lambda t: 't' + v._js_str(t))] for x in values],
              today=[v.today(num(t)) for t in stamps], lines=[v.line_of(c) for c in lines],
              ghosts=[[v.keep_ghosts(l, k), v.keep_ghosts(l, k, most)] for l, k, most in ghosts],
              stringify=data['texts'], restringify=data['texts'],
              tops=[[v.top_key(n, r_, m, b), v.jump_key(v.MOUNTAINS[n]['id'], b)] for n, r_, m, b in data['tops']],
              consts=[v.NAME_KEY, v.NAME_MAX, v.REF_KEY, v.REF_MOST, v.LEAST_JUMP, v.EARLIER_LINE, v.line_now(), v.MEDAL_NAMES])
    same(js, py)
    assert py['today'][-12:-9] == ['1969-12-31', '1969-12-31', '1969-12-30'] and py['today'][-5:] == ['NaN-NaN-NaN'] * 5, py['today'][-12:]
    for t in js['stringify']: assert v.dumps(v.loads(t)) == t, t                 # Python reads JS's text and writes it back unchanged
    try: v.value_text('race', 5)                                                  # no elapsed: JS throws a TypeError too
    except TypeError: pass
    else: raise AssertionError('value_text(race) without elapsed should fail')


def check_names():
    """nameOf, setName, askName, who, nameHint, summary over stores holding all sorts of saved names."""
    raws = [None, '"Ada"', '"  <i>Bo</i>  "', '""', 'null', '42', '{"n":"x"}', 'not json', '"\\u0000\\u2028Cy\\ud800"', '["a"]', '"' + 'z' * 30 + '"', 'NaN']
    nicks = [None, '"nick"', '""', '5', '"  <Nick>  name that is far too long "', '[1,2]', '{}', 'bad', 'true']
    sets = ['Ada', '', None, '  Zoë  & co ', 12.5, '<script>', 'x' * 30, '\u3000', True]
    scen = []
    r = rand(11)
    for i in range(60):
        seed = []
        a, b = raws[int(r() * len(raws))], nicks[int(r() * len(nicks))]
        if a is not None: seed.append(['aw2.name', a])
        if b is not None: seed.append(['aw2.nickname', b])
        if r() < .3: seed.append(['aw2.jumps.vento.0', '[{"h":%s,"r":0,"t":"2026-01-01"}]' % round(r() * 9, 3)])
        scen.append([seed, sets[int(r() * len(sets))], [None, {}, {'n': 'Eve'}, {'n': ''}, {'n': 0}, {'n': 7}][int(r() * 6)]])
    js = run_js(HEAD + r"""
out(input.map(([seed, name, entry]) => { const s = mk(seed);
  const look = () => [B.nameOf(s), B.askName(s), B.nameHint(s), B.who(entry, s), B.who(null, s), B.summary(s), B.summary(s, true)];
  const before = look(), ok = B.setName(name, s);
  return [before, ok, look(), s.dump()] }))
""", scen)
    py = []
    for seed, name, entry in scen:
        s = dict(seed)
        look = lambda: [v.name_of(s), v.ask_name(s), v.name_hint(s), v.who(entry, s), v.who(None, s), v.summary(s), v.summary(s, True)]
        before = look(); ok = v.set_name(name, s)
        py.append([before, ok, look(), dump(s)])
    same(js, py)


def _players():
    return [{'board': b, 'prefs': {'assist': a, 'trickassist': t}} for b in (False, True) for a in (False, True) for t in (False, True)]


def check_keys_and_best_of():
    """save.js recordKey, parseBest over every key it writes and many it never would, bestOf over random bests."""
    cs = courses()
    bad = ['aw2.best.', 'aw2.best.vento', 'aw2.best.nowhere.0.race.0.0.19.100.100.100.100.100.100', 'aw2.best.vento.7.race.0.0.19.100.100.100.100.100.100',
           'aw2.best.vento.-1.race.0.0.19.100.100.100.100.100.100', 'aw2.best.vento..race.0.0.19.100.100.100.100.100.100',
           'aw2.best.vento. 0x2 .race.0.0.19.100.100.100.100.100.100', 'aw2.best.vento.1e0.race.1.1.19.100.100.100.100.100.100',
           'aw2.best.vento.0.walk.0.0.19.100.100.100.100.100.100', 'aw2.best.vento.0.race.2.0.19.100.100.100.100.100.100',
           'aw2.best.vento.0.race.0.0.19.100.100.100.100.100', 'aw2.best.vento.0.race.0.0.19.100.100.x.100.100.100',
           'aw2.best.vento.0.race.0.0.19.100.100.Infinity.100.100.100', 'aw2.best.vento.0.race.0.0.19.100.100.-Infinity.100.100.100',
           'aw2.best.vento.0.race.0.0.19.100.100..100.100.100', 'aw2.best.vento.0.race.0.0.20.100.100.100.100.100.100',
           'aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100.day1-2', 'aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100.dayx.l3',
           'aw2.best.vento.0.park.0.0.19.100.100.100.100.100.100.trick', 'aw2.best.vento.0.park.0.0.19.100.100.100.100.100.100.trick.l2',
           'aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100.trick.l2', 'aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100.l2.x',
           'aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100.l02', 'aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100.l',
           'aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100.L2', 'aw2.best.condor.6.free.1.1.14.0x64.1e2.100.100.100.100',
           'aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100.trick.day1-2', 'aw2.best.vento.0.park.1.1.19.100.100.100.100.100.100.day3-4n.trick.l9',
           'aw2.best.vento.0.toString.0.0.19.100.100.100.100.100.100', 'aw2.best.vento.0.race.0.0.19.100.100.100.100.100.100.l1',
           'aw2.top.vento.0.race.0', 'best.vento.0.race.0.0.19.100.100.100.100.100.100', 5, None]
    modes = ['race', 'park', 'slalom', 'free']
    r = rand(23)
    bests, cases = {}, []
    for ci, c in enumerate(cs):
        for mode in modes:
            for p in _players():
                key = v.record_key(c, mode, p)
                if r() < .25: bests[key] = [61.25, 0, -3, '7', 1500, r() * 100][int(r() * 6)]
                if v.line_of(c) > 1:
                    old = v.record_key(dict(c, line=1), mode, p)
                    if r() < .25: bests[old] = [44.5, 0, 2200, r() * 100][int(r() * 4)]
                cases.append([ci, mode, p])
    js = run_js(HEAD + r"""
const {cs, cases, bad, bests} = input, get = k => bests[k] ?? null;
const keys = cases.map(([ci, mode, p]) => 'aw2.' + S.recordKey(cs[ci], mode, p));
out({keys, parsed: [...keys, ...bad].map(k => B.parseBest(k)), best: cases.map(([ci, mode, p]) => B.bestOf(cs[ci], mode, p, k => get('aw2.' + k)))})
""", dict(cs=cs, cases=cases, bad=bad, bests=bests))
    keys = [v.record_key(cs[ci], mode, p) for ci, mode, p in cases]
    py = {'keys': keys, 'parsed': [v.parse_best(k) for k in keys + bad],
          'best': [v.best_of(cs[ci], mode, p, lambda k: bests.get(k)) for ci, mode, p in cases]}
    same(js, py)
    assert sum(1 for b in py['best'] if b['v']) > 50 and sum(1 for b in py['best'] if b['earlier']) > 10 and any(b.get('trick') for b in py['best'])


def _board_ops(seed, count, cs):
    """A random afternoon: runs on several pistes, name changes, old bests and junk in the store, board reads."""
    r = rand(seed)
    pick = lambda lst: lst[int(r() * len(lst))]
    stock = [i for i, c in enumerate(cs) if v._stock_of(c['mountain'], c['tuning'])]
    dates = ['2026-12-0%d' % d for d in range(1, 10)] + ['', '2025-01-01']
    names = ['Ada', 'Bo', '  <Cy>  ', '', None, 'Zoë Ünal-Długosz the great']
    ops = []
    for i in range(count):
        k = r()
        ci = pick(stock) if r() < .93 else pick(range(len(cs)))
        c = cs[ci]
        mode = c['mode'] if r() < .9 else pick(['race', 'park', 'slalom'])
        if k < .62:
            park = mode == 'park'
            value = round(500 + r() * 3000) if park else round(40 + r() * 30, int(r() * 4))
            if r() < .25: value = pick([60.0, 61.25, 1500, 2000, 58.5])          # ties
            if r() < .04: value = pick([0, -5, 'Infinity', 'NaN'])
            op = dict(k='run', c=ci, mode=mode, board=r() < .4, assist=r() < .3, trick=r() < .3, value=value, date=pick(dates))
            if r() < .7: op['medal'] = pick([-1, 0, 1, 2, 1.5])
            if r() < .5: op['name'] = pick(names)
            ops.append(op)
        elif k < .7: ops.append(dict(k='name', v=pick(names)))
        elif k < .8:
            ops.append(dict(k='best', c=ci, mode=mode, player=pick(_players()), raw=pick(['61.25', '1500', '0', '"7"', 'x', str(round(40 + r() * 30, 3)), '2000'])))
        elif k < .84:
            ops.append(dict(k='raw', key=v.top_key(c['mountain'], c['route'], mode, r() < .5), raw=pick([
                '[{"v":59,"n":"<b>Old</b>","t":"2026-11-30","l":2.0,"m":1.5,"k":"yes","a":1},3,null,{"v":-1},{"v":"7"},[1],{"v":45.5,"l":0,"d":7,"k":true}]',
                'not json', '{}', '[]', '[{"v":1e400}]', '[{"v":62.5,"t":5,"n":7,"m":2,"l":1}]'])))
        else:
            op = dict(k='board', n=c['mountain'], route=c['route'], mode=mode, board=pick([False, True, 0, 1]))
            if r() < .5: op['line'] = pick([1, 2, 3])
            ops.append(op)
    return ops


def _run_board_ops_py(s, ops, cs):
    res = []
    for op in ops:
        if op['k'] == 'run':
            kw = dict(assist=op['assist'], trick=op['trick'], value=num(op['value']), date=op['date'])
            if 'medal' in op: kw['medal'] = op['medal']
            if 'name' in op: kw['name'] = op['name']
            res.append(v.add_run(s, cs[op['c']], op['mode'], op['board'], **kw))
        elif op['k'] == 'name': res.append(v.set_name(op['v'], s))
        elif op['k'] == 'best':
            key = v.record_key(cs[op['c']], op['mode'], op['player'])
            s[key] = op['raw']; res.append(key)
        elif op['k'] == 'raw': s[op['key']] = op['raw']; res.append(None)
        else: res.append(v.board(s, {'n': op['n'], 'route': op['route'], 'mode': op['mode'], 'board': op['board']}, op.get('line')))
    return res


BOARD_JS = r"""
const {cs, runs} = input;
out(runs.map(({seed, ops}) => { const s = mk(seed), res = [];
  for (const op of ops) {
    if (op.k === 'run') { const arg = {c: cs[op.c], mode: op.mode, board: op.board, assist: op.assist, trick: op.trick, value: num(op.value), date: op.date};
      if ('medal' in op) arg.medal = op.medal; if ('name' in op) arg.name = op.name; res.push(B.addRun(s, arg)) }
    else if (op.k === 'name') res.push(B.setName(op.v, s));
    else if (op.k === 'best') { const key = 'aw2.' + S.recordKey(cs[op.c], op.mode, op.player); s.setItem(key, op.raw); res.push(key) }
    else if (op.k === 'raw') { s.setItem(op.key, op.raw); res.push(null) }
    else res.push(B.board(s, {n: op.n, route: op.route, mode: op.mode, board: op.board}, 'line' in op ? op.line : undefined));
  }
  const again = s.dump().map(([k, t]) => { try { return JSON.stringify(JSON.parse(t)) } catch { return null } });
  return {res, store: s.dump(), again} }))
"""


def check_boards():
    """addRun and board through many runs, names, old bests and junk: every place and board read, and the stores."""
    cs = courses()
    runs = [dict(seed=[], ops=_board_ops(101, 500, cs)), dict(seed=[['aw2.name', '"Max"']], ops=_board_ops(202, 300, cs)),
            dict(seed=[['aw2.nickname', '"nick"'], ['aw2.top.vento.0.race.0', '[{"v":58,"n":"Seed","t":"2026-01-01","a":false,"l":1,"d":"","m":0}]']],
                 ops=_board_ops(303, 300, cs))]
    js = run_js(HEAD + BOARD_JS, dict(cs=cs, runs=runs))
    py = []
    for run in runs:
        s = dict(run['seed'])
        res = _run_board_ops_py(s, run['ops'], cs)
        py.append({'res': res, 'store': dump(s), 'again': [_again(t) for t in s.values()]})
    same(js, py)
    places = [x for run in py for x in run['res'] if isinstance(x, int) and not isinstance(x, bool)]
    assert sum(1 for p in places if p) > 300 and 0 in places and max(places) == 10, (len(places), max(places))
    assert sum(1 for run in py for x in run['again'] if x is None) > 0


def _again(text):
    """JSON.stringify(JSON.parse(text)), or None where JSON.parse throws."""
    try: return v.dumps(v.loads(text))
    except ValueError: return None


def check_jumps():
    """jumpRun.land through many runs on every mountain and both sports, then jumps, highest and summary."""
    cs = courses()
    r = rand(5)
    peaks = [1.005, 2.675, .495, .5, .494999, 250, 199.996, 1e-9, -3, 'NaN', 'Infinity', None]
    runs = []
    for i in range(70):
        ci = int(r() * len(cs))
        c = cs[ci]
        lands = []
        for _ in range(int(r() * 12)):
            p = r() * 6 if r() < .8 else peaks[int(r() * len(peaks))]
            lands.append([p, r() < .1, r() < .05])
        run = dict(c=ci, board=r() < .4, id='id%d' % (i % 50), date='2026-12-%02d' % (1 + int(r() * 28)), lands=lands)
        if r() < .3: run['mode'] = ['race', 'park', 'free', 'walk'][int(r() * 4)]
        if r() < .5: run['name'] = ['Ada', '', None, ' <Bo> '][int(r() * 4)]
        if r() < .1: run['setName'] = ['Cy', ''][int(r() * 2)]
        runs.append(run)
    seed = [['aw2.jumps.arolla.1', '[{"h":3.5,"n":"<x>","t":"2026-01-02","r":2,"o":"park","l":2,"k":"old"},{"h":250,"r":0},{"h":2,"r":7},{"h":2.5,"r":1.0,"o":"walk","l":1.5,"k":3},5]'],
            ['aw2.jumps.vento.0', 'garbage']]
    js = run_js(HEAD + r"""
const {cs, runs, seed} = input, s = mk(seed), res = [];
for (const run of runs) {
  if ('setName' in run) B.setName(run.setName, s);
  const arg = {c: {...cs[run.c], m: T.mountains[cs[run.c].mountain]}, board: run.board, id: run.id, date: run.date};
  if ('mode' in run) arg.mode = run.mode; if ('name' in run) arg.name = run.name;
  const j = B.jumpRun(s, arg), steps = [{...j}];
  for (const [p, fall, nor] of run.lands) steps.push([j.land(nor ? null : {peak: num(p)}, fall ? {landing: 'fall'} : {landing: 'clean'}), {...j}]);
  res.push(steps);
}
const boards = [];
for (const b of [false, true]) { for (const n of [null, 0, 1, 2, 3, 4, 5, 6, 7, 8]) boards.push([B.jumps(s, {n, board: b}), B.highest(s, n, b)]); boards.push(B.summary(s, b)) }
// Arguments left out: board undefined reads the '.NaN' board, n undefined every mountain.
s.setItem('aw2.jumps.vento.NaN', '[{"h":4.5,"r":1,"t":"2026-12-01"}]'); s.setItem('aw2.jumps.arolla.NaN', '[{"h":5.5,"r":0}]');
boards.push([B.jumps(s, {n: 0}), B.jumps(s, {}), B.jumps(s, {n: undefined, board: undefined}), B.highest(s), B.highest(s, 0), B.highest(s, 1, 0), B.summary(s)]);
out({res, boards, store: s.dump()})
""", dict(cs=cs, runs=runs, seed=seed))
    s, res = dict(seed), []
    for run in runs:
        if 'setName' in run: v.set_name(run['setName'], s)
        c = dict(cs[run['c']], m=v.MOUNTAINS[cs[run['c']]['mountain']])
        kw = {k: run[k] for k in ('mode', 'name') if k in run}
        j = v.jump_run(s, c, run['board'], id=run['id'], date=run['date'], **kw)
        steps = [dict(j)]
        for p, fall, nor in run['lands']:
            steps.append([j.land(None if nor else {'peak': num(p)}, {'landing': 'fall' if fall else 'clean'}), dict(j)])
        res.append(steps)
    boards = []
    for b in (False, True):
        for n in (None, 0, 1, 2, 3, 4, 5, 6, 7, 8): boards.append([v.jumps(s, n, b), v.highest(s, n, b)])
        boards.append(v.summary(s, b))
    s['aw2.jumps.vento.NaN'] = '[{"h":4.5,"r":1,"t":"2026-12-01"}]'; s['aw2.jumps.arolla.NaN'] = '[{"h":5.5,"r":0}]'
    boards.append([v.jumps(s, 0), v.jumps(s), v.jumps(s, v.UNDEFINED, v.UNDEFINED), v.highest(s), v.highest(s, 0), v.highest(s, 1, 0), v.summary(s)])
    same(js, {'res': res, 'boards': boards, 'store': dump(s)})
    assert boards[-1][0] and boards[-1][0][0]['h'] == 4.5 and boards[-1][3] == 5.5
    said = [step[0] for steps in res for step in steps[1:]]
    assert sum(1 for x in said if x.startswith('New')) > 3 and sum(1 for x in said if x.startswith('Highest jump on')) > 3


def check_medals():
    """keptMedal, keptKnown, keptSoon, medalKnown, medalSoon: frozen 2.9 references on every stock piste, kept and
    ridden references for studio pistes and snow reports (aw2.ref29), and only the newest 400 kept."""
    r = rand(31)
    pick = lambda lst: lst[int(r() * len(lst))]
    base = lambda n: dict(powder=v.MOUNTAINS[n]['snow'], trees=100, pitch=100, bends=100, jumps=100, moguls=100, gates=100)

    def course(n, route, mode, tuning=None, day='', **k):
        return dict(mountain=n, route=route, m={'id': v.MOUNTAINS[n]['id'], 'name': v.MOUNTAINS[n]['name']},
                    tuning=tuning or base(n), mode=mode, dayKey=day, line=1, **k)
    cases = []          # [course, board, value, now (None: the default), mi (not None: no `mountain`, `m` is that real mountain)]
    for n in range(9):
        for route in range(7):
            for mode in v.MODES29 + ['park', 'free', 'bogus']:
                for board in (False, True):
                    if r() < .55: continue
                    c = course(n, route, mode, rolls=[0] * int(r() * 12), kicker=r() < .5, layout=pick([None, {'jumps': 9}, {}]))
                    if mode == 'park':
                        j = v.JUMPS29[c['m']['id']][route] if route < 5 else 7
                        value, now = pick([j * 330, j * 330 - 1, j * 200, j * 100, j * 99, 0, -10, j * 400]), pick([None, None, 0, 1, 2, -1])
                    else:
                        p = v.PAR29[c['m']['id']][route][2 * v.MODES29.index(mode) + board] if mode in v.MODES29 and route < 5 else 60
                        value = pick([p * .965, p * .9651, p * 1.05, p * 1.18, p * 1.19, p * .5, 0, -1])
                        now = pick([0, 1, 2, -1]) if mode != 'free' else pick([None, 1])
                    cases.append([c, board, value, now, None])
    for n in (0, 4, 8):                            # `m` is the mountain itself (no `mountain`): found by identity
        c = course(n, 1, 'race'); del c['mountain']; cases.append([c, n == 4, 50, -1, n])
    c = course(0, 1, 'race'); del c['mountain']; cases.append([c, False, 50, 2, None])   # a copied `m`: not one of the mountains
    cases += [[dict(course(0, 1, 'race'), mountain=9), False, 50, -1, None], [dict(course(0, 1, 'race'), mountain=-1), False, 50, 1, None]]
    # Studio pistes and snow reports: their references are kept under aw2.ref29 (seeded here) or ridden (`rides`).
    studio = [(0, 0, 'race', dict(base(0), pitch=120), ''), (0, 0, 'race', base(0), '1-2'), (1, 2, 'slalom', base(1), '3-4n'),
              (3, 1, 'downhill', dict(base(3), powder=30), ''), (5, 4, 'bumps', dict(base(5), moguls=150), '0-0'), (8, 3, 'glade', base(8), '2-1'),
              (2, 0, 'park', dict(base(2), jumps=60), ''), (7, 1, 'park', base(7), '4-2'), (4, 5, 'race', dict(base(4), pitch=80), ''),
              (6, 2, 'free', dict(base(6), pitch=110), ''), (6, 2, 'cross', dict(base(6), bends=130), '1-1'), (3, 0, 'park', base(3), '1-1n')]
    rides = [(0, 0, 'race', dict(base(0), pitch=120), '', False), (1, 2, 'slalom', base(1), '3-4n', True),
             (2, 0, 'park', dict(base(2), jumps=60), '', False), (7, 1, 'park', base(7), '4-2', True), (3, 0, 'park', base(3), '1-1n', False)]
    seeded = []
    for n, route, mode, tuning, day in studio:
        for board in (False, True):
            c = course(n, route, mode, tuning=tuning, day=day)
            ref = v._ref29(c, board)
            if isinstance(ref, dict) and not ref['park'] and (n, route, mode, tuning, day, board) not in [x for x in rides]:
                seeded.append([ref['key'], round(50 + r() * 60, 3) if r() < .9 else 0])
            for _ in range(3): cases.append([c, board, pick([40, 55, 60, 70, 2000, 4000]), pick([-1, 0, 2]), None])
    # The ridden references, ridden once more in node for the Python side (goals.js par on trails.js line 1).
    olds = run_js(HEAD + r"""
out(input.map(([n, route, mode, tuning, day, board]) => { const old = T.makeCourse(n, route, tuning, mode, D.parseDay(day), 1);
  return {rolls: old.rolls.length, kicker: !!old.kicker, par: mode === 'park' ? null : G.par(old, board)} }))
""", [[n, route, mode, tuning, day[:3], board] for n, route, mode, tuning, day, board in rides])
    table = {}
    for (n, route, mode, tuning, day, board), o in zip(rides, olds):
        old = table.setdefault((n, route, mode, tuple(tuning.values()), day[:3]), {'rolls': [0] * o['rolls'], 'kicker': o['kicker'], 'par': {}})
        old['par'][board] = o['par']
    make_old = lambda n, route, tuning, mode, day: table[(n, route, mode, tuple(tuning.values()), day)]
    par = lambda old, board: old['par'][board]
    soons = [[course(n, route, mode, tuning=tuning, day=day), board] for n, route, mode, tuning, day, board in rides]
    full = dict([[str(i), i] for i in range(5)] + [['k%03d' % i, i] for i in range(396)] + seeded)   # 401 + seeded; integer-like keys first
    stores = [[[v.REF_KEY, v.dumps(full)], ['aw2.name', '"x"']], [[v.REF_KEY, v.dumps(dict(seeded))]], [[v.REF_KEY, '[1,2]']], []]
    js = run_js(HEAD + r"""
const {cases, stores, soons} = input, res = [], st = [];
for (const seed of stores) {
  const s = mk(seed), one = [];
  for (const [c, b] of soons) one.push([B.keptKnown(c, b, s), B.medalKnown(c, b, true, s), B.medalKnown(c, b, false, s),
                                       await B.keptSoon(c, b, () => true, s) ?? 'resolved', B.keptKnown(c, b, s)]);
  for (const [c0, b, value, now, mi] of cases) { const c = mi === null ? c0 : {...c0, m: T.mountains[mi]};
    one.push([B.keptKnown(c, b, s), B.keptMedal(c, b, value, now === null ? undefined : now, s), B.keptKnown(c, b, s),
              B.medalKnown(c, b, false, s), B.medalKnown(c, b, true, s)]) }
  one.push(await B.medalSoon(soons[2][0], soons[2][1], true, () => true, s));
  res.push(one); st.push(s.dump());
}
out({res, st})
""", dict(cases=cases, stores=stores, soons=soons))
    v.BEFORE.clear()            # boards.js `before` lives as long as the page; here, as long as this check
    res, st = [], []
    for seed in stores:
        s, one = dict(seed), []
        for c, b in soons:
            one.append([v.kept_known(c, b, s, make_old), v.medal_known(c, b, True, s, make_old=make_old), v.medal_known(c, b, False, s, make_old=make_old),
                        v.kept_soon(c, b, lambda: True, s, par=par, make_old=make_old) or 'resolved', v.kept_known(c, b, s, make_old)])
        for c0, b, value, now, mi in cases:
            c = c0 if mi is None else dict(c0, m=v.MOUNTAINS[mi])
            kw = {} if now is None else {'now': now}
            one.append([v.kept_known(c, b, s, make_old), v.kept_medal(c, b, value, s=s, par=par, make_old=make_old, **kw), v.kept_known(c, b, s, make_old),
                        v.medal_known(c, b, False, s, make_old=make_old), v.medal_known(c, b, True, s, make_old=make_old)])
        one.append(v.medal_soon(soons[2][0], soons[2][1], True, lambda: True, s, par=par, make_old=make_old))
        res.append(one); st.append(dump(s))
    same(js, {'res': res, 'st': st})
    kept = [x[1] for one in res for x in one[len(soons):-1]]
    assert kept.count(0) > 30 and kept.count(1) > 10 and kept.count(2) > 10 and kept.count(-1) > 30, [kept.count(i) for i in (-1, 0, 1, 2)]
    first = v.loads(dict(st[0])[v.REF_KEY])
    assert len(first) == v.REF_MOST and '0' not in first and 'k000' not in first and all(k in first for k, _ in seeded), len(first)
    assert [x[0] for x in res[0][:len(soons)]] == [False, False, True, True, True] and [x[-1] for x in res[0][:len(soons)]] == [True] * 5


def _cut_js():
    """node: a makeCourse course cut to the fields read here, with its seed and its reference rides (goals.js ride,
    uncached) on skis and on a board, for the Python par below."""
    return r"""
const cut = (c, rides) => ({mountain: c.mountain, route: c.route, m: {id: c.m.id, name: c.m.name}, tuning: c.tuning, mode: c.mode,
  dayKey: c.dayKey, line: c.line, seed: c.seed, layout: c.layout ? {jumps: c.layout.jumps ?? null} : null,
  rolls: Array(c.rolls.length).fill(0), kicker: !!c.kicker,
  ride: rides && c.mode !== 'free' && c.mode !== 'park' ? [false, true].map(b => { const g = G.ride(c, b); g.run(); return g.done() }) : [null, null]});
"""


def _goals_par():
    """goals.js par and targetsKnown as goals.js keeps them: one cache keyed by [seed, mode, board, tuning values,
    dayKey]; a miss "rides" the course, i.e. takes the uncached ride node made for it."""
    cache = {}
    key = lambda c, b: v._join([c['seed'], c['mode'], v._plus(b), *c['tuning'].values(), c['dayKey'] if c.get('dayKey') else ''])

    def par(c, b):
        k = key(c, b)
        if k not in cache: cache[k] = c['ride'][1 if b else 0]
        return cache[k]
    return par, lambda c, b: key(c, b) in cache


def _fix_layout(c):
    if c['layout'] is not None and c['layout']['jumps'] is None: del c['layout']['jumps']
    return c


def check_ref29_seed():
    """keptMedal on a studio piste / snow report rides the 2.9 piste under its own seed ('line1.' + seed): goals.js
    par caches by seed, and line 1 and line 2 share one, so today's par (ridden first here) must not be taken for
    2.9's. The Python par below caches exactly as goals.js does."""
    specs = [(0, 0, {'pitch': 120}, 'race', '', b) for b in (False, True)] + [(1, 2, {}, 'slalom', '3-4', False), (1, 2, {}, 'slalom', '3-4', True),
             (3, 1, {'powder': 30}, 'downhill', '', False), (5, 4, {'moguls': 150}, 'bumps', '0-0', True)]
    js = run_js(HEAD + _cut_js() + r"""
out(input.map(([n, route, patch, mode, day, board]) => {
  const l2 = T.makeCourse(n, route, patch, mode, D.parseDay(day)), l1 = T.makeCourse(n, route, patch, mode, D.parseDay(day.replace(/n$/, '')), 1);
  const s = mk(), now = G.par(l2, board);            // today's piste first: goals.js's cache now holds it
  const p = cut(l1, true).ride[+board], values = [.96, .99, 1, 1.04, 1.1, 1.17, 1.2].flatMap(k => [p * k, now * k]);
  return {l1: cut(l1, true), l2: cut(l2, true), now, values, kept: values.map(x => B.keptMedal(l2, board, x, -1, s)),
          known: [B.keptKnown(l2, board, s), G.targetsKnown(l2, board)], store: s.dump()} }))
""", specs)
    v.BEFORE.clear()
    py, differs = [], 0
    for (n, route, patch, mode, day, board), o in zip(specs, js):
        l1, l2 = _fix_layout(o['l1']), _fix_layout(o['l2'])
        assert l1['seed'] == l2['seed'] and l1['ride'][board] != l2['ride'][board], (l1['seed'], l1['ride'], l2['ride'])
        par, known = _goals_par()
        s, asked = {}, []

        def make_old(*a):
            asked.append(a); return l1
        now = par(l2, board)
        kept = [v.kept_medal(l2, board, x, now=-1, s=s, par=par, make_old=make_old) for x in o['values']]
        assert asked[0] == (n, route, l2['tuning'], mode, day.rstrip('n')) and 'line1.' not in str(l1['seed']), asked   # make_old's course untouched
        collide = [v._find(v._timed29(now), lambda g: x <= g) for x in o['values']]     # what today's par would give
        differs += sum(1 for a, b in zip(kept, collide) if a != b)
        py.append({'l1': l1, 'l2': l2, 'now': now, 'values': o['values'], 'kept': kept, 'known': [v.kept_known(l2, board, s), known(l2, board)],
                   'store': dump(s)})
    same(js, py)
    assert differs > 10, differs


def check_goals_and_dates():
    """goals.js targets, medal, targetsKnown on the timed (par) path as well, keptMedal with its default `now`,
    medalKnown, on real courses with a goals.js-style par cache; today() from dates and datetimes and through
    addRun / jumpRun's clock; lineNow with a makeCourse."""
    import datetime as dt
    olds = [i for i, (n, r_, patch, mode, day, ver) in enumerate(SPECS) if mode != 'free' and (patch or day)]
    js = run_js(HEAD + _cut_js() + r"""
const {specs, olds} = input, res = [];
for (const [i, [n, route, patch, mode, day, version]] of specs.entries()) {
  const c = T.makeCourse(n, route, patch, mode, D.parseDay(day), version), s = mk(), one = {c: cut(c, true), boards: []};
  if (olds.includes(i)) one.old = cut(T.makeCourse(n, route, patch, mode, D.parseDay(day.replace(/n$/, '')), 1), true);
  for (const b of [false, true]) {
    const known0 = G.targetsKnown(c, b), mk0 = B.medalKnown(c, b, false, s), t = G.targets(c, b), known1 = G.targetsKnown(c, b);
    const values = t ? [t[0] * .99, t[0], t[0] * 1.01, t[1], t[1] * 1.01, t[2], t[2] * 1.01, 0, -1] : [50, 0];
    one.boards.push({known0, mk0, t, known1, values, medal: values.map(x => G.medal(c, b, x)),
      kept: values.map(x => B.keptMedal(c, b, x, undefined, s)), mk: [B.medalKnown(c, b, false, s), B.medalKnown(c, b, true, s)]});
  }
  one.store = s.dump(); res.push(one);
}
const line = T.makeCourse(0, 4, {}, 'free');
out({res, lineNow: B.lineNow(), line: {line: line.line ?? null, layout: !!line.layout},
     today: input.when.map(([y, mo, d, h, mi]) => [B.today(new Date(y, mo - 1, d, h, mi)), B.today(new Date(y, mo - 1, d))]),
     clock: input.ms.map(t => [B.today(new Date(t)), t.toString(36)])})
""", dict(specs=SPECS, olds=olds, when=[[2026, 12, 19, 0, 0], [2026, 12, 18, 23, 59], [1999, 1, 1, 12, 30], [2000, 2, 29, 6, 5],
                                      [999, 7, 4, 1, 2], [9999, 12, 31, 23, 59], [1970, 1, 1, 0, 0], [2024, 3, 31, 2, 30]],
                         ms=[0, 1766102400000, 1766145599999, 951782400000, 1e12, 4102444800000, 1766188799999]))
    v.BEFORE.clear()
    par, par_known = _goals_par()
    res = []
    for i, o in enumerate(js['res']):
        c, s = _fix_layout(o['c']), {}
        old = _fix_layout(o['old']) if 'old' in o else None
        make_old = lambda *a: old
        one = {'c': c, 'boards': []}
        if old is not None: one['old'] = old
        for b, ob in zip((False, True), o['boards']):
            known0, mk0 = v.targets_known(c, b, par_known), v.medal_known(c, b, False, s, par_known=par_known, make_old=make_old)
            t = v.targets(c, b, par)
            values = ob['values']
            one['boards'].append({'known0': known0, 'mk0': mk0, 't': t, 'known1': v.targets_known(c, b, par_known), 'values': values,
                                  'medal': [v.medal(c, b, x, par) for x in values],
                                  'kept': [v.kept_medal(c, b, x, s=s, par=par, make_old=make_old) for x in values],
                                  'mk': [v.medal_known(c, b, False, s, par_known=par_known, make_old=make_old),
                                         v.medal_known(c, b, True, s, par_known=par_known, make_old=make_old)]})
        one['store'] = dump(s); res.append(one)
    same(js['res'], res)
    timed = [ob for o in res for ob in o['boards'] if o['c']['mode'] not in ('free', 'park')]
    assert len(timed) >= 20 and all(ob['t'] for ob in timed) and {m for ob in timed for m in ob['medal']} == {-1, 0, 1, 2}
    assert any(not ob['known0'] for ob in timed) and all(ob['known1'] for ob in timed) and any('old' in o for o in res)
    # today(): from a datetime and a date (local time, as new Date(y, m, d, ...)), and through add_run/jump_run's clock.
    when = [[2026, 12, 19, 0, 0], [2026, 12, 18, 23, 59], [1999, 1, 1, 12, 30], [2000, 2, 29, 6, 5], [999, 7, 4, 1, 2], [9999, 12, 31, 23, 59],
            [1970, 1, 1, 0, 0], [2024, 3, 31, 2, 30]]
    same(js['today'], [[v.today(dt.datetime(y, mo, d, h, mi)), v.today(dt.date(y, mo, d))] for y, mo, d, h, mi in when])
    clock = []
    for ms in [0, 1766102400000, 1766145599999, 951782400000, 1e12, 4102444800000, 1766188799999]:
        s, c = {}, dict(courses()[0], m=v.MOUNTAINS[0])
        assert v.add_run(s, c, 'race', False, value=60, now=ms) == 1
        j = v.jump_run(s, c, False, now=ms); j.land({'peak': 3})
        t, e = v.loads(s[v.top_key(0, 0, 'race', False)])[0]['t'], v.loads(s[v.jump_key('vento', False)])[0]
        assert e['t'] == t, (e, t)
        clock.append([t, e['k']])
    same(js['clock'], clock)
    d = dt.datetime(2026, 12, 19, 10, 0)
    s = {}; v.add_run(s, courses()[0], 'race', False, value=60, now=d); j = v.jump_run(s, dict(courses()[0], m=v.MOUNTAINS[0]), False, now=d); j.land({'peak': 2})
    assert v.loads(s[v.top_key(0, 0, 'race', False)])[0]['t'] == '2026-12-19' == v.loads(s[v.jump_key('vento', False)])[0]['t']
    assert v.loads(s[v.jump_key('vento', False)])[0]['k'] == v._base36(int(d.timestamp() * 1000))
    # lineNow: lineOf(makeCourse(0, 4, {}, 'free')), asked once.
    asked = []
    v._line = 0
    try:
        assert v.line_now(lambda *a: asked.append(a) or js['line']) == js['lineNow'] == v.line_now(lambda *a: 1 / 0)
        assert asked == [(0, 4, {}, 'free')], asked
        v._line = 0
        assert v.line_now() == js['lineNow']
    finally:
        v._line = 0


def check_name_chars():
    """cleanName('a' + ch + 'b') for every code point (surrogates aside): Python matches node everywhere except
    code points Python's Unicode database does not know yet (Cn there), which it strips (the documented shortcut)."""
    js = unjson(run_js(HEAD + r"""
const runs = []; let last;
for (let cp = 0; cp < 0x110000; cp++) { if (cp === 0xD800) cp = 0xE000;
  const ch = String.fromCodePoint(cp), r = B.cleanName('a' + ch + 'b'), k = r === 'a' + ch + 'b' ? 'k' : r === 'ab' ? 's' : 'x' + r;
  if (k !== last || k[0] === 'x') runs.push([cp, k]); last = k }
out(safe(runs))
""", None))

    def expand(runs):
        out = [None] * 0x110000
        for (a, k), nxt in zip(runs, runs[1:] + [[0x110000, None]]):
            out[a:nxt[0]] = [k] * (nxt[0] - a)
        return out
    py, last = [], None
    for cp in list(range(0xD800)) + list(range(0xE000, 0x110000)):
        ch = chr(cp); r = v.clean_name('a' + ch + 'b')
        k = 'k' if r == 'a' + ch + 'b' else 's' if r == 'ab' else 'x' + r
        if k != last or k[0] == 'x': py.append([cp, k])
        last = k
    a, b = expand(js), expand(py)
    diff = [cp for cp in range(0x110000) if a[cp] != b[cp] and not 0xD800 <= cp < 0xE000]
    bad = [(hex(cp), a[cp], b[cp]) for cp in diff if not (a[cp] == 'k' and b[cp] == 's' and v.unicodedata.category(chr(cp)) == 'Cn')]
    assert not bad, bad[:10]
    assert len(diff) < 20000, len(diff)          # 9988 on Python 3.13 (Unicode 15.1), 15097 on 3.11 (14.0) against node 24 (17.0)
    assert sum(1 for k in b if k == "k") > 140000 and sum(1 for k in b if k and k[0] == 'x') > 100


def check_edges():
    """Branches the random runs above can leave untested: board() leaving out studio-piste bests and dropping only an
    old best that is the same run as a board entry (value, assist, trick, line AND day); the 2.9 bronze of a studio
    or snow-report park (100 points a jump); a jump equal to the Highest Jump (a mountain record, not a new highest)."""
    tun, studio = '19.100.100.100.100.100.100', '19.100.120.100.100.100.100'
    ktun, kstudio = '27.100.100.100.100.100.100', '27.100.100.100.60.100.100'
    seed = [['aw2.top.vento.0.race.0', '[{"v":58,"n":"A","t":"2026-12-01","a":false,"l":2,"d":"1-2","m":0},'
             '{"v":59,"n":"B","t":"2026-12-02","a":false,"l":1,"d":"","m":1},{"v":57,"n":"C","t":"2026-12-03","a":true,"l":2,"d":"","m":2}]'],
            ['aw2.best.vento.0.race.0.0.' + studio + '.l2', '50'],               # studio piste: never on a board
            ['aw2.best.vento.0.race.0.0.19.80.100.100.100.100.100.day1-2.l2', '51'],
            ['aw2.best.vento.0.race.0.0.' + tun + '.l2', '58'],                   # A's value and line, no day: its own row
            ['aw2.best.vento.0.race.0.0.' + tun + '.day1-2.l2', '58'],            # A itself: dropped
            ['aw2.best.vento.0.race.0.1.' + tun + '.day1-2.l2', '58'],            # A's but with assist: its own row
            ['aw2.best.vento.0.race.0.0.' + tun + '.day1-2', '58'],               # A's but line 1: its own row
            ['aw2.best.vento.0.race.0.0.' + tun, '59'],                           # B: dropped
            ['aw2.best.vento.0.race.0.0.' + tun + '.day0-0', '59'],               # B's but a day: its own row
            ['aw2.best.vento.0.race.0.1.' + tun + '.l2', '57'],                   # C: dropped
            ['aw2.best.vento.0.race.1.0.' + tun + '.l2', '55'], ['aw2.best.vento.0.race.1.0.' + studio + '.l2', '54'],
            ['aw2.top.kestrel.0.park.0', '[{"v":1500,"n":"K","t":"2026-12-04","a":false,"l":2,"d":"","m":0,"k":true},'
             '{"v":1500,"n":"L","t":"2026-12-05","a":false,"l":2,"d":"3-1","m":1}]'],
            ['aw2.best.kestrel.0.park.0.0.' + ktun + '.trick.l2', '1500'],         # K: dropped
            ['aw2.best.kestrel.0.park.0.0.' + ktun + '.l2', '1500'],               # K's but no trick: its own row
            ['aw2.best.kestrel.0.park.0.0.' + ktun + '.day3-1.l2', '1500'],        # L: dropped
            ['aw2.best.kestrel.0.park.0.0.' + ktun + '.day3-1.trick.l2', '1500'],  # L's but a trick: its own row
            ['aw2.best.kestrel.0.park.0.0.' + kstudio + '.trick.l2', '3000'], ['aw2.best.kestrel.0.park.0.0.' + kstudio + '.day3-1.l2', '2900']]
    pistes = [[0, 0, 'race', b, l] for b in (False, True) for l in (1, 2, 3)] + [[2, 0, 'park', b, l] for b in (False, True) for l in (1, 2)]
    # Studio and snow-report parks: mountain, route, studio patch, day, board.
    parks = [(2, 0, {'jumps': 60}, '', False), (7, 1, {}, '4-2', True), (3, 0, {}, '1-1n', False), (8, 4, {'jumps': 140}, '', True),
             (0, 3, {'pitch': 90}, '0-4', False), (8, 5, {'jumps': 140}, '', True)]     # the last: a route 2.9 did not have
    lands = [[0, 1, 4.25, 4.3, 4.5, 4.5], [2, 1, 4.5, 4.49, 4.7], [3, 0, 4.7], [4, 1, 2.25, 1, 4.6]]   # mountain, route, peaks
    js = run_js(HEAD + r"""
const {seed, pistes, parks, lands} = input;
const bd = pistes.map(([n, route, mode, board, l]) => B.board(mk(seed), {n, route, mode, board}, l));
const kept = parks.map(([n, r, patch, day, b]) => { const c = T.makeCourse(n, r, patch, 'park', D.parseDay(day.replace(/n$/, '')), 1);
  const old = {rolls: c.rolls.length, kicker: !!c.kicker}, j = old.rolls + (old.kicker ? 2 : 0);
  const at = {mountain: n, route: r, mode: 'park', tuning: {...c.tuning}, dayKey: day, m: T.mountains[n]};
  const vals = [j * 100 - 1, j * 100, j * 99.5, j * 60, j * 80, j * 200 - .5, j * 200, j * 330 - 1, j * 330];
  return {old, vals, kept: vals.map(x => B.keptMedal(at, b, x, -1, mk())), known: B.keptKnown(at, b, mk())} });
// Jumps against the Highest Jump: Arolla 4.25 m, Vento 2 m on skis.
const s = mk([['aw2.jumps.arolla.0', '[{"h":4.25,"r":0,"t":"x"}]'], ['aw2.jumps.vento.0', '[{"h":2,"r":0,"t":"y"}]']]), said = [];
for (const [i, [n, route, ...hs]] of lands.entries()) {
  const j = B.jumpRun(s, {c: {mountain: n, m: T.mountains[n], route, mode: 'race', line: 2}, board: false, id: 'q' + i, date: 'd' + i});
  said.push([{...j}, ...hs.map(h => [j.land({peak: h}), {...j}])]) }
out({bd, kept, said, store: s.dump()})
""", dict(seed=seed, pistes=pistes, parks=parks, lands=lands))
    bd = [v.board(dict(seed), {'n': n, 'route': route, 'mode': mode, 'board': b}, l) for n, route, mode, b, l in pistes]
    v.BEFORE.clear()
    kept = []
    for (n, route, patch, day, b), o in zip(parks, js['kept']):
        tuning = dict(powder=v.MOUNTAINS[n]['snow'], trees=100, pitch=100, bends=100, jumps=100, moguls=100, gates=100); tuning.update(patch)
        at = dict(mountain=n, route=route, mode='park', tuning=tuning, dayKey=day, m=v.MOUNTAINS[n])
        old = {'rolls': [0] * o['old']['rolls'], 'kicker': o['old']['kicker']}
        make_old = lambda *a, old=old: old
        kept.append({'old': o['old'], 'vals': o['vals'], 'kept': [v.kept_medal(at, b, x, -1, {}, None, make_old) for x in o['vals']],
                     'known': v.kept_known(at, b, {}, make_old)})
    s = {'aw2.jumps.arolla.0': '[{"h":4.25,"r":0,"t":"x"}]', 'aw2.jumps.vento.0': '[{"h":2,"r":0,"t":"y"}]'}
    said = []
    for i, [n, route, *hs] in enumerate(lands):
        j = v.jump_run(s, dict(mountain=n, m=v.MOUNTAINS[n], route=route, mode='race', line=2), False, id='q%d' % i, date='d%d' % i)
        said.append([dict(j)] + [[j.land({'peak': h}), dict(j)] for h in hs])
    same(js, {'bd': bd, 'kept': kept, 'said': said, 'store': dump(s)})
    # The branches are really taken (so a change to any of them shows above).
    rows = lambda b: sorted((e['v'], e['a'], e['d'], bool(e.get('k')), bool(e.get('old'))) for e in b['now'] + b['earlier'])
    assert rows(bd[1]) == [(57, True, '', False, False), (58, False, '', False, True), (58, False, '1-2', False, False),
                           (58, False, '1-2', False, True), (58, True, '1-2', False, True), (59, False, '', False, False),
                           (59, False, '0-0', False, True)], rows(bd[1])
    assert [e['v'] for e in bd[4]['now']] == [55], bd[4]
    assert rows(bd[7]) == [(1500, False, '', False, True), (1500, False, '', True, False), (1500, False, '3-1', False, False),
                           (1500, False, '3-1', True, True)], rows(bd[7])
    assert all(x['kept'] == [-1, 2, -1, -1, -1, 2, 1, 1, 0] and x['known'] for x in kept[:-1]), [x['kept'] for x in kept]
    assert kept[-1]['kept'] == [-1] * 9 and kept[-1]['known'], kept[-1]
    assert [x[0] for x in said[0][1:]] == ['Highest jump on Vento · 4.3 m', '', 'New highest jump · 4.5 m', ''], said[0]
    assert [x[0] for x in said[1][1:]] == ['Highest jump on Kestrel · 4.5 m', '', 'New highest jump · 4.7 m'], said[1]
    assert said[2][1][0] == 'Highest jump on Asahi · 4.7 m' and said[3][-1][0] == 'Highest jump on Lumière · 4.6 m', said


if __name__ == '__main__': main([check_text, check_names, check_keys_and_best_of, check_boards, check_jumps, check_medals, check_ref29_seed,
                                 check_goals_and_dates, check_name_chars, check_edges])
