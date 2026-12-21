// Part 3 of "real motion": the other skiers on the piste. A hit only when
// bodies touch, skiers who move over gently for a rider closing on them,
// a skier who is run into falling and getting up by crash.js as the player
// does, and everyone's lines left in the snow. Numbers a reader can check
// against the owner's list; all of it stepped by the run clock.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {spawn,step,still,tick} from '../src/physics.js'
import {colliders,hitSolids,shape,shoulder,body} from '../src/solids.js'
import {propsOf,Lift} from '../src/scenery.js'
import {solidsOf} from '../src/signage.js'
import {folkAt,folkPlan,place,onHill,heed,knock,moved,manners,lying,Crowd,Trails,trail,snowAt,caps} from '../src/folk.js'
import {batch,person} from '../src/crowd-rig.js'
import * as crash from '../src/crash.js'

const {abs,hypot,sin,cos,max,min,sign,PI}=Math
const ctx=new Proxy({},{get:(o,k)=>k.startsWith('create')?()=>({addColorStop(){}}):k==='measureText'?()=>({width:1}):()=>{},set:()=>true})
const withDocument=f=>{
  const had=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{return f()}finally{globalThis.document=had}
}
// A real run with its props solid and its lift (whose hook is what the
// rider's tick asks: c.people, c.knock).
const hill=(m=0,route=4)=>withDocument(()=>{
  const c=makeCourse(m,route,{},'free')
  c.solids=colliders(c,propsOf(c),solidsOf(c))
  return {c,lift:new Lift(new T.Group(),c),plan:folkPlan(c)}
})
const planned=(h,i,run)=>place(h.plan,h.plan.list[i],run+onHill,h.c,{})
// A grown skier (or boarder) in the middle of their ride for `span` s from
// run time t0, on a wide piece of piste, with nobody else within 8 m behind
// or beside them: {h, i, t0}. The hills are made once and shared.
const hills=new Map()
function cruiser(pose='ski',span=16){
  for(const [m,route] of [[0,0],[5,1],[0,4],[2,4],[3,2]]){
    const key=m+'/'+route
    if(!hills.has(key))hills.set(key,hill(m,route))
    const h=hills.get(key),{c,plan}=h
    for(const t0 of [10,20,30,40])for(let i=0;i<plan.list.length;i++){
      const a=plan.list[i]
      if(a.type!=='cruise'||a.pose!==pose||a.scale!==1||a.lag!=null)continue
      let ok=true
      for(let t=t0;t<=t0+span&&ok;t+=.5){
        const q=planned(h,i,t)
        ok=q.show&&q.k<.001&&q.d>120&&q.d<c.length-160&&c.half(q.d)>9
        for(let j=0;j<plan.list.length&&ok;j++)if(j!==i&&plan.list[j].type==='cruise'){
          const p=planned(h,j,t)
          if(p.show&&p.d<q.d+1.5&&hypot(p.x-q.x,p.d-q.d)<8)ok=false
        }
      }
      if(ok)return {h,i,t0}
    }
  }
  assert.fail('no skier to try this on')
}
// A rider moved by hand, with the state solids.js reads; on() puts them on the snow where they now are.
const mover=(x,d,speed,yaw=0)=>({x,d,y:0,yaw,speed,time:0,down:0,contact:true,touch:-1,collision:0,wobble:0,falls:0})
const on=(c,r)=>{r.y=c.heightAt(r.x,r.d);return r}
const live=(h,i)=>moved(h.c).find(e=>e.i===i)

test('a hit only when bodies touch: 0.6 m between two grown people, less for a child, 0.62 m from a figure standing by a hut',()=>{
  assert.equal(shoulder,.3)
  assert.equal(body,.4)
  const meets=(person,gap,baked=false)=>{
    const o=shape({kind:'person',x:0,d:20,r:.32,h:1.7}),list=baked?[o]:[];list.reach=o.R
    const c={solids:list,center:()=>0,half:()=>10,direction:()=>0,heightAt:()=>0,people:()=>baked?[]:[person]}
    if(baked)o.top=1.7
    // (Coming straight down onto them, stopped `gap` m short.)
    const r=mover(0,20-gap,12),events=[]
    hitSolids(r,c,1/120,e=>events.push(e),()=>{})
    return events.includes('person')
  }
  const adult={x:0,d:20,s:1,i:1},child={x:0,d:20,s:.62,i:2}
  assert.ok(meets(adult,.55)&&meets(adult,.59))
  assert.ok(!meets(adult,.61)&&!meets(adult,.65)&&!meets(adult,.7))
  assert.ok(meets(child,.45)&&!meets(child,.52))
  assert.ok(meets(null,.6,true)&&!meets(null,.64,true))
  // A body lying in the snow is as long as it is: hit at its own radius, and low enough to jump.
  const lying={x:0,d:20,s:1,i:3,vx:0,vd:0,down:true,r:manners.body}
  assert.ok(meets(lying,.75)&&!meets(lying,.85))
  const c={solids:[],center:()=>0,half:()=>10,direction:()=>0,heightAt:()=>0,people:()=>[lying]}
  const over=mover(0,20,12),events=[]
  over.y=.8;over.contact=false
  hitSolids(over,c,1/120,e=>events.push(e),()=>{})
  assert.deepEqual(events,[])
})

test('what counts is how fast the two close: catching a skier doing 10 m/s at 16 is a bump, running into one standing is a fall',()=>{
  const run=(person,speed=16)=>{
    const knocks=[],events=[]
    const c={solids:[],center:()=>0,half:()=>10,direction:()=>0,heightAt:()=>0,people:()=>[person],knock:(i,r,nx,nd,w)=>{knocks.push(w);return true}}
    const r=mover(0,20-.55,speed)
    let fell=null
    hitSolids(r,c,1/120,e=>events.push(e),(r,side,emit,how)=>{fell=how})
    return {r,knocks,events,fell}
  }
  // The same way at 10 m/s: 6 m/s between them. A stagger; the rider is slowed to about their pace, not stopped.
  const a=run({x:0,d:20,s:1,i:1,vx:0,vd:10})
  assert.equal(a.fell,null)
  assert.deepEqual(a.events,['person'])
  assert.ok(abs(a.knocks[0]-6)<1e-9,'the skier is told how hard: '+a.knocks)
  assert.ok(a.r.speed>6&&a.r.speed<10.5,`rider at ${a.r.speed}`)
  assert.ok(a.r.wobble>.5)
  // Standing still (a skier at rest by the piste, with a velocity of 0): 16 m/s between them. A fall, as a person hit.
  const b=run({x:0,d:20,s:1,i:1,vx:0,vd:0})
  assert.equal(b.fell.kind,'person')
  assert.equal(b.fell.speed,16)
  assert.ok(abs(b.r.speed-8)<1e-9,'each keeps half of what they closed at')
  // Just under and just over the line, by what they close at and not by the rider's own speed.
  assert.equal(run({x:0,d:20,s:1,i:1,vx:0,vd:9},16.9).fell,null)
  assert.ok(run({x:0,d:20,s:1,i:1,vx:0,vd:9},17.1).fell)
  // Barely closing: no stagger to speak of.
  const soft=run({x:0,d:20,s:1,i:1,vx:0,vd:15.7})
  assert.ok(soft.r.speed>15&&soft.r.wobble<.1,`${soft.r.speed} ${soft.r.wobble}`)
  // Someone with no velocity of their own (the queue, people at the side) is the post they always were.
  const post=run({x:0,d:20,s:1,i:1})
  assert.equal(post.fell.kind,'solid')
  assert.deepEqual(post.knocks,[])
})

test('nobody far from the rider changes: more than 60 m off everyone is exactly where place() puts them; the queue, standing people and the walker always',()=>{
  const h=hill(0,4),{c,plan}=h
  const r=spawn(c,false),u=still()
  let target=-1,disturbed=0,checked=0,fallen=0
  for(let n=0;n<120*40&&!r.ended;n++){
    // Ride at whoever is next below.
    if(target<0||planned(h,target,r.time).d<r.d-5){
      target=-1
      let best=1e9
      plan.list.forEach((a,i)=>{if(a.type!=='cruise')return;const q=planned(h,i,r.time),gap=q.d-r.d;if(q.show&&gap>15&&gap<best){best=gap;target=i}})
    }
    if(target>=0&&!r.crash){
      const e=live(h,target),q=e||planned(h,target,r.time)
      u.steer=max(-1,min(1,Math.atan2(q.x-r.x,max(6,q.d-r.d))*3.2-r.yaw*1.1))
    }else u.steer=0
    u.jump=r.crash?.phase==='rest'&&r.crash.t>1
    tick(r,c,u,step,true,()=>{},{})
    disturbed=max(disturbed,moved(c).length)
    fallen+=moved(c).some(e=>e.down)?1:0
    if(n%30)continue
    const now=c.people(-1e9,1e9,r.time).map(p=>({...p}))
    plan.list.forEach((a,i)=>{
      // (The queue keeps the hangers' clock, which no frame has moved here.)
      const q=a.type==='queue'||a.type==='stand'?place(plan,a,0,c,{}):planned(h,i,r.time),p=now.find(p=>p.i===i)
      const e=live(h,i)
      if(a.type!=='cruise')assert.ok(!e,'only skiers on the piste ever leave their plan')
      if(a.type==='cruise'&&(e?hypot(e.x-r.x,e.d-r.d)<60:hypot(q.x-r.x,q.d-r.d)<60))return
      if(a.type==='cruise'&&e&&e.lag)return   // (knocked down earlier and still catching up their own clock)
      checked++
      if(!q.show){assert.ok(!p);return}
      assert.deepEqual(p,{x:q.x,d:q.d,s:q.s,i},`${a.type} ${i} at ${r.time}`)
    })
  }
  assert.ok(disturbed>0&&fallen>0&&checked>500,`the ride met someone: ${disturbed} ${fallen} ${checked}`)
  h.lift.dispose()
  assert.equal(c.people,undefined)
  assert.equal(c.knock,undefined)
})

