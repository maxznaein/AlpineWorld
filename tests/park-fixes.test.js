// Regression tests for the park defects found in the Phase 2 review: the
// park view on every Studio tuning, pipe air heights from the coping, slips
// and slides not counted as clean jumps, a rail's side is not deep snow,
// coming down onto a rail mid-trick, and the park's medal targets.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Worker} from 'node:worker_threads'
import {availableParallelism} from 'node:os'
import {Scene} from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {spawn,step,still,tick} from '../src/physics.js'
import {pilot,pilotSpeed,topAt,slopeAt} from '../src/park.js'
import {ParkView,span} from '../src/park-view.js'
import {targets,medal} from '../src/goals.js'
import {jumpRun} from '../src/boards.js'
import {shots} from '../src/audio-mix.js'
const {PI,max,abs}=Math

test('the park view builds on every park at the Studio extremes, and leaves nothing behind',()=>{
  // These six threw before (an empty 300 m stretch where the pipe's exit
  // taper crosses into it), so the mountain never loaded, even after a reload.
  const broke=[[0,4,{pitch:125}],[1,3,{jumps:0}],[1,4,{jumps:0}],[4,1,{pitch:80}],[5,4,{jumps:0}],[6,1,{jumps:0}]]
  const extremes=[{},{jumps:0},{jumps:150},{pitch:80},{pitch:125},{jumps:0,pitch:80},{jumps:150,pitch:125}]
  const runs=[...broke]
  for(let n=0;n<mountains.length;n++)for(let i=0;i<5;i++)for(const t of extremes)runs.push([n,i,t])
  for(const [n,i,t] of runs){
    const c=makeCourse(n,i,t,'park'),s=new Scene()
    let v
    assert.doesNotThrow(()=>{v=new ParkView(s,c)},`${n}-${i} ${JSON.stringify(t)}`)
    // Every stretch drawn has something in it.
    assert.ok(v.meshes.length&&v.meshes.every(m=>m.geometry.attributes.position.count>0))
    v.update({d:c.layout.pipe.d1,x:c.center(c.layout.pipe.d1),y:0,speed:10,grind:null},1/60,c)
    v.dispose()
    assert.equal(s.children.length,0)
  }
  // The one that threw on reload: the exit taper is in a stretch of its own.
  const c=makeCourse(1,3,{jumps:0},'park'),P=c.layout.pipe
  assert.notEqual(Math.floor(P.p1/span),Math.floor(P.d1/span))
})

