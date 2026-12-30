import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,lightSets} from '../src/alpine.js'
import {makeCourse,mountains} from '../src/trails.js'

test('the far range is the picture of the mountain, in the air of its own valley, and leaves the fog of the course alone',()=>{
  const maps={noise:new Texture(),range:new Texture()}
  for(const [index,{id}] of mountains.entries()){
    const c=makeCourse(index,0,{},'free',{hour:1,sky:0}),scene=new Scene(),sky=new Atmosphere(scene,c,maps,'ultra'),fog=scene.fog,u=sky.material.uniforms
    assert.equal(fog.density,(c.m.light||lightSets[c.m.weather])[6])
    for(const tier of [0,1,2,0]){
      sky.setDecorDetail(tier)
      assert.equal(sky.material.defines.FULL_AIR,tier?1:undefined)
      assert.equal(u.rangeMap.value,maps.range)
      assert.equal(u.rockFootFog.value,{kestrel:.90,tasman:1}[id]??0)
      assert.equal(scene.fog,fog)
    }
    sky.dispose()
  }
  maps.noise.dispose();maps.range.dispose()
})
