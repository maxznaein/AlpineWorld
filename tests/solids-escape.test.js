import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse,mountains,clamp} from '../src/trails.js'
import {modes} from '../src/config.js'
import {spawn,step,still,tick} from '../src/physics.js'
import {colliders,contact,hitSolids,shape,hard,reach} from '../src/solids.js'
import {propsOf,sceneryPlan,clearOf,Lift} from '../src/scenery.js'
import {plantings} from '../src/forest.js'
import {folkAt,folkPlan,place,onHill,close} from '../src/folk.js'
import {gondolaClear,gondolaLine,wheel,mouth,length} from '../src/gondola.js'
import {arch} from '../src/signage.js'
import {chase} from '../src/camera.js'

const flat=(half=8)=>({center:()=>0,half:()=>half,heightAt:()=>0,direction:()=>0,trees:null})
const ctx=new Proxy({},{get:(o,k)=>k.startsWith('create')?()=>({addColorStop(){}}):k==='measureText'?()=>({width:1}):()=>{},set:()=>true})
const withDocument=f=>{
  const had=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{return f()}finally{globalThis.document=had}
}

test('behind a net, pressing toward the piste at walking pace: nets stay solid and recovery resets uphill',()=>{
  const c=flat();c.solids=colliders(c,[{kind:'net',x:-8.68,d:30,hx:20,hz:.07,a:Math.PI/2,h:1.86}])
  const r={x:-9.2,d:30,y:0,yaw:Math.PI/2,speed:.45,down:0,wobble:0,collision:0,contact:true,touch:-1}
  let resets=0
  for(let i=0;i<120*20;i++){
    r.speed=.45;r.yaw=Math.PI/2
    r.x+=Math.sin(r.yaw)*r.speed/120
    hitSolids(r,c,1/120,e=>{if(e==='reposition')resets++},()=>{})
    assert.ok(!r.duck&&!r.through)
    assert.ok(!contact(c.solids[0],r.x,r.d,.399))
    if(!resets)assert.ok(r.x<-8.68)
  }
  assert.equal(resets,1)
  assert.ok(r.x>-8.68+.4,`still behind the net at x ${r.x}`)
})

test('the net pocket on Arolla Blue Ice (downhill, d 1136): whatever the player holds, they can ride on',()=>{
  const c=makeCourse(1,1,{},'downhill');c.solids=colliders(c,propsOf(c))
  for(const inp of [{steer:1,tuck:true},{steer:-1,tuck:true},{tuck:true},{brake:true},{}]){
    const r=spawn(c,false),u=still()
    r.d=1118;r.x=c.center(r.d)-c.half(r.d)-2.6;r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(r.d);r.speed=10;r.time=5
    for(let i=0;i<120*1.2;i++)tick(r,c,u,step,false,()=>{},{gentle:false,quickup:false})
    Object.assign(u,{steer:0,tuck:false,brake:false},inp)
    for(let i=0;i<120*30;i++)tick(r,c,u,step,false,()=>{},{gentle:false,quickup:false})
    // Then down the fall line with Tuck: well clear of the pocket.
    Object.assign(u,{steer:0,tuck:true,brake:false})
    for(let i=0;i<120*20&&!r.ended&&r.d<1200;i++){u.steer=clamp((c.direction(r.d)-r.yaw)*2,-1,1);tick(r,c,u,step,false,()=>{},{gentle:false,quickup:false})}
    assert.ok(r.ended||r.d>=1200,`${JSON.stringify(inp)}: stuck at d ${r.d.toFixed(1)}`)
  }
})

test('no line of netting closes a pocket with another: a line starts at the bank only where none stands above it',()=>{
  let lines=0,joined=0
  for(const mode of Object.keys(modes))for(let m=0;m<mountains.length;m++)for(let route=0;route<5;route++){
    const c=makeCourse(m,route,{},mode),plan=sceneryPlan(c),runs=[]
    for(const q of plan.sections){if(q.net)runs.push(q.net.map(p=>({x:p.x,d:-p.z})));for(const b of q.bends)runs.push(b)}
    runs.forEach((A,ia)=>{
      const [p0,p1]=A,s=Math.sign(p1.x-c.center(p1.d))
      lines++
      if(p1.d-p0.d<11.9)joined++
      // No post of another line on this side lies between the line's first span and the piste.
      for(const [ib,B] of runs.entries())if(ib!==ia)for(const q of B){
        if(!(q.d>p0.d+1&&q.d<p1.d-.5&&Math.sign(q.x-c.center(q.d))===s))continue
        const xd=p0.x+(p1.x-p0.x)*(q.d-p0.d)/(p1.d-p0.d)
        assert.ok(s*(xd-q.x)<=1.2,`${mode} ${m}/${route}: pocket at d ${p1.d.toFixed(0)}`)
      }
    })
  }
  // Most still start from the bank; a good share carry on from the line above.
  assert.ok(joined>100&&joined<lines/2,`${joined} of ${lines}`)
})

