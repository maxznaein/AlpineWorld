"""Checks Tools/vento_passes.py (Ski Passes, a new feature) against the original JavaScript (AlpineWorld 2.10
src/trails.js, home.js, saga.js, career.js, tour.js, roam.js, lifts.js, save.js) run in node: the mountain table
the passes cover, the 2.10 rules for what is open (ported), how a 2.10 save's story, career and atlas are read,
and migrate() on saves written by the JavaScript itself.
Run: python Tools/test_vento_passes.py   (needs node; see vento_jsref.py for where the JavaScript comes from)

Workaround: home.js imports icons.js, which imports the `lucide` icon package; the helper only stands in for
three.js, so every script here first registers a tiny loader hook that stands in for `lucide` when node can't
find it (icons are drawing only; nothing checked here reads them).
"""
import sys, os, json, random; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vento_jsref import run_js, same, rand, main, Skip, has_three
import vento_passes as v

HOOK = r"""
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx); } catch (e) {
    if (spec !== 'lucide') throw e;
    let names = [];
    try { const t = readFileSync(fileURLToPath(ctx.parentURL), 'utf8');
      for (const m of t.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]lucide['"]/g)) names.push(...m[1].split(',').map(s => s.trim()).filter(Boolean)); } catch {}
    return {url: 'vento-lucide:?' + names.join(','), shortCircuit: true};
  }
}
export async function load(url, ctx, next) {
  if (!url.startsWith('vento-lucide:')) return next(url, ctx);
  const names = url.slice(url.indexOf('?') + 1).split(',').filter(n => /^[A-Za-z_$][\w$]*$/.test(n));
  return {format: 'module', shortCircuit: true, source: names.map(n => `export const ${n} = [];`).join('\n')};
}
"""
PRE = ("const {register} = await import('node:module'); register('data:text/javascript,' + encodeURIComponent(%s));\n"
       "const mk = save => { const s = {...save}; return {getItem: k => Object.hasOwn(s, k) ? s[k] : null, "
       "setItem: (k, x) => { s[k] = String(x) }, removeItem: k => { delete s[k] }, key: i => Object.keys(s)[i] ?? null, "
       "get length() { return Object.keys(s).length }, dump: () => ({...s})} };\n") % json.dumps(HOOK)


def js(script, data=None): return run_js(PRE + script, data)


def check_mountains_and_coverage():
    got = js("""const t = await src('trails'), c = await src('config');
      out({m: t.mountains.map(m => [m.id, m.name, m.country, m.all]), atlas: t.atlasPeaks.map(m => m.id), shared: t.shared,
           peaks: c.peakCount, counts: t.mountains.map((m, n) => t.runCount(n)), total: t.mountains.reduce((t, m) => t + m.all.length, 0),
           pistes: t.mountains.flatMap((m, n) => m.all.map((_, r) => [n, r]))})""")
    same(got['m'], [list(m) for m in v.MOUNTAINS])
    same(got['atlas'], v.ATLAS_PEAKS); same(got['shared'], v.SHARED); same(got['peaks'], len(v.MOUNTAINS))
    same(got['counts'], [len(m[3]) for m in v.MOUNTAINS]); same(got['total'], 63)
    # every piste the JS knows: exactly one pass opens it, and the counts are the ones the docstring gives
    cover = {}
    for p in v.PASS_IDS:
        for x in v.opens(p): cover.setdefault(tuple(x), []).append(p)
    same(sorted(map(list, cover)), sorted(got['pistes']))
    for n, r in got['pistes']:
        assert len(cover[(n, r)]) == 1 and v.pass_for(n, r) == cover[(n, r)][0], (n, r, cover.get((n, r)))
        assert v.pass_for(got['m'][n][0], r) == v.pass_for(n, r)
        assert v.is_open(n, r, v.PASS_IDS) and v.is_open(n, r, [v.pass_for(n, r)])
        assert v.is_open(n, r, []) == (v.pass_for(n, r) == 'valley')
        for q in v.PASS_IDS:
            if q not in ('valley', v.pass_for(n, r)): assert not v.is_open(n, r, [q]) or v.pass_for(n, r) == 'valley'
    same({p: len(v.opens(p)) for p in v.PASS_IDS}, v.PISTE_COUNT)
    for n in range(-1, len(got['m']) + 2):                        # nothing outside the table opens
        for r in (-1, 7, 8):
            assert not v.is_open(n, r, v.PASS_IDS)
    assert not v.is_open(len(got['m']), 0, v.PASS_IDS)
    # Vento whole, and the first three runs of the six Atlas peaks (the 18 runs), with no pass at all
    for n, (mid, *_rest) in enumerate(got['m']):
        for r in range(got['counts'][n]):
            want = mid == 'vento' or (mid in got['atlas'] and r < 3)
            assert v.is_open(n, r, []) == want and v.is_open(mid, r, None) == want, (mid, r)
    # an independent table, written out by hand from the docstring, of which pass opens each route on each mountain
    V, G, F, N, S = 'valley', 'glacier', 'forest', 'north', 'south'
    table = {'vento': [V] * 7, 'arolla': [V] * 3 + [G] * 4, 'kestrel': [V] * 3 + [F] * 4, 'asahi': [V] * 3 + [F] * 4,
             'lumiere': [V] * 3 + [G] * 4, 'boreal': [V] * 3 + [N] * 4, 'tasman': [S] * 7, 'cairn': [N] * 7, 'condor': [S] * 7}
    same(sorted(table), sorted(m[0] for m in got['m']))
    for n, (mid, *_rest) in enumerate(got['m']):
        same([v.pass_for(mid, r) for r in range(got['counts'][n])], table[mid], path=mid)
        same([v.pass_for(n, r) for r in range(got['counts'][n])], table[mid], path=mid)
        same(v.pass_for(mid, got['counts'][n]), None)
        for ids in ([], ['glacier'], ['forest'], ['north'], ['south'], ['glacier', 'south'], v.PASS_IDS):
            want = any(p in ids or p == 'valley' for p in table[mid])
            assert v.mountain_open(mid, ids) == want and v.mountain_open(n, {'passes': ids}) == want, (mid, ids)
            same([list(x) for x in v.open_pistes(ids) if x[0] == n], [[n, r] for r, p in enumerate(table[mid]) if p == 'valley' or p in ids])
    assert v.is_open('cairn', 0, 'north') and not v.is_open('cairn', 0, 'south') and v.held([['x'], 'south', None]) == ['valley', 'south']
    assert not v.mountain_open(len(got['m']), v.PASS_IDS) and not v.mountain_open('nowhere', v.PASS_IDS) and not v.mountain_open(True, v.PASS_IDS)


