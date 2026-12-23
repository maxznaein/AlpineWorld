import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Scenery} from '../src/scenery.js'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {makeCourse,mountains} from '../src/trails.js'
import {rockForm,stones} from '../src/rock-forms.js'
import {bankRockShader} from '../src/snow-shade.js'

const texture=()=>{const t=new T.Texture();t.userData.shared=true;return t}
const fauxCanvas=new Proxy({},{
  get:(_,name)=>name.startsWith('create')?()=>({addColorStop(){}}):()=>{},set:()=>true
})
function withScenery(m,fn){
  const document=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>fauxCanvas})}
  const root=new T.Scene(),c=makeCourse(m,0,{},'free')
  const assets={spruce:texture(),boughs:texture(),noise:texture()}
  let scenery
  try{scenery=new Scenery(root,c,assets);fn(scenery,c)}
  finally{
    scenery?.dispose()
    for(const t of Object.values(assets))t.dispose()
    globalThis.document=document
  }
}
const read=(p,i)=>new T.Vector3().fromBufferAttribute(p,i)
const near=s=>s.sections.filter(q=>q.fractured&&q.near)

test('broken rock is drawn on High and Ultra only, finest beside the rider, and given back',()=>{
  withScenery(0,(s,c)=>{
    const initial=s.sections.map(q=>q.mesh),solids=c.solids,places=JSON.stringify(s.rocks)
    s.update(127,true,1,'eco');s.update(127,true,1,'high')
    assert.ok(s.sections.every(q=>!q.fractured&&!q.shade&&q.mesh.geometry===q.base),'Medium and Eco keep the plain boulders')
    s.setDecorDetail(1)
    const q=near(s)[0],far=s.sections.find(q=>q.g.visible&&q.fractured&&!q.near)
    assert.equal(q.mesh.geometry,q.fractured)
    assert.ok(q.shade&&!far.shade,'the shade at the foot is for near rocks')
    const each=q=>(q.fractured.index.count-q.base.index.count)/q.stones.length
    assert.ok(each(q)>1.5*each(far))
    const high=q.fractured.index.count
    s.setDecorDetail(2)
    assert.ok(q.fractured.index.count>1.5*high)
    assert.ok(s.sections.every((q,i)=>q.mesh===initial[i]))
    assert.equal(c.solids,solids);assert.equal(JSON.stringify(s.rocks),places)
    const built=q.fractured
    s.update(127,true,1,'ultra');assert.equal(q.fractured,built,'nothing is rebuilt while the rider stays')
    let gone=0
    built.addEventListener('dispose',()=>gone++);q.shade.geometry.addEventListener('dispose',()=>gone++)
    s.update(c.length-35,true,1,'ultra')
    assert.equal(gone,2,'long-passed sections are let go')
    // On the run it is one rock a frame, so a new section never stalls it.
    assert.ok(s.sections.every(q=>!q.fractured));assert.equal(s.sections.filter(q=>q.job).length,1)
    for(let k=0;k<150;k++)s.update(c.length-35,true,1,'ultra')
    assert.ok(s.sections.some(q=>q.d>c.length-100&&q.fractured))
    s.setDecorDetail(0);s.update(127,true,1,'high')
    assert.ok(s.sections.every(q=>!q.fractured&&!q.shade&&q.mesh.geometry===q.base&&q.g.children.length===1))
  })
})

