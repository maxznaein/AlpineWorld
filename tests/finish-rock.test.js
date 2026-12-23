import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'
import {liftPlan} from '../src/lift-plan.js'

test('finish rock is located by the actual run length, outside free ski, and shares the existing snow draw',()=>{
  for(const [venue,run] of [[0,3],[0,4],[3,6]]){
    const course=makeCourse(venue,run,{},'free',{hour:1,sky:0}),scene=new Scene()
    const assets=Object.fromEntries(['range','noise','sastrugi','cutSnow'].map(k=>[k,new Texture()]))
    assets.range.image={width:4568,height:1713}
    const field=new SnowField(scene,course,assets),sky=new Atmosphere(scene,course,assets,'high')
    const chosen=field.sections.find(section=>section.d<course.length&&section.d+90>=course.length)
    const base=chosen.g.children[0],positions=base.geometry.attributes.position,idx=base.geometry.index
    try{
      for(const grade of [0,1,2,0]){
        sky.setDecorDetail(grade)
        field.update(course.length+11)
        const shader={uniforms:{},vertexShader:'#include <begin_vertex>',
          fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>'}
        field.material.onBeforeCompile(shader)
        assert.equal(shader.uniforms.finishBed.value.x,course.length)
        assert.equal(shader.uniforms.finishBed.value.w,venue===0&&run===4?liftPlan(course).to:-1)
        const s=shader.fragmentShader,start=s.indexOf('vec4 finishStone(')
        const helper=s.slice(start,s.indexOf('\n}',start)+2)
        const startMask=s.indexOf('float arrival='),mixSnow=s.indexOf('diffuseColor.rgb=mix(snow,rock,rockMask);')
        assert.ok(startMask>s.indexOf('// Dead grass')&&mixSnow>startMask)
        const mask=s.slice(startMask,mixSnow)
        assert.match(mask,/arrival=at.y-finishBed.x/)
        assert.match(mask,/loading=at.y-finishBed.w/)
        assert.match(mask,/smoothstep\(16\.,30\.,border\)/)
        assert.match(mask,/\(1.-towLane\)/)
        assert.doesNotMatch(mask+helper,/texture\d?|texelFetch/)
        assert.equal(chosen.g.children[0],base)
        assert.equal(base.geometry.attributes.position,positions)
        assert.equal(base.geometry.index,idx)
        assert.equal(chosen.g.children.filter(x=>x.visible).length,grade?2:1)
        if(grade){
          const special=venue===0&&run===4
          for(const range of sky.ranges.children){
            assert.equal(range.material.defines.FINISH_APRON_ROCK,special?1:undefined)
            if(special)assert.equal(range.material.uniforms.finishApronCenter.value.z,-liftPlan(course).to)
          }
        }
      }
    }finally{
      field.dispose();sky.dispose()
      for(const t of Object.values(assets))t.dispose()
    }
  }
})
