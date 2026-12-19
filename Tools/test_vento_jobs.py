"""Checks Tools/vento_jobs.py against the original JavaScript (AlpineWorld 2.10 src/duties.js, work.js, rescue.js,
groomer.js, with the scoring from resort.js) run in node.
Run: python Tools/test_vento_jobs.py   (needs node; see vento_jsref.py for where the JavaScript comes from)

How the runs are compared: node loads copies of duties.js, rescue.js, groomer.js and work.js whose only change is
that their `import {tick} from './physics.js'` points at a wrapper around the real physics.js tick that records the
rider fields and events each physics step produced. The Python runs get those recordings as their `physics`
callable, so both sides step the same job logic through the same rider physics and the same controls, and the
rider, controls, events and run state are compared after every step. The course's center/half/middle are the real
makeCourse ones sampled every metre and interpolated the same way on both sides (node rides on that course too);
the grooming runs use a made-up ground heightAt(x, d) written identically on both sides. check_scripted_runs swaps the
real physics for a script (rider fields and events a step, given as data) to reach the job branches real rides seldom
do (a bank, a tree or rough snow under the sled, a bump in the air, class turns either side of the swing limit, the
carry pilot across both edges of a roll's window, stopping a hair either side of 7 m from the casualty); the
recorder hands those steps to the Python run the same way. check_hypot holds js_hypot to node's Math.hypot bit for
bit, and the random streams are compared exactly."""
import sys, os, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vento_jsref import run_js, same, rand, main, Skip, has_three
import vento_jobs as v

COMMON = r"""
const fs=await import('node:fs'),os=await import('node:os'),path=await import('node:path'),url=await import('node:url');
const T=await import('three');
const three=typeof T.REVISION==='string';
const {makeCourse,random,clamp}=await src('trails');
const {spawn,step}=await src('physics');
const {parseDay}=await src('day');
const RS=await src('resort');
// Copies of the four job modules whose physics import goes through a recorder.
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vento-jobs-'));
process.on('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));
const own=['physics','duties','rescue','groomer','work'];
for(const n of own.slice(1)){
  const t=fs.readFileSync(new URL(n+'.js',__src),'utf8').replace(/from\s*'\.\/([\w-]+)\.js'/g,(m,k)=>own.includes(k)?m:'from '+JSON.stringify(__src+k+'.js'));
  fs.writeFileSync(path.join(dir,n+'.js'),t);
}
fs.writeFileSync(path.join(dir,'physics.js'),'import * as P from '+JSON.stringify(__src+'physics.js')+';\nexport * from '+JSON.stringify(__src+'physics.js')+';\n'+
  'export function tick(r,c,u,dt,assist=true,emit=()=>{},o=null){const ev=[],e=(n,v)=>{ev.push([n,v===undefined?null:v]);emit(n,v)};'+
  // A scripted ride (globalThis.__script) stands in for the physics to reach the job branches on purpose.
  'if(globalThis.__script)globalThis.__script(r,c,u,dt,e);else P.tick(r,c,u,dt,assist,e,o);globalThis.__phys?.(r,u,ev)}\n');
// And one more copy of work.js for a crewmate without its models (Mate's view is not ported, and the stand-in
// three.js cannot build them): workView alone is replaced, by a view that draws nothing.
{const t=fs.readFileSync(path.join(dir,'work.js'),'utf8'),u=t.replace(/^export const workView=.*$/m,'export const workView=()=>({frame(){return false},dispose(){}})');
 if(u===t)throw new Error('workView not found in work.js');fs.writeFileSync(path.join(dir,'work-noview.js'),u)}
const load=n=>import(url.pathToFileURL(path.join(dir,n+'.js')).href);
const W=await load('work'),WV=await load('work-noview'),D=await load('duties'),R=await load('rescue'),G=await load('groomer');
const LO=-40;
// The real course's middle line, width and profile, a sample a metre, read back by straight lines.
function course(m,route,day,synthetic=false){
  const c=makeCourse(m,route,{},'free',day?parseDay(day):null);
  const C=[],H=[],M=[];
  for(let i=0,n=Math.ceil(c.length+100-LO)+1;i<n;i++){const d=LO+i;C.push(c.center(d));H.push(c.half(d));M.push(c.middle(d))}
  const lerp=t=>d=>{const u=d-LO;if(u<=0)return t[0];const k=t.length-1;if(u>=k)return t[k];const i=Math.floor(u),f=u-i;return t[i]+(t[i+1]-t[i])*f};
  const center=lerp(C),half=lerp(H),middle=lerp(M);
  Object.assign(c,{center,half,middle,direction:d=>Math.atan((center(d+1)-center(d-1))*.5)});
  if(synthetic)c.heightAt=(x,d)=>{const e=x-center(d);return middle(d)+.0016*(e*e)+.12*Math.sin(.21*x+.05*d)};
  c.__t={C,H,M,synthetic};
  return c;
}
const exportCourse=c=>({length:c.length,seed:c.seed,rolls:c.rolls.map(r=>({d:r.d,x:r.x})),m:c.m,dayKey:c.dayKey,
  day:c.day?{sun:c.day.sun,day:{hour:c.day.day.hour}}:null,LO,C:c.__t.C,H:c.__t.H,M:c.__t.M,synthetic:c.__t.synthetic});
globalThis.document={createElement:t=>({tag:t})};
function deb(run,r,h2=true,tot=true){
  const title=h2?{}:null,lines=[],total=tot?{after:x=>lines.push({className:x.className,textContent:x.textContent})}:null;
  W.debrief({querySelector:s=>s==='h2'?title:s==='.total'?total:null},run,r);
  return {h2:title,lines};
}
const KEYS=['x','d','y','yaw','speed','top','time','contact','down','edge','ended','result','falls','wobble','vy','hits'];
const pick=r=>{const o={};for(const k of KEYS)o[k]=r[k]??null;o.crash=!!r.crash;return o};
const SEEN=['x','d','yaw','speed','top','time','ended','result'];
const seen=r=>{const o={};for(const k of SEEN)o[k]=r[k]??null;return o};
"""


# ------------------------------------------------------------------------------------------------ Python side
def course_py(e):
    LO = e['LO']

    def lerp(t):
        k = len(t) - 1

        def f(d):
            u = d - LO
            if u <= 0: return t[0]
            if u >= k: return t[k]
            i = math.floor(u); fr = u - i
            return t[i] + (t[i + 1] - t[i]) * fr
        return f
    center, half, middle = lerp(e['C']), lerp(e['H']), lerp(e['M'])
    c = {'length': e['length'], 'seed': e['seed'], 'rolls': e['rolls'], 'm': e['m'], 'dayKey': e['dayKey'], 'day': e['day'],
         'center': center, 'half': half, 'middle': middle, 'direction': lambda d: math.atan((center(d + 1) - center(d - 1)) * .5)}
    if e['synthetic']:
        def heightAt(x, d):
            q = x - center(d)
            return middle(d) + .0016 * (q * q) + .12 * math.sin(.21 * x + .05 * d)
        c['heightAt'] = heightAt
    return c


KEYS = ['x', 'd', 'y', 'yaw', 'speed', 'top', 'time', 'contact', 'down', 'edge', 'ended', 'result', 'falls', 'wobble', 'vy', 'hits']
SEEN = ['x', 'd', 'yaw', 'speed', 'top', 'time', 'ended', 'result']
def seen(r): return {k: r.get(k) for k in SEEN}


def debrief_py(run, r, h2=True, tot=True):
    p = {'h2': {} if h2 else None, 'total': {} if tot else None}
    v.debrief(p, run, r)
    return {'h2': p['h2'], 'lines': (p['total'] or {}).get('after', [])}


def duty_state(run, r):
    return {'tally': dict(run.tally), 'side': run.side, 'swing': run.swing, 'told': run.told, 'failed': run.failed,
            'passed': [p['passed'] for p in run.posts], 'hud': run.hud(r)}


def rescue_state(run, r):
    return {k: getattr(run, k) for k in ('phase', 'jolts', 'wait', 'rest', 'told', 'approach', 'lat', 'latSlow', 'lift', 'vy',
                                         'swing', 'over', 'failed', 'loaded')} | {'drive': dict(run.drive), 'hud': run.hud(r)}


def wild_controls(u, sc, noise):
    if sc.get('push'): u['steer'] = v.clamp(u['steer'] + sc['push'], -1, 1)
    if sc.get('wild'):
        u['steer'] = v.clamp(u['steer'] + (noise() - .5) * sc['wild'], -1, 1)
        if noise() < .01: u['brake'] = not u['brake']
        if noise() < .01: u['tuck'] = not u['tuck']


WILD_JS = r"""
const wild=(u,sc,noise)=>{if(sc.push)u.steer=clamp(u.steer+sc.push,-1,1);if(sc.wild){u.steer=clamp(u.steer+(noise()-.5)*sc.wild,-1,1);if(noise()<.01)u.brake=!u.brake;if(noise()<.01)u.tuck=!u.tuck}};
"""