// A rider coming down a straight line from 30 m above a skier at `closing`
// m/s more than their pace, on a line that passes `miss` m to the side of
// where the skier is heading. Returns what happened.
function overtake(h,i,t0,miss,closing){
  const {c}=h,a=h.plan.list[i]
  heed(c,t0-1,null)
  const q0=planned(h,i,t0),r=mover(0,q0.d-30,0)
  const events=[]
  let off=null,pass=null,push=0,shove=0,sideways=0,swing=0,start=null,least=1e9,crossed=false,held=0,edge=0,accel=0
  let px=null,pv=null
  for(let t=t0;t<t0+26;t+=step){
    const q=planned(h,i,t),e=live(h,i)
    // (Following the piste, `miss` m to the side of the middle of the skier's turns where they will meet.)
    if(off==null){const tau=30/closing,qm=planned(h,i,t0+tau);off=qm.x-qm.sway-c.center(qm.d)+miss}
    r.speed=1.14*q.v+closing;r.d+=r.speed*step;r.x=c.center(r.d)+off;r.time=t;r.touch=-1;r.wobble=0
    // (Heading the way the piste goes there, as they move.)
    r.yaw=c.direction(r.d)
    hitSolids(on(c,r),c,step,x=>events.push(x),()=>{})
    const me=live(h,i),x=me?me.x:q.x,line=c.center(me?me.d:q.d)+off
    if(me?.hold){
      held+=step
      if(!start)swing=abs(me.vy)
      start??={gap:abs(x-line),side:sign(x-line)}
      push=max(push,abs(me.acc))
      // (Speeding up sideways, as against slowing.)
      if(me.acc*me.vy>0)shove=max(shove,abs(me.acc))
      sideways=max(sideways,abs(me.vy))
      if(sign(x-line)!==start.side)crossed=true
      edge=max(edge,abs(x-c.center(me.d))/c.half(me.d))
      // What an onlooker would measure: the sideways acceleration against the middle of their own turns.
      const y=me.y
      if(px!=null){const v=(y-px)/step;if(pv!=null)accel=max(accel,abs(v-pv)/step);pv=v}
      px=y
    }else px=pv=null
    const gap=(me?me.d:q.d)-r.d
    if(gap>0)least=min(least,hypot(x-r.x,gap))
    if(pass==null&&gap<=0)pass={t,apart:abs(x-line),held:!!me?.hold}
    if(pass&&!me&&t>pass.t+1)return {events,start,pass,push,shove,sideways,swing,accel,least,crossed,held,edge,back:t-pass.t,q:planned(h,i,t),now:c.people(-1e9,1e9,t).find(p=>p.i===i)}
  }
  return {events,start,pass,push,shove,sideways,swing,accel,least,crossed,held,edge,back:null}
}
test('skiers steer gently away from a rider coming up behind: over by 0.6 m or more, never across the rider, never hard, on the piste, and back on their line after',()=>{
  const {h,i,t0}=cruiser(),at=t0+2
  for(const miss of [.8,-.8,.3,0,-1.5]){
    const o=overtake(h,i,at,miss,8)
    assert.deepEqual(o.events,[],`miss ${miss}: touched`)
    assert.ok(o.held>1,`miss ${miss}: they held a line for ${o.held} s`)
    // Bodies touch at 0.6 m: they are passed with at least a ski length... at least 1.4 m between centres.
    assert.ok(o.pass.apart>=1.4&&o.pass.apart>=o.start.gap+.3,`miss ${miss}: passed ${o.pass.apart} m apart, ${o.start.gap} when they first moved`)
    assert.ok(o.least>1.4,`miss ${miss}: nearest ${o.least}`)
    // Never across the rider's line (dead in line, they go on the way they were going).
    assert.ok(!o.crossed||o.start.gap<.5,`miss ${miss}: they went across the rider's line`)
    // Gently: never harder sideways than the check of their own swing, and the push over itself half that.
    assert.ok(o.push<=manners.check+1e-9&&o.shove<=manners.push+1e-9,`miss ${miss}: ${o.push} ${o.shove}`)
    assert.ok(o.accel<=manners.check+.05,`miss ${miss}: ${o.accel} m/s2`)
    assert.ok(o.sideways<=max(manners.over,o.swing)+.05,`miss ${miss}: ${o.sideways} m/s sideways`)
    assert.ok(o.edge<=manners.edge+1e-6,`miss ${miss}: out to ${o.edge} of the half width`)
    // Afterwards exactly their plan again, within seconds.
    assert.ok(o.back!=null&&o.back<12,`miss ${miss}: not back on their line`)
    assert.deepEqual({...o.now},{x:o.q.x,d:o.q.d,s:o.q.s,i})
  }
  assert.equal(manners.push,2.5)
  assert.equal(manners.check,5)
  // A rider whose line passes well outside their widest turn is no reason to move.
  let wide=0
  for(let t=at;t<at+8;t+=.1)wide=max(wide,abs(planned(h,i,t).sway))
  const far=overtake(h,i,at,wide+manners.wide+1,8)
  assert.equal(far.held,0,`a rider passing ${wide+manners.wide+1} m off the middle of their turns`)
  // Too slow to matter, and a rider who is below them and pulling away: nobody moves.
  assert.equal(overtake(h,i,at,.8,2).held,0)
  const {c}=h
  heed(c,at-1,null)
  const q=planned(h,i,at),r=mover(q.x+.8,q.d+12,q.v+9)
  for(let t=at;t<at+3;t+=step){r.d+=r.speed*step;r.time=t;hitSolids(on(c,r),c,step,()=>{},()=>{})}
  assert.ok(!live(h,i)?.hold)
})

test('a skier coming down on a slow or fallen rider goes round them',()=>{
  const {h,i,t0}=cruiser(),{c}=h
  for(const off of [0,.5,-.5]){
    heed(c,t0-1,null)
    // Stood on the skier's own line, 30 m below where they are now.
    const q0=planned(h,i,t0),tau=30/(1.14*q0.v),qm=planned(h,i,t0+tau)
    const r=mover(qm.x-qm.sway+off,q0.d+30,0),events=[]
    let least=1e9,held=0
    for(let t=t0;t<t0+tau+3;t+=step){
      r.time=t;r.touch=-1
      hitSolids(on(c,r),c,step,x=>events.push(x),()=>{})
      const e=live(h,i),p=e||planned(h,i,t)
      least=min(least,hypot(p.x-r.x,p.d-r.d))
      if(e?.hold)held+=step
    }
    assert.deepEqual(events,[],`stood ${off} m off their line`)
    assert.ok(held>1&&least>1.5,`stood ${off} m off their line: ${least} m at the nearest`)
  }
})