def check_story_tables():
    got = js("""const s = await src('saga'), c = await src('career'), t = await src('tour'), h = await src('home'),
        cf = await src('config'), ro = await src('roam'), te = await src('technique'), tr = await src('trails'), li = await src('lifts');
      const deb = sc => Object.fromEntries(sc.map(i => [i.id, i.type === 'job' ? ['ok', 'good'].filter(k => i.after[k]) : i.type === 'choice' ? i.options.length : null]));
      const st = mk({}); const tour = t.createTour(tr.atlasPeaks, st); const ch = tour.view().current;
      tour.finish(tour.begin({peakId: ch.peakId, runId: '0', mode: ch.mode}), {finished: true, gatePenalties: 0, landedJumps: 9});
      const ps = mk({}); li.createPass(ps, tr.mountains).scan('vento', 'chair', 300);
      out({saga: s.script.map(i => i.id), first: s.firstLesson, career: c.script.map(i => i.id),
           sm: Object.fromEntries(s.script.filter(i => i.type === 'job').map(i => [i.id, [i.title, i.n]])),
           cm: Object.fromEntries(c.script.filter(i => i.type !== 'choice').map(i => [i.id, [i.title, i.n ?? null]])),
           sdeb: deb(s.script), cdeb: deb(c.script), routes: t.chapters.map(c => c.routes),
           sagaRange: s.book.range, sagaStart: Object.keys(s.book.start), careerRange: c.vento.range, careerStart: Object.keys(c.vento.start),
           keys: {saga: s.sagaKey, career: c.vento.key, lesson: h.lessonKey, open: h.openKey, roam: cf.roamKey, log: ro.logKey, tech: te.techniqueKey},
           tourKeys: Object.keys(st.dump()), passKeys: Object.keys(ps.dump())})""")
    same(got['saga'], v.SAGA); same(got['first'], v.FIRST_LESSON); same(got['career'], v.CAREER)
    for k, (title, n) in v.SAGA_MILESTONES.items(): same(got['sm'][k], [title, n])
    for k, (title, n) in v.CAREER_MILESTONES.items(): same(got['cm'][k], [title, n])
    for book, choices, other, good in ((got['sdeb'], v.SAGA_CHOICES, v.SAGA_OTHER, v.SAGA_GOOD_ONLY),
                                       (got['cdeb'], v.CAREER_CHOICES, v.CAREER_OTHER, v.CAREER_GOOD_ONLY)):
        for i, d in book.items():
            want = choices[i] if i in choices else None if i in other else ['good'] if i in good else ['ok', 'good']
            same(d, want)
    same(got['routes'], v.ATLAS_ROUTES)
    same(got['sagaStart'], list(v.SAGA_RANGE)); same(got['careerStart'], list(v.CAREER_RANGE))
    same(got['sagaRange'], {k: list(x) for k, x in v.SAGA_RANGE.items()}); same(got['careerRange'], {k: list(x) for k, x in v.CAREER_RANGE.items()})
    same(got['keys'], dict(saga=v.SAGA_KEY, career=v.CAREER_KEY, lesson=v.LESSON_KEY, open=v.OPEN_KEY, roam=v.ROAM_KEY, log=v.ROAM_LOG_KEY, tech=v.TECHNIQUE_KEY))
    same(got['tourKeys'], [v.TOUR_KEY]); same(got['passKeys'], [v.LIFT_PASS_KEY])
    assert v.PASSES_KEY not in got['keys'].values() and v.PASSES_KEY != v.LIFT_PASS_KEY
    # every milestone a pass names is in its script, and each pass's ways are in the docstring's order
    for p in v.PASSES[1:]:
        assert [w['kind'] for w in p['ways']] == ['saga', 'atlas', 'medals', 'career']
        assert p['ways'][0]['item'] in v.SAGA and p['ways'][3]['item'] in v.CAREER and 0 < p['ways'][1]['chapters'] <= len(v.ATLAS_ROUTES)


