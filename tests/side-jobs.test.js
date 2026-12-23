import test from 'node:test'
import assert from 'node:assert/strict'
import {createPass} from '../src/lifts.js'
import {editor,pass} from '../src/ui.js'
import {Rider,colors,defaultSkier,defaultBoard} from '../src/rider.js'
import {createSideJobs,SideJob,kinds,lines,jobsKey,extras} from '../src/side-jobs.js'
import {RescueRun} from '../src/rescue.js'
import * as T from 'three'
import {SideView} from '../src/side-jobs-view.js'
import {roamRide} from '../src/roam.js'
import {propsOf} from '../src/scenery.js'
import {colliders} from '../src/solids.js'
import {solidsOf} from '../src/signage.js'
import {makeCourse,mountains} from '../src/trails.js'
import {spawn,step,tick} from '../src/physics.js'
const {atan,hypot,max,min,sign,sqrt,abs}=Math

const memory=(seed={})=>{
  const data=new Map(Object.entries(seed))
  return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}
}
const rescue=c=>new RescueRun(c)
const course=(n,r)=>{
  const c=makeCourse(n,r,{},'free')
  c.solids=colliders(c,propsOf(c),solidsOf(c))
  return c
}
const built=new Map(),at=(n,r)=>built.get(n+'-'+r)??built.set(n+'-'+r,course(n,r)).get(n+'-'+r)
// Steers for a point and is down to `slow` there.
const toward=(r,c,p,slow)=>{
  const left=p.d-r.d,far=left>60,x=far?c.center(r.d+25):p.x-(p.inset||0)
  return {steer:max(-1,min(1,atan((x-r.x)/(far?25:max(6,left)))*2.2-r.yaw*1.2)),brake:r.speed>sqrt(2*3*max(0,left-3))+slow,tuck:!far&&left>6&&r.speed<2,jump:false}
}
const helper=(j,r,c)=>{
  const cruise=(v,x=c.center(r.d+20))=>({steer:max(-1,min(1,atan((x-r.x)/20)*2.2-r.yaw*1.2)),brake:r.speed>v,tuck:r.speed<2,jump:false})
  if(j.phase!=='go')return j.kid&&j.phase==='go'?cruise(8):cruise(14)
  if(j.kind==='hurt')return j.rescue.pilot(r,1)
  if(j.kind==='child')return j.met?cruise(7):toward(r,c,{...j.at,inset:j.at.side*2},1)
  if(j.kind==='lost')return toward(r,c,j.held?{...j.owner,inset:j.owner.side*2.5}:j.at,j.held?1:9)
  if(j.kind==='photo')return {...cruise(13),jump:abs(j.at.d-10-r.d)<1}
  return r.d>j.fence.d0-60?cruise(6,c.center(r.d+20)+j.at.side*(c.half(r.d+20)-2.5)):cruise(12)
}
// One free roam run with a side job on it. `drive` steers; returns what was said and the rider.
function lap(c,kind,{yes=true,drive=helper,n=0}={}){
  const jobs=createSideJobs(memory({[jobsKey]:JSON.stringify({next:n*5+kinds.indexOf(kind)})}),rescue),r=spawn(c,false),said=[],heard=[]
  const slope=roamRide(c,(name,v)=>{heard.push(name);if(name==='work')said.push(v.text)},jobs.tick)
  const j=jobs.begin(c)
  let base=0,fastest=0
  for(let i=0;i<900/step;i++){
    if(j.phase==='offer')jobs.answer(yes)
    const past=r.d>c.length+30
    if(slope.step(r,past?{steer:0,brake:true,tuck:false,jump:false}:drive(j,r,c),step,true,{}))base++
    fastest=max(fastest,r.speed)
    if(past&&r.speed<.1&&!(j.phase==='go'&&j.kid&&j.met))break
  }
  return {jobs,j,r,said,heard,base,fastest}
}

