import test from 'node:test'
import assert from 'node:assert/strict'
import {replayTape,replayShot,replaySpeed,createReplay} from '../src/replay.js'
import {makeCourse} from '../src/trails.js'
import {openCourse,lines} from '../src/open-mountain.js'
import {spawn,tick,step,still,tumble} from '../src/physics.js'
import {pose as fallPose} from '../src/crash.js'
import {ghostState} from '../src/goals.js'

const c=makeCourse(0,1,{},'free'),r0=()=>spawn(c)
test('session tape starts empty and snapshots genuine physics, never the save/ghost data',()=>{
  const t=replayTape(),r=r0()
  assert.equal(t.pose(0),null);t.sample(r,true)
  for(let i=0;i<180;i++){tick(r,c,{steer:.2},step,true);t.sample(r)}
  const trace=JSON.stringify(r.trace),v=JSON.stringify(r)
  t.seal(r);assert.equal(t.ready,true);assert.ok(t.length>=29&&t.length<=35)
  for(const at of [0,.01,.06,.9,1.45,1e3]){const p=t.pose(at);assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.time));assert.notEqual(p,r)}
  assert.equal(JSON.stringify(r),v);assert.equal(JSON.stringify(r.trace),trace);assert.ok(t.bytes<35*1024)
  const n=t.length;t.sample({...r,time:1e6},true);assert.equal(t.length,n)
})
test('whole descent retained even when a very long run is thinned',()=>{
  const t=replayTape(128),r=r0()
  for(let i=0;i<=8000;i++){r.time=i/10;r.d=i*.4;t.sample(r)}
  t.seal(r);assert.equal(t.duration,800);assert.equal(t.pose(0).d,0);assert.equal(t.pose(800).d,3200)
  assert.ok(t.length<=128);for(let i=0;i<800;i+=3)assert.ok(Math.abs(t.pose(i).d-i*4)<.001)
})
test('switch, continuous spin, inverted axis and grab remain distinct; no unwind at touchdown',()=>{
  const t=replayTape(),r={...r0(),board:true,time:1,spin:6,flip:5.9,spinVelocity:4,flipVelocity:5,axis:3,grabKind:2,grab:1,contact:false}
  t.sample(r,true);t.sample({...r,time:1.1,contact:true,spin:0,flip:0,spinVelocity:0,flipVelocity:0,switch:true,grab:0},true);t.seal({...r,time:1.2,switch:true,contact:true,spin:0,flip:0})
  const p=t.pose(1.05);assert.ok(p.spin>=6&&p.flip>=5.9);assert.equal(p.axis,3);assert.equal(p.grabKind,2);assert.equal(p.switch,0);assert.equal(t.pose(1.11).switch,1);assert.equal(t.pose(1.11).flip,0)
})
test('downhill falls, recovery phase and released skis are copied by value',()=>{
  const t=replayTape(),r=r0();r.time=1;r.speed=26;tumble(r,1,()=>{},{kind:'land',speed:26});assert.ok(r.crash)
  r.crash.phase='slide';r.crash.gear=[{side:1,x:1,d:12,y:22,yaw:.2,pitch:0,bank:0,on:false}]
  r.crash.t=.1;t.sample(r,true);r.time=1.1;r.crash.t=.2;t.sample(r,true)
  r.crash.gear[0].x=999;r.time=1.2;r.crash=null;t.seal(r)
  const p=t.pose(1.05)
  assert.ok(Math.abs(p.crash.t-.15)<.001);assert.equal(p.crash.gear[0].x,1);assert.deepEqual(fallPose(p).off,[0,1]);assert.ok(fallPose(p).on>0)
  assert.equal(t.pose(10).crash,null)
})
test('motion changes at the real airborne and fall samples, not gate or score events',()=>{
  assert.equal(replaySpeed({contact:false}),.45)
  assert.equal(replaySpeed({contact:true,down:1,crash:{phase:'roll'}}),.45)
  assert.equal(replaySpeed({contact:true,down:1,crash:{phase:'walk'}}),1)
  assert.equal(replaySpeed({contact:true,down:0}),1)
})
test('camera posts are fixed within a section, all lenses clear terrain and look at the athlete',()=>{
  for(const ar of [.52,1.66])for(const d of [1,45,190,c.length-4]){
    const r={...r0(),x:c.center(d),d,y:c.heightAt(c.center(d),d),time:3}
    for(const k of [-1,0,1,2]){const s=replayShot(c,r,k,ar);assert.ok([s.x,s.y,s.z,s.ax,s.ay,s.az,s.fov].every(Number.isFinite))
      assert.ok(s.y>=c.heightAt(s.x,-s.z)+.35);assert.equal(s.ax,r.x);assert.equal(s.az,-r.d)
      for(let i=1;i<12;i++){const u=i/12;assert.ok(s.y*(1-u)+s.ay*u>c.heightAt(s.x*(1-u)+s.ax*u,-s.z*(1-u)-s.az*u))}
    }
    const a=replayShot(c,r,0,ar),b=replayShot(c,{...r,d:d+1},0,ar);assert.equal(a.x,b.x);assert.equal(a.z,b.z)
  }
  let r={...r0(),time:8,d:100};assert.equal(replayShot(c,r,-1,1.6).which,1);assert.equal(replayShot(c,{...r,d:c.length-9},-1,1.6).which,2)
})
test('a new descent replaces the old session tape; incomplete and mismatched-course recordings cannot open',()=>{
  const tv=createReplay(),world={time:0,c}
  let r=r0();tv.start(world,c,r);assert.equal(tv.begin(world,c,()=>{}),false)
  for(let i=0;i<30;i++){r.time+=.03;tv.sample(r)}tv.finish(r)
  assert.equal(tv.tape.ready,true);assert.equal(tv.begin(world,{...c},()=>{}),false)
  const old=tv.tape;tv.start(world,c,r0());assert.notEqual(old,tv.tape);assert.equal(tv.tape.ready,false)
})

