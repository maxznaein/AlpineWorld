import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {liveDayLight,livingDaySeconds,livingLightAllowed} from '../src/day.js'
import {cloudTransmissionAt} from '../src/living-light.js'
import {makeCourse} from '../src/trails.js'
import {Atmosphere} from '../src/alpine.js'

test('only local free descents and roam lifts opt into a moving visual day',()=>{
  assert.equal(livingLightAllowed({mode:'free',screen:'ride'}),true)
  assert.equal(livingLightAllowed({mode:'free',screen:'lift',roam:true}),true)
  assert.equal(livingLightAllowed({mode:'free',screen:'lift'}),false)
  for(const mode of ['race','slalom','downhill','cross','park','glade','bumps'])
    assert.equal(livingLightAllowed({mode,screen:'ride',roam:true}),false)
  for(const screen of ['menu','edit','map','finish'])
    assert.equal(livingLightAllowed({mode:'free',screen,roam:true}),false)
  assert.equal(livingLightAllowed({mode:'free',screen:'ride',locked:true}),false)
})

test('a clear day advances from the chosen hour to a stable last crown, without writing to the selected weather or snow',()=>{
  const c=makeCourse(1,0,{},'free',{hour:0,sky:4})
  const dayCopy=JSON.stringify(c.day),snowPoints=[[-2,48],[4,210],[1,462]],snap=()=>snowPoints.map(([x,d])=>c.surface(x,d))
  const untouched=snap(),states=[0,180,600,1000,1200,livingDaySeconds,6000].map(s=>liveDayLight(c.m,c.day,s))
  assert.deepEqual(states.map(v=>v.phase),states.map(v=>v.phase).sort((a,b)=>a-b))
  assert.equal(states[0].phase,0)
  assert.equal(states.at(-1).phase,4)
  assert.equal(states.at(-1).last,1)
  assert.ok(states[4].late>0)
  assert.equal(states.at(-1).set[9],8.5)
  assert.equal(JSON.stringify(c.day),dayCopy)
  assert.deepEqual(snap(),untouched)
  for(const weather of [1,2,6]){
    const wet=makeCourse(4,0,{},'free',{hour:3,sky:weather})
    assert.equal(liveDayLight(wet.m,wet.day,600).shadow,0)
  }
  const night=makeCourse(5,0,{},'free')
  assert.equal(liveDayLight(night.m,night.day,1200).shadow,0)
  assert.equal(liveDayLight(night.m,night.day,1200).last,0)
})

test('clouds give bounded neutral shade translated in world-space and a dark valley still sees natural skylight',()=>{
  const field=new T.Vector4(22,56,.26,0)
  const values=Array.from({length:32},(_,i)=>cloudTransmissionAt(field,i*52,900-i*31))
  assert.ok(Math.min(...values)>=.74&&Math.min(...values)<.78&&Math.max(...values)===1,values)
  const moved=new T.Vector4(field.x+37,field.y-10,field.z,0)
  for(let i=0;i<values.length;i++)
    assert.equal(cloudTransmissionAt(moved,i*52+37,900-i*31-10),values[i])
})

test('atmosphere shares one drifting mask and one rising shade boundary, with no sky geometry cost or state left in fixed scenes',()=>{
  const c=makeCourse(12,0,{},'free',{hour:1,sky:0}),scene=new T.Scene()
  const assets={noise:new T.Texture(),range:new T.Texture()},a=new Atmosphere(scene,c,assets,'ultra')
  const u=a.material.uniforms, base=u.sunEdge.value.toArray(),dir=u.sunDir.value.toArray()
  try{
    a.setDecorDetail(2)
    assert.strictEqual(a.ranges.children[0].material.uniforms.cloudLight,u.cloudLight)
    assert.strictEqual(a.grandValley.material.uniforms.cloudLight,u.cloudLight)
    const children=a.root.children.length
    a.livingLight(64,false,true)
    const cloud=u.cloudLight.value.toArray(),dawn=u.sunEdge.value.x
    assert.ok(cloud[2]>0)
    a.livingLight(104,false,true)
    assert.notDeepEqual(u.cloudLight.value.toArray().slice(0,2),cloud.slice(0,2))
    a.livingLight(1220,false,true)
    assert.ok(u.sunEdge.value.x>dawn+100&&u.liveRange.value.y>.9)
    assert.notDeepEqual(u.sunDir.value.toArray(),dir)
    assert.equal(a.root.children.length,children)
    const y=c.middle(c.length)+1
    a.update(1,{x:c.center(c.length),y,d:c.length},true)
    assert.ok(a.sun.intensity<a.power*.15)
    a.livingLight(1221,true,false)
    assert.equal(u.cloudLight.value.z,0)
    a.livingLight(null)
    assert.deepEqual(u.sunEdge.value.toArray(),base)
    assert.deepEqual(u.sunDir.value.toArray(),dir)
    assert.deepEqual(u.liveRange.value.toArray(),[0,0,0,0])
  }finally{a.dispose();Object.values(assets).forEach(t=>t.dispose())}
})