// Run into skier i from behind at `closing` m/s, by hand, then stand aside and watch.
function runInto(h,i,t0,closing,watch=30){
  const {c}=h
  heed(c,t0-1,null)
  const q0=planned(h,i,t0),r=mover(q0.x,q0.d-8,0)
  const events=[],log=[]
  let hit=null,t=t0
  for(;t<t0+6&&!hit;t+=step){
    const e=live(h,i),p=e||planned(h,i,t)
    r.speed=(e?e.vd:1.14*p.v)+closing;r.x=p.x;r.d+=r.speed*step;r.time=t;r.yaw=0
    hitSolids(on(c,r),c,step,x=>events.push(x),()=>{})
    if(events.includes('person'))hit={t,speed:r.speed,e:live(h,i)}
  }
  assert.ok(hit,'ran into them')
  // The rider stands off to the side, out of everyone's way; the crowd's clock runs on.
  for(;t<hit.t+watch;t+=step){
    heed(c,t,null)
    const e=live(h,i),p=c.people(-1e9,1e9,t).find(p=>p.i===i),q=e?place(h.plan,h.plan.list[i],t-e.lag+onHill,c,{}):planned(h,i,t)
    log.push({t:t-hit.t,e:e&&{phase:e.phase,down:e.down,x:e.x,d:e.d,v:hypot(e.vx,e.vd),lag:e.lag,off:e.off,od:e.od,rate:e.rate,pose:[...e.pose],lay:e.lay,lift:e.lift,gear:e.f?.crash?.gear.length,kind:e.f?.crash?.kind,yaw:e.yaw},p:p&&{...p},q})
  }
  return {hit,log,events,r}
}
test('a skier who is run into falls and gets up by the player\'s own rules: grab, a slide that slows, lying still, sitting up, pushing up, 4 to 10 s from stopping to moving',()=>{
  for(const [pose,closing] of [['ski',6],['ski',7.5],['board',6]]){
    const {h,i,t0}=cruiser(pose),{log,hit,events}=runInto(h,i,t0+2,closing,pose==='ski'&&closing===6?150:25)
    // At under 8 m/s between them the rider only staggers; from 4 the skier goes down.
    assert.ok(!events.includes('fall'))
    const phases=[]
    for(const s of log)if(s.e&&s.e.phase!==phases.at(-1)?.name)phases.push({name:s.e.phase,t:s.t})
    assert.deepEqual(phases.map(p=>p.name),['grab','fall','slide','rest','up','turn',''],`${pose} at ${closing}`)
    const at=n=>phases.find(p=>p.name===n).t,span=(a,b)=>at(b)-at(a)
    // Still on their feet with the arms out for 0.3 to 0.5 s (0.3 s off a person, as for the player).
    assert.ok(span('grab','fall')>=.28&&span('grab','fall')<=.5,`grab ${span('grab','fall')}`)
    const grab=log.filter(s=>s.e?.phase==='grab')
    assert.ok(grab.at(-1).e.pose[0]>.7&&!grab.some(s=>s.e.down),'arms out, not down yet')
    assert.ok(abs(span('fall','slide')-crash.values.drop)<.02)
    // The slide slows every tick and ends at a stand.
    const slide=log.filter(s=>s.e?.phase==='slide')
    for(let k=1;k<slide.length;k++)assert.ok(slide[k].e.v<=slide[k-1].e.v+1e-9,`sliding faster at ${slide[k].t}`)
    assert.ok(slide[0].e.v>2&&slide.at(-1).e.v<.6)
    const from=log.find(s=>s.e?.phase==='grab').e,stop=log.find(s=>s.e?.phase==='rest')
    const slid=hypot(stop.e.x-from.x,stop.e.d-from.d)
    assert.ok(slid>2&&slid<30,`slid ${slid} m`)
    // Lying still: nothing moves, and nobody gets up before manners.lie[0].
    const rest=log.filter(s=>s.e?.phase==='rest')
    assert.ok(rest.every(s=>s.e.v===0&&s.e.down))
    assert.ok(span('rest','up')>=manners.lie[0]&&span('rest','up')<=manners.lie[0]+manners.lie[1]+.02)
    // Up unhurried: the player's own 3.6 s (2.2 on a board), then the look up the hill and round (1.2 s). Never Quick recovery.
    assert.ok(abs(span('up','turn')-(pose==='board'?crash.values.upBoard:crash.values.up))<.02,`up ${span('up','turn')}`)
    assert.ok(span('turn','')>=crash.values.turn-.01&&span('turn','')<crash.values.turn+1)
    const down=span('rest','')
    assert.ok(down>=4&&down<=10,`${pose}: ${down} s from stopping to moving`)
    // Drawn doing it: laid over and folded while down, sat up in the first half of the get-up, upright at the end.
    assert.ok(rest[0].e.pose[1]>.45&&(pose==='board'||abs(rest[0].e.lay)>.05))
    const up=log.filter(s=>s.e?.phase==='up')
    if(pose==='ski'){
      const sat=up[Math.floor(up.length*.4)].e
      assert.ok(sat.pose[1]>.8&&abs(sat.lay)>.5&&sat.pose[3]*sat.lay<-.3,'sat on the hip beside the skis, the body upright')
      const push=up[Math.floor(up.length*.72)].e
      assert.ok(push.pose[1]<.5&&push.pose[2]>.6,'pushing up over the feet')
    }
    assert.ok(up.at(-1).e.pose.every(v=>abs(v)<.02))
    // The skis stay on: no loose gear, so no walk.
    assert.ok(log.every(s=>!s.e||s.e.gear===undefined||s.e.gear===0))
    // No jump anywhere, the fall, the get-up and setting off again included: never more than a tick of travel.
    for(let k=1;k<log.length;k++){
      const a=log[k-1].e||log[k-1].q,b=log[k].e||log[k].q
      // (Out of sight at the bottom of their run and at the top of the next, as planned, is no jump.)
      if(!log[k-1].e&&!log[k].e&&!(a.show&&b.show))continue
      assert.ok(hypot(b.x-a.x,b.d-a.d)<.16,`${pose}: jumped ${hypot(b.x-a.x,b.d-a.d)} m at ${log[k].t}`)
      if(log[k-1].e&&log[k].e)assert.ok(abs(Math.atan2(sin(b.yaw-a.yaw),cos(b.yaw-a.yaw)))<.09,`${pose}: spun at ${log[k].t}`)
    }
    // Setting off: from a stand, and on their own line a little later (their plan at t - lag, plus what eases away).
    const off=log.filter(s=>s.e&&s.e.phase===''&&s.t>at(''))
    assert.ok(off[0].e.v<.3&&off[0].e.rate<.05)
    assert.ok(off.find(s=>s.t>at('')+3).e.v>2)
    for(const s of off.slice(0,600))assert.ok(abs(s.e.x-(s.q.x+s.e.off))<1e-6&&abs(s.e.d-(s.q.d+s.e.od))<1e-6)
    if(log.at(-1).t>100){
      // Back on their own clock in the end, and then they are the plan again, to the last digit.
      const last=log.at(-1)
      assert.ok(!last.e,'still off their plan after '+last.t+' s')
      if(last.q.show)assert.deepEqual(last.p,{x:last.q.x,d:last.q.d,s:last.q.s,i})
      else assert.ok(!last.p)
    }
  }
})

test('a bump under 4 m/s is a stumble: arms out, pushed aside, still on their feet',()=>{
  const {h,i,t0}=cruiser(),{log,events}=runInto(h,i,t0+2,2.5,8)
  assert.deepEqual(events,['person'])
  assert.ok(log.every(s=>!s.e||!s.e.down&&s.e.phase===''))
  assert.ok(max(...log.map(s=>s.e?s.e.pose[0]:0))>.8,'arms out')
  assert.ok(log.filter(s=>s.e&&s.e.pose[0]>0).at(-1).t<=manners.stumble+.05)
  for(let k=1;k<log.length;k++){const a=log[k-1].e||log[k-1].q,b=log[k].e||log[k].q;assert.ok(hypot(b.x-a.x,b.d-a.d)<.16)}
})

test('stepped by the run clock alone: the same ride twice, with other frame times and detail, is the same to the last digit; a new run starts clean',()=>{
  const ride=(level,frame,every)=>{
    const h=hill(5,1),{c,plan}=h
    h.lift.chairs.crowd.setDetail(level)
    const r=spawn(c,false),u=still(),out=[]
    let world=frame,target=-1
    for(let n=0;n<120*30&&!r.ended;n++){
      if(target<0||planned(h,target,r.time).d<r.d-5){
        target=-1
        let best=1e9
        plan.list.forEach((a,i)=>{if(a.type!=='cruise')return;const q=planned(h,i,r.time),gap=q.d-r.d;if(q.show&&gap>15&&gap<best){best=gap;target=i}})
      }
      const e=target>=0&&live(h,target),q=target>=0&&(e||planned(h,target,r.time))
      u.steer=q&&!r.crash?max(-1,min(1,Math.atan2(q.x-r.x,max(6,q.d-r.d))*3.2-r.yaw*1.1)):0
      u.jump=r.crash?.phase==='rest'&&r.crash.t>1
      tick(r,c,u,step,true,()=>{},{})
      if(n%every===0){world+=every/120*1.37;h.lift.update(world,r.d)}
      if(n%6===0)out.push([r.x,r.d,r.speed,r.yaw,r.crash?.phase||'',moved(c).map(e=>[e.i,e.x,e.d,e.yaw,e.roll,e.lag,e.phase,...e.pose])])
    }
    const met=out.some(o=>o[5].some(e=>e[6]!==''))
    // The start of the next run: the clock goes back, and everyone is on plan.
    heed(c,step,spawn(c,false))
    const clean=moved(c).every(e=>!e.lag&&!e.down&&!e.off)
    h.lift.dispose()
    return {json:JSON.stringify(out),met,clean}
  }
  const a=ride(2,5,2),b=ride(0,1234.5,5)
  assert.ok(a.met,'the ride knocked someone down')
  assert.equal(a.json,b.json)
  assert.ok(a.clean&&b.clean)
})