RIDE_JS = COMMON + WILD_JS + r"""
const dutyState=(run,r)=>({tally:{...run.tally},side:run.side,swing:run.swing,told:run.told,failed:run.failed,passed:run.posts.map(p=>p.passed),hud:run.hud(r)});
const rescueState=(run,r)=>({phase:run.phase,jolts:run.jolts,wait:run.wait,rest:run.rest,told:run.told,approach:run.approach,lat:run.lat,latSlow:run.latSlow,
  lift:run.lift,vy:run.vy,swing:run.swing,over:run.over,failed:run.failed,loaded:run.loaded,drive:{...run.drive},hud:run.hud(r)});
const res=[];
for(const sc of input){
  const c=course(sc.m,sc.route,sc.day),r=spawn(c,!!sc.board),run=W.startWork(sc.kind,c,r,sc.seed);
  const posts=run.posts?.map(p=>p.d);
  let at=sc.at;
  if(at!=null){
    if(at<0)at=sc.kind==='rescue'?run.site.d+at:posts[sc.post??0]+at;
    if(at>1)Object.assign(r,{d:at});else Object.assign(r,{d:c.length*at});
    r.x=c.center(r.d)+(sc.dx||0);r.y=r.ground=c.heightAt(r.x,r.d);r.time=sc.time||0;r.speed=sc.speed||0;r.yaw=sc.yaw||0;
  }
  if(sc.resume)W.resumeWork(run,sc.resume);
  // script: one entry a physics step, {set: rider fields, off: x across the piste in half widths, ev: [[name, value]]};
  // the rider slides on at its speed. The recorder below hands the Python run the same rider and events.
  let k=0;globalThis.__script=sc.script?(r,c,u,dt,emit)=>{const s=sc.script[k++]||{};r.d+=r.speed*dt;r.time+=dt;
    if(s.off!=null)r.x=c.center(r.d)+s.off*c.half(r.d);Object.assign(r,s.set||{});for(const [n,v] of s.ev||[])emit(n,v)}:null;
  const r0=pick(r),steps=[],noise=random(sc.noise||1);
  let phys=null;globalThis.__phys=(rr,u,ev)=>{phys={r:pick(rr),jump:u.jump,ev}};
  for(let i=0;i<sc.steps&&!r.ended;i++){
    const u=run.pilot(r,sc.care),pilot={...u};
    wild(u,sc,noise);
    const ev=[];phys=null;
    run.tick(r,c,u,sc.dt??step,sc.assist??true,(n,v)=>ev.push([n,v===undefined?null:v]),sc.o??null);
    steps.push({phys,pilot,ev,r:seen(r),u:{...u},run:sc.kind==='rescue'?rescueState(run,r):dutyState(run,r)});
  }
  const end={result:run.result(),summary:run.summary(r),checkpoint:RS.checkpoint(run),tip:run.tip??null,debrief:deb(run,r),
    bare:deb(run,r,false,true),title:deb(run,r,true,false)};
  if(run.kind==='rescue')Object.assign(end,{site:run.site});
  else Object.assign(end,{seed:run.seed,plan:run.plan,posts:run.posts,score:run.score(),report:run.report()});
  res.push({course:exportCourse(c),r0,steps,end});
}
out(res);
"""


def ride_py(sc, js):
    c = course_py(js['course'])
    r = dict(js['r0'])
    cur = {}

    def physics(r_, c_, u, dt, assist, emit, o):
        rec = cur['phys']
        assert rec is not None, 'the Python run called the physics where the JavaScript did not'
        cur['phys'] = None
        r_.update(rec['r']); u['jump'] = rec['jump']
        for n, val in rec['ev']: emit(n, val)
    run = v.start_work(sc['kind'], c, r, sc.get('seed', 0), physics=physics)
    if sc.get('resume'): v.resume_work(run, sc['resume'])
    noise = rand(sc.get('noise') or 1)
    steps = []
    for st in js['steps']:
        cur['phys'] = st['phys']
        u = run.pilot(r, sc['care']); pilot = dict(u)
        wild_controls(u, sc, noise)
        ev = []
        run.tick(r, c, u, sc.get('dt', 1 / 120), sc.get('assist', True), lambda n, val=None: ev.append([n, val]), sc.get('o'))
        assert cur['phys'] is None, 'the JavaScript called the physics where the Python run did not'
        steps.append({'pilot': pilot, 'ev': ev, 'r': seen(r), 'u': dict(u),
                      'run': rescue_state(run, r) if sc['kind'] == 'rescue' else duty_state(run, r)})
    end = {'result': run.result(), 'summary': run.summary(r), 'checkpoint': v.checkpoint(run), 'tip': run.tip, 'debrief': debrief_py(run, r),
           'bare': debrief_py(run, r, False, True), 'title': debrief_py(run, r, True, False)}
    if run.kind == 'rescue': end['site'] = run.site
    else: end.update(seed=run.seed, plan=run.plan, posts=run.posts, score=run.score(), report=run.report())
    return {'steps': steps, 'end': end}, r


def compare_rides(scenarios):
    js = run_js(RIDE_JS, scenarios)
    n = 0
    for i, (sc, j) in enumerate(zip(scenarios, js)):
        py, _ = ride_py(sc, j)
        for s in j['steps']: s.pop('phys')
        try: same({'steps': j['steps'], 'end': j['end']}, py)
        except AssertionError as e: raise AssertionError(f'scenario {i} {sc}: {e}') from None
        n += len(j['steps'])
    return js, n


# -------------------------------------------------------------------------------------------------- checks
def check_resort_scoring():
    roles = ['rescue', 'crew', 'school', 'scout', 'supplies', 'survey', 'other']
    works = []
    for path in ['', 'L', 'R', 'LR', 'RRL', 'LRL', 'LLR', 'RLR', 'LRR', 'RLL', 'RRR', 'LLL', 'LRLR']:
        works.append({**v.blank(), 'path': path})
    for n in range(0, 6):
        works.append({**v.blank(), 'hits': n, 'hard': n % 2})
        works.append({**v.blank(), 'hits': 0, 'hard': n})
    for x in [0, 15, 16, 27, 28, 39, 40, 41, 59, 60, 61, 149, 150, 299, 300, 301, 69, 70, 79, 80, 89, 90, 100, 60.5, 87.25]:
        works.append({**v.blank(), 'arcs': x, 'powder': x, 'cover': x})
    for ph in ['reach', 'load', 'carry']:
        for j in range(0, 6): works.append({**v.blank(), 'phase': ph, 'jolts': j})
    builts = [[], ['workshop'], ['patrol'], ['workshop', 'patrol', 'snow']]
    seeds = [0, 1, 2, 3, 4, 5, 6, 7, 11, 4294967295]
    data = {'roles': roles, 'works': works, 'builts': builts, 'seeds': seeds, 'lengths': [0, 1, 870, 1020, 1490, 2900, 3100, 333.3, 1001]}
    js = run_js(r"""
const RS=await src('resort');const {roles,works,builts,seeds,lengths}=input;
const rep=[],pay=[];
for(const role of roles)for(const w of works)for(const b of builts)rep.push(RS.reportWork(role,seeds[rep.length%seeds.length],w,b));
for(const role of roles)for(const s of [0,1,2,3,true])for(const b of builts)pay.push(RS.payment(role,s,b));
out({rep,pay,posts:lengths.map(RS.posts),plans:seeds.map(RS.routePlan),sides:seeds.map(s=>RS.sides(RS.routePlan(s))),blank:RS.blank(),marks:RS.marks,roles:RS.roles,
  none:RS.checkpoint(null)});
""", data)
    rep, pay, i = [], [], 0
    for role in roles:
        for w in works:
            for b in builts:
                rep.append(v.report_work(role, seeds[len(rep) % len(seeds)], w, b))
    for role in roles:
        for s in [0, 1, 2, 3, True]:
            for b in builts: pay.append(v.payment(role, s, b))
    same(js, {'rep': rep, 'pay': pay, 'posts': [v.posts(L) for L in data['lengths']], 'plans': [v.route_plan(s) for s in seeds],
              'sides': [v.sides(v.route_plan(s)) for s in seeds], 'blank': v.blank(), 'marks': v.marks, 'roles': v.roles,
              'none': v.checkpoint(None)})


