import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Crafted} from '../src/homestead.js'
import {liftPad} from '../src/lift-pad-finish.js'
import {DragLift} from '../src/chairlift.js'
import {firnhallow} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
import {pylonForm} from '../src/winter-buildings.js'

test('the sewn sleeve narrows at both straps and is compressed asymmetrically at leaning height',()=>{
  const b=new Crafted();liftPad(b,.42,0,2,904)
  const g=b.geo(),p=g.attributes.position,at=g.attributes.craftAt,mat=g.attributes.craft,r=v=>Array.from({length:p.count},(_,i)=>i).filter(i=>mat.getX(i)===25&&Math.abs(at.getY(i)-v*2)<1e-5).map(i=>Math.hypot(p.getX(i),p.getZ(i)))
  assert.ok(Math.max(...r(.53))-Math.min(...r(.53))>.04)
  for(const v of [.23,.75])assert.ok(Math.max(...r(v))<Math.max(...r(.53)))
  assert.ok(Math.max(...r(.53))<.45&&Math.min(...r(.53))>.37)
  for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))
  assert.ok(g.index.count/3<310);g.dispose()
})
test('an actual Cradle Drag mast uses the unchanged lower tiers and line, and reuses its one near mesh',()=>{
  const c=firnhallow.openCourse(null,shape),l=firnhallow.lifts.find(l=>l.kind==='button'),[d0,x0]=l.to,[d1,x1]=l.from,at=d=>x0+(x1-x0)*(d-d0)/(d1-d0)
  const drag=new DragLift(new T.Group(),c,{d0,d1,at,laid:90}),stock=drag.still.geometry,n=drag.root.children.length,ropeY=[d0,d1,(d0+d1)/2].map(d=>drag.cableY(d))
  assert.ok(!drag.closeForm);drag.setNear(true)
  const g=drag.still.geometry;assert.ok(g.attributes.craft.array.some((v,i)=>i%3===0&&v===25))
  assert.deepEqual([d0,d1,(d0+d1)/2].map(d=>drag.cableY(d)),ropeY);assert.equal(drag.root.children.length,n)
  drag.setNear(false);assert.equal(drag.still.geometry,stock);for(const mesh of drag.root.children){mesh.geometry?.dispose();mesh.material?.dispose?.()};drag.closeForm.dispose()
})
test('chair pads retain the bolted climbing structure above the sleeve',()=>{
  const args={top:1.225,y:6.7,reach:2.42,r0:.44,r1:.27,seed:19,climb:1,arm:.3,deep:.42}
  const old=pylonForm(args),padded=pylonForm({...args,pad:[1.3,2.7,.56]})
  const upper=g=>Array.from(g.attributes.position.array).filter((_,i,a)=>a[i-i%3+1]>2.86)
  assert.deepEqual(upper(old),upper(padded));assert.ok(padded.attributes.craft.array.some((x,i)=>i%3===0&&x===25))
  old.dispose();padded.dispose()
})

test('a coarse-pointer build emits neither premium pad shader nor premium mesh, even if Ultra is picked',async()=>{
  const prev=globalThis.matchMedia
  try{
    globalThis.matchMedia=()=>({matches:true})
    const {sleeveShader,sleeveCase,liftPad}=await import('../src/lift-pad-finish.js?coarse-pointer')
    assert.equal(sleeveShader,'');assert.equal(sleeveCase,'')
    const b=new Crafted();assert.equal(liftPad(b,.42,0,2,5),false);assert.equal(b.parts.length,0)
  }finally{if(prev)globalThis.matchMedia=prev;else delete globalThis.matchMedia}
})