test('a complete real Cork 720 keeps its inverted body, spin and clean landing on the film',()=>{
  const c=makeCourse(0,1,{},'park'),r=spawn(c),K=c.kicker,t=replayTape(),u=still()
  let airAt=null,landed=null,inverted=null
  t.sample(r,true)
  for(let i=0;i<90000&&!r.ended;i++){
    const before=K.d-r.d
    u.tuck=before>3&&before<120;u.brake=false;u.steer=0
    if(before<=2.5&&before>-3){u.tuck=true;u.steer=1}
    if(airAt!==null&&!r.contact)u.steer=r.time-airAt<1.55?1:0
    const was=r.contact,len=t.length
    tick(r,c,u,step,true,(e,v)=>{if(e==='style'&&r.d>K.d&&!landed)landed=v})
    if(was&&!r.contact&&r.d>K.d-1&&r.d<K.d+3)airAt=r.time
    t.sample(r)
    if(t.length!==len&&!r.contact&&Math.abs(r.flip)>2.8&&Math.abs(r.flip)<3.5)
      inverted={time:r.time,x:r.x,y:r.y,d:r.d,spin:r.spin,flip:r.flip,axis:r.axis}
  }
  t.seal(r)
  assert.equal(landed.name,'Cork 720');assert.equal(landed.landing,'clean')
  assert.ok(inverted,'physics passed upside down at a recorded frame')
  const actual=t.pose(inverted.time+.00001)
  for(const k of ['x','y','d','spin','flip'])assert.ok(Math.abs(actual[k]-inverted[k])<.003,k)
  assert.equal(actual.axis,inverted.axis);assert.equal(actual.contact,0);assert.equal(replaySpeed(actual),.45)
  assert.equal(t.pose(t.duration).contact,1);assert.equal(t.pose(t.duration).flip,0)
})

test('on the open mountain the cameras stand by the piste under the rider, whichever it is',()=>{
  const open=openCourse()
  for(const q of lines)for(const u of [.2,.5,.8]){
    const i=Math.round(q.count*u),d=q.from+(q.to-q.from)*i/(q.count-1),r={x:q.cx[i],d,y:open.heightAt(q.cx[i],d),time:1+d,contact:true}
    for(const which of [0,1,2]){const s=replayShot(open,r,which,1.6);assert.ok(Math.hypot(s.x-r.x,-s.z-d)<110,`${q.name} ${which}: ${s.x-r.x}`)}
  }
})
test('a heading a whole turn on is not a spin on the tape; getting up is watched at its own pace',()=>{
  const t=replayTape(),r={...r0(),time:1,yaw:6.2,contact:true}
  t.sample(r,true);t.sample({...r,time:1.1,yaw:-.1},true);t.seal({...r,time:1.2,yaw:-.1})
  assert.ok(Math.abs(Math.sin(t.pose(1.05).yaw))<.15&&Math.cos(t.pose(1.05).yaw)>.9)
  const c=makeCourse(0,1,{},'free'),s=ghostState([[0,0,0,620,0],[0,100,0,-10,0]],.05,c)
  assert.ok(Math.cos(s.yaw)>.9,'nor for a ghost')
  const crash=phase=>({contact:true,down:.9,crash:{phase}})
  assert.deepEqual(['grab','slide','up','clickin','turn'].map(p=>replaySpeed(crash(p))),[.45,.45,1,1,1])
})