def check_atlas_always_open():
    got = js("""const t = await src('tour'), tr = await src('trails');
      out(t.chapters.map(c => ({peak: c.peak, routes: c.routes, route: c.route ?? null, runs: tr.mountains[c.peak].runs.length})))""")
    same(len(got), 18)
    for c in got:                                                    # each chapter can be played with the Valley pass alone
        open_runs = [r for r in range(c['runs']) if v.is_open(c['peak'], r, [])]
        assert len(open_runs) >= c['routes'], c
        if c['route'] is not None: assert v.is_open(c['peak'], c['route'], []), c


# ---- saves for the unlock rules ----
ATOMS = [0, 1, -1, 2, 0.5, 3.0, '1', '0', '', ' 2 ', '0x10', '1e1', 'abc', 'Infinity', '-3', '.5', '5.', '1_0', True, False, None,
         [], [1], [0], ['2'], [True], [1, 2], [None], [[3]], {}, {'a': 1},
         # digits JS Number() refuses (Arabic-Indic, fullwidth, Devanagari, Arabic decimal point) and numbers past a double
         '\u0661', '\uff11', '1\u0660', '\u0967', '\u066b5', ['\u0663'], '\u180e1', '0x' + 'f' * 300, '0b' + '1' * 1100, '-0x1',
         '1' + '0' * 400, 1e300, -1e300]
FIELDS = ['step', 'stage', 'at', 'tiers', 'picks', 'index', 'runs', 'issued', 'climbed', 'rides', 'days', 'ski', 'board', 'form', 'points', 'tier', 'pick']
KEYS = [v.SAGA_KEY, v.CAREER_KEY, v.TOUR_KEY, v.TOUR_PREFIX + '.other', v.LIFT_PASS_KEY, v.ROAM_KEY, v.ROAM_LOG_KEY, v.TECHNIQUE_KEY,
        'aw2.room', 'aw2.resort', 'aw2.nickname', v.LESSON_KEY, v.OPEN_KEY, 'aw2.slide', 'aw2.skier', 'alpineworld.roam.v0']
BIG, HUGE = '1' + '0' * 400, '1' + '0' * 5000              # past a double; HUGE is also past Python's 4300-digit int limit
DEEP = lambda d, inner='': '[' * d + inner + ']' * d
RAWS = ['not json', '', 'null', '1', '0', '"x"', '""', 'NaN', '[]', '{}', '{"step":1', 'true', 'false', '"1"', '1e400', ' 1 ',
        BIG, '-' + BIG, HUGE, '-' + HUGE, DEEP(1100), DEEP(1100, '1'), '{"step":%s}' % BIG, '{"step":1,"x":%s}' % DEEP(1100)]


def atom(g):
    k = g.random()
    if k < .35: return g.choice(ATOMS)
    if k < .55: return g.choice(['debrief', 'brief', 'fail', 'box', 'button', 'end', 'ok', 'good', 'zzz'])
    if k < .75: return {g.choice(['box', 'a', '0', 'vento']): g.choice(ATOMS)}
    return [g.choice(['0', '1', ' ', '', 2])]


def raw_value(g, key):
    k = g.random()
    if key in (v.ROAM_KEY, v.LESSON_KEY, v.OPEN_KEY) and k < .5: return g.choice(['1', '0', '', '"1"', 'true', ' 1'])
    if k < .15: return g.choice(RAWS)
    if k < .3: return json.dumps(atom(g))
    return json.dumps({f: atom(g) for f in g.sample(FIELDS, g.randint(1, 4))})


