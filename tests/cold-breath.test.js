import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {ColdBreath} from '../src/cold-breath.js'
import {HEAD,SIZES,WIDTH,pose} from '../src/crowd-pose.js'
const PI=Math.PI,exhale=(PI/2+.17-.38)/2.17
function fixture(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();camera.position.set(.1,1.6,3)
  const root=new T.Group(),head=new T.Group();scene.add(root);root.add(head);head.position.set(0,1.62,0)
  const w={scene,camera,rider:{root,head},rung:0,quality:'ultra',time:0,mode:'ride',c:{m:{temp:-11},exposure:()=>.4}}
  const r={x:0,d:0,speed:0};return {w,r,b:new ColdBreath(w)}
}
const active=b=>b.puffs.filter(p=>p.age<p.life)
test('Breath follows the actual posed mouth and chest; exertion thickens and lengthens the jet, then it drifts free',()=>{
  const {w,r,b}=fixture()
  b.update(w,r,.04,0);assert.equal(b.geometry.instanceCount,0,'filling the chest is not an exhale')
  w.rider.root.rotation.y=Math.PI/2;w.time=exhale;b.update(w,r,.04,0)
  assert.equal(b.geometry.instanceCount,1)
  const light=active(b)[0],start=light.p.clone(),strength=light.strength,life=light.life
  assert.ok(start.x<-.11&&Math.abs(start.y-1.56)<.04,'source turns with the mouth, not the skis')
  w.rider.root.position.z+=9;w.time+=.04;b.update(w,r,.04,0)
  assert.ok(light.p.distanceTo(start)<.04,'expired air does not travel with its rider')
  w.rider.root.position.z-=9;w.time+=2*PI/2.17;b.update(w,r,.04,1)
  const hard=active(b).at(-1)
  assert.ok(hard.strength>1.6*strength&&hard.life>1.3*life)
  w.time+=.9;for(let i=0;i<9;i++){b.update(w,r,.15,0);w.time+=.01}
  assert.equal(b.geometry.instanceCount,0)
})
test('Only current, close drawn mouths emit, after the crowd draw; fog banks cannot exceed the single eight-quad batch',()=>{
  const {w,r,b:old}=fixture();old.dispose();w.rider.root.visible=false
  const hooks=w.scene.userData.drawHooks=new Set(),b=new ColdBreath(w),near=[]
  const phase=(PI/2+.15)/.7
  for(let i=0;i<10;i++){
    const row=new Float32Array(4*WIDTH);pose(row,0,2,phase)
    const who={x:i*.3,d:.2,k:.2,fade:1,drawn:7,row,high:1,phase,m:new T.Matrix4().makeTranslation(i*.3,0,-.2)}
    near.push(who)
  }
  near[0].drawn=6;near[1].x=23
  w.lift={chairs:{crowd:{near,frame:7}}}
  w.time=exhale;b.update(w,r,.04,0);assert.equal(b.geometry.instanceCount,0)
  for(const f of hooks)f()
  assert.equal(b.geometry.instanceCount,3)
  const who=near[2],bone=HEAD*8,quat=new T.Quaternion().fromArray(who.row,bone)
  const expected=new T.Vector3(0,.013,.106).multiplyScalar(who.row[SIZES+3]).applyQuaternion(quat)
    .add(new T.Vector3().fromArray(who.row,bone+4)).applyMatrix4(who.m)
  assert.ok(active(b)[0].p.distanceTo(expected)<.065,'landmark is in posed face space')
  assert.ok(b.geometry.index.count/3*b.puffs.length<=16)
  assert.equal(b.mesh.castShadow,false);assert.equal(b.material.depthWrite,false)
  b.dispose();assert.equal(hooks.size,0);assert.ok(!w.scene.children.includes(b.mesh))
})
test('Gusts disperse visible vapour; warm air, Eco, calm, VR, blizzard and enclosed cabins add no draw',()=>{
  for(const change of [w=>w.c.m.temp=6,w=>w.quality='eco',w=>w.calm=true,
    w=>w.renderer={xr:{isPresenting:true}},w=>w.c.m.sky='Blizzard',w=>w.c.day={sky:{visual:'alpine-storm'}},
    w=>{w.mode='lift';w.liftRide='gondola'},w=>w.c.wind={sample(_t,_x,_z,exposure,out){assert.equal(exposure,.4);return Object.assign(out,{x:1,z:0,speed:10})}}]){
    const {w,r,b}=fixture();w.time=exhale;b.update(w,r,.04,0);assert.equal(b.mesh.visible,true)
    const before=b.cloud.array.slice();b.update(w,r,0,0);assert.deepEqual(b.cloud.array,before,'pause preserves the frame')
    change(w);w.time+=.04;b.update(w,r,.04,0);assert.equal(b.mesh.visible,false);assert.equal(b.geometry.instanceCount,0)
  }
})
