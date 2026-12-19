"""Checks Tools/vento_phone.py (new: the phone, not in the web game) against the original JavaScript's story data
(AlpineWorld 2.10 src/career.js `cast` and `script`, src/saga.js `people` and `script`, src/trails.js `timed`) run in node:
every caller's name and job, every story moment a call hangs on, that no call clashes with the scene it hangs on,
the race / lesson rule, the house apostrophe, and both whole stories played through the phone. The web game has no
phone, so the call clock, the music player and the hearing model have no JavaScript to match: the checks marked
"(no JavaScript)" test them against their own documented rules, and the shuffle check only shows that the
Python rng draws like node's seeded Math.random.
Run: python Tools/test_vento_phone.py   (needs node; see vento_jsref.py for where the JavaScript comes from)"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vento_jsref import run_js, same, rand, main, Skip, has_three
import vento_phone as v

_story = None


def story():
    """Both stories' people and scripts, read once from node."""
    global _story
    if _story is None:
        _story = run_js("""
const c = await src('career'), s = await src('saga'), t = await src('trails')
const items = sc => sc.map(i => ({id: i.id, type: i.type, mode: i.mode ?? null, lesson: i.lesson ?? null, age: i.age ?? null,
  expect: i.lesson ? 'drill' : t.timed(i.mode) ? 'race' : null,
  speakers: [...new Set((i.brief || []).map(l => l[0]))], fail: !!(i.after && i.after.fail)}))
const lines = []
const walk = x => { if (Array.isArray(x)) { if (x.length >= 2 && typeof x[0] === 'string' && typeof x[1] === 'string') lines.push(x[1]); else x.forEach(walk) }
  else if (x && typeof x === 'object') Object.values(x).forEach(walk) }
walk(c.script); walk(s.script)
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


def check_calls_fit_their_scene():
    """A 'before' call rings while the brief is up, so its caller must not be one of the people speaking in that
    brief (they are standing there). An 'after' call is queued whatever the outcome (story_moment is not told),
    so on an item that can be failed it must not say the run went well."""
    js = story()['script']
    praise = ('went fine', 'was fine', 'was clean', 'clean run', 'well done', 'you won')
    for c in v.CALLS:
        item = next(i for i in js[c['story']] if i['id'] == c['moment'])
        if c['when'] == 'before':
            assert c['who'] not in item['speakers'], (c['id'], 'rings during a brief its caller speaks in', item['speakers'])
        elif item['fail']:
            said = ' '.join([t for _, t in c['lines'] + c['back']] + [c['voicemail']]).lower()
            assert not [w for w in praise if w in said], (c['id'], 'assumes the run went well', [w for w in praise if w in said])
    for name in v.STORIES:                                                         # only people who ring are listed
        assert set(v.CALLERS[name]) == {c['who'] for c in v.CALLS if c['story'] == name}, name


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


def _season(name, answer_every=3, dnd_from=None):
    """Plays one story's script through the phone: brief, the run, the end, a minute after. Answers every
    `answer_every`th ring, declines the next, lets the rest ring out. Returns the phone and every event."""
    js = story()
    names = js['people'][name]
    ph, everything, rings = v.new_phone(), [], 0
    v.play(ph)
    def run(seconds, racing):
        nonlocal rings
        for _ in range(int(seconds / .5)):
            for e in v.step(ph, .5):
                everything.append(e)
                if e['type'] == 'ring':
                    assert not racing and ph['activity'] is None, ('rang during a run', e)
                    same(names[e['who']][0], e['name'])
                    rings += 1
                    if rings % answer_every == 0: v.answer(ph)
                    elif rings % answer_every == 1: v.decline(ph)
    for k, item in enumerate(js['script'][name]):
        if dnd_from is not None and k == dnd_from: v.set_dnd(ph, True)
        v.story_moment(ph, name, item['id'], 'before')
        run(15, False)
        kind = v.activity_for(item)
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
        for dnd_from in (None, 0, middle):
            ph, ev = _season(name, dnd_from=dnd_from)
            assert ph['call'] is None and ph['queue'] == [], (name, ph['call'], ph['queue'])
            got = {e['id'] for e in ph['log']}                              # a call cut off by a run rings again
            assert got == set(mine) and len(ph['log']) >= len(mine), (name, sorted(set(mine) - got))
            outcomes = [e['outcome'] for e in ph['log']]
            quiet = [ids.index(v.CALL_BY_ID[e['id']]['moment']) >= (dnd_from if dnd_from is not None else len(ids)) for e in ph['log']]
            same(quiet, [o == 'dnd' for o in outcomes])
            if dnd_from == 0: assert not [e for e in ev if e['type'] == 'ring']
            if dnd_from is None: assert {'answered', 'declined', 'missed'} <= set(outcomes), outcomes
            if dnd_from == middle: assert 0 < outcomes.count('dnd') < len(outcomes), outcomes
            assert len(ph['voicemail']) == outcomes.count('missed') + outcomes.count('declined') + outcomes.count('dnd')
            held = [e for e in ev if e['type'] == 'held']
            for e in held: assert v.CALL_BY_ID[e['id']]['when'] == 'before'
            for who in {e['who'] for e in v.missed(ph)}:                      # every missed caller can be rung back
                assert v.callback(ph, who)
                for _ in range(200): v.step(ph, .5)
                assert ph['call'] is None
            assert v.missed(ph) == [] and ph['log'][-1]['outcome'] in ('callback', 'answered', 'declined', 'missed', 'dnd')
            assert ph['music']['playing'] and not ph['music']['held']


def check_calls_before_a_race_wait_for_the_finish():
    js = story()['script']
    n = 0
    for c in v.CALLS:
        item = next(i for i in js[c['story']] if i['id'] == c['moment'])
        kind = v.activity_for(item)
        if c['when'] != 'before' or not kind: continue
        ph = v.new_phone(); v.story_moment(ph, c['story'], c['moment'], 'before'); v.set_activity(ph, kind)
        for _ in range(400): assert not [e for e in v.step(ph, .5) if e['type'] == 'ring'], c['id']
        v.set_activity(ph, None)
        ev = []
        for _ in range(int(v.AFTER_ACTIVITY_S / .5)): ev += v.step(ph, .5)
        assert [e['type'] for e in ev] == ['ring'] and ev[0]['id'] == c['id'], (c['id'], ev)
        n += 1
    assert n >= 4, n


def _run(ph, seconds, dt=.5):
    ev = []
    for _ in range(int(round(seconds / dt))): ev += v.step(ph, dt)
    return ev


def check_held_calls_keep_their_place():
    """(no JavaScript) A call ringing or being talked when a run starts rings first after it, ahead of calls
    that came due later; a call back being made is cut off and the missed call can still be rung back."""
    for gap in (.5, 1, 5):
        ph = v.new_phone(); v.story_moment(ph, 'saga', 'tasman', 'before'); _run(ph, gap); v.story_moment(ph, 'saga', 'games', 'before')
        _run(ph, 12 - gap); assert ph['call']['id'] == 'marta-tasman'
        for answered in (False, True):
            if answered: v.answer(ph)
            v.set_activity(ph, 'race'); _run(ph, 40); v.set_activity(ph, None)
            ev = [[e['type'], e['id']] for e in _run(ph, v.AFTER_ACTIVITY_S)]
            same([['ring', 'marta-tasman']], ev)
        v.answer(ph)
        same(['mum-games'], [e['id'] for e in _run(ph, 60) if e['type'] == 'ring'])      # then the one behind it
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


def check_every_way_a_call_ends_leaves_the_gap():
    """(no JavaScript) After a call ends, however it ends, the next one waits BETWEEN_CALLS_S."""
    ways = {'decline': v.decline, 'dnd on and off': lambda ph: (v.set_dnd(ph, True), v.set_dnd(ph, False)),
            'ring out': lambda ph: same([], [e for e in _run(ph, v.RING_S) if e['type'] == 'ring'])}
    for name, stop in ways.items():
        ph = v.new_phone(); v.story_moment(ph, 'saga', 'tasman', 'before'); v.story_moment(ph, 'saga', 'games', 'before')
        _run(ph, 10); assert ph['call']['id'] == 'marta-tasman'
        stop(ph); assert ph['call'] is None, name
        ended = ph['log'][-1]['at']
        quiet = _run(ph, ended + v.BETWEEN_CALLS_S - .5 - ph['t']); same([], quiet)
        same(['ring'], [e['type'] for e in _run(ph, .5)])


def check_step_size_does_not_change_the_times():
    """(no JavaScript) The same calls give the same ring, miss and gap times at any step size."""
    def times(dt):
        ph = v.new_phone()
        for m in ('first', 'poles', 'christmas'): v.story_moment(ph, 'career', m, 'before' if m == 'poles' else 'after')
        rings = []
        while ph['t'] < 300:
            for e in v.step(ph, dt):
                if e['type'] == 'ring': rings.append([e['id'], e['at']])
        return rings, [[x['id'], x['outcome'], x['at']] for x in ph['log']], ph['voicemail']
    want = times(.5)
    same([['hannes-poles', 10.0], ['margit-first', 33.0], ['ilaria-christmas', 56.0]], want[0])
    for dt in (.25, 1.0, 2.5, 7.0):
        got = times(dt)
        same(list(want[1:]), list(got[1:]))
        same([r for r in want[0] if any(r[0] == g[0] for g in got[0])], got[0])   # a long step can swallow a ring
    same(list(want[1:]), list(times(150.0)[1:]))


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
          check_race_and_lesson_rule, check_house_apostrophe, check_shuffle_draws_like_math_random, check_whole_stories,
          check_calls_before_a_race_wait_for_the_finish, check_held_calls_keep_their_place,
          check_every_way_a_call_ends_leaves_the_gap, check_step_size_does_not_change_the_times,
          check_volume_buttons_move_one_step, check_hearing_model])
