import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {birdLight,birdKind,birdPose,birdSites,updateBirds} from '../src/wild-birds.js'
import {updateLiving,clearLiving} from '../src/living-mountain.js'
import {makeCourse} from '../src/trails.js'
const c=makeCourse(0,0,'free')
const w=()=>({c,time:0,rung:0,scene:new T.Scene(),camera:new T.PerspectiveCamera(52,1,.1,560),localAmbience:{}})
test('bird species, night, storms and last-lift rules respect the actual mountain and hour',()=>{
  for(const [country,want] of [['Italy','chough'],['Japan','crow'],['New Zealand','kea'],['Norway','raven'],['Scotland','raven']])assert.equal(birdKind({country}),want)
  assert.equal(birdKind({area:'Andes',country:'Chile'}),'condor')
  assert.equal(birdLight({m:{weather:5}}),0);assert.equal(birdLight({m:{dark:true}}),0)
  assert.equal(birdLight({m:{sky:'Blizzard'}}),0);assert.equal(birdLight({m:{},day:{sky:{visual:'alpine-storm'}}}),0)
  assert.equal(birdLight({m:{},day:{hour:{id:'last'}}}),1);assert.equal(birdLight(c),4)
})
test('seeded stations, actual sign and chalet roof/rail sites repeat without moving game objects',()=>{
  const world=w(),h=Object.freeze({kind:'chalet',x:43,y:10,d:140,yaw:.29,scale:1})
  world.scenery={sections:[{homes:[h]}]};const first=birdSites(world)
  assert.deepEqual(first,birdSites(world));assert.ok(first.some(s=>s.use==='roof'||s.use==='rail'));assert.ok(first.some(s=>s.use==='sign'));assert.equal(first.filter(s=>s.use==='raptor').length,1)
  const sign=first.find(s=>s.use==='sign'),b=sign.b[0];assert.equal(birdPose(b,sign,0,false,{}).fold,.99)
  birdPose(b,sign,0,true,{});const flight=birdPose(b,sign,3,false,{})
  assert.ok(flight.y>sign.y+2);assert.ok(flight.fold<.01)
})
test('visible birds share one bounded unshadowed batch; disabled, unseen and unloaded flocks do not render',()=>{
  const world=w(),site=birdSites(world).find(s=>s.use==='sign')
  world.camera.position.set(site.x,site.y+1,site.z+5);world.camera.lookAt(site.x,site.y,site.z)
  for(const off of [{rung:4},{calm:true},{localAmbience:null}]){const inactive={...world,...off};updateLiving(inactive,null,false);assert.equal(inactive.birds,undefined)}
  updateBirds(world,null,false)
  const m=world.birds.mesh;assert.ok(m.visible);assert.equal(m.isInstancedMesh,true);assert.equal(m.castShadow,false);assert.ok(m.count<=8&&m.geometry.index.count/3*8<=8000)
  world.camera.position.set(0,99999,0);updateBirds(world,null,false);assert.equal(m.visible,false);assert.equal(m.count,0)
  world.localAmbience=null;updateBirds(world,null,false);assert.equal(m.visible,false)
  clearLiving(world);assert.equal(world.scene.children.length,0);assert.equal(world.birds,null)
})
