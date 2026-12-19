"""The original game's resort jobs (AlpineWorld 2.10, src/duties.js, work.js, rescue.js, groomer.js), ported for the Unreal playable.

Units and axes are the original's: metres, seconds, radians. `d` is metres down the run, `x` metres across it
(+x to the right looking down), yaw 0 is straight down the run and positive yaw turns towards +x; three.js world
positions (the Snowcat camera, wand and corduroy points) are (x, height, -d), as in the original.

Ported line for line:
- duties.js: dutyKinds, DutyRun (posts, tally, class turns, fresh-snow metres, knocks, hud text, score, scripted
  pilot) for the four ski jobs: ski school, patrol sweep, lift supplies, snow survey.
- rescue.js: reach, knock, site(), RescueRun (reach / load / carry phases, the loaded sled's swing, jolts, failing,
  hud text, scripted pilot).
- groomer.js: cat, lane(), GroomRun (hydrostatic drive, tracks, banks, marker wands, tiller cells and cover,
  corduroy path, scripted pilot), darkness(), and the Snowcat's driving state: the wand poses and lamp points,
  the corduroy rows (float32, as the original's buffers), the blade and tiller heights, beacon, snow dust,
  lights dimmed at dusk, and the chase / far / seat camera.
- work.js: afterDark, workFor, startWork, resumeWork, Mate (minus its view), debrief (on a plain dict panel).
- From resort.js, only what the jobs are scored with: roles, marks, posts, routePlan, sides, blank, checkpoint,
  payment, reportWork.
- From trails.js, random(seed) (mulberry32, the seeded stream lane() and site() draw from). Its first step adds to
  the seed as a JS number and truncates after, as `(seed + 0x6D2B79F5) | 0` does, so fractional, negative and
  huge seeds give the original's stream too; None stands for undefined (NaN, so the first step's state is 0).
- Math.hypot as V8 computes it (js_hypot: Kahan sum of squares scaled by the largest, sqrt times it), not
  Python's correctly rounded math.hypot, which differs in the last bit for about a third of inputs.
shortcut: the rest of resort.js is not jobs logic and stays out: projects, legacy, messages, goal and
  resortLifetime (lines 23-53), cleanWork (lines 82-96, the server's check of a reported counter set), liveTask
  (lines 97-105, a crewmate's status line such as 'Sled · 2 jolts') and the rules-2 resort economy (lines
  139-194: weathers, troubles, shiftPay, nextProject).
shortcut: no three.js meshes, materials, textures or scene objects: rescue.js figure/sled/bundle/casualty/
  fixtures and RescueView (lines 152-279), groomer.js model/glowMap/cordMap (lines 160-228) and the Snowcat's
  meshes, lights, materials and night shader (lines 231-317; only the numbers they are built from are kept:
  lamp intensities and opacity, rows, wand colours), work.js workView (line 47) and the view inside Mate (line 56;
  Mate takes an optional `view` with frame(w, dt, r, freeze, remote) instead).
shortcut: the rider physics (physics.js tick, with crash.js) is not ported here: DutyRun and RescueRun take it as
  `physics(r, c, u, dt, assist, emit, o)` with the original's signature, changing r and u in place.
shortcut: Snowcat.frame does not draw (w.present, line 414), hide the rider (w.rider.root.visible, line 364) or
  upload buffer ranges (lines 381-387);
  the camera is returned as position plus look-at target (chase) or position plus YXZ Euler rotation (seat).
shortcut: debrief rewrites a dict panel {'h2': {'textContent': str} or None, 'total': {'after': [..]} or None}
  instead of the DOM; each line added is {'className': 'penalty', 'textContent': str}.

Data shapes (dicts with the original's property names):
  course c: length, seed, rolls [{d, x, ...}], m {weather, dark, light, ...}, dayKey, day (None or
    {sun, day: {hour}}), center(d), half(d), direction(d), heightAt(x, d), middle(d) (Snowcat camera only),
    pack (optional, {'press': f(x, d, k)} or an object with .press) - the callables as trails.js makeCourse builds.
  rider r: physics.js spawn() fields (x, d, y, ground, yaw, speed, top, time, contact, down, edge, ended, result,
    falls, wobble, vy, hits, length, turn, tuck, brake, pitch, bank, jump, crash, ...).
  controls u: {steer, brake, tuck, jump}.   emit(name, value=None): the game's event callback.
  seed (start_work, DutyRun, Mate): the shift's shared number; taken >>>0 as the JS does, so None (main.js passes
    `resort?.seed`, undefined off the resort) gives 0.
  rng: none needed; the seeded streams come from the course seed as in the original.
Names: classes, dict keys and attributes keep the JS names; functions are snake_case (startWork -> start_work,
  resumeWork -> resume_work, afterDark -> after_dark, workFor -> work_for, routePlan -> route_plan,
  reportWork -> report_work). Snowcat fields standing in for meshes: pose (the machine's position and YXZ
  rotation), hung ([blade / tiller height offset, z]), beacon (colour factor), flashSize, poses (wands), lamps
  (float32 x, y, z a wand), cord (float32 position/normal/uv/color/trail rows), draw (index count), lights.
"""
import math
from array import array

from vento_physics import clamp, mix, damp, smooth, sign

abs_ = abs
sin, cos, atan, floor = math.sin, math.cos, math.atan, math.floor


# ----------------------------------------------------------------------------------------------- JS helpers
def js_round(x):
    """Math.round: halves go up (towards +infinity)."""
    if x != x or x in (math.inf, -math.inf): return x
    f = math.floor(x)
    return f + 1 if x - f >= .5 else f


def js_str(x):
    """String(number), ECMAScript Number::toString: the shortest digits that read back (Python's repr finds the
    same ones), plain up to 1e21 and down to 1e-6, otherwise as 1.5e+21 / 1e-7."""
    if isinstance(x, bool): return 'true' if x else 'false'
    if isinstance(x, int):
        if abs_(x) < 2 ** 53: return str(x)
        x = float(x)                       # a JS number this large is a double
    if not isinstance(x, float): return str(x)
    if x != x: return 'NaN'
    if x in (math.inf, -math.inf): return 'Infinity' if x > 0 else '-Infinity'
    if x == 0: return '0'                  # -0 too
    mant, _, e = repr(abs_(x)).partition('e')
    whole, _, frac = mant.partition('.')
    digits, n = whole + frac, len(whole) + int(e or 0)
    lead = len(digits) - len(digits.lstrip('0'))
    digits, n = digits[lead:].rstrip('0'), n - lead
    k = len(digits)
    if k <= n <= 21: s = digits + '0' * (n - k)
    elif 0 < n <= 21: s = digits[:n] + '.' + digits[n:]
    elif -6 < n <= 0: s = '0.' + '0' * -n + digits
    else: s = digits[0] + ('.' + digits[1:] if k > 1 else '') + 'e' + ('+' if n - 1 >= 0 else '-') + str(abs_(n - 1))
    return ('-' if x < 0 else '') + s


def u32(x):
    """x>>>0 (undefined and null, None here, give 0)."""
    if x is None: return 0
    if isinstance(x, float):
        if x != x or x in (math.inf, -math.inf): return 0
        x = int(x)
    return x & 0xFFFFFFFF


