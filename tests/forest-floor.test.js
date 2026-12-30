import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {openMountains} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
import {fallenBy,FallenTrunks,BareTrees} from '../src/forest-floor.js'
import {species,bare} from '../src/forest.js'

test('fallen trunks lie on the snow of the woods, whole and off every piste',()=>{
  for(const m of openMountains){
    const c=m.openCourse(null,shape),trees=c.plan().trees.slice(0,20000),lying=trees.map(t=>fallenBy(t,c)).filter(Boolean)
    assert.ok(lying.length>trees.length*.03&&lying.length<trees.length*.09,m.id+' '+lying.length)
    const p=new T.Vector3()
    for(const q of lying.slice(0,400))for(const x of [-2.3,0,2.3]){
      p.set(x,0,0).applyMatrix4(q)
      assert.ok(c.border(p.x,-p.z)>2,m.id+': on a piste')
      assert.ok(Math.abs(p.y-c.heightAt(p.x,-p.z))<.7,m.id+': hangs in the air or is buried '+(p.y-c.heightAt(p.x,-p.z)))
    }
    assert.ok(lying.every(q=>q.determinant()>0),'not inside out')
  }
})
test('one draw call, and never more trunks than there is room for',()=>{
  const root=new T.Group(),f=new FallenTrunks(root,3),c={border:()=>20,heightAt:()=>0}
  for(let i=0;i<400;i++)f.add({x:i*7,d:i*3,h:12},c,5,46)
  f.done();assert.equal(root.children.length,1);assert.equal(f.mesh.count,3);assert.ok(f.mesh.geometry.attributes.position.count<1200)
  f.dispose()
})
test('there is room for every larch and snag near the rider, wherever they stand thickest',()=>{
  const root=new T.Group(),dry=new BareTrees(root,new T.MeshBasicMaterial()),room=dry.kinds[0].instanceMatrix.count
  for(const m of openMountains){
    const c=m.openCourse(null,shape),hash=(a,b)=>{const v=Math.sin(a*12.9898+b*78.233)*43758.5453;return v-Math.floor(v)},cell=v=>Math.floor(v/50),grid=new Map()
    for(const t of c.plan().trees){
      const r=n=>hash(t.x+n*7.3,t.d-n*3.1),tx=species(c,r(1),r(2),5,t.e);if(!bare(tx))continue
      const k=cell(t.x)+','+cell(t.d)+','+tx;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(t)
    }
    let most=0
    for(const [k,list] of grid){
      const [i,j,tx]=k.split(',').map(Number),around=[-1,0,1].flatMap(a=>[-1,0,1].flatMap(b=>grid.get((i+a)+','+(j+b)+','+tx)||[]))
      if(around.length>most)for(const t of list)most=Math.max(most,around.filter(q=>Math.hypot(q.x-t.x,q.d-t.d)<50).length)
    }
    assert.ok(most<=room,m.id+': '+most+' bare trees of a kind, room for '+room)
  }
  // What is seen of one is as tall as its picture, from the snow up.
  dry.add({x:3,y:1,d:9,h:10,width:1,e:0},false);dry.done();const o=dry.kinds[0];o.geometry.computeBoundingBox()
  assert.equal(o.count,1);assert.ok(o.geometry.boundingBox.max.y>.95&&o.geometry.boundingBox.max.y<1.01&&o.geometry.boundingBox.min.y>-.02)
})
