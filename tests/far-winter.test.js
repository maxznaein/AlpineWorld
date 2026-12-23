import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,lightSets} from '../src/alpine.js'
import {makeCourse,mountains} from '../src/trails.js'

test('far winter retains the original two band meshes and the old low-preset and course fog settings',()=>{
  const maps={noise:new Texture(),range:new Texture()}
  const dress=new Map()
  for(let m=0;m<12;m++){
    const course=makeCourse(m,0,{},'free',{hour:1,sky:0}),scene=new Scene()
    const sky=new Atmosphere(scene,course,maps,'high')
    sky.setDecorDetail(0)
    assert.equal(sky.ranges,undefined)
    assert.equal(sky.material.defines.FULL_AIR,undefined)
    const fog=scene.fog
    assert.equal(fog.density,(course.m.light||lightSets[course.m.weather])[6])
    sky.setDecorDetail(2)
    assert.equal(sky.ranges.children.length,2)
    const retention=sky.material.uniforms.panoramaWinter.value
    dress.set(mountains[m].id,retention)
    for(const band of sky.ranges.children){
      assert.equal(band.geometry.attributes.position.count,288*11)
      assert.equal(band.geometry.index.count,288*10*6)
      assert.equal(band.material.uniforms.rangeWinter.value,retention)
      assert.equal(band.material.uniforms.grain.value,maps.noise)
      assert.equal(band.material.uniforms.horizonMap.value,maps.range)
      assert.equal(band.castShadow,false)
    }
    sky.setDecorDetail(0)
    assert.equal(sky.ranges.visible,false)
    assert.equal(sky.material.defines.FULL_AIR,undefined)
    assert.equal(scene.fog,fog)
    sky.dispose()
  }
  for(const dry of ['tasman','cairn','condor'])assert.ok(dress.get(dry)<dress.get('vento'))
  for(const snowy of ['arolla','asahi','thimbrake'])assert.ok(dress.get(snowy)>dress.get('vento'))
})
