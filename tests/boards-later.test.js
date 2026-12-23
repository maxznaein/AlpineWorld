// No screen waits on a reference ride. Opening the boards on a piste with
// ten earlier-line snow-report bests used to ride ten 2.9 reference runs in
// the middle of drawing (about 2 s on a desktop, far more on a tablet).
// Now the rows are drawn at once, the rides go in the background a slice at
// a time, and what they give is kept on the device (aw2.ref29), so each is
// ridden once.
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {parseDay} from '../src/day.js'
import {par,ride,slice,parSoon,targetsKnown} from '../src/goals.js'
import {board,keptMedal,keptKnown,keptSoon,medalKnown,medalSoon,refKey} from '../src/boards.js'
import {act,screen} from '../src/boards-view.js'
import {recordKey} from '../src/save.js'
import {bests,medalFor,medalReady,medalLater} from '../src/home.js'

const memory=(init={})=>{
  const m=new Map(Object.entries(init))
  return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size},m}
}
// Count work in virtual time. Host pauses (GC, CPU quotas, other tests) are
// not time spent skiing; conversely a stalled timer cannot sample its own stall.
// Only this test's calls are intercepted; the rider and job queue are real.
function scheduler(t){
  let now=0,turns=0
  const pending=[]
  t.mock.method(performance,'now',()=>++now)
  t.mock.method(globalThis,'setTimeout',fn=>{pending.push(fn);return pending.length})
  return {get pending(){return pending.length},get now(){return now},
    turn(){
      assert.equal(pending.length,1,'one scheduled worker')
      assert.ok(++turns<50000,'the queue must make progress')
      const start=now
      pending.shift()()
      assert.ok(now-start<=slice+3,'work returned after its simulated deadline')
    },
    drain(){while(pending.length)this.turn()}
  }
}

test('a reference ride goes a slice at a time and comes to the same par',t=>{
  const c=makeCourse(2,1,{pitch:90},'slalom',parseDay('2-2'))
  const expected=par(c,true),g=ride(c,true)
  let now=0,slices=0
  t.mock.method(performance,'now',()=>++now)
  for(;;){
    const until=now+slice,done=g.run(until)
    assert.ok(now<=until+1,'yield at the first deadline check after expiry')
    assert.ok(++slices<40000,'the ride must finish')
    if(done)break
  }
  assert.ok(slices>1,'not one synchronous run')
  assert.equal(g.done(),expected)
})