test('all five jobs can be done on an easy, a middle and a hard run, and the run still ends once at its base',()=>{
  const seen=new Set()
  for(const [n,r] of [[0,0],[3,3],[8,4]])for(const kind of kinds)for(const k of [0,1]){
    const c=at(n,r),{jobs,j,r:rider,said,base,fastest}=lap(c,kind,{n:k})
    if(j.kind!==kind){assert.equal(kind,'net','only a run without nets may skip a kind');continue}
    assert.equal(j.phase,'done',[n,r,kind,k,said.at(-1),rider.d|0,j.at.d|0].join(' '))
    assert.equal(jobs.state.done[kind],1)
    assert.equal(base,1);assert.equal(rider.ended,false)
    assert.ok(abs(rider.top-fastest)<.2,kind+' keeps the top speed of the day')
    seen.add(kind)
  }
  assert.equal(seen.size,5)
})
test('no, and no answer, leave the ride exactly as it is without side jobs',()=>{
  const c=at(0,0),plain=drive=>{
    const r=spawn(c,false),s=roamRide(c)
    for(let i=0;i<60/step;i++)s.step(r,drive(null,r,c),step,true,{})
    return r
  }
  const drive=(j,r)=>({steer:max(-1,min(1,atan((c.center(r.d+20)-r.x)/20)*2.2-r.yaw*1.2)),brake:false,tuck:true,jump:false}),want=plain(drive)
  for(const kind of kinds)for(const yes of [false,null]){
    const jobs=createSideJobs(memory({[jobsKey]:JSON.stringify({next:kinds.indexOf(kind)})}),rescue),r=spawn(c,false),s=roamRide(c,()=>{},jobs.tick),j=jobs.begin(c)
    let offered=false
    for(let i=0;i<60/step;i++){
      if(j.phase==='offer'){offered=true;if(yes===false)jobs.answer(false)}
      s.step(r,drive(j,r),step,true,{})
    }
    assert.ok(offered);assert.equal(j.phase,'over')
    for(const k of ['x','d','y','speed','top','time','falls'])assert.equal(r[k],want[k],kind+' '+k)
    assert.deepEqual(Object.values(jobs.state.done),[0,0,0,0,0])
  }
})
test('riding straight past, or falling with the sled, ends the job kindly and never the run',()=>{
  const c=at(0,0),past=(j,r)=>({steer:max(-1,min(1,atan((c.center(r.d+20)-r.x)/20)*2.2-r.yaw*1.2)),brake:false,tuck:false,jump:false})
  for(const kind of kinds){
    const {j,r,said,base}=lap(c,kind,{drive:past,n:1})
    if(kind==='lost'||kind==='photo'||kind==='hurt'||kind==='child')assert.equal(j.phase,'over',kind)
    if(j.phase==='over')assert.equal(said.at(-1),j.say(4))
    assert.equal(base,1);assert.ok(r.d>c.length)
  }
  // Down with the sled.
  const jobs=createSideJobs(memory(),rescue),r=spawn(c,false),s=roamRide(c,()=>{},jobs.tick),j=jobs.begin(c)
  for(let i=0;i<300/step&&j.rescue.phase!=='carry';i++){jobs.answer(true);s.step(r,helper(j,r,c),step,true,{})}
  r.falls++
  j.rescue.fail(r,'You fell',()=>{})
  s.step(r,{steer:0,brake:false,tuck:false,jump:false},step,true,{})
  assert.equal(j.phase,'over');assert.equal(r.ended,false);assert.ok(j.left,'the sled stays where it was')
})
test('every run of every mountain has room for every job but the net, on the piste and well after the offer',()=>{
  for(let n=0;n<mountains.length;n++)for(let r=0;r<mountains[n].all.length;r++){
    const c=makeCourse(n,r,{},'free')
    for(const kind of kinds)for(const k of [0,1,5,6]){
      const j=new SideJob(c,kind,k,rescue)
      if(kind==='net'){assert.equal(j.at,undefined);continue}
      for(const p of [j.at,j.owner,j.home].filter(Boolean))assert.ok(abs(p.x-c.center(p.d))<c.half(p.d)&&p.d<c.length+80,kind)
      assert.ok(j.at.d>250&&j.at.d<c.length-60,[n,r,kind,j.at.d|0].join(' '))
    }
  }
})
test('the jobs take turns, only an offered one uses its turn, and a broken or full storage is no trouble',()=>{
  const store=memory({'alpineworld.roamlog.v1':'x','alpineworld.player':'y'}),c=at(0,0),order=[]
  for(let i=0;i<6;i++){
    const jobs=createSideJobs(store,rescue),j=jobs.begin(c),r=spawn(c,false)
    assert.equal(jobs.begin(c).kind,j.kind,'not offered yet: still the same turn')
    for(let t=0;t<60/step&&jobs.job.phase==='wait';t++)jobs.tick(r,c,{steer:0,brake:r.speed>9,tuck:false,jump:false},step,true,()=>{},{})
    assert.equal(jobs.job.phase,'offer')
    order.push(j.kind)
  }
  assert.deepEqual(order,[...kinds,'hurt'])
  assert.deepEqual([...store.data.keys()],['alpineworld.roamlog.v1','alpineworld.player',jobsKey],'one new key')
  assert.equal(store.data.get('alpineworld.player'),'y')
  for(const bad of ['','{','null','[]','{"next":-4,"done":{"hurt":"9"}}']){
    const s=createSideJobs({getItem:()=>bad,setItem(){throw Error('full')}},rescue)
    assert.equal(s.state.next,0);assert.equal(s.begin(c).kind,'hurt')
  }
  for(const k of kinds)assert.equal(lines[k].length,5)
})

