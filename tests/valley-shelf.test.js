import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('distant SnowField relief covers both tiers with existing samples, quarantined from the skier and other resorts',()=>{
  const assets={noise:new T.Texture(),sastrugi:new T.Texture(),cutSnow:new T.Texture(),range:new T.Texture()}
  assets.range.image={width:32,height:16}
  const inspect=(mountain,skyCode)=>{
    const scene=new T.Scene(),c=makeCourse(mountain,0,{},'free',{hour:1,sky:skyCode})
    const field=new SnowField(scene,c,assets),sky=new Atmosphere(scene,c,assets,'high')
    const compile=()=>{
      const s={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader}
      field.material.onBeforeCompile(s)
      return s
    }
    try{
      const stock=scene.fog.density
      const geometry=field.sections[1].g.children[0].geometry
      const coords=geometry.getAttribute('position').array
      for(const [rung,detail] of [[0,0],[0,1],[1,1],[2,2]]){
        sky.setDecorDetail(rung)
        field.setDetail(detail)
        const s=compile(),frag=s.fragmentShader
        if(mountain===3||mountain===6){
          // Physical distance and outside the groomed edge. The Lite
          // foothill exception only widens that mask in the distant bands.
          // No tow lane; the old fog mix remains in the shader.
          assert.match(frag,/float shelfEdge=34\.,shelfFull=55\.,shelfNear=145\.,shelfDepth=245\.;/)
          assert.match(frag,/#if SNOW_DETAIL == 0\s+[\s\S]*?float liteFoot=smoothstep\(183\.,264\.,vFogDepth\);/)
          assert.match(frag,/shelfEdge=mix\(shelfEdge,16\.5,liteFoot\);/)
          assert.match(frag,/shelfNear=mix\(shelfNear,131\.,broadFlank\);/)
          const start=frag.indexOf('if(vFogDepth>shelfNear&&border>shelfEdge&&towLane<.95)')
          assert.ok(start>=0)
          const taper=frag.indexOf('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',start)
          const core=frag.slice(start,taper)
          assert.ok(taper>start&&core.includes('float softenedAir='))
          assert.doesNotMatch(core,/texture(?:2D|Grad|Lod)?\s*\(/)
          assert.equal(s.uniforms.valleyShelf.value.x,skyCode===2?.49:1)
        }else{
          assert.ok(!s.uniforms.valleyShelf)
          assert.match(frag,/#include <fog_fragment>/)
        }
        assert.equal(scene.fog.density,stock)
        assert.equal(field.sections[1].g.children[0].geometry,geometry)
        assert.equal(geometry.getAttribute('position').array,coords)
      }
    }finally{field.dispose();sky.dispose()}
  }
  try{
    inspect(3,0);inspect(6,0);inspect(3,2);inspect(0,0)
  }finally{for(const t of Object.values(assets))t.dispose()}
})
