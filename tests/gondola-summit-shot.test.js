import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {createRoamGondola,roamGates} from '../src/roam-gondola.js'
import {gondolaWalkShot,walkupAngles} from '../src/gondola-walk-view.js'
import {chase} from '../src/camera.js'
import {spawn} from '../src/physics.js'
import {propsOf} from '../src/scenery.js'
import {solidsOf} from '../src/signage.js'
import {colliders} from '../src/solids.js'

function play(c,aspect,angle,options,view){
  const stops=roamGates(c),r=spawn(c,false),start=stops.lower.piste
  const t=createRoamGondola(c,stops,{...start,yaw:c.direction(start.d),speed:3},0)
  t.startExit()
  const p=t.upperAt(t.arrival),cam=new PerspectiveCamera(64,aspect,.065,2000),s={cameraMode:view,calm:!!options.reducedMotion,anim:2}
  cam.position.set(p.x-.2,p.y+1.43,-p.d+.2);cam.lookAt(stops.upper.platform.x,p.y+1.32,-stops.upper.platform.d)
  const take=gondolaWalkShot(cam,c,stops,'upper',angle,{stairs:stops.upper.stairs,...options}),D=new Vector3()
  let m=0,frames=0,angleStep=0,old=null,match=false,v
  const dt=.043
  for(let elapsed=0;elapsed<26;elapsed+=dt){
    const pose=t.upperAt(t.arrival+elapsed)
    Object.assign(r,pose,{time:elapsed,ground:pose.y,jump:0})
    v=chase(s,r,c,aspect,dt)
    cam.position.set(v.x,v.y,v.z);cam.rotation.set(v.pitch,v.yaw,v.roll,'YXZ');cam.fov=v.fov
    const expected=cam.clone()
    take(cam,dt,r,t.release,view==='eyes')
    cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
    if(t.pose==='click'||(t.pose==='glide'&&(view!=='eyes'||t.release<.64))){
      for(const sy of [.10,1.78]){
        D.set(pose.x,pose.y+sy,-pose.d).project(cam)
        assert.ok(D.z>0&&D.z<1,`behind camera: ${c.m.name}/${c.name}, ${aspect}, ${angle}, ${view}, ${t.pose}, ${t.release}, ${D.toArray()}`)
        m=Math.max(m,Math.abs(D.x),Math.abs(D.y))
      }
      if(old)angleStep=Math.max(angleStep,old.quaternion.angleTo(cam.quaternion))
      old=cam.clone();frames++
    }
    if(t.release===1){
      match=cam.position.distanceTo(expected.position)<1e-8&&cam.quaternion.angleTo(expected.quaternion)<1e-7&&cam.fov===expected.fov
    }
    if(t.phase==='done')break
  }
  return {m,angleStep,frames,match}
}
test('Falcon Ridge skier stays in the shot through click-in and the long net detour',()=>{
  const c=makeCourse(0,1,{},'free')
  c.solids=colliders(c,propsOf(c),solidsOf(c))
  const stops=roamGates(c)
  assert.ok(stops.upper.piste.d>92,'this fixture goes around the existing nets')
  for(const aspect of [.46,1.55])for(const angle of walkupAngles)for(const reducedMotion of [false,true])for(const view of ['follow','wide','eyes']){
    const {m,angleStep,frames,match}=play(c,aspect,angle,{reducedMotion},view)
    assert.ok(m<.985,`projected ${m} limit: ${aspect} / ${angle} / ${view} / calm=${reducedMotion}`)
    assert.ok(angleStep<.36,`camera moves ${(angleStep*180/Math.PI).toFixed(1)}° in one frame`)
    assert.ok(frames>30&&match,'returns to the saved ride camera unmodified')
  }
})

test('every mountain keeps summit rider in frame in portrait and hands back chase',()=>{
  for(const [n,m] of mountains.entries()){
    const c=makeCourse(n,m.all.length-1,{},'free')
    const q=play(c,.46,'steps',{},'follow')
    assert.ok(q.m<.985,`${m.name} ${q.m}`)
    assert.ok(q.match)
  }
})