def js_hypot(*a):
    """Math.hypot as V8 computes it: NaN unless an argument is infinite, else the arguments scaled by the largest,
    their squares Kahan-summed, and the square root times the largest (src/builtins/math.tq MathHypot)."""
    if not a: return 0
    vals, nan, top = [], False, 0.0
    for x in a:
        x = float(x)
        if x != x: nan = True; vals.append(0.0); continue
        x = abs_(x); vals.append(x)
        if x > top: top = x
    if top == math.inf: return math.inf
    if nan: return math.nan
    if top == 0: return 0
    total = comp = 0.0
    for x in vals:
        n = x / top; summand = n * n - comp; pre = total + summand
        comp = (pre - total) - summand; total = pre
    return math.sqrt(total) * top


hypot = js_hypot


def random(seed):
    """trails.js random(seed): mulberry32, the same stream as the original's. The first step is
    `(seed + 0x6D2B79F5) | 0` on a JS number: the addition rounds as a double, then truncates to 32 bits, so a
    fractional, negative or huge seed gives the original's stream. None stands for undefined (NaN: state 0)."""
    a = [math.nan if seed is None else float(seed)]
    def imul(p, q): return ((p & 0xFFFFFFFF) * (q & 0xFFFFFFFF)) & 0xFFFFFFFF
    def nxt():
        s = a[0]
        s = (s + 0x6D2B79F5) & 0xFFFFFFFF if isinstance(s, int) else u32(s + 0x6D2B79F5)
        a[0] = s
        t = imul(s ^ (s >> 15), 1 | s)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt


def _noop(name, value=None): pass
def _gt0(v): return v is not None and v > 0


def _phys(physics):
    if physics is None:
        def missing(*a): raise RuntimeError('this job needs the rider physics: pass physics(r, c, u, dt, assist, emit, o)')
        return missing
    return physics


# ----------------------------------------------------------------------------------- resort.js (scoring only)
roles = {
    'rescue': {'name': 'Mountain rescue', 'short': 'Rescue', 'icon': 'rescue', 'color': '#ff8e60',
               'task': 'Find the casualty by the crossed skis and stop beside them. Bring the sled down slowly with as few jolts as you can.'},
    'crew': {'name': 'Piste crew', 'short': 'Grooming', 'icon': 'work', 'color': '#f9d769',
             'task': 'Drive the snowcat down the last kilometre. Keep the tiller between the marker wands and off the banks.'},
    'school': {'name': 'Ski school', 'short': 'Lesson', 'icon': 'school', 'color': '#79dfff',
               'task': 'Lead the class down. Link at least 16 round turns between 15 and 45 km/h, the speed a class can follow.'},
    'scout': {'name': 'Patrol sweep', 'short': 'Sweep', 'icon': 'compass', 'color': '#b7bcff',
              'task': 'Check the three marker posts on the way down. Pass at least two on the side of the piste the plan gives.'},
    'supplies': {'name': 'Lift supplies', 'short': 'Delivery', 'icon': 'box', 'color': '#7ce5c6',
                 'task': 'Take spare parts down to the lift. Finish with at most two knocks: hard landings, falls, banks or trees.'},
    'survey': {'name': 'Snow survey', 'short': 'Survey', 'icon': 'flake', 'color': '#93d9ff',
               'task': 'Sample at least 60 m of fresh snow along the edges of the piste, then return to base.'},
}
# Limits each job is judged on. One table for the run, the lodge and the server.
marks = {
    'rescue': [3, 1],            # jolts for two and for three stars
    'crew': [70, 80, 90],        # percent of the lane
    'school': [16, 28, 40],      # linked turns
    'survey': [60, 150, 300],    # metres of fresh snow
    'knocks': 2,                 # a delivery survives this many
    'classSpeed': [15 / 3.6, 45 / 3.6],
    'edge': .62,                 # share of the half width where the fresh snow lies
    'hard': .55,                 # seconds of air that make a hard landing
}


def posts(length): return [js_round(length * k) for k in (.3, .55, .8)]
def route_plan(seed):
    """The JS indexes the six plans with seed%6: a negative, fractional or missing (None) seed finds no plan, None."""
    if seed is None or seed != seed or seed in (math.inf, -math.inf): return None
    k = abs_(seed) % 6                     # JS % keeps the dividend's sign; -6 % 6 is -0, which indexes 0
    if k != int(k) or (seed < 0 and k): return None
    return ['LRL', 'RRL', 'LLR', 'RLR', 'LRR', 'RLL'][int(k)]
def sides(plan): return ', '.join('left' if ch == 'L' else 'right' for ch in plan)


def _matched(path, seed):
    plan = route_plan(seed)
    return len([ch for i, ch in enumerate(path) if i < len(plan) and plan[i] == ch])


def blank(): return {'path': '', 'hits': 0, 'hard': 0, 'powder': 0, 'arcs': 0, 'cover': 0, 'jolts': 0, 'phase': ''}


def checkpoint(run):
    """What a rider reports while working: counters only, never a score."""
    w = blank()
    if not run: return w
    if run.kind == 'rescue': return {**w, 'phase': run.phase, 'jolts': run.jolts}
    if run.kind == 'groom': return {**w, 'cover': math.floor(run.cover)}
    t = run.tally
    return {**w, 'path': t['path'] if run.kind == 'scout' else '', 'hits': t['hits'], 'hard': t['hard'],
            'powder': math.floor(t['powder']), 'arcs': t['arcs']}


def payment(role, stars, built):
    if not stars: return 0
    tools = role in ('crew', 'supplies', 'scout')
    return 25 + 10 * stars + (15 if tools and 'workshop' in built else 25 if not tools and 'patrol' in built else 0)


def _tier(n, steps): return len([s for s in steps if n >= s])


def report_work(role, seed, work, built):
    stars, detail = 0, ''
    if role == 'rescue':
        down = work['phase'] == 'carry'
        j = work['jolts']
        stars = 0 if not down else 3 if j <= marks['rescue'][1] else 2 if j <= marks['rescue'][0] else 1
        detail = 'The casualty is still on the hill' if not down else (js_str(j) + (' jolt' if j == 1 else ' jolts') + ' to the sled') if j else 'Not one jolt to the sled'
    elif role == 'crew':
        stars = _tier(work['cover'], marks['crew'])
        detail = 'Lane groomed ' + js_str(work['cover']) + '%'
    elif role == 'school':
        stars = _tier(work['arcs'], marks['school'])
        detail = js_str(work['arcs']) + ' turns the class could follow'
    elif role == 'scout':
        n = _matched(work['path'], seed)
        stars = n if n >= 2 else 0
        detail = js_str(n) + ' of 3 posts checked'
    elif role == 'supplies':
        n = work['hits'] + work['hard']
        stars = clamp(3 - n, 0, 3)
        detail = ('Spare parts delivered' + ((' · ' + js_str(n) + (' knock' if n == 1 else ' knocks')) if n else '')) if n <= marks['knocks'] else 'Cargo damaged'
    elif role == 'survey':
        stars = _tier(work['powder'], marks['survey'])
        detail = js_str(work['powder']) + ' m sampled'
    return {'role': role, 'stars': stars, 'success': stars > 0, 'detail': detail, 'credits': payment(role, stars, built)}


# --------------------------------------------------------------------------------------------- duties.js
dutyKinds = ['school', 'scout', 'supplies', 'survey']


