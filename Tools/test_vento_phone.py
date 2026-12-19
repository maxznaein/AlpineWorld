"""Checks Tools/vento_phone.py (new: the phone, not in the web game) against the original JavaScript's story data
(AlpineWorld 2.10 src/career.js `cast` and `script`, src/saga.js `people` and `script`, src/trails.js `timed`) run in node:
every caller's name and job, every story moment a call hangs on, that no call clashes with the scene it hangs on
(caller not in its brief, nothing repeated from it, nobody ringing before the story brings them in, no place from
the other story, Dad and Mum silent about the crash), the race / lesson rule (a brief's call is too late once the
run starts), the house apostrophe, and both whole stories played through the phone. The web game has no
phone, so the call clock, the music player and the hearing model have no JavaScript to match: the checks marked
"(no JavaScript)" test them against their own documented rules, and the shuffle check only shows that the
Python rng draws like node's seeded Math.random.
Run: python Tools/test_vento_phone.py   (needs node; see vento_jsref.py for where the JavaScript comes from)"""
import sys, os, re, math, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vento_jsref import run_js, same, rand, main, Skip, has_three
import vento_phone as v

_story = None


def story():
    """Both stories' people and scripts, read once from node."""
    global _story
    if _story is None:
        _story = run_js("""
const c = await src('career'), s = await src('saga'), t = await src('trails')
const said = x => { const o = []; const w = y => { if (Array.isArray(y)) { if (y.length >= 2 && typeof y[0] === 'string' && typeof y[1] === 'string') o.push([y[0], y[1]]); else y.forEach(w) }
  else if (y && typeof y === 'object') Object.values(y).forEach(w) }; w(x); return o }
const items = sc => sc.map(i => ({id: i.id, type: i.type, mode: i.mode ?? null, lesson: i.lesson ?? null, age: i.age ?? null,
  expect: i.lesson ? 'drill' : t.timed(i.mode) ? 'race' : null,
  speakers: [...new Set((i.brief || []).map(l => l[0]))], fail: !!(i.after && i.after.fail),
  brief: said(i.brief || []), said: said([i.brief || [], i.after || {}]),                                   // brief and outcomes: whatever is chosen
  replies: said((i.options || []).map(o => o.reply || []))}))                    // a choice's replies: only one of them
const lines = said([c.script, s.script]).map(l => l[1])
const modes = ['race', 'slalom', 'downhill', 'free', 'glade', 'park', 'bumps', 'cross', 'drill', null, ...c.script.map(i => i.mode), ...s.script.map(i => i.mode)]
out({people: {career: c.cast, saga: s.people}, script: {career: items(c.script), saga: items(s.script)},
     timed: modes.map(m => [m ?? null, t.timed(m)]), lines})
""")
    return _story


def check_callers_are_story_people():
    js = story()['people']
    for name in v.STORIES:
        assert set(v.CALLERS[name]) <= set(js[name]), (name, sorted(set(v.CALLERS[name]) - set(js[name])))
        same({k: js[name][k] for k in v.CALLERS[name]}, v.CALLERS[name])          # name and job, exactly
    for c in v.CALLS:                                                               # ring events carry the story's name
        same(js[c['story']][c['who']][0], v.caller_name(c['story'], c['who']))


def check_calls_hang_on_story_moments():
    js = story()['script']
    n = 0
    for c in v.CALLS:
        items = {i['id']: i for i in js[c['story']]}
        assert c['moment'] in items, (c['id'], c['moment'])
        if c['story'] == 'saga': assert items[c['moment']]['age'] >= 13, (c['id'], 'too young for a phone')
        assert c['when'] in ('before', 'after') and c['delay'] > 0
        assert {s for s, _ in c['lines'] + c['back']} <= {c['who'], 'you'}, c['id']
        n += 1
    assert n == len(v.CALLS) and len({c['id'] for c in v.CALLS}) == n