def check_random_site_lane_darkness():
    cases = [[m, rt, day] for m in range(9) for rt in range(7) for day in ([None, '4-0'] if (m + rt) % 3 == 0 else ['2-1'])]
    js = run_js(COMMON + r"""
// The last ones: the JS adds 0x6D2B79F5 to the seed as a double and truncates after (fractions below 0, past 2**53).
const seeds=[0,1,17,131,655,4294967295,-1,-7,2**31,123456789,-.5,-7.5,2**53+2,2.5,.25,1e15+.5,-(2**40)-.75,-0x6D2B79F5+.5,
  -0x6D2B79F5-.5,-1e-300,2**60+3,1e300,-1e300,undefined,NaN,Infinity,-Infinity];
const streams=seeds.map(s=>{const g=random(s);return Array.from({length:12},g)});
const res=[];
for(const [m,rt,day] of input){
  const c=course(m,rt,day,true),l=G.lane(c);
  res.push({course:exportCourse(c),site:R.site(c),lane:{...l,xs:Array.from({length:60},(_,i)=>l.x(l.start-30+i*(c.length-l.start+60)/59))},
    dark:G.darkness(c),night:W.afterDark({...c,m:{...c.m}}).m,nightKey:W.afterDark({...c,m:{...c.m}}).dayKey});
}
const darks=[];
for(const weather of [0,1,2,3,4,5,6,-1,undefined,2.5,3,5,Infinity,NaN])for(const day of [null,{sun:0},{sun:.3},{sun:1},{sun:1.4},{sun:-.2}])
  darks.push(G.darkness({m:{weather},day}));
const dark2=[];
for(const m of [{weather:5},{weather:5,dark:true},{weather:5,dark:false},{weather:0},{weather:4,dark:true}])for(const dayKey of [undefined,'','4-0'])
  {const c=W.afterDark({m:{...m},dayKey});dark2.push({m:c.m,dayKey:c.dayKey??null})}
out({streams,res,darks,dark2,cat:G.cat,reach:R.reach,knock:R.knock,kinds:D.dutyKinds,
  roles:['crew','rescue','school','scout','supplies','survey','groom','',null].map(W.workFor)});
""", cases)
    seeds = [0, 1, 17, 131, 655, 4294967295, -1, -7, 2 ** 31, 123456789, -.5, -7.5, 2 ** 53 + 2, 2.5, .25, 1e15 + .5, -(2 ** 40) - .75,
             -0x6D2B79F5 + .5, -0x6D2B79F5 - .5, -1e-300, 2 ** 60 + 3, 1e300, -1e300, None, math.nan, math.inf, -math.inf]
    streams = []
    for s in seeds:
        g = v.random(s); streams.append([g() for _ in range(12)])
    same(js['streams'], streams, 0)
    res = []
    for e in js['res']:
        c = course_py(e['course'])
        l = v.lane(c)
        l['xs'] = [l['x'](l['start'] - 30 + i * (c['length'] - l['start'] + 60) / 59) for i in range(60)]
        night = v.after_dark({**c, 'm': dict(c['m'])})
        res.append({'site': v.site(c), 'lane': l, 'dark': v.darkness(c), 'night': night['m'], 'nightKey': night['dayKey']})
        e.pop('course')
    darks = []
    for weather in [0, 1, 2, 3, 4, 5, 6, -1, None, 2.5, 3.0, 5.0, math.inf, math.nan]:
        for day in [None, {'sun': 0}, {'sun': .3}, {'sun': 1}, {'sun': 1.4}, {'sun': -.2}]:
            darks.append(v.darkness({'m': {'weather': weather}, 'day': day}))
    dark2 = []
    for m in [{'weather': 5}, {'weather': 5, 'dark': True}, {'weather': 5, 'dark': False}, {'weather': 0}, {'weather': 4, 'dark': True}]:
        for key in [None, '', '4-0']:
            c = {'m': dict(m)}
            if key is not None: c['dayKey'] = key
            c = v.after_dark(c); dark2.append({'m': c['m'], 'dayKey': c.get('dayKey')})
    same(js, {'streams': streams, 'res': res, 'darks': darks, 'dark2': dark2, 'cat': v.cat, 'reach': v.reach, 'knock': v.knock,
              'kinds': v.dutyKinds, 'roles': [v.work_for(x) for x in ['crew', 'rescue', 'school', 'scout', 'supplies', 'survey', 'groom', '', None]]})
    print('     ', len(cases), 'courses: random, site, lane, darkness, afterDark')


def check_hypot():
    """js_hypot against node's Math.hypot bit for bit: the job compares hypot with 7 m (rescue reach) and 1 m (the
    corduroy path) and normalises the corduroy rows with it. Python's math.hypot differs in the last bit for about a
    third of these inputs."""
    import random as pyrandom
    g = pyrandom.Random(7)
    cases = []
    for i in range(40000):
        scale = 10 ** g.uniform(-4, 4)
        cases.append([g.uniform(-1, 1) * scale for _ in range(2 + i % 2)])
    cases += [[], [0], [-0.0, 0], [3, 4], [-3, -4, -12], [1e308, 1e308], [5e-324, 5e-324], [1e-200, 1e-200, 1e-200], [7, 0], [0, 1, 0],
              ['NaN', 1], [1, 'Infinity'], ['NaN', '-Infinity'], ['NaN', 0], [2, 3], [1.5, 2.5]]
    js = run_js("out(input.map(a=>Math.hypot(...a.map(x=>typeof x==='string'?Number(x):x))))", cases)
    num = {'NaN': math.nan, 'Infinity': math.inf, '-Infinity': -math.inf}
    py = [v.js_hypot(*[num.get(x, x) if isinstance(x, str) else x for x in a]) for a in cases]
    same(js, py, 0)
    off = sum(1 for a, j in zip(cases, js) if not any(isinstance(x, str) for x in a) and math.hypot(*a) != j)
    assert off > 1000, off                          # the check would see math.hypot's last bit
    print('     ', len(cases), 'hypot cases bit for bit (math.hypot differs in', off, 'of them)')


def check_duty_runs():
    sc = []
    for kind, (m, rt, day), seed in [('school', (0, 0, '4-0'), 0), ('scout', (3, 1, None), 1), ('supplies', (5, 0, '1-5'), 2), ('survey', (8, 4, '3-3'), 3),
                                     ('scout', (2, 2, '2-1'), 7), ('school', (6, 3, None), 11)]:
        base = dict(kind=kind, m=m, route=rt, day=day, seed=seed)
        sc.append({**base, 'at': -60, 'post': 0, 'care': 1, 'steps': 2400, 'speed': 8})
        sc.append({**base, 'at': -40, 'post': 2, 'care': 0, 'steps': 1500, 'speed': 12, 'wild': 1.6, 'noise': seed + 5, 'dx': 4})
    sc.append(dict(kind='supplies', m=1, route=2, day=None, seed=4, at=.97, care=1, steps=1800, speed=10, wild=2.2, noise=9))
    sc.append(dict(kind='survey', m=4, route=0, day='0-0', seed=5, at=-30, post=1, care=1, steps=1500, speed=14, assist=False))
    sc.append(dict(kind='scout', m=0, route=0, day='4-0', seed=6, at=-20, post=1, care=1, steps=600, speed=10, board=True,
                   resume={'path': 'R', 'hits': 2, 'hard': 1, 'powder': 33, 'arcs': 4}))
    sc.append(dict(kind='school', m=7, route=1, day=None, seed=8, at=.5, care=1, steps=900, speed=9, dt=1 / 60,
                   resume={'path': 'LR', 'hits': 0, 'hard': 0, 'powder': 12, 'arcs': 15}))
    # Off the line on purpose: into the banks and the trees, falls and knocks.
    sc.append(dict(kind='supplies', m=0, route=0, day='4-0', seed=2, at=.4, care=0, steps=2400, speed=14, push=.85, wild=1, noise=31, dx=12, yaw=.7, assist=False))
    sc.append(dict(kind='supplies', m=6, route=1, day=None, seed=3, at=.6, care=0, steps=2400, speed=19, push=-.9, assist=False, noise=32, dx=-10, yaw=-.8))
    sc.append(dict(kind='survey', m=1, route=0, day=None, seed=3, at=.3, care=0, steps=1200, speed=20, assist=False, dx=-9, yaw=-.9))
    sc.append(dict(kind='school', m=2, route=0, day='2-1', seed=4, at=.3, care=1, steps=2400, speed=10, push=.5, wild=2, noise=33))
    js, n = compare_rides(sc)
    said = sorted({e[1]['text'].split(' · ')[0] for j in js for st in j['steps'] for e in st['ev'] if e[0] == 'work'})
    print('     ', len(sc), 'duty rides,', n, 'steps; job messages:', ', '.join(said))


