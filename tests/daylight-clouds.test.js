import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Atmosphere,sunVector} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('premium daylight has distinct cloud regimes without changing the physical sun or default graphics/detail handling',()=>{
  const assets={noise:new T.Texture(),range:new T.Texture()}
  const frame=(mountain,hour,weather)=>{
    const scene=new T.Scene(),course=makeCourse(mountain,0,{},'free',{hour,sky:weather})
    const sky=new Atmosphere(scene,course,assets,'ultra')
    try{
      const s=sky.material,args=s.uniforms,look=args.dayCloudLook.value.toArray(),sun=sunVector(course).toArray()
      assert.deepEqual(args.sunDir.value.toArray(),sun)
      assert.equal(args.farAirClock,sky.farAir.farAirClock)
      const terrainFog=scene.fog.density
      assert.equal(s.defines.FULL_AIR,undefined)
      assert.equal(sky.ranges,undefined)
      sky.setDecorDetail(1)
      assert.equal(s.defines.FULL_AIR,1)
      assert.equal(sky.ranges.children.length,2)
      assert.deepEqual(args.sunDir.value.toArray(),sun)
      assert.equal(scene.fog.density,terrainFog)
      const fog=!!s.defines.DISTANCE_FOG
      const night=args.skyPhase.value.z>.5
      assert.match(s.fragmentShader,/#if defined\(FULL_AIR\) && !defined\(DISTANCE_FOG\) && ALPINE_PRESET == 0\s+\/\/ Keep the original cloud term/)
      assert.match(s.fragmentShader,/if\(skyPhase\.z<\.5&&visible<\.998\)skyVisible=daylightSky/)
      sky.setDecorDetail(0)
      assert.equal(s.defines.FULL_AIR,undefined)
      assert.equal(sky.ranges.visible,false)
      return {look,fog,night,forecast:s.defines.ALPINE_PRESET}
    }finally{sky.dispose()}
  }
  try{
    const vento=frame(0,2,0).look,arolla=frame(1,2,4).look,tasman=frame(6,1,0).look
    const lumiere=frame(4,2,0).look,thaw=frame(0,2,3).look
    assert.ok(vento[0]>vento[1]&&vento[0]>vento[2])
    assert.ok(arolla.slice(0,3).every(x=>x<.125))
    assert.ok(tasman[2]>tasman[0]&&tasman[2]>tasman[1])
    assert.ok(lumiere[1]>lumiere[0]&&lumiere[1]>lumiere[2])
    assert.ok(thaw[2]>vento[2]&&thaw[0]<vento[0])
    assert.equal(frame(5,2,0).night,true)
    assert.equal(frame(4,2,2).fog,true)
    assert.equal(frame(4,2,6).forecast,2)
    assert.equal(frame(0,0,5).forecast,1)
  }finally{Object.values(assets).forEach(t=>t.dispose())}
})
