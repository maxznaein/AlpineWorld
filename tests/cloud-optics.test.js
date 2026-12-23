import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Atmosphere,sunVector} from '../src/alpine.js'
import {cloudAtlasBytes,daylightAtlas} from '../src/cloud-art.js'
import {makeCourse} from '../src/trails.js'

test('daylight cloud density is small, deterministic, smooth through the wrap and mip-filtered',()=>{
  const atlas=daylightAtlas(),{width,height,data}=atlas.image
  assert.equal(width,128);assert.equal(height,128)
  assert.equal(data.byteLength,65536)
  assert.deepEqual(data,cloudAtlasBytes())
  assert.equal(atlas.minFilter,T.LinearMipmapLinearFilter)
  assert.equal(atlas.magFilter,T.LinearFilter)
  assert.equal(atlas.wrapS,T.RepeatWrapping)
  assert.equal(atlas.wrapT,T.RepeatWrapping)
  assert.equal(atlas.generateMipmaps,true)
  assert.strictEqual(daylightAtlas(),atlas)
  let steepest=0
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let channel=0;channel<3;channel++){
    const i=4*(x+y*width)+channel,nx=4*((x+1)%width+y*width)+channel,ny=4*(x+((y+1)%height)*width)+channel
    steepest=Math.max(steepest,Math.abs(data[i]-data[nx]),Math.abs(data[i]-data[ny]))
  }
  assert.ok(steepest>3&&steepest<55,steepest)
})

test('the softened deck reuses the sky draw, physical sun and clock on premium clear days only',()=>{
  const assets={noise:new T.Texture(),range:new T.Texture()}
  for(const [n,day,visible] of [[2,{hour:1,sky:0},true],[2,{hour:2,sky:3},true],[4,{hour:1,sky:1},false],
      [4,{hour:1,sky:6},false],[5,{hour:1,sky:0},false]]){
    const course=makeCourse(n,0,{},'free',day),scene=new T.Scene()
    const atmosphere=new Atmosphere(scene,course,assets,'ultra'),u=atmosphere.material.uniforms
    const fog=scene.fog.density,light=sunVector(course).toArray()
    try{
      assert.equal(u.dayCloudDensity.value,null)
      const before=atmosphere.root.children.filter(o=>o.material===atmosphere.material).length
      atmosphere.setDecorDetail(2)
      assert.equal(atmosphere.root.children.filter(o=>o.material===atmosphere.material).length,before)
      assert.equal(u.dayCloudDensity.value,visible?daylightAtlas():null)
      assert.deepEqual(u.sunDir.value.toArray(),light)
      assert.equal(scene.fog.density,fog)
      assert.equal(u.farAirClock,atmosphere.farAir.farAirClock)
      atmosphere.setDecorDetail(0)
      assert.equal(atmosphere.material.defines.FULL_AIR,undefined)
    }finally{atmosphere.dispose()}
  }
  Object.values(assets).forEach(t=>t.dispose())
})