test('a prop standing across the side bound pushes the rider in toward the piste, never out past the bound',()=>{
  const c=flat(12.3),bound=12.3+reach
  c.solids=colliders(c,[{kind:'cannon',x:-15.24,d:50,hx:.52,hz:.67,a:1.68,h:2.5}])
  const r={x:-bound,d:49.9,y:0,yaw:0,speed:.02,down:0,wobble:0,collision:0,contact:true,touch:-1}
  for(let i=0;i<120*5;i++){
    // physics.js holds every rider inside the bound, then calls hitSolids.
    r.x=Math.max(r.x,-bound)
    hitSolids(r,c,1/120,()=>{},()=>{})
    assert.ok(r.x>=-bound-.011,`pushed out to ${r.x}`)
    assert.ok(!contact(c.solids[0],r.x,r.d,.39))
  }
})

test('pinned against the bank among forest-edge trunks: out between them, never through a trunk the first time',()=>{
  // Free ride Arolla Blue Ice, d 1303: three trunks and the bound (bot.mjs found it).
  const c=flat(13.5),bound=13.5+reach,x=-bound+.7,d=1303
  c.solids=colliders(c,[[.59,-.6,.44],[.24,.85,.48],[-.43,1.4,.6],[-.62,2.05,.39]].map(([dx,dd,rr])=>({kind:'tree',x:x+dx,d:d+dd,r:rr,h:6})))
  const r={x,d,y:0,yaw:0,speed:0,down:0,wobble:0,collision:0,contact:true,touch:-1},trunk=c.solids.map(o=>({...o,rr:o.rr-.34}))
  let deep=0
  for(let i=0;i<120*20&&r.d<d+4&&r.x<x+3;i++){
    // Gravity carries the rider downhill into the trees; the bank holds them in.
    r.speed=Math.min(r.speed+.5/120,1.5);r.d+=r.speed/120;r.x=Math.max(r.x,-bound)
    hitSolids(r,c,1/120,()=>{},()=>{})
    for(const o of trunk)if(contact(o,r.x,r.d,0))deep++
  }
  assert.ok(r.d>=d+4||r.x>=x+3,`still pinned at ${r.x.toFixed(2)}, ${r.d.toFixed(2)}`)
  assert.equal(deep,0)
  assert.ok(!(r.forced>1))
})

test('the chase camera stays out of chalets and the groomer, corners and all',()=>{
  let poses=0
  for(let m=0;m<mountains.length;m++){
    const c=makeCourse(m,m%5,{},'race');c.solids=colliders(c,propsOf(c))
    for(const o of c.solids.filter(o=>(o.kind==='building'||o.kind==='machine')&&o.d>40&&o.d<c.length-10)){
      for(let k=0;k<48;k+=3){
        const ang=k/48*2*Math.PI
        let x=o.x+Math.sin(ang)*(o.R+1),d=o.d+Math.cos(ang)*(o.R+1)
        for(let j=0;j<60&&!contact(o,x,d,.45);j++){x+=(o.x-x)*.03;d+=(o.d-d)*.03}
        if(Math.abs(x-c.center(d))>c.half(d)+reach)continue
        const r=spawn(c,false);Object.assign(r,{x,d,y:c.heightAt(x,d),ground:c.heightAt(x,d),yaw:c.direction(d),speed:2,time:5,turn:0,edge:0})
        const s={cameraMode:'chase',anim:1}
        for(let i=0;i<120;i++)chase(s,r,c,16/9,1/60)
        const v=s.shot;poses++
        for(const q of c.solids)if((q.kind==='building'||q.kind==='machine')&&v.y<q.top)assert.ok(!contact(q,v.x,-v.z,0),`${m}: camera in a ${q.kind} at d ${q.d.toFixed(0)}`)
      }
    }
  }
  assert.ok(poses>300)
})

