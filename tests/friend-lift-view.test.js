import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Chairlift} from '../src/chairlift.js'
import {makeCourse} from '../src/trails.js'
import {createFriendLiftView} from '../src/friend-lift-view.js'
import {Rider} from '../src/rider.js'
const empty=()=>{},system={update:empty},room={self:1,players:[
  {slot:1,gear:{board:false,look:{jacket:0,helmet:5}}},
  {slot:2,gear:{board:true,look:{jacket:4,helmet:1}}}
]}
for(const kind of ['chair','gondola'])test('shared '+kind+' uses the actual lift, seats the two real riders, no solo residue',()=>{
  const c=makeCourse(0,1),scene=new T.Scene(),camera=new T.PerspectiveCamera(50,.50,.07,560)
  const chairs=new Chairlift(scene,c)
  chairs.setDetail(0)
  const me=new Rider(scene,false,{jacket:0,helmet:5}),r=me.root,friend=new T.Group(),other=new T.Group()
  const w={time:10,wind:0,c,scene,camera,lift:{chairs,update:(...args)=>chairs.update(...args)},
    idle:{x:0,d:0},quality:'eco',field:system,sky:system,scenery:system,rider:me,
    others:new Map([[2,{root:friend}],[3,{root:other}]]),present(){
      camera.updateProjectionMatrix();camera.updateMatrixWorld();scene.updateMatrixWorld()
      chairs.draw(camera)
    }}
  const clock={kind,seats:[1,2],started:1000,until:31000},start=camera.position.clone()
  const v=createFriendLiftView(w,room,clock),mesh=scene.getObjectByName('Shared '+kind+' seats')
  const ski=()=>me.parts.map(p=>p.base.userData.ski.visible)
  assert.equal(r.parent,mesh,'the player’s own figure takes the seat')
  let oldD
  for(const p of [0,.15,.5,.85,1]){
    v.frame(1/60,1000+p*30000)
    const e=mesh.matrix.elements,d=-e[14]
    if(oldD!=null)assert.ok(d<oldD,'real shared carrier climbs toward upper station')
    oldD=d
    if(kind==='chair'){
      assert.equal(chairs.seats[0].visible,false)
      assert.deepEqual(mesh.matrix.elements,chairs.chairs[0].frame.elements)
    }else{
      const gd=chairs.gondola,inside=mesh.parent.children.at(-1)
      assert.equal(gd.which.subarray(0,gd.n).indexOf(0),-1,'the outside shell of their own cabin is left out')
      assert.ok(inside.visible&&inside!==mesh);assert.deepEqual(inside.matrix.elements,mesh.matrix.elements)
    }
    for(const s of [-1,1]){
      const cabinet=kind==='gondola',helmet=new T.Vector3(s*(cabinet?.325:.39),cabinet?-1.80:-1.22,cabinet?-.52:.17).applyMatrix4(mesh.matrix).project(camera)
      assert.ok(Math.abs(helmet.x)<.89&&Math.abs(helmet.y)<.9&&Math.abs(helmet.z)<1,'both helmet centres in portrait shot')
    }
    assert.ok(r.visible&&!friend.visible&&other.visible)
    assert.deepEqual(ski(),kind==='chair'?[true,true]:[false,false],'skis on over the footrest, in the rack for the cabin')
  }
  v.dispose();v.dispose()
  assert.ok(r.visible&&friend.visible&&!mesh.parent)
  assert.ok(r.parent===scene&&ski().every(Boolean)&&me.parts.every(p=>p.pole.scale.x===1),'back on the snow with skis and poles')
  assert.ok(!scene.children.some(o=>o.isGroup&&![r,friend,other].includes(o)&&o.name===''&&!o.matrixAutoUpdate),'the cabin room is gone too')
  assert.deepEqual(camera.position,start);assert.equal(camera.fov,50)
  chairs.dispose()
})