class DutyRun:
    """The four co-op jobs done on skis or a board with nothing in tow. Wraps the rider physics."""

    def __init__(self, c, kind, seed=0, physics=None):
        self.kind = kind
        self.c = c
        self.seed = u32(seed)
        self.plan = route_plan(self.seed)
        self.posts = []
        for i, d in enumerate(posts(c['length'])):
            side = -1 if self.plan[i] == 'L' else 1
            self.posts.append({'d': d, 'side': side, 'x': c['center'](d) + side * c['half'](d) * .55, 'passed': 0})
        self.tally = {'path': '', 'hits': 0, 'hard': 0, 'powder': 0, 'arcs': 0}
        # The last turn that counted, and how far the edge has swung since.
        self.side = 0; self.swing = 0; self.told = 0
        self.failed = ''
        self.tip = {'school': 'Round, steady turns. The class follows your line', 'scout': 'Posts: ' + sides(self.plan),
                    'supplies': 'Spare parts on your back. No knocks', 'survey': 'Ride the fresh snow at the edges'}.get(kind)
        self.physics = _phys(physics)
        self.r = None

    def begin(self, r): self.r = r; return self
    def report(self): return checkpoint(self)
    def score(self): return report_work(self.kind, self.seed, self.report(), [])

    def result(self):
        s = self.score()
        return {'finished': s['success'], 'stars': s['stars'], 'jolts': self.tally['hits'] + self.tally['hard'], 'time': self.r['time']}

    def summary(self, rider=None): return self.score()['detail']

    def hud(self, r):
        t = self.tally
        if self.kind == 'school':
            return js_str(t['arcs']) + ' / ' + js_str(marks['school'][0]) + ' turns' + (' · too fast' if r['speed'] > marks['classSpeed'][1] else '')
        if self.kind == 'scout':
            n = len(t['path'])
            if n < len(self.posts):
                nxt = self.posts[n]
                return 'Post ' + js_str(n + 1) + ' · ' + ('left' if nxt['side'] < 0 else 'right') + ' · ' + js_str(max(0, js_round(nxt['d'] - r['d']))) + ' m'
            return 'Posts checked'
        if self.kind == 'supplies': return 'Cargo · ' + js_str(t['hits'] + t['hard']) + ' / ' + js_str(marks['knocks']) + ' knocks'
        return js_str(math.floor(t['powder'])) + ' / ' + js_str(marks['survey'][0]) + ' m sampled'

    def tick(self, r, c, u, dt, assist=True, emit=None, o=None):
        if r.get('ended'): return
        emit = emit or _noop
        t = self.tally

        def hear(name, value=None):
            if name == 'land' and value is not None and value > marks['hard']:
                t['hard'] += 1; self.knock('Hard landing', emit)
            if name in ('bank', 'tree', 'fall'):
                t['hits'] += 1; self.knock('Fall' if name == 'fall' else 'Tree' if name == 'tree' else 'Into the bank', emit)
            emit(name, value)
        self.physics(r, c, u, dt, assist, hear, o)
        off = r['x'] - c['center'](r['d'])
        # A post is checked from whichever half of the piste the rider passes it on.
        while len(t['path']) < 3 and r['d'] >= self.posts[len(t['path'])]['d']:
            post, side = self.posts[len(t['path'])], (-1 if off < 0 else 1)
            post['passed'] = 1 if side == post['side'] else -1
            t['path'] += 'L' if side < 0 else 'R'
            if self.kind == 'scout':
                n = js_str(len(t['path']))
                emit('work', {'text': 'Post ' + n + ' checked' if post['passed'] > 0 else 'Post ' + n + ' missed · wrong side',
                              'level': 'good' if post['passed'] > 0 else 'bad', 'seconds': 1.4})
        moving = bool(r.get('contact')) and not _gt0(r.get('down'))
        # Fresh snow lies where the groomer has not been: along both edges.
        if moving and r['speed'] > 1.5 and abs_(off) > c['half'](r['d']) * marks['edge']:
            t['powder'] += r['speed'] * dt
            if self.kind == 'survey' and not self.told and t['powder'] >= marks['survey'][0]:
                self.told = 1; emit('work', {'text': 'Enough samples. Keep going for a better survey', 'level': 'good', 'seconds': 2})
        # A class turn: the edge goes firmly over to the other side at a speed beginners can hold.
        slow = marks['classSpeed'][0] <= r['speed'] <= marks['classSpeed'][1]
        if moving and abs_(r['edge']) > .3:
            side = sign(r['edge'])
            if side != self.side:
                if self.side and slow and self.swing > .55: t['arcs'] += 1
                self.side = side; self.swing = 0
        if moving and slow: self.swing += dt

    def knock(self, text, emit):
        if self.kind != 'supplies': return
        n = self.tally['hits'] + self.tally['hard']
        emit('work', {'text': text + ' · knock ' + js_str(n), 'level': 'bad', 'seconds': 1.3})

    def pilot(self, r, care=1):
        """A scripted rider for tests and for setting the limits. care 1 does the job properly, care 0 just rides."""
        if r.get('crash'): return {'steer': 1, 'brake': False, 'tuck': False, 'jump': False}
        c, look, k = self.c, 18, self.kind
        d = r['d'] + look
        aim, brake = c['center'](d), False
        if care and k == 'school': aim += c['half'](d) * .5 * sin(r['time'] * 2.1)
        if care and k == 'survey': aim += c['half'](d) * .8 * (1 if sin(r['d'] * .0025 + self.seed) > 0 else -1)
        if care and k == 'scout':
            n = len(self.tally['path'])
            nxt = self.posts[n] if n < len(self.posts) else None
            if nxt and nxt['d'] - r['d'] < 140: aim += nxt['side'] * c['half'](d) * .5
        if care and k in ('school', 'supplies'): brake = r['speed'] > (10.5 if k == 'school' else 15)
        return {'steer': clamp(atan((aim - r['x']) / look) * 2.4 - r['yaw'] * 1.3, -1, 1), 'brake': brake, 'tuck': False, 'jump': False}


# --------------------------------------------------------------------------------------------- rescue.js
# Stop within this many metres at under this speed (8 km/h), and how far below the casualty a rider may slide
# before the job is lost.
reach = {'near': 7, 'slow': 8 / 3.6, 'past': 25, 'load': 1.9}
# What counts as a knock to the sled: air time, the bump of the ground coming up under the runners (m/s²), a
# sideways snap (m/s² of change) and every second and a half spent over 48 km/h. Then how fast the loaded sled
# can be turned (rad/s) and how quickly it answers.
knock = {'air': .22, 'bump': 9, 'snap': 6.3, 'rest': .9, 'turn': .75, 'lag': 5, 'fast': 48 / 3.6, 'every': 1.5}


def site(c):
    rng = random(c['seed'] * 9 + 41)
    d = c['length'] * (.36 + .12 * rng())
    side = -1 if rng() < .5 else 1
    # Never on the lip of a roll or where riders land from one.
    for roll in c['rolls']:
        if abs_(d - roll['d']) < 45: d = roll['d'] + 48
    x = c['center'](d) + side * (c['half'](d) - 2.6)
    L = c['length'] + 9
    return {'d': d, 'x': x, 'side': side, 'skis': {'x': x - side * .3, 'd': d - 3.4}, 'sled': {'x': x - side * 1.7, 'd': d - 1.1},
            'post': {'x': c['center'](L) + c['half'](L) * .52, 'd': L}}