def check_race_and_lesson_rule():
    js = story()
    for mode, timed in js['timed']:
        same(timed, mode in v.TIMED)
    for name in v.STORIES:
        for i in js['script'][name]:
            same(i['expect'], v.activity_for(i))


def check_house_apostrophe():
    """The stories write ’ and never a straight '; so does the phone."""
    js = story()['lines']
    assert len(js) > 300 and not [l for l in js if "'" in l]
    ours = [t for c in v.CALLS for _, t in c['lines'] + c['back']] + [c['voicemail'] for c in v.CALLS]
    ours += [t[1] for t in v.TRACKS] + [t[2] for t in v.TRACKS] + list(v.RINGTONES)
    assert not [l for l in ours if "'" in l], [l for l in ours if "'" in l]


def _words(text):
    return re.findall(r"[a-zà-ÿ’]+", text.lower())


def _said(c):
    return [t for _, t in c['lines'] + c['back']] + [c['voicemail']]


def check_calls_fit_their_scene():
    """Nobody rings from a scene they are standing in: the caller of a call, 'before' or 'after', never speaks in
    that item's brief (they are there in person). An 'after' call is queued whatever the outcome (story_moment is
    not told), so on an item that can be failed it must not say the run went well. A call does not repeat what
    is said in its item (no five words in a row in common with any of its lines), and only people who ring are
    listed."""
    js = story()['script']
    praise = ('went fine', 'was fine', 'was clean', 'clean run', 'well done', 'you won')
    for c in v.CALLS:
        item = next(i for i in js[c['story']] if i['id'] == c['moment'])
        assert c['who'] not in item['speakers'], (c['id'], 'rings about a scene its caller speaks in', item['speakers'])
        if c['when'] == 'after' and item['fail']:
            said = ' '.join(_said(c)).lower()
            assert not [w for w in praise if w in said], (c['id'], 'assumes the run went well', [w for w in praise if w in said])
        five = lambda t: {tuple(_words(t)[k:k + 5]) for k in range(len(_words(t)) - 4)}
        ours = set().union(*[five(t) for t in _said(c)])
        for _, line in item['said'] + item['replies']:
            assert not ours & five(line), (c['id'], 'repeats its scene', line, ours & five(line))
    for name in v.STORIES:                                                         # only people who ring are listed
        assert set(v.CALLERS[name]) == {c['who'] for c in v.CALLS if c['story'] == name}, name


def check_callers_are_in_the_story_before_they_ring():
    """Nobody rings before the story has brought them in: the caller has spoken in the brief or an outcome of an
    earlier item, or been named by their first name in one (or in this item's brief). A choice's replies do not
    count, as only one of them is ever heard: Marta introduces herself in two of the knee's three replies, so she
    is only in the story from the next item, where she speaks in its brief."""
    js = story()
    for c in v.CALLS:
        sc = js['script'][c['story']]
        k = [i['id'] for i in sc].index(c['moment'])
        first = js['people'][c['story']][c['who']][0].split()[0]
        named = lambda t: first in re.findall(r"[A-Za-zÀ-ÿ’]+", t)
        known = any(s == c['who'] or named(t) for i in sc[:k] for s, t in i['said']) or any(named(t) for _, t in sc[k]['brief'])
        assert known, (c['id'], c['who'], 'rings before the story has brought them in')


def check_calls_name_only_their_own_story_places():
    """A call names a landmark only if its own story's script has it (Strada del Bosco's water trough is Fall
    Line's, not One winter at Vento's La Rocca)."""
    js = story()['script']
    landmarks = ('trough', 'barn', 'larch', 'verrou', 'lip', 'compression', 'tower', 'webcam', 'bullwheel', 'snow gun', 'fence')
    for c in v.CALLS:
        theirs = ' '.join(t for i in js[c['story']] for _, t in i['said'] + i['replies']).lower()
        said = ' '.join(_said(c)).lower()
        for w in landmarks:
            if re.search(r'\b' + w, said): assert re.search(r'\b' + w, theirs), (c['id'], w, 'is not a place in', c['story'])


