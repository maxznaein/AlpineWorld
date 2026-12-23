import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('hard-spire material is premium-only and the Tasman cut uses the existing lift frame',()=>{
  for(const resort of [6,0]){
    const c=makeCourse(resort,0,{},'free')
    const scene=new Scene()
    const maps=Object.fromEntries(['noise','sastrugi','cutSnow','range'].map(k=>[k,new Texture()]))
    const terrain=new SnowField(scene,c,maps),sky=new Atmosphere(scene,c,maps,'ultra')
    const compile=()=>{
      const shader={uniforms:{},vertexShader:'#include <begin_vertex>',
        fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>'}
      terrain.material.onBeforeCompile(shader)
      return shader
    }
    try{
      const clear=compile()
      assert.equal(clear.uniforms.hardWallFrame,undefined)
      assert.doesNotMatch(clear.fragmentShader,/hardRockChart|hardWallHeight/)
      sky.setDecorDetail(1)
      terrain.update(330)
      const premium=compile(),{M,ox,od,pads}=c.lift
      assert.deepEqual(premium.uniforms.hardWallFrame.value.toArray(),resort===6?[M.x,M.d,ox,od]:[0,0,0,0])
      assert.equal(premium.uniforms.hardWallHeight.value,resort===6?pads[1].y:0)
      const bounds=premium.uniforms.hardWallBounds.value.toArray()
      assert.ok(resort===6?bounds.every(b=>b>=4.25):bounds.every(b=>b===0))
      assert.equal(premium.uniforms.snowNoise.value,maps.noise)
      assert.match(premium.fragmentShader,/float massif=smoothstep\(40\.,51\.,border\)/)
      assert.match(premium.fragmentShader,/hardWallFrame.w>0.&&border>4.25/)
      assert.match(premium.fragmentShader,/below=hardWallHeight-vCoord.y/)
      assert.match(premium.fragmentShader,/smoothstep\(safe,safe\+\.45,border\)/)
      assert.match(premium.fragmentShader,/vertical face/)
      const active=terrain.sections.filter(q=>q.g.visible)
      assert.ok(active.every(q=>q.g.children.length===2&&q.ridge.material===terrain.material))
      sky.setDecorDetail(2)
      assert.ok(active.every(q=>q.g.children.length===2))
      sky.setDecorDetail(0)
      assert.equal(compile().fragmentShader,clear.fragmentShader)
    }finally{
      terrain.dispose();sky.dispose()
      for(const texture of Object.values(maps))texture.dispose()
    }
  }
})
