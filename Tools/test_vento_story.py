"""Checks Tools/vento_story.py against the original JavaScript (AlpineWorld 2.10 src/saga.js, career.js, lesson.js) run in node.
Run: python Tools/test_vento_story.py   (needs node; see vento_jsref.py for where the JavaScript comes from)

What is compared: all the story data (both scripts line by line, the casts, parts, labels, drills, books); judge,
hint, month, tally, finale over grids; both story engines driven through whole playthroughs (every decision branch,
fails and retries, worse and better second tries, moving on, the lift lesson, stale and foreign handles, reloads,
broken and pre-lesson saves) with the view, the return value, the save text and the first-lesson signal compared
after every action; every lesson in the story ridden in node with the real physics.js and its pilot, done well and
with each fault the original tests use, then replayed through the Python LessonRun with the pilot's controls, the
coach's lines, the counter and the drill's state compared on every tick; and the drills fed made-up rides that
reach the branches a pilot never does; saves and arguments the game never makes (nesting deeper than Python's
recursion limit, huge numbers, == but not === values, fractional steps); and the JavaScript lines the module
docstring cites. The physics step itself is not compared (vento_physics.py has its own test):
the lesson replay takes the rider's state after each JS physics tick, and the course's centre, half width and
heading at exactly the points the lesson asked node for.
"""
import sys, os, json, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vento_jsref import run_js, same, rand, main, Skip, has_three, js_src
import vento_story as v

HEAD = """
const C=await src('career'), G=await src('saga'), L=await src('lesson')
const memory=(seed={})=>{const data=new Map(Object.entries(seed));return {getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,String(v)),data}}
"""


def fast_same(js, py, tol=1e-9, path='$'):
    """same(), with a quick exact pass first for the long per-tick streams."""
    if json.dumps(js) == json.dumps(py): return
    same(js, py, tol, path)


# ---------------------------------------------------------------------------------------------------------------
def check_data():
    js = run_js(HEAD + """
const pick=(b,ks)=>Object.fromEntries(ks.map(k=>[k,b[k]]))
out({cast:C.cast,members:C.members,majority:C.majority,roles:C.roles,careerScript:C.script,
  vento:pick(C.vento,['id','title','key','start','range','hold']),sagaKey:G.sagaKey,selection:G.selection,parts:G.parts,people:G.people,
  labels:G.labels,script:G.script,book:pick(G.book,['id','title','key','start','range','hold','unlock']),firstLesson:G.firstLesson,
  tries:L.tries,drills:L.drills,roles2:C.script.map((_,i)=>C.vento.role(i)),sagaRoles:G.script.map((_,i)=>G.book.role(i)),
  fitness:[0,10,20,21,50,79,80,100].map(form=>G.book.fitness({form}))})""")
    pick = lambda b, ks: {k: b[k] for k in ks}
    py = dict(cast=v.cast, members=v.members, majority=v.majority, roles=v.roles, careerScript=v.career_script,
              vento=pick(v.vento, ['id', 'title', 'key', 'start', 'range', 'hold']), sagaKey=v.sagaKey, selection=v.selection, parts=v.parts,
              people=v.people, labels=v.labels, script=v.script, book=pick(v.book, ['id', 'title', 'key', 'start', 'range', 'hold', 'unlock']),
              firstLesson=v.first_lesson, tries=v.tries, drills=v.drills, roles2=[v.vento['role'](i) for i in range(len(v.career_script))],
              sagaRoles=[v.book['role'](i) for i in range(len(v.script))], fitness=[v.book['fitness']({'form': f}) for f in (0, 10, 20, 21, 50, 79, 80, 100)])
    # Exactly: every string, every key, no extra keys on the Python side either.
    same(js, py)
    for name in ('careerScript', 'script', 'drills', 'people', 'cast'):
        assert json.dumps(js[name], ensure_ascii=False) == json.dumps(py[name], ensure_ascii=False), name
    n = sum(len(i.get('brief') or []) + sum(len(x) for x in (i.get('after') or {}).values()) + sum(len(o['reply']) for o in i.get('options', []))
            for i in v.script + v.career_script)
    print('     data: %d + %d script items, %d lines of dialogue, %d people, %d drills' % (len(v.script), len(v.career_script), n, len(v.people), len(v.drills)))


# ---------------------------------------------------------------------------------------------------------------
RULES = [None, {}, {'misses': 1}, {'misses': 0}, {'hits': 2}, {'hits': 0}, {'falls': 0}, {'falls': 2}, {'top': 45}, {'top': 30.5}, {'landings': 1},
         {'landings': 1, 'points': 700}, {'trap': 90}, {'medal': True}, {'misses': 1, 'medal': True}, {'gold': True}, {'cover': 70}, {'jolts': 1},
         {'jolts': 0}, {'time': 90}, {'time': 95}, {'time': 60.5}, {'falls': 1}, {'hits': 1}, {'misses': 1, 'trap': 105}, {'medal': False},
         {'gold': False, 'misses': 2}, {'top': 0}, {'cover': 0}, {'time': 0}, {'landings': 0}]


def results(seed, n):
    rng = rand(seed)
    pools = {'misses': [0, 1, 2, 3, 6, None, True], 'hits': [0, 1, 2, 3, None], 'falls': [0, 1, 2, None], 'top': [0, 8, 12.5, 12.6, 30, None],
             'landings': [0, 1, 2, None, False], 'points': [0, 699, 700, 5000, None], 'trap': [0, 25, 29.2, 40, None, False], 'medal': [-1, 0, 1, 2, None, False, True],
             'cover': [0, 69.9, 70, 90, None], 'jolts': [0, 1, 2, 5, None], 'time': [0, 59, 90, 95.5, 200, None]}
    out = [None, {}, {'finished': False}, {'finished': 1}, {'finished': True}, {'finished': 'yes'}]
    while len(out) < n:
        r = {'finished': True if rng() < .85 else [False, None, 1][int(rng() * 3)]}
        for k, pool in pools.items():
            if rng() < .55: r[k] = pool[int(rng() * len(pool))]
        out.append(r)
    return out


def check_judge_and_hint():
    res = results(11, 300)
    items = [{'need': a, 'best': b} for a in RULES for b in (None, {}, {'misses': 0}, {'medal': True}, {'gold': True}, {'trap': 90, 'misses': 1}, {'cover': 90})]
    js = run_js(HEAD + """
const all=[...C.script,...G.script].filter(i=>i.type==='job')
out({real:all.map(it=>input.res.map(r=>C.judge(it,r))),made:input.items.map(it=>input.res.map(r=>C.judge(it,r))),
  hints:[...all,...input.items,null,{},{need:null}].map(C.hint),
  lessons:all.map(it=>[L.liftResult(null),L.liftResult({grade:'perfect'}),L.liftResult({grade:'good',misses:1}),L.movedOn()].map(r=>C.judge(it,r)))})""",
                dict(res=res, items=items))
    jobs = [i for i in v.career_script + v.script if i['type'] == 'job']
    py = {'real': [[v.judge(it, r) for r in res] for it in jobs], 'made': [[v.judge(it, r) for r in res] for it in items],
          'hints': [v.hint(i) for i in jobs + items + [None, {}, {'need': None}]],
          'lessons': [[v.judge(it, r) for r in (v.lift_result(None), v.lift_result({'grade': 'perfect'}), v.lift_result({'grade': 'good', 'misses': 1}), v.moved_on())] for it in jobs]}
    same(js, py)
    tiers = {t for row in py['real'] + py['made'] for t in row}
    assert tiers == {'fail', 'ok', 'good'}, tiers
    print('     judge: %d items x %d results, %d hints' % (len(jobs) + len(items), len(res), len(py['hints'])))


