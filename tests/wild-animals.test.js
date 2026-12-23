import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene,Matrix4} from 'three'
import {Animals,updateAnimals} from '../src/wild-animals.js'
const make=(sites)=>{
  const camera=new PerspectiveCamera(55,1,.1,300);camera.position.set(0,2,8);camera.lookAt(0,.5,-10)
  let queries=0,whuffs=0
  const w={scene:new Scene(),camera,scenery:{ground:()=>{queries++;return 0}},c:{m:{}},mode:'ride',rung:0,time:0,
    localAmbience:{enabled:true,ctx:{},volume:1,thump:()=>whuffs++}}
  w.animals=new Animals(w,sites)
  const pos={x:15,d:10,time:0},frame=(t,freeze=false)=>{pos.time=t;updateAnimals(w,pos,freeze)}
  return {w,pos,frame,get queries(){return queries},get whuffs(){return whuffs}}
}
test('hidden animals do no pose/ground work and send no instances; Eco and non-local contexts do not allocate',()=>{
  const e=make([{kind:'dog',x:0,d:10,yaw:0,phase:1}]),a=e.w.animals,c=e.w.camera
  c.lookAt(0,2,40);const before=e.queries;e.frame(1)
  assert.equal(a.forms,undefined);assert.equal(e.queries,before)
  c.lookAt(0,.5,-10);e.frame(2);const im=a.forms.mesh
  assert.ok(im.visible&&im.count>0)
  c.lookAt(0,2,40);const version=im.instanceMatrix.version,ground=e.queries;e.frame(3);e.frame(4)
  assert.equal(im.instanceMatrix.version,version);assert.equal(e.queries,ground);assert.equal(im.visible,false)
  e.w.rung=4;e.frame(5);assert.equal(a.root.visible,false)
  a.dispose();assert.equal(e.w.scene.children.length,0);delete e.w.animals
  e.frame(6);assert.equal(e.w.animals,undefined)
  e.w.rung=0;e.w.localAmbience=null;e.frame(7);assert.equal(e.w.animals,undefined)
})
test('hare flees only when approached and clears its short path; no fleeing or animation under reduced motion',()=>{
  const site=()=>({kind:'hare',x:0,d:10,yaw:0,dx:5,dd:1,phase:.5}),e=make([site()])
  e.pos.x=25;e.frame(2);assert.equal(e.w.animals.sites[0].fledAt,undefined)
  e.pos.x=9;e.frame(3);assert.equal(e.w.animals.sites[0].fledAt,3);e.frame(3.55)
  assert.equal(e.w.animals.forms.mesh.visible,true)
  const u=e.w.animals.sites[0].progress;e.w.calm=true;e.frame(5);e.frame(8)
  assert.ok(Math.abs(e.w.animals.sites[0].progress-u)<1e-10)
  e.w.calm=false;e.frame(11);assert.equal(e.w.animals.forms.mesh.visible,false)
  const q=make([site()]);q.w.calm=true;q.frame(20)
  const im=q.w.animals.forms.mesh,at=()=>Array.from(im.instanceMatrix.array.slice(0,16*im.count))
  const initial=at();q.frame(50);assert.equal(q.w.animals.sites[0].fledAt,undefined);assert.deepEqual(at(),initial)
})
test('paw prints follow drawn ground, occupy one batch and do not upload again while visible; dog greeting is bounded',()=>{
  const pts=[{x:0,d:10,yaw:.4},{x:.2,d:10.6,yaw:.4}]
  const e=make([{kind:'rescueDog',x:0,d:10,y:0,phase:1},{kind:'tracks',points:pts}])
  e.pos.x=3;e.frame(1);const a=e.w.animals,tr=a.tracks,m=new Matrix4();tr.getMatrixAt(0,m)
  assert.equal(tr.geometry.index.count/3,48);assert.equal(tr.count,2);assert.ok(Math.abs(m.elements[13]-.012)<1e-5)
  const version=tr.instanceMatrix.version;e.frame(2);assert.equal(tr.instanceMatrix.version,version)
  assert.equal(e.whuffs,1);assert.equal(a.root.children.length,2)
  assert.ok(tr.count*tr.geometry.index.count/3+a.forms.mesh.count*a.forms.mesh.geometry.index.count/3<14000)
  const rider={...e.pos};e.frame(rider.time,true);assert.deepEqual(e.pos,rider)
  a.dispose();assert.equal(e.w.scene.children.length,0)
})
