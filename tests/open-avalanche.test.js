import test from 'node:test'
import assert from 'node:assert/strict'
import {createAvalanche,middle,reach,slide} from '../src/open-avalanche.js'
import {openMountains} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
const memory=(data={})=>({data,getItem:k=>data[k]??null,setItem(k,v){data[k]=v}})
const dt=1/60,map=openMountains.find(m=>m.id===slide.map)
// A rider who goes straight down the middle, `off` metres to one side, at a steady speed.
function run(speed,{store=memory(),off=0,free=true,until=400}={}){
  const a=createAvalanche(store,map),said=[],r={d:slide.gate-10,x:middle(slide.gate-10),speed,time:0,contact:true}
  for(let t=0;t<until&&(t<3||a.phase==='run');t+=dt){
    r.d+=speed*dt;r.x=middle(r.d)+(r.d>slide.gate+40?off:0);r.time+=dt
    a.step(r,dt,(k,v)=>said.push(v.text),free)
  }
  return {a,r,said,store}
}
test('skiing between the flags sets it off; a quick rider outruns it and the best time is kept',()=>{
  const {a,said,store}=run(15)
  assert.equal(a.phase,'');assert.match(said.at(-1),/You outran it/);assert.match(said.at(-1),/New best/)
  const kept=Object.values(store.data);assert.equal(kept.length,1);assert.ok(+kept[0]>30&&+kept[0]<200)
  assert.match(createAvalanche(store,map).text(),/avalanche outrun/)
  assert.match(run(12.5,{store}).said.at(-1),/Best /)
  assert.match(run(15,{store}).said.at(-1),/Best /,'the same time again is not a new best')
})
test('however fast the start, the snow is soon close behind again',()=>{
  const a=createAvalanche(memory(),map),r={d:slide.gate-10,x:0,speed:17,time:0,contact:true}
  for(;r.d<slide.gate+420;){r.d+=17*dt;r.x=middle(r.d);a.step(r,dt,()=>{},true)}
  assert.ok(a.gap<75,'only '+a.gap.toFixed(0)+' m');assert.ok(a.gap>30)
})
test('a slow rider is buried, and is put back above the flags',()=>{
  const {a,said}=run(5)
  assert.equal(a.phase,'buried');assert.match(said.at(-1),/Buried/)
  assert.ok(a.again.d<slide.gate);assert.equal(a.due,false)
  for(let t=0;t<2;t+=dt)a.step({d:500,x:middle(500),speed:0,time:9},dt,()=>{},true)
  assert.equal(a.due,true)
})
test('leaving its path is safe but keeps no time',()=>{
  const {a,said,store}=run(9,{off:slide.half*1.7})
  assert.equal(a.phase,'');assert.match(said.at(-1),/out of its way/);assert.deepEqual(store.data,{})
})
test('nothing starts beside the flags, during another job, or on another mountain',()=>{
  assert.equal(run(15,{free:false}).said.length,0)
  const a=createAvalanche(memory(),map),r={d:slide.gate-1,x:middle(slide.gate)+12,speed:9,time:0,contact:true}
  a.step(r,dt,()=>{},true);r.d+=2;a.step(r,dt,()=>{},true);assert.equal(a.phase,'')
  const other=createAvalanche(memory(),openMountains.find(m=>m!==map))
  other.step({...r,x:middle(slide.gate),d:slide.gate-1},dt,()=>{},true);other.step({...r,x:middle(slide.gate),d:slide.gate+1},dt,()=>{},true)
  assert.equal(other.phase,'');assert.equal(other.text(),'');assert.deepEqual(other.marks(),[])
})
test('bad saves are ignored, and the snow runs ahead along both sides',()=>{
  for(const bad of ['x','-4','null','1e9'])assert.equal(createAvalanche(memory({'alpineworld.avalanche.v1':bad}),map).best,0)
  assert.equal(reach(0),0);assert.ok(reach(1)>30);assert.equal(reach(1),reach(-1))
})
test('the flags stand on clear snow, and the way down the middle has no trees',()=>{
  const c=map.openCourse(null,shape)
  for(const o of c.obstacles){
    if(Math.abs(o.d-slide.gate)<20)assert.ok(Math.abs(o.x-middle(o.d))>7,o.kind+' at the flags')
    if(o.kind==='tree'&&o.d>slide.gate&&o.d<slide.end)assert.ok(Math.abs(o.x-middle(o.d))>9,'tree at '+o.d)
  }
})