def check_month_tally_finale():
    guests = list(range(0, 5001, 7)) + [610, 609.5, 1e-9, 2.5]
    states = [{'cash': c, 'votes': w} for c in (-18400, -1, 0, 1, 39999, 40000, 133700, 5e6) for w in range(-20, 81, 3)]
    js = run_js(HEAD + """
out({month:input.guests.map(C.month),tally:input.states.map(C.tally),finale:input.states.map(s=>C.finale(C.tally(s),s.cash)),
  views:input.states.map(s=>{const o={};C.vento.view(o,s,{type:'vote'});C.vento.view(o,{...s,guests:s.votes*40},{type:'close'});return o}),
  close:input.states.map(s=>{const t={...s,guests:Math.abs(s.votes)*31};C.vento.close(t);return t})})""", dict(guests=guests, states=states))
    def views(s):
        o = {}; v.vento['view'](o, s, {'type': 'vote'}); v.vento['view'](o, {**s, 'guests': s['votes'] * 40}, {'type': 'close'}); return o
    def close(s):
        t = {**s, 'guests': abs(s['votes']) * 31}; v.vento['close'](t); return t
    py = {'month': [v.month(g) for g in guests], 'tally': [v.tally(s) for s in states], 'finale': [v.finale(v.tally(s), s['cash']) for s in states],
          'views': [views(s) for s in states], 'close': [close(s) for s in states]}
    same(js, py)


# ---------------------------------------------------------------------------------------------------------------
# Whole playthroughs of both stories. The Python machine is driven by a seeded policy that looks at its own view;
# node then runs the same list of actions. After every action: the answer, the view (item by id), the save text
# and how often the first lesson was signalled.
PLAYER_JS = HEAD + """
const events=[]
globalThis.dispatchEvent=e=>{events.push(e.type);return true}
const clean=v=>v&&v.item?{...v,item:v.item.id}:v
function play(kind,actions){
  const mem=memory(),make=()=>kind==='saga'?G.createSaga(mem):C.createCareer(mem)
  let m=make(),last=null;events.length=0
  const outs=[]
  for(const a of actions){
    let r=null
    switch(a[0]){
      case 'view':r=clean(m.view());break
      case 'begin':r=last=m.begin(a[1]);break
      case 'finish':r=m.finish(a[1]==='last'?last:a[1]==='fake'?Object.freeze({id:'x'}):null,a[2]);break
      case 'choose':r=m.choose(a[1]);break
      case 'advance':r=m.advance();break
      case 'reset':m.reset();break
      case 'cancel':m.cancel();break
      case 'fitness':r=m.fitness();break
      case 'reload':m=make();break
      case 'put':mem.setItem(a[1],a[2]);m=make();break
      case 'moveOn':r=L.moveOn(m);break
      case 'liftDone':r=L.liftDone(m,a[1]);break
      case 'passed':r=G.firstLessonPassed(mem);break
    }
    outs.push([r??null,clean(m.view()),Object.fromEntries(mem.data),events.length])
  }
  return outs
}
out(input.map(([kind,actions])=>play(kind,actions)))
"""


class Player:
    def __init__(self, kind):
        self.kind, self.mem, self.events, self.last = kind, v.Memory(), [], None
        self.m = self.make()
        self.actions, self.outs = [], []

    def make(self):
        return v.create_saga(self.mem, lambda: self.events.append('alpineworld:first-lesson')) if self.kind == 'saga' else v.create_career(self.mem)

    @staticmethod
    def clean(view): return {**view, 'item': view['item']['id']}

    def do(self, *a):
        a = list(a); m = self.m; r = None
        k = a[0]
        if k == 'view': r = self.clean(m.view())
        elif k == 'begin': r = self.last = m.begin(a[1])
        elif k == 'finish': r = m.finish(self.last if a[1] == 'last' else {'id': 'x'} if a[1] == 'fake' else None, a[2])
        elif k == 'choose': r = m.choose(a[1])
        elif k == 'advance': r = m.advance()
        elif k == 'reset': m.reset()
        elif k == 'cancel': m.cancel()
        elif k == 'fitness': r = m.fitness()
        elif k == 'reload': self.m = self.make()
        elif k == 'put': self.mem.setItem(a[1], a[2]); self.m = self.make()
        elif k == 'moveOn': r = v.move_on(m)
        elif k == 'liftDone': r = v.lift_done(m, a[1])
        elif k == 'passed': r = v.first_lesson_passed(self.mem)
        self.actions.append(a)
        self.outs.append([r, self.clean(self.m.view()), dict(self.mem.data), len(self.events)])
        return r


ACE = {'finished': True, 'misses': 0, 'hits': 0, 'falls': 0, 'top': 5, 'trap': 40, 'points': 5000, 'landings': 5, 'medal': 0, 'cover': 100, 'jolts': 0, 'time': 60}
FAIL = {'finished': True, 'misses': 99, 'hits': 99, 'falls': 99, 'top': 99, 'trap': 0, 'points': 0, 'landings': 0, 'medal': -1, 'cover': 0, 'jolts': 99, 'time': 9999}


def scraped(it):
    n = it.get('need') or {}
    return {'finished': True, 'misses': n.get('misses', 0), 'hits': n.get('hits', 0), 'top': n.get('top', 0) / 3.6, 'landings': n.get('landings', 0),
            'cover': n.get('cover', 100), 'jolts': n.get('jolts', 0), 'medal': 2 if n.get('medal') else -1, 'points': 0, 'trap': 0, 'falls': 0, 'time': 0}


