import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere} from '../src/alpine.js'
import {makeCourse,mountains} from '../src/trails.js'

test('fair-day geology is carried by the existing premium rings, with original wet and lower paths',()=>{
  const assets={range:new Texture(),noise:new Texture()}
  assets.range.image={width:64,height:32}
  const cases=[[1,0,true],[4,0,true],[1,2,false],[1,5,false],[1,6,false]]
  try{
    for(let mountain=0;mountain<mountains.length;mountain++){
      for(const [hour,preset,dry] of cases){
        const scene=new Scene(),course=makeCourse(mountain,0,{},'race',{hour,sky:preset})
        const atmosphere=new Atmosphere(scene,course,assets,'ultra')
        try{
          const fog=scene.fog,density=fog.density,middle=course.middle(course.length)
          atmosphere.setDecorDetail(0)
          assert.equal(atmosphere.ranges,undefined)
          for(const grade of [1,2]){
            atmosphere.setDecorDetail(grade)
            const rings=atmosphere.ranges.children
            assert.equal(rings.length,2)
            for(const ring of rings){
              const {geometry:g,material:mat}=ring
              assert.equal(g.attributes.position.count,11*288)
              assert.equal(g.index.count,10*288*6)
              assert.equal(g.attributes.cover.count,g.attributes.position.count)
              assert.equal(!!mat.defines.CARVED_RANGES,dry)
              assert.match(mat.fragmentShader,/#ifdef CARVED_RANGES\s+\/\/ The old far relief/)
              assert.ok(mat.depthWrite&&mat.depthTest&&!ring.castShadow)
              assert.equal(mat.uniforms.wetCourseAir,atmosphere.wetArt.wetCourseAir)
            }
          }
          assert.equal(scene.fog,fog)
          assert.equal(scene.fog.density,density)
          assert.equal(course.middle(course.length),middle)
          atmosphere.setDecorDetail(0)
          assert.equal(atmosphere.ranges.visible,false)
        }finally{atmosphere.dispose()}
      }
    }
  }finally{for(const t of Object.values(assets))t.dispose()}
})
