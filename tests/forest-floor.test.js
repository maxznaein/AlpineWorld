import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {openMountains} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
import {fallenBy,FallenTrunks} from '../src/forest-floor.js'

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
