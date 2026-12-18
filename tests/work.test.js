import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {spawn,step,still} from '../src/physics.js'
import {parseDay} from '../src/day.js'
import {makePack} from '../src/snowpack.js'
import {startWork,workView} from '../src/work.js'
import {lane,cat,darkness} from '../src/groomer.js'
import {site,reach} from '../src/rescue.js'

const course=(n,r,day='4-0')=>makeCourse(n,r,{},'free',parseDay(day))
// Drive a work run to its end with `drive(run,rider,tick)` at the controls.
function shift(kind,n,r,drive,{board=false,assist=true,day}={}){
  const c=course(n,r,day),rider=spawn(c,board),run=startWork(kind,c,rider),events=[]
  let fastest=0,slowest=Infinity
  for(let i=0;i<400000&&!rider.ended;i++){
    run.tick(rider,c,drive(run,rider,i),step,assist,(name,value)=>events.push(name==='work'?value.text:name))
    assert.ok(Number.isFinite(rider.x+rider.d+rider.y+rider.yaw+rider.speed+rider.pitch+rider.bank))
    fastest=Math.max(fastest,rider.speed)
    if(rider.time>20&&rider.d<c.length-5)slowest=Math.min(slowest,rider.speed)
  }
  assert.ok(rider.ended,c.name+' should end')
  return {c,rider,run,events,fastest,slowest,result:run.result()}
}
const count=(events,text)=>events.filter(e=>e.startsWith(text)).length

