import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step,tumble} from '../src/physics.js'
import {choose,values,pose} from '../src/crash.js'
import {read} from '../src/stance.js'
import {Rider,defaultSkier,defaultBoard} from '../src/rider.js'
import {cut} from '../src/saga.js'
import {shots} from '../src/audio-mix.js'

// A rider on the Vento piste, six seconds in, put down by `how`.
function down(board,how,{quick=false,side=1,course=makeCourse(0,1,{},'free')}={}){
  const c=course,r=spawn(c,board),u=still(),events=[]
  for(let i=0;i<120*6;i++)tick(r,c,u,step,true)
  r.quickup=quick
  r.speed=how.speed
  tumble(r,side,(n,v)=>events.push([n,v]),how)
  const run=(seconds,input={},until=null)=>{
    Object.assign(u,{steer:0,brake:false,tuck:false},input)
    for(let i=0;i<120*seconds&&!(until&&until(r));i++)tick(r,c,u,step,true,(n,v)=>events.push([n,v]))
  }
  return {c,r,u,events,run,names:()=>events.map(e=>e[0])}
}
const onTheSnow=r=>r.crash?.phase==='rest'

test('the way a rider falls comes from the cause, the speed and the direction',()=>{
  const ski=(how,r={})=>choose(false,how,r),board=(how,r={},side=1)=>choose(true,how,r,side)
  assert.equal(ski({kind:'ice',speed:12}),'side')
  assert.equal(ski({kind:'ice',speed:25}),'tumble')
  assert.equal(ski({kind:'land',speed:10}),'back')
  assert.equal(ski({kind:'land',speed:10},{spin:1}),'side','landed short of the spin, onto the hip')
  assert.equal(ski({kind:'land',speed:16}),'tumble')
  assert.equal(ski({kind:'tree',speed:10,dir:'front'}),'forward')
  assert.equal(ski({kind:'solid',speed:18}),'forward')
  assert.equal(ski({kind:'person',speed:23}),'tumble')
  assert.equal(ski({kind:'bank',speed:12}),'side')
  assert.equal(ski({kind:'bank',speed:18}),'forward','deep snow catches the tips')
  assert.equal(ski({kind:'scripted',speed:16}),'tumble')
  assert.equal(ski({kind:'ice',speed:10,dir:'back'}),'back')
  assert.equal(ski({},{ice:.8,speed:10}),'side','an old three-argument call still works')
  assert.equal(board({kind:'tree',speed:10,dir:'front'}),'toe')
  assert.equal(board({kind:'land',speed:10}),'heel')
  assert.equal(board({kind:'ice',speed:24}),'tumble')
  assert.equal(board({kind:'ice',speed:12},{},1),'toe')
  assert.equal(board({kind:'ice',speed:12},{},-1),'heel')
  assert.equal(board({kind:'ice',speed:12},{switch:true},1),'heel','riding switch the toes are on the other side')
  for(const [board,how,kind] of [[false,{kind:'ice',speed:12},'side'],[true,{kind:'land',speed:10},'heel']]){
    const {r,names}=down(board,how)
    assert.equal(r.crash.kind,kind)
    assert.equal(r.falls,1)
    assert.ok(names().includes('fall'))
  }
})

test('nobody gets up without input; a press stands them up within seconds',()=>{
  for(const [board,how] of [[false,{kind:'ice',speed:12}],[false,{kind:'land',speed:10}],[true,{kind:'tree',speed:10}],[true,{kind:'land',speed:10}]]){
    const {r,run,names}=down(board,how)
    run(20)
    assert.ok(onTheSnow(r)&&r.down>0&&r.speed===0,'still down after twenty seconds')
    assert.ok(names().filter(n=>n==='prompt').length>=3,'and reminded to get up')
    const at=r.time
    run(.02,{jump:true})
    run(5,{},r=>!(r.down>0))
    assert.equal(r.down,0)
    assert.ok(r.time-at<values.up+values.turn+1,`up in ${(r.time-at).toFixed(2)} s`)
    assert.ok(names().includes('getup'))
    run(3)
    assert.ok(r.speed>2,'and away again')
  }
})

