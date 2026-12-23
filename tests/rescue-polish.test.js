import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {spawn,step} from '../src/physics.js'
import {RescueRun,RescueView,reach} from '../src/rescue.js'
import {at,KNEE,HAND,HEAD,CHEST,WIDTH} from '../src/crowd-pose.js'

function prepared(){
  const course=makeCourse(0,4,{},'free'),rider=spawn(course),run=new RescueRun(course,rider)
  const scene=new T.Group(),view=new RescueView(scene,course,run)
  return {course,rider,run,scene,view}
}
function point(mesh,x,z){
  const ray=new T.Raycaster(new T.Vector3(x,2.5,z),new T.Vector3(0,-1,0))
  return ray.intersectObject(mesh,false)[0]?.point
}
test('rescue sled has a hollow open bed and a continuous sculpted upturned nose',()=>{
  const {view}=prepared(),g=view.sled.geometry
  view.root.updateMatrixWorld(true)
  const bed=point(view.sled,0,.005),lip=point(view.sled,.299,.005),nose=point(view.sled,0,-1.155)
  assert.ok(bed&&lip&&nose)
  assert.ok(bed.y>.14&&bed.y<.22,'open patient bed is below the rim, not a solid painted box')
  assert.ok(lip.y>bed.y+.10&&nose.y>bed.y+.06,'higher flared rim and ski tip')
  const end=new T.Raycaster(new T.Vector3(0,.265,-3),new T.Vector3(0,0,1)).intersectObject(view.sled,false)[0]
  assert.ok(end&&end.point.z< -1.20,'front lip has a visible, closed molded end')
  assert.ok(g.index.count/3<=980)
  assert.equal(g.attributes.position.count,g.attributes.color.count)
  view.dispose()
})

test('both runners ride within the prior footprint and steering grips still reach the hand zone',()=>{
  const {view}=prepared(),g=view.sled.geometry,p=g.attributes.position
  g.computeBoundingBox()
  const {min,max}=g.boundingBox
  assert.ok(min.y>=-.004&&min.z>=-1.23&&max.z<=2.21)
  assert.ok(Math.max(-min.x,max.x)<=.345&&max.y<.94)
  const runners=[[],[]],shafts=[[],[]]
  for(let k=0;k<p.count;k++){
    const x=p.getX(k),y=p.getY(k),z=p.getZ(k),side=+(x>0)
    assert.ok(Number.isFinite(x+y+z))
    if(y<.045&&Math.abs(x)>.18&&Math.abs(x)<.28)runners[side].push(z)
    if(y>.84&&Math.abs(Math.abs(x)-.31)<.03&&z>2.04)shafts[side].push(y)
  }
  for(const row of runners)assert.ok(row.length>=8&&Math.max(...row)-Math.min(...row)>=.75,'rail has real ground contact along its length')
  for(const row of shafts)assert.ok(row.length>=12,'original steering reach')
  view.dispose()
})

test('the blanket covers feet and knees up to the chest, inside the tub, with both straps drawn over it',()=>{
  const {view}=prepared(),g=view.load.geometry,p=g.attributes.position,c=g.attributes.color
  g.computeBoundingBox()
  const {min,max}=g.boundingBox
  assert.ok(min.y>.19&&max.y<.68)
  assert.ok(min.z>=-.98&&max.z<=.89)
  assert.ok(min.x>-.29&&max.x<.29)
  assert.ok(p.array.every(Number.isFinite))
  assert.ok(g.index.count/3<=2700,'one light mesh')
  for(const z of [-.429,.230]){
    const colors=new Set()
    for(let k=0;k<p.count;k++)if(Math.abs(p.getZ(k)-z)<.04&&p.getY(k)>.48)colors.add([c.getX(k),c.getY(k),c.getZ(k)].map(v=>Math.round(255*v)).join(','))
    assert.ok(colors.size>=2,'strap and clasp fitted over quilt')
  }
  view.dispose()
})

const world=()=>({camera:new T.PerspectiveCamera(),cameraMode:'follow',followAngle:0})
const row=view=>view.folk.userData.crowd.bones.image.data
const bone=(view,i,b)=>new T.Vector3().fromArray(row(view),4*WIDTH*i+8*b+4)
const angle=(view,i,b)=>new T.Euler().setFromQuaternion(new T.Quaternion().fromArray(row(view),4*WIDTH*i+8*b),'YXZ')