test('people on the hill: the same for every device and attempt at the same run time, and all drawn when near',()=>withDocument(()=>{
  const c=makeCourse(2,4,{},'free'),plan=folkPlan(c)
  // The collision query skips far people cheaply and still finds exactly who place() puts there.
  for(const t of [0,33.3,onHill+71.9])for(const [d0,d1] of [[300,303],[900,903],[-50,c.length+50]]){
    const want=[]
    plan.list.forEach((a,i)=>{const q=place(plan,a,t,c,{});if(q.show&&q.d>=d0&&q.d<=d1)want.push({x:q.x,d:q.d,s:q.s,i})})
    assert.deepEqual(folkAt(c,t,d0,d1,2).map(p=>({...p})),want)
  }
  const seen=[]
  for(const [level,worldTime] of [[0,5],[2,1234.5],[1,77]]){
    const lift=new Lift(new T.Group(),c)
    lift.chairs.crowd.setDetail(level)
    lift.update(worldTime,0)
    // Ticks tell it the run clock; the hits depend on that alone.
    const hits=[]
    for(let k=0;k<400;k++){const run=k*.25;hits.push(c.people(300+k*2,310+k*2,run).map(p=>p.i+':'+p.x.toFixed(3)))}
    seen.push(JSON.stringify(hits))
    // and the crowd drawn on the next frame stands where the rider meets them, whatever the detail.
    const run=60,d=24+((c.length-42)/2)
    const near=c.people(d-close/2,d+close/2,run).map(p=>({...p}))
    lift.update(worldTime+99,d)
    const drawn=lift.chairs.crowd.near
    for(const p of near)assert.ok(drawn.some(q=>Math.abs(q.x-p.x)<1e-6&&Math.abs(q.d-p.d)<1e-6),`level ${level}: person ${p.i} hit but not drawn`)
    lift.dispose()
  }
  assert.equal(new Set(seen).size,1)
}))

test('no side chalet stands on a gondola station or under the cabins',()=>{
  for(const mode of Object.keys(modes))for(let m=0;m<mountains.length;m++)for(let route=0;route<5;route++){
    const c=makeCourse(m,route,{},mode),line=gondolaLine(c)
    for(const h of sceneryPlan(c).sections.flatMap(q=>q.chalets)){
      if(h.d>c.length)continue
      assert.ok(!gondolaClear(c,h.x,h.d,6.5*h.scale,5*h.scale),`${mode} ${m}/${route} chalet at d ${h.d}`)
      // Every corner of the balcony footprint keeps out of both station pads.
      for(const [i,j] of [[-1,-1],[-1,1],[1,-1],[1,1]]){
        const lx=i*3.85*h.scale,lz=j*3.06*h.scale,x=h.x+lx*Math.cos(.29)+lz*Math.sin(.29),d=h.d+lx*Math.sin(.29)-lz*Math.cos(.29)
        const dx=x-line.T.x,dd=d-line.T.d,s=dx*line.ox+dd*line.od,l=dx*line.nx+dd*line.nd
        for(const [s0,dir] of [[0,1],[length,-1]]){const u=(s-s0)*dir;assert.ok(u<-wheel-2||u>mouth+.5||Math.abs(l)>6.45,`${mode} ${m}/${route} chalet on a station`)}
      }
    }
  }
})

test('no forest-edge tree grows through the start arch',()=>{
  for(let m=0;m<mountains.length;m++)for(let route=0;route<5;route++){
    const c=makeCourse(m,route,{},'race'),a=arch(c),plan=sceneryPlan(c)
    const parts=[...a.posts.map(p=>shape({x:p.x,d:p.d,r:p.r})),shape({x:a.x,d:a.d,hx:a.w,hz:.3})]
    for(const t of plantings(c,clearOf(c,plan))){
      if(Math.abs(t.d-a.d)>8)continue
      for(const o of parts)assert.ok(!contact(o,t.x,t.d,clamp(.2*t.h*t.width,.4,2.5)),`${m}/${route}: a ${t.h.toFixed(1)} m tree in the arch at d ${t.d.toFixed(1)}`)
    }
  }
})