def unlock_saves():
    g = random.Random(2010)
    saves = [{}, {v.LESSON_KEY: '1'}, {v.OPEN_KEY: '1'}, {v.ROAM_KEY: '1'}, {'aw2.best.vento.0.race.0.0': '60'}, {'aw2.ghostvento': 'x'},
             {v.SAGA_KEY: '{"step":0,"at":"box","stage":"debrief"}'}, {v.SAGA_KEY: '{"step":0,"at":"box","tiers":{"box":"ok"}}'},
             {v.SAGA_KEY: '{"step":0,"at":"button"}'}, {v.SAGA_KEY: '{"step":3}'}, {v.SAGA_KEY: '{"step":0}'}, {v.SAGA_KEY: '{"step":0,"at":"nope"}'},
             {v.SAGA_KEY: '{"step":"1"}'}, {v.SAGA_KEY: '{"step":1.0,"at":7}'}, {v.SAGA_KEY: '{"step":0,"tiers":[1]}'},
             {v.CAREER_KEY: '{"step":0,"picks":{"x":0}}'}, {v.TOUR_KEY: '{"index":0,"runs":["0"]}'}, {v.TOUR_PREFIX: '{"index":"2"}'},
             {v.LIFT_PASS_KEY: '{"issued":0,"climbed":0,"rides":{}}'}, {v.LIFT_PASS_KEY: '{"rides":[0]}'}, {v.ROAM_LOG_KEY: '{"days":"3"}'},
             {v.ROAM_LOG_KEY: '[1]'}, {v.TECHNIQUE_KEY: '{"ski":[5]}'}, {v.TECHNIQUE_KEY: '{"board":"0x1"}'}, {'aw2.room': '0'}, {'aw2.resort': '[]'},
             {'aw2.nickname': '"Pip"'}, {'aw2.room': 'nope'}, {v.ROAM_KEY: '1 '}]
    # numbers past a double (JSON.parse: Infinity) and nesting deeper than Python's json takes; JS reads all of them
    for f in ('{"ski":%s}', '{"ski":-%s}', '{"board":[%s]}', '{"ski":"%s"}'):
        for big in (BIG, HUGE): saves.append({v.TECHNIQUE_KEY: f % big})
    for big in (BIG, HUGE, '-' + BIG):
        saves += [{v.SAGA_KEY: '{"step":%s}' % big}, {v.SAGA_KEY: '{"step":%s,"at":"button"}' % big}, {v.SAGA_KEY: big},
                  {v.SAGA_KEY: '{"step":0,"at":"box","tiers":{"box":%s}}' % big}, {v.LIFT_PASS_KEY: '{"issued":%s}' % big},
                  {'aw2.room': big}, {v.ROAM_LOG_KEY: '{"days":%s}' % big}, {v.TOUR_KEY: '{"index":%s,"runs":[]}' % big},
                  {v.CAREER_KEY: '{"picks":{"%s":1}}' % big}, {v.SAGA_KEY: '{"step":1e400}'}]
    for d in (1100, 20000, 100000):
        saves += [{'aw2.room': DEEP(d)}, {v.SAGA_KEY: '{"step":1,"x":%s}' % DEEP(d)}, {v.TECHNIQUE_KEY: '{"ski":1,"x":%s}' % DEEP(d)},
                  {v.SAGA_KEY: '{"step":0,"at":"box","tiers":{"box":%s}}' % DEEP(d)}, {v.TOUR_KEY: '{"runs":%s}' % DEEP(d, '"0"')},
                  {v.LIFT_PASS_KEY: '{"rides":{"a":%s}}' % DEEP(d)}]
    # Number() of a nested array: node's Array join recurses and throws past ~4000 levels (see the module docstring)
    saves += [{v.TECHNIQUE_KEY: '{"ski":%s}' % DEEP(1100)}]
    saves += [{v.TECHNIQUE_KEY: '{"ski":%s}' % DEEP(2500, '3')}, {v.TECHNIQUE_KEY: '{"ski":%s}' % DEEP(2500, '"0x1"')},   # Number() of a deep array
              {v.TECHNIQUE_KEY: '{"ski":[[1,2],[3]]}'}, {v.TECHNIQUE_KEY: '{"ski":[[],[]]}'}, {v.TECHNIQUE_KEY: '{"ski":[[[" 4 "]],[]]}'}]
    for _ in range(700):
        saves.append({k: raw_value(g, k) for k in g.sample(KEYS, g.randint(0, 4))})
    return saves


def check_unlock_rules():
    saves = unlock_saves()
    got = js("""const h = await src('home'), s = await src('saga'), r = await src('roam');
      out(input.map(x => ({open: h.freeSkiOpen(mk(x)), played: h.played(mk(x)), first: s.firstLessonPassed(mk(x)), roam: r.unlocked(mk(x))})))""", saves)
    for i, (x, j) in enumerate(zip(saves, got)):
        py = {'open': v.free_ski_open(x), 'played': v.played(x), 'first': v.first_lesson_passed(x), 'roam': v.roam_unlocked(x)}
        same(j, py, path='$[%d] %s' % (i, json.dumps(x)[:300]))
        assert bool(v.why_open_210(x)) == j['open']
        # Free ski open in 2.10: every pass. Shut: nothing in the save has moved, so the Valley pass alone.
        same(v.migrate(x)['passes'], v.PASS_IDS if j['open'] else ['valley'])


