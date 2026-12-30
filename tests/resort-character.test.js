import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Atmosphere, SnowField, resortCharacter} from '../src/alpine.js'
import {mountains,makeCourse} from '../src/trails.js'

function fixture(c,fn){
  const scene=new T.Scene(),assets={}
  for(const k of ['noise','sastrugi','cutSnow','range'])assets[k]=new T.Texture()
  const field=new SnowField(scene,c,assets),sky=new Atmosphere(scene,c,assets,'high')
  try{fn(sky,field)}
  finally{field.dispose();sky.dispose();for(const a of Object.values(assets))a.dispose()}
}
const shader=mat=>{
  const s={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>#include <normal_fragment_maps>#include <aomap_fragment>#include <opaque_fragment>'}
  mat.onBeforeCompile(s);return s
}
test('each resort has a distinct rock palette, lighting and canopy treatment',()=>{
  const settings=Object.values(resortCharacter)
  for(const field of ['stone','joints','sun','air','forest']){
    assert.equal(new Set(settings.map(q=>JSON.stringify(q[field]))).size,mountains.length)
  }
})

test('the Vento upper-terminal change is a rock colour bound to the real wheel, not a change to snow',()=>{
  const vento=makeCourse(0,0)
  fixture(vento,(s,f)=>{
    assert.doesNotMatch(shader(f.material).fragmentShader,/float pad=smoothstep/)
    s.setDecorDetail(2)
    const sh=shader(f.material),source=sh.fragmentShader,at=source.indexOf('if(upperRock.w>0.')
    assert.ok(at>source.indexOf('vec3 snow='))
    const local=source.slice(at,source.indexOf('// Dead grass',at))
    assert.match(local,/rock=mix\(rock,cut,pad/)
    assert.doesNotMatch(local,/rockMask\s*=|\bsnow\s*=|transformed/)
    assert.deepEqual(sh.uniforms.upperRock.value.toArray(),[vento.lift.T.x,vento.lift.T.d,vento.lift.ox,vento.lift.od])
  })
  fixture(makeCourse(3,0),(s,f)=>{
    s.setDecorDetail(2)
    assert.equal(shader(f.material).uniforms.upperRock.value.w,-1,'other resorts cannot enter the terminal material branch')
  })
})