def check_rescue_runs():
    sc = []
    for (m, rt, day) in [(0, 0, '4-0'), (3, 1, None), (5, 0, '1-5'), (8, 4, '3-3'), (2, 2, '2-1')]:
        base = dict(kind='rescue', m=m, route=rt, day=day)
        # From above the casualty: reach, stop, load and carry the sled on.
        sc.append({**base, 'at': -190, 'care': 1, 'steps': 4200, 'speed': 9})
        # Ridden as any other run: past the casualty, and the job is lost.
        sc.append({**base, 'at': -80, 'care': 0, 'steps': 1200, 'speed': 14})
    # Carrying near the bottom (reconnected mid-shift), rough driving and by hand.
    sc.append(dict(kind='rescue', m=1, route=2, day=None, at=.96, care=0, steps=2400, speed=6, wild=2.4, noise=4, resume={'phase': 'carry', 'jolts': 1}))
    sc.append(dict(kind='rescue', m=4, route=0, day='0-0', at=.9, care=1, steps=2400, speed=4, assist=False, resume={'phase': 'carry', 'jolts': 0}))
    sc.append(dict(kind='rescue', m=6, route=3, day=None, at=.93, care=0, steps=2400, speed=2, assist=False, o={'classic': True}, wild=1.5, noise=12,
                   resume={'phase': 'carry', 'jolts': 2}))
    sc.append(dict(kind='rescue', m=0, route=1, day='4-0', at=.6, care=1, steps=600, speed=0, resume={'phase': 'load', 'jolts': 0}))
    sc.append(dict(kind='rescue', m=0, route=2, day=None, at=.5, care=1, steps=300, speed=3, resume={'jolts': 0}))
    sc.append(dict(kind='rescue', m=8, route=0, day=None, at=.95, care=1, steps=1200, speed=12, board=True, dt=1 / 60, resume={'phase': 'carry', 'jolts': 5}))
    sc.append(dict(kind='rescue', m=0, route=0, day='4-0', at=.7, care=0, steps=2400, speed=12, push=.8, noise=41, dx=10, yaw=.7, assist=False, resume={'phase': 'carry', 'jolts': 0}))
    sc.append(dict(kind='rescue', m=3, route=2, day=None, at=.6, care=0, steps=2400, speed=18, push=-.7, wild=1, noise=42, dx=-10, yaw=-.9, assist=False, resume={'phase': 'carry', 'jolts': 0}))
    sc.append(dict(kind='rescue', m=5, route=4, day='1-5', at=-150, care=0, steps=2400, speed=12, push=.6, noise=43))
    js, n = compare_rides(sc)
    said = sorted({e[1]['text'].split(' · ')[0] for j in js for st in j['steps'] for e in st['ev'] if e[0] == 'work'})
    print('      job messages:', ', '.join(said))
    phases = sorted({s['run']['phase'] for j in js for s in j['steps']})
    jolts = sum(j['end']['result']['jolts'] for j in js)
    assert phases == ['carry', 'load', 'reach'], phases
    print('     ', len(sc), 'rescue rides,', n, 'steps, phases', phases, 'jolts', jolts, 'failed', sum(1 for j in js if j['steps'] and j['steps'][-1]['run']['failed']))



def script(n, at):
    """A scripted ride n physics steps long: `at` maps a step to its {set, off, ev}."""
    return [at.get(i, {}) for i in range(n)]


def messages(j): return [e[1]['text'] for st in j['steps'] for e in st['ev'] if e[0] == 'work']


def reach_edges():
    """Two rider points beside Mountain 0 run 0's casualty: one where V8's hypot is under 7 m and Python's
    math.hypot is not, one the other way round."""
    c = course_py(run_js(COMMON + "out(exportCourse(course(0,0,null)))"))
    s = v.site(c)
    found = {}
    for i in range(200000):
        a = .3 + i * 1e-4
        x, d = s['x'] + 7 * math.cos(a), s['d'] - 7 * math.sin(a)
        dx, left = x - s['x'], s['d'] - d
        j, p = v.js_hypot(dx, left) < 7, math.hypot(dx, left) < 7
        if j != p: found.setdefault(j, (x, d))
        if len(found) == 2: return [found[True], found[False]]
    raise AssertionError('no point found where the two hypots disagree at 7 m')


def check_scripted_runs():
    """Job branches a real ride seldom reaches, ridden with scripted rider physics on both sides."""
    calm = {'set': {'contact': True, 'down': 0, 'edge': 0, 'wobble': 0, 'vy': 0, 'falls': 0}}
    carry = dict(kind='rescue', day=None, care=1, speed=6, resume={'phase': 'carry', 'jolts': 0})
    sc = [
        # With the sled: a bank, a tree, rough snow (just over and just under the wobble limit), a bump, a fall.
        dict(carry, m=0, route=0, at=.5, steps=1000, script=script(1000, {
            0: calm, 10: {'ev': [['bank', None]]}, 130: {'ev': [['tree', None]]}, 250: {'set': {'wobble': .22}},
            370: {'set': {'wobble': .21}}, 380: {'set': {'wobble': .4}}, 500: {'set': {'wobble': .66}},
            620: {'set': {'vy': 5}}, 740: {'ev': [['land', .3]]}, 745: {'ev': [['land', .2]]}, 990: {'set': {'falls': 1}}})),
        # A bump while a jolt still rests, then the runners leave the snow while the bump is still felt: no jolt.
        dict(carry, m=3, route=1, at=.4, steps=400, script=script(400, {
            0: calm, 10: {'ev': [['tree', None]]}, 114: {'set': {'vy': 5}}, **{i: {'set': {'contact': False}} for i in range(115, 141)},
            141: {'set': {'contact': True}}, 300: {'set': {'vy': 0}}})),
        # The sled led into a turn the physics would throw.
        dict(carry, m=5, route=0, at=.6, steps=300, script=script(300, {0: calm, 20: {'set': {'yaw': .3}}, 150: {'set': {'yaw': -.2}}})),
    ]
    duty = dict(day=None, care=1, speed=8, seed=3)
    knocks = {0: calm, 10: {'ev': [['tree', None]]}, 20: {'ev': [['bank', None]]}, 30: {'ev': [['fall', None]]},
              40: {'ev': [['land', .6]]}, 50: {'ev': [['land', .5]]}, 60: {'ev': [['land', .55]]}}
    for kind in ('supplies', 'school'):
        sc.append(dict(duty, kind=kind, m=2, route=1, at=.2, steps=120, script=script(120, knocks)))
    # Class turns: the edge held .33, .525, .58, .25, .625, .3 and .75 s before it goes over (the limit is .55 s).
    flips, i, side = {0: calm}, 1, 1
    for hold in (40, 63, 70, 30, 75, 36, 90):
        flips[i] = {'set': {'edge': .5 * side}}; i += hold; side = -side
    flips[i] = {'set': {'edge': .5 * side}}
    sc.append(dict(duty, kind='school', m=1, route=0, at=.3, steps=i + 20, script=script(i + 20, flips)))
    # Too slow and too fast for the class while the edge swings.
    sc.append(dict(duty, kind='school', m=1, route=0, at=.3, speed=13, steps=200, script=script(200, {0: calm, 1: {'set': {'edge': .5}}, 100: {'set': {'edge': -.5}}})))
    # Fresh snow at exactly 1 m a step: the survey says so on the 60th metre.
    sc.append(dict(duty, kind='survey', m=4, route=2, at=.1, dt=.125, steps=80, script=[dict(calm, off=.9)] + [{'off': .9}] * 79))
    # The scout past the posts on chosen sides, and one ride with the posts passed down in the snow.
    sc.append(dict(duty, kind='scout', m=6, route=3, at=.25, speed=30, steps=1200, script=script(1200, {0: dict(calm, off=-.5), 300: {'off': .5}, 600: {'off': -.5}})))
    sc.append(dict(duty, kind='scout', m=6, route=3, at=.25, speed=30, steps=1200, script=script(1200, {0: dict(calm, off=.4, set={**calm['set'], 'down': 1})})))
    # The carry pilot steering round a roll (care 1) on a course with rolls: the roll counts from 60 m ahead
    # until 4 m behind. Ridden from 70 m above the first roll of Mountain 0 run 0 (d 186) to 15 m past it, and over
    # Mountain 3 run 0's second roll (d 393), held a fifth of the half width off the middle and pointing straight
    # down so that the pilot's steer is never at its limit (it would hide where the aim changes).
    held = lambda off, n: [dict(calm, off=off)] + [{'off': off, 'set': {'yaw': 0}}] * (n - 1)
    sc.append(dict(carry, m=0, route=0, at=116, steps=1800, script=held(.2, 1800)))
    sc.append(dict(carry, m=3, route=0, at=310, speed=7, steps=1700, script=held(-.2, 1700)))
    # Stopping beside the casualty a hair either side of 7 m, where V8's Math.hypot and Python's differ in the last
    # bit: one is loaded, one is not (the points are found below, from the real site).
    near = reach_edges()
    for x, d in near:
        sc.append(dict(kind='rescue', m=0, route=0, day=None, care=1, speed=0, at=d, steps=1,
                       script=[{'set': {**calm['set'], 'x': x, 'd': d, 'speed': .5}}]))
    js, n = compare_rides(sc)
    said = [messages(j) for j in js]
    # The roll window was crossed at both edges by the pilot (it steers from the rider of the step before).
    for k in (-2 - len(near), -1 - len(near)):
        j = js[k]; ds = [j['r0']['d']] + [st['r']['d'] for st in j['steps']][:-1]
        for roll in j['course']['rolls']:
            if any(4 < d - roll['d'] <= 5 for d in ds): break
        else: raise AssertionError('the carry never passed 4-5 m beyond a roll')
        assert any(59 <= roll['d'] - d < 60 for roll in j['course']['rolls'] for d in ds), 'the carry never came 60 m from a roll'
        assert all(abs(st['pilot']['steer']) < 1 for st, d in zip(j['steps'], ds) if 3 < d - roll['d'] < 6), 'the pilot steer is at its limit'
    loads = [js[k]['steps'][0]['run']['phase'] for k in range(-len(near), 0)]
    assert loads == ['load', 'reach'], loads
    for k, want in [(0, 'Into the bank · jolt 1'), (0, 'Tree · jolt 2'), (0, 'Rough snow · jolt 3'), (0, 'Rough snow · jolt 4'),
                    (0, 'Bump · jolt 5'), (0, 'Hard landing · jolt 6'), (0, 'You fell with the sled'), (3, 'Tree · knock 1'),
                    (3, 'Into the bank · knock 2'), (3, 'Fall · knock 3'), (3, 'Hard landing · knock 4'), (7, 'Enough samples. Keep going for a better survey')]:
        assert want in said[k], (k, want, said[k])
    assert said[1] == ['Tree · jolt 1', 'Bump · jolt 2'], said[1]
    assert not said[4] and js[4]['end']['report']['hits'] == 3 and js[4]['end']['report']['hard'] == 1, (said[4], js[4]['end']['report'])
    assert js[5]['end']['report']['arcs'] == 3, js[5]['end']['report']
    told = [i for i, st in enumerate(js[7]['steps']) if st['run']['told']]
    assert told[0] == 59, told[:1]
    print('     ', len(sc), 'scripted rides,', n, 'steps; jolts', [j['end']['result']['jolts'] for j in js])


