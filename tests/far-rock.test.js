import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere} from '../src/alpine.js'
import {makeCourse,mountains} from '../src/trails.js'

test('far rock keeps per-resort strata and bounds optional basin/dome effects to the affected mountains',()=>{
  const inputs={noise:new Texture(),range:new Texture()}
  const palettes=new Set(),light=new Set()
  for(const [index,mountain] of mountains.entries()){
    const c=makeCourse(index,0,{},'free',{hour:1,sky:0})
    const scene=new Scene(),sky=new Atmosphere(scene,c,inputs,'ultra')
    const fog=scene.fog
    const expectedBasin={kestrel:.90,tasman:1}[mountain.id]??0
    const expectedDome=Number(mountain.id==='thimbrake')
    sky.setDecorDetail(0)
    assert.equal(sky.material.defines.FULL_AIR,undefined)
    assert.equal(sky.ranges,undefined)
    sky.setDecorDetail(1)
    assert.equal(sky.material.defines.FULL_AIR,1)
    const u=sky.material.uniforms
    assert.equal(u.rockFootFog.value,expectedBasin)
    assert.equal(u.snowDomeRelief.value,expectedDome)
    assert.equal(u.rangeMap.value,inputs.range)
    assert.equal(u.grain.value,inputs.noise)
    palettes.add(u.panoramaStoneLow.value.toArray().join(','))
    light.add(u.panoramaStoneHigh.value.toArray().join(','))
    const bands=[...sky.ranges.children]
    assert.equal(bands.length,2)
    for(const band of bands){
      const v=band.material.uniforms
      assert.equal(v.rockFootFog.value,expectedBasin)
      assert.equal(v.snowDomeRelief.value,expectedDome)
      assert.deepEqual(u.panoramaStrata.value.toArray(),v.strata.value.toArray())
      assert.equal(v.horizonMap.value,inputs.range)
      assert.equal(v.grain.value,inputs.noise)
    }
    sky.setDecorDetail(2)
    assert.deepEqual(sky.ranges.children,bands)
    sky.setDecorDetail(0)
    assert.equal(sky.material.defines.FULL_AIR,undefined)
    assert.equal(sky.ranges.visible,false)
    assert.equal(scene.fog,fog)
    sky.dispose()
  }
  assert.equal(palettes.size,mountains.length)
  assert.equal(light.size,mountains.length)
  inputs.noise.dispose()
  inputs.range.dispose()
})
