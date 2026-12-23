import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'
import {afterDark} from "../src/work.js"

const vertexShader='#include <begin_vertex>'
const fragmentShader=['color_fragment','normal_fragment_maps','aomap_fragment','opaque_fragment']
  .map(chunk=>'#include <'+chunk+'>').join('\n')
const compile=field=>{
  const shader={uniforms:{},vertexShader,fragmentShader}
  field.material.onBeforeCompile(shader)
  return shader
}
test('premium spire material is off on the lower rungs and still uses the original two terrain surfaces by day or night',()=>{
  for(const night of [false,true]){
    const course=makeCourse(0,0,{},'free',{hour:1,sky:0})
    if(night)afterDark(course)
    const scene=new Scene(),assets=Object.fromEntries(['range','noise','sastrugi','cutSnow'].map(key=>[key,new Texture()]))
    const field=new SnowField(scene,course,assets),sky=new Atmosphere(scene,course,assets,'ultra')
    try{
      const low=compile(field)
      assert.equal(low.uniforms.peakMassif,undefined)
      assert.doesNotMatch(low.fragmentShader,/float massif=/)
      sky.setDecorDetail(1)
      field.update(300)
      const premium=compile(field)
      assert.deepEqual(premium.uniforms.peakMassif.value.toArray(),[30,.72])
      assert.equal(premium.uniforms.nightLights.value,Number(night))
      assert.equal(premium.uniforms.snowNoise.value,assets.noise)
      const code=premium.fragmentShader
      assert.match(code,/float massif=smoothstep\(40\.,51\.,border\)/)
      assert.ok(code.indexOf('float massif=')>code.indexOf('vec3 snow='))
      const section=field.sections.find(q=>q.d===242)
      assert.equal(section.g.children.length,2)
      assert.equal(section.ridge.castShadow,false)
      assert.equal(section.g.children[0].material,section.ridge.material)
      sky.setDecorDetail(2)
      assert.equal(section.g.children.length,2)
      sky.setDecorDetail(0)
      assert.equal(compile(field).fragmentShader,low.fragmentShader)
      assert.equal(section.ridge.visible,false)
      field.setDetail(0)
      assert.doesNotMatch(compile(field).fragmentShader,/float massif=/)
    }finally{
      field.dispose();sky.dispose()
      for(const asset of Object.values(assets))asset.dispose()
    }
  }
})