class RescueRun:
    """Mountain rescue: reach the casualty, load, bring the sled down gently. Wraps the rider physics."""

    def __init__(self, c, physics=None):
        self.kind = 'rescue'
        self.c = c
        self.site = site(c)
        self.phase = 'reach'
        self.jolts = 0; self.wait = 0; self.rest = 0; self.told = 0
        # Top speed on the way to the casualty. With the sled it is r.top.
        self.approach = 0
        self.lat = 0; self.latSlow = 0; self.lift = 0; self.vy = 0; self.swing = 0; self.over = 0
        self.failed = ''
        self.drive = {'steer': 0, 'brake': False, 'tuck': False, 'jump': False}
        self.tip = 'Stop beside the casualty, then bring the sled down gently'
        self.physics = _phys(physics)
        self.r = None

    def begin(self, r): self.r = r; return self

    @property
    def loaded(self): return self.phase != 'reach'

    def result(self): return {'finished': not self.failed and self.phase == 'carry', 'jolts': self.jolts, 'time': self.r['time']}

    def hud(self, r):
        c = self.c
        if self.phase == 'reach': return 'Casualty ' + js_str(max(0, js_round(self.site['d'] - r['d']))) + ' m'
        if self.phase == 'load': return 'Loading'
        return ((js_str(self.jolts) + (' jolt · ' if self.jolts == 1 else ' jolts · ')) if self.jolts else '') + js_str(max(0, js_round(c['length'] - r['d']))) + ' m left'

    def summary(self, rider=None):
        return js_str(self.jolts) + (' jolt' if self.jolts == 1 else ' jolts') + ' to the sled on the way down' if self.jolts else 'Not one jolt to the sled'

    def tick(self, r, c, u, dt, assist=True, emit=None, o=None):
        if r.get('ended'): return
        emit = emit or _noop
        s = self.site
        if self.phase == 'load':
            # A moment to lift the casualty in and strap the blanket down.
            r['time'] += dt; u['jump'] = False
            self.wait -= dt
            if self.wait <= 0: self.phase = 'carry'
            return
        if self.phase == 'reach':
            self.physics(r, c, u, dt, assist, emit, o)
            # A speed limit on the job is for the sled, not for getting there.
            self.approach = max(self.approach, r['top']); r['top'] = 0
            left = s['d'] - r['d']
            if not self.told and left < 170:
                self.told = 1
                emit('work', {'text': 'Casualty ahead on the ' + ('left' if s['side'] < 0 else 'right') + '. Stop beside the crossed skis', 'level': '', 'seconds': 3})
            if hypot(r['x'] - s['x'], left) < reach['near'] and r['speed'] < reach['slow'] and r.get('contact') and not _gt0(r.get('down')):
                self.phase = 'load'; self.wait = reach['load']
                r['speed'] = 0; r['top'] = 0
                emit('work', {'text': 'Loaded. Take it slowly.', 'level': 'good', 'seconds': reach['load'] + 1.4})
            elif left < -reach['past'] or r.get('ended'):
                self.fail(r, 'You skied past the casualty', emit)
            return
        # With the sled: no tuck, no jump, wider turns, and brakes that have twice the weight to hold.
        speed, yaw, falls, wobble, d = r['speed'], r['yaw'], r['falls'], r['wobble'], self.drive
        hit = ['']

        def hear(name, value=None):
            if name == 'land' and value is not None and value > knock['air']: hit[0] = 'Hard landing'
            if name == 'bank': hit[0] = 'Into the bank'
            if name == 'tree': hit[0] = 'Tree'
            emit(name, value)
        d['steer'] = (u.get('steer') or 0) * .72; d['brake'] = bool(u.get('brake'))
        # Tuck stays off with the sled, but steering by hand nothing else gets a stopped rider going: below
        # walking pace it is poling (physics.js).
        d['tuck'] = (not assist) and not (o or {}).get('classic') and bool(u.get('tuck')) and r['speed'] < 4.5
        u['jump'] = False
        self.physics(r, c, d, dt, assist, hear, o)
        if r['speed'] < speed: r['speed'] = speed + (r['speed'] - speed) * .6
        # The loaded sled has to be led into a turn and swings on out of it.
        if not hit[0]:
            self.swing = damp(self.swing, clamp((r['yaw'] - yaw) / dt, -knock['turn'], knock['turn']), knock['lag'], dt)
            r['yaw'] = yaw + self.swing * dt
        else:
            self.swing = 0
        # Ground that comes up or drops away under the runners.
        heave = (r['vy'] - self.vy) / dt if r.get('contact') else 0
        self.vy = r['vy']
        self.lift = damp(self.lift, heave, 18, dt)
        if abs_(self.lift) > knock['bump'] and r.get('contact'): hit[0] = hit[0] or 'Bump'
        # A turn thrown from one side to the other.
        self.lat = r['speed'] * (r['yaw'] - yaw) / dt
        self.latSlow = damp(self.latSlow, self.lat, 2.5, dt)
        if abs_(self.lat - self.latSlow) > knock['snap']: hit[0] = hit[0] or 'Sharp turn'
        if r['wobble'] > wobble + .2: hit[0] = hit[0] or 'Rough snow'
        # No sled rides quietly at this speed, however smooth the piste.
        self.over = self.over + dt if r['speed'] > knock['fast'] else 0
        if self.over > knock['every']:
            self.over = 0; hit[0] = hit[0] or 'Too fast'
        self.rest = max(0, self.rest - dt)
        if hit[0] and self.rest <= 0:
            self.jolts += 1; self.rest = knock['rest']
            emit('work', {'text': hit[0] + ' · jolt ' + js_str(self.jolts), 'level': 'bad', 'seconds': 1.3})
            if hit[0] in ('Bump', 'Sharp turn'): emit('land', 0)
        if r['falls'] > falls: self.fail(r, 'You fell with the sled', emit)

    def fail(self, r, text, emit):
        self.failed = text
        if not self.loaded: r['top'] = self.approach
        r['ended'] = True
        r['result'] = r['time']
        emit('work', {'text': text, 'level': 'bad', 'seconds': 2})

    def pilot(self, r, care=1):
        """A scripted patroller: care 1 brakes early, holds about 30 km/h and steers round the rolls; care 0 rides it
        like any other run."""
        if r.get('crash'): return {'steer': 1, 'brake': False, 'tuck': False, 'jump': False}
        c, s = self.c, self.site
        if self.phase == 'reach':
            left = s['d'] - r['d']; far = left > 70
            aim = c['center'](r['d'] + 25) if far else s['x'] - s['side'] * 2.5
            steer = clamp(atan((aim - r['x']) / (25 if far else max(6, left))) * 2.2 - r['yaw'] * 1.2, -1, 1)
            # Hold a speed that the remaining distance can still take off.
            brake = False if care < .5 else r['speed'] > (max(1.6, math.sqrt(2 * 3.2 * max(0, left - 4))) if left > 0 else 1)
            return {'steer': steer, 'brake': brake, 'tuck': False, 'jump': False}
        aim = c['center'](r['d'] + 20)
        # A roll's x is across from the piste's centre (trails.js terrain).
        if care > .5:
            for roll in c['rolls']:
                if roll['d'] > r['d'] - 4 and roll['d'] - r['d'] < 60:
                    aim = c['center'](roll['d']) + roll['x'] + (-1 if roll['x'] > 0 else 1) * min(9.5, c['half'](roll['d']) - 2)
        steer = clamp(atan((aim - r['x']) / 20) * 2 - r['yaw'] * 1.1, -1, 1)
        return {'steer': steer, 'brake': r['speed'] > 8.2 if care > .5 else False, 'tuck': False, 'jump': False}


# -------------------------------------------------------------------------------------------- groomer.js
# Metres from the middle of the machine to the blade, to the tiller and to the trailing edge of its comb, the
# width the tiller finishes and half the width of blade and tracks. Speeds in m/s: about 6, 12 and 20 km/h.
cat = {'blade': 3.7, 'tiller': 3.5, 'comb': 4.25, 'width': 5.6, 'reach': 2.75, 'slow': 6 / 3.6, 'cruise': 12 / 3.6, 'fast': 20 / 3.6}
# The lane is a little narrower than the tiller, as passes overlap. One shift is the last kilometre of the run.
laneHalf, cellAcross, cellAlong, shift, wandOut, wandGap = 2.4, .4, 1, 1000, 4.7, 18