def playthrough(kind, seed, combo):
    """One seeded run through a whole story. combo picks every decision (digit k of the decision's place)."""
    rng = rand(seed)
    p = Player(kind)
    choices = [i['id'] for i in p.m.script if i['type'] == 'choice']
    pool = results(seed, 40)
    reset_done = False
    for _ in range(600):
        view = p.m.view(); it = view['item']
        x = rng()
        if x < .07:                                               # something out of turn
            noise = [('view',), ('fitness',), ('cancel',), ('advance',), ('choose', [-1, 0, 1, 3, 1.5][int(rng() * 5)]), ('begin', {'n': 9, 'r': 9, 'mode': 'x'}),
                     ('finish', 'fake', ACE), ('finish', 'none', ACE), ('finish', 'last', ACE), ('reload',), ('passed',), ('moveOn',), ('liftDone', None),
                     ('begin', {'n': it.get('n'), 'r': it.get('r'), 'mode': it.get('mode')})]
            p.do(*noise[int(rng() * len(noise))])
            continue
        if x < .075 and not reset_done and view['step'] < 6:
            reset_done = True; p.do('reset'); continue
        if it['type'] == 'job':
            if it.get('lesson') == 'lift':
                p.do('liftDone', [{'grade': 'perfect'}, {'grade': 'good', 'misses': 1}, None, {'grade': 'late'}, {'grade': 'good', 'slowed': True}][int(rng() * 5)])
                if rng() < .4: p.do('liftDone', {'grade': 'good'})
            else:
                spec = {'n': it['n'], 'r': it['r'], 'mode': it['mode']}
                y = rng()
                res = FAIL if y < .25 else scraped(it) if y < .5 else ACE if y < .7 else \
                    {'finished': True, 'misses': int(rng() * 4), 'time': 30 + rng() * 9} if it.get('lesson') else pool[int(rng() * len(pool))]
                p.do('begin', spec)
                out = p.do('finish', 'last', res)
                if p.m.s['stage'] == 'fail' and it.get('lesson') and rng() < .5: p.do('moveOn')
                if p.m.s['stage'] == 'debrief' and rng() < .3:            # a second try, better or worse
                    p.do('begin', spec); p.do('finish', 'last', [FAIL, ACE, scraped(it)][int(rng() * 3)])
        elif it['type'] == 'choice' and p.m.s['stage'] == 'brief':
            if rng() < .2: p.do('choose', len(it['options']))
            i = choices.index(it['id'])
            p.do('choose', combo // 3 ** i % len(it['options']))
        if p.m.s['stage'] == 'debrief' or it['type'] not in ('job', 'choice'):
            if not p.do('advance') and it['type'] in ('vote', 'end'): break
    for a in (('advance',), ('view',), ('reload',), ('passed',), ('fitness',), ('cancel',)): p.do(*a)
    return p


def career_saves():
    key = v.vento['key']
    ok = {'step': 3, 'stage': 'debrief', 'tier': '', 'pick': 1, 'cash': -18400, 'guests': 610, 'votes': 9, 'picks': {'christmas': 1}, 'tiers': {'first': 'good'}}
    raws = ['', 'null', '5', '[]', '{}', '{', 'NaN', '"text"', json.dumps(ok), json.dumps({**ok, 'cash': -18400.0, 'step': 3.0}),
            json.dumps({**ok, 'stage': 'done'}), json.dumps({**ok, 'tier': 'bad'}), json.dumps({**ok, 'pick': 1.5}), json.dumps({**ok, 'cash': 6e6}),
            json.dumps({**ok, 'guests': -1}), json.dumps({**ok, 'votes': 80}), json.dumps({**ok, 'votes': 81}), json.dumps({**ok, 'picks': None}),
            json.dumps({**ok, 'picks': []}), json.dumps({**ok, 'tiers': 'x'}), json.dumps({**ok, 'step': 22}), json.dumps({**ok, 'step': -1}),
            json.dumps({**ok, 'pick': 3}), json.dumps({**ok, 'pick': -1}), json.dumps({**ok, 'step': 1, 'tier': 'good'}), json.dumps({**ok, 'step': 1, 'tier': ''}),
            json.dumps({**ok, 'step': 0, 'tier': 'ok'}), json.dumps({**ok, 'step': 4, 'stage': 'debrief'}), json.dumps({**ok, 'step': 4, 'stage': 'brief'}),
            json.dumps({**ok, 'step': 21, 'stage': 'brief'}), json.dumps({**ok, 'step': 2, 'stage': 'fail', 'tier': ''}),
            json.dumps({**ok, 'picks': {'christmas': 5, 'subsidy': 1.0, 'assembly': '1', 'first': 0}, 'tiers': {'first': 'ok', 'poles': 'fail', 'christmas': 'good', 'x': 'ok'}}),
            json.dumps({**ok, 'extra': [1, 2]}), json.dumps({**ok, 'cash': True}), json.dumps({**ok, 'step': '3'})]
    return [(key, r) for r in raws]


def saga_saves():
    key = v.sagaKey
    old = lambda n, **k: {'step': n, 'stage': 'brief', 'tier': '', 'pick': -1, 'form': 60, 'points': 0, 'picks': {}, 'tiers': {}, **k}
    raws = [json.dumps(old(n)) for n in range(-1, 36)]
    raws += [json.dumps(old(n, stage='debrief', tier='good')) for n in (0, 3, 8, 15, 20, 30, 33)]
    raws += [json.dumps(old(18, stage='debrief', pick=2, picks={'knee': 2, 'school': 1})), json.dumps(old(21, tiers={'road': 'good'})),
             json.dumps(old(0, tiers={'box': 'good'})), json.dumps(old(2, at='box')), json.dumps(old(0, at='box', stage='debrief', tier='good')),
             json.dumps(old(5, at='nope')), json.dumps(old(5, at=7)), json.dumps(old(40)), json.dumps(old(40, floor=3)), json.dumps(old(1, at='cones', floor=9)),
             json.dumps(old(1, at='cones', floor=-2)), json.dumps(old(1, at='cones', floor=2.5)), json.dumps(old(1, at='cones', floor=2.0)),
             json.dumps(old(1, at='end', points=250, floor=4)), json.dumps(old(1, at='pick', points=250)), json.dumps(old(1, at='again')),
             json.dumps(old(1, at='lumiere', stage='debrief', tier='good')), json.dumps(old(1, at='box', tiers='x')), json.dumps(old(3.5)),
             json.dumps(old(1, at='button', stage='fail')), json.dumps({'step': 2}), 'null', '[]', '{', '7', json.dumps(old(48, at='end'))]
    return [(key, r) for r in raws]


def saves_run(kind, saves):
    """Each save put in storage, the story reloaded on it, then moved on a little so it is written back."""
    p = Player(kind)
    for key, raw in saves:
        p.do('put', key, raw)
        p.do('passed')
        it = p.m.view()['item']
        if it['type'] == 'job':
            p.do('begin', {'n': it['n'], 'r': it['r'], 'mode': it['mode']}); p.do('finish', 'last', ACE)
        elif it['type'] == 'choice': p.do('choose', 0)
        p.do('advance'); p.do('reload')
    return p


def compare_players(players):
    js = run_js(PLAYER_JS, [[p.kind, p.actions] for p in players])
    n = 0
    for p, outs in zip(players, js):
        assert len(outs) == len(p.outs)
        for i, (a, b) in enumerate(zip(outs, p.outs)):
            fast_same(a, b, path='%s action %d %s' % (p.kind, i, json.dumps(p.actions[i])[:200]))
            # The save is the same text, byte for byte.
            assert a[2] == b[2], ('save text', p.kind, i, a[2], b[2])
        n += len(outs)
    return n


def check_vento_playthroughs():
    players = [playthrough('vento', 100 + k, k) for k in range(27)] + [playthrough('vento', 200 + k, 26 - k) for k in range(6)] + [saves_run('vento', career_saves())]
    n = compare_players(players)
    ends = {(p.outs[-1][1].get('result') or {}).get('kept') for p in players[:-1]}
    banks = {(p.outs[-1][1].get('result') or {}).get('bank') for p in players[:-1]}
    assert ends == {True, False}, ends
    assert len(banks) >= 2, banks                                # the -2 of an overdraft is in check_month_tally_finale
    print('     vento: %d playthroughs, %d actions, votes kept %s, bank %s' % (len(players), n, sorted(ends), sorted(banks)))


def check_saga_playthroughs():
    players = [playthrough('saga', 300 + k, k) for k in range(24)] + [playthrough('saga', 400 + k, 23 - k) for k in range(6)] + [saves_run('saga', saga_saves())]
    n = compare_players(players)
    reached = {o[1]['item'] for p in players for o in p.outs}
    missing = {i['id'] for i in v.script} - reached
    assert not missing, missing
    skipped = sum(1 for p in players[:-1] if 'pick' not in {o[1]['item'] for o in p.outs})
    assert 0 < skipped < len(players) - 1, skipped              # the coaches' pick is skipped on enough points, and ridden without
    assert any(o[3] for p in players for o in p.outs)            # the first-lesson signal was sent
    print('     saga: %d playthroughs, %d actions, every item reached, pick skipped in %d' % (len(players), n, skipped))


# ---------------------------------------------------------------------------------------------------------------
# Steps and floors stageAt() is never given by the game: slice() cuts a fraction toward zero, NaN is 0, Infinity the
# whole script; Math.max() reads a string or true as a number.
ODD_STEPS = [[2.5], [1e9], ['inf'], ['-inf'], ['nan'], [7.9999], [-0.5], ['3'], [' 12 '], [True], [None], [[9]], ['x'], [12.99, 2.5],
             [12, '3'], [12, True], [3, None], [40, 1.5], [9.5, '1']]

def check_stage_at_and_first_lesson():
    raws = [None, '', '{', 'null', '[]', '5', '{"step":0}', '{"step":0,"stage":"debrief"}', '{"step":1}', '{"step":-1}', '{"step":2}', '{"step":0.5}',
            '{"step":0,"at":"box","stage":"debrief"}', '{"step":0,"at":"button"}', '{"step":9,"at":"box"}', '{"step":9,"at":"nope"}', '{"step":0,"tiers":{"box":"ok"}}',
            '{"step":0,"tiers":{"box":""}}', '{"step":0,"tiers":{"box":{}}}', '{"step":0,"tiers":{"box":0}}', '{"step":0,"tiers":"box"}', '{"step":0,"at":5}',
            '{"step":"1"}', '{"step":true}', '{"step":0,"stage":"fail","tiers":{"box":[]}}']
    js = run_js(HEAD + """
const steps=[];for(let s=-2;s<=G.script.length+2;s++)for(let f=0;f<=4;f++)steps.push(G.stageAt(s,f))
const num=x=>typeof x==='string'&&/^-?(inf|nan)$/.test(x)?Number(x.replace('inf','Infinity').replace('nan','NaN')):x
const odd=ODD.map(([s,f])=>f===undefined?G.stageAt(num(s)):G.stageAt(num(s),num(f)))
out({steps,odd,first:G.firstLesson,passed:input.map(raw=>G.firstLessonPassed(memory(raw==null?{}:{[G.sagaKey]:raw}))),
  broken:G.firstLessonPassed({getItem(){throw Error('x')}})})""".replace('ODD', json.dumps(ODD_STEPS)), raws)
    class Broken:
        def getItem(self, k): raise RuntimeError('x')
    num = lambda x: float(x.replace('inf', 'Infinity')) if isinstance(x, str) and x.strip('-') in ('inf', 'nan') else x
    py = {'steps': [v.stage_at(s, f) for s in range(-2, len(v.script) + 3) for f in range(5)], 'first': v.first_lesson,
          'odd': [v.stage_at(num(st[0])) if len(st) < 2 else v.stage_at(num(st[0]), num(st[1])) for st in ODD_STEPS],
          'passed': [v.first_lesson_passed(v.Memory({} if raw is None else {v.sagaKey: raw})) for raw in raws], 'broken': v.first_lesson_passed(Broken())}
    same(js, py)
    assert True in py['passed'] and False in py['passed']


def check_cut():
    rng = rand(5)
    items = [{}, {'until': .2}, {'crash': .62}, {'until': .64}, {'crash': .5, 'until': .2}, {'crash': 0, 'until': .3}]
    cases = []
    for it in items:
        for _ in range(25):
            r = {'d': rng() * 1000, 'time': rng() * 90, 'yaw': [0, -0.3, .4, 0.0][int(rng() * 4)], 'falls': int(rng() * 3), 'ended': rng() < .1, 'wobble': 0, 'down': 0}
            if rng() < .3: r['cut'] = r['time'] - rng() * 4
            if rng() < .1: r['cut'] = 0
            cases.append([it, r, 1000 * (.5 + rng())])
    js = run_js(HEAD + """
out(input.map(([it,r,len])=>{const ev=[];const seq=[];for(let k=0;k<4;k++){G.cut(r,{length:len},it,e=>ev.push(e));seq.push({...r});r.time+=1;r.d+=40}return [seq,ev]}))""", cases)
    py = []
    for it, r, ln in cases:
        r = dict(r); ev = []; seq = []
        for _ in range(4):
            v.cut(r, {'length': ln}, it, lambda e: ev.append(e)); seq.append(dict(r)); r['time'] += 1; r['d'] += 40
        py.append([seq, ev])
    same(js, py)


def check_lines_and_lift():
    """LessonRun.line for every key of every lesson (and the plain lines), on skis and on a board."""
    keys = sorted({k for i in v.script if i.get('lesson') for k in list(i['say']) + list(i['board'])} | set(v.plain) | {'nothing'})
    lessons = [i['id'] for i in v.script if i.get('lesson') in v.drills] + ['__bare']
    ms = [None, {}, {'grade': 'perfect'}, {'grade': 'good', 'misses': 0, 'slowed': False}, {'grade': 'good', 'misses': 1}, {'grade': 'good', 'slowed': True},
          {'grade': 'late'}, {'grade': ''}, {'grade': 'perfect', 'misses': 0.0}]
    js = run_js(HEAD + """
const c={length:600,rolls:[{d:200,x:1},{d:420,x:-2}],center:d=>0,half:d=>9,direction:d=>0}
const find=id=>id==='__bare'?{lesson:'stop'}:G.script.find(i=>i.id===id)
out({lines:input.lessons.map(id=>[false,true].map(board=>{const run=new L.LessonRun(c,find(id),{board});
    return [run.who,run.name,run.tip,input.keys.map(k=>[0,1,2,3,7].map(n=>run.line(k,n)))]})),
  lift:input.ms.map(L.liftResult),moved:L.movedOn(),
  start:[null,{},{lesson:'lift'},{lesson:'nope'},G.script[3]].map(it=>L.startLesson(it,c,{},false)),
  started:L.startLesson(G.script[0],c,{tech:0},true).who,tech:[-1,0,1,3,undefined,4,2.5].map(t=>{const r={tech:t};new L.LessonRun(c,G.script[13]).begin(r);return r.tech??'none'})})""",
                dict(lessons=lessons, keys=keys, ms=ms))
    c = {'length': 600, 'rolls': [{'d': 200, 'x': 1}, {'d': 420, 'x': -2}], 'center': lambda d: 0, 'half': lambda d: 9, 'direction': lambda d: 0}
    find = lambda id: {'lesson': 'stop'} if id == '__bare' else next(i for i in v.script if i['id'] == id)
    def lines(id, board):
        run = v.LessonRun(c, find(id), board)
        return [run.who, run.name, run.tip, [[run.line(k, n) for n in (0, 1, 2, 3, 7)] for k in keys]]
    def tech(t):
        r = {'tech': t} if t is not None else {}
        v.LessonRun(c, v.script[13]).begin(r)
        return r.get('tech', 'none')
    py = {'lines': [[lines(id, b) for b in (False, True)] for id in lessons], 'lift': [v.lift_result(m) for m in ms], 'moved': v.moved_on(),
          'start': [v.start_lesson(it, c, {}, False) for it in (None, {}, {'lesson': 'lift'}, {'lesson': 'nope'}, v.script[3])],
          'started': v.start_lesson(v.script[0], c, {'tech': 0}, True).who, 'tech': [tech(t) for t in (-1, 0, 1, 3, None, 4, 2.5)]}
    same(js, py)


def memo_course(length, rolls, log):
    table = {k: {d: x for d, x in pairs} for k, pairs in log.items()}
    def fn(k):
        def at(d):
            try: return table[k][d]
            except KeyError: raise AssertionError('the port asked the course for %s(%r), which the JavaScript never did' % (k, d))
        return at
    return {'length': length, 'rolls': rolls, 'center': fn('center'), 'half': fn('half'), 'direction': fn('direction')}


COURSE_JS = """
const {makeCourse}=await src('trails'), {parseDay}=await src('day'), P=await src('physics')
// The course as the lesson sees it, with every question it asks written down.
function wrap(c){const log={center:new Map(),half:new Map(),direction:new Map()};const w={length:c.length,rolls:c.rolls.map(o=>({d:o.d,x:o.x}))}
  for(const k in log)w[k]=d=>{const v=c[k](d);log[k].set(d,v);return v}
  return {w,log:()=>Object.fromEntries(Object.entries(log).map(([k,m])=>[k,[...m]]))}}
const courseOf=it=>makeCourse(it.n,it.r,{},it.mode,parseDay(it.day))
const drillState=d=>{const o={};for(const k of ['state','k','fails','fault','count','clock','g','told','rest','idle','marked','spoiled','early','side','arc','arcs','why','flew','flight','land','was','v0','pd','px','falls','weak','say','of','stations'])o[k]=d[k];return o}
"""


def drill_state(d):
    o = {k: getattr(d, k) for k in ('state', 'k', 'fails', 'fault', 'count', 'clock', 'g', 'told', 'rest', 'idle', 'marked', 'spoiled', 'early', 'side', 'arc',
                                    'arcs', 'why', 'flew', 'flight', 'land', 'was', 'v0', 'pd', 'px', 'falls', 'say', 'of', 'stations')}
    if hasattr(d, 'weak'): o['weak'] = d.weak      # set only once a side has been found guarded
    return o


def check_layout():
    """layout() for every drill on the course of every lesson in the story, with the whole piste and with less of it."""
    ids = [i['id'] for i in v.script if i.get('lesson') in v.drills] + ['road', 'befana', 'watch']
    js = run_js(HEAD + COURSE_JS + """
out(input.map(id=>{const it=G.script.find(i=>i.id===id),c=courseOf(it),{w,log}=wrap(c),ends=[c.length,c.length*.5,c.length*.3,400,250,90]
  const lay=Object.entries(L.drills).map(([k,def])=>ends.map(e=>L.layout(def,w,e)))
  return {length:c.length,rolls:w.rolls,lay,log:log()}}))""", ids)
    n = 0
    for rec in js:
        c = memo_course(rec['length'], rec['rolls'], rec['log'])
        ends = [rec['length'], rec['length'] * .5, rec['length'] * .3, 400, 250, 90]
        py = [[v.layout(d, c, e) for e in ends] for d in v.drills.values()]
        same(rec['lay'], py)
        n += sum(len(x) for row in py for x in row)
    print('     layout: %d courses x %d drills x 6 ends, %d tries set out' % (len(ids), len(v.drills), n))


# ---------------------------------------------------------------------------------------------------------------
# Lessons ridden in node with the real physics.js, then replayed through the Python LessonRun tick by tick.
F = ['d', 'x', 'yaw', 'speed', 'contact', 'down', 'falls', 'slip', 'air', 'land', 'tuck', 'time', 'ended', 'result', 'tech', 'crash']
RIDE_JS = HEAD + COURSE_JS + """
const F=%s
const snap=r=>F.map(k=>k==='crash'?!!r.crash:r[k]===undefined?null:r[k])
const {sin,sign}=Math
// The faults tests/lesson.test.js bends the pilot with.
const bads={
  over:u=>({...u,brake:false}), steer0:u=>({...u,steer:0}),
  stop:(u,r,run)=>({...u,brake:r.d>run.drill.station?.d0&&r.time%%4<1.6}),
  fastair:u=>({...u,brake:false,tuck:true}), nojump:u=>({...u,jump:false}),
  early:(u,r,run)=>({...u,brake:r.d>run.drill.station?.d0+30&&r.d<run.drill.station?.box0||u.brake}),
  rhythm:(u,r)=>({...u,steer:sign(sin(r.time*Math.PI/1.9))}),
  skid:(u,r)=>{r.tech=2;return u}, straight:u=>({...u,brake:false,steer:0}),
  stood:(u,r)=>({...u,tuck:sin(r.time*.8)>-.3}), brake:(u,r)=>({...u,brake:r.time%%2<.7}), fastturn:u=>({...u,steer:0,brake:false}),
  fall:(u,r,run)=>{if(!run.fell&&run.drill.station&&r.d>run.drill.station.d0+10){run.fell=1;r.falls++}return u}, sit:(u,r,run)=>({...u,brake:true})}
function ride({id,board=false,form=.6,bad=null,area=0,care=1,assist=true}){
  const base=G.script.find(i=>i.id===id),it=area?{...base,area}:base,c=courseOf(it),r=P.spawn(c,board)
  r.form=form;r.tech=G.stageAt(G.script.indexOf(base))
  const {w,log}=wrap(c),run=new L.LessonRun(w,it,{board}).begin(r)
  const r0=snap(r),ticks=[];let prev=r0.slice(),hud0=run.hud(r)
  for(let i=0;i<120*300&&!r.ended;i++){
    const pu=run.pilot(r,care);let u=pu
    if(bad)u=bads[bad](u,r,run)
    const said=[],asked={...pu},fed=u===pu?null:{steer:u.steer,brake:!!u.brake,tuck:!!u.tuck,jump:!!u.jump}   // copies: physics.js clears u.jump
    run.tick(r,c,u,P.step,assist,(name,v)=>{if(name==='work')said.push(v)})
    const s=snap(r),delta=[];for(let k=0;k<F.length;k++)if(!Object.is(s[k],prev[k]))delta.push([k,s[k]]);prev=s
    const d=run.drill
    ticks.push([delta,asked,fed,said,run.hud(r),
      [d.state,d.k,d.fails,d.count,d.fault,d.g,d.why,d.side,run.over,run.opened,run.again??null,run.last,run.failed]])
  }
  return {r0,hud0,ticks,log:log(),length:c.length,rolls:w.rolls,end:{result:run.result(),score:run.score(),summary:run.summary(),report:run.report(),
    passed:run.passed,name:run.name,tip:run.tip,who:run.who,kind:run.kind,drill:drillState(run.drill)}}
}
out(input.map(ride))
""" % json.dumps(F)


def replay(spec, rec):
    base = next(i for i in v.script if i['id'] == spec['id'])
    it = {**base, 'area': spec['area']} if spec.get('area') else base
    c = memo_course(rec['length'], rec['rolls'], rec['log'])
    ticks = rec['ticks']
    pos = [0]
    def physics(r, c_, u, dt, assist, emit, o):          # the JavaScript physics, as it went
        for k, x in ticks[pos[0]][0]: r[F[k]] = x
    r = dict(zip(F, rec['r0']))
    run = v.LessonRun(c, it, spec.get('board', False), physics=physics)
    # start_lesson's begin happened in node before the first snapshot; this checks the same stage comes out.
    r_tech = r['tech']; r['tech'] = v.stage_at(v.script.index(base)); run.begin(r)
    assert r['tech'] == r_tech, (spec, r['tech'], r_tech)
    assert run.hud(r) == rec['hud0'], (run.hud(r), rec['hud0'])
    where = '%s' % json.dumps(spec)
    faults = set()
    for i, (delta, pu, fed, said, hud, key) in enumerate(ticks):
        pos[0] = i
        u = run.pilot(r, spec.get('care', 1))
        fast_same(pu, u, path='%s tick %d pilot' % (where, i))
        got = []
        run.tick(r, c, fed or pu, 1 / 120, spec.get('assist', True), lambda name, x: got.append(x) if name == 'work' else None)
        d = run.drill
        fast_same([said, hud, key], [got, run.hud(r), [d.state, d.k, d.fails, d.count, d.fault, d.g, d.why, d.side, run.over, run.opened, run.again, run.last, run.failed]],
                  path='%s tick %d' % (where, i))
        if d.fault: faults.add(d.fault)
    e = rec['end']
    same(e['drill'], drill_state(run.drill))
    same({k: e[k] for k in ('result', 'score', 'summary', 'report', 'passed', 'name', 'tip', 'who', 'kind')},
         dict(result=run.result(), score=run.score(), summary=run.summary(), report=run.report(), passed=run.passed, name=run.name, tip=run.tip, who=run.who, kind=run.kind))
    return len(ticks), run, faults


RIDES_WELL = [dict(id=i['id'], board=b, form=f) for i in v.script if i.get('lesson') in v.drills for b, f in ((False, .6), (True, 1))]
RIDES_BAD = [dict(id='box', bad='over'), dict(id='box', bad='over', board=True), dict(id='cones', bad='steer0'), dict(id='snake', bad='stop'),
             dict(id='roller', bad='fastair'), dict(id='roller', bad='nojump', board=True), dict(id='spray', bad='early'), dict(id='corridor', bad='rhythm'),
             dict(id='arcs', bad='skid'), dict(id='pitch', bad='straight'), dict(id='stopagain', bad='early', board=True), dict(id='edges', bad='skid', board=True),
             dict(id='trap', bad='stood'), dict(id='together', bad='brake'), dict(id='same', bad='fastturn'), dict(id='cones', bad='fall'),
             dict(id='spray', bad='sit'), dict(id='corridor', care=0), dict(id='trap', bad='stood', board=True, form=.35),
             dict(id='box', area=.18), dict(id='snake', area=.5, board=True), dict(id='rocca', assist=False), dict(id='same', bad='fall', board=True),
             dict(id='spray', bad='fastturn', area=.6), dict(id='trap', area=.45, board=True)]     # area rides past the first lessons: ridden at the story's stage


def rides(specs, label):
    recs = run_js(RIDE_JS, specs)
    n, outcomes, missed = 0, {}, set()
    for spec, rec in zip(specs, recs):
        k, run, faults = replay(spec, rec)
        n += k; missed |= faults
        outcomes.setdefault(run.drill.state, []).append(spec['id'])
    print('     %s: %d rides, %d ticks compared, drill ended %s, tries missed for %s' % (label, len(specs), n, {s: len(x) for s, x in outcomes.items()}, sorted(missed)))
    return outcomes, missed


def check_lessons_ridden_well():
    out, missed = rides(RIDES_WELL, 'ridden well')
    assert set(out) == {'pass'}, out


def check_lessons_ridden_badly():
    out, missed = rides(RIDES_BAD, 'ridden badly')
    assert 'fail' in out and len(out['fail']) >= 8, out           # 'run' is a ride whose piste ran out before its third try
    assert {'over', 'inside', 'stop', 'fast', 'ground', 'early', 'skid', 'stood', 'fall'} <= missed, missed


# ---------------------------------------------------------------------------------------------------------------
# Made-up rides fed straight to Drill.feed on a plain course (straight, 9 m half width), for the branches the pilot
# never takes: falls, sitting short or wide, cones hit, the lane left, rhythm, uneven sides, the jump's air and landing.
PLAIN_C = {'length': 1400, 'rolls': [{'d': 240, 'x': 1.5}, {'d': 520, 'x': -2}, {'d': 800, 'x': 0}, {'d': 1300, 'x': 0}],
           'center': lambda d: 0, 'half': lambda d: 9, 'direction': lambda d: 0}


def made_up(kind_name, seed, dt=1 / 30):
    """A seeded ride for one drill, generated with the Python drill watching (it stops a little after the drill ends)."""
    rng = rand(seed)
    def_ = v.drills[kind_name]; kind = def_['kind']
    drill = v.Drill(def_, PLAIN_C, False, None)
    r = {'d': 0.0, 'x': 0.0, 'yaw': 0.0, 'speed': 0.0, 'contact': True, 'down': 0, 'falls': 0, 'slip': 0.0, 'air': 0.0, 'land': 0.0, 'tuck': 1.0, 'time': 0.0}
    top = 2 + rng() * (24 if kind in ('hold', 'stop') else 16)
    if kind == 'air': top = 2.5 + rng() * 10
    amp, period, lean = rng() * .7, [.5, .7, 1.2, 2, 3.5][int(rng() * 5)] * (.8 + .4 * rng()), .4 + rng() * 1.4
    slipK, pause = rng() * .6, [rng() * 30, 1 + rng() * 4]
    xoff = (rng() - .5) * (14 if rng() < .3 else 4)
    if kind == 'gates' and rng() < .3: xoff, amp = def_['off'] * (1 if rng() < .5 else -1) + (rng() - .5) * .6, 0   # straight at a cone
    fall_at = rng() * 40 if rng() < .2 else -1
    seq, t, stop_at, wait, brake_len, after = [], 0.0, None, 0, 0, 0
    jump = [rng() * 2.2 if rng() < .75 else 0, rng()]            # seconds in the air off the lip, how hard it lands
    stand = [rng() * 3, .2 + rng() * 2]
    for i in range(int(90 / dt)):
        t += dt
        s = drill.station
        u = {'steer': 0, 'brake': False, 'tuck': False, 'jump': False}
        target = top
        if kind == 'stop' and s:
            if stop_at is None: stop_at = s['box0'] + (rng() - .4) * 28; wait = rng() * 9
            if r['d'] + r['speed'] ** 2 / 14 >= stop_at: target = 0; u['brake'] = True
            if rng() < .01: u['brake'] = True
            if r['speed'] == 0:
                wait -= dt
                if wait < 0: stop_at = None; target = top
        if kind == 'hold':
            u['brake'] = rng() < .004
            r['tuck'] = 0.0 if (t % (stand[0] + stand[1] + 1)) < stand[1] else 1.0
        if kind == 'turns':
            u['brake'] = rng() < .02 or (rng() < .3 and r['speed'] > top - 1)
            if pause[0] < t < pause[0] + pause[1]: target = 0
        r['speed'] = max(0.0, r['speed'] + max(-8 * dt, min(3 * dt, target - r['speed'])))
        if kind == 'turns':
            w = math.sin(t * math.pi / period)
            r['yaw'] = amp * w * (lean if w > 0 else 1)
            r['slip'] = abs(w) * slipK
        elif kind == 'gates':
            r['x'] = xoff + amp * 9 * math.sin(r['d'] * math.pi / (def_['gap'] * (.6 + lean)))
        else:
            r['x'] = xoff
        if kind == 'air' and s:
            lip = s['lip']
            if lip <= r['d'] < lip + jump[0] * r['speed'] + .1 and r['speed'] > 0:
                r['contact'] = False; r['air'] = (r['d'] - lip) / max(r['speed'], .1)
            elif not r['contact']:
                r['contact'] = True; r['land'] = jump[1]
            else:
                r['air'] = 0.0
        r['d'] += r['speed'] * math.cos(r['yaw']) * dt
        if kind != 'gates': r['x'] += r['speed'] * math.sin(r['yaw']) * dt * (kind == 'turns')
        r['time'] = t
        if fall_at >= 0 and t > fall_at: r['falls'] += 1; r['down'] = 1; fall_at = -1
        elif r['down'] > 0: r['down'] = max(0, r['down'] - dt)
        drill.feed(r, u, dt)
        seq.append([dict(r), u])
        if drill.state != 'run':
            after += 1
            if after > 5: break
    return seq


def check_drills_made_up():
    rides = [(k, 1000 * j + i) for j, k in enumerate(v.drills) for i in range(16)]
    seqs = [made_up(k, s) for k, s in rides]
    js = run_js(HEAD + """
const c={length:1400,rolls:[{d:240,x:1.5},{d:520,x:-2},{d:800,x:0},{d:1300,x:0}],center:d=>0,half:d=>9,direction:d=>0}
const drillState=d=>{const o={};for(const k of ['state','k','fails','fault','count','clock','g','told','rest','idle','marked','spoiled','early','side','arc','arcs','why','flew','flight','land','was','v0','pd','px','falls','weak','say','of','stations'])o[k]=d[k];return o}
out(input.rides.map(([k],n)=>{const d=new L.Drill(L.drills[k],c,{board:n%%2===1});const seq=input.seqs[n]
  return seq.map(([r,u],i)=>[d.feed(r,u,1/30),d.progress(r),i%%40===0||i===seq.length-1?structuredClone(drillState(d)):null])}))""".replace('%%', '%'),
                dict(rides=rides, seqs=seqs))
    faults, n = set(), 0
    for (k, s), seq, out in zip(rides, seqs, js):
        d = v.Drill(v.drills[k], PLAIN_C, (rides.index((k, s))) % 2 == 1)
        for i, ((r, u), (feed, prog, st)) in enumerate(zip(seq, out)):
            got = d.feed(r, u, 1 / 30)
            fast_same([feed, prog], [got, d.progress(r)], path='%s/%d tick %d' % (k, s, i))
            if got['say']: faults.add(got['say']['key'])
            if st is not None: same(st, drill_state(d), path='%s/%d tick %d state' % (k, s, i))
            n += 1
    want = set(v.plain) - {'open', 'again', 'end'}            # every line a drill can ask for, bar the ones the lesson run says itself
    assert want <= faults, sorted(want - faults)
    print('     made up: %d rides, %d ticks, faults reached %s' % (len(rides), n, sorted(faults)))

# ---------------------------------------------------------------------------------------------------------------
DEEP_LIST = '[' * 3000 + ']' * 3000
DEEP_DICT = '{"a":' * 2500 + '{"b":"\\udc00"}' + '}' * 2500
# JSON.parse then JSON.stringify, as _parse/_stringify (and the no-recursion reader) do it: deep, odd and broken texts.
JSON_TEXTS = [DEEP_LIST, DEEP_DICT, '[' * 2000 + '1,{"x":[2,3]},-0,1e400,"\\ud83d\\ude00"' + ']' * 2000, '{"a":' * 1500 + '[]' + '}' * 1500,
              '[' * 3000 + ']' * 2999, '{"a":' * 1500 + '[}' + '}' * 1500, '[' * 2500 + 'NaN' + ']' * 2500, '[' * 2500 + '01' + ']' * 2500,
              '{}', '[]', ' [1, 2.5 , -0, 1E+2,1e-7, 12345678901234567890, 1e400,-1e400 ] ', ' { "b" : 1 , "a":[true,false,null], "b":2, "1":0 } ',
              '"\\ud800"', '["\\udc00x\\ud83d\\ude00", "\\u0001\\n\\"\\\\", "é"]', '[01]', '[1,]', '{"a":1,}', 'NaN', '[Infinity]', '"\x01"', '1 2',
              '', '[', '{"a"}', '-', '1.', '.5', '\ufeff1', ' 7 ', 'true', 'nul', '[\u00a01]', '{"__a":{"2":1,"0":2,"x":3,"10":4}}']

GOOD_RUN = {'finished': True, 'misses': 0, 'hits': 0, 'falls': 0, 'top': 1, 'landings': 9, 'points': 9e9, 'trap': 99, 'medal': 0, 'cover': 100, 'jolts': 0, 'time': 1}

def check_js_edges():
    """Inputs the game never makes, where Python and JS differ unless the port does JS's own thing: numbers too big
    for a double or with thousands of digits in a save, JSON's way of writing numbers, odd argument types to
    choose(), Number() on strings, r.tech that isn't a number, an arc of no time, String() of tiny numbers, saves
    nested thousands deep, JSON.parse/JSON.stringify of odd texts, begin() with == but not === fields, createCareer
    with a book and no key."""
    old = lambda n, extra: '{"step":%d,"stage":"brief","tier":"","pick":-1,"form":60,"points":0,"picks":{},"tiers":{}%s}' % (n, extra)
    big = '1' * 5000
    saga_raws = [old(5, ''), old(5, ',"junk":1e400'), old(5, ',"at":"cairn","junk":1e400'), old(12, ',"note":1e999'), old(5, ',"floor":1e400'),
                 old(5, ',"junk":-1e400,"x":[1.0,2.50,1e-7,1E21,0.1]'), old(3, ',"at":"cones","floor":1,"junk":' + big),
                 old(3, ',"at":"cones","floor":1.0,"5":1,"0":2,"junk":1e400'), old(9007199254740993, ''), old(2, ',"pick2":12345678901234567890'),
                 # nesting deeper than Python's recursion limit (V8 reads and writes it): read by its `at`, not its old step
                 old(3, ',"at":"cones","junk":' + DEEP_LIST), old(3, ',"at":"cones","floor":2,"junk":' + DEEP_DICT),
                 old(3, ',"tiers":' + DEEP_DICT + ',"junk":"\\ud800"')]
    start = {'step': 3, 'stage': 'brief', 'tier': '', 'pick': -1, 'cash': 100, 'guests': 600, 'votes': 9, 'picks': {}, 'tiers': {}}
    career_raws = [json.dumps(start)[:-1] + ',"junk":' + big + '}', json.dumps(start)[:-1] + ',"junk":1e400}',
                   json.dumps({**start, 'cash': 1e400}), json.dumps(start).replace('"votes": 9', '"votes": 9.0'),
                   json.dumps(start)[:-1] + ',"junk":' + DEEP_LIST + '}', json.dumps(start).replace('"picks": {}', '"picks": ' + DEEP_DICT)]
    # begin() with run fields that are == but not === to the item's (the first item is n 0, r 0 or 4, mode free)
    runs = [{'n': False, 'r': 4, 'mode': 'free'}, {'n': 0.0, 'r': 4.0, 'mode': 'free'}, {'n': 0, 'r': True, 'mode': 'free'}, {'n': '0', 'r': 4, 'mode': 'free'},
            {'r': 4, 'mode': 'free'}, {'n': 0, 'r': 4, 'mode': 'free'}, {'n': 0, 'r': 0, 'mode': 'free'}, {'n': 0, 'r': False, 'mode': 'free'},
            {'n': None, 'r': 0, 'mode': 'free'}, {'n': 0, 'r': 0, 'mode': ['free']}, {'n': [0], 'r': 4, 'mode': 'free'}]
    picks = [1, 1.0, '1', '01', '1.0', True, 1.5, -0.0, 0, '0', 9, None, [1], '']
    strs = ['inf', 'nan', '1_0', ' 0x10 ', '0X1f', '0b1', '0o7', '-0x1', '1e1', 'Infinity', '+Infinity', '-Infinity', 'infinity', '  ', '\u00a05', '\ufeff3',
            '\x1c3', '\u2028 2 ', '５', '.5', '5.', '.', 'e5', '1e', '+-1', '3', '-2']
    res = [{'finished': True, 'misses': s, 'top': s, 'trap': s} for s in strs] + [{'finished': True, 'misses': [3], 'falls': [], 'hits': {}}]
    techs = [None, True, False, '', '1', '3', '9', [], [2], {}, -1, 0, 2.5, 4, 'x']
    nums = [1e-7, 1e-6, 1.5e-7, 123.0, 1e21, 1.5e21, 2 ** 60, 0.1 + 0.2, -1e-7, 5e-324, 1.7976931348623157e308, 123456789012345680000, -30, 61.25]
    arcs = [{'side': 1, 't': 0, 'peak': p, 'slip': sl, 'v': vv, 'braked': False, 'out': False, 'bad': ''}
            for p in (0.1, 1) for sl in (0, 1) for vv in (0, 9)]
    js = run_js(HEAD + """
const c={length:600,rolls:[],center:d=>0,half:d=>9,direction:d=>0}
const pv=v=>[v.step,v.item.id,v.stage,v.pick,v.saved,v.tech??null]
const saga=input.sagaRaws.map(raw=>{const mem=memory({[G.sagaKey]:raw});const f=G.firstLessonPassed(mem),s=G.createSaga(mem),a=pv(s.view())
  s.reset();return [f,a,mem.getItem(G.sagaKey)]})
const career=input.careerRaws.map(raw=>{const mem=memory({[C.vento.key]:raw});const m=C.createCareer(mem);return pv(m.view())})
const choose=input.picks.map(a=>{const mem=memory(),m=C.createCareer(mem)
  while(m.view().item.type!=='choice'){const it=m.view().item;const h=m.begin(it);m.finish(h,input.run);m.advance()}
  const r=m.choose(a),v=m.view(),saved=mem.getItem(C.vento.key),n=m.advance()
  return [r,pv(v),v.gain??null,v.lines??null,saved,n,mem.getItem(C.vento.key),pv(m.view())]})
const judge=input.res.map(r=>[C.judge({need:{misses:2,top:5}},r),C.judge({need:{misses:20},best:{misses:0,trap:20}},r),C.judge({need:{hits:0,falls:0}},r)])
const tech=input.techs.map(t=>{const r={tech:t};new L.LessonRun(c,G.script[13]).begin(r);const q={tech:t};new L.LessonRun(c,G.script[0]).begin(q);return [r.tech,q.tech]})
const arcs=input.arcs.map(a=>{const d=new L.Drill(L.drills.link,c);d.clock=9;d.judge({...a});return [d.count,d.why,d.say,d.arcs.length,d.idle]})
const hints=input.nums.flatMap(x=>[C.hint({need:{time:x}}),C.hint({need:{top:x}}),C.hint({need:{misses:x}}),C.hint({need:{cover:x}})])
const begin=input.runs.map(a=>[C.createCareer(memory()).begin(a),G.createSaga(memory()).begin(a)])
const keyed=(()=>{const mem=memory(),m=C.createCareer(mem,undefined,G.book);m.reset();return [[...mem.data.keys()],pv(m.view())]})()
const texts=input.texts.map(t=>{try{return JSON.stringify(JSON.parse(t))}catch{return 'throw'}})
out({saga,career,choose,judge,tech,arcs,hints,begin,keyed,texts})""", dict(sagaRaws=saga_raws, careerRaws=career_raws, picks=picks, run=GOOD_RUN, res=res,
                                                               techs=techs, arcs=arcs, nums=nums, runs=runs, texts=JSON_TEXTS))

    c = {'length': 600, 'rolls': [], 'center': lambda d: 0, 'half': lambda d: 9, 'direction': lambda d: 0}
    pv = lambda w: [w['step'], w['item']['id'], w['stage'], w['pick'], w['saved'], w.get('tech')]
    saga = []
    for raw in saga_raws:
        mem = v.Memory({v.sagaKey: raw})
        f = v.first_lesson_passed(mem); s = v.create_saga(mem); a = pv(s.view()); s.reset()
        saga.append([f, a, mem.getItem(v.sagaKey)])
    career = [pv(v.create_career(v.Memory({v.vento['key']: raw})).view()) for raw in career_raws]
    choose = []
    for a in picks:
        mem = v.Memory(); m = v.create_career(mem)
        while m.view()['item']['type'] != 'choice':
            h = m.begin(m.view()['item']); m.finish(h, dict(GOOD_RUN)); m.advance()
        r = m.choose(a); w = m.view(); saved = mem.getItem(v.vento['key']); n = m.advance()
        choose.append([r, pv(w), w.get('gain'), w.get('lines'), saved, n, mem.getItem(v.vento['key']), pv(m.view())])
    judge = [[v.judge({'need': {'misses': 2, 'top': 5}}, r), v.judge({'need': {'misses': 20}, 'best': {'misses': 0, 'trap': 20}}, r),
              v.judge({'need': {'hits': 0, 'falls': 0}}, r)] for r in res]
    tech = []
    for t in techs:
        r, q = {'tech': t}, {'tech': t}
        v.LessonRun(c, v.script[13]).begin(r); v.LessonRun(c, v.script[0]).begin(q)
        tech.append([r['tech'], q['tech']])
    arcs_py = []
    for a in arcs:
        d = v.Drill(v.drills['link'], c); d.clock = 9; d.judge(dict(a)); arcs_py.append([d.count, d.why, d.say, len(d.arcs), d.idle])
    hints = [h for x in nums for h in (v.hint({'need': {'time': x}}), v.hint({'need': {'top': x}}), v.hint({'need': {'misses': x}}), v.hint({'need': {'cover': x}}))]
    begin = [[v.create_career(v.Memory()).begin(dict(a)), v.create_saga(v.Memory()).begin(dict(a))] for a in runs]
    mem = v.Memory(); m = v.create_career(mem, None, v.book); m.reset()
    keyed = [list(mem.data), pv(m.view())]
    def text(t, parse):
        try: return v._stringify(parse(t))
        except ValueError: return 'throw'
    texts = [text(t, v._parse) for t in JSON_TEXTS]
    # The no-recursion reader (what _parse falls back to past Python's recursion limit) on every text, shallow too.
    assert texts == [text(t, v._parse_deep) for t in JSON_TEXTS]
    py = dict(saga=saga, career=career, choose=choose, judge=judge, tech=tech, arcs=arcs_py, hints=hints, begin=begin, keyed=keyed, texts=texts)
    for k in py: same(js[k], py[k], path='$.' + k)
    # The save text is compared byte for byte (same() would let 1 and 1.0 pass).
    for k, i in (('saga', 2), ('choose', 4), ('choose', 6)):
        for n, (a, b) in enumerate(zip(js[k], py[k])):
            assert a[i] == b[i], '%s[%d] save text\n js %s\n py %s' % (k, n, a[i], b[i])
    for n, (a, b) in enumerate(zip(js['hints'], py['hints'])): assert a == b, (n, a, b)
    for n, (a, b) in enumerate(zip(js['texts'], py['texts'])): assert a == b, (n, JSON_TEXTS[n][:80], a[:80], b[:80])
    assert any(x for x, _ in begin) and any(x for _, x in begin) and None in [x for x, _ in begin], begin
    assert py['saga'][-3][1][0] == v.script.index(next(i for i in v.script if i['id'] == 'cones')), py['saga'][-3]  # by `at`, saved
    # The default physics step's note names all it leaves out.
    for words in ('cos(r.pitch)', '285-299', 'learning stages', "r['tech']"): assert words in v.__doc__, words
    print('     JS edges: %d saga saves, %d career saves, %d choose() args, %d results, %d tech values, %d arcs, %d hints, %d begin() runs, %d JSON texts'
          % (len(saga_raws), len(career_raws), len(picks), len(res), len(techs), len(arcs), len(hints), len(runs), len(JSON_TEXTS)))


def check_doc_lines():
    """The JavaScript lines the module docstring names hold what it says they do."""
    src = js_src()
    at = {n: (src / (n + '.js')).read_text(encoding='utf-8').split('\n') for n in ('physics', 'lesson', 'saga')}
    line = lambda f, n: at[f][n - 1].strip()
    cited = [  # (file, words in the docstring, first line, what it starts with, last line, what it starts with)
        ('physics', 'physics.js lines 79-80 for the slope', 79, 'const fall=(c.heightAt', 80, 'const cross=(c.heightAt'),
        ('physics', '280-281 for the move', 280, 'r.x+=sin(r.yaw)*ds', 281, 'r.d+=cos(r.yaw)*ds'),
        ('physics', '(line 279; it moves r.speed*dt)', 279, 'const ds=r.speed*dt*(traveling?cos(r.pitch):1)', 279, 'const ds='),
        ('physics', 'piste edge that holds or bounces the rider (lines 285-299)', 285, 'const edge=r.x-c.center(r.d)', 299, '}'),
        ('physics', 'learning stages (line 93)', 93, 'const stage=r.tech>=0', 93, 'const stage='),
        ('physics', 'story form (lines 86-92)', 86, '// A rider short of form', 92, 'if(weak&&r.contact'),
        ('lesson', 'LessonRun.debrief() (lines 362-373)', 362, 'debrief(panel){', 373, '}'),
        ('saga', 'saga.js line 811 sends `alpineworld:first-lesson`', 811, "if(now&&!passed)try{globalThis.dispatchEvent?.(new Event('alpineworld:first-lesson'))", 811, 'if(now')]
    doc = ' '.join(v.__doc__.split())
    for f, words, a, sa, b, sb in cited:
        assert words in doc, words
        assert line(f, a).startswith(sa) and line(f, b).startswith(sb), (f, a, line(f, a), b, line(f, b))
    assert line('physics', 284).startswith('//') and line('physics', 300).startswith('//')     # the bank's block is all of 285-299
    assert 'physics.js lines 79-80 and 280-281' in ' '.join(v.snow_tick.__doc__.split())
    print('     %d places in the docstring checked against the JavaScript lines they name' % (len(cited) + 1))


if __name__ == '__main__':
    main([check_data, check_judge_and_hint, check_month_tally_finale, check_vento_playthroughs, check_saga_playthroughs,
          check_stage_at_and_first_lesson, check_cut, check_lines_and_lift, check_layout, check_lessons_ridden_well, check_lessons_ridden_badly,
          check_drills_made_up, check_js_edges, check_doc_lines])
