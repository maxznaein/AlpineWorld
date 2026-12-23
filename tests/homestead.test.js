import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {Scenery} from '../src/scenery.js'
import {contact} from '../src/solids.js'
import {snowRow} from '../src/alpine.js'
import {homesteads,drawnGround,chaletForm,kioskForm,PATH,CHART} from '../src/homestead.js'
import {hutDesigns} from '../src/expansion-huts.js'

const fauxCanvas=new Proxy({},{get:(_,name)=>name.startsWith('create')?()=>({addColorStop(){}}):()=>{},set:()=>true})
globalThis.document={createElement:()=>({getContext:()=>fauxCanvas})}
const assets={spruce:new T.Texture()}
const build=(n,r)=>{const c=makeCourse(n,r,{},'free');return {c,s:new Scenery(new T.Scene(),c,assets)}}
const box=(g,start,count,keep=()=>true)=>{const b=new T.Box3(),p=g.attributes.position,v=new T.Vector3();for(let i=start;i<start+count;i++)if(keep(i))b.expandByPoint(v.fromBufferAttribute(p,i));return b}

test('close huts stand in the place of the plain ones on High and Ultra, and nowhere else',()=>{
  const {c,s}=build(0,1),start=s.sections.find(q=>q.homes.some(h=>h.kind==='chalet'))
  s.update(30,true,0,'medium')
  assert.ok(s.sections.every(q=>!q.home&&q.g.children.length<=1),'Medium and Eco draw what they drew')
  const solids=JSON.stringify(c.solids)
  s.setDecorDetail(2);s.update(30,true,0,'ultra')
  assert.ok(start.home&&start.g.children.includes(start.home))
  assert.equal(JSON.stringify(c.solids),solids,'collisions are not touched')
  // Its plain hut is gone from the section, whole.
  const gone=new Uint8Array(start.base.attributes.position.count)
  for(const h of start.homes)gone.fill(1,h.start,h.start+h.count)
  assert.ok(!start.fractured.index.array.some(i=>gone[i]))
  // Leaving, and turning the quality down, gives everything back.
  let freed=0;start.home.geometry.addEventListener('dispose',()=>freed++)
  s.setDecorDetail(0)
  assert.equal(freed,1);assert.ok(!start.home&&start.mesh.geometry===start.base&&start.g.children.length===1)
  s.dispose()
})
test('a close chalet keeps the size of the plain one and stays within its triangles',()=>{
  const {s}=build(4,2)
  for(const q of s.sections)for(const h of q.homes.filter(h=>h.kind==='chalet')){
    const plain=box(q.base,h.start,h.count),g=chaletForm('lumiere',h.colours,5).scale(h.scale,h.scale,h.scale).rotateY(h.yaw).translate(h.x,h.y,-h.d),near=box(g,0,g.attributes.position.count)
    // The plain hut's skis lean out to one side; the new ones stand on the balcony.
    for(const k of ['x','z'])assert.ok(near.min[k]>plain.min[k]-.2&&near.max[k]<plain.max[k]+.2,k)
    assert.ok(near.max.y<plain.max.y+.15)
    assert.ok(g.index.count/3<12500)
    for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))
    g.dispose()
  }
  s.dispose()
  assert.ok(kioskForm(3).index.count/3<2600)
})
test('paths lie on the drawn snow, come from the door and stop short of the piste',()=>{
  let paths=0,maps=0
  for(const [n,r] of [[0,1],[3,4],[5,2],[9,0],[10,1],[11,3]]){
    const {c,s}=build(n,r),ground=drawnGround(c)
    const row=snowRow(c,62,[]),k=row.length-3
    assert.ok(Math.abs(ground(c.center(62)+row[k][0],-62)-row[k][1])<.6)
    for(const q of s.sections){
      if(!q.homes.length)continue
      const w=homesteads(q.homes,c);let step;do step=w.next();while(!step.done)
      const g=step.value,p=g.attributes.position,a=g.attributes.craft
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),d=-p.getZ(i)
        assert.ok(Number.isFinite(x+y+d))
        if(a.getX(i)===CHART){maps++;assert.ok(Math.abs(x-c.center(d))>c.half(d),c.name+' map board on the piste')}
        if(a.getX(i)!==PATH)continue
        paths++
        assert.ok(Math.abs(x-c.center(d))>c.half(d)-.35,c.name+' path on the piste')
        assert.ok(Math.abs(y-ground(x,-d))<.35,c.name+' path floats')
      }
      g.dispose()
    }
    s.dispose()
  }
  assert.ok(paths>500);assert.ok(maps>=6*4,'a piste map on every run looked at')
})
test('the three mountain huts keep inside their collision box close up',()=>{
  for(const n of [9,10,11]){
    const {c,s}=build(n,0)
    for(const q of s.sections)for(const h of q.homes.filter(h=>hutDesigns[h.kind])){
      const o=c.solids.find(o=>o.landmark),g=h.geometry().scale(h.scale,h.scale,h.scale).rotateY(h.yaw).translate(h.x,h.y,-h.d),p=g.attributes.position
      for(let i=0;i<p.count;i++)assert.ok(contact(o,p.getX(i),-p.getZ(i),.03),h.kind)
      g.dispose()
    }
    s.dispose()
  }
})