def lane(c):
    """The marked strip the snowcat grooms: start, d0, d1, x(d), half, rows, across, mid[rows], wands."""
    rng = random(c['seed'] * 5 + 17); p = rng() * 6.2832; q = rng() * 6.2832
    length, center, half = c['length'], c['center'], c['half']
    # On the shortest pistes the machine still starts clear of the start gate, where a crew's riders line up.
    start = max(36, length - shift - 20); d0 = start + 12; d1 = length - 8

    # A gentle weave that stays clear of the piste edge and its chalets.
    def x(d):
        return center(d) + clamp(half(d) - 6, 0, 5.6) * smooth(start + 16, start + 80, d) * (1 - smooth(length - 60, length - 14, d)) * (.8 * sin(d * .024 + p) + .2 * sin(d * .063 + q))
    rows = math.floor((d1 - d0) / cellAlong)
    mid = [x(d0 + (j + .5) * cellAlong) for j in range(rows)]
    # Wands alternate sides: cool white on the left, amber on the right.
    wands = []
    i, d = 0, d0 + 3
    while d < d1 - 4:
        side = 1 if i % 2 else -1
        wands.append({'d': d, 'x': x(d) + side * wandOut, 'side': side, 'down': False, 'lay': 0})
        d += wandGap / 2; i += 1
    return {'start': start, 'd0': d0, 'd1': d1, 'x': x, 'half': laneHalf, 'rows': rows, 'across': js_round(laneHalf * 2 / cellAcross), 'mid': mid, 'wands': wands}


class GroomRun:
    """Night grooming: drive the snowcat down the lane; judged on how much of it the tiller passed over."""

    def __init__(self, c):
        self.kind = 'groom'
        self.c = c
        self.lane = lane(c)
        self.cells = bytearray(self.lane['rows'] * self.lane['across'])
        self.total = len(self.cells)
        self.done = 0; self.passed = 0
        self.stall = 0; self.mark = -1; self.next = 0; self.stray = 0
        # Where the tiller has been, a point a metre, for the corduroy.
        self.path = []
        self.failed = ''
        self.tip = 'Keep the tiller between the wands. Tuck to speed up, brake to slow'
        self.r = None
        self.off = 0

    def begin(self, r):
        c, l = self.c, self.lane
        self.r = r
        r['d'] = l['start']; r['x'] = l['x'](l['start']); r['yaw'] = c['direction'](l['start'])
        r['y'] = r['ground'] = c['heightAt'](r['x'], r['d'])
        r['engine'] = 0
        self.sweep(r)
        return self

    # Percent of the whole lane, and of the part already behind the tiller.
    @property
    def cover(self): return 100 * self.done / self.total

    @property
    def sofar(self): return min(100, 100 * self.done / (self.passed * self.lane['across'])) if self.passed else 100

    def result(self): return {'finished': not self.failed, 'cover': js_round(self.cover * 10) / 10, 'jolts': 0, 'time': self.r['time']}
    def hud(self, r=None): return 'Lane groomed ' + js_str(js_round(self.sofar)) + '%'

    def summary(self, r):
        h = r.get('hits')
        return 'Lane groomed ' + js_str(js_round(self.cover)) + '%' + ((' · ' + js_str(h) + ' knock' + ('' if h == 1 else 's')) if h else '')

    def sweep(self, r):
        """Mark every cell under the tiller bar and pack the snow there."""
        l = self.lane
        ca, sa = cos(r['yaw']), sin(r['yaw'])
        tx, td, hw = r['x'] - sa * cat['tiller'], r['d'] - ca * cat['tiller'], cat['width'] / 2
        pack = self.c.get('pack')
        press = (pack['press'] if isinstance(pack, dict) else pack.press) if pack else None
        k = -hw
        while k <= hw + .001:
            px, pd = tx + k * ca, td - k * sa
            j = math.floor((pd - l['d0']) / cellAlong)
            if press: press(px, pd, .1)
            if 0 <= j < l['rows']:
                i = math.floor((px - l['mid'][j] + laneHalf) / cellAcross)
                if 0 <= i < l['across']:
                    n = j * l['across'] + i
                    if not self.cells[n]: self.cells[n] = 1; self.done += 1
            k += .25
        self.passed = clamp(math.floor((td - l['d0']) / cellAlong), self.passed, l['rows'])
        last = self.path[-1] if self.path else None
        cx, cd = r['x'] - sa * cat['comb'], r['d'] - ca * cat['comb']
        if not last or hypot(cx - last[0], cd - last[1]) >= 1: self.path.append([cx, cd, r['yaw']])
        self.off = tx - l['x'](td)

    def tick(self, r, c, u, dt, assist=True, emit=None, o=None):
        if r.get('ended'): return
        emit = emit or _noop
        r['time'] += dt
        u['jump'] = False
        self.stall = max(0, self.stall - dt)
        # Hydrostatic drive: the machine holds the speed it is asked for, up or down the hill.
        want = 0 if self.stall > 0 else cat['slow'] if u.get('brake') else cat['fast'] if u.get('tuck') else cat['cruise']
        r['speed'] = min(want, r['speed'] + 1.3 * dt) if want > r['speed'] else max(want, r['speed'] - 2.6 * dt)
        r['engine'] = damp(r['engine'], clamp(.25 + r['speed'] / cat['fast'] * .6 + (.3 if want > r['speed'] else 0)), 3, dt)
        r['brake'] = damp(r['brake'], 1 if u.get('brake') else 0, 8, dt)
        r['tuck'] = damp(r['tuck'], 1 if u.get('tuck') and not u.get('brake') else 0, 5, dt)
        # Tracks turn the machine slowly and it never skids. The steering aid only holds the line of the piste.
        r['turn'] = damp(r['turn'], clamp(u.get('steer') or 0, -1, 1), 2.8, dt)
        lock = .46 / (1 + .16 * max(0, r['speed'] - cat['cruise'])); along = c['direction'](r['d'] + 6)
        hold = clamp((along - r['yaw']) * 1.4, -lock, lock) * (1 - abs_(r['turn'])) if assist else 0
        r['yaw'] = clamp(r['yaw'] + (r['turn'] * lock + hold) * dt * smooth(0, 1.2, r['speed']), along - 1, along + 1)
        ds = r['speed'] * dt
        r['x'] += sin(r['yaw']) * ds
        r['d'] += cos(r['yaw']) * ds
        r['length'] += ds
        r['top'] = max(r['top'], r['speed'])
        # The bank at the edge of the piste stops the machine dead.
        edge = r['x'] - c['center'](r['d']); bound = c['half'](r['d']) - 1.2
        if abs_(edge) > bound:
            r['x'] = c['center'](r['d']) + sign(edge) * bound
            if self.stall <= 0:
                r['hits'] += 1; r['speed'] = 0; self.stall = 1.3
                r['yaw'] = along - sign(edge) * .22
                emit('work', {'text': 'Into the bank', 'level': 'bad', 'seconds': 1.5}); emit('land', 0)
        # So does a marker wand under the blade or the tracks.
        w = self.lane['wands']
        while self.next < len(w) and w[self.next]['d'] < r['d'] - 6: self.next += 1
        n = self.next
        while n < len(w) and w[n]['d'] < r['d'] + 6:
            m = w[n]
            if not m['down']:
                ex, ed = m['x'] - r['x'], m['d'] - r['d']
                lx = ex * cos(r['yaw']) - ed * sin(r['yaw']); ld = ex * sin(r['yaw']) + ed * cos(r['yaw'])
                if abs_(lx) < cat['reach'] and ld < cat['blade'] + .2 and ld > -cat['tiller']:
                    m['down'] = True; m['lay'] = r['yaw']
                    r['hits'] += 1; r['speed'] *= .25; self.stall = .45
                    emit('work', {'text': 'Marker flattened', 'level': 'bad', 'seconds': 1.3}); emit('land', 0)
            n += 1
        ground = c['heightAt'](r['x'], r['d'])
        r['y'] = r['ground'] = ground
        r['jump'] = 0; r['contact'] = True
        # The hull sits across four points of the tracks.
        fx, fd, sx, sd = sin(r['yaw']) * 2.2, cos(r['yaw']) * 2.2, cos(r['yaw']) * 1.6, -sin(r['yaw']) * 1.6
        h = c['heightAt']
        r['pitch'] = damp(r['pitch'], -atan((h(r['x'] - fx, r['d'] - fd) - h(r['x'] + fx, r['d'] + fd)) / 4.4), 6, dt)
        r['bank'] = damp(r['bank'], atan((h(r['x'] + sx, r['d'] + sd) - h(r['x'] - sx, r['d'] - sd)) / 3.2), 6, dt)
        if r['length'] - self.mark >= .2:
            self.mark = r['length']
            self.sweep(r)
            # Say so once each time the tiller wanders off the lane.
            out = abs_(self.off) > 1.6 and self.passed > 0 and self.passed < self.lane['rows']
            if out and not self.stray: emit('work', {'text': 'Off the lane', 'level': 'bad', 'seconds': 1.2})
            self.stray = 1 if out else 0 if abs_(self.off) < .8 else self.stray
        if r['d'] >= c['length']:
            self.sweep(r)
            r['ended'] = True
            r['result'] = r['time']
            emit('finish')

    def pilot(self, r, care=1, pace=.75):
        """A scripted driver: care 1 follows the lane closely, care 0 only keeps to the piste."""
        l, look = self.lane, 9
        d = r['d'] + look
        aim = atan((mix(self.c['center'](d), l['x'](d), care) - r['x']) / look)
        return {'steer': clamp((aim - r['yaw']) * 3.2, -1, 1), 'tuck': pace > .5, 'brake': pace < .2, 'jump': False}


