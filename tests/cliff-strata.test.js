import test from 'node:test'
import assert from 'node:assert/strict'
import {Color,Scene,Texture} from 'three'
import {Atmosphere,SnowField,resortCharacter} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

const stub=()=>({uniforms:{},vertexShader:'#include <begin_vertex>',
  fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>'})
test('cliff strata stay on the existing premium terrain and use each mountain’s minerals',()=>{
  for(const [m,run] of [[0,3],[3,0],[8,2]]){
    const c=makeCourse(m,run,{},'free',{hour:1,sky:0})
    const scene=new Scene()
    const maps=Object.fromEntries(['noise','sastrugi','cutSnow','range'].map(k=>[k,new Texture()]))
    const field=new SnowField(scene,c,maps),sky=new Atmosphere(scene,c,maps,'ultra')
    const compile=()=>{const shader=stub();field.material.onBeforeCompile(shader);return shader}
    try{
      field.update(200)
      const lower=compile(),pisteChildren=field.sections.map(q=>q.g.children[0])
      assert.doesNotMatch(lower.fragmentShader,/cliffRockChart|hardWallFrame/)
      sky.setDecorDetail(1)
      const high=compile(),stone=c.look.stone||resortCharacter[c.m.id].stone // a piste's own (piste-looks.js) before its mountain's
      assert.deepEqual(high.uniforms.bedDark.value.toArray(),new Color(stone[0]).toArray())
      assert.deepEqual(high.uniforms.bedLight.value.toArray(),new Color(stone[1]).toArray())
      assert.equal(high.uniforms.snowNoise.value,maps.noise)
      assert.match(high.fragmentShader,/stone\+=.*cliffRockChart/)
      assert.doesNotMatch(high.fragmentShader,/hardRockChart|nextSq|nearSq/)
      assert.match(high.fragmentShader,/vec3 rockBed=mix\(bedDark\*\.78,bedLight/)
      const visible=field.sections.filter(q=>q.g.visible)
      assert.ok(visible.every(q=>q.g.children.length===2&&q.ridge.material===field.material))
      sky.setDecorDetail(2)
      assert.strictEqual(compile().fragmentShader,high.fragmentShader)
      assert.deepEqual(field.sections.map(q=>q.g.children[0]),pisteChildren)
      sky.setDecorDetail(0)
      assert.strictEqual(compile().fragmentShader,lower.fragmentShader)
    }finally{
      field.dispose();sky.dispose()
      for(const tex of Object.values(maps))tex.dispose()
    }
  }
})