// The pilot down a line and through the pipe, with what each air measured.
function ride(n,i,line,board=false){
  const c=makeCourse(n,i,{},'park'),P=c.layout.pipe,r=spawn(c,board),u={steer:0},airs=[]
  let lip=-99,snow=-99
  for(let k=0;k<200000&&!r.ended;k++){
    pilot(c,r,line,u)
    tick(r,c,u,step,false,(e,v)=>{
      if(e==='style'&&!v.grind){airs.push({pipe:!!v.pipe,peak:r.peak,lip,snow,style:v});lip=snow=-99}
    },{trickassist:true,gentle:true})
    if(r.pipeAir)lip=max(lip,r.y-P.base(r.d))
    if(!r.contact&&!r.grind)snow=max(snow,r.y-c.heightAt(r.x,r.d))
  }
  return {c,r,airs}
}
test('a pipe air is measured from the coping, a kicker air from the snow, and the Highest Jump board says so',()=>{
  const mem=new Map(),s={getItem:k=>mem.has(k)?mem.get(k):null,setItem:(k,v)=>mem.set(k,String(v))}
  for(const [n,i,line] of [[0,2,1],[5,2,2],[3,4,0]]){
    const {c,r,airs}=ride(n,i,line)
    const pipe=airs.filter(a=>a.pipe),rest=airs.filter(a=>!a.pipe)
    assert.ok(pipe.length>=2&&rest.length>=1,`${n}-${i} airs`)
    // Out of the pipe: what it rose above the lip (it was about 2.4 m more).
    for(const a of pipe)assert.ok(abs(a.peak-a.lip)<.06,`${n}-${i} pipe air ${a.peak.toFixed(2)} against ${a.lip.toFixed(2)} above the lip`)
    // Anywhere else: above the snow under the rider, as it always was.
    for(const a of rest)assert.ok(abs(a.peak-a.snow)<.06,`${n}-${i} air ${a.peak.toFixed(2)} against ${a.snow.toFixed(2)}`)
    // The board keeps the highest of them, no more.
    const leap=jumpRun(s,{c,board:false,name:'T',date:'2026-01-01',id:'t'+n+i})
    for(const a of airs){r.peak=a.peak;leap.land(r,a.style)}
    assert.ok(abs(leap.h-max(...airs.filter(a=>a.style.landing!=='fall').map(a=>a.peak)))<.01)
    assert.ok(leap.h<4.2,`${n}-${i} board ${leap.h}`)
  }
})
test('a straight air dropped into the pipe from its deck counts from the deck, not the floor',()=>{
  const c=makeCourse(5,2,{},'park'),P=c.layout.pipe,r=spawn(c,false),u=still(),styles=[]
  const d=(P.p0+P.p1)/2
  r.d=d;r.x=c.center(d)+P.lip-.3;r.y=P.base(d)+.5;r.ground=c.heightAt(r.x,d);r.jump=r.y-r.ground
  r.contact=false;r.air=.3;r.speed=8;r.vy=-r.speed*P.pitch;r.yaw=c.direction(d);r.peak=0
  for(let k=0;k<600&&!r.pipe;k++)tick(r,c,u,step,false,(e,v)=>{if(e==='style')styles.push(v)},{trickassist:true})
  assert.ok(r.pipe,'into the pipe')
  assert.ok(P.H>4&&r.peak<.7,`peak ${r.peak.toFixed(2)} over a ${P.H.toFixed(1)} m deep pipe`)
})

// A rider set up on a feature's approach, steering into a slip once on it.
function slipOff(c,f){
  const r=spawn(c,false),u=still(),styles=[]
  const d=f.from-14;r.d=d;r.x=f.xa+f.ex*(d-f.d0)/f.ed;r.y=r.ground=c.heightAt(r.x,d);r.yaw=f.dir;r.speed=pilotSpeed[f.line]
  // Until it slips off, then a second and a half more to come down.
  let left=180
  for(let k=0;k<1200&&left>0;k++){
    pilot(c,r,f.line,u)
    if(r.grind?.armed)u.steer=1
    tick(r,c,u,step,false,(e,v)=>{if(e==='style')styles.push(v)},{trickassist:false})
    if(styles.some(v=>v.grind?.how==='slip'))left--
  }
  return {r,styles}
}
// main.js counts a landed jump for the atlas and the career like this.
const counted=v=>v.clean&&!v.grind
test('slipping off a box or a log is not a clean landing, and the drop after it is not a straight air',()=>{
  const c=makeCourse(0,1,{},'park')
  for(const kind of ['box','log']){
    const f=c.layout.features.find(f=>f.jib===kind)
    const {r,styles}=slipOff(c,f)
    const slip=styles.find(v=>v.grind?.how==='slip')
    assert.ok(slip,kind+' slipped')
    assert.equal(slip.clean,false)
    assert.equal(slip.points,0)
    assert.equal(r.falls,0,'low down it is only a stagger')
    // Nothing after it: no "Straight air", no points, nothing counted.
    assert.deepEqual(styles.slice(styles.indexOf(slip)+1).filter(v=>!v.grind),[])
    assert.equal(styles.filter(counted).length,0)
  }
  // main.js counts only air landings for the atlas and the career.
  assert.ok(readFileSync(new URL('../src/main.js',import.meta.url),'utf8').includes("if(name==='style'&&value.clean&&!value.grind)landings++"))
})
test('rails and boxes slid to the end are not clean jumps: with the jump never pressed only the pipe airs count',()=>{
  const c=makeCourse(0,0,{jumps:0},'park'),r=spawn(c,false)
  let grinds=0,jumps=[]
  for(let k=0;k<120*400&&!r.ended;k++){
    const u=pilot(c,r,0);u.jump=false
    tick(r,c,u,step,false,(e,v)=>{if(e!=='style')return;if(v.grind&&v.clean)grinds++;if(counted(v))jumps.push(v)},{trickassist:true})
  }
  assert.ok(r.ended&&grinds>=10,`${grinds} clean slides`)
  assert.ok(jumps.length>=2&&jumps.every(v=>v.pipe),jumps.map(v=>v.name).join(', '))
})
test('brushing the side of a box is its own short event, not the deep snow at the run\'s edge',()=>{
  const c=makeCourse(0,1,{},'park'),f=c.layout.features.find(f=>f.jib==='box')
  const r=spawn(c,false),u=still(),events=[]
  const q=f.len/2,side=-1.2
  r.d=f.d0+f.ed*q-f.ex*side;r.x=f.xa+f.ex*q+f.ed*side
  r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=f.dir+PI/2*.9;r.speed=3
  for(let k=0;k<120;k++)tick(r,c,u,step,false,(e,v)=>events.push([e,v]),{trickassist:true})
  assert.ok(events.some(([e,v])=>e==='jib'&&v===f))
  assert.ok(!events.some(([e])=>e==='bank'))
  assert.equal(r.falls,0)
})