test('who is drawn is who is hit: a skier who moved over or fell is drawn where the rider meets them, lying down while they are down',()=>{
  const {h,i,t0}=cruiser(),{c}=h,crowd=h.lift.chairs.crowd
  crowd.setDetail(0)
  heed(c,t0+1,null)
  const q0=planned(h,i,t0+2),r=mover(q0.x,q0.d-8,0)
  let world=40,hit=null,seenDown=0,seenFall=0,frames=0
  for(let t=t0+2;t<t0+18;t+=step){
    const e0=live(h,i),p0=e0||planned(h,i,t)
    if(!hit){r.speed=(e0?e0.vd:1.14*p0.v)+6;r.x=p0.x;r.d+=r.speed*step}
    r.time=t;r.touch=hit?r.touch:-1
    const events=[]
    hitSolids(on(c,r),c,step,x=>events.push(x),()=>{})
    if(events.includes('person'))hit=t
    if(Math.round(t*120)%2)continue
    // A frame: the lift's crowd draws by the run clock of the last tick.
    world+=1/60;h.lift.update(world,r.d);frames++
    const e=live(h,i)
    const p=c.people(-1e9,1e9,t).find(p=>p.i===i)
    const drawn=crowd.near.find(q=>q.i===i)
    assert.ok(drawn,'drawn at '+t)
    if(!e){assert.ok(abs(drawn.x-p.x)<1e-6&&abs(drawn.d-p.d)<1e-6);continue}
    assert.ok(abs(drawn.x-e.x)<1e-9&&abs(drawn.d-e.d)<1e-9&&drawn.yaw===e.yaw)
    // What can be run into is the body where it is drawn: its middle, within its own reach of the feet.
    assert.ok(hypot(p.x-e.x,p.d-e.d)<=.9&&p.vx===e.vx&&p.vd===e.vd)
    if(e.down){
      seenDown++
      assert.ok(drawn.fall&&drawn.fall[1]>.3&&drawn.lift>=0&&p.down&&p.r>.3*p.s,'lying where they fell')
      assert.ok(hypot(p.x-e.x,p.d-e.d)>.05||e.a.pose==='board')
    }
    if(drawn.fall)seenFall++
  }
  assert.ok(hit&&seenDown>120&&seenFall>seenDown,`${hit} ${seenDown} ${seenFall}`)
  // Once the ticks stop (the finish, a pause) someone down stays where they lie on the frames that follow.
  const e=live(h,i)
  if(!e?.f){const p=planned(h,i,t0+18);heed(c,t0+18,mover(p.x,p.d-1,0));knock(c,i,r,0,-1,6)}
  for(let t=t0+18;t<t0+20;t+=step)heed(c,t,null)
  const f=live(h,i),x=f.x,d=f.d
  assert.ok(f.down)
  for(let k=0;k<60;k++){world+=1/60;h.lift.update(world,f.d)}
  const lain=crowd.near.find(q=>q.i===i)
  assert.ok(lain.x===x&&lain.d===d&&lain.fall)
})

test('every skier\'s tracks stay in the snow: two thin lines behind skis, one behind a board, kept for the whole of a three-minute ride',()=>{
  const c=makeCourse(2,4,{},'free'),root=new T.Group(),crowd=new Crowd(root,c),tr=crowd.trails,plan=crowd.plan
  // (A device that was slow for a moment gets its full ring back, as long as it has not gone round.)
  crowd.setDetail(0);crowd.setDetail(2)
  assert.equal(tr.cap,trail.cap[2])
  assert.ok(tr instanceof Trails)
  // One mesh for everyone's lines, with a hard cap.
  assert.equal(root.children[0].children.filter(m=>m.isMesh&&!m.isInstancedMesh).length,1)
  assert.equal(tr.pos.count,trail.cap[2]*4)
  assert.equal(tr.mesh.geometry.index.count,trail.cap[2]*6)
  const d0=c.length*.45,paths=new Map()
  let first=null
  const frame=t=>{
    crowd.update(t,d0)
    for(const q of crowd.near)if(q.i!=null&&plan.list[q.i].type==='cruise'){
      let p=paths.get(q.i);if(!p)paths.set(q.i,p=[])
      p.push([q.x,q.d])
    }
  }
  for(let t=onHill;t<onHill+8;t+=1/30)frame(t)
  assert.ok(tr.count>40,'lines laid in 8 s: '+tr.count)
  // What goes to the GPU is every piece written since it last took any, however many updates passed without a picture.
  assert.deepEqual(tr.pos.updateRanges,[{start:0,count:tr.count*12}])
  const sent=tr.count
  tr.pos.updateRanges.length=0;tr.pos.onUploadCallback()
  for(let t=onHill+8;tr.count<sent+12;t+=1/30)frame(t)
  assert.deepEqual(tr.pos.updateRanges,[{start:sent*12,count:(tr.count-sent)*12}])
  // Only skiers on the piste leave them: nobody in the queue, standing or walking.
  for(const i of tr.by.keys())assert.equal(plan.list[i].type,'cruise')
  // Each piece lies along the path its skier was drawn on: skis 12 cm either side of it, a board on it.
  const quad=k=>{const p=tr.pos.array;return [0,1,2,3].map(e=>[p[k*12+e*3],p[k*12+e*3+1],-p[k*12+e*3+2]])}
  const near=(x,d)=>{let best=1e9;for(const p of paths.values())for(let k=1;k<p.length;k++){
    const [ax,ad]=p[k-1],[bx,bd]=p[k],L=hypot(bx-ax,bd-ad)||1,u=max(0,min(1,((x-ax)*(bx-ax)+(d-ad)*(bd-ad))/L/L))
    best=min(best,hypot(x-ax-(bx-ax)*u,d-ad-(bd-ad)*u))
  }return best}
  for(let k=0;k<tr.count;k++){
    const q=quad(k)
    for(const [x,y,d] of q){
      assert.ok(near(x,d)<trail.gap+trail.ski/2+.03,`a mark ${near(x,d)} m from anyone's path`)
      // On the snow as it is drawn (flat between the mesh's rows and columns), which is never far from the snow as ridden.
      assert.ok(abs(y-snowAt(c,x,d)-trail.lift)<1e-4,'on the snow')
      assert.ok(abs(snowAt(c,x,d)-c.heightAt(x,d))<.08,`drawn ${snowAt(c,x,d)-c.heightAt(x,d)} m off the ridden snow`)
    }
    const wide=hypot(q[1][0]-q[0][0],q[1][2]-q[0][2]),long=hypot(q[2][0]-q[0][0],q[2][2]-q[0][2])
    assert.ok(abs(wide-trail.ski)<.005||abs(wide-trail.ski*.62)<.005||abs(wide-trail.board)<.01,'a ski line (a child\'s is thinner) or a board line: '+wide)
    // (As long as trail.step on the straight, cut shorter where the line bends, never under trail.turn.)
    assert.ok(long>=trail.turn*.9&&long<3.1,'a piece '+long+' m long')
  }
  // (At a corner of the drawn mesh the two are the same.)
  for(const [j,i] of [[300,3],[511,-17],[40,0]]){const d=j*90/102-28,x=c.center(d)+c.half(d)*i/22;assert.ok(abs(snowAt(c,x,d)-c.heightAt(x,d))<1e-9)}
  first=Array.from(tr.pos.array.slice(0,48))
  // Three minutes on: everything laid in the first seconds is still there, untouched.
  for(let t=onHill+9;t<onHill+180;t+=1/30)frame(t)
  assert.ok(tr.count<tr.cap,`the ring is not full after three minutes: ${tr.count} of ${tr.cap}`)
  assert.deepEqual(Array.from(tr.pos.array.slice(0,48)),first)
  assert.ok(tr.length>3000,`${tr.length} m of skiers' line laid and kept`)
  assert.equal(tr.mesh.geometry.drawRange.count,tr.count*6)
  // The clock jumps (a new run): nobody's line is dragged across the hill.
  const before=tr.count
  crowd.update(onHill+900,d0);crowd.update(onHill+900+1/30,d0)
  for(let k=before;k<tr.count;k++){const q=quad(k);assert.ok(hypot(q[2][0]-q[0][0],q[2][2]-q[0][2])<3.1)}
  // A full ring writes over its oldest pieces and never grows; the weakest devices keep less.
  crowd.setDetail(0)
  assert.equal(tr.cap,trail.cap[0])
  for(let t=onHill+1000;t<onHill+1060;t+=1/30)frame(t)
  assert.ok(tr.count<=trail.cap[0]&&tr.next<trail.cap[0])
  // Once it has gone round it stays the size it is (one boarder's line, 9 km of it).
  for(let k=0;k<6000;k++)tr.lay(9999,c.center(300),300+1.5*k%600,1,1,2000+k)
  assert.equal(tr.count,trail.cap[0])
  crowd.setDetail(2)
  assert.equal(tr.cap,trail.cap[0])
  assert.equal(tr.pos.count,trail.cap[2]*4)
})

