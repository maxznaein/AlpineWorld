// No test copy of a carrier path: drive OpenLifts itself and inspect the native
// carriage / rope transform in the resident scene. No GL context is required.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {openMountains} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
import {OpenLifts} from '../src/open-lifts.js'
import {Rider} from '../src/rider.js'
import {createFriendLiftView} from '../src/friend-lift-view.js'

const paint=new Proxy({},{get:(_,n)=>n.startsWith('create')?()=>({addColorStop(){}}):n==='measureText'?()=>({width:50}):n==='getImageData'?()=>({data:new Uint8ClampedArray(4)}):()=>{},set:()=>true})
const signs={createElement:()=>({getContext:()=>paint,width:0,height:0})}
globalThis.addEventListener??=()=>{}
const no={update(){}},players=[{slot:1,gear:{board:false,look:{jacket:0,helmet:5}}},{slot:2,gear:{board:true,look:{jacket:4,helmet:1}}}]
for(const map of openMountains)for(const route of map.lifts)test(map.name+' · '+route.name+': native moving carrier, both figures, terrain, exit cleanup in portrait & landscape',()=>{
 const c=map.openCourse(null,shape),scene=new T.Scene(),camera=new T.PerspectiveCamera(54,.5,.07,1200)
 scene.userData.drawHooks=new Set()
 const hero=new Rider(scene,true,players[1].gear.look),ghost=new T.Group(),other=new T.Group()
 const w={c,scene,camera,time:2,wind:0,mode:'ride',idle:{},rider:hero,quality:'eco',field:no,sky:no,scenery:no,
  others:new Map([[1,{root:ghost}],[3,{root:other}]]),present(){camera.updateProjectionMatrix();camera.updateMatrixWorld();scene.updateMatrixWorld()}}
 const prior=globalThis.document
 let machine
 try{globalThis.document=signs;machine=w.lift=new OpenLifts(w,c)}
 finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior}
 assert.throws(()=>createFriendLiftView(w,{course:{open:openMountains.find(m=>m!==map).id},self:2,players},{kind:route.id,seats:[1,2]}),/selected open mountain/)
 const line=machine.all.find(q=>q.id===route.id)
 machine.setDetail(0)
 for(const aspect of [.50,1.8]){
  camera.aspect=aspect
  const v=createFriendLiftView(w,{course:{open:map.id},self:2,players},{kind:route.id,seats:[1,2],started:1000,until:11000})
  const group=scene.getObjectByName('Shared '+(route.kind==='chair'?'chair':'gondola')+' seats')
  let previous=Infinity
  for(const t of [0,.18,.5,.77,1]){
   v.frame(1/60,1000+t*10000)
   assert.ok(c.at.d<previous,'camera and streamed terrain climb');previous=c.at.d
   const isTow=route.kind==='button'
   const figures=isTow?[...line.view.sharedPulls.values()].map(a=>a.figure):group.children.slice(0,2)
   assert.equal(figures.length,2);assert.ok(figures.includes(hero.root))
   for(const f of figures){
    assert.ok(f.visible)
    const clip=new T.Vector3(0,1.25,0).applyMatrix4(f.matrixWorld).project(camera)
    assert.ok(Math.abs(clip.x)<1&&Math.abs(clip.y)<1&&Math.abs(clip.z)<1,'both helmets in frame '+[aspect,t,clip.x,clip.y,clip.z])
   }
   if(route.kind==='chair')assert.deepEqual(group.matrix.elements,line.view.chairs[0].frame.elements)
   if(route.kind==='gondola')assert.ok(group.visible&&line.view.which.subarray(0,line.view.n).indexOf(0)<0)
   if(isTow){
    const [a,b]=figures.map(f=>f.position)
    assert.ok(Math.abs(b.z-a.z-2*line.view.length/line.view.count)<.001,'on two actual consecutive hangers')
    for(const f of figures)assert.ok(Math.abs(f.position.y-c.heightAt(f.position.x,-f.position.z))<.05,'equipment stays on snow')
   }
   assert.ok(!ghost.visible&&other.visible,'only the participants’ network ghosts are hidden')
  }
  v.dispose();v.dispose()
  assert.ok(ghost.visible&&hero.root.parent===scene&&!line.view.sharedPulls)
  assert.equal(camera.fov,54)
 }
 hero.dispose();machine.dispose()
})