test('the slide obeys the slope and stops in the snow',()=>{
  const fast=down(false,{kind:'ice',speed:16}),slow=down(false,{kind:'ice',speed:8})
  const d0=fast.r.d,d1=slow.r.d
  fast.run(10,{},onTheSnow);slow.run(10,{},onTheSnow)
  assert.ok(onTheSnow(fast.r)&&onTheSnow(slow.r))
  assert.ok(fast.r.d-d0>slow.r.d-d1+3,'a faster fall slides further')
  assert.ok(fast.r.d-d0<45)
  // A steeper slope carries a body further from the same speed.
  const steep=down(false,{kind:'ice',speed:12},{course:makeCourse(1,2,{},'free')}),gentle=down(false,{kind:'ice',speed:12},{course:makeCourse(0,4,{},'free')})
  const s0=steep.r.d,g0=gentle.r.d
  steep.run(10,{},onTheSnow);gentle.run(10,{},onTheSnow)
  assert.ok(steep.r.d-s0>gentle.r.d-g0,`steep ${(steep.r.d-s0).toFixed(1)} gentle ${(gentle.r.d-g0).toFixed(1)}`)
})

test('skis come off above the release speed and have to be walked to and clicked into',()=>{
  const count=(how)=>down(false,how).r.crash.gear.length
  assert.equal(count({kind:'tree',speed:10}),0)
  assert.equal(count({kind:'tree',speed:14}),1)
  assert.equal(count({kind:'tree',speed:18}),2)
  assert.equal(count({kind:'ice',speed:12}),0,'a hip slide keeps the skis on')
  assert.equal(count({kind:'ice',speed:25}),2,'a tumble throws both')
  assert.ok(down(false,{kind:'ice',speed:25}).names().includes('skioff'))
  const {r,c,run,names}=down(false,{kind:'tree',speed:18})
  run(10,{},onTheSnow)
  for(const g of r.crash.gear){
    assert.ok(Math.hypot(g.x-r.x,g.d-r.d)<=values.reach+1e-9,'a ski that slid far is left within reach')
    assert.ok(Math.abs(g.x-c.center(g.d))<=c.half(g.d)+2.4+1e-9,'and inside the run')
  }
  run(1)
  run(.02,{jump:true})
  run(values.up+.2)
  assert.equal(r.crash.phase,'walk')
  // Without input the rider stands there.
  const x=r.x,d=r.d
  run(8)
  assert.ok(r.crash.phase==='walk'&&r.x===x&&r.d===d&&r.crash.gear.every(g=>!g.on))
  // Holding any control walks them over, one ski after the other.
  const spots=r.crash.gear.map(g=>({x:g.x,d:g.d})),reached=[]
  for(let i=0;i<120*40&&r.down>0;i++){
    run(1/120,{tuck:true})
    if(r.crash?.phase==='clickin'&&!reached.includes(r.crash.target))reached.push(r.crash.target),assert.ok(Math.hypot(spots[r.crash.target].x-r.x,spots[r.crash.target].d-r.d)<.35,'at the ski')
  }
  assert.equal(r.down,0)
  assert.equal(reached.length,2)
  assert.equal(names().filter(n=>n==='clickin').length,2)
})

test('a board stays strapped on, but a big tumble needs the back binding done up',()=>{
  const small=down(true,{kind:'tree',speed:10}),big=down(true,{kind:'ice',speed:24})
  assert.equal(small.r.crash.gear.length,0)
  assert.ok(!small.r.crash.strap&&big.r.crash.strap)
  big.run(10,{},onTheSnow)
  big.run(1)
  big.run(.02,{jump:true})
  assert.equal(big.r.crash.phase,'strap')
  big.run(values.strapTime+.05)
  assert.equal(big.r.crash.phase,'up')
  assert.ok(big.names().includes('clickin'))
  big.run(4,{},r=>!(r.down>0))
  assert.equal(big.r.down,0)
})

test('Quick recovery stands the rider up and gives the gear back with no input',()=>{
  for(const [board,how] of [[false,{kind:'ice',speed:25}],[false,{kind:'tree',speed:18}],[true,{kind:'ice',speed:24}],[false,{kind:'ice',speed:12}]]){
    const {r,run}=down(board,how,{quick:true})
    const crash=r.crash
    run(14,{},r=>!(r.down>0))
    assert.equal(r.down,0,'up without a press')
    assert.ok(crash.gear.every(g=>g.on)&&!crash.strap,'skis back on, strap done')
    run(3)
    assert.ok(r.speed>2)
  }
})

