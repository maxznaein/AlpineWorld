// The boarding close-up and the summit gondola wear the lifts' own chairs, cabins and stations.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {Lift} from '../src/scenery.js'
import {startBoarding} from '../src/boardview.js'

const quiet=new Proxy({},{get:(_,name)=>name==='measureText'?()=>({width:50}):name.startsWith('create')?()=>({addColorStop(){}}):()=>{},set:()=>true})
const element=()=>({style:{setProperty(){}},classList:{add(){},remove(){}},append(){},remove(){},insertAdjacentHTML(){},addEventListener(){},focus(){},getContext:()=>quiet,querySelector:()=>element(),isConnected:true})
globalThis.document={createElement:element}
globalThis.window={addEventListener(){}}
const none={update(){}}
function stage(n,run,kind,decor){
  const c=makeCourse(n,run,{},'free'),scene=new T.Scene();c.decor=decor
  const lift=new Lift(scene,c),hero={root:new T.Group(),board:true,boardBase:{children:[{isMesh:true}]},firstPerson(){},pose(){}}
  const world={c,scene,lift,rider:hero,camera:new T.PerspectiveCamera(50,1.6),time:3,wind:0,idle:{},field:none,scenery:none,sky:none,present(){}}
  const b=startBoarding(world,element(),{kind,seed:4});b.paused=true
  return {c,scene,lift,world,b}
}
const drawn=root=>{const out=[];root.traverse(o=>{if(o.isMesh)out.push(o)});return out}
test('the boarding view uses the close parts on High and Ultra and the plain ones below, for no more draws than the people on the chair take',()=>{
  for(const n of [0,5,9])for(const [run,kind] of [[1,'chair'],[3,'gondola']]){
    const count=[0,2].map(decor=>{
      const {b,world,lift}=stage(n,run,kind,decor)
      for(let i=0;i<30*40&&b.m.phase!=='ready';i++){b.press();b.frame(world,1/30,true)}
      for(let i=0;i<40;i++)b.frame(world,1/30,true)
      const all=drawn(b.root),close=all.some(m=>m.geometry.attributes.craft)
      assert.equal(close,decor>0)
      for(const m of all)for(const [k,a] of Object.entries(m.geometry.attributes))assert.ok(a.array.every(Number.isFinite),kind+' '+k)
      const root=b.root;b.force('perfect')
      for(let i=0;i<30*20&&!b.over;i++)b.frame(world,1/30,true)
      assert.ok(b.over&&!b.root&&!root.parent,'the ride begins and the stage is gone')
      lift.dispose();return all.length
    })
    // Boreal is always dark: its lamplight is one draw more (evening.js).
    assert.ok(count[1]<=count[0]+(kind==='chair'?3:1)+(n===5),`${kind}: ${count}`)
  }
})
test('the deck of the close gondola station lies over all the snow under it',()=>{
  for(let n=0;n<12;n++){
    const {b,c,lift}=stage(n,3,'gondola',2),mesh=drawn(b.root)[0];mesh.geometry.computeBoundingBox()
    const {min,max}=mesh.geometry.boundingBox,eye=new T.Vector3(),d0=c.length+27,x0=c.center(d0)-2
    b.draw(1/30);eye.copy(b.world.rider.root.position)
    for(let x=x0+.8;x<x0+13;x+=1)for(let d=d0-5;d<d0+12;d+=1)assert.ok(c.heightAt(x,d)<eye.y,c.name)
    let low=1e9;for(let x=x0+.8;x<x0+13;x+=1)for(let d=d0-5;d<d0+12;d+=1)low=Math.min(low,c.heightAt(x,d))
    assert.ok(min.y<low,c.name+' stands in the snow');assert.ok(max.x>x0)
    b.stop();lift.dispose()
  }
})
test('the summit gondola changes to the close cabins and back, eight in two draws',()=>{
  const c=makeCourse(10,1,{},'free'),lift=new Lift(new T.Group(),c),seen=()=>{const out=[];lift.root.traverseVisible(o=>{if(o.isMesh)out.push(o)});return out.length}
  lift.update(4,20);const plain=seen(),geometry=lift.wires.geometry
  c.decor=2;lift.update(4,20);assert.ok(seen()===3&&plain===9)
  const at=new T.Matrix4(),p=new T.Vector3()
  for(const {m,i} of lift.groups){lift.close.cabins.getMatrixAt(i,at);assert.ok(p.setFromMatrixPosition(at).distanceTo(m.position)<1e-4);}
  const cam=new T.PerspectiveCamera(50,1.6);cam.position.copy(lift.groups[0].m.position).add(new T.Vector3(8,0,0));cam.lookAt(lift.groups[0].m.position);cam.updateMatrixWorld()
  lift.draw(cam);assert.ok(lift.close.cabins.count>0&&lift.close.cabins.count<8,'only the cabins in view')
  cam.lookAt(cam.position.x,1e3,cam.position.z);cam.updateMatrixWorld();lift.draw(cam);assert.equal(lift.close.panes.count,0)
  c.decor=0;lift.update(4,20);assert.equal(seen(),plain);assert.equal(lift.wires.geometry,geometry);lift.dispose()
})
