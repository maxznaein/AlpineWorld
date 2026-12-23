import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {birdSites,updateBirds} from '../src/wild-birds.js'
import {featherGeometry,featherMaterial} from '../src/wild-feathers.js'

test('the bridged body, shoulder, nape and bill are one continuous closed skin',()=>{
  const g=featherGeometry('chough'),p=g.attributes.position,b=g.attributes.skinPart
  const neighbours=new Map(),edgeUse=new Map()
  for(let i=0;i<g.index.count;i+=3){
    const face=Array.from(g.index.array.slice(i,i+3))
    for(let j=0;j<3;j++){const a=face[j],c=face[(j+1)%3];if(!neighbours.has(a))neighbours.set(a,[]);neighbours.get(a).push(c)
      const key=Math.min(a,c)+':'+Math.max(a,c);edgeUse.set(key,(edgeUse.get(key)||0)+1)}
  }
  const rear=Array.from({length:p.count},(_,i)=>i).find(i=>p.getZ(i)<-.18&&b.getX(i)===0&&b.getZ(i)===0)
  const seen=new Set([rear]);for(const i of seen)for(const j of neighbours.get(i))seen.add(j)
  assert.ok([...seen].some(i=>p.getZ(i)>.25&&b.getW(i)===2),'closed body connects into bill tip')
  assert.ok([...seen].some(i=>b.getY(i)>0&&b.getY(i)<1),'neck progressively turns between torso and head')
  for(const i of seen)for(const j of neighbours.get(i))assert.equal(edgeUse.get(Math.min(i,j)+':'+Math.max(i,j)),2)
  g.dispose()
})
test('separate left and right flight-feather tips extend beyond the wrist; distant and detailed meshes fit the shared draw cap',()=>{
  for(const kind of ['chough','crow','raven','kea','condor']){
    const g=featherGeometry(kind),p=g.attributes.position,b=g.attributes.skinPart
    for(const sign of [-1,1]){
      const tips=[];for(let i=0;i<p.count;i++)if(b.getX(i)===sign&&b.getZ(i)===1&&p.getX(i)*sign>.418)tips.push(p.getZ(i))
      assert.ok(tips.length>=6);assert.ok(Math.max(...tips)-Math.min(...tips)>.14)
    }
    assert.ok(g.userData.coarse<g.index.count*.7);assert.ok(g.index.count/3*8<5000)
    const a=g.attributes.normal.array;assert.ok(a.every(Number.isFinite))
    g.dispose()
  }
})
test('a mixed flock remains one draw; all-far drops the detailed triangle range without dropping birds',()=>{
  const w={c:makeCourse(0,0,{},'free'),scene:new T.Scene(),camera:new T.PerspectiveCamera(52,1,.1,560),rung:0,time:0,localAmbience:{}}
  const s=birdSites(w).find(v=>v.use==='sign')
  w.scenery={sections:[{homes:[{kind:'chalet',x:s.x,y:s.y-5.48,d:-s.z+44,yaw:0,scale:1}]}]}
  const view=d=>{w.camera.position.set(s.x,s.y+1,s.z+d);w.camera.lookAt(s.x,s.y,s.z);updateBirds(w,null,false);return w.birds.mesh}
  const m=view(5),n=m.count,flags=()=>Array.from({length:m.count},(_,i)=>m.geometry.attributes.pose.getW(i))
  assert.ok(flags().some(f=>f>=2)&&flags().some(f=>f<2));assert.equal(m.geometry.drawRange.count,m.geometry.index.count)
  assert.equal(view(52),m);assert.equal(m.count,n);assert.ok(flags().every(f=>f<2));assert.equal(m.geometry.drawRange.count,m.geometry.userData.coarse)
  assert.equal(w.scene.children.length,1);w.birds.dispose()
  const mat=featherMaterial(true),shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader}
  mat.onBeforeCompile(shader);assert.equal(shader.uniforms.featherSnow.value,1);assert.ok(shader.vertexShader.includes('vColor=mix'));mat.dispose()
})
