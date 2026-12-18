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
import {bests,medalFor,medalReady,medalLater} from '../src/home.js'

const memory=(init={})=>{
  const m=new Map(Object.entries(init))
  return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size},m}
}
// The longest the event loop is held while `work` runs: a 2 ms ticker's widest gap.
async function held(work){
  let last=performance.now(),most=0
  const t=setInterval(()=>{const now=performance.now();most=Math.max(most,now-last);last=now},2)
  try{await work()}finally{clearInterval(t)}
  return most
}

test('a reference ride goes a slice at a time and comes to the same par',()=>{
  const c=makeCourse(2,1,{pitch:91},'slalom',parseDay('2-2'))
  const g=ride(c,true)
  let slices=0,longest=0
  for(;;){const t=performance.now();const done=g.run(t+slice);longest=Math.max(longest,performance.now()-t);slices++;if(done)break}
  assert.ok(slices>3,slices+' slices')
  assert.ok(longest<slice+25,longest+' ms')
  assert.equal(g.done(),par(c,true))
})

test('the boards draw at once with ten earlier-line snow-report bests, and their medals come in from the background',async()=>{
  const n=4,route=4,mode='race',m=mountains[n],tun=[m.snow,100,100,100,100,100,100]
  const days=['0-0','0-1','1-2','2-3','3-4','4-0','1-1','2-2','3-3','4-4','0-4','2-0']
  const s=memory(Object.fromEntries(days.map((d,i)=>[`aw2.best.${m.id}.${route}.${mode}.0.${i%2}.${tun.join('.')}.day${d}`,String(80+i)])))
  const keys=[...s.m.entries()]
  makeCourse(0,4,{},'free')
  const v=board(s,{n,route,mode,board:false})
  assert.equal(v.earlier.length,10)
  const at=e=>({mountain:n,mode,route,dayKey:e.d})
  assert.ok(v.earlier.every(e=>!keptKnown(at(e),false,s)))
  act('boards','',null,{dialogs:[],course:{mountain:n,route},mode,board:false,overlay(){},pop:{querySelector:()=>null,querySelectorAll:()=>[]}})
  let t=performance.now()
  const html=screen(s)
  const drawn=performance.now()-t
  assert.ok(drawn<50,drawn+' ms to draw')
  assert.equal((html.match(/data-later=/g)||[]).length,10)
  // Ridden in the background: the loop is never held for long.
  t=performance.now()
  const most=await held(()=>Promise.all(v.earlier.map(e=>keptSoon(at(e),false,()=>true,s))))
  console.log(`boards: drawn in ${drawn.toFixed(1)} ms; ten 2.9 references ridden in the background in ${(performance.now()-t).toFixed(0)} ms, loop held at most ${most.toFixed(1)} ms`)
  assert.ok(most<100,most+' ms held')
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

test('a 2.9 reference kept on the device is read back, not ridden again',()=>{
  // A piste nothing else asks about, with its par already kept.
  const c=makeCourse(3,2,{pitch:97},'glade',parseDay('1-3')),id=mountains[3].id
  const key=[id,2,'glade',0,...Object.values(c.tuning),'1-3'].join('.')
  const s=memory({[refKey]:JSON.stringify({[key]:99.5})})
  assert.ok(keptKnown(c,false,s))
  const t=performance.now()
  assert.equal(keptMedal(c,false,99.5*.96,-1,s),0)
  assert.equal(keptMedal(c,false,99.5*1.1,-1,s),2)
  assert.ok(performance.now()-t<20)
})

test('the Records panel and the map wait for no ride either',async()=>{
  // An earlier-line best on a Studio piste and a snow-report best of this line.
  const m=mountains[7],tun=[m.snow,100,100,100,100,100,100]
  const s=memory({
    [`aw2.best.${m.id}.1.bumps.1.0.${m.snow}.88.100.100.100.100.100`]:'84.5',
    [`aw2.best.${m.id}.2.downhill.0.0.${tun.join('.')}.day3-1.l2`]:'70.25'})
  const rows=bests(s)
  assert.equal(rows.length,2)
  assert.ok(rows.every(r=>!medalReady(r)))
  const most=await held(()=>Promise.all(rows.map(r=>medalLater(r,()=>true))))
  assert.ok(most<100,most+' ms held')
  assert.ok(rows.every(medalReady))
  for(const r of rows)assert.ok(medalFor(r)>=-1)
  // Records and the leaderboards agree: an earlier-line time keeps the medal 2.9 gave it, judged on nothing else.
  for(const r of rows.filter(r=>r.line<2))assert.equal(medalFor(r),keptMedal(makeCourse(r.n,r.route,r.tuning,r.mode,parseDay(r.day)),r.board,r.value,-1,s))
  // The map's and the home slide's question (main.js medalOf).
  const c=makeCourse(5,3,{bends:120},'cross',parseDay('4-2'))
  assert.equal(targetsKnown(c,true),false)
  assert.equal(medalKnown(c,true,true),false)
  await medalSoon(c,true,true,()=>true)
  assert.ok(medalKnown(c,true,true))
  // A ride nobody wants any more is let go: its promise never comes.
  const d=makeCourse(5,4,{bends:121},'cross')
  let came=false
  parSoon(d,false,()=>false).then(()=>{came=true})
  await new Promise(ok=>setTimeout(ok,120))
  assert.equal(came,false)
  assert.equal(targetsKnown(d,false),false)
})
