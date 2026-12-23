import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {ColdClothes,dustStep,snowing} from '../src/cold-clothes.js'
import {ColdLens} from '../src/cold-lens.js'
import {updateCold,clearCold} from '../src/cold-skier.js'
import {Rider,defaultSkier} from '../src/rider.js'
import {tumble} from '../src/physics.js'
const w=()=>({c:{seed:23,m:{temp:-7,weather:3}},rung:0,quality:'ultra',mode:'ride',cameraMode:'follow',time:1,scene:new T.Scene(),camera:new T.PerspectiveCamera(55,1.6,.07,900),rider:{ids:{head:1}},localAmbience:{},renderer:{xr:{isPresenting:false}},fx:{snow:true,air:{speed:1}}})
test('actual fall count coats the rider once, shedding through a run; only an exposed snowy lift settles a cap',()=>{
 const world=w(),r={classic:true,falls:0,down:0,speed:15},s={contact:0,cap:0,side:1}
 dustStep(s,world,r,.016);assert.equal(s.contact,0)
 tumble(r,-1,()=>{});dustStep(s,world,r,.016);assert.ok(s.contact>.7);assert.equal(s.side,-1)
 const hit=s.contact;for(let i=0;i<30;i++)dustStep(s,world,r,.1)
 assert.ok(s.contact<hit&&s.contact>.65);r.down=0;r.speed=26
 const later=s.contact;for(let i=0;i<900;i++)dustStep(s,world,r,.1)
 assert.ok(s.contact<later*.025)
 world.mode='lift';world.liftRide='gondola';dustStep(s,world,r,30);assert.equal(s.cap,0)
 world.liftRide='chair';world.fx.snow=false;dustStep(s,world,r,30);assert.equal(s.cap,0)
 world.fx.snow=true;assert.equal(snowing(world),true);dustStep(s,world,r,30);assert.ok(s.cap>.25&&s.cap<.39)
 world.mode='ride';dustStep(s,world,r,20);assert.ok(s.cap<.08)
 const restored={contact:0,cap:0,side:1};dustStep(restored,world,r,.016)
 assert.equal(restored.contact,0,'an old fall on an upright rider is not replayed after Eco or a rig change')
 tumble(r,1,()=>{});dustStep(restored,world,r,.016);assert.ok(restored.contact>.7,'the next new impact still marks the clean rig')
})
test('the skier shares no new geometry, retain their original shader and keep powder off lenses, poles and skin',()=>{
 const world=w(),r={classic:true,falls:0,down:0,speed:15},clothes=new ColdClothes()
 const env=new T.Texture();world.rider=new Rider(world.scene,false,defaultSkier,env)
 const figure=world.rider.figure,mats=[figure.material],original=mats.map(m=>m.onBeforeCompile),nums=world.scene.children.length,geos=[figure.geometry]
 clothes.update(world,r,.1);assert.deepEqual(mats.map(m=>m.onBeforeCompile),original)
 tumble(r,1,()=>{});clothes.update(world,r,.1)
 for(const m of mats){
    const source={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}}
    m.onBeforeCompile(source);assert.equal(source.uniforms.b2Dust,clothes.u);assert.match(source.fragmentShader,/b2Clinging/);assert.match(source.fragmentShader,/b2Helmet/);assert.match(source.fragmentShader,/vGloss/)
 }
 assert.equal(world.scene.children.length,nums);assert.deepEqual([figure.geometry],geos)
 clothes.hide();assert.deepEqual(clothes.u.value.slice(0,2),[0,0]);clothes.dispose()
 assert.deepEqual(mats.map(m=>m.onBeforeCompile),original);world.rider.dispose();env.dispose()
})
test('peripheral goggle flakes clear faster at speed, mist vents and only a low sun in front can glare',()=>{
 const world=w(),lens=new ColdLens(world.scene,7),r={speed:0};world.camera.updateMatrixWorld()
 for(let i=0;i<35;i++)lens.update(world,r,.1,true)
 const active=lens.drops.filter(x=>x.ttl>0)
 assert.ok(active.length>0);assert.ok(active.every(q=>Math.abs(q.x)>.65||Math.abs(q.y)>.53))
 assert.equal(lens.mesh.geometry.index.count/3,8);assert.match(lens.mesh.material.fragmentShader,/if\(b.z<=0.\)continue/);assert.equal(lens.mesh.material.depthTest,false)
 const low=new T.Vector3(0,.19,-1).normalize();world.sky={material:{uniforms:{sunDir:{value:low},sunSeen:{value:1}}}}
 lens.update(world,r,.1,false);assert.ok(lens.optics.z>0&&lens.optics.z<.07)
 low.z=1;lens.update(world,r,.1,false);assert.equal(lens.optics.z,0)
 low.set(0,.7,-.7);lens.update(world,r,.1,false);assert.equal(lens.optics.z,0)
 const still=new ColdLens(world.scene,7)
 for(let i=0;i<35;i++)still.update(world,r,.1,true)
 for(let i=0;i<8;i++){lens.update(world,{speed:26},.1,false);still.update(world,r,.1,false)}
 assert.equal(lens.drops.filter(x=>x.ttl>0).length,0);assert.ok(still.drops.some(x=>x.ttl>0))
 lens.update(world,r,.1,false);assert.ok(lens.mist>.0001);for(let i=0;i<200;i++)lens.update(world,r,.1,false);assert.ok(lens.mist<.001)
 lens.hide();assert.ok(!lens.mesh.visible);lens.dispose();still.dispose();assert.equal(world.scene.children.length,0)
})
test('ride effects follow eyes camera only, stop immediately for calm, VR, Eco and closed cabins, and cleanly dispose',()=>{
 const world=w(),r={speed:0,falls:0};world.cameraMode='eyes'
 updateCold(world,r,false);assert.ok(world.coldSkier.lens.mesh.visible)
 const lens=world.coldSkier.lens;world.time=1.1;updateCold(world,r,true);assert.equal(world.coldSkier.lens,lens)
 world.calm=true;updateCold(world,r,true);assert.ok(!lens.mesh.visible&&!world.coldSkier.breath.mesh.visible)
 world.calm=false;world.cameraMode='follow';updateCold(world,r,false);assert.ok(!lens.mesh.visible)
 world.mode='lift';world.liftRide='gondola';updateCold(world,r,false);assert.ok(!lens.mesh.visible&&!world.coldSkier.breath.mesh.visible)
 world.renderer.xr.isPresenting=true;updateCold(world,r,true);assert.equal(world.coldSkier,null);assert.equal(world.scene.children.length,0)
 world.renderer.xr.isPresenting=false;world.rung=4;updateCold(world,r,false);assert.equal(world.coldSkier,null)
 world.rung=0;world.localAmbience=null;updateCold(world,r,false);assert.equal(world.coldSkier,null)
 world.mode='ride';world.cameraMode='eyes';world.localCold=true // solo outdoor chapter, wildlife audio disabled
 updateCold(world,r,false);assert.ok(world.coldSkier.lens.mesh.visible);world.localCold=false;updateCold(world,r,false);assert.equal(world.coldSkier,null);clearCold(world)
})