test('a fall leaves its mark too: the skis\' lines to where they went down, then the smear of the slide',()=>{
  const {h,i,t0}=cruiser(),{c}=h,crowd=h.lift.chairs.crowd,tr=crowd.trails
  heed(c,t0,null)
  let world=90,marks=new Set(),n0=0,slid=0
  const r=mover(0,0,0)
  for(let t=t0+1,n=0;t<t0+9;t+=step,n++){
    const p=live(h,i)||planned(h,i,t)
    // Level with them and just behind for a moment, then a knock from behind.
    r.x=p.x;r.d=p.d-1;r.time=t
    heed(c,t,n<240||n>=242?null:r)
    if(n===241){assert.ok(knock(c,i,r,0,-1,6));n0=tr.count}
    if(n%2===0){
      world+=1/60;h.lift.update(world,p.d)
      const q=crowd.near.find(q=>q.i===i)
      if(q){marks.add(q.mark);if(q.mark===2)slid++}
    }
  }
  assert.deepEqual([...marks].sort(),[0,2],'ski lines, then the scrapes of the slide, then ski lines again')
  assert.ok(slid>20&&tr.by.get(i)&&tr.count>n0)
})

test('the crowd figure can lie down: batch() carries `fall`, person() without it stands as before',()=>{
  for(const kind of [0,1,2,3]){
    const m=batch(new T.Group(),kind,false,4,['#ffffff'])
    const fall=m.geometry.attributes.fall
    assert.ok(fall&&fall.itemSize===4&&fall.count===4)
    const mat=new T.Matrix4()
    person(m,mat,[0,0,0,15],1,.5,.1,0,[.3,.7,-.75,.2])
    person(m,mat,[0,0,0,15],1,.5,.1,0)
    assert.deepEqual(Array.from(fall.array.slice(0,8)).map(v=>+v.toFixed(3)),[.3,.7,-.75,.2,0,0,0,0])
    assert.equal(m.count,2)
    // Same figure, same budget: lying down is the vertex shader's work.
    assert.ok(m.geometry.index.count<1200)
  }
  // Every station of a fall is a full row [arms, sit, lean, bend, roll], within what the figure can do.
  for(const [kind,k] of Object.entries(lying))for(const [name,row] of Object.entries(k)){
    assert.equal(row.length,5,`${kind}.${name}`)
    assert.ok(row[0]>=0&&row[0]<=1&&row[1]>=0&&row[1]<=1&&abs(row[2])<1.3&&abs(row[3])<1&&abs(row[4])<1.5,`${kind}.${name}`)
  }
  assert.ok(caps.every(c=>c.length===3))
})

// ---- round 2: what two reviewers found ----

// Skier i knocked sideways at w m/s toward the side of the piste they ski on (as an overtake on the inside that clips them), then left alone.
function shove(h,i,t0,w,watch=26){
  const {c}=h
  heed(c,t0-3,null)
  const q=planned(h,i,t0),side=sign(q.x-c.center(q.d))||1,r=mover(q.x-side*.5,q.d,0)
  r.time=t0
  heed(c,t0,on(c,r))
  assert.ok(knock(c,i,r,-side,0,w))
  const log=[]
  for(let t=t0+step;t<t0+watch;t+=step){
    heed(c,t,null)
    const e=live(h,i)
    if(!e)break
    log.push({t:t-t0,phase:e.phase,f:!!e.f,x:e.x,d:e.d,out:(e.x-c.center(e.d))*side,half:c.half(e.d),v:hypot(e.vx,e.vd),vx:e.vx,off:e.off,roll:e.roll,speed:e.f?e.f.speed:0,gone:e.gone})
  }
  return {log,side}
}
test('knocked to the side of the piste they stop short of its edge and stand up where they lie: no step as they get to their feet, and no speed that is not theirs',()=>{
  assert.equal(manners.clear,1)
  let ends=0,slowed=0
  for(const pose of ['ski','board'])for(const w of [5,7.5,11]){
    const {h,i,t0}=cruiser(pose),{log}=shove(h,i,t0+2,w)
    const up=log.findIndex((s,k)=>k&&!s.f&&log[k-1].f)
    assert.ok(up>0,`${pose} ${w}: got up`)
    for(let k=1;k<log.length;k++){
      const a=log[k-1],b=log[k]
      // Never more than a tick of travel, lying, getting up or setting off (the old fault: 0.3 to 1.15 m sideways in the tick they were up).
      assert.ok(hypot(b.x-a.x,b.d-a.d)<.16,`${pose} ${w}: stepped ${hypot(b.x-a.x,b.d-a.d)} m at ${b.t} (${a.phase}>${b.phase})`)
      // What solids.js meets them by is what they really moved at.
      assert.ok(b.v<=manners.most+1e-9&&abs(b.v-hypot(b.x-a.x,b.d-a.d)/step)<1e-6,`${pose} ${w}: said to move at ${b.v}`)
    }
    // On their feet again they stand still: the tick before, that tick and the ten after.
    for(let k=up-1;k<up+10;k++)assert.ok(log[k].v<.5,`${pose} ${w}: ${log[k].v} m/s as they stood up`)
    // Never nearer the edge than anyone on their feet is moved to (the poles stand inside it).
    const far=max(...log.map(s=>s.out-(s.half-manners.clear)))
    assert.ok(far<=1e-6,`${pose} ${w}: ${far} m past the line`)
    // The soft snow at the side takes the sideways speed off them before they reach it: they are not stopped dead at a wall.
    const slide=log.filter(s=>s.phase==='slide'),reach=slide.find(s=>s.out>s.half-manners.clear-.02)
    if(reach){ends++;assert.ok(abs(reach.vx)<.6,`${pose} ${w}: ${reach.vx} m/s sideways at the edge`)}
    if(slide.some((s,k)=>k&&s.out>s.half-manners.clear-manners.berm&&s.speed<slide[k-1].speed-.02))slowed++
  }
  assert.ok(ends>=2&&slowed>=2,`some slid out to the side: ${ends} ${slowed}`)
})

test('a rider stood beside a skier who is getting up is not thrown: the skier has no speed in the tick they are up',()=>{
  const {h,i,t0}=cruiser(),{c}=h,{log,side}=shove(h,i,t0+2,5,12),at=log.findIndex((s,k)=>k&&!s.f&&log[k-1].f)
  assert.ok(at>0)
  // The same again with the real rider braked half a metre inside where they come to stand.
  heed(c,t0-3,null)
  const q=planned(h,i,t0+2),r=spawn(c,false),u=still(),end=log[at]
  u.brake=true
  r.x=q.x-side*.5;r.d=q.d;r.y=c.heightAt(r.x,r.d);r.speed=0;r.time=t0+2
  heed(c,t0+2,r)
  knock(c,i,r,-side,0,5)
  r.x=c.center(r.d)
  const events=[]
  let most=0
  for(let n=0;n<120*14;n++){
    if(n===120*6){r.x=end.x-side*1.2;r.d=end.d;r.y=c.heightAt(r.x,r.d);r.speed=0;r.yaw=0}
    tick(r,c,u,step,true,x=>events.push(x),{})
    most=max(most,r.speed)
  }
  assert.ok(!events.includes('fall')&&!events.includes('skioff')&&!events.includes('net'),events.join(' '))
  assert.ok(most<3,`the rider reached ${most} m/s`)
})