test('an ordinary ride has no work run',()=>{
  const c=course(0,0),r=spawn(c)
  assert.equal(startWork('',c,r),null)
  assert.equal(startWork(undefined,c,r),null)
  assert.equal(startWork('race',c,r),null)
  assert.equal(r.engine,undefined)
})
test('the grooming lane is the same every time and stays on the piste',()=>{
  for(const [n,r] of [[0,0],[0,4],[5,0],[3,1]]){
    const c=course(n,r),a=lane(c),b=lane(course(n,r))
    assert.deepEqual(Array.from(a.mid),Array.from(b.mid))
    assert.deepEqual(a.wands,b.wands)
    assert.equal(a.rows*a.across,startWork('groom',c,spawn(c)).total)
    assert.ok(a.rows>400&&a.rows<=1020,'one shift is at most the last kilometre')
    assert.ok(a.d0>a.start&&a.d1<c.length)
    for(let j=0;j<a.rows;j++){
      const d=a.d0+j+.5
      assert.ok(Math.abs(a.mid[j]-c.center(d))+cat.width/2<c.half(d)-1.2,'the tiller fits beside the bank')
      if(j)assert.ok(Math.abs(a.mid[j]-c.center(d)-a.mid[j-1]+c.center(d-1))<.25,'no kinks a tracked machine cannot follow')
    }
    assert.ok(a.wands.length>40)
    for(const w of a.wands){
      assert.ok(Math.abs(w.x-a.x(w.d))>cat.reach+1,'wands stand clear of the machine on the lane')
      assert.ok(Math.abs(w.x-c.center(w.d))<c.half(w.d))
    }
    assert.ok(a.wands.some(w=>w.side<0)&&a.wands.some(w=>w.side>0))
  }
  assert.notDeepEqual(Array.from(lane(course(0,0)).mid.slice(100,110)),Array.from(lane(course(0,2)).mid.slice(100,110)))
})
test('cover is counted only where the tiller has passed',()=>{
  const c=course(0,0),r=spawn(c),run=startWork('groom',c,r),l=run.lane
  assert.equal(run.kind,'groom')
  assert.equal(r.d,l.start)
  assert.equal(run.done,0,'the tiller starts above the lane')
  assert.equal(run.cover,0)
  // Parked square on the lane, the bar finishes one row and no more.
  const d=l.d0+200.5
  Object.assign(r,{d:d+cat.tiller,x:l.x(d),yaw:0})
  run.sweep(r)
  assert.ok(run.done>=l.across-1&&run.done<=l.across,'one row: '+run.done)
  const row=Math.floor(d-l.d0)
  for(let j=0;j<l.rows;j++)for(let i=0;i<l.across;i++)if(run.cells[j*l.across+i])assert.equal(j,row)
  // Again in the same place changes nothing.
  const before=run.done
  run.sweep(r)
  assert.equal(run.done,before)
  // Beside the lane it counts for nothing.
  Object.assign(r,{d:d+40+cat.tiller,x:l.x(d+40)+cat.width/2+2.6})
  run.sweep(r)
  assert.equal(run.done,before)
  // Half on, half off.
  Object.assign(r,{d:d+80+cat.tiller,x:l.x(d+80)+cat.width/2})
  run.sweep(r)
  assert.ok(run.done-before>=l.across/2-1&&run.done-before<=l.across/2+1)
  assert.ok(run.cover>0&&run.cover<1)
})
test('the tiller packs the snow it passes over',()=>{
  const c=course(0,0),r=spawn(c)
  c.pack=makePack()
  const run=startWork('groom',c,r)
  for(let i=0;i<120*40;i++)run.tick(r,c,run.pilot(r),step)
  const d=r.d-cat.tiller-6
  assert.ok(c.pack.read(run.lane.x(d),d).pack>0,'groomed')
  assert.equal(c.pack.read(c.center(d)+c.half(d)-.5,d).pack,0,'untouched at the piste edge')
  assert.ok(run.path.length>20&&run.path.every(p=>p.length===3))
})
test('a careful driver grooms nearly all of the lane, a careless one does not',()=>{
  for(const [n,r] of [[0,0],[0,4]]){
    const good=shift('groom',n,r,(run,rider)=>run.pilot(rider,1,.75))
    assert.ok(good.result.finished)
    assert.ok(good.result.cover>=93&&good.result.cover<=100,'careful: '+good.result.cover)
    assert.ok(good.rider.hits<=2,'careful knocks: '+good.rider.hits)
    assert.equal(good.result.jolts,0)
    assert.equal(good.result.time,good.rider.time)
    assert.ok(good.result.time>150&&good.result.time<240,'time '+good.result.time)
    assert.equal(good.rider.falls,0)
    assert.equal(count(good.events,'finish'),1)
    assert.equal(good.run.hud(),'Lane groomed '+Math.round(good.run.sofar)+'%')
    assert.match(good.run.summary(good.rider),/^Lane groomed \d+%/)
    // The same drive twice is the same result.
    assert.deepEqual(shift('groom',n,r,(run,rider)=>run.pilot(rider,1,.75)).result,good.result)
    const bad=shift('groom',n,r,(run,rider)=>run.pilot(rider,0,.75))
    assert.ok(bad.result.finished)
    assert.ok(bad.result.cover<75,'piste centre only: '+bad.result.cover)
    assert.ok(bad.rider.hits>5,'wands flattened: '+bad.rider.hits)
    assert.ok(count(bad.events,'Marker flattened')>5&&count(bad.events,'Off the lane')>0)
    assert.ok(bad.run.lane.wands.some(w=>w.down))
    assert.equal(bad.rider.falls,0)
    const idle=shift('groom',n,r,()=>({steer:0,tuck:true}),{assist:false})
    assert.ok(idle.result.cover<60,'hands off: '+idle.result.cover)
  }
})
test('the snowcat keeps between 6 and 20 km/h and never falls',()=>{
  const kmh=v=>v*3.6
  const fast=shift('groom',0,0,(run,rider)=>({...run.pilot(rider),tuck:true,brake:false}))
  assert.ok(kmh(fast.fastest)<=20.01&&kmh(fast.fastest)>19.5,'tuck: '+kmh(fast.fastest))
  assert.ok(kmh(fast.rider.top)<=20.01)
  const cruise=shift('groom',0,0,(run,rider)=>({...run.pilot(rider),tuck:false,brake:false}))
  assert.ok(Math.abs(kmh(cruise.fastest)-12)<.01,'cruise: '+kmh(cruise.fastest))
  assert.ok(cruise.result.time>fast.result.time+60)
  const slow=shift('groom',0,0,(run,rider)=>({...run.pilot(rider),tuck:true,brake:true}))
  assert.ok(Math.abs(kmh(slow.fastest)-6)<.01,'brake: '+kmh(slow.fastest))
  assert.ok(kmh(slow.slowest)>5.9||slow.rider.hits>0,'it does not stop on its own')
  // Jump does nothing and is swallowed so the rider model never leaves the snow.
  const hop=shift('groom',0,0,(run,rider)=>({...run.pilot(rider),jump:true}))
  assert.equal(hop.rider.maxAir,0)
  assert.equal(hop.rider.falls,0)
  assert.deepEqual(hop.result,shift('groom',0,0,(run,rider)=>run.pilot(rider)).result)
})
test('the bank and the wands stop the snowcat and count as hits',()=>{
  const side=shift('groom',0,0,(run,rider)=>({steer:rider.time<25?1:run.pilot(rider).steer,tuck:true}))
  assert.ok(count(side.events,'Into the bank')>=1)
  assert.ok(side.rider.hits>=1)
  assert.equal(side.rider.falls,0)
  assert.ok(side.result.finished,'it drives on afterwards')
  assert.ok(Math.abs(side.rider.x-side.c.center(side.rider.d))<=side.c.half(side.rider.d))
  // Straight at a wand.
  const c=course(0,0),r=spawn(c),run=startWork('groom',c,r),w=run.lane.wands[6],events=[]
  Object.assign(r,{d:w.d-12,x:w.x,yaw:0,speed:cat.cruise})
  for(let i=0;i<120*6&&!w.down;i++)run.tick(r,c,{steer:0},step,false,(name,value)=>events.push(name==='work'?value.text:name))
  assert.ok(w.down,'wand knocked flat')
  assert.equal(r.hits,1)
  assert.ok(r.speed<cat.cruise*.3)
  assert.equal(count(events,'Marker flattened'),1)
  for(let i=0;i<120*4;i++)run.tick(r,c,{steer:0},step,false)
  assert.equal(r.hits,1,'a flattened wand is hit once')
  assert.ok(r.speed>cat.cruise*.9,'and the machine moves off again')
})
test('the casualty waits at the same place every time, at the piste edge',()=>{
  let left=0,right=0
  for(const [n,r] of [[0,0],[0,2],[0,3],[0,4],[5,0],[5,4],[3,1],[8,3]]){
    const c=course(n,r,'1-0'),s=site(c)
    assert.deepEqual(site(course(n,r,'1-0')),s)
    assert.ok(s.d>c.length*.3&&s.d<c.length*.62,'part way down: '+s.d/c.length)
    const edge=Math.abs(s.x-c.center(s.d))
    assert.ok(edge<c.half(s.d)-1&&edge>c.half(s.d)-5,'at the edge, on the piste')
    assert.equal(Math.sign(s.x-c.center(s.d)),s.side)
    for(const roll of c.rolls)assert.ok(Math.abs(s.d-roll.d)>=40,'not on a roll')
    assert.ok(s.post.d>c.length&&Math.abs(s.post.x-c.center(s.post.d))<c.half(s.post.d))
    s.side<0?left++:right++
  }
  assert.ok(left&&right,'both sides of the piste are used')
})
test('a rescue is reached by stopping beside the casualty, then carried down',()=>{
  for(const board of [false,true])for(const [n,r] of [[0,0],[0,4]]){
    let loadedAt=0,seen=''
    const good=shift('rescue',n,r,(run,rider)=>{
      if(run.phase!==seen){seen=run.phase;if(seen==='load')loadedAt=rider.time}
      return run.pilot(rider,1)
    },{board,day:'1-0'})
    const {run,rider,result,events,c}=good,name=c.name+(board?' board':' ski')
    assert.equal(run.failed,'',name)
    assert.ok(result.finished,name)
    assert.ok(result.jolts<=2,name+' jolts '+result.jolts)
    assert.equal(result.cover,undefined)
    assert.equal(rider.falls,0)
    assert.ok(rider.top*3.6<=35,name+' top with the sled '+rider.top*3.6)
    assert.ok(run.approach>rider.top,'the way there is not held to the sled limit')
    // The clock runs through both phases and the loading in between.
    assert.ok(loadedAt>10&&result.time>loadedAt+reach.load+20,name+' time '+result.time)
    assert.equal(result.time,rider.time)
    assert.equal(count(events,'Loaded. Take it slowly.'),1)
    assert.equal(count(events,'Casualty ahead on the '+(run.site.side<0?'left':'right')),1)
    assert.equal(count(events,'finish'),1)
    assert.ok(events.indexOf('Loaded. Take it slowly.')>events.findIndex(e=>e.startsWith('Casualty ahead')))
    assert.match(run.hud(rider),/m left$/)
    assert.match(run.summary(),/jolt/)
  }
})
test('loading needs a near stop within a few metres',()=>{
  const c=course(0,0,'1-0'),r=spawn(c),run=startWork('rescue',c,r),s=run.site,events=[]
  const emit=(name,value)=>events.push(name==='work'?value.text:name)
  assert.equal(run.kind,'rescue')
  assert.equal(run.hud(r),'Casualty '+Math.round(s.d)+' m')
  // Passing close but fast does not load.
  Object.assign(r,{d:s.d-3,x:s.x-s.side*2,speed:9,yaw:0})
  run.tick(r,c,still(),step,true,emit)
  assert.equal(run.phase,'reach')
  // Slow but too far across the piste does not either.
  Object.assign(r,{d:s.d,x:s.x-s.side*(reach.near+2),speed:.5,yaw:0})
  run.tick(r,c,{steer:0,brake:true},step,true,emit)
  assert.equal(run.phase,'reach')
  assert.equal(run.loaded,false)
  // Slow and close does. The rider is held while the casualty is strapped in.
  Object.assign(r,{d:s.d-1,x:s.x-s.side*3,speed:1,yaw:0})
  run.tick(r,c,{steer:0,brake:true},step,true,emit)
  assert.equal(run.phase,'load')
  assert.ok(run.loaded)
  assert.equal(run.hud(r),'Loading')
  assert.equal(r.speed,0)
  const at=r.d,t=r.time
  for(let i=0;i<120*reach.load-2;i++)run.tick(r,c,{steer:1,tuck:true},step,true,emit)
  assert.equal(run.phase,'load')
  assert.equal(r.d,at)
  for(let i=0;i<4;i++)run.tick(r,c,still(),step,true,emit)
  assert.equal(run.phase,'carry')
  assert.ok(Math.abs(r.time-t-reach.load)<.05,'the clock keeps running while loading')
  assert.equal(run.result().finished,true)
  assert.ok(events.includes('Loaded. Take it slowly.'))
})
test('skiing past the casualty ends the run as not finished',()=>{
  for(const board of [false,true]){
    const past=shift('rescue',0,0,(run,rider)=>run.pilot(rider,0),{board,day:'1-0'})
    assert.equal(past.run.failed,'You skied past the casualty')
    assert.equal(past.result.finished,false)
    assert.equal(past.result.jolts,0)
    assert.equal(past.run.phase,'reach')
    const below=past.rider.d-past.run.site.d
    assert.ok(below>reach.past&&below<reach.past+2,'ended '+below+' m below')
    assert.equal(past.rider.result,past.rider.time)
    assert.ok(past.rider.top>10,'the finish panel shows the speed they went by at')
    assert.equal(count(past.events,'finish'),0)
    assert.equal(past.events.at(-1),'You skied past the casualty')
  }
})
test('a rough descent counts jolts, a gentle one does not',()=>{
  // Careful to the casualty, then no brakes at all.
  const rough=shift('rescue',0,4,(run,rider)=>run.pilot(rider,run.phase==='carry'?0:1),{day:'1-0'})
  assert.ok(rough.result.jolts>8,'no brakes: '+rough.result.jolts)
  assert.equal(count(rough.events,'Loaded.'),1)
  const flashes=rough.events.filter(e=>/ · jolt \d+$/.test(e))
  assert.equal(flashes.length,rough.result.jolts,'every jolt flashes on the HUD')
  flashes.forEach((e,i)=>assert.ok(e.endsWith('jolt '+(i+1))))
  assert.ok(count(rough.events,'Too fast')>0)
  assert.ok(rough.rider.top*3.6>48)
  assert.match(rough.run.hud(rough.rider),/^\d+ jolts · /)
  // Careful speed but the sled thrown from edge to edge.
  const thrown=shift('rescue',0,4,(run,rider,i)=>run.phase==='carry'?{steer:Math.sin(i/120*4.2)>0?1:-1,brake:rider.speed>12}:run.pilot(rider,1),{day:'1-0'})
  assert.ok(count(thrown.events,'Sharp turn')>0,'snapped turns jolt')
  // Tuck and jump do nothing with a sled in hand.
  const calm=shift('rescue',0,0,(run,rider)=>run.pilot(rider,1),{day:'1-0'})
  const keen=shift('rescue',0,0,(run,rider)=>({...run.pilot(rider,1),...run.phase==='carry'&&{tuck:true,jump:true}}),{day:'1-0'})
  assert.deepEqual(keen.result,calm.result)
  assert.equal(keen.rider.maxAir,calm.rider.maxAir)
})
test('a fall with the sled ends the run as not finished',()=>{
  for(const board of [false,true]){
    let t0=0
    const down=shift('rescue',0,2,(run,rider)=>{
      if(run.phase!=='carry'){t0=rider.time;return run.pilot(rider,1)}
      // Let it run, then a quick flick across: steering by hand the skis hold that line into the bank.
      return {steer:rider.time-t0>6&&rider.time-t0<6.35?1:0,brake:false}
    },{board,assist:false,day:'1-0'})
    assert.equal(down.rider.falls,1)
    assert.equal(down.run.failed,'You fell with the sled')
    assert.equal(down.result.finished,false)
    assert.ok(down.rider.d<down.c.length)
    assert.equal(count(down.events,'finish'),0)
  }
})
// What the views ask of the world, without a renderer.
function stage(c,mode='follow'){
  const scene=new T.Scene(),sky=new T.Group()
  const sun=new T.DirectionalLight('#fff',2.4),dome=new T.HemisphereLight('#fff','#888',1.1),fill=new T.DirectionalLight('#fff',.6)
  sky.add(sun,dome,fill)
  scene.add(sky)
  const w={scene,camera:new T.PerspectiveCamera(55,1.6,.1,4000),cameraMode:mode,time:0,calm:false,followAngle:0,
    rider:{root:new T.Group()},sky:{root:sky,sun},fx:{puffs:0,puff(){this.puffs++}},shown:0,present(){this.shown++}}
  return {w,scene,lights:[sun,dome,fill]}
}
const resources=root=>{
  const all=new Set()
  root.traverse(o=>{
    if(o.geometry)all.add(o.geometry)
    for(const m of [].concat(o.material||[])){all.add(m);if(m.map)all.add(m.map)}
  })
  return [...all]
}
test('the snowcat view follows the run and leaves nothing behind',()=>{
  for(const [day,mode] of [['4-0','follow'],['1-0','eyes'],['4-0','wide']]){
    const c=course(0,0,day),r=spawn(c),run=startWork('groom',c,r),{w,scene,lights}=stage(c,mode)
    const was=lights.map(l=>l.intensity),before=scene.children.length
    const view=workView(scene,c,run)
    assert.equal(scene.children.length,before+1)
    const made=resources(view.root)
    const gone=new Set()
    for(const o of made)o.addEventListener('dispose',()=>gone.add(o))
    assert.equal(view.lights.length,2)
    assert.equal(view.wands.count,run.lane.wands.length)
    let tris=0
    view.cat.traverse(o=>{if(o.isMesh)tris+=o.geometry.index.count/3})
    assert.ok(tris>300&&tris<4000,'a modest model: '+tris)
    for(let s=0;s<30;s++){
      for(let i=0;i<120;i++)run.tick(r,c,run.pilot(r,s>8?0:1),step)
      w.time+=1
      assert.equal(view.frame(w,1,r,false),true,'the snowcat draws the frame itself')
    }
    assert.equal(w.shown,30)
    assert.equal(w.rider.root.visible,false,'no rider on a grooming shift')
    assert.ok(Math.hypot(view.cat.position.x-r.x,view.cat.position.z+r.d)<1e-9)
    assert.equal(view.cord.geometry.drawRange.count,view.laid*8*6)
    assert.ok(view.laid>=run.path.length-1&&view.laid>60,'corduroy rows: '+view.laid)
    assert.equal(view.fallen,run.lane.wands.filter(m=>m.down).length)
    assert.ok(view.fallen>0)
    assert.ok(w.fx.puffs>10)
    const cam=w.camera.position
    assert.ok(cam.y>c.heightAt(cam.x,-cam.z)+1.5,'camera above the snow')
    if(mode==='eyes')assert.ok(Math.hypot(cam.x-r.x,cam.z+r.d)<2.5,'in the cab')
    else assert.ok(-cam.z<r.d-8,'behind the machine')
    // After the last lift the sun is off the piste. Midday is left alone.
    const dim=lights.map(l=>l.intensity)
    if(day==='4-0')dim.forEach((k,i)=>assert.ok(k<was[i]))
    else assert.deepEqual(dim,was)
    view.dispose()
    assert.deepEqual(lights.map(l=>l.intensity),was,'daylight restored')
    assert.equal(scene.children.length,before)
    assert.equal(gone.size,made.length,'every geometry, material and texture disposed')
    let left=0
    scene.traverse(o=>{left+=!!(o.isSpotLight||o.isInstancedMesh||o.isPoints)})
    assert.equal(left,0)
  }
  assert.equal(darkness(course(5,0,'')),1,'polar night')
  assert.ok(darkness(course(0,0,'1-0'))<darkness(course(0,0,'4-0')))
})
test('the rescue view shows the casualty, then the loaded sled ahead of the rider',()=>{
  for(const board of [false,true]){
    const c=course(0,0,'1-0'),r=spawn(c,board),run=startWork('rescue',c,r),{w,scene}=stage(c),s=run.site
    const before=scene.children.length,view=workView(scene,c,run),made=resources(view.root)
    const gone=new Set()
    for(const o of made)o.addEventListener('dispose',()=>gone.add(o))
    w.camera.position.set(r.x,r.y+3,-r.d+7)
    assert.equal(view.frame(w,1/60,r,false),false,'the ordinary ride frame draws')
    assert.ok(view.hurt.visible&&!view.load.visible)
    assert.ok(Math.hypot(view.hurt.position.x-s.x,view.hurt.position.z+s.d)<1e-9)
    assert.ok(Math.hypot(view.sled.position.x-s.sled.x,view.sled.position.z+s.sled.d)<1e-9,'the sled waits by the casualty')
    assert.equal(w.rider.root.visible,true)
    while(run.phase!=='carry'&&!r.ended)run.tick(r,c,run.pilot(r,1),step)
    for(let i=0;i<120*8;i++){
      run.tick(r,c,run.pilot(r,1),step)
      if(i%2===0){
        w.followAngle=r.yaw
        w.camera.position.set(r.x-Math.sin(r.yaw)*7,r.y+3,-r.d+Math.cos(r.yaw)*7)
        view.frame(w,1/60,r,false)
      }
    }
    assert.ok(!view.hurt.visible&&view.load.visible)
    const p=view.sled.position,ahead=(p.x-r.x)*Math.sin(r.yaw)+(-p.z-r.d)*Math.cos(r.yaw)
    assert.ok(ahead>1.8&&ahead<2.6,'sled in front: '+ahead)
    assert.ok(Math.abs(p.y-c.heightAt(p.x,-p.z))<.05,'on the snow')
    // The chase camera steps out to one side so the sled is not hidden.
    const cam=w.camera.position,aside=(cam.x-r.x)*Math.cos(r.yaw)+(cam.z+r.d)*Math.sin(r.yaw)
    assert.ok(Math.abs(aside)>1.2,'camera over the shoulder: '+aside)
    view.dispose()
    assert.equal(scene.children.length,before)
    assert.equal(gone.size,made.length)
  }
})
