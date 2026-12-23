import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,SnowField,bakePhonePanorama} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('one small phone colour bake leaves the original silhouette and ride mesh in place',()=>{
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
    assert.equal(sky.ranges,undefined)
    assert.equal(sky.material.uniforms.rangeMap.value,assets.range)
    assert.equal(sky.material.defines.PHONE_WINTER,1)
    assert.equal(field.material.defines.PHONE_SPIRE,1)
    const phone=sky.material.uniforms.phoneWinterMap.value
    assert.ok(phone?.isDataTexture)
    assert.deepEqual([phone.image.width,phone.image.height],[256,96])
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
    assert.equal(sky.material.defines.PHONE_WINTER,undefined)
    assert.equal(field.material.defines.PHONE_SPIRE,undefined)
    sky.setDecorDetail(0)
    assert.equal(sky.material.uniforms.phoneWinterMap.value,phone)
    assert.equal(canvasCalls,0)
    const second=bakePhonePanorama(assets.range,c)
    assert.deepEqual(second.image.data,phone.image.data)
    second.dispose()
    assert.equal(bakePhonePanorama(new Texture(),c),null)
    let disposed=false
    phone.addEventListener('dispose',()=>{disposed=true})
    sky.dispose()
    assert.equal(disposed,true)
  }finally{
    globalThis.document=document
    field.dispose()
    for(const t of Object.values(assets))t.dispose()
  }
})
