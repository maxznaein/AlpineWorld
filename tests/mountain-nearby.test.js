import test from 'node:test'
import assert from 'node:assert/strict'
import {NearMountain,mountainSample,sideOf} from '../src/mountain-nearby.js'
import {MountainSound} from '../src/audio.js'
const axis=[1,0,0]
function setup(q){
  const cars={root:{visible:true},n:1,middle:[-2,1,-2],which:[7],openings:[0]}
  const world={time:0,c:{m:{}},camera:{position:{x:0,z:0},matrixWorld:{elements:axis}},lift:{chairs:{crowd:{near:q?[q]:[]},gondola:cars}}}
  const probe=new NearMountain(),r={x:0,d:0},ev=[],site={sq:4,site:{x:-2,d:0,gondola:true}}
  const step=(t,s=null,aboard=false)=>{world.time=t;probe.sample(world,r,aboard,s,(...a)=>ev.push(a))}
  return {world,cars,probe,r,ev,site,step}
}
test('a slow ski school hiss and a quick passing whoosh use actual metres per second and camera side',()=>{
 for(const [v,x] of [[3,-2.7],[18,2.7]]){
   const q={x,d:-10,k:0,look:[2],speed:.8,pose:'ski'}
   const {step,ev}=setup(q)
   for(let i=0;i<90;i++){q.d=-10+v*i*.1;step(i*.1)}
   assert.equal(ev.length,1)
   assert.equal(ev[0][0],'ski');assert.ok(Math.abs(ev[0][3]-v)<1e-8)
   assert.equal(Math.sign(ev[0][1]),Math.sign(x))
   assert.ok(ev[0][2]>.3&&ev[0][2]<=1)
 }
 assert.ok(sideOf(-3,0,[-1,0,0])>0)
})
test('no pass from a parallel group, a pedestrian, a fallen skier or the run wrapping',()=>{
 for(const mode of ['parallel','walk','down','wrap']){
  const q={x:2,d:-3,k:0,look:[1],speed:1,pose:mode==='walk'?'walk':'ski',down:mode==='down'?1:0}
  const {step,r,ev}=setup(q)
  for(let i=0;i<20;i++){q.d=mode==='wrap'?(i%2?-150:3):i*.5-3;r.d=mode==='parallel'?i*.5:0;step(i*.1)}
  assert.equal(ev.length,0,mode)
 }
})
test('far from the lift and other skiers there is no tracking set, voice or door state',()=>{
 const q={k:200,pose:'ski',get look(){throw Error('far actor queried')}}
 const {step,probe,ev}=setup(q)
 for(let i=0;i<150;i++)step(i*.1,{sq:2500,site:{}})
 assert.equal(probe.tracks,null);assert.equal(probe.doors,null);assert.equal(ev.length,0)
})
test('door starts are synchronized with the displayed cabin and do not repeat on open or shut holds',()=>{
 const {step,site,cars,ev,world}=setup(null)
 for(const [i,w] of [0,.1,.18,.55,1,1,.93,.8,.35,0].entries()){cars.openings[0]=w;step(i*.12,site)}
 assert.deepEqual(ev.map(x=>x[0]),['opening','closing'])
 world.roamGondola={aboard:true,cabin:4};world.gondola={doors:0}
 step(1.25,site,true);world.gondola.doors=.47;step(1.40,site,true)
 assert.equal(ev.at(-1)[0],'opening')
 // A newly approached open cabin should not make an opening sound.
 step(1.55,null);cars.openings[0]=1;step(1.7,site);assert.equal(ev.length,3)
})
test('no chatter at closed lifts, and audible people are quiet and spatially attached to their station',()=>{
 const {step,site,world,ev}=setup(null)
 world.c.m.dark=true;for(let i=0;i<61;i++)step(i*.1,site)
 assert.equal(ev.length,0);world.c.m.dark=false;step(6.2,site)
 assert.equal(ev[0][0],'chat');assert.ok(ev[0][1]<0);assert.ok(ev[0][2]<1)
})
test('original synthesized samples have finite energy, no abrupt starts, and distinct door motions',()=>{
 const rate=22050
 for(const k of ['chat','opening','closing']){
  const a=mountainSample(k,rate);assert.ok(a.every(Number.isFinite))
  assert.equal(Math.abs(a[0]),0);assert.ok(Math.abs(a.at(-1))<.003)
  const rms=Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length);assert.ok(rms>.015&&rms<.6)
 }
 assert.notDeepEqual(mountainSample('opening',rate),mountainSample('closing',rate))
})
test('muted audio never creates voices; withdrawing from the free ride disconnects voices',()=>{
 const a=new MountainSound(false,{})
 a.localSound('ski',.8,1,17);assert.equal(a.nearVoices,undefined)
 let stop=0,disconnect=0
 a.nearVoices=new Set([{g:{disconnect(){disconnect++}},s:{stop(){stop++}}}])
 a.scene({},'menu');assert.equal(stop,1);assert.equal(disconnect,1);assert.equal(a.nearVoices.size,0)
})
