import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Atmosphere,sunVector} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'
import {afterDark} from '../src/work.js'

test('night sky and glancing sunset are premium backdrop materials, independent of lights and weather on the piste',()=>{
  const assets={noise:new T.Texture(),range:new T.Texture()}
  assets.range.image={width:16,height:8}
  const shots=[
    [afterDark(makeCourse(0,0,{},'free',{hour:4,sky:4})),[1,0],0],
    [makeCourse(5,0,{},'free',null),[1,0],1],
    [makeCourse(0,0,{},'free',{hour:4,sky:0}),[0,1],1],
    [makeCourse(0,0,{},'free',{hour:3,sky:0}),[0,.54],1],
    [makeCourse(0,0,{},'free',{hour:2,sky:0}),[0,0],1],
    [makeCourse(3,0,{},'free',{hour:4,sky:2}),[0,0],1],
    [makeCourse(5,0,{},'free',{hour:2,sky:6}),[0,0],1]
  ]
  for(const [course,preset,aurora] of shots){
    const scene=new T.Scene(),sky=new Atmosphere(scene,course,assets,'ultra')
    let atlas,freed=false
    try{
      const fog=scene.fog,base=course.m.light
      const mood=sky.material.uniforms.nightDayStyle,artist=sky.nightArt,range=sky.material.uniforms
      const sameLight=()=>{
        assert.deepEqual(range.sunDir.value.toArray(),sunVector(course).toArray())
        assert.equal(scene.fog,fog)
        if(base)assert.equal(fog.density,base[6])
        assert.equal(sky.sun.intensity,sky.power)
      }
      sameLight()
      assert.deepEqual(mood.value.toArray(),preset)
      assert.equal(range.aurora.value,aurora)
      assert.equal(artist.nightField.value,null)
      sky.setDecorDetail(0)
      assert.equal(sky.ranges,undefined)
      assert.equal(artist.nightField.value,null)
      sky.setDecorDetail(2)
      assert.equal(sky.ranges.children.length,2)
      assert.ok(sky.ranges.children.every(o=>o.material.uniforms.nightDayStyle===mood))
      sameLight()
      atlas=artist.nightField.value
      if(preset[0]){
        assert.deepEqual([atlas.image.width,atlas.image.height],[2048,1024])
        assert.ok(atlas.image.data.some(v=>v>30))
        assert.ok(atlas.image.data.some(v=>v>175))
        assert.ok(artist.lampVillage.value.z<-(course.length+500))
        atlas.addEventListener('dispose',()=>{freed=true})
      }else assert.equal(atlas,null)
      sky.setDecorDetail(0)
      assert.equal(sky.material.defines.FULL_AIR,undefined)
      assert.equal(sky.ranges.visible,false)
      sameLight()
    }finally{
      sky.dispose()
      if(atlas)assert.ok(freed)
    }
  }
  for(const t of Object.values(assets))t.dispose()
})