# ---- reading story, career and atlas saves ----
def story_saves():
    g = random.Random(41)
    out = []
    for _ in range(500):
        book = g.choice(['saga', 'career', 'tour'])
        if book == 'tour':
            s = {'index': g.choice([0, 1, 4, 5, 12, 17, 18, 19, -1, 2.5, '3']), 'runs': g.choice([[], ['0'], ['0', '1'], ['0', '1', '2'], [' '], [3], 'x'])}
        else:
            ids, n = (v.SAGA, v.SAGA_BEFORE) if book == 'saga' else (v.CAREER, v.CAREER)
            s = {'step': g.choice([0, 1, 5, 17, 21, 33, 34, 40, 48, 49, -1, 2.0, '3', g.randrange(len(ids))]),
                 'stage': g.choice(['brief', 'brief', 'fail', 'debrief', 'debrief', 'x']), 'tier': g.choice(['', 'ok', 'good', 'good', 'bad']),
                 'pick': g.choice([-1, 0, 1, 2, 3, 0.5]), 'picks': g.choice([{}, {}, [], None, 'x']), 'tiers': g.choice([{}, {'box': 'ok'}, None])}
            if book == 'saga':
                s.update(form=g.choice([50, 0, 100, 101, -1, 7.5]), points=g.choice([0, 9999, 10000, 120]))
                r = g.random()
                if r < .5: s['at'] = g.choice(v.SAGA + ['gone'])
                elif r < .6: s['at'] = g.choice([3, None, True])
            else:
                s.update(cash=g.choice([-18400, 5e6, 6e6, 0]), guests=g.choice([610, 5000, 5001, -1]), votes=g.choice([9, -20, 80, 81]))
            for k in g.sample(list(s), g.choice([0, 0, 0, 1])): del s[k]
        key = {'saga': v.SAGA_KEY, 'career': v.CAREER_KEY, 'tour': v.TOUR_KEY}[book]
        out.append({key: json.dumps(s)})
    for i in range(len(v.SAGA_BEFORE) + 2):                         # every older (pre-lesson) save position
        out.append({v.SAGA_KEY: json.dumps({'step': i, 'stage': 'brief', 'tier': '', 'pick': -1, 'form': 50, 'points': 0, 'picks': {}, 'tiers': {}})})
    for i, it in enumerate(v.SAGA):                                  # every item, left in debrief with each tier and pick
        for tier, pick in (('ok', -1), ('good', -1), ('', 0), ('', 1), ('', 2)):
            out.append({v.SAGA_KEY: json.dumps({'step': i, 'at': it, 'stage': 'debrief', 'tier': tier, 'pick': pick, 'form': 50, 'points': 0, 'picks': {}, 'tiers': {}})})
    for i, it in enumerate(v.CAREER):
        for tier, pick in (('ok', -1), ('good', -1), ('', 0), ('', 2), ('', 3)):
            out.append({v.CAREER_KEY: json.dumps({'step': i, 'stage': 'debrief', 'tier': tier, 'pick': pick, 'cash': 0, 'guests': 610, 'votes': 9, 'picks': {}, 'tiers': {}})})
    for big in (BIG, HUGE):                                           # numbers past a double, as JSON.parse reads them
        out += [{v.SAGA_KEY: '{"step":%s,"stage":"brief","tier":"","pick":-1,"form":50,"points":0,"picks":{},"tiers":{}}' % big},
                {v.SAGA_KEY: '{"step":3,"stage":"brief","tier":"","pick":-1,"form":50,"points":%s,"picks":{},"tiers":{}}' % big},
                {v.CAREER_KEY: '{"step":4,"stage":"brief","tier":"","pick":%s,"cash":0,"guests":610,"votes":9,"picks":{},"tiers":{}}' % big},
                {v.TOUR_KEY: '{"index":%s,"runs":[]}' % big}]
    # nesting past Python json's limit (createSaga re-writes the save with JSON.stringify, which recurses in node and
    # gives up somewhere past a few thousand levels, so 1100 here; tour.js and career.js only parse: 20000)
    out += [{v.SAGA_KEY: '{"step":5,"stage":"brief","tier":"","pick":-1,"form":50,"points":0,"picks":{"a":%s},"tiers":{}}' % DEEP(1100)},
            {v.SAGA_KEY: '{"step":5,"at":"snake","stage":"brief","tier":"","pick":-1,"form":50,"points":0,"picks":{},"tiers":{"x":%s}}' % DEEP(1100)},
            {v.CAREER_KEY: '{"step":6,"stage":"brief","tier":"","pick":-1,"cash":0,"guests":610,"votes":9,"picks":{},"tiers":%s}' % DEEP(20000)},
            {v.TOUR_KEY: '{"index":4,"runs":[],"x":%s}' % DEEP(20000)}]
    return out + [{v.SAGA_KEY: 'nope'}, {v.CAREER_KEY: '[]'}, {v.TOUR_KEY: 'null'}, {}]


def check_story_reading():
    saves = story_saves()
    got = js("""const s = await src('saga'), c = await src('career'), t = await src('tour'), tr = await src('trails');
      out(input.map(x => ({saga: s.createSaga(mk(x)).view().step, career: c.createCareer(mk(x)).view().step, atlas: t.createTour(tr.atlasPeaks, mk(x)).view().index})))""", saves)
    for i, (x, j) in enumerate(zip(saves, got)):
        same(j, {'saga': v.saga_step(x), 'career': v.career_step(x), 'atlas': v.atlas_index(x)}, path='$[%d] %s' % (i, json.dumps(x)[:300]))
        p = v.progress_from_save(x)
        same(p, {'saga': j['saga'], 'career': j['career'], 'atlas': j['atlas'], 'medals': {}, 'won': False})