def check_resume_on_the_line():
    """resumeWork's fallback side for a post with no letter, with the rider exactly on the piste's middle line."""
    js = run_js(COMMON + r"""
const res=[];
for(const [kind,m,rt] of input){
  const c=course(m,rt,null);
  for(const k of [0,1,2])for(const path of ['','L','R','RL']){
    const r=spawn(c),run=W.startWork(kind,c,r,5);
    r.d=run.posts[2].d+1;r.x=c.center(run.posts[k].d);
    W.resumeWork(run,{...RS.blank(),path,hits:1,powder:3});
    res.push({k,path,x:r.x,d:r.d,passed:run.posts.map(p=>p.passed),tally:{...run.tally}});
  }
  res.push({course:exportCourse(c)});
}
out(res);
""", [['scout', 2, 1], ['school', 7, 0], ['survey', 0, 3]])
    py, k = [], 0
    for kind, _, _ in [['scout', 2, 1], ['school', 7, 0], ['survey', 0, 3]]:
        block = js[k:k + 13]; k += 13
        c = course_py(block[-1]['course'])
        for e in block[:-1]:
            r = {'x': 0, 'd': 0, 'time': 0}
            run = v.start_work(kind, c, r, 5)
            r['d'] = run.posts[2]['d'] + 1; r['x'] = c['center'](run.posts[e['k']]['d'])
            v.resume_work(run, {**v.blank(), 'path': e['path'], 'hits': 1, 'powder': 3})
            py.append({'k': e['k'], 'path': e['path'], 'x': r['x'], 'd': r['d'], 'passed': [p['passed'] for p in run.posts], 'tally': dict(run.tally)})
        py.append({'course': block[-1]['course']})
    same(js, py)
    print('     ', len(js) - 3, 'resumes on the middle line')


def check_odd_inputs():
    """Seeds as main.js passes them (undefined off the resort), route plans for any number, and numbers printed as
    JavaScript prints them."""
    seeds = [None, 0, 1, 5, 6, 7.9, -7.9, -1, -6, 2 ** 32 + 5, 4294967295, 1e10, math.nan, math.inf]
    plans = [0, 1, 5, 6, 7, 12, 4294967295, 7.5, 2.5, -1, -7, -6, -12, -0.5, None, math.nan, math.inf, -math.inf]
    numbers = [0, 1, -1, 60, 60.5, 0.1, 1 / 3, 123.456, 1e21, 1.5e21, 1e-7, 1e-6, 1.234e-5, 5e-324, 1.7976931348623157e308,
               123456789012345680000, 2 ** 53 + 2, 2 ** 60, -2.5e-8, 999999999999999900000, 1e20, 12345.678e-10, math.nan, math.inf, -math.inf]
    # JSON has no NaN or Infinity: name them.
    enc = lambda x: x if x is None or (x == x and x not in (math.inf, -math.inf)) else str(x)
    js = run_js(COMMON + r"""
const num=x=>x==='nan'?NaN:x==='inf'?Infinity:x==='-inf'?-Infinity:x;
const c=course(4,2,null),res={starts:[],plans:[],details:[]};
for(const s of input.seeds){
  for(const kind of ['scout','supplies']){
    // null and undefined both: main.js passes resort?.seed.
    for(const v of s===null?[undefined,null]:[num(s)]){const r=spawn(c),run=W.startWork(kind,c,r,v);res.starts.push({seed:run.seed,plan:run.plan,tip:run.tip,posts:run.posts,score:run.score()})}
  }
}
for(const p of input.plans){const v=p===null?undefined:num(p),plan=RS.routePlan(v);res.plans.push({plan:plan??null,sides:plan?RS.sides(plan):null,
  empty:RS.reportWork('scout',v,RS.blank(),[]).detail})}
for(const x of input.numbers){const v=num(x);res.details.push(['survey','school','crew'].map(role=>RS.reportWork(role,0,{...RS.blank(),powder:v,arcs:v,cover:v},[]).detail))}
res.course=exportCourse(c);
out(res);
""", {'seeds': [enc(s) for s in seeds], 'plans': [enc(p) for p in plans], 'numbers': [enc(x) for x in numbers]})
    c = course_py(js.pop('course'))
    starts = []
    for s in seeds:
        for kind in ('scout', 'supplies'):
            for _ in ([1, 2] if s is None else [1]):
                run = v.start_work(kind, c, {'time': 0}, s)
                starts.append({'seed': run.seed, 'plan': run.plan, 'tip': run.tip, 'posts': run.posts, 'score': run.score()})
    pl = []
    for p in plans:
        plan = v.route_plan(p)
        pl.append({'plan': plan, 'sides': v.sides(plan) if plan else None, 'empty': v.report_work('scout', p, v.blank(), [])['detail']})
    details = [[v.report_work(role, 0, {**v.blank(), 'powder': x, 'arcs': x, 'cover': x}, [])['detail'] for role in ('survey', 'school', 'crew')] for x in numbers]
    same(js, {'starts': starts, 'plans': pl, 'details': details})
    print('     ', len(starts), 'starts,', len(pl), 'plans,', len(details) * 3, 'printed numbers')

GROOM_JS = COMMON + WILD_JS + r"""
const res=[];
for(const sc of input){
  const c=course(sc.m,sc.route,sc.day,true);
  if(sc.night)W.afterDark(c);
  const press={n:0,x:0,d:0,k:0};
  if(sc.pack)c.pack={press:(x,d,k)=>{press.n++;press.x+=x;press.d+=d;press.k+=k}};
  const r=spawn(c),{trace,...r0}=r,run=W.startWork('groom',c,r);
  const begun={...r};delete begun.trace;
  if(sc.at!=null){r.d=c.length*sc.at;r.x=run.lane.x(r.d)+(sc.dx||0);r.yaw=c.direction(r.d)+(sc.dyaw||0)}
  // Set down straight beside wand sc.wand, sc.wd metres ahead of it (negative: the wand is behind the middle).
  if(sc.wand!=null){const m=run.lane.wands[sc.wand];r.d=m.d-sc.wd;r.x=m.x+(sc.wx||0);r.yaw=0}
  if(sc.resume)W.resumeWork(run,sc.resume);
  const steps=[],noise=random(sc.noise||1);
  for(let i=0;i<sc.steps&&!r.ended;i++){
    const u=run.pilot(r,sc.care,sc.pace),pilot={...u};
    wild(u,sc,noise);
    const ev=[];
    run.tick(r,c,u,sc.dt??step,sc.assist??true,(n,v)=>ev.push([n,v===undefined?null:v]));
    steps.push({pilot,ev,u:{...u},r:{x:r.x,d:r.d,y:r.y,ground:r.ground,yaw:r.yaw,speed:r.speed,engine:r.engine,brake:r.brake,tuck:r.tuck,turn:r.turn,pitch:r.pitch,bank:r.bank,
      length:r.length,top:r.top,hits:r.hits,time:r.time,ended:r.ended,result:r.result,jump:r.jump,contact:r.contact},
      run:{done:run.done,passed:run.passed,stall:run.stall,mark:run.mark,next:run.next,stray:run.stray,off:run.off,paths:run.path.length,last:run.path.at(-1)??null,
        cover:run.cover,sofar:run.sofar,hud:run.hud()}});
  }
  const rEnd={...r};delete rEnd.trace;
  res.push({course:exportCourse(c),r0,begun,steps,end:{cells:run.cells,total:run.total,path:run.path,wands:run.lane.wands,result:run.result(),summary:run.summary(r),
    checkpoint:RS.checkpoint(run),tip:run.tip,r:rEnd,press,debrief:deb(run,r)}});
}
out(res);
"""


