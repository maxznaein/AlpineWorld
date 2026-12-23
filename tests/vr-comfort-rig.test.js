import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {vrPractice,headsetYaw,xrInput} from '../src/vr.js'
import {makeCourse} from '../src/trails.js'
import {makePack} from '../src/snowpack.js'

const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`)
const q=(yaw=0,pitch=0,roll=0)=>new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,roll,'YXZ'))
function pad(side){return {handedness:side,gamepad:{axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false}))}}}
// The real practice, scene graph, input mapping and fixed-step rider. A synthetic
// session supplies tracked poses and controllers. This is NOT a headset comfort test.
function fixture(options={},single=false){
  const c=makeCourse(0,0,{},'free');c.pack=makePack()
  const desktop=new T.PerspectiveCamera(),scene=new T.Scene()
  const w={camera:desktop,scene,snowFX:true,calm:false,frame(dt,r,freeze){this.r=r;this.dt=dt;this.freeze=freeze}}
  const ref=new EventTarget(),s=new EventTarget(),left=pad('left'),right=pad('right')
  s.visibilityState='visible';s.inputSources=single?[left]:[left,right]
  const ctx={clearRect(){},fillRect(){},fillText(txt){labels.push(txt)}},labels=[],writes=[]
  let exits=0,time=0
  const doc=globalThis.document;globalThis.document={createElement:()=>({getContext:()=>ctx})}
  let play
  try{play=vrPractice(w,c,s,{getReferenceSpace:()=>ref},()=>exits++,options,v=>writes.push(v))}
  finally{if(doc===undefined)delete globalThis.document;else globalThis.document=doc}
  function frame(x=0,y=0,z=0,orientation=q()){
    const pose=x===null?null:{transform:{position:{x,y,z},orientation}}
    play.frame(time+=1000/72,{getViewerPose:()=>pose})
  }
  const btn=(side,i,v)=>{(side==='L'?left:right).gamepad.buttons[i].pressed=v}
  const see=v=>{s.visibilityState=v;s.dispatchEvent(new Event('visibilitychange'))}
  const run=(n=1)=>{for(let i=0;i<n;i++)frame()}
  return {c,w,s,ref,left,right,frame,btn,see,run,play,labels,writes,desktop,get exits(){return exits}}
}
const eye=(rig,p)=>rig.localToWorld(new T.Vector3(...p))

test('first valid seated pose calibrates exact selected eye height, arbitrary room origin and downhill forward',()=>{
  const f=fixture({seated:true,seatedHeight:1.15})
  f.frame(2,1.1,3,q(.84,-.3,.21))
  const rig=f.w.camera.parent,r=f.w.r,pos=eye(rig,[2,1.1,3])
  assert.ok(f.play.state().paused);near(pos.x,r.x);near(pos.y,r.ground+1.15);near(pos.z,-r.d)
  near(f.play.state().height,1.15);near(rig.rotation.y+.84,-f.c.direction(r.d));near(rig.rotation.x,0);near(rig.rotation.z,0)
  const actual=eye(rig,[2.08,1.16,3]);near(pos.distanceTo(actual),.1)
  assert.deepEqual(rig.scale.toArray(),[1,1,1])
  f.play.dispose();assert.equal(f.w.camera,f.desktop);assert.equal(f.w.calm,false);assert.equal(f.w.snowFX,true);assert.equal(f.w.scene.children.length,0)
})

test('look yaw ignores roll and pitch, handles vertical or invalid poses without flipping the horizon',()=>{
  for(const pitch of [-1,-.1,.1,1])for(const roll of [-.5,0,.5])near(headsetYaw(q(1.24,pitch,roll)),1.24)
  near(headsetYaw(q(1.2,Math.PI/2),.9),.9)
  for(const v of [null,{x:NaN,y:1,z:0,w:1},{x:0,y:0,z:0,w:0}])near(headsetYaw(v,.51),.51)
})

test('right stick turns right about the tracked eye by the configured angle once per release; off really means off',()=>{
  for(const amount of [0,15,30,45]){
    const f=fixture({snapDegrees:amount});f.frame(1,1,2,q(.34))
    const rig=f.w.camera.parent,initial=rig.rotation.y,foot=[1.2,1.13,2.1],p=eye(rig,foot)
    f.right.gamepad.axes[2]=.8;f.frame(...foot,q(.34))
    near(rig.rotation.y-initial,-amount*Math.PI/180);near(eye(rig,foot).distanceTo(p),0)
    f.frame(...foot,q(.34));near(rig.rotation.y-initial,-amount*Math.PI/180)
    f.right.gamepad.axes[2]=0;f.frame(...foot)
    f.right.gamepad.axes[2]=-.8;f.frame(...foot)
    near(rig.rotation.y,initial);f.play.dispose()
  }
})

test('grip recentres current position and yaw without saving pose, pauses, and never repeats while held',()=>{
  const f=fixture({seated:true,seatedHeight:1.4});f.frame()
  f.btn('R',4,true);f.frame();f.btn('R',4,false);f.run(200)
  const pre=f.play.state();assert.ok(!pre.paused&&pre.d>0)
  f.btn('L',1,true);f.frame(2.2,1,3,q(-1.2))
  const r=f.w.r,rig=f.w.camera.parent,pos=eye(rig,[2.2,1,3])
  near(pos.y,rig.position.y+1);near(pos.x,r.x);near(pos.z,-r.d);near(rig.rotation.y-1.2,-f.c.direction(r.d))
  assert.ok(f.play.state().paused);assert.equal(f.play.state().calibrations,2)
  f.frame(2.21,1,3,q(-1));assert.equal(f.play.state().calibrations,2);near(f.play.state().d,pre.d)
  assert.deepEqual(f.writes,[]);f.play.dispose()
})

test('on tracking loss, reset, visibility loss or controller loss, a held A never restarts the ride',()=>{
  for(const condition of ['pose','reset','visibility','hands']){
    const f=fixture();f.frame();f.btn('R',4,true);f.frame();f.btn('R',4,false);f.run(20)
    const before=f.play.state().d
    if(condition==='pose')f.frame(null)
    if(condition==='reset')f.ref.dispatchEvent(new Event('reset'))
    if(condition==='visibility'){f.see('hidden');f.frame();f.see('visible')}
    if(condition==='hands'){f.s.inputSources=[{handedness:'right',hand:{}}];f.frame();f.s.inputSources=[f.left,f.right]}
    f.btn('R',4,true);f.run(20);assert.ok(f.play.state().paused,condition);near(f.play.state().d,before)
    f.btn('R',4,false);f.frame();f.btn('R',4,true);f.frame();assert.equal(f.play.state().paused,false,condition)
    f.play.dispose()
  }
})

test('relaxed virtual pace caps the real practice speed but steering and trigger braking are live',()=>{
  for(const pace of ['standard','relaxed']){
    const f=fixture({pace});f.frame();f.btn('R',4,true);f.frame();f.btn('R',4,false)
    let top=0
    for(let i=0;i<900;i++){f.frame();top=Math.max(top,f.play.state().speed)}
    if(pace==='relaxed')near(top,12);else assert.ok(top>12)
    f.btn('R',0,true);f.run(200);assert.ok(f.play.state().speed<top);f.play.dispose()
  }
})

test('single left controller labels and brake+click recenter, pause and exit remain usable',()=>{
  const f=fixture({seated:true},true);f.frame()
  assert.ok(f.labels.some(s=>s.includes('X / click: Ride')&&s.includes('Y: Exit')))
  f.btn('L',4,true);f.frame();f.btn('L',4,false);f.run(2);assert.ok(!f.play.state().paused)
  f.btn('L',0,true);f.btn('L',3,true);f.frame(2,1,2);assert.ok(f.play.state().paused);assert.equal(f.play.state().calibrations,2)
  assert.deepEqual(f.writes,[]);f.btn('L',5,true);f.frame();assert.equal(f.exits,1);f.play.dispose()
})

test('desk profile remains unchanged by physical tracking; explicit comfort toggles save preferences only',()=>{
  const f=fixture({snapDegrees:15,vignette:'light'});f.frame();f.btn('R',4,true);f.frame();f.btn('R',4,false);f.run()
  f.btn('L',5,true);f.frame();assert.ok(f.play.state().seated&&f.play.state().paused)
  f.btn('L',5,false);f.btn('L',4,true);f.btn('L',3,true);f.frame();assert.deepEqual(f.writes,[{seated:true},{vignette:'off'},{snapDegrees:0}])
  f.btn('L',4,false);f.btn('L',3,false);f.frame()
  f.btn('L',4,true);f.btn('L',3,true);f.frame();assert.equal(f.play.state().edgeLevel,'light');assert.equal(f.play.state().snapDegrees,15)
  assert.ok(xrInput([f.right]).controller);f.play.dispose()
})
