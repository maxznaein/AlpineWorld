import {drawnGround} from '../src/homestead.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {crowdSpots} from '../src/scenery.js'
import {parseDay} from '../src/day.js'
import {afterDark} from '../src/work.js'
import {makingSnow,snowCannonAnchors,updateSnowCannons,thinCoverCm,cannonRange,particlesPerCannon} from '../src/snow-cannon.js'

const course=(n=0,r=0,powder=18,day='')=>makeCourse(n,r,{powder},'free',parseDay(day))
const world=(c,rung=2)=>({c,rung,scene:new T.Scene(),camera:{position:new T.Vector3()},renderer:{domElement:{height:900}}})
const move=(w,{x,y,z})=>w.camera.position.set(x+2,y+2,z-6)
const close=(a,b)=>Math.abs(a-b)<1e-9

test('cannon jet uses current night or at most 20 cm of effective cover, not the rider or snowpack',()=>{
  assert.equal(thinCoverCm,20)
  assert.equal(makingSnow(course(0,0,20)),true)
  assert.equal(makingSnow(course(0,0,21)),false)
  const fresh=course(0,0,18,'1-2')
  assert.ok(fresh.m.snow>thinCoverCm)
  assert.equal(makingSnow(fresh),false,'the weather’s additional fresh snow counts')
  assert.equal(makingSnow(course(5,0,48)),true,'Boreal’s permanent night')
  assert.equal(makingSnow(afterDark(course(0,0,50))),true,'an after-dark shift despite good cover')
  assert.equal(makingSnow(null),false)
})

test('muzzle follows both sides of the exact scenery mount and throws across the run',()=>{
  for(const [n,r] of [[0,0],[2,1],[5,0]]){
    const c=course(n,r),expected=crowdSpots(c).spots.filter(p=>p.kind==='cannon'),actual=snowCannonAnchors(c)
    assert.equal(actual.length,expected.length)
    assert.ok(actual.length>=3)
    actual.forEach((a,i)=>{
      const p=expected[i]
      assert.equal(a.x,p.x)
      assert.equal(a.d,p.d)
      assert.ok(close(a.muzzle.x,p.x+.76*Math.sin(p.ry)))
      assert.ok(close(a.muzzle.z,-p.d+.76*Math.cos(p.ry)))
      assert.ok(close(a.muzzle.y,drawnGround(c)(p.x,-p.d)+1.715))
      assert.ok(close(Math.hypot(a.axis.x,a.axis.y,a.axis.z),1))
      assert.ok(a.axis.x*(c.center(p.d)-p.x)>0,'aims in the existing yaw orientation toward the piste')
      assert.ok(a.axis.y>.3&&Number.isFinite(a.fall))
    })
  }
})

test('disabled frames allocate nothing; active points are lazy, reused, frozen, and disposed',()=>{
  for(const rung of [3,4,5]){
    const w=world(course(),rung)
    move(w,snowCannonAnchors(w.c)[0].muzzle)
    updateSnowCannons(w,1)
    assert.equal(w.snowCannons,undefined)
  }
  const w=world(course()),before=[w.c.m.snow,w.c.seed,w.c.heightAt(0,150)]
  move(w,snowCannonAnchors(w.c)[0].muzzle)
  w.snowFX=false;updateSnowCannons(w,1);assert.equal(w.snowCannons,undefined)
  w.snowFX=true;updateSnowCannons(w,null);assert.equal(w.snowCannons,undefined)
  w.camera.position.set(800,300,200);updateSnowCannons(w,1)
  const fx=w.snowCannons
  assert.equal(fx.points,null,'no GPU resources allocated while far away')
  move(w,fx.anchors[0].muzzle)
  updateSnowCannons(w,2)
  const p=fx.points
  assert.equal(w.scene.children.length,1)
  assert.equal(p.visible,true)
  assert.equal(p.material.depthWrite,false)
  assert.equal(p.material.depthTest,true)
  assert.equal(p.geometry.drawRange.count,fx.active*particlesPerCannon)
  assert.equal(fx.uniforms.clock.value,2)
  updateSnowCannons(w,null)
  assert.equal(fx.uniforms.clock.value,2)
  updateSnowCannons(w,3)
  assert.equal(fx.points,p)
  assert.equal(fx.uniforms.clock.value,3)
  const u=fx.uniforms.cannonMuzzle.value[0].toArray()
  assert.deepEqual(u,Object.values(fx.anchors[0].muzzle))
  w.rung=4;updateSnowCannons(w,4)
  assert.equal(p.visible,false)
  assert.equal(p.geometry.drawRange.count,0)
  assert.equal(fx.uniforms.clock.value,3)
  w.rung=2;w.camera.position.set(fx.anchors[0].muzzle.x+cannonRange+100,900,0)
  updateSnowCannons(w,5)
  assert.equal(fx.active,0)
  assert.deepEqual([w.c.m.snow,w.c.seed,w.c.heightAt(0,150)],before)
  let geos=0,mats=0
  p.geometry.addEventListener('dispose',()=>geos++)
  p.material.addEventListener('dispose',()=>mats++)
  fx.dispose();fx.dispose()
  assert.deepEqual([w.scene.children.length,geos,mats],[0,1,1])
})

test('busy views submit only the two nearest emitters in one fogged draw',()=>{
  const w=world(course(),0),anchors=snowCannonAnchors(w.c)
  move(w,anchors[0].muzzle)
  updateSnowCannons(w,2)
  const fx=w.snowCannons,p=fx.points,source=anchors[0]
  // Three theoretical mounts in range: the first listed is farthest.
  fx.anchors=[18,1,7].map(dx=>({...source,muzzle:{x:w.camera.position.x+dx,y:w.camera.position.y,z:w.camera.position.z}}))
  updateSnowCannons(w,3)
  assert.equal(fx.active,2)
  assert.equal(w.scene.children.length,1)
  assert.equal(p.material.fog,true)
  assert.equal(p.geometry.drawRange.count,2*particlesPerCannon)
  assert.deepEqual(fx.uniforms.cannonMuzzle.value.map(o=>o.x-w.camera.position.x),[1,7])
  fx.dispose()
})