def groom_py(sc, j):
    c = course_py(j['course'])
    if sc.get('night'): v.after_dark(c)
    press = {'n': 0, 'x': 0, 'd': 0, 'k': 0}
    if sc.get('pack'):
        def pr(x, d, k): press['n'] += 1; press['x'] += x; press['d'] += d; press['k'] += k
        c['pack'] = {'press': pr}
    r = dict(j['r0'])
    run = v.start_work('groom', c, r)
    begun = dict(r)
    if sc.get('at') is not None:
        r['d'] = c['length'] * sc['at']; r['x'] = run.lane['x'](r['d']) + (sc.get('dx') or 0); r['yaw'] = c['direction'](r['d']) + (sc.get('dyaw') or 0)
    if sc.get('wand') is not None:
        m = run.lane['wands'][sc['wand']]; r['d'] = m['d'] - sc['wd']; r['x'] = m['x'] + (sc.get('wx') or 0); r['yaw'] = 0
    if sc.get('resume'): v.resume_work(run, sc['resume'])
    noise = rand(sc.get('noise') or 1)
    steps = []
    for _ in j['steps']:
        u = run.pilot(r, sc['care'], sc['pace']); pilot = dict(u)
        wild_controls(u, sc, noise)
        ev = []
        run.tick(r, c, u, sc.get('dt', 1 / 120), sc.get('assist', True), lambda n, val=None: ev.append([n, val]))
        steps.append({'pilot': pilot, 'ev': ev, 'u': dict(u), 'r': dict(r),
                      'run': {'done': run.done, 'passed': run.passed, 'stall': run.stall, 'mark': run.mark, 'next': run.next, 'stray': run.stray,
                              'off': run.off, 'paths': len(run.path), 'last': run.path[-1] if run.path else None, 'cover': run.cover,
                              'sofar': run.sofar, 'hud': run.hud()}})
    end = {'cells': list(run.cells), 'total': run.total, 'path': run.path, 'wands': run.lane['wands'], 'result': run.result(), 'summary': run.summary(r),
           'checkpoint': v.checkpoint(run), 'tip': run.tip, 'r': r, 'press': press, 'debrief': debrief_py(run, r)}
    return {'begun': begun, 'steps': steps, 'end': end}


def check_groom_runs():
    sc = [dict(m=0, route=0, day='4-0', care=1, pace=.75, steps=20000, dt=1 / 30),                          # the whole shift
          dict(m=3, route=1, day=None, care=.4, pace=.9, steps=20000, dt=1 / 20, wild=1.2, noise=3, night=True),
          dict(m=5, route=0, day='1-5', care=1, pace=.1, steps=3000, pack=True),                            # slow, at the step
          dict(m=8, route=4, day='3-3', care=0, pace=.75, steps=6000, dt=1 / 30, at=.8, assist=False, wild=2.5, noise=8),
          dict(m=2, route=2, day='2-1', care=1, pace=.3, steps=4000, dt=1 / 60, at=.95, dx=1.5),
          dict(m=6, route=3, day=None, care=.7, pace=.6, steps=4000, dt=1 / 40, at=.6, dx=5.5, dyaw=.4, wild=3, noise=21),   # wands and banks
          dict(m=1, route=5, day='0-0', care=0, pace=.95, steps=3000, dt=1 / 30, at=.7, dx=-6, dyaw=-.6, assist=False),
          dict(m=4, route=6, day=None, care=1, pace=.75, steps=2000, dt=1 / 30, at=.5, resume={'cover': 37.5}),
          dict(m=0, route=1, day=None, care=0, pace=.95, steps=1500, dt=1 / 30, at=.4, dx=9, dyaw=.9, assist=False),    # into the banks
          dict(m=4, route=2, day='0-0', care=.2, pace=.5, steps=1500, dt=1 / 60, at=.55, dx=-9, dyaw=-1.1, wild=4, noise=2),
          dict(m=7, route=0, day='4-0', care=1, pace=.75, steps=60, dt=1 / 30, at=1.02)]                    # starts past the end
    # Set down beside a wand: just inside and just outside the blade's and the tiller's reach, along and across.
    for k, (wd, wx) in enumerate([(-3.45, 0), (-3.55, 0), (3.85, 0), (3.95, 0), (0, 2.7), (0, -2.8), (-3.45, -2.7), (3.85, 2.8)]):
        sc.append(dict(m=k % 9, route=k % 7, day=None, care=1, pace=.1, steps=4, dt=1 / 60, wand=3 + k, wd=wd, wx=wx, assist=False))
    js = run_js(GROOM_JS, sc)
    n = hits = 0
    for i, (s, j) in enumerate(zip(sc, js)):
        py = groom_py(s, j)
        try: same({'begun': j['begun'], 'steps': j['steps'], 'end': j['end']}, py)
        except AssertionError as e: raise AssertionError(f'scenario {i} {s}: {e}') from None
        n += len(j['steps']); hits += j['end']['r']['hits']
    assert any(ev[0] == 'work' and ev[1]['text'] == 'Marker flattened' for j in js for s in j['steps'] for ev in s['ev'])
    assert any(ev[0] == 'work' and ev[1]['text'] == 'Into the bank' for j in js for s in j['steps'] for ev in s['ev'])
    assert any(ev[0] == 'work' and ev[1]['text'] == 'Off the lane' for j in js for s in j['steps'] for ev in s['ev'])
    flat = [any(ev[0] == 'work' and ev[1]['text'] == 'Marker flattened' for s in j['steps'] for ev in s['ev']) for j in js[-8:]]
    assert flat == [True, False, True, False, True, False, True, False], flat
    print('     ', len(sc), 'grooming shifts,', n, 'steps,', hits, 'knocks, covers', [j['end']['result']['cover'] for j in js])


def check_start_resume_debrief():
    reports = [None, {}, {'phase': 'carry', 'jolts': 3, 'path': '', 'hits': 0, 'hard': 0, 'powder': 0, 'arcs': 0, 'cover': 0},
               {'phase': 'load', 'jolts': 0}, {'phase': '', 'jolts': 1}, {'cover': 0}, {'cover': 55}, {'cover': 100}, {'cover': 12.34},
               {'path': 'LRL', 'hits': 1, 'hard': 2, 'powder': 75, 'arcs': 19}, {'path': '', 'hits': 0, 'hard': 0, 'powder': 0, 'arcs': 0},
               {'path': 'R', 'hits': 0, 'hard': 3, 'powder': 400, 'arcs': 41}, {'path': 'LL', 'hits': 5, 'hard': 0, 'powder': 151, 'arcs': 28}]
    reports = [w if w is None else {**v.blank(), **w} for w in reports]
    kinds = ['groom', 'rescue', 'school', 'scout', 'supplies', 'survey', 'race', '', None, 'lesson']
    js = run_js(COMMON + r"""
const res=[],courses={};
const {reports,kinds}=input;
for(const kind of kinds)for(const [i,w] of reports.entries())for(const at of [.1,.4,.62,.9]){
  const key=(i%9)+'-'+(i+kinds.indexOf(kind))%7;
  if(!courses[key])courses[key]=course(i%9,(i+kinds.indexOf(kind))%7,null,true);
  const c=courses[key],r=spawn(c),run=W.startWork(kind,c,r,i*7+3);
  if(!run){res.push(null);continue}
  if(kind!=='groom'){r.d=c.length*at;r.x=c.center(r.d)+(i%2?-3:3)}else{r.d=run.lane.d0+(run.lane.rows)*at;r.x=run.lane.x(r.d)}
  W.resumeWork(run,w&&{...w});
  const o={kind:run.kind,check:RS.checkpoint(run),debrief:deb(run,r)};
  if(run.kind==='rescue')Object.assign(o,{phase:run.phase,jolts:run.jolts??null,wait:run.wait,result:run.result(),hud:run.hud(r),summary:run.summary(r)});
  else if(run.kind==='groom')Object.assign(o,{done:run.done,passed:run.passed,cover:run.cover,sofar:run.sofar,result:run.result(),hud:run.hud(),summary:run.summary(r)});
  else Object.assign(o,{tally:run.tally,posts:run.posts,result:run.result(),hud:run.hud(r),summary:run.summary(r),score:run.score()});
  if(i===4){run.failed='Out of time';o.failedDebrief=deb(run,r)}
  res.push({key,r:{d:r.d,x:r.x},o});
}
const ex={};for(const k in courses)ex[k]=exportCourse(courses[k]);
out({res,courses:ex});
""", {'reports': reports, 'kinds': kinds})
    courses = {key: course_py(e) for key, e in js['courses'].items()}
    js = js['res']
    k = 0
    py = []
    for kind in kinds:
        for i, w in enumerate(reports):
            for at in (.1, .4, .62, .9):
                j = js[k]; k += 1
                if j is None:
                    assert v.start_work(kind, {'length': 1000, 'seed': 1, 'rolls': [], 'center': lambda d: 0, 'half': lambda d: 9}, {}, 0) is None
                    py.append(None); continue
                c = courses[j['key']]; r = {'x': 0, 'd': 0, 'y': 0, 'yaw': 0, 'time': 0, 'speed': 0, 'hits': 0, 'length': 0, 'top': 0,
                                                 'turn': 0, 'tuck': 0, 'brake': 0, 'pitch': 0, 'bank': 0}
                run = v.start_work(kind, c, r, i * 7 + 3)
                r['d'], r['x'] = j['r']['d'], j['r']['x']
                v.resume_work(run, dict(w) if w else w)
                o = {'kind': run.kind, 'check': v.checkpoint(run), 'debrief': debrief_py(run, r)}
                if run.kind == 'rescue': o.update(phase=run.phase, jolts=run.jolts, wait=run.wait, result=run.result(), hud=run.hud(r), summary=run.summary(r))
                elif run.kind == 'groom': o.update(done=run.done, passed=run.passed, cover=run.cover, sofar=run.sofar, result=run.result(), hud=run.hud(), summary=run.summary(r))
                else: o.update(tally=run.tally, posts=run.posts, result=run.result(), hud=run.hud(r), summary=run.summary(r), score=run.score())
                if i == 4: run.failed = 'Out of time'; o['failedDebrief'] = debrief_py(run, r)
                py.append({'r': j['r'], 'o': o})
                j.pop('key')
    same(js, py)
    print('     ', len(js), 'start / resume / debrief cases')


