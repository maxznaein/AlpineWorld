import test from 'node:test'
import assert from 'node:assert/strict'
import {skiEdit,filmShot,lenses} from '../src/ski-film.js'
import {liftVolumes,clearBoom} from '../src/film-clearance.js'
import {replayTape} from '../src/replay.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,step,still} from '../src/physics.js'
const tape=(duration,fn,start=0)=>{
  const t=replayTape();for(let n=0;n<=Math.round(duration*20);n++){const s=start+n/20;t.sample({contact:true,speed:12,edge:0,x:0,y:0,d:n*.55,...fn?.(s),time:s},true)}
  t.seal({time:start+duration});return t
}
const level={heightAt:()=>0,direction:()=>0}
test('a real timed highlight seeks to action, has smooth slow motion and runs exactly 20 viewer seconds',()=>{
 const t=tape(90,s=>s>48&&s<53?{contact:false,spinVelocity:4,jump:3}:{})
 const e=skiEdit(t);assert.equal(e.duration,20);assert.ok(e.start<48&&e.end>53)
 const speeds=Array.from({length:199},(_,i)=>(e.sourceAt((i+1)*.1)-e.sourceAt(i*.1))*10)
 assert.ok(Math.min(...speeds)<.5);assert.ok(Math.max(...speeds)>.98);assert.ok(speeds.every(x=>x>.44&&x<1.001))
 assert.ok(Math.max(...speeds.slice(1).map((x,i)=>Math.abs(x-speeds[i])))<.31)
 assert.equal(e.sourceAt(21),e.end);assert.equal(e.sourceAt(-1),e.start)
 assert.equal(new Set(e.shots.map(s=>s.rig)).size,4);for(const shot of e.shots)assert.ok(shot.end-shot.start>=2.69)
})
test('short or offset runs do not manufacture missing footage; unsealed tape cannot be screened',()=>{
 assert.equal(skiEdit(replayTape()),null)
 const e=skiEdit(tape(3,()=>({}),12));assert.ok(Math.abs(e.duration-3)<1e-6);assert.equal(e.start,12);assert.equal(e.end,15)
 assert.equal(e.shots.length,1);assert.equal(e.shotAt(40),e.shots[0])
})
test('tripod and low pass are stationed by the actual recorded track; drift is subtle and calm mode stationary',()=>{
 const e=skiEdit(tape(60)),cut=e.shots[1],base={x:0,d:cut.anchor.d,y:0,yaw:0}
 const s=filmShot(level,base,cut,1.5,3,[],true),m=filmShot(level,{...base,d:base.d+3},cut,1.5,3.4,[],true)
 assert.equal(s.x,m.x);assert.equal(s.z,m.z);assert.ok(s.fov<25)
 const low=filmShot(level,base,cut,.46,3.4,[],false,2);assert.ok(low.y<1);assert.ok(low.fov>=48)
 const drone=filmShot(level,base,cut,1.5,3,[],true,0),heli=filmShot(level,base,cut,1.5,3,[],true,3)
 assert.ok(heli.y>drone.y+8);assert.equal(lenses.length,4)
})
test('film boom retracts before a ridge, tree, hut and suspended cable (can also pass underneath)',()=>{
 const a={x:0,d:0,y:1.5},b={x:0,d:15,y:2}
 const ridge=clearBoom({heightAt:(_,d)=>d>3&&d<5?3:0},a,b);assert.ok(ridge.d<3)
 for(const p of [{x:0,d:7,r:.6,h:14},{x:0,d:7,r:3,h:5}]){
   const s=clearBoom({...level,solids:{view:[p]}},a,b)
   assert.ok(s.d>0&&s.d<7-p.r);assert.ok(s.y>.4)
 }
 const rope=[{x:0,d:7,bottom:5,top:8,r:3}]
 assert.deepEqual(clearBoom(level,a,b,rope),b)
 assert.ok(clearBoom(level,{...a,y:6},{...b,y:6},rope).d<4)
})
test('actual summit crossing and tower envelope are cached per loaded lift',()=>{
 const c={heightAt:()=>0},one={x:0,y:8,z:0},two={x:10,y:8,z:-10}
 const w={c,lift:{ends:[one,two],sample:t=>({x:10*t,y:8,z:-10*t})}}
 const p=liftVolumes(w);assert.ok(p.length>45);assert.equal(liftVolumes(w),p)
 assert.ok(p.some(s=>s.bottom<1&&s.top>6));assert.ok(p.every((s,i)=>!i||s.d>=p[i-1].d))
})
test('all four camera types stay finite, above a real piste and on the same recorded run',()=>{
 const c=makeCourse(0,1,{},'free'),r=spawn(c),t=replayTape();t.sample(r,true)
 for(let i=0;i<9500&&!r.ended;i++){tick(r,c,still(),step,true);t.sample(r)}t.seal(r)
 const e=skiEdit(t),before=JSON.stringify(r)
 for(let u=0;u<e.duration;u+=.23)for(let k=0;k<4;k++){
   const p=t.pose(e.sourceAt(u)),cam=filmShot(c,p,e.shotAt(u),.46,u,[],false,k)
   assert.ok([cam.x,cam.y,cam.z,cam.fov].every(Number.isFinite));assert.ok(cam.y>c.heightAt(cam.x,-cam.z));assert.equal(cam.az,-p.d)
 }
 assert.equal(JSON.stringify(r),before)
})