test('one more draw at most: the crowd batch stands in for the old figures, and the sled keeps its place',()=>{
  const {view,run,course,rider,scene}=prepared(),w=world(),s=run.site
  const shown=()=>{const out=[];scene.traverseVisible(o=>{if(o.isMesh&&o.count!==0)out.push(o)});return out.length}
  assert.equal(view.load.material,view.sled.material)
  assert.equal(view.load.parent,view.sled)
  view.frame(w,1/60,rider,false,true)
  assert.equal(shown(),2,'far off nobody is drawn')
  Object.assign(rider,{x:s.x,d:s.d-20})
  view.frame(w,1/60,rider,false,true)
  assert.equal(view.folk.count,2);assert.equal(shown(),3)
  assert.ok(!view.load.visible&&view.hurt.visible)
  assert.equal(view.sled.position.x,s.sled.x)
  assert.equal(view.sled.position.z,-s.sled.d)
  run.phase='carry';rider.yaw=.25
  view.frame(w,1/60,rider,false,true)
  assert.ok(view.load.visible&&!view.hurt.visible)
  assert.ok(Math.abs(Math.hypot(view.sled.position.x-rider.x,view.sled.position.z+rider.d)-2.3)<1e-8)
  assert.ok(Math.abs(view.sled.position.y-course.heightAt(view.sled.position.x,-view.sled.position.z)-.012-rider.jump)<1e-8)
  assert.equal(shown(),4,'three before the job was redrawn')
  view.dispose()
})
test('the casualty holds the left knee and breathes; the patroller looks down, then up at the rider who comes',()=>{
  const {view,run,rider}=prepared(),w=world(),s=run.site
  Object.assign(rider,{x:s.x-s.side*3,d:s.d-60,y:0})
  view.frame(w,1/60,rider,false,true)
  const knee=bone(view,0,at(KNEE,-1))
  for(const side of [-1,1])assert.ok(bone(view,0,at(HAND,side)).distanceTo(knee)<.16,'hand on the knee')
  const chest=angle(view,0,CHEST).x,down=angle(view,1,HEAD).x
  assert.ok(down>.3,'eyes on the casualty: '+down)
  for(let i=0;i<40;i++)view.frame(w,1/60,rider,false,true)
  const moved=Math.abs(angle(view,0,CHEST).x-chest)
  assert.ok(moved>.004&&moved<.08,'small breaths: '+moved)
  rider.d=s.d-6;rider.y=view.c.heightAt(rider.x,rider.d)
  for(let i=0;i<150;i++)view.frame(w,1/60,rider,false,true)
  assert.ok(angle(view,1,HEAD).x<down-.25,'looks up at the rider')
  view.dispose()
})
test('loading: nobody jumps between two frames, bones stay whole, and the casualty ends in the sled',()=>{
  const {view,run,rider}=prepared(),w=world(),s=run.site
  Object.assign(rider,{x:s.x-s.side*3,d:s.d-3,y:view.c.heightAt(s.x-s.side*3,s.d-3)})
  run.phase='load';run.wait=reach.load
  let last
  const place=i=>new T.Vector3().fromArray(view.folk.instanceMatrix.array,16*i+12)
  while(run.wait>0){
    run.wait-=1/60;if(run.wait<=0)run.phase='carry'
    view.frame(w,1/60,rider,false,true)
    assert.ok(row(view).every(Number.isFinite))
    const now=[place(0),place(1),view.sled.position.clone()]
    if(last)now.forEach((p,i)=>assert.ok(p.distanceTo(last[i])<.16,['casualty','patroller','sled'][i]+' jumped '+p.distanceTo(last[i])))
    last=now
  }
  assert.ok(place(0).distanceTo(view.sled.position)<.6)
  view.dispose()
})
test('the crossed skis stand a couple of metres uphill, on the piste, and never in front of anybody for the rider coming down',()=>{
  for(const [m,k] of [[0,0],[0,4],[2,2],[4,0],[6,4],[8,2]]){
    const c=makeCourse(m,k,{},'free'),r=spawn(c),run=new RescueRun(c).begin(r),s=run.site
    assert.ok(s.d-s.skis.d>1.5&&s.d-s.skis.d<3&&Math.abs(s.skis.x-c.center(s.skis.d))<c.half(s.skis.d)-.4)
    for(let i=0;i<120*400&&run.phase==='reach'&&!r.ended;i++){
      run.tick(r,c,run.pilot(r,1),step)
      if(i%12||s.d-r.d>30)continue
      // The chase camera, about six metres behind. Skis, casualty, patroller and sled as [x, d, half width].
      const x=r.x-Math.sin(r.yaw)*6.2,d=r.d-Math.cos(r.yaw)*6.2,seen=([a,b,w])=>{const q=Math.atan2(a-x,b-d);return [q-w/(b-d),q+w/(b-d)]}
      const skis=seen([s.skis.x,s.skis.d,.38])
      for(const who of [[s.x,s.d,.85],[s.x-s.side*.35,s.d+1.05,.35],[s.sled.x,s.sled.d,.4]]){
        const q=seen(who)
        assert.ok(skis[0]>q[1]||skis[1]<q[0],`mountain ${m} run ${k}, ${(s.d-r.d).toFixed(0)} m away`)
      }
    }
    assert.equal(run.phase,'load')
  }
})
