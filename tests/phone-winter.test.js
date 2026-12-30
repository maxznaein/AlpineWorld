import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,SnowField,rockScan} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('a phone has the photographed cliff and the far range too, dark by night, on the snow it rides',()=>{
  const c=makeCourse(0,0,{},'free',{hour:2,sky:0}),scene=new Scene()
  const assets=Object.fromEntries(['noise','sastrugi','cutSnow','range'].map(k=>[k,new Texture()]))
  const sky=new Atmosphere(scene,c,assets,'eco'),field=new SnowField(scene,c,assets)
  const night=new Atmosphere(new Scene(),makeCourse(5,0,{},'free'),assets,'eco')
  const geometry=field.sections[0].g.children[0].geometry,names=Object.keys(geometry.attributes)
  const compiled=()=>{const s={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>'};field.material.onBeforeCompile(s);return s}
  try{
    sky.setDecorDetail(0)
    assert.equal(sky.material.uniforms.rangeMap.value,assets.range)
    assert.equal(sky.material.defines.FULL_AIR,undefined)
    assert.ok(night.material.uniforms.phoneSnowTint.value.x<.5*sky.material.uniforms.phoneSnowTint.value.x)
    const phone=compiled()
    assert.equal(phone.uniforms.rockScan,rockScan)
    assert.match(phone.fragmentShader,/scanned\(vCoord\+17\.,wallDx/)
    sky.setDecorDetail(2);assert.doesNotMatch(compiled().fragmentShader,/wallDx/)
    sky.setDecorDetail(0);assert.equal(compiled().fragmentShader,phone.fragmentShader)
    assert.deepEqual(Object.keys(geometry.attributes),names)
  }finally{
    field.dispose();sky.dispose();night.dispose()
    for(const t of Object.values(assets))t.dispose()
  }
})
