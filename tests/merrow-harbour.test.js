import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {openCourse} from '../src/open-merrowfell.js'
import {shape} from '../src/solids.js'
import {marks} from '../src/open-marks.js'
import {harbourTier} from '../src/merrow-harbour.js'
const c=openCourse(null,shape),p=c.plan(),ground=(x,z)=>c.heightAt(x,-z)
function scenery(){const root=new T.Group();return {root,course:c,ground,marks:marks(root,p.blocks,ground,p.sea,c)}}
test('Merrowfell dress follows the original boats, dock and tower; skiable ground, finds and props stay exactly the same',()=>{
 const s=scenery(),before=JSON.stringify([p.blocks,c.map.finds,c.map.lifts]),anchors=p.blocks.filter(b=>['boat','jetty','lighthouse'].includes(b.form))
 harbourTier(s,2);assert.equal(s.harbour.root.children.length,0,'do not build the harbour atop the mountain')
 for(let i=0;i<16;i++)s.harbour.update(32,4445);const g=s.harbour.root.children;const landing=p.huts.filter(h=>h.d>c.length+110&&Math.abs(h.x-32)<88);assert.equal(g.length,4+landing.length);assert.equal(g.filter(m=>m.visible).length,1+landing.length)
 for(const m of g){assert.ok([...anchors,...landing].some(q=>m.position.x===q.x&&m.position.z===-q.d));assert.ok(m.geometry.index.count>0);m.geometry.computeBoundingBox();assert.ok(Number.isFinite(m.geometry.boundingBox.max.y))}
 assert.equal(JSON.stringify([p.blocks,c.map.finds,c.map.lifts]),before);s.harbour.update(411,652);assert.ok(g.every(m=>!m.visible));harbourTier(s,0)
})
test('all new meshes and shader changes are removed on downgrade, and repeated quality changes never stack',()=>{
 const s=scenery(),o=s.marks.find(m=>m.userData.time),a=s.marks.find(m=>m.geometry.getAttribute('stoneAt')),o0=o.material.onBeforeCompile,a0=a.material.onBeforeCompile,geo=a.geometry
 harbourTier(s,1);const h=s.harbour;harbourTier(s,2);assert.equal(s.harbour,h);assert.notEqual(o.material.onBeforeCompile,o0);assert.notEqual(a.material.onBeforeCompile,a0)
 const pp=geo.attributes.position,qq=a.geometry.attributes.position;let broken=0,feet=0
 for(let i=0;i<pp.count;i++){const x=pp.getX(i),y=pp.getY(i),z=pp.getZ(i),diff=Math.hypot(qq.getX(i)-x,qq.getY(i)-y,qq.getZ(i)-z);if(y-ground(x,z)<5.8){assert.equal(diff,0);feet++}else if(diff>.03)broken++}
 assert.ok(feet>100&&broken>100);assert.equal(geo.index.count,a.geometry.index.count)
 for(let i=0;i<16;i++)h.update(590,4340);let disposed=0;for(const m of h.root.children)m.geometry.addEventListener('dispose',()=>disposed++);assert.equal(h.root.children.filter(m=>m.visible).length,1)
 harbourTier(s,0);assert.equal(disposed,7);assert.equal(s.harbour,null);assert.equal(o.material.onBeforeCompile,o0);assert.equal(a.material.onBeforeCompile,a0);assert.equal(a.geometry,geo)
 harbourTier(s,2,{navigator:{maxTouchPoints:5}});assert.equal(s.harbour,null,'touch tablets keep stock cost even with a fine pointer')
 const other={course:{map:{id:'tarnholt'}}};harbourTier(other,2);assert.equal(other.harbour,undefined)
})
