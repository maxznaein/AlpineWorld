import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Scene,Texture} from 'three'
import {makeCourse} from '../src/trails.js'
import {openCourse} from '../src/open-mountain.js'
import {shape} from '../src/solids.js'
import {OpenGround} from '../src/open-view.js'
import {SnowField} from '../src/alpine.js'

function digest(meshes,attrs){
 const h=createHash('sha256')
 for(const m of meshes){
  for(const buf of [m.geometry.index,...attrs.map(k=>m.geometry.getAttribute(k))]){
   const a=buf.array
   h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength))
  }
 }
 return h.digest('hex')
}
const maps=()=>Object.fromEntries(['noise','sastrugi','cutSnow'].map(k=>[k,new Texture()]))
test('load pacer can stop inside the first piste section; the finished mesh is identical to D1',()=>{
 const field=new SnowField(new Scene(),makeCourse(0,0,{},'free'),maps(),true)
 try{
  assert.equal(field.sections.length,0)
  const load=field.buildSections(true)
  assert.equal(load.next().done,false)
  assert.equal(field.sections.length,0)
  let slices=1
  for(const d of load)slices++
  assert.ok(slices>field.sections.length*5)
  assert.equal(field.sections.length,15)
  // Moved on purpose on 30 December 2026: level snow under the lift stations, and no pyramids on the outer edge (41 m out and more); later that day only `cond`: ice lies in ragged sheets.
  assert.equal(digest(field.sections.map(s=>s.g.children[0]),['position','normal','uv','cond']),'75d0c74f853253d7e265077029475121f6826b994da926bcdeed14f1399286fa')
  // CPU topology can be shared; disposing one GPU attribute must not dispose a neighbor's.
  const indices=field.sections.map(s=>s.g.children[0].geometry.index)
  assert.equal(new Set(indices).size,indices.length)
  assert.ok(new Set(indices.map(i=>i.array)).size<indices.length)
 }finally{field.dispose()}
})
test('the paced Tarnholt start shows the identical set of tiles and triangle bytes as the original synchronous start',()=>{
 function render(defer){
  const field=new OpenGround(new Scene(),openCourse({hour:2,sky:0},shape),maps(),defer)
  try{
   if(defer){
    assert.equal(field.tiles.size,0)
    const work=field.prepareStart()
    assert.equal(work.next().done,false);assert.equal(field.tiles.size,0)
    let slices=1;for(const n of work)slices++
    assert.ok(slices>field.tiles.size)
   }
   const shown=[...field.tiles.entries()].filter(([,t])=>t.g?.visible).sort((a,b)=>a[0].localeCompare(b[0]))
   assert.ok(shown.length>24)
   return {keys:shown.map(t=>t[0]),hash:digest(shown.map(([,t])=>t.g),['position','normal','uv','cond','canopy'])}
  }finally{field.dispose()}
 }
 assert.deepEqual(render(true),render(false))
})
import {settlePrograms} from '../src/governor.js'
test('parallel shader polling never reads blocking statuses and stops on ready, supersession, timeout or context loss',async()=>{
 for(const end of ['ready','stale','timeout','lost','absent']){
  let t=0,reads=0,paints=0
  const gl={isContextLost:()=>end==='lost'&&paints>1,getProgramParameter:(p,flag)=>{assert.equal(flag,91);reads++;return end==='ready'&&t>=p*10}}
  await settlePrograms(gl,end==='absent'?null:{COMPLETION_STATUS_KHR:91},[1,2,2,null],()=>end!=='stale'||paints<1,
   async()=>{paints++;t+=10},()=>t,30)
  if(end==='ready')assert.equal(paints,2)
  if(end==='timeout')assert.equal(paints,3)
  if(end==='stale')assert.equal(paints,1)
  if(end==='lost')assert.equal(paints,2)
  if(end==='absent'){assert.equal(reads,0);assert.equal(paints,0)}
 }
})
