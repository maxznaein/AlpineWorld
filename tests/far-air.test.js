import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Atmosphere} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('premium far air uses the existing rings and holds its own clock for both reduced-motion controls',()=>{
  const previous=Object.fromEntries(['localStorage','matchMedia'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]))
  let saved=false,system=false
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>k==='aw2.settings'?JSON.stringify({calm:saved}):null}})
  Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:query=>({matches:query==='(prefers-reduced-motion: reduce)'&&system})})
  const assets={noise:new T.Texture(),range:new T.Texture()}
  const scene=new T.Scene(),course=makeCourse(7,0,{},'free',{hour:2,sky:0})
  const sky=new Atmosphere(scene,course,assets,'ultra')
  const rider={x:course.center(155),y:course.middle(155),d:155}
  try{
    const fog=scene.fog.density,clock=sky.farAir.farAirClock
    sky.setDecorDetail(0)
    sky.update(1,rider,true)
    assert.ok(!sky.ranges&&!sky.crestProfile&&!sky.material.defines.FULL_AIR)
    assert.equal(clock.value,0)
    sky.setDecorDetail(2)
    assert.ok(sky.material.defines.FULL_AIR)
    assert.equal(sky.ranges.children.length,2)
    assert.ok(sky.farAir.farAirDynamics.value.x>0)
    assert.ok(sky.ranges.children.every(o=>o.material.uniforms.farAirClock===clock))
    const profile=sky.crestProfile
    const camera=new T.PerspectiveCamera()
    camera.position.set(rider.x,rider.y+2,-rider.d);camera.updateMatrixWorld()
    sky.root.children[0].onBeforeRender(null,scene,camera)
    assert.ok(profile.texture.image.width===512&&profile.bytes.some((v,i)=>i%4===2&&v>0))
    const version=profile.texture.version
    camera.rotation.y=.8;camera.updateMatrixWorld()
    sky.root.children[0].onBeforeRender(null,scene,camera)
    assert.equal(profile.texture.version,version,'fixed camera position needs no new profile')
    camera.position.x+=3;camera.updateMatrixWorld()
    sky.root.children[0].onBeforeRender(null,scene,camera)
    assert.ok(profile.texture.version>version,'moving camera updates parallax')

    sky.update(2,rider,true);sky.update(7,rider,true)
    assert.equal(clock.value,5)
    saved=true
    sky.update(8,rider,true);sky.update(19,rider,true)
    assert.equal(clock.value,5)
    saved=false;system=true
    sky.update(20,rider,true);sky.update(25,rider,true)
    assert.equal(clock.value,5)
    assert.equal(sky.material.uniforms.clock.value,25,'original sky clock unaffected')
    system=false
    sky.update(26,rider,true)
    assert.equal(clock.value,6)
    sky.setDecorDetail(0);sky.update(42,rider,true)
    assert.ok(!sky.ranges.visible)
    assert.equal(clock.value,6)
    assert.equal(scene.fog.density,fog)
  }finally{
    sky.dispose()
    for(const v of Object.values(assets))v.dispose()
    for(const [k,d] of Object.entries(previous))if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]
  }
})