// Coming down from above onto a down-rail, with the body turned as given.
function onto(set,assist=false){
  const c=makeCourse(5,2,{},'park'),f=c.layout.features.find(f=>f.jib==='rail')
  const r=spawn(c,false),u=still(),events=[]
  const q=1,t=q/f.len
  r.d=f.d0+f.ed*q;r.x=f.xa+f.ex*q;r.y=topAt(f,t)+.15;r.ground=c.heightAt(r.x,r.d);r.jump=r.y-r.ground
  r.contact=false;r.air=.5;r.yaw=f.dir;r.speed=pilotSpeed[f.line];r.vy=r.speed*slopeAt(f,t)-.3
  Object.assign(r,set)
  let grind=null
  for(let k=0;k<480&&!r.ended;k++){
    tick(r,c,u,step,false,(e,v)=>{events.push([e,v]);if(e==='grind')grind??={switch:r.grind.switch}},{trickassist:assist})
    if(grind&&!r.grind)break
  }
  return {r,events,grind,styles:events.filter(([e])=>e==='style').map(([,v])=>v)}
}
// The knock against a feature used to be the deep-snow thump ('bank'); its
// own 'jib' event had no sound at all. Both ways in are heard.
test('brushing a rail or box, or glancing off its top, makes a sound',()=>{
  const c=makeCourse(0,1,{},'park'),f=c.layout.features.find(f=>f.jib==='box')
  const r=spawn(c,false),u=still(),heard=[]
  const q=f.len/2,side=-1.2
  r.d=f.d0+f.ed*q-f.ex*side;r.x=f.xa+f.ex*q+f.ed*side
  r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=f.dir+PI/2*.9;r.speed=3
  for(let k=0;k<120;k++)tick(r,c,u,step,false,(e,v)=>{if(e==='jib')heard.push(shots(e,v,r))},{trickassist:true})
  const off=onto({spin:PI+.7}).events.filter(([e])=>e==='jib').map(([e,v])=>shots(e,v,null))
  assert.ok(heard.length&&off.length)
  for(const list of [...heard,...off]){
    assert.ok(list.length>=2&&list.some(s=>s[0]==='clip'))
    for(const s of list)for(const x of s.slice(1))if(typeof x==='number')assert.ok(Number.isFinite(x)&&x>=0)
  }
  // A metal rail rings higher than a box.
  assert.ok(shots('jib',{jib:'rail'})[0][3]>shots('jib',{jib:'box'})[0][3])
})
test('coming down onto a rail upside down or turned across it is a fall; a 180 onto it is ridden switch',()=>{
  // Upside down in a backflip: a fall, called once, and no slide.
  const flip=onto({axis:2,flip:PI,flipGoal:2*PI,picked:true})
  assert.equal(flip.grind,null)
  assert.equal(flip.r.falls,1)
  assert.equal(flip.styles.length,1)
  assert.equal(flip.styles[0].landing,'fall')
  assert.equal(flip.styles[0].reason,'flip')
  // Turned a quarter across it: a fall too.
  const across=onto({spin:PI/2})
  assert.equal(across.grind,null)
  assert.equal(across.r.falls,1)
  assert.equal(across.styles.filter(v=>v.landing==='fall').length,1)
  // A little off (40 degrees past a half-turn): it glances off with a stagger, no fall.
  const off=onto({spin:PI+.7})
  assert.equal(off.grind,null)
  assert.equal(off.r.falls,0)
  assert.ok(off.events.some(([e])=>e==='jib'))
  // A clean half-turn: on, ridden switch, and slid as a switch trick.
  const half=onto({spin:PI})
  assert.ok(half.grind,'locked on')
  assert.equal(half.grind.switch,true)
  assert.equal(half.r.falls,0)
  assert.ok(half.styles.find(v=>v.grind)?.name.startsWith('Switch '))
  // Straight on, as before: not switch.
  const plain=onto({})
  assert.equal(plain.grind?.switch,false)
  assert.ok(plain.styles.find(v=>v.grind)?.clean)
})