test('the boards draw at once with ten earlier-line snow-report bests, and their medals come in from the background',async t=>{
  const n=4,route=4,mode='race',m=mountains[n],tun=[m.snow,100,100,100,100,100,100]
  const days=['0-0','0-1','1-2','2-3','3-4','4-0','1-1','2-2','3-3','4-4','0-4','2-0']
  const s=memory(Object.fromEntries(days.map((d,i)=>[`aw2.best.${m.id}.${route}.${mode}.0.${i%2}.${tun.join('.')}.day${d}`,String(80+i)])))
  const keys=[...s.m.entries()]
  const v=board(s,{n,route,mode,board:false},2)
  assert.equal(v.earlier.length,10)
  const at=e=>({mountain:n,mode,route,dayKey:e.d})
  assert.ok(v.earlier.every(e=>!keptKnown(at(e),false,s)))
  const q=scheduler(t),prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:s})
  t.after(()=>{if(prior)Object.defineProperty(globalThis,'localStorage',prior);else delete globalThis.localStorage})
  // Open the actual dialog. Its synchronous overlay is visible before any
  // job runs; its real fillLater callbacks own the ten connected row stubs.
  let html
  const domRows=Array.from({length:10},()=>({isConnected:true,outerHTML:''}))
  const pop={querySelector(sel){const i=sel.match(/^\.boards \[data-later="(\d+)"\]$/);return i?domRows[+i[1]]:null},querySelectorAll:()=>[]}
  act('boards','',null,{dialogs:[],course:{mountain:n,route},mode,board:false,pop,overlay:v=>{html=v}})
  assert.equal((html.match(/data-later=/g)||[]).length,10)
  assert.equal(q.now,0,'rendering did not step the reference rider')
  assert.equal(s.getItem(refKey),null)
  assert.equal(q.pending,1)
  q.turn()
  assert.equal(s.getItem(refKey),null,'the first turn yielded before finishing a ride')
  q.drain()
  await Promise.resolve()
  assert.ok(domRows.every(row=>row.outerHTML.includes('bd-row')&&!row.outerHTML.includes('data-later')))
  // Kept on the device, and the same medals as riding them there and then.
  const kept=JSON.parse(s.getItem(refKey))
  assert.equal(Object.keys(kept).length,10)
  for(const e of v.earlier){
    const old=makeCourse(n,route,{},mode,parseDay(e.d),1)
    assert.equal(Object.entries(kept).find(([k])=>k.endsWith('.'+e.d))[1],par({...old,seed:'check.'+old.seed},false))
    assert.ok(keptKnown(at(e),false,s))
  }
  const again=screen(s)
  assert.equal((again.match(/data-later=/g)||[]).length,0)
  assert.equal((again.match(/class="medal /g)||[]).length,v.earlier.filter(e=>keptMedal(at(e),false,e.v,-1,s)>=0).length)
  // Not one record key was written or dropped.
  for(const [k,val] of keys)assert.equal(s.getItem(k),val)
})

test('a 2.9 reference kept on the device is read back, not ridden again',t=>{
  // A piste nothing else asks about, with its par already kept.
  const c=makeCourse(3,2,{pitch:95},'glade',parseDay('1-3')),id=mountains[3].id
  const key=[id,2,'glade',0,...Object.values(c.tuning),'1-3'].join('.')
  const s=memory({[refKey]:JSON.stringify({[key]:99.5})})
  const writes=t.mock.method(s,'setItem')
  const clock=t.mock.method(performance,'now',()=>0)
  assert.ok(keptKnown(c,false,s))
  assert.equal(keptMedal(c,false,99.5*.96,-1,s),0)
  assert.equal(keptMedal(c,false,99.5*1.1,-1,s),2)
  assert.equal(clock.mock.callCount(),0,'no reference rider ran')
  assert.equal(writes.mock.callCount(),0,'the stored result was not rewritten')
})

test('the Records panel and the map wait for no ride either',async t=>{
  // An earlier-line best on a Studio piste and a snow-report best of this line.
  const m=mountains[7],tun=[m.snow,100,100,100,100,100,100]
  const s=memory({
    [`aw2.best.${m.id}.1.bumps.1.0.${m.snow}.85.100.100.100.100.100`]:'84.5',
    [`aw2.best.${m.id}.2.downhill.0.0.${tun.join('.')}.day3-1.l2`]:'70.25'})
  const rows=bests(s)
  assert.equal(rows.length,2)
  assert.ok(rows.every(r=>!medalReady(r)))
  const q=scheduler(t),wait=Promise.all(rows.map(r=>medalLater(r,()=>true)))
  assert.equal(q.now,0,'requesting medals did not run the rider')
  assert.equal(q.pending,1)
  q.turn()
  assert.ok(rows.some(r=>!medalReady(r)),'the work spanned turns')
  q.drain()
  await wait
  assert.ok(rows.every(medalReady))
  for(const r of rows)assert.ok(medalFor(r)>=-1)
  // Records and the leaderboards agree: an earlier-line time keeps the medal 2.9 gave it, judged on nothing else.
  for(const r of rows.filter(r=>r.line<2))assert.equal(medalFor(r),keptMedal(makeCourse(r.n,r.route,r.tuning,r.mode,parseDay(r.day)),r.board,r.value,-1,s))
  // The map's and the home slide's question (main.js medalOf).
  const c=makeCourse(5,3,{bends:120},'cross',parseDay('4-2'))
  assert.equal(targetsKnown(c,true),false)
  assert.equal(medalKnown(c,true,true),false)
  const map=medalSoon(c,true,true,()=>true)
  q.drain()
  await map
  assert.ok(medalKnown(c,true,true))
  // A ride nobody wants any more is let go: its promise never comes.
  const d=makeCourse(5,4,{bends:125},'cross')
  let came=false
  parSoon(d,false,()=>false).then(()=>{came=true})
  q.drain()
  await Promise.resolve()
  assert.equal(came,false)
  assert.equal(targetsKnown(d,false),false)
})

test('the board and Records reuse the same snow-report reference, including existing short keys',async t=>{
  const n=6,route=3,mode='cross',day='4-0',bare={mountain:n,route,mode,dayKey:day}
  const c=makeCourse(n,route,{},mode,parseDay(day)),s=memory(),q=scheduler(t)
  const boardWait=keptSoon(bare,false,()=>true,s),recordsWait=keptSoon(c,false,()=>true,s)
  q.drain()
  await Promise.all([boardWait,recordsWait])
  const kept=JSON.parse(s.getItem(refKey))
  assert.equal(Object.keys(kept).length,1,'one stored reference for one piste')
  const full=[c.m.id,route,mode,0,...Object.values(c.tuning),day].join('.')
  const oldCourse=makeCourse(n,route,{},mode,parseDay(day),1)
  assert.equal(kept[full],par({...oldCourse,seed:'check.'+oldCourse.seed},false))
  // A previous build could save this default-tuning result under a short key.
  const other='1-4',short=[c.m.id,route,mode,0,other].join('.')
  const old=memory({[refKey]:JSON.stringify({[short]:123.5})}),before=new Map(old.m)
  const same=makeCourse(n,route,{},mode,parseDay(other))
  assert.ok(keptKnown(same,false,old))
  assert.equal(keptMedal(same,false,123.5*.96,-1,old),0)
  assert.equal(keptKnown(makeCourse(n,route,{pitch:85},mode,parseDay(other)),false,old),false)
  assert.deepEqual(old.m,before)
})

test('current best-only rows on a new mountain open without 2.9 references',t=>{
  const n=mountains.findIndex(m=>m.id==='vambril'),route=0
  assert.ok(n>=0,'use an actual expansion mountain')
  const s=memory(),q=scheduler(t),prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:s})
  t.after(()=>{if(prior)Object.defineProperty(globalThis,'localStorage',prior);else delete globalThis.localStorage})

  for(const mode of ['race','park']){
    // A valid .l2 best with no matching top-table entry, such as after importing a save.
    for(const day of [null,parseDay('1-3')]){
      const c=makeCourse(n,route,{},mode,day)
      const key='aw2.'+recordKey(c,mode,{board:false,prefs:{assist:false}})
      assert.match(key,/\.l2$/)
      s.setItem(key,mode==='park'?'900':'72')
    }
    const before=new Map(s.m),v=board(s,{n,route,mode,board:false})
    assert.equal(v.earlier.length,0)
    assert.equal(v.now.length,2)
    assert.ok(v.now.every(row=>row.old&&row.l===2),'best-only is not the same as earlier-line')

    let html
    const pop={querySelector:()=>({isConnected:true}),querySelectorAll:()=>[]}
    act('boards','',null,{dialogs:[],course:{mountain:n,route},mode,board:false,pop,overlay:v=>{html=v}})
    assert.match(html,/aria-label="Leaderboards"/)
    assert.equal((html.match(/class="bd-row/g)||[]).length,2)
    assert.doesNotMatch(html,/data-later=|class="medal |class="bd-earlier"/)
    assert.equal(q.now,0,'no reference rider work')
    assert.equal(q.pending,0,'no reference job queued')
    assert.deepEqual(s.m,before,'saved bests stay as they were')
  }
})