test('a frame that comes between two ticks draws a skier who holds a line as the tick left them, a little further on: no flicker on a fast screen',()=>{
  for(const fps of [60,144,240]){
    const {h,i,t0}=cruiser(),{c}=h,crowd=h.lift.chairs.crowd
    heed(c,t0+1,null)
    const q0=planned(h,i,t0+2),r=mover(0,q0.d-30,0),tau=30/8,qm=planned(h,i,t0+2+tau),off=qm.x-qm.sway-c.center(qm.d)+.8
    let world=40+fps,acc=0,prev=null,roll=0,yaw=0,pos=0,held=0,between=0
    for(let t=t0+2;t<t0+9;t+=step){
      const q=planned(h,i,t)
      r.speed=1.14*q.v+8;r.d+=r.speed*step;r.x=c.center(r.d)+off;r.yaw=c.direction(r.d);r.time=t;r.touch=-1
      hitSolids(on(c,r),c,step,()=>{},()=>{})
      acc+=fps/120
      for(let ticked=true;acc>=1;ticked=false){
        acc-=1;world+=1/fps
        h.lift.update(world,r.d)
        const e=live(h,i),d=crowd.near.find(q=>q.i===i)
        if(e?.hold&&d){
          held++
          if(!ticked){
            between++
            // On from the tick by what they are doing, not back on their plan's turn.
            assert.ok(hypot(d.x-e.x,d.d-e.d)<.2&&abs(d.roll-e.roll)<.02,`${fps} Hz: drawn ${hypot(d.x-e.x,d.d-e.d)} m and ${d.roll-e.roll} rad from the tick`)
          }
          if(prev){
            roll=max(roll,abs(d.roll-prev.roll));yaw=max(yaw,abs(Math.atan2(sin(d.yaw-prev.yaw),cos(d.yaw-prev.yaw))));pos=max(pos,hypot(d.x-prev.x,d.d-prev.d))
          }
          prev={roll:d.roll,yaw:d.yaw,x:d.x,d:d.d}
        }else prev=null
      }
    }
    assert.ok(held>60&&(fps===60||between>20),`${fps} Hz: ${held} frames holding, ${between} between ticks`)
    // (At 60 Hz a frame is two ticks: 0.13 rad of lean and 0.13 m at the most. The old fault was 0.56 rad and 0.76 rad of heading at 144 Hz.)
    assert.ok(roll<.14&&yaw<.06&&pos<.2,`${fps} Hz: ${roll} rad of lean, ${yaw} rad of heading, ${pos} m between two frames`)
  }
})

// A rider 30 m above skier i, closing at 8 m/s, whose place across the piste (m from the middle of the skier's turns) is
// path(s) at s seconds: steered across the hill, so not a straight line. Returns what the skier did, tick by tick.
function weave(h,i,t0,path){
  const {c}=h
  heed(c,t0-3,null)
  const q0=planned(h,i,t0),r=mover(0,q0.d-30,0),log=[]
  let px=null
  for(let t=t0;t<t0+5;t+=step){
    const q=planned(h,i,t),e0=live(h,i),qd=e0?e0.d:q.d
    r.speed=1.14*q.v+8;r.d+=r.speed*step
    // (Measured where the rider is, against the middle of the skier's turns brought up the piste to there.)
    const mean=q.x-q.sway-c.center(q.d),x=c.center(r.d)+mean+path(t-t0)
    r.yaw=px==null?c.direction(r.d):Math.atan2(x-px,r.speed*step);px=x
    r.x=x;r.time=t;r.touch=-1;r.wobble=0
    const events=[]
    hitSolids(on(c,r),c,step,n=>events.push(n),()=>{})
    const e=live(h,i)
    if(qd<r.d-1)break
    // Where the rider is from the skier, across the piste: + is the skier's + side.
    const sx=(e?e.x:q.x)-c.center(e?e.d:q.d),rx=r.x-c.center(r.d)
    log.push({t:t-t0,hold:!!e?.hold,goal:e?e.goal:0,from:e?e.from:0,y:e?e.y:0,vy:e?e.vy:0,side:e?e.side:0,rider:rx-sx,touched:events.includes('person'),gap:(e?e.d:q.d)-r.d})
  }
  return log
}
test('never toward the rider: a skier gives way only from a rider who is clearly to one side, holds for one crossing behind, and eases back if the rider comes past on the side they chose',()=>{
  const {h,i,t0}=cruiser(),at=t0+2
  // (How far over they went from where they were as they began to hold.)
  const moved=log=>{const s=log.filter(s=>s.hold);return s.length?s.at(-1).y-s[0].y:0}
  // Clearly to one side of where the skier is and staying there, either side: they ease away from it.
  let gave=0
  for(const start of [at,at+1.1])for(const line of [-2.8,-2.2,-1.6,-1,-.4,.4,1,1.6,2.2,2.8]){
    const log=weave(h,i,start,()=>line),m=moved(log),first=log.find(s=>s.hold)
    assert.ok(!log.some(s=>s.touched))
    if(!first||abs(first.rider)<.5)continue
    // (Already manners.keep clear, there is nothing to do but hold.)
    if(abs(first.rider)>manners.keep-.3){assert.ok(m*sign(first.rider)<abs(first.vy)/manners.firm+.05,`already clear, they went ${m} with ${first.vy} m/s of swing`);continue}
    gave++
    assert.ok(m*sign(first.rider)<-.25,`rider ${first.rider} m to the side as they began: they moved ${m}`)
    // Never nearer the rider than when they began, but for the swing of their own turn they had still to check.
    const room=first.vy*first.vy/(2*manners.check)+.1
    for(const s of log)if(s.hold&&s.gap>0)assert.ok(abs(s.rider)>=abs(first.rider)-room,`nearer the rider at ${s.t}: ${s.rider} from ${first.rider}`)
  }
  assert.ok(gave>=5,'tried '+gave)
  // Coming across behind them from 7 m out on one side to 5 m out on the other (the fault: they chose a side from
  // the first second of that heading, moved the full 1.4 m toward where the rider was, and met them there). Now the
  // line they hold is never moved toward the side the rider is on, whatever the rider's heading says.
  for(const start of [at,at+.7,at+1.4])for(const side of [-1,1]){
    const log=weave(h,i,start,s=>side*(7-4*s)),held=log.filter(s=>s.hold)
    assert.ok(held.length>120,'they hold a line')
    assert.ok(!log.some(s=>s.touched))
    for(const s of held)if(abs(s.rider)>.8&&s.gap>1){
      const toward=(s.goal-s.from)*sign(s.rider)
      assert.ok(toward<=.02,`crossing from ${side}: their line is ${toward} m toward the rider, who is ${s.rider} m off, at ${s.t}`)
    }
  }
  // Dead behind, then out to pass on the very side the skier began to ease to: they stop and ease back the other way,
  // and are never nearer the rider's side than where they stopped.
  const first=weave(h,i,at,()=>0),chose=sign(first.filter(s=>s.hold).at(-1).goal-first.find(s=>s.hold).from)
  assert.ok(chose!==0,'dead behind and going straight, they pick a side')
  const log=weave(h,i,at,s=>s<.8?0:chose*min(2.6,(s-.8)*2.6)),held=log.filter(s=>s.hold)
  let turned=null,most=-1e9
  for(const s of held){
    most=max(most,(s.y-held[0].from)*chose)
    if(turned==null&&s.side===-chose)turned=s
  }
  assert.ok(turned&&turned.gap>6,'they turn back in time: '+JSON.stringify(turned))
  const end=held.at(-1)
  assert.ok((end.y-held[0].from)*chose<most-.3&&(end.goal-end.from)*chose<0,`eased back: ${(end.y-held[0].from)*chose} from ${most}`)
  assert.ok(!log.some(s=>s.touched))
  // And through all of it, gently: the sideways speed they gather is never more than manners.over.
  for(const s of held.slice(60))assert.ok(abs(s.vy)<=manners.over+.05,`${s.vy} m/s sideways`)
})

test('the caps on how hard they move over are what holds them: starting from every part of their own turn, the push is 2.5 m/s2 exactly and the check 5',()=>{
  const {h,i,t0}=cruiser()
  let push=0,check=0,gather=0
  // (Every 0.3 s through a turn and more: swinging toward the rider, away, and at the still point between.)
  for(let k=0;k<14;k++)for(const miss of [.4,-.4]){
    const o=overtake(h,i,t0+1+.3*k,miss,8)
    push=max(push,o.shove);check=max(check,o.push);gather=max(gather,o.sideways-max(manners.over,o.swing))
    assert.ok(o.shove<=manners.push+1e-9&&o.push<=manners.check+1e-9&&o.accel<=manners.check+.05,`${k} ${miss}: ${o.shove} ${o.push} ${o.accel}`)
    assert.deepEqual(o.events,[])
  }
  // Both were asked for more than they gave: without the caps these would be 7.5 and over 12.
  assert.ok(abs(push-manners.push)<1e-9,`hardest push ${push}`)
  assert.ok(abs(check-manners.check)<1e-9,`hardest check ${check}`)
  assert.ok(gather<=.05)
})

