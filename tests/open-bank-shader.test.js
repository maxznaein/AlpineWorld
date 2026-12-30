import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {openCourse} from '../src/open-mountain.js'
import {shape} from '../src/solids.js'
import {OpenGround} from '../src/open-view.js'

test('Tarnholt retains a bound local snow-ripple mask when High or Ultra uses the new wind bands',()=>{
  const maps=Object.fromEntries(['noise','sastrugi','cutSnow'].map(k=>[k,new Texture()]))
  const ground=new OpenGround(new Scene(),openCourse({hour:2,sky:0},shape),maps)
  function shader(){
    const s={uniforms:{},vertexShader:'#include <begin_vertex>',
      fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <aomap_fragment>\n#include <opaque_fragment>'}
    ground.material.onBeforeCompile(s)
    return s.fragmentShader
  }
  try{
    ground.setNearPeaks(false)
    assert.doesNotMatch(shader(),/breakInRibs|bankPowderStyle/)
    ground.setNearPeaks(true)
    const fragment=shader(),spec=fragment.indexOf('float breakInRibs=')
    const patch=fragment.indexOf('smoothstep(.3,.95,breakInRibs)')
    assert.ok(spec>=0&&patch>spec,'OpenGround uses the defined bank scope mask')
    assert.match(fragment,/float slope=1\.-abs\(inverseTransformDirection\(/,'a cliff is not coloured triangle by triangle')
    assert.match(fragment,/float sastrugi=[^;]*breakInRibs[^;]*;/)
  }finally{
    ground.dispose()
    for(const map of Object.values(maps))map.dispose()
  }
})