def darkness(c):
    """How dark it is, 0 at midday to 1 at night: sets how hard the lamps work."""
    w = c['m'].get('weather')
    if w == 5: return 1
    if c.get('day'): return clamp(1 - c['day']['sun'])
    table = [.2, .2, .65, .6, .65]
    ok = isinstance(w, (int, float)) and not isinstance(w, bool) and w == w and w in range(len(table))
    return table[int(w)] if ok else .3


def euler_yxz(x, y, z):
    """three.js Matrix4.makeRotationFromEuler for order 'YXZ', as three rows (row-major 3x3)."""
    a, b, c_, d, e, f = cos(x), sin(x), cos(y), sin(y), cos(z), sin(z)
    ce, cf, de, df = c_ * e, c_ * f, d * e, d * f
    return [[ce + df * b, de * b - cf, a * d],
            [a * f, a * e, -b],
            [cf * b - de, df + ce * b, a * c_]]


def _local_to_world(pos, rot, v):
    m = euler_yxz(*rot)
    return [pos[i] + m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2] for i in range(3)]


_across = 8


class Snowcat:
    """The snowcat's driving state from groomer.js Snowcat, without meshes: wand poses and lamp points, the corduroy
    rows (float32 like the original's buffers), blade and tiller heights, beacon, dust and the camera.
    `remote` is a crewmate's machine seen from another rider's seat: no work lights and no claim on the camera."""

    def __init__(self, c, run, remote=False):
        self.c = c; self.run = run
        night = darkness(c)
        day = c.get('day')
        self.late = c['m'].get('weather') != 5 and bool(day) and day.get('day', {}).get('hour') == 4
        self.night = night
        # Work lights: one pool ahead of the blade, one on the fresh corduroy (intensity as the SpotLight gets it).
        spot = lambda z, to, angle, rch, power: {'z': z, 'to': to, 'angle': angle, 'reach': rch, 'intensity': power * (.3 + .7 * night)}
        self.lights = [] if remote else [spot(-1.9, -24, .56, 60, 38), spot(.1, 9, .8, 24, 30)]
        self.lampOpacity = .35 + .6 * night
        # Corduroy: one row of vertices a metre, laid as the tiller moves on.
        self.rows = math.ceil(c['length'] - run.lane['start']) + 40
        n = _across + 1
        self.cord = {name: array('f', bytes(4 * self.rows * n * size)) for name, size in
                     (('position', 3), ('normal', 3), ('uv', 2), ('color', 3), ('trail', 2))}
        self.draw = 0
        self.laid = 0
        wands = run.lane['wands']
        # Wand colours: cool white on the left, amber on the right.
        self.tint = ['#9fd0ff' if m['side'] < 0 else '#ffa51f' for m in wands]
        self.lamps = array('f', bytes(4 * 3 * len(wands)))
        self.poses = [None] * len(wands)
        self.fallen = -1
        self.hung = [[0, -3.5], [0, 3.4]]          # [height offset of the blade / tiller, z on the machine]
        self.pose = {'position': [0, 0, 0], 'rotation': [0, 0, 0]}
        self.beacon = 1; self.flashSize = 2
        self.dust = 0
        self.angle = None; self.tilt = None; self.camY = None
        self.dimmed = None
        self.camera = None
        self.stand()

    def stand(self):
        """Stand every wand on the snow, or lay it where the machine left it."""
        c, wands, at = self.c, self.run.lane['wands'], self.lamps
        fallen = 0
        for i, m in enumerate(wands):
            y = c['heightAt'](m['x'], m['d'])
            down = m['down']
            self.poses[i] = {'position': [m['x'], y - .06 + (.07 if down else 0), -m['d']],
                             'rotation': [-1.5 if down else .03 * m['side'], -m['lay'] if down else 0, 0 if down else -.05 * m['side']]}
            at[i * 3] = m['x'] + (sin(m['lay']) * 1.6 if down else 0)
            at[i * 3 + 1] = y + (.12 if down else 1.58)
            at[i * 3 + 2] = -m['d'] - (cos(m['lay']) * 1.6 if down else 0)
            fallen += 1 if down else 0
        self.fallen = fallen

    def row(self, j, x, d, yaw):
        c, g, n = self.c, self.cord, _across + 1
        ca, sa, hw = cos(yaw), sin(yaw), cat['width'] / 2
        mid, half = c['center'](d), c['half'](d)
        y0 = y1 = 0
        for i in range(n):
            o = (i / _across - .5) * 2 * hw
            px, pd = x + o * ca, d - o * sa
            y = c['heightAt'](px, pd) + .035
            k = j * n + i
            if i == 0: y0 = y
            y1 = y
            g['position'][k * 3:k * 3 + 3] = array('f', (px, y, -pd))
            g['uv'][k * 2:k * 2 + 2] = array('f', (o / .36, d * .5))
            # The edge of a pass is a low seam, a touch darker than the comb.
            tone = .9 if i == 0 or i == _across else 1
            g['color'][k * 3:k * 3 + 3] = array('f', (tone, tone, tone))
            g['trail'][k * 2:k * 2 + 2] = array('f', (px - mid, half))
        side = (y1 - y0) / cat['width']; fall = (c['heightAt'](x - sa, d - ca) - c['heightAt'](x + sa, d + ca)) / 2
        nx, nz = -side * ca + fall * sa, -side * sa - fall * ca
        ln = hypot(nx, 1, nz)
        for i in range(n):
            k = j * n + i
            g['normal'][k * 3:k * 3 + 3] = array('f', (nx / ln, 1 / ln, nz / ln))

    def dusk(self, sky):
        """The lifts have closed and the sun is off the piste: the sky's lights are turned down for the shift.
        sky = {'root': {'children': [{'isLight', 'intensity', 'isHemisphereLight'}, ...]}, 'sun': one of them}."""
        if self.dimmed or not self.late: return
        self.dimmed = [[o, o['intensity']] for o in sky['root']['children'] if o.get('isLight')]
        for o, _ in self.dimmed:
            o['intensity'] *= .2 if o is sky.get('sun') else .74 if o.get('isHemisphereLight') else .5

    def frame(self, w, dt, r, freeze, remote=False):
        """One drawn frame's worth of state. w: {time, calm, cameraMode, snowFX, fx: {'puff': f(x, y, z, k)},
        camera: {'aspect'}, sky}. Fills w['camera'] with position, fov and target (chase) or rotation (seat)."""
        c, run, cam, time = self.c, self.run, w['camera'], w['time']
        motion = 0 if freeze else dt
        if not remote: self.dusk(w.get('sky'))
        self.pose = {'position': [r['x'], r['y'], -r['d']], 'rotation': [r['pitch'], -r['yaw'], r['bank']]}
        for part in self.hung:
            p = _local_to_world(self.pose['position'], self.pose['rotation'], (0, 0, part[1]))
            part[0] = clamp((c['heightAt'](p[0], -p[2]) - p[1]) / cos(r['pitch']), -.6, .6)
        # A slow sweep of the beacon, not a strobe.
        beat = .6 if w.get('calm') else .25 + .75 * max(0, sin(time * 4.4)) ** 2
        self.beacon = .35 + .65 * beat
        self.flashSize = .6 + 2.6 * beat
        # Rows the tiller has finished, then one that follows the flap itself.
        path = run.path
        last = min(len(path), self.rows - 1)
        while self.laid < last:
            x, d, yaw = path[self.laid]
            self.row(self.laid, x, d, yaw); self.laid += 1
        self.row(self.laid, r['x'] - sin(r['yaw']) * cat['comb'], r['d'] - cos(r['yaw']) * cat['comb'], r['yaw'])
        self.draw = self.laid * _across * 6
        if sum(1 for m in run.lane['wands'] if m['down']) != self.fallen: self.stand()
        # Snow dust lifts off the comb.
        self.dust = self.dust + motion * r['speed']
        if self.dust > 2.4 and w.get('snowFX') is not False:
            self.dust = 0
            w['fx']['puff'](r['x'] - sin(r['yaw']) * 4.3, r['y'] + .25, -r['d'] + cos(r['yaw']) * 4.3, 1)
        if remote: return False
        fp, far = w.get('cameraMode') == 'eyes', w.get('cameraMode') == 'wide'
        self.angle = damp(r['yaw'] if self.angle is None else self.angle, mix(c['direction'](r['d'] + 8), r['yaw'], 1 if fp else .72), 9 if fp else 2.6, motion)
        self.tilt = damp(0 if self.tilt is None else self.tilt, atan((c['middle'](r['d'] + 3) - c['middle'](r['d'] + 23)) / 20), 3, motion)
        a, ratio = self.angle, clamp(cam['aspect'] / .91, .5, 1)
        if fp:
            # In the seat, looking over the blade.
            cam['position'] = _local_to_world(self.pose['position'], self.pose['rotation'], (0, 2.45, -1.3))
            cam['rotation'] = [r['pitch'] - .17, -r['yaw'], 0 if w.get('calm') else r['bank'] * .7]
            cam.pop('target', None)
            cam['fov'] = 74
        else:
            back = (20 if far else 13.5) / (ratio * .25 + .75)
            x, z = r['x'] - sin(a) * back, -r['d'] + cos(a) * back
            y = max(r['y'] + (10.5 if far else 7) + back * math.tan(self.tilt), c['heightAt'](x, -z) + 2.2)
            self.camY = damp(y if self.camY is None else self.camY, y, 8, motion)
            cam['position'] = [x, self.camY, z]
            cam['target'] = [r['x'] + sin(a) * 3, r['y'] + 1.2 - 3 * math.tan(self.tilt), -r['d'] - cos(a) * 3]
            cam.pop('rotation', None)
            cam['fov'] = (58 if far else 54) + (1 - ratio) * 15
        self.camera = cam
        return True

    def dispose(self):
        for o, k in self.dimmed or []: o['intensity'] = k


