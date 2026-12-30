import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('the phone draws the same far range, with snow by the hour, and the ride mesh stays in place',()=>{
  const c=makeCourse(0,0,{},'free',{hour:2,sky:0}),scene=new Scene()
  const assets=Object.fromEntries(['noise','sastrugi','cutSnow','range'].map(k=>[k,new Texture()]))
  assets.range.image={width:4568,height:1713}
  const sky=new Atmosphere(scene,c,assets,'eco'),field=new SnowField(scene,c,assets)
  const orig=field.sections[0].g.children[0].geometry
  const position=orig.attributes.position,cond=orig.attributes.cond,vertices=orig.index
  const document=globalThis.document
  let canvasCalls=0
  try{
    globalThis.document={createElement:()=>{canvasCalls++;throw Error('no canvas readback allowed')}}
    sky.setDecorDetail(0)
    assert.equal(sky.material.uniforms.rangeMap.value,assets.range)
    assert.equal(sky.material.defines.FULL_AIR,undefined)
    assert.equal(field.material.defines.PHONE_SPIRE,1)
    // By night the snow of the far range is as dark as the night.
    const night=new Atmosphere(new Scene(),makeCourse(5,0,{},'free'),assets,'eco')
    assert.ok(night.material.uniforms.phoneSnowTint.value.x<.5*sky.material.uniforms.phoneSnowTint.value.x)
    night.dispose()
    assert.equal(canvasCalls,0)
    assert.equal(orig.attributes.position,position)
    assert.equal(orig.attributes.cond,cond)
    assert.equal(orig.index,vertices)
    assert.equal(orig.attributes.phoneMineral.count,position.count)
    assert.equal(orig.attributes.phoneMineral.normalized,true)
    for(let i=0;i<position.count;i++){
      if(Math.abs(orig.attributes.uv.getX(i))-orig.attributes.uv.getY(i)<29)
        assert.equal(orig.attributes.phoneMineral.getX(i),0)
    }
    globalThis.document=undefined
    sky.setDecorDetail(2)
    assert.equal(sky.material.defines.FULL_AIR,1)
    assert.equal(field.material.defines.PHONE_SPIRE,undefined)
    sky.setDecorDetail(0)
    assert.equal(field.material.defines.PHONE_SPIRE,1)
    assert.equal(canvasCalls,0)
    sky.dispose()
  }finally{
    globalThis.document=document
    field.dispose()
    for(const t of Object.values(assets))t.dispose()
  }
})