// A rider with style: the pilot's line with a press or a slide set up on
// every feature in turn, a 360 out of the pipe and a spin off the kickers.
function styled(c,line){
  const r=spawn(c,false),u={steer:0},P=c.layout
  let n=0,airAt=null
  for(let k=0;k<200000&&!r.ended;k++){
    pilot(c,r,line,u)
    if(!r.grind&&r.contact&&P.features.some(f=>f.line===line&&r.d>f.d0-1.2&&r.d<f.d0+.8)){const m=n%4;u.tuck=m===0;u.brake=m===1;if(m>1)u.steer=m===2?1:-1}
    if(r.pipeAir){airAt??=r.time;u.steer=r.time-airAt<.7?1:0}
    else if(!r.contact&&!r.grind&&c.kicker&&r.d>c.kicker.d-2&&r.d<c.kicker.d+40){airAt??=r.time;u.steer=r.time-airAt<.9?1:0}
    else if(r.contact)airAt=null
    tick(r,c,u,step,false,e=>{if(e==='grind')n++},{trickassist:true,gentle:true})
  }
  return r.points
}
function plainRun(c,line){
  const r=spawn(c,false),u={steer:0}
  for(let k=0;k<200000&&!r.ended;k++){pilot(c,r,line,u);tick(r,c,u,step,false,undefined,{trickassist:true,gentle:true})}
  return r.points
}
test('park medals: plain 50-50s and straight airs never reach gold on any line, style does',()=>{
  let silver=0
  for(const [n,i] of [[3,0],[0,1],[5,2],[7,4],[8,4]]){
    const c=makeCourse(n,i,{},'park'),T=targets(c,false)
    const plain=[0,1,2].map(l=>plainRun(c,l)),m=plain.map(v=>medal(c,false,v))
    assert.ok(m.every(x=>x!==0),`${n}-${i} plain ${plain} against ${T}`)
    // The best of them (most often the large line) is about silver.
    const best=medal(c,false,max(...plain))
    assert.ok(best===1||best===2,`${n}-${i} plain ${plain} against ${T}`)
    silver+=best===1
    const sty=styled(c,2)
    assert.equal(medal(c,false,sty),0,`${n}-${i} styled ${sty} against ${T}`)
  }
  assert.ok(silver>=4,silver+' silver')
})