def check_dad_never_talks_about_the_crash():
    """Fall Line: Mum says one exchange in the kitchen is the whole conversation she and Dad have had about his
    crash, and Gérard tells it on the inspection. So no call from Dad or Mum names the place (the Verrou, its
    lip) or the crash."""
    js = story()['script']
    kitchen = next(i for i in js['saga'] if i['id'] == 'kitchen')
    assert [t for s, t in kitchen['said'] if s == 'mum' and 'that’s the whole conversation we’ve had about it' in t]
    for c in v.CALLS:
        if c['story'] == 'saga' and c['who'] in ('dad', 'mum'):
            said = ' '.join(_said(c)).lower()
            assert not [w for w in ('verrou', 'lip', 'crash', 'fell', 'hip') if re.search(r'\b' + w + r'\b', said)], c['id']


def check_each_call_rings_once():
    """A call rings once per save, so nobody says they rang twice."""
    for c in v.CALLS:
        said = ' '.join(_said(c)).lower()
        assert not [w for w in ('twice', 'second time', 'rang again', 'called again') if w in said], c['id']


def check_shuffle_draws_like_math_random():
    """Same seed, same draws. The web game has no shuffle, so the JavaScript side is a plain Fisher-Yates written
    here: this shows the phone's shuffle with vento_jsref.rand(n) draws exactly as node's seeded Math.random
    would, on switching shuffle on (current track kept first) and on every wrap."""
    cases = [(n, cur, wraps) for n in (1, 2, 3, 10) for cur in sorted({0, n - 1}) for wraps in (0, 3)]
    js = run_js("""
const fy = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
const res = []
for (const [n, cur, wraps] of input) {
  seed(n * 100 + cur * 10 + wraps)
  const idx = [...Array(n).keys()]
  let order = [cur, ...fy(idx.filter(i => i !== cur))]
  const seen = [order.slice()]
  for (let w = 0; w < wraps; w++) {
    const last = order[order.length - 1]
    order = fy(idx)
    if (order.length > 1 && order[0] === last) [order[0], order[1]] = [order[1], order[0]]
    seen.push(order.slice())
  }
  res.push(seen)
}
out(res)
""", cases)
    for (n, cur, wraps), want in zip(cases, js):
        rng = rand(n * 100 + cur * 10 + wraps)
        ph = v.new_phone(); v.set_playlist(ph, [t[0] for t in v.TRACKS[:n]], rng); v.play(ph)
        ph['music']['pos'] = cur
        v.set_shuffle(ph, True, rng)
        seen = [list(ph['music']['order'])]
        for _ in range(wraps):
            ph['music']['pos'] = n - 1; v.skip(ph, rng); seen.append(list(ph['music']['order']))
        same(want, seen)


def _season(name, answer_every=3, dnd_from=None, brief=15):
    """Plays one story's script through the phone: `brief` seconds of brief, the run, the end, a minute and a
    half after. Answers every `answer_every`th ring, declines the next, lets the rest ring out. Checks as it goes
    that nothing rings during a run and that a 'before' call never rings once its item's run has started.
    Returns the phone and every event."""
    js = story()
    names = js['people'][name]
    ph, everything, rings = v.new_phone(), [], 0
    started = set()                                   # items whose run has started
    v.play(ph)
    def run(seconds, racing):
        nonlocal rings
        for _ in range(int(seconds / .5)):
            for e in v.step(ph, .5):
                everything.append(e)
                if e['type'] == 'ring':
                    assert not racing and ph['activity'] is None, ('rang during a run', e)
                    c = v.CALL_BY_ID[e['id']]
                    assert not (c['when'] == 'before' and c['moment'] in started), ('a brief call rang after its run', e)
                    same(names[e['who']][0], e['name'])
                    rings += 1
                    if rings % answer_every == 0: v.answer(ph)
                    elif rings % answer_every == 1: v.decline(ph)
    for k, item in enumerate(js['script'][name]):
        if dnd_from is not None and k == dnd_from: v.set_dnd(ph, True)
        v.story_moment(ph, name, item['id'], 'before')
        run(brief, False)
        kind = v.activity_for(item)
        if kind: started.add(item['id'])
        everything += v.set_activity(ph, kind)
        run(100, kind is not None)
        everything += v.set_activity(ph, None)
        v.story_moment(ph, name, item['id'], 'after')
        run(90, False)
    run(300, False)
    return ph, everything


