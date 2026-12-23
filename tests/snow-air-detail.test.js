import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {SnowFX,fxBudget} from '../src/powder.js'
import {Forest} from '../src/forest.js'
import {SnowClouds} from '../src/snow-clouds.js'
import {random} from '../src/trails.js'
import {airSnowFrame,branchReady,facetLight} from '../src/snow-air-detail.js'

const scene=()=>({fx:{},time:62,localCold:true,c:{m:{weather:0},day:{sun:.8}},sky:{material:{uniforms:{sunSeen:{value:.75},sunDir:{value:new T.Vector3(.4,.8,.44).normalize()}}}},rung:0})
test('only comfort-safe local High/Ultra air is changed; facets need actual direct sun',()=>{
 const w=scene();airSnowFrame(w);assert.equal(w.fx.airDetail,1);assert.equal(w.fx.airSun,.8*.75)
 for(const change of [w=>w.rung=2,w=>w.rung=4,w=>w.vrView=true,w=>w.renderer={xr:{isPresenting:true}},w=>w.calm=true,w=>w.snowFX=false,w=>w.cut={},w=>w.localCold=false]){const a=scene();change(a);airSnowFrame(a);assert.equal(a.fx.airDetail,0);assert.equal(a.fx.airSun,0)}
 for(const change of [w=>w.c.m.weather=5,w=>w.c.m.weather=3,w=>w.c.m.dark=true,w=>w.sky.material.uniforms.sunDir.value.y=-.07,w=>w.sky.material.uniforms.sunSeen.value=0]){const a=scene();change(a);airSnowFrame(a);assert.equal(a.fx.airDetail,1);assert.equal(a.fx.airSun,0)}
})
test('one existing gust releases plates from one bough lip, followed by its finer snow; counts, random stream and hard budget remain unchanged',()=>{
 const gust={gust:()=>1},tree={x:3,y:8,d:4,h:11,e:1,loaded:true}
 const forest={sections:[{g:{visible:true},near:[tree]}],snowy:true},events=[]
 for(let n=0;n<100&&!events.length;n++)Forest.prototype.shed.call(forest,n*.4,4,gust,(...args)=>events.push(args))
 assert.equal(events.length,1);const [x,y,z,h]=events[0]
 const make=(on)=>({clumps:Array.from({length:280},()=>({life:0})),clump:0,rng:random(789),budget:fxBudget(2),air:{speed:4},c:{heightAt:()=>8},airDetail:on})
 const before=make(0),after=make(1)
 for(const f of [before,after])SnowFX.prototype.puff.call(f,x,y,z,h)
 assert.equal(after.clump,before.clump);assert.equal(after.rng(),before.rng());assert.ok(after.clump<=280)
 const hit=after.clumps.slice(0,after.clump)
 assert.equal(hit.filter(p=>!p.cloud).length,2);assert.ok(hit.filter(p=>p.cloud).every(p=>p.b4Delay>=.065&&p.b4Delay<.29))
 assert.ok(hit[0].size>before.clumps[0].size);assert.ok(hit.some(p=>p.x!==before.clumps[0].x));assert.ok(hit.every(p=>Math.hypot(p.x-x,p.z-z)<.25*h))
 const dust=hit[3];assert.equal(branchReady(dust,0,1),false);branchReady(dust,.30,1);assert.equal(branchReady(dust,.01,1),true)
 hit[0].y=7.99;assert.equal(branchReady(hit[0],.01,1),false);assert.equal(hit[0].life,0)
 assert.equal(branchReady(hit[1],.01,0),false);assert.equal(hit[1].life,0)
 assert.equal(branchReady(before.clumps[0],.01,0),true)
})
test('additional air shading uses existing buffers and samples, not a terrain layer, extra material batch or expanded sprite',()=>{
 const root=new T.Group(),clouds=new SnowClouds(root);assert.equal(root.children.length,3)
 assert.equal(clouds.uniforms.b4Sun.value,0)
 assert.ok(clouds.grains.material.vertexShader.includes(facetLight))
 assert.doesNotMatch(facetLight,/gl_PointSize|gl_Position|texture\w*\s*\(/)
 assert.equal(clouds.clods.material.vertexShader.includes(facetLight),false);assert.equal(clouds.grains.mesh.castShadow,false)
 assert.deepEqual(fxBudget(2).clumps,280)
})