# ---- saves written by the JavaScript itself ----
REAL = r"""
const h = await src('home'), s = await src('saga'), c = await src('career'), t = await src('tour'), tr = await src('trails'),
  li = await src('lifts'), ro = await src('roam'), te = await src('technique'), sv = await src('save'), cf = await src('config');
const best = {finished: true, misses: 0, hits: 0, falls: 0, top: 0, landings: 99, points: 1e9, trap: 1e3, medal: 0, cover: 100, jolts: 0, time: 0};
const snaps = [];
const look = (tag, st) => { const x = st.dump(); snaps.push({tag, save: x, open: h.freeSkiOpen(mk(x)), played: h.played(mk(x)),
  saga: s.createSaga(mk(x)).view().step, career: c.createCareer(mk(x)).view().step, atlas: t.createTour(tr.atlasPeaks, mk(x)).view().index,
  roam: ro.unlocked(mk(x))}) };
const drive = (tag, st, story) => {
  for (let k = 0; k < 200; k++) {
    const v = story.view(), it = v.item;
    if (it.type === 'job') { story.finish(story.begin({n: it.n, r: it.r, mode: it.mode}), best); look(tag + ':' + it.id + ':done', st) }
    else if (it.type === 'choice') { story.choose(0); look(tag + ':' + it.id + ':chose', st) }
    if (!story.advance()) break;
    look(tag + ':' + it.id + ':on', st);
  }
};
let st = mk({}); look('fresh', st);
st = mk({}); drive('saga', st, s.createSaga(st));
st = mk({}); drive('career', st, c.createCareer(st));
st = mk({}); const tour = t.createTour(tr.atlasPeaks, st);
for (let k = 0; k < 40; k++) {
  const ch = tour.view().current; if (!ch) break;
  const used = tour.view().runs, run = ch.route != null ? String(ch.route) : ['0', '1', '2'].find(r => !used.includes(r));
  tour.finish(tour.begin({peakId: ch.peakId, runId: run, mode: ch.mode}), {finished: true, gatePenalties: 0, landedJumps: 9});
  look('atlas:' + tour.view().index + ':' + tour.view().runs.length, st);
}
st = mk({}); h.openFreeSki(st); look('opened', st);
st = mk({}); const pass = li.createPass(st, tr.mountains, undefined, () => 1765000000000); pass.scan('arolla', 'gondola', 820); look('liftpass', st);
st = mk({}); const roam = ro.createRoam(st); roam.begin({n: 3}); roam.lap({drop: 400}); roam.finish(); look('roam', st);
st = mk({}); te.createTechnique(st).earn(false, {distance: 900, turns: 12, finished: true, falls: 0}); look('technique', st);
localStorage.clear(); const m = tr.mountains[0];
sv.write(sv.recordKey({m, route: 2, tuning: cf.defaults(m), line: 2}, 'race', {board: false, prefs: {assist: false, trickassist: false}}), 61.25);
look('record', {dump: () => Object.fromEntries(Array.from({length: localStorage.length}, (_, i) => [localStorage.key(i), localStorage.getItem(localStorage.key(i))]))});
localStorage.clear(); sv.write('nickname', 'Pip'); sv.write('skier', {hair: 1});
look('online', {dump: () => Object.fromEntries(Array.from({length: localStorage.length}, (_, i) => [localStorage.key(i), localStorage.getItem(localStorage.key(i))]))});
localStorage.clear(); sv.write('skier', {hair: 1}); sv.write('slide', 2); sv.write('room', null);
look('looks only', {dump: () => Object.fromEntries(Array.from({length: localStorage.length}, (_, i) => [localStorage.key(i), localStorage.getItem(localStorage.key(i))]))});
st = mk({[h.lessonKey]: '1'}); look('lesson key', st);
out(snaps);
"""


def check_real_saves():
    snaps = js(REAL)
    tags = [x['tag'] for x in snaps]
    assert 'saga:end:done' not in tags and any(t.startswith('saga:games') for t in tags) and any(t.startswith('career:march') for t in tags), tags[-5:]
    assert 'atlas:18:0' in tags and 'record' in tags
    closed = 0
    for x in snaps:
        sv = x['save']; where = x['tag'] + ' ' + json.dumps(sv)[:300]
        same({k: x[k] for k in ('open', 'played', 'saga', 'career', 'atlas', 'roam')},
             {'open': v.free_ski_open(sv), 'played': v.played(sv), 'saga': v.saga_step(sv), 'career': v.career_step(sv),
              'atlas': v.atlas_index(sv), 'roam': v.roam_unlocked(sv)}, path=where)
        # migrate: what 2.10 had open stays open, and what the JS-read progress earns is there too
        expect = v.fresh()
        if x['open']:
            for p in v.PASS_IDS: v.grant(expect, p, 'Carried over from 2.10')
        v.earn(expect, {'saga': x['saga'], 'career': x['career'], 'atlas': x['atlas'], 'medals': {}, 'won': x['roam']})
        got = v.migrate(sv)
        same(got['passes'], expect['passes'], path=where); same(got['how'], expect['how'], path=where)
        assert (got['from210'] != '') == x['open'], where
        if x['open']: same(len(v.open_pistes(got)), 63)              # 2.10 had all 63 open: nothing is lost
        else: closed += 1; same([list(p) for p in v.open_pistes(got)], [list(p) for p in v.open_pistes([])])
        # migrate is stable: saving the card into the same save and migrating again changes nothing
        again = dict(sv); v.save(got, again); same(v.migrate(again)['passes'], got['passes'])
    assert closed == 2, closed                                       # only the brand-new save and the looks-only one
    # A player who starts after the move: the game stores the card from the first migrate, then keeps writing the
    # same 2.10 keys as they play. Every later migrate must give only what progress earns, never the carry-over.
    for book in ('saga:', 'career:', 'atlas:'):
        store = {}; v.save(v.migrate(store), store); expect = v.fresh()
        for x in [x for x in snaps if x['tag'].startswith(book)]:
            store = dict(x['save'], **{v.PASSES_KEY: store[v.PASSES_KEY]})
            got = v.migrate(store); v.save(got, store)
            v.earn(expect, {'saga': x['saga'], 'career': x['career'], 'atlas': x['atlas'], 'medals': {}, 'won': x['roam']})
            same(got['passes'], expect['passes'], path='new player ' + x['tag']); same(got['how'], expect['how'], path='new player ' + x['tag'])
            assert got['from210'] == '' and 'Carried over from 2.10' not in got['how'].values(), x['tag']
        assert store[v.PASSES_KEY] and (book == 'atlas:' or len(v.load(store[v.PASSES_KEY])['passes']) == 5), (book, store[v.PASSES_KEY])
    for x in snaps:                                                  # one-off 2.10 reasons after the move: nothing more
        store = {}; v.save(v.migrate(store), store); store.update(x['save'])
        got = v.migrate(store)
        assert got['from210'] == '' and 'Carried over from 2.10' not in got['how'].values(), x['tag']
    # and a 2.10 player keeps the carry-over on every later start
    for x in [x for x in snaps if x['open']]:
        store = dict(x['save']); first = v.migrate(store); v.save(first, store)
        again = v.migrate(store); same(again['passes'], v.PASS_IDS); same(again['from210'], first['from210']); assert first['from210'], x['tag']
    won = [x for x in snaps if x['roam']]
    assert won and all(x['open'] for x in won)


