import test from 'node:test'
import assert from 'node:assert/strict'
import {createWing,sink,wing} from '../src/open-wing.js'
import {openMountains} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
import {spawn,still,tick,step} from '../src/physics.js'

const map=openMountains.find(m=>m.id===wing.map),c=map.openCourse(null,shape),[d0,x0]=wing.from,[d1,x1]=wing.to
const disk=(o={})=>({o,getItem:k=>o[k]??null,setItem(k,v){o[k]=String(v)}})
// Skis at the arch, `side` metres off its middle, and flies as `pilot` says until the landing.
function fly(pilot,{side=0,store=disk(),free=true,seconds=200}={}){
  const w=createWing(store,map),r=spawn(c,false),said=[];let t=0,flown=false,high=0
  Object.assign(r,{x:x0+side,d:d0-6,speed:8,time:2});r.y=r.ground=c.heightAt(r.x,r.d)
  for(;t<seconds&&(t<2||w.on);t+=step){
    const u={...still(),...(w.on?pilot(r,w):{})}
    if(!w.ride(r,c,u,step,(k,v)=>said.push(v.text),free))tick(r,c,u,step,false,()=>{},{})
    flown||=w.on;high=Math.max(high,w.high)
    assert.ok([r.x,r.y,r.d,r.speed].every(Number.isFinite))
  }
  return {w,r,said,flown,high,t,store}
}
// Lines up with the piste, then with the rings; dives when high, and pulls the brakes just over the snow.
const careful=(r,w)=>{
  const left=d1-r.d,need=(r.y-c.heightAt(x1,d1))/Math.max(20,left),aim=Math.atan2((r.d<1640?80:x1)-r.x,Math.max(30,r.d<1500?1560-r.d:left))
  return {steer:Math.max(-1,Math.min(1,3*(aim-w.heading)-1.2*w.bank)),tuck:need>.24&&w.high>14,brake:w.high<4||need<.17}
}

test('skiing under the blue arch flies to the rings on the meadow and keeps the best landing',()=>{
  const f=fly(careful)
  assert.ok(f.flown&&!f.w.on&&f.high>25&&f.high<150,'high '+f.high)
  assert.ok(f.t>40&&f.t<120,'seconds '+f.t)
  assert.ok(Math.hypot(f.r.x-x1,f.r.d-d1)<100)
  assert.match(f.said.at(-1),/m from the middle · New best$/)
  assert.ok(+f.store.o['alpineworld.wing.v1']<100)
  assert.equal(f.r.sit,0);assert.equal(f.r.contact,true)
  assert.doesNotMatch(fly(careful,{store:f.store}).said.at(-1),/New best/,'an equal landing is no new best')
})
test('the wing stays shut beside the arch, in a race and on other mountains',()=>{
  assert.equal(fly(()=>({}),{side:wing.half+.2}).flown,false)
  for(const s of [-1,1])assert.equal(fly(()=>({brake:true}),{side:s*(wing.half-.2)}).flown,true,'just inside a post')
  assert.equal(fly(()=>({}),{free:false}).flown,false)
  const other=createWing(disk(),{id:'merrowfell'})
  assert.equal(other.ride({},null,{},step,()=>{},true),false);assert.deepEqual(other.marks(),[])
})
test('held brakes stall the wing, and a long dive lands hard before the meadow',()=>{
  assert.ok(sink(10)>sink(14))
  assert.ok(fly(()=>({brake:true})).t<60)
  assert.match(fly(()=>({tuck:true})).said.at(-1),/^Hard landing/)
})
test('the wing never leaves the sides of the mountain, and broken storage is no best',()=>{
  for(const steer of [-1,1]){const f=fly((r,w)=>({steer:Math.abs(w.heading)<1.2?steer:0}));assert.ok(Math.abs(f.r.x)<map.wide,'x '+f.r.x)}
  for(const bad of ['NaN','-4','999',''])assert.equal(createWing(disk({'alpineworld.wing.v1':bad}),map).text(),'')
})
test('a tree stops the flight, and the skier falls, gets up and rides on',()=>{
  const w=createWing(disk(),map),r=spawn(c,false),said=[],kinds=[]
  const tree=c.obstacles.find(o=>o.kind==='tree'&&o.h>8&&o.d>1450&&o.d<1600&&Math.abs(o.x)<200)
  Object.assign(r,{x:x0,d:d0-6,speed:8,time:2});r.y=r.ground=c.heightAt(r.x,r.d)
  while(!w.up)if(!w.ride(r,c,still(),step,()=>{},true))tick(r,c,still(),step,false,()=>{},{})
  Object.assign(r,{x:tree.x,d:tree.d-6,y:c.heightAt(tree.x,tree.d)+4});w.heading=0;w.bank=0
  const before=r.falls
  for(let t=0;t<25;t+=step){const u={...still(),steer:.4};if(!w.ride(r,c,u,step,(k,v)=>said.push(v.text),true))tick(r,c,u,step,false,k=>kinds.push(k),{})}
  assert.ok(said.some(t=>/wing is caught/.test(t)));assert.equal(w.on,false)
  assert.ok(r.falls>before&&!r.crash&&r.contact&&Math.abs(r.y-r.ground)<1,JSON.stringify([r.falls,!!r.crash,r.contact,r.y-r.ground]))
  assert.equal(r.sit,0)
})