// Plain 50-50s chained close together score more than the plain estimate
// without the combo (Tasman's Tussock at Studio pitch 80-85 gave the plain
// pilot gold). Every park, every route, at the Studio tunings that bunch
// the features or slow the rider, on skis and on a board: the plain pilot
// down the large line never reaches gold. Ridden on a few threads.
test('park medals: the plain pilot reaches gold on no park at any Studio tuning',async()=>{
  const tunings=[{pitch:80},{pitch:85},{pitch:90},{jumps:150},{jumps:120},{pitch:85,jumps:150},{bends:50},{bends:150}]
  const jobs=[]
  for(let n=0;n<mountains.length;n++)for(let i=0;i<mountains[n].all.length;i++)for(const t of tunings)for(const b of [false,true])jobs.push([n,i,t,b])
  assert.equal(jobs.length,3072)
  const K=Math.max(2,Math.min(8,availableParallelism()))
  const rides=(await Promise.all(Array.from({length:K},(_,k)=>new Promise((ok,no)=>{
    const w=new Worker(new URL('./park-plain-worker.mjs',import.meta.url),{workerData:{jobs:jobs.filter((_,j)=>j%K===k),line:2}})
    w.once('message',ok);w.once('error',no)
  })))).flat()
  assert.equal(rides.length,jobs.length)
  const gold=rides.filter(([,,,,v,T])=>v>=T[0]).map(([n,i,t,b,v,T])=>`${n}-${i} ${JSON.stringify(t)} ${b?'board':'skis'} ${v} against ${T}`)
  assert.deepEqual(gold,[])
  // The case found: plain is no better than silver there now.
  const tussock=rides.filter(([n,i,t])=>n===6&&i===0&&t.pitch<=85)
  assert.ok(tussock.length===6&&tussock.every(([,,,,v,T])=>v<T[0]&&v>=T[1]),JSON.stringify(tussock))
})


test('nobody is thrown out of the half-pipe who skis into it from its deck',()=>{
  for(const [n,i] of [[0,0],[3,0],[6,6]]){
    const c=makeCourse(n,i,{},'park'),p=c.layout.pipe,r=spawn(c,false),u=still(),y=()=>c.heightAt(r.x,r.d)
    r.d=p.p0+30;r.x=c.center(r.d)+p.edge+3;r.y=y();r.speed=10;r.yaw=c.direction(r.d)-.7;r.contact=true
    let top=0
    for(let k=0;k<600&&!r.ended;k++){tick(r,c,u,step,false);top=max(top,r.y-p.base(r.d))}
    assert.ok(r.pipe||r.pipeAir||top>0,`${c.name}: never reached the pipe`)
    assert.ok(top<9,`${c.name}: ${top.toFixed(0)} m over the deck`)
  }
})

test('nobody is thrown over the half-pipe where it begins or ends',()=>{
  // Skied straight on beside the middle, The Southerly threw a rider 221 m up and Pillow Step 121 m.
  for(const [n,i] of [[6,6],[11,6]]){
    const c=makeCourse(n,i,{},'park')
    for(const board of [false,true])for(const off of [-.65,-.35,0,.35,.65]){
      const r=spawn(c,board),u=still();let top=0
      for(let k=0;k<60000&&!r.ended;k++){
        const d=r.d+13
        u.steer=r.crash?1:Math.max(-1,Math.min(1,Math.atan2(c.center(d)+off*c.half(d)-r.x,13)*2.4-r.yaw*1.5));u.tuck=!r.crash&&r.speed<2.5
        tick(r,c,u,step,false)
        if(!r.contact)top=max(top,r.y-c.heightAt(r.x,r.d))
      }
      assert.ok(r.ended,`${c.name}: not down`)
      assert.ok(top<16,`${c.name}: ${top.toFixed(0)} m up`)
    }
  }
})
