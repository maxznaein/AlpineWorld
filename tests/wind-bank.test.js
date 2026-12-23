import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {makeCourse,mountains} from '../src/trails.js'

test('scoured bank groups use the existing mesh and snow samples outside the piste on premium scenery only',()=>{
  const base=()=>({uniforms:{},vertexShader:'#include <begin_vertex>',
    fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>'})
  const reads=s=>(s.match(/\b(?:texture2D|textureGrad|texelFetch)\(/g)||[]).length
  for(let m=0;m<mountains.length;m++){
    const course=makeCourse(m,0,{},'free',{hour:2,sky:0}),scene=new Scene()
    const assets=Object.fromEntries(['range','noise','sastrugi','cutSnow'].map(k=>[k,new Texture()]))
    assets.range.image={width:4568,height:1713}
    const field=new SnowField(scene,course,assets),sky=new Atmosphere(scene,course,assets,'high')
    const section=field.sections.find(s=>s.d>=0),surface=section.g.children[0],geometry=surface.geometry
    const uv=geometry.attributes.uv,index=geometry.index
    try{
      for(const grade of [0,1,2,0]){
        sky.setDecorDetail(grade)
        field.update(124)
        const shader=base();field.material.onBeforeCompile(shader)
        const s=shader.fragmentShader
        if(grade){
          const start=s.indexOf('float bankReach='),end=s.indexOf('diffuseColor.rgb=mix(snow,rock,rockMask);')
          assert.ok(s.indexOf('vec4 bankChip(')>0&&start>0&&end>start)
          const region=s.slice(start,end)
          assert.match(region,/smoothstep\(\.68,3\.2,border\).*\(1.-towLane\)/)
          assert.match(region,/if\(bankReach>\.002\)/)
          assert.match(region,/bankChip\(at,1\.43,/)
          assert.match(region,/bankChip\(at,\.79,/)
          assert.match(region,/smoothstep\(\.18,\.53,rangeAA\)/)
          assert.match(region,/crustLip/)
          assert.equal(reads(region),0)
        }else{
          assert.doesNotMatch(s,/bankChip\(|float bankReach=/)
          assert.match(s,/if\(patchy>\.001&&clumpAA<\.26\)/)
        }
        assert.equal(section.g.children[0],surface)
        assert.equal(surface.geometry,geometry)
        assert.equal(geometry.attributes.uv,uv)
        assert.equal(geometry.index,index)
      }
    }finally{
      field.dispose();sky.dispose()
      for(const t of Object.values(assets))t.dispose()
    }
  }
})