def check_earn_and_text():
    # earn rules against a table worked out from the docstring, and the plain-words helpers
    rows = [({}, []), ({'saga': 16}, ['north']), ({'saga': 18}, ['glacier', 'north']), ({'saga': 21}, ['glacier', 'forest', 'north']),
            ({'saga': 39}, ['glacier', 'forest', 'north', 'south']), ({'atlas': 5}, []), ({'atlas': 6}, ['glacier']), ({'atlas': 9}, ['glacier', 'forest']),
            ({'atlas': 12}, ['glacier', 'forest', 'north']), ({'atlas': 18}, ['glacier', 'forest', 'north', 'south']),
            ({'career': 4}, []), ({'career': 5}, ['glacier']), ({'career': 6}, ['glacier', 'forest']), ({'career': 9}, ['glacier', 'forest', 'north']),
            ({'career': 21}, ['glacier', 'forest', 'north', 'south']), ({'medals': {'arolla': 2, 'lumiere': 1}}, ['glacier']),
            ({'medals': {'arolla': 2, 'kestrel': 2}}, []), ({'medals': {'kestrel': 1, 'asahi': 2, 'boreal': 3}}, ['forest', 'north']),
            ({'medals': {i: 2 for i in v.IDS[:6]}}, ['glacier', 'forest', 'south']), ({'medals': {'cairn': -4, 'boreal': 2.5}}, []),
            ({'won': True}, ['glacier', 'forest', 'north', 'south']), ({'won': 1}, []), ({'saga': '40', 'atlas': None}, []),
            ({'atlas': 10 ** 400}, ['glacier', 'forest', 'north', 'south']), ({'medals': {'boreal': 10 ** 400}}, ['north', 'south']),
            ({'saga': float('inf'), 'career': float('nan')}, []), ({'medals': [1, 2]}, []), ({'medals': 'x'}, []), (None, []), ([1], []), ('x', [])]
    for prog, want in rows:
        st = v.fresh(); got = [g['id'] for g in v.earn(st, prog)]
        same(got, want, path=repr(prog)[:80]); same(st['passes'], ['valley'] + want)
        v.next_pass(st, prog); v.next_text(st, prog)                 # never raises (OverflowError, AttributeError)
        assert v.earn(st, prog) == [] and v.earn(st, {}) == [] and st['passes'] == ['valley'] + want   # never twice, never taken away
        rt = v.load(v.to_json(st)); assert rt['passes'] == st['passes'] and rt['how'] == st['how'] and rt['saved']
    st = v.fresh()
    assert v.next_text(st, {}) == 'Next: the Glacier pass. The high faces of Arolla and Lumière, and the long roads home. Finish “Bib 41” at Arolla in Fall Line.'
    assert v.next_text(st, {'medals': {'boreal': 2}}).endswith('Win 1 more medal on Boreal pistes (2 of 3).')
    assert v.next_pass(st, {'career': 7}) == ('glacier', v.BY_ID['glacier']['ways'][3])   # due, but not yet earned
    assert v.next_text(st, {'saga': 15}).startswith('Next: the North Wind pass') and v.next_pass(v.load('{"passes":["glacier","forest"]}'), {'career': 7}) == ('north', v.BY_ID['north']['ways'][3])
    assert v.way_text(v.BY_ID['south']['ways'][2]) == 'Win 12 medals anywhere'
    assert v.way_text(v.BY_ID['forest']['ways'][2], {'medals': {'asahi': 1}}) == 'Win 2 more medals on Kestrel or Asahi pistes (1 of 3)'
    assert v.way_text(v.BY_ID['glacier']['ways'][3]) == 'Finish “December accounts” in One winter at Vento'
    for p in v.PASS_IDS: v.grant(st, p, 'x')
    assert v.next_pass(st, {}) == (None, None) and v.next_text(st, {}) == 'Every pass is yours. All nine mountains are open.'
    for bad in ('', 'x', '{"passes":"valley"}', '{"how":{}}', '[]', '{"step":1', 'null', '"x"'):
        b = v.load(bad); assert b['saved'] is False and b['passes'] == ['valley'], bad
    # one bad entry costs nothing else on the card
    for raw, want, how in (('{"passes":["north",["x"]],"how":{}}', ['valley', 'north'], ''), ('{"passes":["north",{"a":1},null,3]}', ['valley', 'north'], ''),
                           ('{"passes":["north"],"how":null}', ['valley', 'north'], ''), ('{"passes":["north"],"how":[]}', ['valley', 'north'], ''),
                           ('{"passes":["north","south"],"how":{"north":5,"south":"Fall Line won"},"from210":7}', ['valley', 'north', 'south'], '')):
        b = v.load(raw); assert b['saved'] and b['passes'] == want and b['how']['north'] == how and b['from210'] == '', (raw, b)
    st2 = v.migrate({v.PASSES_KEY: '{"passes":["north",{"a":1}],"how":{"north":"3 medals on Boreal"}}', v.OPEN_KEY: '1'})
    assert st2['passes'] == ['valley', 'north'] and st2['how']['north'] == '3 medals on Boreal' and st2['from210'] == '', st2
    assert v.load('{"passes":["south","valley","x"],"how":{"south":"Fall Line won"},"from210":"story"}') == \
        {'passes': ['valley', 'south'], 'how': {'valley': 'Everyone has one', 'south': 'Fall Line won'}, 'from210': 'story', 'saved': True}
    for n, m in enumerate(v.MOUNTAINS):
        for r, (name, metres) in enumerate(m[3]):
            t = v.locked_text(n, r); assert t.startswith(name + ' opens with the ') and t.endswith(' pass.'), t
    total = sum(metres for m in v.MOUNTAINS for _, metres in m[3])
    assert abs(sum(float(v.opens_text(p).split(', ')[1].split(' km')[0]) for p in v.PASS_IDS) - total / 1000) < .3


