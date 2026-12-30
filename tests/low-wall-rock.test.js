import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {bankRockShader} from '../src/snow-shade.js'
import {makeCourse} from '../src/trails.js'

test('lower rock walls are the photographed cliff, looked up on rock alone, without adding a mesh',()=>{
  const scene=new Scene(),course=makeCourse(6,0,{},'free',{hour:1,sky:0})
  const assets=Object.fromEntries(['range','noise','sastrugi','cutSnow'].map(k=>[k,new Texture()]))
  assets.range.image={width:4568,height:1713}
  const field=new SnowField(scene,course,assets),sky=new Atmosphere(scene,course,assets,'eco')
  const compile=()=>{
    const shader={uniforms:{},vertexShader:'#include <begin_vertex>',
      fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>'}
    field.material.onBeforeCompile(shader)
    return shader.fragmentShader
  }
  try{
    const section=field.sections.find(q=>q.d===242),ground=section.g.children[0]
    const positions=ground.geometry.attributes.position,index=ground.geometry.index
    sky.setDecorDetail(0)
    field.update(310)
    for(const detail of [1,0]){
      field.setDetail(detail)
      const shader=compile()
      const start=shader.indexOf('vec3 wall=cross('),stop=shader.indexOf('diffuseColor.rgb=')
      assert.ok(shader.indexOf('vec3 snow=')<start&&start<stop)
      assert.doesNotMatch(shader,/sin\(bed\*2\.\+1\.1\)/)
      const rockBlock=shader.slice(start,shader.indexOf('// Dead grass',start))
      assert.ok(start>shader.indexOf('if(exposedRock){'))
      assert.equal(rockBlock.match(/(scanned|bedded)\(/g).length,2)
      assert.match(rockBlock,/\*\(1\.-towLane\)/)
      assert.equal(section.g.children.length,1)
      assert.equal(ground.geometry.attributes.position,positions)
      assert.equal(ground.geometry.index,index)
    }
    sky.setDecorDetail(1)
    const premium=compile()
    assert.ok(premium.includes(bankRockShader))
    assert.match(premium,/sin\(bed\*2\.\+1\.1\)/)
    assert.doesNotMatch(premium,/vec3 wall=cross\(/)
    assert.equal(ground.geometry.attributes.position,positions)
  }finally{
    field.dispose();sky.dispose()
    for(const t of Object.values(assets))t.dispose()
  }
})