def check_whole_stories():
    for name in v.STORIES:
        mine = [c['id'] for c in v.CALLS if c['story'] == name]
        ids = [i['id'] for i in story()['script'][name]]
        middle = ids.index(v.CALL_BY_ID[mine[len(mine) // 2]]['moment'])        # do-not-disturb from the middle call on
        for dnd_from, brief in ((None, 15), (None, 5), (None, 11), (0, 15), (middle, 15)):
            ph, ev = _season(name, dnd_from=dnd_from, brief=brief)
            assert ph['call'] is None and ph['queue'] == [], (name, ph['call'], ph['queue'])
            got = {e['id'] for e in ph['log']}                              # every call is rung or left a voicemail
            assert got == set(mine) and len(ph['log']) >= len(mine), (name, sorted(set(mine) - got))
            outcomes = [e['outcome'] for e in ph['log']]
            quiet = [ids.index(v.CALL_BY_ID[e['id']]['moment']) >= (dnd_from if dnd_from is not None else len(ids)) for e in ph['log']]
            same(quiet, [o == 'dnd' for o in outcomes])
            if dnd_from == 0: assert not [e for e in ev if e['type'] == 'ring']
            if dnd_from is None and brief == 15: assert {'answered', 'declined', 'missed'} <= set(outcomes), outcomes
            if dnd_from == middle: assert 0 < outcomes.count('dnd') < len(outcomes), outcomes
            assert len(ph['voicemail']) == outcomes.count('missed') + outcomes.count('declined') + outcomes.count('dnd')
            for e in [e for e in ev if e['type'] == 'held']: assert v.CALL_BY_ID[e['id']]['when'] == 'after', e
            for who in {e['who'] for e in v.missed(ph)}:                      # every missed caller can be rung back
                assert v.callback(ph, who)
                for _ in range(200): v.step(ph, .5)
                assert ph['call'] is None
            assert v.missed(ph) == [] and ph['log'][-1]['outcome'] in ('callback', 'answered', 'declined', 'missed', 'dnd')
            assert ph['music']['playing'] and not ph['music']['held']


def check_calls_before_a_race_are_too_late_after_it():
    """A 'before' call rings while its brief is up. If the run starts first (a short brief), it is too late: still
    waiting or ringing, it goes to voicemail; being talked, it is cut off. Either way it never rings after the run."""
    js = story()['script']
    n = 0
    for c in v.CALLS:
        item = next(i for i in js[c['story']] if i['id'] == c['moment'])
        kind = v.activity_for(item)
        if c['when'] != 'before' or not kind: continue
        for brief, pick_up in ((0, False), (5, False), (c['delay'] - .5, False), (c['delay'], False), (c['delay'] + 5, False), (c['delay'] + 1, True)):
            ph = v.new_phone(); v.story_moment(ph, c['story'], c['moment'], 'before'); _run(ph, brief)
            if pick_up: assert v.answer(ph)
            ev = v.set_activity(ph, kind)
            same(['end'] if pick_up else ['voicemail'], [e['type'] for e in ev])
            assert ph['call'] is None and ph['queue'] == []
            for _ in range(400): assert not [e for e in v.step(ph, .5) if e['type'] == 'ring'], c['id']
            v.set_activity(ph, None)
            same([], _run(ph, 120))
            same([] if pick_up else [c['who']], [e['who'] for e in v.missed(ph)])
            if not pick_up: same([[c['id'], 'missed']], [[x['id'], x['outcome']] for x in ph['log']])
        n += 1
    assert n >= 4, n


def _run(ph, seconds, dt=.5):
    ev = []
    for _ in range(int(round(seconds / dt))): ev += v.step(ph, dt)
    return ev


def check_held_calls_keep_their_place():
    """(no JavaScript) An 'after' call ringing or being talked when a run starts rings first after it, ahead of
    calls that came due later; a call back being made is cut off and the missed call can still be rung back."""
    for gap in (.5, 1, 5):
        ph = v.new_phone(); v.story_moment(ph, 'saga', 'spray', 'after'); _run(ph, gap); v.story_moment(ph, 'saga', 'again', 'after')
        _run(ph, 32 - gap); assert ph['call']['id'] == 'dad-spray'
        for answered in (False, True):
            if answered: v.answer(ph)
            v.set_activity(ph, 'race'); _run(ph, 40); v.set_activity(ph, None)
            ev = [[e['type'], e['id']] for e in _run(ph, v.AFTER_ACTIVITY_S)]
            same([['ring', 'dad-spray']], ev)
        v.answer(ph)
        same(['gamper-again'], [e['id'] for e in _run(ph, 60) if e['type'] == 'ring'])      # then the one behind it
    for c in v.CALLS:                                     # every call back, cut off dialling or talking
        for talk in (0, v.CALLBACK_RING_S + .5):
            ph = v.new_phone(); v.story_moment(ph, c['story'], c['moment'], c['when']); _run(ph, c['delay'] + v.RING_S)
            same([c['who']], [e['who'] for e in v.missed(ph)])
            assert v.callback(ph, c['who']) and v.missed(ph) == []
            _run(ph, talk); assert ph['call'] is not None
            same(['end'], [e['type'] for e in v.set_activity(ph, 'drill')])
            same([c['who']], [e['who'] for e in v.missed(ph)])
            v.set_activity(ph, None); assert v.callback(ph, c['who'])
            _run(ph, 200); assert ph['call'] is None and v.missed(ph) == []


def check_hanging_up_a_call_back():
    """(no JavaScript) Hanging up a call back before they pick up leaves the missed call to be rung back (and
    they are rung back with their `back` lines later); hanging up once they have picked up, it is returned."""
    for c in v.CALLS:
        ph = v.new_phone(); v.story_moment(ph, c['story'], c['moment'], c['when']); _run(ph, c['delay'] + v.RING_S)
        for wait in (0, 1, v.CALLBACK_RING_S - .5):
            assert v.callback(ph, c['who']) and v.missed(ph) == []
            _run(ph, wait); same('dialling', ph['call']['phase'])
            same(['end'], [e['type'] for e in v.hang_up(ph)])
            same([c['who']], [e['who'] for e in v.missed(ph)])
        assert v.callback(ph, c['who'])
        ev = _run(ph, v.CALLBACK_RING_S)
        same(['answer', 'line'], [e['type'] for e in ev]); same(c['back'][0][1], ev[1]['text'])
        v.hang_up(ph); same([], v.missed(ph)); assert not v.callback(ph, c['who'])


def check_every_way_a_call_ends_leaves_the_gap():
    """(no JavaScript) After a call ends, however it ends, the next one waits BETWEEN_CALLS_S; that includes a
    call do-not-disturb sends to voicemail as it comes due, and two calls due together under do-not-disturb."""
    ways = {'decline': v.decline, 'dnd on and off': lambda ph: (v.set_dnd(ph, True), v.set_dnd(ph, False)),
            'ring out': lambda ph: same([], [e for e in _run(ph, v.RING_S) if e['type'] == 'ring'])}
    for name, stop in ways.items():
        ph = v.new_phone(); v.story_moment(ph, 'saga', 'tasman', 'before'); v.story_moment(ph, 'saga', 'games', 'before')
        _run(ph, 10); assert ph['call']['id'] == 'marta-tasman'
        stop(ph); assert ph['call'] is None, name
        ended = ph['log'][-1]['at']
        quiet = _run(ph, ended + v.BETWEEN_CALLS_S - .5 - ph['t']); same([], quiet)
        same(['ring'], [e['type'] for e in _run(ph, .5)])
    for dt in (.5, 2.5, 10.5):                            # due under do-not-disturb, then switched off
        ph = v.new_phone(); v.set_dnd(ph, True); v.story_moment(ph, 'saga', 'tasman', 'before'); v.story_moment(ph, 'saga', 'games', 'before')
        _run(ph, 10.5, dt); same([10.0], [x['at'] for x in ph['voicemail']]); v.set_dnd(ph, False)
        rings = []
        while ph['t'] < 40: rings += [e['at'] for e in v.step(ph, .5) if e['type'] == 'ring']
        same([10.0 + v.BETWEEN_CALLS_S], rings)
        ph = v.new_phone(); v.set_dnd(ph, True); v.story_moment(ph, 'saga', 'tasman', 'before'); v.story_moment(ph, 'saga', 'games', 'before')
        _run(ph, 21, dt); same([['marta-tasman', 10.0], ['mum-games', 10.0 + v.BETWEEN_CALLS_S]], [[x['id'], x['at']] for x in ph['voicemail']])


def check_step_size_does_not_change_the_times():
    """(no JavaScript) The same calls give the same ring, miss and gap times at any step size."""
    def times(dt):
        ph = v.new_phone()
        for m in ('sweep', 'poles', 'december'): v.story_moment(ph, 'career', m, 'before' if m == 'poles' else 'after')
        rings = []
        while ph['t'] < 300:
            for e in v.step(ph, dt):
                if e['type'] == 'ring': rings.append([e['id'], e['at']])
        return rings, [[x['id'], x['outcome'], x['at']] for x in ph['log']], ph['voicemail']
    want = times(.5)
    same([['hannes-poles', 10.0], ['margit-sweep', 33.0], ['ilaria-december', 56.0]], want[0])
    for dt in (.25, 1.0, 2.5, 7.0):
        got = times(dt)
        same(list(want[1:]), list(got[1:]))
        same([r for r in want[0] if any(r[0] == g[0] for g in got[0])], got[0])   # a long step can swallow a ring
    same(list(want[1:]), list(times(150.0)[1:]))


def check_music_after_a_call_does_not_depend_on_the_step():
    """(no JavaScript) The music is held while a call is talked and plays on from the moment it ends, so where it
    is afterwards is the same at any step size: everything but the talking time."""
    talk = sum(v.line_seconds(t) for _, t in v.CALL_BY_ID['margit-sweep']['lines'])
    for dt in (.5, 3.0, 7.5, 25.0, 100.0, 300.0):
        ph = v.new_phone(); v.play(ph); v.story_moment(ph, 'career', 'sweep', 'after'); _run(ph, 25); v.answer(ph)
        _run(ph, 300, dt)
        played = 325 - talk
        same(['t02', played - 184], [v.now_playing(ph)[0], ph['music']['at']], 1e-9)
    for dt in (.5, 7.5, 100.0):                       # a call back too: held from dialling to the end
        ph = v.new_phone(); v.story_moment(ph, 'saga', 'face', 'after'); _run(ph, 65); v.play(ph); v.callback(ph, 'mum')
        _run(ph, 300, dt)
        back = v.CALLBACK_RING_S + sum(v.line_seconds(t) for _, t in v.CALL_BY_ID['mum-face']['back'])
        same(['t02', 300 - back - 184], [v.now_playing(ph)[0], ph['music']['at']], 1e-9)


def check_music_events_and_hold():
    """(no JavaScript) Every change of track is an event (skip, back, set_playlist, step), play pressed during a
    call is held like music that was already playing, and the ringer has setters like the music."""
    ph = v.new_phone(); v.play(ph)
    same([{'type': 'track', 'id': 't02'}], v.skip(ph))
    _run(ph, 5); same([{'type': 'track', 'id': 't02'}], v.back(ph)); same(0.0, ph['music']['at'])    # restart
    same([{'type': 'track', 'id': 't01'}], v.back(ph))
    same([{'type': 'track', 'id': 't10'}], v.back(ph))                                                 # wraps with repeat
    ph['music']['repeat'] = False; v.set_playlist(ph, ['t05', 't06']); same([{'type': 'track', 'id': 't05'}], v.back(ph))
    same([{'type': 'track', 'id': 't05'}], v.set_playlist(ph, ['t05', 't06']))
    same([{'type': 'stopped'}], v.set_playlist(ph, [])); same([], v.back(ph)); assert not ph['music']['playing']
    for start in ('ringing', 'talking', 'dialling'):
        ph = v.new_phone(); v.set_volume(ph, 1); v.story_moment(ph, 'saga', 'face', 'after'); _run(ph, 45)
        if start == 'talking': v.answer(ph)
        if start == 'dialling': _run(ph, v.RING_S); v.callback(ph, 'mum')
        same(start, ph['call']['phase'])
        v.play(ph)
        if start == 'ringing':
            same(v.SPEAKER_DB_1M - v.DUCK_DB, v.source_db(ph, 'music')); continue
        assert ph['music']['held']; same(-math.inf, v.source_db(ph, 'music'))
        _run(ph, 3); same(0.0, ph['music']['at'])
        _run(ph, 60); assert ph['call'] is None and not ph['music']['held'] and ph['music']['at'] > 0
        v.pause(ph); assert not ph['music']['held']
    ph = v.new_phone()
    for x, want in ((2, 1.0), (-1, 0.0), (.25, .25)): v.set_ring_volume(ph, x); same(want, ph['ring_volume'])
    for name in v.RINGTONES: v.set_ringtone(ph, name); same(name, ph['ringtone'])
    try: v.set_ringtone(ph, 'Nokia'); assert False
    except AssertionError as e: assert str(e) == 'Nokia'


def check_bad_steps_and_saves():
    """(no JavaScript) step() refuses a negative, infinite or NaN dt and leaves the phone as it was; the call in
    progress has its own copy of the lines; a save loads back unchanged and replays the same; a broken save or
    one from another version loads, with what it does not know dropped, and runs."""
    ph = v.new_phone(); v.play(ph); v.story_moment(ph, 'saga', 'face', 'after'); _run(ph, 50)
    before = json.dumps(ph)
    for bad in (-1, -1e-9, math.nan, math.inf, -math.inf, None, '1'):
        try: v.step(ph, bad); assert False, bad
        except ValueError: pass
        same(before, json.dumps(ph))
    same([], v.step(ph, 0))
    assert ph['call']['lines'] is not v.CALL_BY_ID['mum-face']['lines']
    ph['call']['lines'][0][1] = 'changed'; same('It’s Mum. We watched. Your father stood up for the whole run.', v.CALL_BY_ID['mum-face']['lines'][0][1])
    for at in (0, 3, 30):                                 # mid ring, mid call, mid call back: saved and replayed
        ph = v.new_phone(); v.play(ph); v.set_shuffle(ph, True, rand(at)); v.story_moment(ph, 'saga', 'face', 'after')
        _run(ph, 46 + at)
        if at == 3: v.answer(ph); _run(ph, 2)
        if at == 30: v.callback(ph, 'mum')
        copy = v.load_phone(json.loads(json.dumps(ph)))
        same(ph, copy)
        r1, r2 = rand(7), rand(7)
        a = [v.step(ph, .5, r1) for _ in range(800)]; b = [v.step(copy, .5, r2) for _ in range(800)]
        same(a, b); same(ph, copy)
    good = json.loads(json.dumps(ph))
    broken = [('queue', [{'id': 'nope', 'due': 1}, {'id': 'mum-games', 'due': 'x'}, 7]), ('free_at', None), ('done', 'x'),
              ('call', {'id': 'nope', 'phase': 'talking'}), ('log', [{'id': 'nope'}, 3]), ('voicemail', [{'id': 'mum-face'}]),
              ('music', {'playlist': ['t01', 'zz'], 'order': [0, 1], 'pos': 99, 'at': math.nan, 'volume': 7}), ('t', math.inf),
              ('activity', 'skiing'), ('ringtone', 'Nokia'), ('ring_volume', -3), ('output', 'radio')]
    for key, val in broken:
        d = json.loads(json.dumps(good)); d[key] = val
        p = v.load_phone(d); _run(p, 400); v.now_playing(p); v.missed(p); v.skip(p); v.back(p)
        json.dumps(p, allow_nan=False)
    for key in list(good):
        d = json.loads(json.dumps(good)); del d[key]
        p = v.load_phone(d); _run(p, 400); same(v.new_phone()[key], v.load_phone({})[key])
    same(v.new_phone(), v.load_phone({})); same(v.new_phone(), v.load_phone(None))
    p = v.load_phone({'music': {'playlist': ['t01', 'zz'], 'pos': 99, 'at': 1e9}})
    same([['t01'], [0], 0, 184.0], [p['music']['playlist'], p['music']['order'], p['music']['pos'], p['music']['at']])


def check_volume_buttons_move_one_step():
    """(no JavaScript) A press moves to the next 1/16 mark that way: never more than one step, never stuck."""
    ph = v.new_phone()
    for k in range(0, 161):
        x = k / 160
        for f, sign in ((v.volume_up, 1), (v.volume_down, -1)):
            v.set_volume(ph, x); f(ph); y = ph['music']['volume']
            assert abs(y * 16 - round(y * 16)) < 1e-12, (x, y)                                  # on a mark
            if 0 < x < 1 or (x == 0 and sign > 0) or (x == 1 and sign < 0):
                assert 0 < (y - x) * sign <= v.VOLUME_STEP + 1e-12, (x, sign, y)
            else: same(x, y)


def check_hearing_model():
    """(no JavaScript) The documented numbers of the hearing model, and an empty crowd is silent."""
    same(56.0, round(v.wind_db(5))); same(65.0, v.wind_db(10)); same(74.0, round(v.wind_db(20)))
    assert abs(v.fall_off(72, 1) - v.fall_off(72, 2) - 6.0206) < 1e-4 and v.fall_off(72, .1) == v.fall_off(72, v.NEAR_M)
    same(v.noise_at({}, [0, 0, 0]), v.noise_at({'sources': [v.crowd([1, 0, 0], 0), v.crowd([1, 0, 0], -3)]}, [0, 0, 0]))
    same(v.VOICE_DB + 10, v.crowd([0, 0, 0], 10)['db'])
    ph = v.new_phone(); v.play(ph); v.set_volume(ph, 1)
    near = [{'id': d, 'pos': [d, 0, 0]} for d in (1, 2, 4, 8, 16, 32, 64, 128, 256)]
    same([1, 2, 4, 8, 16, 32, 64, 128], [h['id'] for h in v.audience(ph, 'music', {'id': 'me', 'pos': [0, 0, 0]}, near, {})])
    same([1, 2, 4], [h['id'] for h in v.audience(ph, 'music', {'id': 'me', 'pos': [0, 0, 0]}, near, {'wind': 10})])


if __name__ == '__main__':
    main([check_callers_are_story_people, check_calls_hang_on_story_moments, check_calls_fit_their_scene,
          check_callers_are_in_the_story_before_they_ring, check_calls_name_only_their_own_story_places,
          check_dad_never_talks_about_the_crash, check_each_call_rings_once,
          check_race_and_lesson_rule, check_house_apostrophe, check_shuffle_draws_like_math_random, check_whole_stories,
          check_calls_before_a_race_are_too_late_after_it, check_held_calls_keep_their_place, check_hanging_up_a_call_back,
          check_every_way_a_call_ends_leaves_the_gap, check_step_size_does_not_change_the_times,
          check_music_after_a_call_does_not_depend_on_the_step, check_music_events_and_hold, check_bad_steps_and_saves,
          check_volume_buttons_move_one_step, check_hearing_model])
