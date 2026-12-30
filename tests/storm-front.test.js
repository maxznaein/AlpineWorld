import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {wearMaterial} from '../src/signage.js'
import {stormFrame,frontAt,densityAt,snowstorm} from '../src/storm-front.js'
const c=makeCourse(3,1,{},'free'),r={x:c.center(100),d:100}
function view(){
 const p={x:r.x+12,d:117},wind=c.wind.uniforms(),mat=wearMaterial(new T.MeshLambertMaterial())
 return {c,localAmbience:true,renderer:{xr:{}},rung:0,wind:18,fx:{},scenery:{sections:[{plan:{poles:[p]}}],forest:{wind},signs:{detailed:mat}},
   camera:{position:{x:r.x,y:c.heightAt(r.x,100)+2,z:-96}},sky:{storm:{stormDensity:{value:.0125}}},scene:{fog:{density:.0125}}}
}
test('native snow and selected snowfall alone gain travelling fronts, not overcast or a clear day',()=>{
 assert.ok(snowstorm(c));assert.ok(snowstorm(makeCourse(0,0,{},'free',{hour:2,sky:6})))
 assert.ok(!snowstorm(makeCourse(3,0,{},'free',{hour:2,sky:1})))
 const a=Array.from({length:180},(_,i)=>frontAt(c,i,r.x,r.d))
 assert.ok(Math.min(...a)<.08&&Math.max(...a)>.93);assert.deepEqual(a,a.map((_,i)=>frontAt(c,i,r.x,r.d)))
})
test('fog respects actual camera-to-marker distance and hillside thinning; visual wind never changes physics',()=>{
 const w=view(),base=c.wind.sample(18,r.x,-r.d),f=w.scenery.forest.wind
 for(const n of [0,30,90,150]){
   w.camera.position.z=-96+n;stormFrame(w,r,.1)
   const dd=Math.hypot(12,w.camera.position.y-w.front.poles[0].y,w.camera.position.z+117)
   assert.ok(Math.exp(-1.45*(dd*w.scene.fog.density)**2)>=.72-1e-12)
   assert.equal(w.sky.storm.stormDensity.value,-w.scene.fog.density,'below nought: a storm, not clear air')
 }
 const pulse=frontAt(c,18,r.x,r.d)
 assert.equal(w.fx.stormPulse,pulse);assert.ok(f.windMean.value>c.wind.mean)
 assert.deepEqual(c.wind.sample(18,r.x,-r.d),base)
 assert.ok(densityAt(.0125,1,18)>densityAt(.0125,0,18)*2)
})
test('snow off, calm, medium, VR and cutscenes restore the old frame without growing buffers',()=>{
 for(const [key,v] of [['localAmbience',null],['snowFX',false],['calm',true],['rung',2],['vrView',true],['cut',true]]){
  const w=view();stormFrame(w,r,.05);assert.ok(w.front.active)
  w[key]=v;stormFrame(w,r,.05);assert.equal(w.scene.fog.density,.0125)
  assert.equal(w.fx.stormPulse,null);assert.equal(w.front.coat.value[2],0);assert.equal(w.scenery.forest.wind.windAmp.value,c.wind.amp)
 }
})
test('rime builds gradually on wind-facing sign supports and pole stems, not printed ink or grade bands',()=>{
 const w=view(),sc=w.scenery;sc.roughMaterial=wearMaterial(new T.MeshLambertMaterial())
 stormFrame(w,r,0);const old=w.front.rime
 for(let i=0;i<160;i++)stormFrame(w,r,.1)
 assert.ok(w.front.rime>old+.15);assert.deepEqual(w.front.coat.value.slice(0,2),[-c.wind.dx,-c.wind.dz])
 for(const [m,mask] of [[sc.roughMaterial,'vPropAt.y<1.12'],[sc.signs.detailed,'vPropFinish<2.5']]){
   const shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};m.onBeforeCompile(shader)
   assert.equal(shader.uniforms.c3Rime,w.front.coat);assert.ok(shader.fragmentShader.includes(mask))
 }
})