test('a rider who is standing, or going slowly, and is run into from above is staggered, not knocked down: it is the skier who goes over',()=>{
  const run=(person,r)=>{
    const knocks=[],events=[]
    const c={solids:[],center:()=>0,half:()=>10,direction:()=>0,heightAt:()=>0,people:()=>[person],knock:(i,r,nx,nd,w)=>{knocks.push(w);return true}}
    let fell=null
    hitSolids(r,c,1/120,e=>events.push(e),(r,side,emit,how)=>{fell=how})
    return {r,knocks,events,fell}
  }
  // Stood still with a skier coming down onto them at 11 m/s (the rider 0.55 m below them).
  const a=run({x:0,d:20,s:1,i:1,vx:0,vd:11},mover(0,20.55,0))
  assert.equal(a.fell,null)
  assert.deepEqual(a.events,['person'])
  assert.ok(abs(a.knocks[0]-11)<1e-9&&a.knocks[0]>manners.down,'the skier is told, and goes down')
  assert.ok(a.r.wobble>.7&&a.r.speed===0)
  // Creeping down at 3 m/s, the same.
  assert.equal(run({x:0,d:20,s:1,i:1,vx:0,vd:13},mover(0,20.55,3)).fell,null)
  // Riding into one who is coming up at them (each doing half of it), and into one stood still: the rider falls as before.
  assert.equal(run({x:0,d:20,s:1,i:1,vx:0,vd:-5},mover(0,19.45,5)).fell.kind,'person')
  assert.equal(run({x:0,d:20,s:1,i:1,vx:0,vd:0},mover(0,19.45,9)).fell.kind,'person')
  // Mostly the other's doing (the rider's own share under half): staggered.
  assert.equal(run({x:0,d:20,s:1,i:1,vx:0,vd:-7},mover(0,19.45,3)).fell,null)
})

test('the run clock going on with no tick (the rescue job loads its sled for 1.9 s) is stepped through: someone lying there goes on getting up; a longer gap is a new run',()=>{
  assert.ok(manners.skip>1.9&&manners.skip<5)
  const {h,i,t0}=cruiser(),{c}=h
  const down=()=>{
    const {hit}=runInto(h,i,t0+2,6,5)
    return {t:hit.t+5,e:live(h,i)}
  }
  const a=down()
  assert.equal(a.e.phase,'rest')
  const x=a.e.x,d=a.e.d,lag=a.e.lag
  heed(c,a.t+1.9,null)
  const e=live(h,i)
  assert.ok(e&&e===a.e&&e.f,'still there, still down')
  assert.ok(abs(e.lag-lag-1.9)<.02&&e.x===x&&e.d===d,`their clock went on ${e.lag-lag} s`)
  assert.equal(e.phase,'up')
  // (Tick by tick they would be at the same point of getting up.)
  const b=down()
  for(let t=b.t+step;t<b.t+1.9+1e-9;t+=step)heed(c,t,null)
  assert.ok(abs(live(h,i).f.crash.t-e.f.crash.t)<.02&&live(h,i).phase==='up')
  heed(c,b.t+1.9+manners.skip+.1,null)
  assert.equal(moved(c).length,0)
})

// The ski school on a green run, all six of them in the middle of their ride for 25 s from t0: {h, school, t0}.
function snake(m=0,route=4){
  const h=hill(m,route),{c,plan}=h,school=plan.list.map((a,i)=>a.lag!=null?i:-1).filter(i=>i>=0)
  assert.equal(school.length,6)
  for(let t0=5;t0<400;t0++){
    let ok=true
    for(let s=t0;s<t0+25&&ok;s++)for(const i of school){const q=planned(h,i,s);ok&&=q.show&&q.k<.001&&q.d>100&&q.d<c.length-150}
    if(ok)return {h,school,t0}
  }
  assert.fail('no school to try this on')
}
// Skier i knocked from straight above at w m/s; then the hill is left to itself for `watch` s. What became of everyone.
function pileUp(h,i,t0,w,watch,others){
  const {c}=h
  heed(c,t0-3,null)
  const q=planned(h,i,t0),r=on(c,mover(q.x,q.d-1,0))
  r.time=t0
  heed(c,t0,r)
  assert.ok(knock(c,i,r,0,-1,w))
  const fell=new Set(),stumbled=new Set(),round=new Set()
  let least=9,inside=0,steps=0
  const was=new Map()
  for(let t=t0+step;t<t0+watch;t+=step){
    heed(c,t,null)
    const b=live(h,i)
    for(const e of moved(c)){
      if(e.f)fell.add(e.i)
      if(e.stun>0)stumbled.add(e.i)
      if(e.hold&&e.who===b?.as)round.add(e.i)
      const p=was.get(e.i)
      if(p&&hypot(e.x-p[0],e.d-p[1])>.16)steps++
      was.set(e.i,[e.x,e.d])
    }
    for(const k of was.keys())if(!live(h,k))was.delete(k)
    if(b?.f&&b.down)for(const j of others){
      const e=live(h,j),p=e||planned(h,j,t)
      if(j===i||e?.f)continue
      const far=hypot(p.x-b.bx,p.d-b.bd)
      least=min(least,far)
      if(far<b.r+.3*p.s-.03)inside++
    }
  }
  return {fell,stumbled,round,least,inside,steps}
}
test('the others can see someone lying in the snow: the ski school goes round its instructor, nobody skis through them',()=>{
  const {h,school,t0}=snake(),o=pileUp(h,school[0],t0,6,25,school)
  assert.deepEqual([...o.fell],[school[0]],'only the one who was hit is down')
  for(const i of school.slice(1))assert.ok(o.round.has(i),`pupil ${i} held a line for the one lying there`)
  // Bodies touch at 0.8 m from the middle of one lying down: they pass with a ski length to spare.
  assert.ok(o.least>1.4,`nearest ${o.least} m`)
  assert.equal(o.inside,0)
  assert.equal(o.steps,0)
  // The fault this mends, on the same ride with nobody looking: the plan takes them straight over the spot.
  heed(h.c,t0-3,null)
})

test('a body still sliding is solid to the others: it takes the next one down or makes them stumble, gives up its speed to them, and never lies inside anyone',()=>{
  let fell=0,stumbled=0
  for(const [m,route] of [[0,0],[0,4],[2,4]]){
    const {h,school,t0}=snake(m,route),last=school.at(-1)
    // The last pupil hit hard from behind slides into the line ahead.
    const o=pileUp(h,last,t0,12,25,school)
    assert.ok(o.fell.has(last))
    assert.equal(o.inside,0,`${m}/${route}: lying inside someone`)
    assert.equal(o.steps,0,`${m}/${route}: someone stepped`)
    if(o.fell.size>1)fell++
    if(o.stumbled.size)stumbled++
    // (Whoever went down with them gets up by the same rules: nobody is left lying.)
    for(let t=t0+25;t<t0+40;t+=step)heed(h.c,t,null)
    assert.ok(!moved(h.c).some(e=>e.f))
  }
  assert.ok(fell>=1&&fell+stumbled>=2,`${fell} went down with them, ${stumbled} stumbled`)
})

test('late at the bottom of their run a skier goes out of sight there like anyone, comes out at the top as late, and is the plan again once caught up: no stepping back up the hill',()=>{
  const h=hill(0,0),{c,plan}=h,span=c.length-42
  // Someone grown about 90 m short of the bottom of their run.
  let pick=null
  for(let t=5;t<300&&!pick;t+=.5)for(let i=0;i<plan.list.length&&!pick;i++){
    const a=plan.list[i]
    if(a.type!=='cruise'||a.scale!==1||a.lag!=null)continue
    const q=planned(h,i,t),left=span-(q.d-24)
    if(q.show&&q.k<.001&&left>60&&left<90&&planned(h,i,t+2).k<.01)pick={i,t}
  }
  assert.ok(pick)
  const {i,t:t0}=pick
  heed(c,t0-3,null)
  const q=planned(h,i,t0),r=on(c,mover(q.x,q.d-1,0))
  r.time=t0
  heed(c,t0,r)
  knock(c,i,r,0,-1,7)
  const seen=[]
  let prev=null,back=0,hidden=0,drawnHidden=0,world=77
  for(let t=t0+step,n=0;t<t0+130;t+=step,n++){
    heed(c,t,null)
    const e=live(h,i),there=c.people(-1e9,1e9,t).find(p=>p.i===i)
    const st=!e?'plan':e.f?'down':e.gone?'gone':e.lag?'late':'near'
    if(st!==seen.at(-1))seen.push(st)
    if(e?.gone){
      hidden++
      assert.ok(!there,'out of sight is out of reach')
      if(n%2===0){world+=1/60;h.lift.update(world,c.length-60);if(h.lift.chairs.crowd.near.some(q=>q.i===i))drawnHidden++}
    }
    // Shown, they only ever go down the hill a tick at a time (out of sight at the bottom to the top is the one way round).
    const at=e&&!e.gone?e:!e&&planned(h,i,t).show?planned(h,i,t):null
    if(at&&prev){
      const dd=at.d-prev.d
      if(dd<-.05&&dd>-span+100)back++
      assert.ok(abs(dd)<.16||dd<-span+100,`stepped ${dd} m along the hill at ${t-t0} (${st})`)
    }
    prev=at&&{d:at.d}
    if(e&&!e.gone&&!e.f)assert.ok(hypot(e.vx,e.vd)<=manners.most+1e-9)
  }
  assert.deepEqual(seen,['down','late','gone','late','plan'])
  assert.ok(hidden>60&&drawnHidden===0&&back===0,`${hidden} ${drawnHidden} ${back}`)
})