# ------------------------------------------------------------------------------------------------ work.js
NIGHT_LIGHT = ['#031028', '#3864a3', '#2b4c78', '#5e95da', '#5e75b4', '#93c7ff', .0088, '#d9efff', -27, 17, 1.28, 1.89, '#819ddd']  # day.js lights[5]


def after_dark(c):
    """A grooming shift is driven after the lifts close: the course takes the night's light."""
    if c['m'].get('weather') != 5:
        c['m'] = {**c['m'], 'weather': 5, 'light': NIGHT_LIGHT, 'dark': True}; c['dayKey'] = (c.get('dayKey') or '') + 'n'
    # Boreal is dark already: a night shift there still closes the lifts.
    elif not c['m'].get('dark'):
        c['m'] = {**c['m'], 'dark': True}
    return c


def work_for(role):
    """A co-op job by its role name. The piste crew's job is the grooming shift."""
    return 'groom' if role == 'crew' else role


def start_work(kind, course, rider, seed=0, physics=None):
    """None for an ordinary ride. `rider` is the freshly spawned state; `seed` the shift's shared number."""
    run = GroomRun(course) if kind == 'groom' else RescueRun(course, physics) if kind == 'rescue' else \
        DutyRun(course, kind, seed, physics) if kind in dutyKinds else None
    return run.begin(rider) if run else None


def resume_work(run, w):
    """A rider who reconnects mid-shift picks the job up from the last report the lodge holds."""
    if not run or w is None: return
    if run.kind == 'rescue':
        run.phase = w.get('phase') or 'reach'; run.jolts = w.get('jolts'); run.wait = .5 if run.phase == 'load' else 0
    elif run.kind == 'groom':
        run.done = js_round(w['cover'] / 100 * run.total)
        run.passed = min(run.lane['rows'], max(0, math.floor(run.r['d'] - run.lane['d0'])))
    else:
        run.tally.update({k: w.get(k) for k in ('path', 'hits', 'hard', 'powder', 'arcs')})
        # The posts already behind the rider keep the side they were passed on.
        n, path = 0, w.get('path') or ''
        for p in run.posts:
            if run.r['d'] >= p['d']:
                ch = path[n] if n < len(path) else ''
                n += 1
                ch = ch or ('L' if run.r['x'] < run.c['center'](p['d']) else 'R')
                p['passed'] = 1 if (-1 if ch == 'L' else 1) == p['side'] else -1
        if run.kind != 'scout':
            run.tally['path'] = ''
            for p in run.posts:
                if run.r['d'] >= p['d']: run.tally['path'] += 'L'


