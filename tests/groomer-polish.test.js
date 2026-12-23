import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Snowcat,GroomRun,cat,trackPose} from '../src/groomer.js'
import {makeCourse} from '../src/trails.js'
import {spawn} from '../src/physics.js'
import {parseDay} from '../src/day.js'
import {afterDark} from '../src/work.js'

test('snowcat tread follows two straights and wheel curves without a wrap jump',()=>{
  const a=trackPose(1),b=trackPose(1.5),c=trackPose(6),d=trackPose(6.5)
  assert.equal(a.y,b.y,'top is straight');assert.equal(d.y,c.y,'bottom is straight')
  assert.equal(a.z-b.z,.5,'top moves forward');assert.equal(d.z-c.z,.5,'ground track moves rearward at drive speed')
  assert.ok(Math.hypot(trackPose(-.005).y-trackPose(.005).y,trackPose(-.005).z-trackPose(.005).z)<.011)
  let last=trackPose(0)
  for(let s=.025;s<35;s+=.025){
    const now=trackPose(s)
    assert.ok(Math.hypot(now.y-last.y,now.z-last.z)<.0251,'link jumps at '+s)
    assert.ok(now.y>.05&&now.y<.83&&Math.abs(now.z)<2.48)
    last=now
  }
})

test('snowcat work lights, tool size and the instance budget stay local to the artwork',()=>{
  const c=makeCourse(0,0,{},'free',parseDay('4-4')),scene=new T.Scene(),r=spawn(c)
  const work=new GroomRun(c).begin(r),v=new Snowcat(scene,c,work)
  const meshes=v.cat.children.filter(o=>o.isMesh)
  assert.ok(meshes.length<=9,'body, blade, tiller, lights and links as before; at most four more: glass, wheels, beacon, beams')
  assert.ok(meshes.reduce((n,m)=>n+m.geometry.index.count/3*(m.count||1),0)<6600,'submitted triangle budget, including every instance')
  assert.equal(v.lights.length,2)
  assert.ok(v.lights.every(o=>o.parent===v.cat&&o.target.parent===v.cat&&o.intensity>0))
  for(const [[mesh,z],half] of [[v.hung[0],cat.reach],[v.hung[1],cat.width/2]]){
    mesh.geometry.computeBoundingBox()
    const bounds=mesh.geometry.boundingBox
    assert.ok(bounds.max.x<=half+.001&&bounds.min.x>=-half-.001)
    assert.ok(z<0?bounds.min.z<-cat.blade:bounds.max.z<=cat.comb+.001)
  }
  const first=new T.Matrix4(),next=new T.Matrix4();v.treads.getMatrixAt(0,first)
  const version=v.treads.instanceMatrix.version
  v.walkTracks(.001)
  assert.equal(v.treads.instanceMatrix.version,version,'parked tracks need no GPU upload')
  v.walkTracks(.3);v.treads.getMatrixAt(0,next)
  assert.ok(first.elements[14]-next.elements[14]>.29,'advancing the real travel moves the links')
  assert.equal(r.length,0);assert.equal(work.done,0,'art does not modify physics or scoring')
  v.dispose();assert.equal(scene.children.length,0)
})

const shift=(remote=false,day='4-4')=>{
  const c=afterDark(makeCourse(0,0,{},'free',parseDay(day))),r=spawn(c),run=new GroomRun(c).begin(r),scene=new T.Scene(),v=new Snowcat(scene,c,run,remote)
  const w={camera:new T.PerspectiveCamera(),cameraMode:'follow',time:0,calm:false,rung:0,rider:{root:new T.Group()},sky:{root:new T.Group()},snowFX:false,present(){}}
  return {c,r,run,scene,v,w}
}
const link=(mesh,i)=>{const m=new T.Matrix4();mesh.getMatrixAt(i,m);return m}

test('belts and wheels turn with the machine, the outer side faster in a turn, and for a crewmate too',()=>{
  const {r,v,w}=shift()
  v.walkTracks(0);const was=link(v.wheels,0)
  v.walkTracks(.36*Math.PI/2)
  const now=link(v.wheels,0),up=new T.Vector3(0,1,0)
  const a=up.clone().transformDirection(was),b=up.clone().transformDirection(now)
  assert.ok(a.angleTo(b)>1.5&&a.angleTo(b)<1.65,'a quarter turn for a quarter of its rim')
  assert.ok(b.z<-.9,'over the top toward the blade')
  r.length=10;r.yaw=.3;v.frame(w,1/60,r,false)
  assert.ok(v.travel[0]-v.travel[1]>.9,'turning right, the left belt goes further')
  v.dispose()
  const m=shift(true);m.r.speed=3
  for(let i=0;i<60;i++)m.v.frame(m.w,1/60,m.r,false,true)
  assert.ok(Math.abs((m.v.travel[0]+m.v.travel[1])/2-3)<.06)
  assert.ok(!m.v.lights.length&&!m.v.beams)
  m.v.dispose()
})
test('no new lights and none that casts a shadow; beams only on Ultra after dark; the beacon goes round, and stands still in calm mode',()=>{
  const {r,v,w,scene}=shift()
  let lights=0,shadows=0;v.root.traverse(o=>{if(o.isLight){lights++;shadows+=o.castShadow}})
  assert.deepEqual([lights,shadows],[2,0])
  v.frame(w,1/60,r,false);assert.ok(v.beams.visible)
  const a=v.beacon.rotation.y;w.time=.5;w.rung=1
  v.frame(w,1/60,r,false);assert.ok(!v.beams.visible&&v.beacon.rotation.y-a>1)
  w.calm=true;v.frame(w,1/60,r,false);assert.ok(!v.beacon.visible)
  v.dispose();assert.equal(scene.children.length,0)
})
test('somebody drives: a face, a jacket and hands behind clear glass, in more light at night than by day',()=>{
  const bright=day=>{
    const c=day?makeCourse(0,0,{},'free',parseDay('1-0')):afterDark(makeCourse(0,0,{},'free')),v=new Snowcat(new T.Scene(),c,new GroomRun(c).begin(spawn(c)))
    const g=v.cat.children.find(o=>o.material.isMeshBasicMaterial&&o.isMesh).geometry,p=g.attributes.position,q=g.attributes.color;let sum=0,n=0
    for(let i=0;i<p.count;i++)if(p.getX(i)<-.2&&p.getX(i)>-.6&&p.getY(i)>2.35&&p.getY(i)<2.62&&p.getZ(i)<-.55&&p.getZ(i)>-.9){sum+=q.getX(i);n++}
    assert.ok(n>100,'a head in the driver’s place: '+n)
    assert.ok(v.glass.material.transparent&&!v.glass.castShadow)
    v.dispose();return sum/n
  }
  assert.ok(bright(false)>2*bright(true))
})