test('someone who comes to rest at the bottom of their run, or past it, stands there while the rider can see them, and is their plan again once the rider is far away',()=>{
  const h=hill(0,0),{c,plan}=h,span=c.length-42
  let stood=0,pastIt=0
  for(let t0=5;t0<300&&stood<4;t0+=.5)for(let i=0;i<plan.list.length&&stood<4;i++){
    const a=plan.list[i]
    if(a.type!=='cruise'||a.scale!==1||a.lag!=null)continue
    const q=planned(h,i,t0),left=span-(q.d-24)
    // Going well with 20 to 30 m of their run left, knocked on down the hill: they slide to the end of it.
    if(!(q.show&&left>20&&left<30&&q.k<.2))continue
    heed(c,t0-3,null)
    const r=on(c,mover(q.x,q.d-1,0))
    r.time=t0
    heed(c,t0,r)
    knock(c,i,r,0,-1,8)
    // The rider waits 40 m above where they lie.
    let t=t0+step,rest=null
    for(;t<t0+14;t+=step){
      r.time=t;heed(c,t,r)
      const e=live(h,i)
      if(e?.f&&e.phase==='rest'&&!rest){rest={x:e.x,d:e.d};r.x=c.center(e.d-40);r.d=e.d-40;on(c,r)}
    }
    const up=live(h,i)
    assert.ok(rest&&up&&!up.f)
    // (One who stopped short of the last 8 m, where nobody is in sight, skis on: not this test.)
    if(rest.d<24+span-8){t0+=30;continue}
    stood++
    if(rest.d>24+span-.5)pastIt++
    assert.ok(up.stay,`stood where they got up, at ${rest.d} of ${c.length}`)
    for(;t<t0+40;t+=step){r.time=t;heed(c,t,r)}
    const e=live(h,i)
    assert.ok(e?.stay&&e.x===rest.x&&e.d===rest.d&&e.vx===0&&e.vd===0&&!e.down)
    const there=c.people(-1e9,1e9,t-step).find(p=>p.i===i)
    assert.ok(there&&there.x===rest.x&&there.vx===0&&there.vd===0,'and can be run into, standing')
    h.lift.update(900+t0,r.d)
    const drawn=h.lift.chairs.crowd.near.find(q=>q.i===i)
    assert.ok(drawn&&drawn.x===rest.x&&drawn.d===rest.d&&!drawn.fall,'drawn standing there')
    // The rider is now a long way up the hill: nobody can see the spot, or where the plan has them.
    const far=on(c,mover(c.center(60),60,0))
    assert.ok(rest.d-60>manners.sight)
    for(;live(h,i)&&t<t0+200;t+=step){far.time=t;heed(c,t,far)}
    assert.ok(!live(h,i),'forgotten once out of sight')
    t0+=30
  }
  assert.ok(stood>=3&&pastIt>=1,`${stood} stood at the bottom, ${pastIt} past the end of their run`)
})

test('hit while leaning into a turn, the lean goes over the first moments of the fall: nothing snaps upright',()=>{
  let leant=0
  for(const dt of [0,.4,.8,1.2,1.6,2]){
    const {h,i,t0}=cruiser(),{c}=h,crowd=h.lift.chairs.crowd
    heed(c,t0-3,null)
    const at=t0+2+dt,q=planned(h,i,at),r=on(c,mover(q.x,q.d-1,0))
    r.time=at
    heed(c,at-step,r);heed(c,at,r)
    const before=live(h,i).roll
    knock(c,i,r,0,-1,6)
    if(abs(before)>.15)leant++
    let prev=before,world=300+dt,edge=null
    for(let t=at+step,n=0;t<at+1.2;t+=step,n++){
      heed(c,t,null)
      const e=live(h,i)
      assert.ok(abs(e.roll-prev)<.035,`lean went ${e.roll-prev} rad in a tick at ${t-at} (it was ${before})`)
      prev=e.roll
      if(n===1){
        // Drawn with it too: the figure's own edge angle is what is left of the lean, not nothing.
        world+=1/60;h.lift.update(world,e.d)
        edge=crowd.near.find(q=>q.i===i)
        assert.ok(edge.fall&&abs(edge.edge-e.lean)<1e-9&&abs(e.lean-before)<.15*abs(before)+.01)
      }
    }
    assert.ok(abs(live(h,i).lean)<.01)
  }
  assert.ok(leant>=2,'some were leaning when hit: '+leant)
})

test('the lines are soft-edged ribbons drawn in one pass, cut short where they bend and on a mogul field',()=>{
  const c=makeCourse(0,0,{},'free'),root=new T.Group(),crowd=new Crowd(root,c),tr=crowd.trails,mat=tr.mesh.material
  crowd.setDetail(2)
  // One side, one pass (a transparent two-sided mesh is drawn twice): every piece is laid facing up.
  assert.equal(mat.side,T.FrontSide)
  assert.ok(mat.transparent&&mat.map&&mat.map.image.width===trail.soft.length&&!mat.depthWrite)
  assert.ok(trail.soft[0]===0&&trail.soft.at(-1)===0&&max(...trail.soft)===1,'solid in the middle, nothing at the edges')
  assert.equal(tr.mesh.geometry.attributes.uv.count,tr.pos.count)
  const paths=new Map(),lay=tr.lay.bind(tr)
  tr.lay=(i,x,d,s,kind,t)=>{const n=tr.count;lay(i,x,d,s,kind,t);if(tr.count>n){let p=paths.get(i);if(!p)paths.set(i,p=[]);p.push([x,d])}}
  for(let t=onHill;t<onHill+40;t+=1/60)crowd.update(t,c.length*.45)
  const p=tr.pos.array
  for(let k=0;k<tr.count;k++){
    // Facing up: the two edges of a piece and its length turn the same way round every time.
    const a=[p[k*12],p[k*12+2]],b=[p[k*12+3],p[k*12+5]],e=[p[k*12+6],p[k*12+8]]
    assert.ok((b[1]-a[1])*(e[0]-a[0])-(b[0]-a[0])*(e[1]-a[1])>0,'piece '+k+' faces down')
  }
  const bends=[],lengths=[]
  for(const path of paths.values())for(let k=2;k<path.length;k++){
    const [x0,d0]=path[k-2],[x1,d1]=path[k-1],[x2,d2]=path[k],l1=hypot(x1-x0,d1-d0),l2=hypot(x2-x1,d2-d1)
    if(l1>3||l2>3)continue
    bends.push(abs(Math.asin(max(-1,min(1,((x1-x0)*(d2-d1)-(d1-d0)*(x2-x1))/l1/l2))))*180/PI)
    lengths.push(l2)
  }
  bends.sort((a,b)=>a-b)
  assert.ok(bends.length>300)
  // A turn is a curve: 99 in 100 joins bend by under 12 degrees (with every piece 1.5 m long it was 13 to 27).
  assert.ok(bends[Math.floor(bends.length*.99)]<12,`${bends[Math.floor(bends.length*.99)]} degrees`)
  assert.ok(min(...lengths)>=trail.turn-.01&&max(...lengths)<trail.step+.35&&lengths.some(l=>l<trail.step-.3)&&lengths.some(l=>l>=trail.step))
  // On a mogul field no piece is long enough to cut through a bump.
  const bumps=makeCourse(3,3,{},'bumps'),crowd2=new Crowd(new T.Group(),bumps),tr2=crowd2.trails
  crowd2.setDetail(2)
  assert.ok(bumps.moguls&&tr2.step===trail.bump&&trail.bump<=.6)
  for(let t=onHill;t<onHill+20;t+=1/60)crowd2.update(t,bumps.length*.45)
  assert.ok(tr2.count>200)
  let under=0,n=0
  const q=tr2.pos.array
  for(let k=0;k<tr2.count;k++){
    const long=hypot(q[k*12+6]-q[k*12],q[k*12+8]-q[k*12+2])
    assert.ok(long<trail.bump+.25,'a piece '+long+' m long on the bumps')
    // The middle of each piece against the snow as drawn (the ends are on it).
    const x=(q[k*12]+q[k*12+3]+q[k*12+6]+q[k*12+9])/4,y=(q[k*12+1]+q[k*12+4]+q[k*12+7]+q[k*12+10])/4,d=-(q[k*12+2]+q[k*12+5]+q[k*12+8]+q[k*12+11])/4
    n++;if(y<snowAt(bumps,x,d))under++
  }
  // (With every piece 1.5 m long one in eight was under the snow in the middle; the few left are 2 cm chords over the sharpest crests.)
  assert.ok(under<=n*.03,`${under} of ${n} pieces dip under the bumps`)
})