MATE_JS = COMMON + r"""
const res=[];
for(const sc of input){
  const c=course(sc.m,sc.route,null,true),scene=new T.Scene();
  const m=new (three?W:WV).Mate(scene,c,sc.role,sc.seed),steps=[];
  const w={camera:new T.PerspectiveCamera(),time:0,calm:false,fx:{puff(){}},cameraMode:'chase',snowFX:true};
  const reports=sc.reports.map(x=>x&&{...x});
  for(const [i,s] of sc.states.entries()){
    w.time=i*.1;
    const rep=reports[sc.which[i]]??null;
    m.update(w,.1,s,sc.fresh&&rep?{...rep}:rep,false);
    const run=m.run;
    steps.push({r:{...m.r},check:RS.checkpoint(run),cat:m.cat,seen:m.seen?sc.which[i]:null,
      run:run.kind==='groom'?{done:run.done,passed:run.passed,paths:run.path.length,off:run.off}:run.kind==='rescue'?{phase:run.phase,jolts:run.jolts,wait:run.wait}:
        {tally:{...run.tally},passed:run.posts.map(p=>p.passed)}});
  }
  res.push({course:exportCourse(c),steps});
}
out({three,res});
"""


def mate_scenarios(roles):
    sc = []
    for n, role in enumerate(roles):
        g = rand(40 + n)
        states, which = [], []
        d = 120.0
        for i in range(60):
            d += 6 + 20 * g()
            states.append({'x': (g() - .5) * 18, 'd': d, 'y': -d * .2, 'yaw': (g() - .5) * .8, 'pitch': g() * .1, 'bank': (g() - .5) * .1, 'jump': 0, 'speed': 9 * g()} |
                          ({} if i % 7 else {'speed': None, 'x': 0}))
            which.append(min(4, i // 12) if i % 5 else None)
        reports = [{'path': 'L', 'hits': 1, 'hard': 0, 'powder': 10, 'arcs': 3, 'cover': 5, 'jolts': 0, 'phase': 'reach'},
                   {'path': 'LR', 'hits': 1, 'hard': 1, 'powder': 40, 'arcs': 9, 'cover': 20, 'jolts': 1, 'phase': 'load'},
                   {'path': 'LRR', 'hits': 2, 'hard': 1, 'powder': 70, 'arcs': 17, 'cover': 41, 'jolts': 2, 'phase': 'carry'},
                   None,
                   {'path': 'RRR', 'hits': 3, 'hard': 1, 'powder': 90, 'arcs': 25, 'cover': 66, 'jolts': 4, 'phase': 'carry'}]
        sc.append({'role': role, 'seed': n * 5 + 1, 'm': n % 9, 'route': n % 7, 'states': states, 'which': which, 'reports': reports})
    return sc


def mate_py(sc, j):
    c = course_py(j['course'])
    m = v.Mate(c, sc['role'], sc['seed'])
    reports = [dict(x) if x else x for x in sc['reports']]
    steps = []
    for i, s in enumerate(sc['states']):
        wi = sc['which'][i]
        rep = reports[wi] if wi is not None else None
        m.update({}, .1, s, dict(rep) if sc.get('fresh') and rep else rep, False)
        run = m.run
        steps.append({'r': dict(m.r), 'check': v.checkpoint(run), 'cat': m.cat, 'seen': wi if m.seen else None,
                      'run': {'done': run.done, 'passed': run.passed, 'paths': len(run.path), 'off': run.off} if run.kind == 'groom' else
                      {'phase': run.phase, 'jolts': run.jolts, 'wait': run.wait} if run.kind == 'rescue' else
                      {'tally': dict(run.tally), 'passed': [p['passed'] for p in run.posts]}})
    return {'steps': steps}


def check_mate():
    sc = mate_scenarios(['school', 'scout', 'supplies', 'survey', 'rescue', 'crew', 'crew', 'crew'])
    for s in sc[-2:]:
        for st in s['states']: st['d'] = st['d'] * 2.5 + 300
    # The lodge relays a report afresh each time, an equal copy as a new object: the job picks it up again.
    fresh = mate_scenarios(['school', 'supplies', 'scout', 'rescue', 'crew'])
    for s in fresh: s['fresh'] = True
    sc += fresh
    out = run_js(MATE_JS, sc)
    for s, j in zip(sc, out['res']):
        same({'steps': j['steps']}, mate_py(s, j))
    print('     ', len(sc), 'crewmates,', sum(len(s['states']) for s in sc), 'updates', '(with their views, real three.js)' if out['three'] else '(views left out: three.js stand-in)')


SNOW_JS = COMMON + WILD_JS + r"""
const res=[];
const modes=['chase','wide','eyes'];
for(const sc of input){
  const c=course(sc.m,sc.route,sc.day,true);
  if(sc.night)W.afterDark(c);
  const r=spawn(c),{trace,...r0}=r,run=W.startWork('groom',c,r),scene=three?new T.Scene():null;
  if(sc.at!=null){r.d=c.length*sc.at;r.x=run.lane.x(r.d)+(sc.dx||0);r.yaw=c.direction(r.d)}
  let s;
  if(three)s=new G.Snowcat(scene,c,run,sc.remote);
  else{
    // The stand-in three.js cannot build the meshes: set the fields the constructor sets and keep its meshes as stand-ins.
    s=Object.create(G.Snowcat.prototype);
    Object.assign(s,{c,run,root:new T.Group(),late:c.m.weather!==5&&c.day?.day.hour===4,cat:new T.Group(),hung:[[new T.Mesh(),-3.5],[new T.Mesh(),3.4]],
      beacon:new T.Mesh(),flash:new T.Points(),lights:[],rows:Math.ceil(c.length-run.lane.start)+40,cord:new T.Mesh(),laid:0,wands:new T.InstancedMesh(),
      lamps:new T.Points(),fallen:-1,at:new T.Vector3()});
    s.stand();
  }
  const sun={isLight:true,intensity:3.1},hemi={isLight:true,isHemisphereLight:true,intensity:.8},amb={isLight:true,intensity:.55},other={isLight:false,intensity:7};
  const sky={root:{children:[sun,hemi,amb,other]},sun},puffs=[];
  const cam=new T.PerspectiveCamera(50,sc.aspect);
  if(!three)cam.aspect=sc.aspect;
  const w={camera:cam,time:0,calm:false,cameraMode:'chase',snowFX:sc.fx??undefined,fx:{puff:(...a)=>puffs.push(a)},rider:{root:{visible:true}},sky,present(){},followAngle:0};
  const frames=[],noise=random(sc.noise||1),dir=three?new T.Vector3():null,q=three?new T.Vector3():null;
  const first={rows:s.rows,late:!!s.late,fallen:s.fallen};
  if(three)Object.assign(first,{lights:s.lights.map(l=>({intensity:l.intensity,distance:l.distance,angle:l.angle,z:l.position.z,to:l.target.position.z})),
    opacity:s.lamps.material.opacity,lamps:Array.from(s.lamps.geometry.attributes.position.array)});
  for(let i=0;i<sc.steps&&!r.ended;i++){
    const u=run.pilot(r,sc.care,sc.pace);
    wild(u,sc,noise);
    run.tick(r,c,u,sc.dt,true,()=>{});
    if(i%sc.every)continue;
    const k=Math.floor(i/sc.every);
    w.time=i*sc.dt;w.calm=k%11===5;w.cameraMode=modes[Math.floor(k/sc.hold)%3];
    const freeze=k%13===7,ret=s.frame(w,sc.dt*sc.every,r,freeze,sc.remote);
    const f={ret,laid:s.laid,dust:s.dust??0,angle:s.angle??null,tilt:s.tilt??null,camY:s.camY??null,fallen:s.fallen,flash:s.flash.material.size,fov:cam.fov,
      sky:[sun.intensity,hemi.intensity,amb.intensity,other.intensity],puffs:puffs.length,puff:puffs.at(-1)??null};
    if(three){
      cam.updateMatrixWorld();cam.getWorldDirection(dir);
      const g=s.cord.geometry.attributes,n=9;
      f.cam={position:cam.position.toArray(),dir:dir.toArray()};
      if(w.cameraMode==='eyes'&&!sc.remote)f.cam.rotation=[cam.rotation.x,cam.rotation.y,cam.rotation.z];
      f.pose={position:s.cat.position.toArray(),rotation:[s.cat.rotation.x,s.cat.rotation.y,s.cat.rotation.z]};
      f.hung=s.hung.map(([p,z])=>[p.position.y,z]);
      f.beacon=s.beacon.material.color.r/new T.Color('#ffa51f').r;
      f.draw=s.cord.geometry.drawRange.count;
      f.rows={};
      for(const a of ['position','normal','uv','color','trail'])f.rows[a]=Array.from(g[a].array.slice(Math.max(0,s.laid-3)*n*g[a].itemSize,(s.laid+1)*n*g[a].itemSize));
    }
    frames.push(f);
  }
  const end={wands:run.lane.wands,path:run.path.length};
  if(three){
    const g=s.cord.geometry.attributes;
    end.cord={};for(const a of ['position','normal','uv','color','trail'])end.cord[a]=Array.from(g[a].array.slice(0,(s.laid+1)*9*g[a].itemSize));
    end.lamps=Array.from(s.lamps.geometry.attributes.position.array);
    const mtx=new T.Matrix4();end.matrices=run.lane.wands.map((m,i)=>{s.wands.getMatrixAt(i,mtx);return mtx.toArray()});
    s.dispose();
  }else s.dimmed?.forEach(([o,k])=>o.intensity=k);
  end.sky=[sun.intensity,hemi.intensity,amb.intensity,other.intensity];
  res.push({course:exportCourse(c),r0,first,frames,end});
}
out({three,res});
"""

SNOW = [dict(m=0, route=0, day='4-0', care=1, pace=.75, steps=4000, dt=1 / 30, every=2, hold=25, aspect=1.6, fx=True, at=.5),
        dict(m=3, route=1, day=None, care=.3, pace=.9, steps=3000, dt=1 / 30, every=3, hold=9, aspect=.6, fx=True, wild=3, noise=5, at=.3, dx=3),
        dict(m=5, route=0, day='1-5', care=1, pace=.75, steps=2400, dt=1 / 60, every=1, hold=60, aspect=.95, fx=False, night=True),
        dict(m=8, route=4, day='3-3', care=1, pace=.5, steps=1500, dt=1 / 30, every=2, hold=12, aspect=1.2, fx=True, remote=True, at=.97),
        dict(m=2, route=2, day='2-1', care=.6, pace=.75, steps=3000, dt=1 / 30, every=4, hold=5, aspect=2.1, fx=True, wild=2.5, noise=17, at=.7, dx=5.5),
        dict(m=6, route=3, day=None, care=1, pace=.75, steps=600, dt=1 / 30, every=2, hold=20, aspect=1.4, fx=None, at=.4)]   # snowFX unset



def snow_py(sc, j, full):
    c = course_py(j['course'])
    if sc.get('night'): v.after_dark(c)
    r = dict(j['r0'])
    run = v.start_work('groom', c, r)
    if sc.get('at') is not None:
        r['d'] = c['length'] * sc['at']; r['x'] = run.lane['x'](r['d']) + (sc.get('dx') or 0); r['yaw'] = c['direction'](r['d'])
    s = v.Snowcat(c, run, sc.get('remote', False))
    sun, hemi, amb, other = {'isLight': True, 'intensity': 3.1}, {'isLight': True, 'isHemisphereLight': True, 'intensity': .8}, \
        {'isLight': True, 'intensity': .55}, {'isLight': False, 'intensity': 7}
    sky, puffs = {'root': {'children': [sun, hemi, amb, other]}, 'sun': sun}, []
    cam = {'aspect': sc['aspect']}
    w = {'camera': cam, 'time': 0, 'calm': False, 'cameraMode': 'chase', 'snowFX': sc['fx'], 'fx': {'puff': lambda *a: puffs.append(list(a))}, 'sky': sky}
    if sc['fx'] is None: del w['snowFX']       # left unset, as undefined in the JavaScript
    modes = ['chase', 'wide', 'eyes']
    first = {'rows': s.rows, 'late': s.late, 'fallen': s.fallen}
    if full:
        first.update(lights=[{'intensity': l['intensity'], 'distance': l['reach'], 'angle': l['angle'], 'z': l['z'], 'to': l['to']} for l in s.lights],
                     opacity=s.lampOpacity, lamps=list(s.lamps))
    frames, noise = [], rand(sc.get('noise') or 1)
    for i in range(sc['steps']):
        if r.get('ended'): break
        u = run.pilot(r, sc['care'], sc['pace'])
        wild_controls(u, sc, noise)
        run.tick(r, c, u, sc['dt'], True, None)
        if i % sc['every']: continue
        k = i // sc['every']
        w['time'] = i * sc['dt']; w['calm'] = k % 11 == 5; w['cameraMode'] = modes[(k // sc['hold']) % 3]
        freeze = k % 13 == 7
        ret = s.frame(w, sc['dt'] * sc['every'], r, freeze, sc.get('remote', False))
        f = {'ret': ret, 'laid': s.laid, 'dust': s.dust, 'angle': s.angle, 'tilt': s.tilt, 'camY': s.camY, 'fallen': s.fallen, 'flash': s.flashSize,
             'fov': cam.get('fov', 50), 'sky': [sun['intensity'], hemi['intensity'], amb['intensity'], other['intensity']], 'puffs': len(puffs),
             'puff': puffs[-1] if puffs else None}
        if full:
            pos = cam.get('position', [0, 0, 0])
            if 'target' in cam:
                t = [a - b for a, b in zip(cam['target'], pos)]; ln = math.sqrt(sum(x * x for x in t)); dr = [x / ln for x in t]
                rot = None
            else:
                m = v.euler_yxz(*cam.get('rotation', [0, 0, 0])); dr = [-m[0][2], -m[1][2], -m[2][2]]; rot = cam.get('rotation', [0, 0, 0])
            f['cam'] = {'position': pos, 'dir': dr}
            if rot is not None and 'rotation' in cam: f['cam']['rotation'] = rot
            f['pose'] = s.pose
            f['hung'] = [list(h) for h in s.hung]
            f['beacon'] = s.beacon
            f['draw'] = s.draw
            lo, hi = max(0, s.laid - 3), s.laid + 1
            f['rows'] = {a: list(s.cord[a][lo * 9 * size:hi * 9 * size]) for a, size in (('position', 3), ('normal', 3), ('uv', 2), ('color', 3), ('trail', 2))}
        frames.append(f)
    end = {'wands': run.lane['wands'], 'path': len(run.path)}
    if full:
        end['cord'] = {a: list(s.cord[a][:(s.laid + 1) * 9 * size]) for a, size in (('position', 3), ('normal', 3), ('uv', 2), ('color', 3), ('trail', 2))}
        end['lamps'] = list(s.lamps)
        end['matrices'] = [matrix(p) for p in s.poses]
    s.dispose()
    end['sky'] = [sun['intensity'], hemi['intensity'], amb['intensity'], other['intensity']]
    return {'first': first, 'frames': frames, 'end': end}


def matrix(pose):
    """Column-major 4x4 from a wand pose, as InstancedMesh.getMatrixAt gives it."""
    m, p = v.euler_yxz(*pose['rotation']), pose['position']
    return [m[0][0], m[1][0], m[2][0], 0, m[0][1], m[1][1], m[2][1], 0, m[0][2], m[1][2], m[2][2], 0, p[0], p[1], p[2], 1]


def strip_three(f):
    for k in ('cam', 'pose', 'hung', 'beacon', 'draw', 'rows'): f.pop(k, None)


def check_snowcat_state():
    out = run_js(SNOW_JS, SNOW)
    n = 0
    for sc, j in zip(SNOW, out['res']):
        py = snow_py(sc, j, False)
        for f in j['frames']: strip_three(f)
        for k in ('cord', 'lamps', 'matrices'): j['end'].pop(k, None)
        for k in ('lights', 'opacity', 'lamps'): j['first'].pop(k, None)
        same({'first': j['first'], 'frames': j['frames'], 'end': j['end']}, py)
        n += len(j['frames'])
    assert out['res'][-1]['frames'][-1]['puffs'] > 0, 'no snow dust with snowFX unset'
    print('     ', len(SNOW), 'snowcats,', n, 'frames', '(real three.js)' if out['three'] else '(three.js stand-in)')


def check_snowcat_three():
    if not has_three(): raise Skip('wand matrices, corduroy buffers, camera and blade heights need real three.js (set NODE_PATH to the web game node_modules)')
    out = run_js(SNOW_JS, SNOW)
    n = 0
    for sc, j in zip(SNOW, out['res']):
        py = snow_py(sc, j, True)
        # float32 buffers (corduroy, lamps, instance matrices) and three's Euler -> quaternion -> matrix route round
        # differently in the last bits from the same doubles, so these compare at float32 precision.
        for f, g in zip(j['frames'], py['frames']):
            same(f.pop('rows'), g.pop('rows'), 2e-6)
            same(f.pop('cam'), g.pop('cam'), 1e-7)
        same(j['end'].pop('cord'), py['end'].pop('cord'), 2e-6)
        same(j['end'].pop('lamps'), py['end'].pop('lamps'), 2e-6)
        same(j['end'].pop('matrices'), py['end'].pop('matrices'), 2e-6)
        same(j['first'].pop('lamps'), py['first'].pop('lamps'), 2e-6)
        same({'first': j['first'], 'frames': j['frames'], 'end': j['end']}, py)
        n += len(j['frames'])
    print('     ', len(SNOW), 'snowcats,', n, 'frames with buffers, camera and wand matrices')


if __name__ == '__main__':
    main([check_resort_scoring, check_random_site_lane_darkness, check_hypot, check_duty_runs, check_rescue_runs, check_groom_runs,
          check_start_resume_debrief, check_mate, check_scripted_runs, check_resume_on_the_line, check_odd_inputs, check_snowcat_state, check_snowcat_three])
