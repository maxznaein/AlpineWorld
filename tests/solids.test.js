import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {modes} from '../src/config.js'
import {spawn,step,still,tick} from '../src/physics.js'
import {pilot,par,classic} from '../src/goals.js'
import {colliders,contact,hitSolids,shape,hard,body,reach,kinds} from '../src/solids.js'
import {band} from '../src/offpiste.js'
import {propsOf,sceneryPlan,clearOf} from '../src/scenery.js'
import {plantings} from '../src/forest.js'
import {folkAt,folkPlan,place} from '../src/folk.js'
import {solidsOf} from '../src/signage.js'
import {finishArchitecture} from '../src/village.js'

// Canvas textures are painted in a browser; here a do-nothing 2D context is enough.
const ctx=new Proxy({},{get:(o,k)=>k.startsWith('create')?()=>({addColorStop(){}}):k==='measureText'?()=>({width:1}):()=>{},set:()=>true})
const withDocument=async f=>{
  const had=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{return await f()}finally{globalThis.document=had}
}
const assets=()=>{const t=()=>{const x=new T.Texture();x.userData.shared=true;return x};return {spruce:t(),boughs:t()}}
const strip=l=>l.map(({top,...o})=>o)

test('the colliders are the props the scenery draws, from the same plan',async()=>{
  const {Scenery}=await import('../src/scenery.js')
  await withDocument(()=>{
    let beyondFinishBand=0
    for(let m=0;m<mountains.length;m++)for(const [r,mode] of [[m%5,'race'],[(m+2)%5,'glade'],[4,'free']]){
      const c=makeCourse(m,r,{},mode),s=new Scenery(new T.Group(),c,assets()),at=`${m}/${r} ${mode}`
      // Built from scratch with no three.js: the very same list.
      assert.deepEqual(strip(colliders(c,propsOf(c),solidsOf(c))),strip(c.solids),at)
      // Every rock and every tree collider is one the scenery drew.
      const rocks=new Set(s.rocks.map(k=>k.x+','+k.d)),trees=new Set(s.forest.sections.flatMap(q=>q.trees).map(t=>t.x+','+t.d))
      const plan=sceneryPlan(c),chalets=plan.sections.flatMap(q=>q.chalets)
      // A reach exception belongs only to the six registered houses in the
      // gantry section. Match the actual baked village payload, not a flag
      // that an unrelated tree, sign, or cabin could set.
      const expected=plan.sections.find(q=>q.gantry).chalets.filter(h=>h.tag)
      const drawn=s.sections.flatMap(q=>q.homes||[]).filter(h=>h.kind==='village')
      const pose=h=>[h.tag,h.x,h.y,h.d,h.yaw,h.scale,h.hx,h.hz,h.h]
      assert.equal(expected.length,6,at)
      assert.deepEqual(drawn.map(pose),expected.map(pose),at+' drawn finish houses')
      for(const q of s.sections)for(const h of q.homes||[])if(h.kind==='village'){
        const pos=q.base.attributes.position,ca=Math.cos(h.yaw),sa=Math.sin(h.yaw)
        assert.ok(h.count>0&&h.start+h.count<=pos.count,at+' baked vertex range')
        for(let i=h.start;i<h.start+h.count;i++){
          const dx=pos.getX(i)-h.x,dz=pos.getZ(i)+h.d
          assert.ok(Math.abs(ca*dx-sa*dz)<=h.hx+.004&&Math.abs(sa*dx+ca*dz)<=h.hz+.004&&
            pos.getY(i)<=h.y+h.h+.004,at+' drawn house extends outside the wall envelope')
        }
      }
      assert.equal(c.solids.filter(o=>o.village).length,expected.length,at+' finish collider inventory')
      const pending=new Map(expected.map(h=>[h.x+','+h.d,h]))
      for(const [i,o] of c.solids.entries()){
        if(o.kind==='tree')assert.ok(trees.has(o.x+','+o.d),`${at} tree collider with no tree`)
        if(o.kind==='building'&&o.a===.29)assert.ok(chalets.some(h=>h.x===o.x&&h.d===o.d),`${at} chalet collider with no chalet`)
        if(o.kind==='rock'&&o.round)assert.ok(rocks.has(o.x+','+o.d),`${at} rock collider with no rock`)
        // Kept only if a rider can reach it.
        // (Free ride by hand goes further out: offpiste.js.)
        const x=o.x-c.center(o.d),room=band(c,o.d,Math.sign(x))
        if(mode!=='free')assert.equal(room,reach)
        const insideBand=Math.abs(x)-o.R<=c.half(o.d)+room+(room>reach?.25*o.R:0)+body+.05
        if(!o.village)assert.ok(insideBand,at+' '+o.kind+' outside the rider band')
        else{
          const key=o.x+','+o.d,h=pending.get(key)
          assert.ok(h&&o.village===h.tag&&['inn','home','barn'].includes(h.tag),at+' unregistered finish collider')
          pending.delete(key)
          assert.equal(h.form,finishArchitecture[c.m.id],at+' finish architecture')
          assert.equal(o.kind,'building',at)
          assert.deepEqual([o.a,o.ex,o.ez,o.rr,o.hx,o.hz],[h.yaw,h.hx,h.hz,0,h.hx,h.hz],at+' wall envelope')
          assert.ok(Math.abs(o.top-(h.y+h.h))<1e-7,at+' roof height')
          assert.ok(o.d-o.R>c.length,at+' village walls are past the finish')
          assert.ok(c.solids.view.some(v=>v.x===o.x&&v.d===o.d&&v.r===o.R&&v.h===o.h),at+' chase camera blocker')
          if(!insideBand){
            beyondFinishBand++
            // Start just within ski contact distance of a real wall. The
            // course's own live collision list must resolve the touch.
            const ca=Math.cos(o.a),sa=Math.sin(o.a),d=o.d+(o.ez+.21)*ca
            const r={x:o.x-(o.ez+.21)*sa,d,y:c.heightAt(o.x,o.d)+.4,
              speed:2,yaw:Math.atan2(sa,-ca),contact:true,wobble:0,collision:0,touch:-1,touchT:0}
            assert.ok(contact(o,r.x,r.d),at+' wall setup')
            const events=[]
            hitSolids(r,c,step,e=>events.push(e),()=>assert.fail(at+' fall at walking speed'))
            assert.equal(r.touch,i,at+' over-band house is a real collision')
            assert.ok(events.includes('solid')&&!contact(o,r.x,r.d,body-.01),at+' wall blocks the rider')
          }
        }
        assert.ok(kinds.includes(o.kind))
      }
      assert.equal(pending.size,0,at+' no missing finish colliders')
      // Glade trunks keep their own check.
      assert.ok(!c.solids.some(o=>c.trees.some(t=>t.x===o.x&&t.d===o.d)))
      // The camera keeps out of the rigid props and the glade trunks.
      assert.equal(c.solids.view.length,c.solids.filter(o=>hard(o.kind)).length+c.trees.length)
      s.dispose()
    }
    assert.ok(beyondFinishBand>0,'exercise a real finish village wall beyond the ordinary band')
  })
})
test('every reachable prop of every run, and no chalet on the piste or tree in a prop',()=>{
  for(let m=0;m<mountains.length;m++)for(let r=0;r<5;r++){
    const c=makeCourse(m,r),plan=sceneryPlan(c),list=colliders(c,propsOf(c,plan)),seen=new Set(list.map(o=>o.kind))
    for(const k of ['pole','tree','net','gantry'])assert.ok(seen.has(k),`${m}/${r} has no ${k}`)
    assert.deepEqual(list.map(o=>o.d),list.map(o=>o.d).slice().sort((a,b)=>a-b))
    // A chalet's nearest corner stands off the piste, by nearly half a metre at least where the run bends under it.
    for(const o of list)if(o.kind==='building'&&o.d<c.length)for(let u=o.d-6;u<o.d+6;u+=.5){
      for(const s of [-1,1])assert.ok(!contact(o,c.center(u)+s*(c.half(u)+.45),u,0),`${m}/${r} chalet at ${o.d|0} on the piste`)
    }
    const blocks=clearOf(c,plan).solids
    for(const t of plantings(c,clearOf(c,plan)))for(const o of blocks)if(Math.abs(o.d-t.d)<o.R+1)assert.ok(!contact(o,t.x,t.d,.3),`${m}/${r} tree in a ${o.kind}`)
  }
})

