import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {Scenery} from '../src/scenery.js'
import {netHeight} from '../src/piste-furniture.js'
const canvas={createElement:()=>({getContext:()=>new Proxy({},{get:()=>()=>({width:5,addColorStop(){}}),set:()=>true})})}

const tex=()=>new T.Texture()
test('High and Ultra get round poles, mats and hung nets in the meshes that are there; Medium gets its own back',t=>{
  const document=globalThis.document;globalThis.document=canvas;t.after(()=>{globalThis.document=document})
  const c=makeCourse(0,0),scene=new T.Scene(),s=new Scenery(scene,c,{spruce:tex(),boughs:tex(),noise:tex()}),meshes=()=>{let n=0;scene.traverse(o=>{n+=o.isMesh?1:0});return n}
  const plain=s.sections.map(q=>q.mesh.geometry),net=s.netMesh.geometry,index=plain.map(g=>g.index.array.slice()),before=meshes()
  s.setDecorDetail(2)
  const q=s.sections.find(q=>q.plan.net&&q.plan.poles.length)
  s.update(q.d+30,true,1,'ultra');if(!q.fine)s.showFractures(q,true)
  const fine=q.fine
  assert.ok(fine,'the section in front of the rider is furnished')
  const n=q.base.attributes.position.count
  assert.deepEqual([...fine.attributes.position.array.subarray(0,30)],[...q.base.attributes.position.array.subarray(0,30)],'everything else keeps its place')
  for(const [start,count] of q.swaps)assert.ok(fine.index.array.every(i=>i<start||i>=start+count),'no plain pole left')
  const at=q.mesh.geometry.attributes.propAt,finish=q.mesh.geometry.attributes.propFinish
  assert.equal(at.count,q.mesh.geometry.attributes.position.count)
  assert.ok(finish.array[n]>0&&at.array.every(Number.isFinite)&&q.mesh.geometry.attributes.position.array.every(Number.isFinite))
  // Every triangle shows its outside.
  const P=fine.attributes.position,N=fine.attributes.normal,ix=fine.index.array,a=new T.Vector3(),b=new T.Vector3(),p=new T.Vector3(),m=new T.Vector3(),k=new T.Vector3()
  for(let i=0;i<ix.length;i+=3)if(ix[i]>=n){
    p.fromBufferAttribute(P,ix[i]);a.fromBufferAttribute(P,ix[i+1]).sub(p);b.fromBufferAttribute(P,ix[i+2]).sub(p);m.set(0,0,0)
    for(let j=0;j<3;j++)m.add(k.fromBufferAttribute(N,ix[i+j]))
    assert.ok(a.cross(b).dot(m)>=-1e-6)
  }
  assert.ok(s.netMesh.geometry!==net)
  const {position:v,uv}=s.netFine.g.attributes
  for(let i=0;i<v.count;i++)assert.ok(uv.getY(i)<=netHeight+1e-6&&v.getY(i)>s.ground(v.getX(i),v.getZ(i))-.01,'no net under the snow')
  s.setDecorDetail(0)
  assert.ok(s.netMesh.geometry===net,'plain net back')
  // A phone's net is measured in metres too: the cords of the mesh are.
  const {position:P0,uv:U0}=net.attributes;for(let i=0;i<U0.count;i+=6){assert.ok(Math.abs(U0.getX(i+2)-U0.getX(i)-Math.hypot(P0.getX(i+2)-P0.getX(i),P0.getZ(i+2)-P0.getZ(i)))<.01);assert.ok(Math.abs(U0.getY(i+3)-netHeight)<1e-6)}
  s.sections.forEach((q,i)=>{assert.ok(q.mesh.geometry===plain[i]&&!q.fine,'plain section back');assert.ok(q.mesh.geometry.index.array.every((v,j)=>v===index[i][j]))})
  assert.equal(meshes(),before)
  s.dispose?.()
})