test('what a job sets out is at most four draws, drawn by the crowd, and all of it goes with the run',()=>{
  const c=at(3,3),w={camera:new T.PerspectiveCamera(),cameraMode:'follow',followAngle:0}
  for(const kind of kinds)for(const k of [0,5]){
    const j=new SideJob(c,kind,k,rescue),scene=new T.Scene(),v=new SideView(scene,c,j),r=spawn(c,false)
    for(const phase of ['go','done'])for(const p of [j.at,j.owner,j.home].filter(Boolean)){
      j.phase=phase;r.d=p.d-6;r.x=p.x;r.y=c.heightAt(r.x,r.d)
      v.frame(w,1/60,r,false)
      let draws=0;v.root.traverseVisible(o=>{if(o.isMesh&&o.count!==0)draws++})
      assert.ok(draws>0&&draws<=4,kind+' '+draws)
    }
    const things=new Set();let gone=0
    v.root.traverse(o=>{if(o.isMesh){things.add(o.geometry);things.add(o.material)}})
    for(const o of things)o.addEventListener('dispose',()=>gone++)
    v.dispose()
    assert.equal(gone,things.size);assert.equal(scene.children.length,0)
  }
})
test('once the sled is handed over it stays, and the camera glides back',()=>{
  const c=at(0,0),j=new SideJob(c,'hurt',0,rescue),v=new SideView(new T.Scene(),c,j),r=spawn(c,false),w={camera:new T.PerspectiveCamera(),cameraMode:'follow',followAngle:0}
  r.d=c.length+20;j.phase='done';j.rescue.phase='carry'
  const frame=()=>{w.camera.position.set(r.x,r.y+3,-r.d+6);v.frame(w,1/60,r,false);return w.camera.position.x-r.x}
  let side=0;for(let i=0;i<200;i++)side=frame()
  assert.ok(Math.abs(side)>1)
  j.left={...r};const sled=v.rescue.sled.position.clone()
  assert.ok(Math.abs(frame()-side)<.15,'no jump')
  r.d+=10;for(let i=0;i<200;i++)side=frame()
  assert.ok(Math.abs(side)<.05);assert.ok(v.rescue.sled.position.distanceTo(sled)<.5)
})

test('stamps open extra colours, and nothing that was open before is locked or renumbered',()=>{
  const c=at(0,0),store=memory(),jobs=createSideJobs(store,rescue)
  assert.equal(jobs.stamps,0);assert.equal(jobs.putOn(false,0),false)
  assert.deepEqual(jobs.dress(defaultSkier,false),{...defaultSkier,extra:{}},'no stamps: the same look')
  // Every ordinary colour can still be picked with no stamp at all.
  for(const board of [false,true]){
    const html=editor(board,board?defaultBoard:defaultSkier,false,jobs)
    for(const k in colors)for(const i of colors[k].keys())assert.match(html,new RegExp('data-do="color:'+k+':'+i+'"[^>]*aria-pressed="(true|false)">'))
    assert.equal(html.match(/ disabled>/g).length,extras.length)
  }
  const names=Object.values(colors).flat(),needs=extras.map(e=>e[3])
  for(const [k,name,hex] of extras){assert.ok(colors[k]);assert.ok(!names.some(n=>n[0]===name||n[1]===hex),name+' is new')}
  assert.deepEqual(needs,[...needs].sort((a,b)=>a-b));assert.equal(new Set(needs).size,needs.length)
  // One job done, by the real rules: one stamp, the first colour.
  jobs.begin(c);jobs.job.phase='go';jobs.job.rescue.phase='carry'
  const r=spawn(c,false);r.d=c.length+9;r.x=c.center(r.d);r.y=r.ground=c.heightAt(r.x,r.d)
  jobs.tick(r,c,{steer:0,brake:true,tuck:false,jump:false},step,true,()=>{},{})
  assert.equal(jobs.stamps,1);assert.match(jobs.job.stamped,/Rosehip/)
  assert.ok(jobs.putOn(false,0));assert.equal(jobs.putOn(false,1),false,'two stamps needed')
  assert.equal(new Rider(new T.Scene(),false,jobs.dress(defaultSkier,false)).colors.jacket,extras[0][2])
  assert.deepEqual(jobs.dress(defaultBoard,true).extra,{},'skis and board are dressed apart')
  assert.match(pass(createPass(memory(),mountains).view(),jobs),/1 stamp</)
  // Kept for next time, taken off again, and a forged save opens nothing.
  const again=createSideJobs(store,rescue)
  assert.equal(again.worn(false,'jacket'),extras[0])
  again.takeOff(false,'jacket');assert.deepEqual(createSideJobs(store,rescue).state.worn,[{},{}])
  const forged=createSideJobs(memory({[jobsKey]:JSON.stringify({done:{hurt:1},worn:[{jacket:11,deck:0,skin:'x'},null]})}),rescue)
  assert.deepEqual(forged.state.worn,[{},{}])
  assert.deepEqual([...store.data.keys()],[jobsKey])
})
