import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {Scenery} from '../src/scenery.js'
import {Chairlift,dragMaze} from '../src/chairlift.js'
const canvas={createElement:()=>({getContext:()=>new Proxy({},{get:()=>()=>({width:5,addColorStop(){}}),set:()=>true})})}
const tex=()=>new T.Texture()
test('signs, finish and gates are dressed in the meshes that are there, no bigger where a skier passes, and undressed again',t=>{
  const document=globalThis.document;globalThis.document=canvas;t.after(()=>{globalThis.document=document})
  const c=makeCourse(0,1),scene=new T.Scene(),s=new Scenery(scene,c,{spruce:tex(),boughs:tex(),noise:tex()})
  const all=()=>{const l=[];scene.traverse(o=>{if(o.isMesh)l.push(o)});return l},plain=new Map(all().map(o=>[o,o.geometry]))
  s.setDecorDetail(2);s.update(c.length-40,true,1,'ultra')
  assert.equal(all().length,plain.size,'no mesh more')
  let dressed=0
  for(const [o,g] of plain)if(o.geometry!==g){dressed++;for(const a of Object.values(o.geometry.attributes))assert.ok(a.array.every(Number.isFinite))}
  assert.ok(dressed>4)
  // The way through the finish stays open: nothing between the masts below the cloth.
  s.finish.updateWorldMatrix(true,true)
  s.finish.traverse(o=>{
    if(!o.isMesh)return
    const p=o.geometry.attributes.position,v=new T.Vector3()
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld)
      if(Math.abs(v.x-c.center(-v.z))<c.half(-v.z)-.3)assert.ok(v.y>c.heightAt(v.x,-v.z)+3.5,'clear of heads')
    }
  })
  s.setDecorDetail(0)
  for(const [o,g] of plain)assert.ok(o.geometry===g,'plain again')
  s.dispose()
})
test('the drag lift\'s station and masts leave its track and its queue free',()=>{
  let lifts=0
  for(const n of [0,1,3,4,7]){
    const c=makeCourse(n,0),lift=new Chairlift(new T.Scene(),c).drag;if(!lift)continue
    c.decor=2;lifts++
    const line=lift.line,plain=lift.still.geometry
    lift.setNear(true)
    const g=lift.still.geometry,p=g.attributes.position,{path,gate}=dragMaze(c,line)
    assert.ok(g!==plain&&p.array.every(Number.isFinite)&&g.attributes.wheelPivot,'its wheels turn')
    assert.ok(g.index.count/3<60000)
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),d=-p.getZ(i),up=p.getY(i)-c.heightAt(x,d)
      if(up<.25||up>2.1)continue
      if(d>line.d0+1&&d<line.d1-3)assert.ok(Math.abs(x-line.at(d)-lift.sheave)>.4,`${n}: ${x-line.at(d)} beside the track at ${d}`)
      // The gate's arms close its own way, as they always did.
      if(Math.hypot(x-gate[0],d-gate[1])<.75)continue
      for(let k=1;k<path.length;k++){
        const [ax,ad]=path[k-1],[bx,bd]=path[k],l=(bx-ax)**2+(bd-ad)**2,t=Math.max(0,Math.min(1,((x-ax)*(bx-ax)+(d-ad)*(bd-ad))/l))
        assert.ok(Math.hypot(x-ax-t*(bx-ax),d-ad-t*(bd-ad))>.22,`${n}: in the queue at ${x},${d} height ${up}`)
      }
    }
    lift.setNear(false);assert.ok(lift.still.geometry===plain)
  }
  assert.ok(lifts>1)
})