def json_texts():
    g = random.Random(7)
    base = ['0', '-0', '1', '-1', '1.5', '1e3', '1E+3', '1e-3', '-0.0e0', '01', '1.', '.5', '+1', '- 1', '1e', '0x10', BIG, '-' + BIG, HUGE,
            '1.' + '9' * 400, '1e400', '-1e400', '9007199254740993', '"a"', '"\\u00e9\\n\\t\\/\\"\\\\"', '"\\ud83d\\ude00"', '"\\ud800"',
            '"\\x41"', '"\\u12"', '"a\tb"', '"\u0661"', "'a'", 'true', 'false', 'null', 'True', 'nul', 'NaN', 'Infinity', '[]', '{}', '[1,]',
            '[,1]', '{"a":1,}', '{"a" 1}', '{a:1}', '{"a":1 "b":2}', '{"a":1,"a":2}', '{"__proto__":{"x":1}}', '[1 2]', ' \t\n\r[ 1 , {"b" : [ ] } ]\n',
            '\u00a01', '\ufeff1', '1\u2028', '', ' ', '[', ']', '{', '"', '"abc', '[[[]]]', '[[[]]', DEEP(20000), DEEP(20000, '1') + ']', '{"a":' * 5000 + '1' + '}' * 5000]
    out = list(base)
    pieces = ['{', '}', '[', ']', ',', ':', '"a"', '"b"', '1', '-2.5e1', 'true', 'null', ' ', '"\\u0041"', '0', '"']
    for _ in range(1500):                                            # random token soups: mostly invalid, some valid
        out.append(''.join(g.choice(pieces) for _ in range(g.randint(1, 9))))
    for _ in range(300):                                             # valid JSON of random shapes
        out.append(json.dumps(g.choice([{'a': [1, 2.5, None]}, [True, {'x': 'y'}], {'k': {'k': {'k': -0.0}}}, ['\u0661', '\u00e9'], 1e300])))
    return out


SIG_JS = r"""
const u16 = s => Array.from({length: s.length}, (_, i) => s.charCodeAt(i).toString(16)).join('.');
const sig = v => { const out = [], st = [['v', v]];
  while (st.length) { const [k, x] = st.pop();
    if (k === 't') { out.push(x); continue }
    if (x === null) out.push('n'); else if (x === true || x === false) out.push(String(x));
    else if (typeof x === 'number') { const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, x); out.push('d' + b.getBigUint64(0).toString(16)) }
    else if (typeof x === 'string') out.push('s' + u16(x));
    else if (Array.isArray(x)) { out.push('['); st.push(['t', ']']); for (let i = x.length - 1; i >= 0; i--) st.push(['v', x[i]]) }
    else { out.push('{'); st.push(['t', '}']); const ks = Object.keys(x).map(k => [u16(k), k]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
      for (let i = ks.length - 1; i >= 0; i--) { st.push(['v', x[ks[i][1]]]); st.push(['t', 'k' + ks[i][0]]) } } }
  return out.join(' ') };
"""


def _u16(s):
    b = s.encode('utf-16-be', 'surrogatepass')
    return '.'.join(format(int.from_bytes(b[i:i + 2], 'big'), 'x') for i in range(0, len(b), 2))


def sig(v):
    """The same walk as SIG_JS: a value's exact shape, doubles by their bits, strings by UTF-16 code units."""
    import struct
    out, st = [], [('v', v)]
    while st:
        k, x = st.pop()
        if k == 't': out.append(x); continue
        if x is None: out.append('n')
        elif x is True or x is False: out.append('true' if x else 'false')
        elif isinstance(x, float): out.append('d' + format(int.from_bytes(struct.pack('>d', x), 'big'), 'x'))
        elif isinstance(x, str): out.append('s' + _u16(x))
        elif isinstance(x, list):
            out.append('['); st.append(('t', ']')); st.extend(('v', y) for y in reversed(x))
        else:
            out.append('{'); st.append(('t', '}'))
            for u, key in sorted(((_u16(key), key) for key in x), reverse=True): st.append(('v', x[key])); st.append(('t', 'k' + u))
    return ' '.join(out)


def check_json_parse():
    # js_parse against JSON.parse: which texts are refused, and the exact value of every one taken (any depth)
    texts = json_texts()
    got = js(SIG_JS + "out(input.map(t => { let v; try { v = JSON.parse(t) } catch (e) { return null } return sig(v) }))", texts)
    for t, j in zip(texts, got):
        try: py = sig(v.js_parse(t))
        except ValueError: py = None
        same(j, py, path=repr(t)[:200])
    assert sum(j is not None for j in got) > 300 and sum(j is None for j in got) > 300


if __name__ == '__main__':
    main([check_mountains_and_coverage, check_json_parse, check_story_tables, check_atlas_always_open, check_unlock_rules, check_story_reading,
          check_real_saves, check_earn_and_text])