test('each broken rock keeps to the room of its plain boulder, meets the snow, and no other prop changes',()=>{
  for(const mountain of [0,4,7,8])withScenery(mountain,(s,c)=>{
    s.setDecorDetail(2);s.update(127,true,1,'ultra')
    const shapes=new Set()
    for(const q of s.sections.filter(q=>q.fractured)){
      const a=q.base.attributes,b=q.fractured.attributes,total=a.position.count,own=q.fine?.attributes.position.count??total,idx=q.fractured.index.array
      for(const k of ['position','normal','color'])assert.deepEqual(b[k].array.subarray(0,3*total),a[k].array)
      assert.ok(b.position.array.every(Number.isFinite)&&b.normal.array.every(Number.isFinite))
      const plain=new Uint8Array(total)
      // Close by, the plain huts make way too (homestead.js), and the poles and mats (piste-furniture.js).
      for(const {start,count} of [...q.stones,...q.home?q.homes:[],...q.swaps.map(([start,count])=>({start,count}))])plain.fill(1,start,start+count)
      const kept=[],props=[]
      for(const i of idx)if(i<total)kept.push(i)
      for(const i of q.base.index.array)if(!plain[i])props.push(i)
      assert.deepEqual(kept,props,'the plain boulders and near huts are out, everything else is as it was')
      // Every new corner lies in the room of some boulder of the section, or below it.
      const rooms=q.stones.filter(t=>!t.lid).map(t=>new T.Box3().setFromPoints(Array.from({length:t.count},(_,k)=>read(a.position,k+t.start))).expandByScalar(1e-4))
      const reached=rooms.map(()=>false)
      for(let i=own;i<b.position.count;i++){
        const v=read(b.position,i),at=rooms.findIndex(m=>v.x>=m.min.x&&v.x<=m.max.x&&v.z>=m.min.z&&v.z<=m.max.z&&v.y<=m.max.y)
        assert.ok(at>=0,'inside its boulder')
        rooms.forEach((m,k)=>{if(m.containsPoint(v)&&v.y>m.max.y-.12*(m.max.y-m.min.y))reached[k]=true})
      }
      rooms.forEach((m,k)=>{
        const top=c.heightAt((m.min.x+m.max.x)/2,-(m.min.z+m.max.z)/2)
        if(m.min.y>top-3&&m.max.y>top+.8)assert.ok(reached[k],'and as tall as it')
      })
      for(const t of q.stones)if(t.r)shapes.add([t.x,t.z].join())
      // Outward faces: the shading normal agrees with the triangle's own.
      let wrong=0,faces=0
      for(let i=0;i<idx.length;i+=3)if(idx[i]>=own){
        const [A,B,C]=[0,1,2].map(k=>read(b.position,idx[i+k]))
        faces++;if(B.sub(A).cross(C.sub(A)).dot(read(b.normal,idx[i]))<0)wrong++
      }
      assert.ok(wrong<.02*faces,wrong+' of '+faces+' faces folded')
    }
    assert.ok(shapes.size>20)
  })
})

test('no two rocks alike, and the same rock every time',()=>{
  const at=(x,z)=>rockForm({x,y:0,z,r:2,scale:[1,.8,1.2],tilt:0,axis:1,box:{min:[x-2,-1.5,z-2],max:[x+2,1.5,z+2]}},6,stones.vento,()=>-.3)
  const near=(a,b)=>a.P.length===b.P.length&&a.P.every((v,i)=>Math.abs((v-(i%3===0?a.x:i%3===2?a.z:0))-(b.P[i]-(i%3===0?b.x:i%3===2?b.z:0)))<.02)
  const three=[at(0,0),at(5,3),at(-4,9)]
  assert.ok(!near(three[0],three[1])&&!near(three[1],three[2])&&!near(three[0],three[2]))
  assert.deepEqual(at(5,3),three[1])
  for(const m of mountains)assert.equal(stones[m.id]?.length,5,m.id+' has its own stone')
})

test('bank exposure is compiled only with high scenery, separately from all snow detail levels',()=>{
  const c=makeCourse(0,0),scene=new T.Scene()
  const assets={noise:texture(),sastrugi:texture(),cutSnow:texture(),range:texture()}
  const field=new SnowField(scene,c,assets),sky=new Atmosphere(scene,c,assets,'high')
  const source=()=>{
    const s={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>#include <normal_fragment_maps>#include <aomap_fragment>#include <opaque_fragment>'}
    field.material.onBeforeCompile(s);return s.fragmentShader
  }
  try{
    const low=source()
    assert.doesNotMatch(low,/float exposedCore/)
    sky.setDecorDetail(1)
    const high=source(),p=high.indexOf('float exposedCore')
    assert.ok(p>high.indexOf('vec3 snow=')&&p<high.indexOf('diffuseColor.rgb=mix(snow,rock,rockMask)'))
    assert.ok(high.includes(bankRockShader))
    assert.doesNotMatch(bankRockShader,/\bsnow\s*(?:[+*\/-])?=/)
    sky.setDecorDetail(0)
    assert.equal(source(),low,'switching to Medium brings back the original shader')
    field.setDetail(0)
    assert.doesNotMatch(source(),/float exposedCore/)
  }finally{
    field.dispose();sky.dispose()
    for(const t of Object.values(assets))t.dispose()
  }
})