// A flat, straight stretch: drive a rider at a prop and watch.
const flat={center:()=>0,half:()=>8,heightAt:()=>0,direction:()=>0,trees:null}
function drive(o,speed,angle,{ticks=Math.ceil(Math.max(3,15/speed)/step),people=null,from=null}={}){
  const c={...flat,people},list=colliders(c,[o]),k=list[0]
  // Start 12 m up the line that runs into the prop's centre at `angle` from the fall line.
  const r={x:from?from[0]:k.x-Math.sin(angle)*12,d:from?from[1]:k.d-Math.cos(angle)*12,y:0,yaw:angle,speed,down:0,wobble:0,collision:0,contact:true,switch:false},events=[],falls=[]
  c.solids=list
  const tumble=(r,side,emit,how={})=>{falls.push(how);r.down=1.25;emit('fall')}
  let inside=0,least=Infinity
  for(let i=0;i<ticks;i++){
    const v=r.down>0?r.speed*.98:r.speed
    r.speed=v;r.down=Math.max(0,r.down-step)
    r.x+=Math.sin(r.yaw)*v*step;r.d+=Math.cos(r.yaw)*v*step
    hitSolids(r,c,step,n=>events.push(n),tumble)
    if(o.kind!=='pole'&&o.kind!=='person'&&contact(k,r.x,r.d,0))inside++
    const g=contact(k,r.x,r.d,body-.02)
    if(g)least=Math.min(least,-g.pen)
  }
  return {r,events,falls,inside}
}
const props={
  building:{kind:'building',x:0,d:30,hx:3.5,hz:3.45,a:.29,h:6.3},
  tree:{kind:'tree',x:0,d:30,r:.58,h:10},
  rock:{kind:'rock',x:0,d:30,hx:1.6,hz:2.4,round:1.6,a:.7,h:1.4},
  cannon:{kind:'cannon',x:0,d:30,hx:.52,hz:.67,a:1.2,h:2.5},
  machine:{kind:'machine',x:0,d:30,hx:2.2,hz:3.7,a:.4,h:3.2},
  gantry:{kind:'gantry',x:0,d:30,hx:.41,hz:.4,h:9},
  tower:{kind:'tower',x:0,d:30,r:.12,h:8.6},
  sign:{kind:'sign',x:0,d:30,hx:.9,hz:.1,a:.5,h:2.35},
  net:{kind:'net',x:0,d:30,hx:1.7,hz:.07,a:0,h:1.86},
}
test('a rider driven at any prop never ends up inside it',()=>{
  for(const [kind,o] of Object.entries(props))for(const speed of [1.5,5,12,24,40])for(const angle of [0,.35,-.8,1.4]){
    const {r,inside}=drive(o,speed,angle)
    assert.equal(inside,0,`${kind} at ${speed} m/s, ${angle}: inside`)
    assert.ok(Number.isFinite(r.x+r.d+r.speed+r.yaw))
  }
})
test('a fast hit on a building is a fall, a slow one a stop, a glancing one a turn along it',()=>{
  const fast=drive(props.building,20,0)
  assert.equal(fast.falls.length,1)
  assert.equal(fast.falls[0].kind,'solid')
  assert.ok(fast.falls[0].speed>6&&['front','side','back'].includes(fast.falls[0].dir))
  assert.ok(fast.events.includes('solid'))
  const slow=drive(props.building,4,0)
  assert.equal(slow.falls.length,0)
  assert.ok(slow.r.speed<2.6,'slow hit stops: '+slow.r.speed)
  // Into a long wall at 11 degrees and speed: a scrape along it, not a fall.
  const scrape=drive({kind:'building',x:4,d:40,hx:2,hz:30,h:6},20,.2,{from:[0,15],ticks:240})
  assert.equal(scrape.falls.length,0)
  assert.ok(scrape.events.includes('solid'))
  assert.ok(scrape.r.speed>15&&scrape.r.speed<20&&Math.abs(scrape.r.yaw)<.05,scrape.r.speed+' '+scrape.r.yaw)
  // Trees count as trees.
  const tree=drive(props.tree,15,0)
  assert.ok(tree.events.includes('tree')&&tree.falls.length===1)
})
test('marker poles bend: never a fall, a little slower, a stagger',()=>{
  for(const speed of [5,20,40]){
    const {r,falls,events}=drive({kind:'pole',x:0,d:30,r:.06,h:1.96},speed,0)
    assert.equal(falls.length,0)
    assert.ok(events.includes('pole'))
    assert.ok(r.speed<speed&&r.speed>speed*.9)
    assert.ok(r.wobble>0)
  }
})
test('netting catches softly and holds; only a very fast hit straight in is a fall',()=>{
  const net=props.net
  for(const speed of [6,12,15]){
    const {r,falls,events}=drive(net,speed,0)
    assert.equal(falls.length,0,`net at ${speed}`)
    assert.ok(events.includes('net'))
    assert.ok(r.d<30,`through the net at ${speed}`)
  }
  assert.equal(drive(net,30,0).falls.length,1)
  // Brushing along it costs a little.
  const brush=drive({...net,a:Math.PI/2,hx:20,x:body-.1,d:40},20,0,{ticks:200})
  assert.ok(brush.falls.length===0&&brush.r.speed>15)
})
test('a slow brush with a person staggers, a hard hit crashes',()=>{
  for(const speed of [3,15,30]){
    const people=()=>[{x:-9,d:-66,s:1,i:3}]
    const {r,falls,events}=drive({kind:'pole',x:-9,d:-60,r:.06,h:1},speed,0,{people})
    assert.equal(falls.length,speed>8?1:0)
    assert.deepEqual(events.filter(e=>e==='person'),['person'])
    assert.ok((speed>8||r.wobble>0)&&r.speed<speed)
  }
})
test('the crowd query is the drawn crowd at that time and detail',()=>{
  for(const [m,r] of [[0,4],[3,0],[6,2]]){
    const c=makeCourse(m,r,{},'free'),plan=folkPlan(c)
    for(const t of [0,17.3,240.5])for(const level of [0,2]){
      const all=folkAt(c,t,-50,c.length+50,level).map(p=>({...p}))
      const want=[]
      plan.list.forEach((a,i)=>{if(a.tier>level)return;const q=place(plan,a,t,c,{});if(q.show&&q.d>=-50&&q.d<=c.length+50)want.push({x:q.x,d:q.d,s:q.s,i})})
      assert.deepEqual(all,want)
      assert.ok(folkAt(c,t,100,110,level).every(p=>p.d>=100&&p.d<=110))
    }
  }
})
test('with every prop solid the pilot still finishes every run and is never inside anything',()=>{
  for(const mode of Object.keys(modes))for(let n=0;n<mountains.length;n++)for(const i of mode==='race'||mode==='downhill'?[0,1,2,3,4]:[n%5]){
    const c=makeCourse(n,i,{},mode),board=!!((n+i)%2)
    c.solids=colliders(c,propsOf(c))
    const r=spawn(c,board),u=still(),rigid=c.solids.filter(o=>hard(o.kind))
    let k=0
    for(let j=0;j<40000&&!r.ended;j++){
      const s=pilot(c,r);u.steer=s??0
      tick(r,c,u,step,s===null,undefined,classic)
      while(k<rigid.length&&rigid[k].d<r.d-6)k++
      for(let q=k;q<rigid.length&&rigid[q].d<r.d+6;q++)if(r.y<=rigid[q].top)assert.ok(!contact(rigid[q],r.x,r.d,0),`${mode} ${n}/${i}: inside a ${rigid[q].kind} at ${r.d|0}`)
    }
    assert.ok(r.ended,`${mode} ${n}/${i} should finish`)
  }
})
test('par is the clean line whether or not the course has its solids',()=>{
  // Runs whose pilot line meets a net, a chalet or the forest edge; a tuning no other test caches.
  for(const [mode,n,i] of [['race',0,3],['downhill',1,3],['race',6,3]]){
    const tuning={pitch:101},a=makeCourse(n,i,tuning,mode)
    a.solids=colliders(a,propsOf(a))
    const first=par(a,false),b=makeCourse(n,i,tuning,mode),r=spawn(b,false),u=still()
    for(let j=0;j<40000&&!r.ended;j++){const s=pilot(b,r);u.steer=s??0;tick(r,b,u,step,s===null,undefined,classic)}
    assert.equal(first,r.result)
  }
})
test('crossing the hill slowly into a chalet, a net or a cannon by hand: a bump, never a fall, never inside',()=>{
  const c=makeCourse(0,1),list=colliders(c,propsOf(c))
  c.solids=list
  for(const kind of ['building','net','cannon']){
    const o=list.find(o=>o.kind===kind&&o.d>60&&o.d<c.length-60)
    for(const speed of [1,3,6]){
      // From the piste, heading across the fall line toward the prop.
      const s=Math.sign(o.x-c.center(o.d)),r=spawn(c),u=still(),falls=[]
      r.d=o.d-1.5;r.x=c.center(r.d)+s*(c.half(r.d)-1);r.y=r.ground=c.heightAt(r.x,r.d);r.speed=speed;r.yaw=s*1.4;r.time=3
      for(let i=0;i<480&&!r.ended;i++){
        u.steer=0
        tick(r,c,u,step,false,n=>{if(n==='fall')falls.push(n)})
        if(kind!=='net')assert.ok(!contact(o,r.x,r.d,0),`${kind} at ${speed}: inside`)
      }
      assert.equal(falls.length,0,`${kind} at ${speed}`)
      if(kind==='net')assert.ok(Math.abs(r.x-c.center(r.d))<c.half(r.d)+.7+.3,`through the net at ${speed}`)
    }
  }
})
