import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Atmosphere,sunVector} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('premium wet backdrop preserves course light/fog and holds both wet art clocks for game and OS motion preferences',()=>{
  const desc=Object.fromEntries(['localStorage','matchMedia'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]))
  let calm=false,system=false
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>
    k==='aw2.settings'?JSON.stringify({calm}):null}})
  Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:q=>({matches:q==='(prefers-reduced-motion: reduce)'&&system})})
  const assets={range:new T.Texture(),noise:new T.Texture()}
  assets.range.image={width:64,height:32}
  try{
    for(const [skyId,kind] of [[0,0],[1,1],[2,2],[6,3],[5,4]]){
      calm=system=false
      const c=makeCourse(4,2,{},'race',{hour:2,sky:skyId}),scene=new T.Scene()
      const sky=new Atmosphere(scene,c,assets,'ultra')
      const settings=sky.wetArt.wetBackdropStyle
      const rider={x:c.center(144),y:c.middle(144),d:144}
      const fog=scene.fog,density=fog.density,sunDir=sunVector(c).toArray()
      const oldClock=sky.material.uniforms.clock,farClock=sky.farAir.farAirClock
      try{
        assert.equal(settings.value.x,kind)
        assert.deepEqual(sky.material.uniforms.sunDir.value.toArray(),sunDir)
        assert.equal(sky.ranges,undefined)
        sky.setDecorDetail(0)
        sky.update(1,rider,true)
        assert.equal(oldClock.value,1)
        assert.equal(farClock.value,0)
        assert.equal(sky.material.defines.FULL_AIR,undefined)
        sky.setDecorDetail(2)
        assert.equal(sky.ranges.children.length,2)
        assert.ok(sky.ranges.children.every(q=>q.material.uniforms.wetBackdropStyle===settings))
        assert.ok(sky.ranges.children.every(q=>q.material.uniforms.farAirClock===farClock))
        if(kind){
          const real=sky.ranges.children[1].geometry.attributes.position.array
          const [x,y,z]=sky.wetArt.wetSunSlope.value.toArray()
          assert.ok(real.some((v,i)=>i%3===0&&v===x&&real[i+1]===y&&real[i+2]===z))
        }
        sky.update(2,rider,true);sky.update(7,rider,true)
        assert.equal(farClock.value,5)
        assert.equal(oldClock.value,kind?5:7)
        calm=true
        sky.update(8,rider,true);sky.update(19,rider,true)
        assert.equal(farClock.value,5)
        assert.equal(oldClock.value,kind?5:19)
        calm=false;system=true
        sky.update(20,rider,true);sky.update(25,rider,true)
        assert.equal(farClock.value,5)
        assert.equal(oldClock.value,kind?5:25)
        system=false
        sky.update(26,rider,true)
        assert.equal(farClock.value,6)
        assert.equal(oldClock.value,kind?6:26)
        sky.setDecorDetail(0)
        sky.update(42,rider,true)
        assert.equal(oldClock.value,42);assert.equal(farClock.value,6)
        assert.equal(scene.fog,fog)
        assert.equal(fog.density,density)
        assert.deepEqual(sky.material.uniforms.sunDir.value.toArray(),sunDir)
      }finally{sky.dispose()}
    }
  }finally{
    for(const t of Object.values(assets))t.dispose()
    for(const [k,d] of Object.entries(desc))if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]
  }
})