test('in a timed run the clock keeps running through a fall',()=>{
  const c=makeCourse(0,1,{},'race')
  const ride=fall=>{
    const r=spawn(c,false),u=still()
    r.quickup=true
    for(let i=0;i<40000&&!r.ended;i++){
      if(fall&&i===120*20)tumble(r,1,()=>{},{kind:'ice',speed:r.speed})
      const before=r.time
      tick(r,c,u,step,true)
      if(!r.ended)assert.ok(Math.abs(r.time-before-step)<1e-12)
    }
    return r
  }
  const clean=ride(false),fallen=ride(true)
  assert.ok(clean.ended&&fallen.ended)
  assert.ok(fallen.result>clean.result+2,`a fall costs time: ${fallen.result.toFixed(1)} against ${clean.result.toFixed(1)}`)
})

test('falls are deterministic',()=>{
  const once=()=>{
    const {r,run}=down(false,{kind:'ice',speed:25})
    run(10,{},onTheSnow);run(.02,{jump:true});run(20,{steer:.4},r=>!(r.down>0));run(2)
    return JSON.stringify([r.x,r.d,r.yaw,r.speed,r.time,r.trace])
  }
  assert.equal(once(),once())
})

test('the story puts the rider down itself and the fall now shows',()=>{
  const c=makeCourse(0,1,{},'race'),r=spawn(c,false),u=still()
  for(let i=0;i<120*20;i++)tick(r,c,u,step,true)
  const item={crash:r.d/c.length}
  let seen=0
  for(let i=0;i<120*3&&!r.ended;i++){
    tick(r,c,u,step,true)
    cut(r,c,item)
    if(r.cut&&r.time-r.cut>.6)seen=Math.max(seen,read(r,{}).fallen)
  }
  assert.ok(r.ended&&r.falls===1)
  assert.ok(r.crash&&r.crash.cause==='scripted')
  assert.ok(seen>.95,'the figure is down before the blackout')
  // A cut scene's held pose (only r.down, no fall) still lies on the hip.
  assert.equal(read({down:.6,downSide:1,speed:0},{}).fallen,1)
})

// Every key moment of every kind of fall, for both sports.
const moments=[]
for(const [board,how] of [[false,{kind:'ice',speed:12}],[false,{kind:'land',speed:10}],[false,{kind:'tree',speed:11}],[false,{kind:'tree',speed:18}],[false,{kind:'ice',speed:25}],
  [true,{kind:'tree',speed:10}],[true,{kind:'land',speed:10}],[true,{kind:'ice',speed:24}]])moments.push([board,how])
test('limbs keep their length and nothing goes into the snow in every fall pose',()=>{
  const v=new T.Vector3()
  for(const [board,how] of moments){
    const {r,run}=down(board,how)
    const a=new Rider(null,board,board?defaultBoard:defaultSkier,null)
    const kinds=new Set()
    let error=0,low=9
    for(let i=0;i<120*40&&r.down>0;i++){
      const phase=r.crash.phase
      run(1/120,phase==='rest'||phase==='walk'||phase==='up'?{tuck:true}:{})
      if(i%4||!r.crash)continue
      kinds.add(r.crash.phase)
      a.pose(r.time,r,'ride')
      const g=a.spinGroup,y=p=>v.copy(p).applyQuaternion(g.quaternion).add(g.position).y
      for(const p of a.parts){
        error=Math.max(error,Math.abs(p.hip.distanceTo(p.knee)-.444),Math.abs(p.ankle.distanceTo(p.knee)-.428),Math.abs(p.elbow.distanceTo(p.shoulder)-.325),Math.abs(p.glove.position.distanceTo(p.elbow)-.32))
        if(pose(r).on>.95)low=Math.min(low,y(p.knee)-.05,y(p.glove.position)-.02,y(p.elbow)-.03,y(a.hips)-.1)
      }
    }
    assert.ok(error<1e-4,`${how.kind} ${how.speed}: limbs stretch by ${error}`)
    assert.ok(low>-.01,`${how.kind} ${how.speed}: ${low.toFixed(3)} m into the snow`)
    assert.ok(kinds.has('rest')&&kinds.has('up'),[...kinds].join())
    a.dispose()
  }
})

