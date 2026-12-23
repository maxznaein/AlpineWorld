import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {makeCourse,mountains} from '../src/trails.js'

test('premium weather hands off to the unchanged course fog color on the backdrop only',()=>{
  const assets={range:new Texture(),noise:new Texture(),sastrugi:new Texture(),cutSnow:new Texture()}
  assets.range.image={width:64,height:32}
  try{
    for(let m=0;m<mountains.length;m++){
      for(const [preset,kind] of [[0,0],[1,1],[2,2],[6,3],[5,4]]){
        const c=makeCourse(m,1,{},'race',{hour:1,sky:preset}),scene=new Scene()
        const sky=new Atmosphere(scene,c,assets,'ultra'),fog=scene.fog,
          original=fog.color.clone(),density=fog.density
        try{
          sky.setDecorDetail(0)
          assert.equal(sky.material.defines.FULL_AIR,undefined)
          assert.equal(sky.ranges,undefined)
          const air=sky.wetArt.wetCourseAir,source=sky.material.fragmentShader
          assert.equal(sky.wetArt.wetBackdropStyle.value.x,kind)
          assert.deepEqual(air.value.toArray(),original.clone().convertLinearToSRGB().toArray())
          assert.notEqual(air.value,fog.color)
          assert.match(source,/if\(wetBackdropStyle\.x<1\.5\)return color;/)
          assert.match(source,/#if defined\(FULL_AIR\) && \(defined\(DISTANCE_FOG\) \|\| ALPINE_PRESET == 1\)\s+color=saturatedValleyAir\(color,d\)/)
          for(const level of [1,2]){
            sky.setDecorDetail(level)
            assert.equal(sky.material.defines.FULL_AIR,1)
            assert.ok(sky.ranges.visible)
            assert.equal(sky.ranges.children.length,2)
            for(const mesh of sky.ranges.children){
              assert.equal(mesh.material.uniforms.wetCourseAir,air)
              assert.match(mesh.material.fragmentShader,/color=saturatedValleyAir\(color,normalize\(ray\)\)/)
            }
          }
          sky.setDecorDetail(0)
          assert.equal(sky.ranges.visible,false)
          assert.equal(sky.material.defines.FULL_AIR,undefined)
          assert.equal(scene.fog,fog)
          assert.deepEqual(scene.fog.color.toArray(),original.toArray())
          assert.equal(scene.fog.density,density)
          if(m===4&&preset===6){
            const field=new SnowField(scene,c,assets)
            try{
              const shader={uniforms:{},vertexShader:'#include <begin_vertex>',
                fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>\n#include <fog_fragment>'}
              field.material.onBeforeCompile(shader)
              assert.doesNotMatch(shader.fragmentShader,/wetCourseAir|saturatedValleyAir/)
              assert.ok(shader.fragmentShader.includes('#include <fog_fragment>'))
            }finally{field.dispose()}
          }
        }finally{sky.dispose()}
      }
    }
  }finally{
    for(const t of Object.values(assets))t.dispose()
  }
})
