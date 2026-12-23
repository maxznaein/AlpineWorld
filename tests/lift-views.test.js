// The camera on the chair at the towers, and skiing away from the top cabin.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {Chairlift} from '../src/chairlift.js'
import {chairRide} from '../src/chair-ride.js'
import {createRoamGondola,roamGates} from '../src/roam-gondola.js'
import {gondolaWalkShot} from '../src/gondola-walk-view.js'
import {chase} from '../src/camera.js'
import {spawn} from '../src/physics.js'

const turn=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))*180/Math.PI,dt=1/30
test('the view from the chair never snaps round at a tower',()=>{
  const none={update(){}}
  for(let n=0;n<mountains.length;n++){
    const c=makeCourse(n,1,{},'free'),scene=new T.Scene(),chairs=new Chairlift(scene,c)
    let last=null,worst=0
    const w={c,scene,time:3,wind:0,idle:{},camera:new T.PerspectiveCamera(),rider:{root:{},colors:{deck:'#ff0000',pants:'#222222'}},
      field:none,scenery:none,sky:none,lift:{chairs,update(){}},liftSeat:null,liftDone:false,
      present(){const y=this.camera.rotation.y;if(last!=null)worst=Math.max(worst,turn(y,last));last=y}}
    chairRide(w,1e-4)
    for(let i=0;i<30*200&&!w.liftDone;i++){w.time+=dt;chairRide(w,dt)}
    assert.ok(w.liftDone,mountains[n].name)
    assert.ok(worst<4,`${mountains[n].name}: ${worst.toFixed(1)} degrees in a frame`)
  }
})
test('out of the top cabin it cuts once, then follows the rider without a jump',()=>{
  for(let n=0;n<mountains.length;n++)for(const cameraMode of ['follow','wide']){
    const c=makeCourse(n,1,{},'free'),stops=roamGates(c),r=spawn(c,false),lower=stops.lower.piste
    const t=createRoamGondola(c,stops,{...lower,yaw:c.direction(lower.d),speed:3},0)
    t.startExit()
    const cam=new T.PerspectiveCamera(64,1.6,.065,2000),s={cameraMode,anim:2}
    const p=t.upperAt(t.arrival);cam.position.set(p.x,p.y+1.4,-p.d)
    const take=gondolaWalkShot(cam,c,stops,'upper','steps',{stairs:stops.upper.stairs})
    let was=null,v=null,jump=0
    for(let e=0;e<26&&t.phase!=='done';e+=dt){
      const pose=t.upperAt(t.arrival+e);Object.assign(r,pose,{time:e,ground:pose.y,jump:0})
      const k=chase(s,r,c,1.6,dt)
      cam.position.set(k.x,k.y,k.z);cam.rotation.set(k.pitch,k.yaw,k.roll,'YXZ');cam.fov=k.fov
      take(cam,dt,r,t.release)
      const at=cam.position.clone(),now=was&&at.clone().sub(was)
      if(v&&t.pose==='glide')jump=Math.max(jump,now.distanceTo(v)/dt)
      was=at;v=now
    }
    assert.ok(was&&jump<20,`${mountains[n].name} ${cameraMode}: speed jumps ${jump.toFixed(1)} m/s in a frame`)
  }
})