class Mate:
    """A crewmate's job as it looks from here: it follows their poses and the reports the lodge relays.
    `view` (optional) stands in for workView(...): anything with frame(w, dt, r, freeze, remote)."""

    def __init__(self, course, role, seed, physics=None, view=None):
        self.r = {'x': 0, 'd': 0, 'y': 0, 'yaw': 0, 'pitch': 0, 'bank': 0, 'jump': 0, 'speed': 0, 'time': 0, 'hits': 0, 'length': 0, 'top': 0}
        self.run = start_work(work_for(role), course, self.r, seed, physics)
        self.cat = self.run.kind == 'groom'
        if self.cat: self.run.path.clear()
        self.view = view
        self.seen = None

    def update(self, w, dt, state, work, freeze):
        r = self.r
        for k in ('x', 'd', 'y', 'yaw', 'pitch', 'bank', 'jump', 'speed'): r[k] = state.get(k) or 0
        if work is not None and work is not self.seen:
            self.seen = work; resume_work(self.run, work)
        if self.cat: self.run.sweep(r)
        if self.view is not None: self.view.frame(w, dt, r, freeze, True)


def debrief(panel, run, rider):
    """Rewrites the finish panel of an ordinary run for a work run (see the shortcut above for the panel shape)."""
    own = getattr(run, 'debrief', None)
    if own: return own(panel)
    title, total = panel.get('h2'), panel.get('total')
    if title is not None:
        title['textContent'] = 'Not finished' if run.failed else 'Lane groomed' if run.kind == 'groom' else 'Casualty delivered' if run.kind == 'rescue' else \
            roles[run.kind]['name'] + (' done' if run.score()['success'] else ' · not this time')
    if total is None: return
    total.setdefault('after', []).append({'className': 'penalty', 'textContent': run.failed or run.summary(rider)})


if __name__ == '__main__':                      # python vento_jobs.py : hand-derived checks, no node
    def course(length=1020, seed=131, rolls=()):
        return {'length': length, 'seed': seed, 'rolls': [dict(r) for r in rolls], 'm': {'weather': 0}, 'dayKey': '', 'day': None,
                'center': lambda d: 3 * sin(d * .01), 'half': lambda d: 16.0, 'direction': lambda d: atan(.03 * cos(d * .01)),
                'heightAt': lambda x, d: -.25 * d, 'middle': lambda d: -.25 * d}
    rnd = random(5)
    assert abs_(rnd() - 0.21334223286248744) > 0 and 0 <= rnd() < 1
    g = random(-.5)                                     # (seed + 0x6D2B79F5) | 0: add first, then truncate
    assert [g(), g()] == [0.8964226141106337, 0.189478256739676]
    assert js_hypot(2, 3) == 3.6055512754639896 != math.hypot(2, 3) and js_hypot(1.5, 2.5) == 2.91547594742265
    assert js_hypot() == 0 and js_hypot(math.nan, -math.inf) == math.inf and js_hypot(math.nan, 1) != js_hypot(math.nan, 1)
    assert js_round(2.5) == 3 and js_round(-2.5) == -2 and js_round(.49999999999999994) == 0
    assert js_str(60.0) == '60' and js_str(87.5) == '87.5'
    assert posts(1020) == [306, 561, 816] and route_plan(7) == 'RRL' and sides('LRL') == 'left, right, left'
    assert route_plan(-1) is None and route_plan(7.5) is None and route_plan(-6) == 'LRL' and u32(None) == 0 and u32(-1) == 4294967295
    assert [js_str(x) for x in (60, 60.5, 1e-7, 1e21, 2 ** 60, -0.0)] == ['60', '60.5', '1e-7', '1e+21', '1152921504606847000', '0']
    assert report_work('supplies', 0, {**blank(), 'hits': 1}, [])['detail'] == 'Spare parts delivered · 1 knock'
    assert report_work('scout', 0, {**blank(), 'path': 'LRR'}, ['workshop'])['credits'] == 25 + 20 + 15
    assert report_work('rescue', 0, {**blank(), 'phase': 'carry', 'jolts': 2}, [])['stars'] == 2
    c = course()
    # Grooming: the lane is the last kilometre; driving it straight down the middle covers it.
    r = {'x': 0, 'd': 0, 'y': 0, 'yaw': 0, 'speed': 0, 'turn': 0, 'tuck': 0, 'brake': 0, 'pitch': 0, 'bank': 0, 'top': 0, 'time': 0, 'length': 0, 'hits': 0}
    run = start_work('groom', c, r)
    l = run.lane
    assert l['start'] == 36 and l['d0'] == 48 and l['across'] == 12 and l['rows'] == 964 and r['d'] == 36
    events = []
    for _ in range(200000):
        if r.get('ended'): break
        run.tick(r, c, run.pilot(r), 1 / 30, True, lambda n, v=None: events.append(n))
    groomed = run.cover
    assert r['ended'] and run.cover > 90 and not r['hits'], (run.cover, r['hits'])
    assert run.result()['finished'] and run.hud().startswith('Lane groomed') and events[-1] == 'finish'
    cam = Snowcat(c, run)
    w = {'time': 1.0, 'camera': {'aspect': 1.5}, 'fx': {'puff': lambda *a: None}, 'cameraMode': 'chase'}
    assert cam.frame(w, 1 / 60, {**r, 'pitch': 0, 'bank': 0}, False) and cam.laid == min(len(run.path), cam.rows - 1)
    assert darkness(c) == .2 and darkness({'m': {'weather': 5}}) == 1 and after_dark(dict(c))['m']['weather'] == 5
    # Rescue: the casualty site, loading and the phases, with a stand-in physics that just slides.
    def slide(r, c, u, dt, assist, emit, o):
        r['time'] += dt; r['d'] += r['speed'] * dt; r['x'] += sin(r['yaw']) * r['speed'] * dt
        r['speed'] = 1.0 if u.get('brake') else 6.0; r['top'] = max(r['top'], r['speed'])
    r = {'x': 0, 'd': 0, 'yaw': 0, 'speed': 0, 'top': 0, 'time': 0, 'contact': True, 'down': 0, 'falls': 0, 'wobble': 0, 'vy': 0}
    run = start_work('rescue', c, r, physics=slide)
    s = run.site
    assert c['length'] * .36 <= s['d'] <= c['length'] * .48 and s['side'] in (-1, 1)
    r.update(d=s['d'] - 3, x=s['x'], speed=1.0)
    run.tick(r, c, {'brake': True}, 1 / 120)
    assert run.phase == 'load' and run.loaded and run.hud(r) == 'Loading'
    for _ in range(240): run.tick(r, c, {}, 1 / 120)
    assert run.phase == 'carry' and run.summary() == 'Not one jolt to the sled'
    # Duty: posts and the scout's path.
    r = {'x': 5, 'd': 0, 'yaw': 0, 'speed': 5, 'top': 0, 'time': 0, 'contact': True, 'down': 0, 'edge': 0}
    run = start_work('scout', c, r, 1, physics=lambda r, c, u, dt, a, emit, o: r.update(d=r['d'] + 100))
    for _ in range(9): run.tick(r, c, {}, 1 / 120)
    assert run.tally['path'] == 'RRR' and run.report()['path'] == 'RRR' and run.score()['stars'] == 2
    p = {'h2': {}, 'total': {}}
    debrief(p, run, r)
    assert p['h2']['textContent'] == 'Patrol sweep done' and p['total']['after'][0]['textContent'] == '2 of 3 posts checked'
    print('vento_jobs self-check ok: lane %d rows x %d, groomed %.1f%%, rescue site %.0f m, scout path %s' % (l['rows'], l['across'], groomed, s['d'], run.tally['path']))
