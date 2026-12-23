import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {faceWeather} from '../src/far-face-life.js'
import {Atmosphere} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('a snow release is rare, slow, deterministic and absent in storm, night, scant snow or calm',()=>{
  const c=makeCourse(6,0,{},'free'),read=(t,quiet=false,course=c)=>faceWeather(new T.Vector4(),course,t,null,quiet)
  const first=30+(c.seed>>>0)%77,period=257+(c.seed>>>0)%107
  assert.equal(read(first-1).x,-1);assert.equal(read(first+11).x,.5)
  assert.equal(read(first+22).x,-1);assert.equal(read(first+period+11).x,.5)
  assert.equal(read(first+11,true).w,0)
  for(const m of [{snow:0},{weather:3},{weather:5}])
    assert.equal(read(first+11,false,{...c,m:{...c.m,...m}}).x,-1)
})
test('first chair inversion burns off; sunset face light takes its phase from the local visual day',()=>{
  const c=makeCourse(0,0,{},'free',{hour:0,sky:0}),f=new T.Vector4()
  assert.equal(faceWeather(f,c,47,null,false).y,1)
  assert.deepEqual(faceWeather(f,c,52,{morning:0,late:.8},false).toArray().slice(1,3),[0,.8])
  assert.deepEqual(faceWeather(f,c,52,null,true).toArray(),[-1,0,0,0])
})
test('the candidate line belongs to actual unrideable land beyond piste and lift, retains identical two meshes and draw topology',()=>{
  for(const n of [0,2,6,8]){
    const c=makeCourse(n,0,{},'free'),s=new T.Scene(),a={noise:new T.Texture(),range:new T.Texture()},sky=new Atmosphere(s,c,a,'ultra')
    try{
      sky.setDecorDetail(0);assert.ok(!sky.ranges);sky.setDecorDetail(2)
      const [far,outer]=sky.ranges.children,u=outer.material.uniforms,head=u.faceHead.value,foot=u.faceFoot.value
      assert.equal(far.material.uniforms.faceHead.value.w,0);assert.equal(head.w,1)
      assert.ok(head.y>foot.y+65)
      for(const v of [head,foot])assert.ok(-v.z>c.length+700)
      const h=c.heightAt,idx=outer.geometry.index.count
      sky.setDecorDetail(0);assert.equal(sky.ranges.visible,false)
      sky.setDecorDetail(1);assert.equal(sky.ranges.children.length,2)
      assert.equal(sky.ranges.children[1].geometry.index.count,idx);assert.equal(c.heightAt,h)
    }finally{sky.dispose();a.noise.dispose();a.range.dispose()}
  }
})