test('loose skis are drawn where they lie, from the rider’s own ski, and go back on the boot',()=>{
  const scene=new T.Scene(),a=new Rider(scene,false,defaultSkier,null)
  const {r,run}=down(false,{kind:'tree',speed:14})
  run(10,{},onTheSnow)
  a.pose(r.time,r,'ride')
  const g=r.crash.gear[0],i=g.side>0?1:0,loose=a.loose[i]
  assert.ok(loose.visible&&!a.loose[1-i].visible)
  assert.ok(Math.abs(loose.position.x-g.x)<1e-9&&Math.abs(loose.position.z+g.d)<1e-9)
  assert.equal(loose.children[0].geometry,a.parts[i].base.userData.ski.geometry,'the same ski, not a new asset')
  assert.ok(!a.parts[i].base.userData.ski.visible&&a.parts[1-i].base.userData.ski.visible)
  r.quickup=true
  run(10,{},r=>!(r.down>0))
  a.pose(r.time,r,'ride')
  assert.ok(!loose.visible&&a.parts[i].base.userData.ski.visible)
  a.dispose()
  assert.ok(a.loose.every(g=>!g.parent),'the loose skis leave with the rider')
})

test('getting up, a ski coming off and clicking in each have a sound',()=>{
  for(const n of ['skioff','getup','clickin']){
    const list=shots(n,null,null)
    assert.ok(list.length>0,n)
    for(const s of list)for(const x of s.slice(1))if(typeof x==='number')assert.ok(Number.isFinite(x)&&x>=0,n)
  }
})

test('the Quick recovery setting reaches the fall through the prefs, and the medal pilot still falls the old way',()=>{
  const c=makeCourse(0,1,{},'free'),r=spawn(c,false),u=still()
  for(let i=0;i<120*6;i++)tick(r,c,u,step,true,()=>{},{quickup:true})
  tumble(r,1,()=>{},{kind:'ice',speed:25})
  for(let i=0;i<120*14&&r.down>0;i++)tick(r,c,u,step,true,()=>{},{quickup:true})
  assert.equal(r.down,0)
  // o.classic: up by itself after 1.25 s with the speed it had, as in 2.8.
  const p=spawn(c,false)
  for(let i=0;i<120*6;i++)tick(p,c,u,step,true,()=>{},{classic:true})
  const was=p.speed
  tumble(p,1,()=>{},{kind:'ice',speed:was})
  assert.ok(!p.crash&&p.down===1.25)
  for(let i=0;i<120*1.3;i++)tick(p,c,u,step,true,()=>{},{classic:true})
  assert.ok(p.down===0&&!p.crash&&p.speed>2)
})

test('nothing jumps: loose skis slide to their place and to the boot, and a tumble runs out without a whip',()=>{
  for(const quick of [false,true])for(const how of [{kind:'tree',speed:14},{kind:'tree',speed:18},{kind:'ice',speed:25}]){
    const {r,c,run}=down(false,how,{quick,course:makeCourse(5,3,{},'free')}),s=r.crash
    let last=s.gear.map(g=>({...g})),roll=0,spin=0
    for(let i=0;i<120*60&&r.crash;i++){
      const phase=s.phase
      run(1/120,phase==='rest'||phase==='walk'?{tuck:true}:{})
      if(!r.crash)break
      s.gear.forEach((g,j)=>{
        const p=last[j]
        if(!g.on||!p.on)assert.ok(Math.hypot(g.x-p.x,g.d-p.d)<.3,`${how.speed} m/s: a ski jumps ${Math.hypot(g.x-p.x,g.d-p.d).toFixed(2)} m in ${s.phase}`)
        if(!g.on)assert.ok(Math.abs(g.y-c.heightAt(g.x,g.d))<1e-9,'on the snow')
        // It goes on where the boot is.
        if(g.on&&!p.on)assert.ok(Math.abs(Math.hypot(g.x-r.x,g.d-r.d)-.19)<.02,'under the boot')
        // At rest it is drawn where the walk goes to.
        if(!g.on&&phase==='walk')assert.ok(Math.hypot(g.x-g.at.x,g.d-g.at.d)<.01,'drawn where it lies')
      })
      if(s.phase!=='fall')spin=Math.max(spin,(s.roll-roll)*120)
      roll=s.roll;last=s.gear.map(g=>({...g}))
    }
    assert.ok(!r.crash&&spin<=11.01,`${how.speed} m/s: turned at ${spin.toFixed(1)} rad/s`)
  }
})
