import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {firnChurch,firnHome,firnStyle,churchTier} from '../src/firnhallow-village.js'
import {firnhallow} from '../src/open-firnhallow.js'
import {shape,contact} from '../src/solids.js'
import {marks} from '../src/open-marks.js'

const c=firnhallow.openCourse(null,shape),p=c.plan(),q=p.blocks.find(q=>q.form==='church'),ground=(x,z)=>c.heightAt(x,-z)
test('at boot height the dressed church stays inside its actual rotated course collider',()=>{
  const g=firnChurch(q,ground),v=g.attributes.position,b=shape(q);let n=0
  for(let i=0;i<v.count;i++){const x=v.getX(i),z=v.getZ(i),h=v.getY(i)-ground(x,z);assert.ok(Number.isFinite(h));if(h>.18&&h<1.65){assert.ok(contact(b,x,-z,.035));n++}}
  assert.ok(n>75);assert.ok(g.attributes.craft&&g.index.count/3<6000);g.dispose()
})
test('village streets fill all four house forms, on the original lots with real steps, logs and eaves',()=>{
  const houses=p.huts.filter(h=>!h.tag&&h.d>=4200),first=new Map()
  for(const h of houses)first.set(firnStyle(h.x,h.d),h)
  assert.equal(first.size,4);assert.ok(houses.length>=100)
  const signatures=new Set()
  for(const [k,h] of first){
    const a=.29,b=shape({x:h.x,d:h.d,hx:3.5*h.scale,hz:3.45*h.scale,a}),g=firnHome({...h,yaw:a},ground),pos=g.attributes.position
    g.computeBoundingBox();signatures.add(g.index.count+'/'+g.boundingBox.max.y.toFixed(3))
    let checked=0
    for(let i=0;i<pos.count;i++){const u=pos.getX(i)*h.scale,v=pos.getZ(i)*h.scale,x=h.x+u*Math.cos(a)+v*Math.sin(a),d=h.d+u*Math.sin(a)-v*Math.cos(a),y=h.y+pos.getY(i)*h.scale-ground(x,-d);if(y>.15&&y<1.7){assert.ok(contact(b,x,d,.035),'wall/trim within skiing solid '+k);checked++}}
    assert.ok(checked>100);assert.ok(g.index.count/3<6000);assert.ok(g.attributes.craft);g.dispose()
  }
  assert.equal(signatures.size,4)
})
test('detailed church swaps one mesh and restores stock material/geometry on tier drop',()=>{
  const root=new T.Group(),m=marks(root,[q],ground)[0],stock=m.geometry,plain=m.material
  churchTier(m,c,ground,0);assert.equal(m.geometry,stock)
  churchTier(m,c,ground,2);const fine=m.geometry;assert.notEqual(fine,stock);assert.ok(fine.boundingSphere)
  churchTier(m,c,ground,1);assert.equal(m.geometry,fine)
  churchTier(m,c,ground,0);assert.equal(m.geometry,stock);assert.equal(m.material,plain);assert.equal(root.children[0].children.length,1)
})
