import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {flightMesh,flightPlan,updateSky} from '../src/wild-sky.js'

const course=()=>({seed:131,length:2000,center:()=>0,middle:()=>0,m:{type:'sun'}})
function rig(){
  const w={c:course(),camera:new T.PerspectiveCamera(50,1.7,.072,560),scenery:{root:new T.Group()},mode:'ride',rung:0,localAmbience:{tone(...args){tones.push(args)}}},tones=[]
  w.camera.position.set(0,2,-120)
  return {w,tones}
}
function approach(w,kind){
  for(let win=0;win<60;win++){
    const p=flightPlan(w.c,0,win)
    if(p?.kind===kind){w.camera.lookAt(p.x,p.y,p.z);return {d:120,time:137*win+p.start+p.duration/2}}
  }
  throw Error('No seeded crossing for '+kind)
}
test('far sky: repeatable, sparse and independent of the course and game clocks',()=>{
  const c=course(),all=new Set();let empty=0,seconds=0
  for(let band=0;band<8;band++)for(let win=0;win<40;win++){
    const p=flightPlan(c,band,win)
    assert.deepEqual(p,flightPlan(c,band,win))
    if(!p){empty++;continue}
    assert.ok(p.start>0&&p.start+p.duration<137)
    all.add(p.kind);seconds+=p.duration
  }
  assert.equal(all.size,3);assert.ok(empty>0);assert.ok(seconds/(8*40*137)<.18)
  assert.deepEqual(Object.keys(c),['seed','length','center','middle','m'])
})
test('far sky: one instanced draw and the procedural geometry stays small',()=>{
  for(const kind of ['paraglider','helicopter','aircraft']){
    const mesh=flightMesh(kind),g=mesh.geometry
    assert.ok(mesh.isInstancedMesh&&mesh.count===1);assert.ok(mesh.material.forceSinglePass&&!mesh.castShadow);assert.equal(mesh.material.fog,false)
    assert.ok(g.index.count>0&&g.index.count/3<=8000);assert.equal(g.groups.length,0)
    assert.ok([...g.attributes.position.array].every(Number.isFinite))
    if(kind==='aircraft'){
      assert.equal(g.attributes.color.itemSize,4)
      const tail=Array.from({length:g.attributes.position.count},(_,i)=>i).filter(i=>g.attributes.position.getX(i)<=-72)
      assert.ok(tail.length>0&&tail.every(i=>g.attributes.color.getW(i)===0))
    }
    if(kind==='helicopter')assert.ok(g.attributes.rotor.array.includes(1))
    g.dispose();mesh.material.dispose();mesh.dispose()
  }
})
test('far sky: only one at a time, projected culling, a quiet distance cue, removal and quality gates',()=>{
  const {w,tones}=rig()
  let r=approach(w,'helicopter');const loading={...w,scenery:null}
  updateSky(loading,r,false);assert.equal(loading.skyTraffic,undefined)
  w.camera.lookAt(0,2,200)
  updateSky(w,r,false);assert.equal(w.skyTraffic.models.size,0);assert.equal(tones.length,0)
  for(const kind of ['helicopter','paraglider','aircraft']){
    r=approach(w,kind);updateSky(w,r,false);updateSky(w,r,false)
    assert.equal(w.skyTraffic.shown.name,'Distant '+kind)
    assert.equal(w.skyTraffic.root.children.filter(m=>m.visible).length,1)
  }
  assert.equal(tones.length,4);assert.ok(tones.every(([,d,g])=>d<.3&&g<.01))
  for(const stop of [()=>{w.rung=3},()=>{w.calm=true},()=>{w.localAmbience=null},()=>{w.c.m.dark=true},
    ()=>{w.c.m.type='snow'},()=>{w.birds={raptorVisible:true}}]){
    const {w:good}=rig();w.rung=0;w.calm=false;w.birds=null;w.c.m={type:'sun'};w.localAmbience=good.localAmbience
    updateSky(w,r,false);assert.ok(w.skyTraffic.shown);stop();updateSky(w,r,false);assert.equal(w.skyTraffic.shown,null)
  }
  w.birds=null;updateSky(w,r,false);const held=w.skyTraffic.shown
  updateSky(w,{...r,time:0},true);assert.equal(w.skyTraffic.shown,held)
  w.skyTraffic.dispose();assert.equal(w.scenery.root.children.length,0)
})
