import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Atmosphere,SnowField,chunkRows} from '../src/alpine.js'
import {makeCourse,mountains} from '../src/trails.js'
import {deepest} from '../src/offpiste.js'

function fixture(c){
  const scene=new T.Scene(),assets={}
  for(const k of ['noise','sastrugi','cutSnow','range'])assets[k]=new T.Texture()
  const field=new SnowField(scene,c,assets),sky=new Atmosphere(scene,c,assets,'high')
  return {field,sky,dispose(){field.dispose();sky.dispose();for(const a of Object.values(assets))a.dispose()}}
}
const bytes=attribute=>Buffer.from(attribute.array.buffer,attribute.array.byteOffset,attribute.array.byteLength)
function coast(geo,d){
  const p=geo.attributes.position,out=[]
  for(let i=0;i<p.count;i++)if(Math.abs(-p.getZ(i)-d)<1e-4)out.push([p.getX(i),p.getY(i)])
  return out.sort((a,b)=>a[0]-b[0])
}

test('the real scenery switch leaves the ride mesh and the low-setting program intact',()=>{
  const c=makeCourse(8,0,{},'free'),{field,sky,dispose}=fixture(c)
  try{
    const chunk=field.sections.find(q=>q.d===152),g=chunk.g.children[0].geometry
    const originals=[...Object.values(g.attributes),g.index].map(a=>Buffer.from(bytes(a)))
    const h=c.heightAt,solids=c.solids,originalDefines={...field.material.defines}
    sky.setDecorDetail(0)
    assert.ok(field.sections.every(q=>!q.ridge),'no ridge allocation for Eco or Medium')
    sky.setDecorDetail(1)
    const ridge=chunk.ridge
    assert.equal(ridge.visible,true);assert.equal(ridge.castShadow,false)
    assert.equal(field.material.defines.NEAR_PEAKS,1)
    assert.equal(c.heightAt,h);assert.equal(c.solids,solids)
    for(const [i,a] of [...Object.values(g.attributes),g.index].entries())assert.ok(bytes(a).equals(originals[i]))
    field.update(c.length-40)
    assert.ok(field.sections.filter(q=>q.g.visible).every(q=>q.ridge?.visible),'later parts of the run stream their ridges')
    sky.setDecorDetail(0)
    assert.deepEqual(field.material.defines,originalDefines)
    assert.ok(field.sections.every(q=>!q.ridge||!q.ridge.visible))
    field.update(160);sky.setDecorDetail(2)
    assert.equal(chunk.ridge,ridge,'quality changes reuse the geometry, not a second copy')
    assert.equal(ridge.visible,true)
  }finally{dispose()}
})

test('rock ribbons are watertight across chunk ends, outside even the deepest free-ski boundary',()=>{
  const c=makeCourse(8,0,{},'free'),{field,sky,dispose}=fixture(c)
  try{
    sky.setDecorDetail(1)
    const a=field.sections.find(q=>q.d===152),b=field.sections.find(q=>q.d===242)
    assert.deepEqual(coast(a.ridge.geometry,242),coast(b.ridge.geometry,242))
    for(const batch of [a,b]){
      const source=batch.g.children[0].geometry.attributes.position
      const p=batch.ridge.geometry.attributes.position,n=batch.ridge.geometry.attributes.normal
      const rows=chunkRows(c),cols=source.count/(rows+1)
      const oldPoints=new Set()
      for(let j=0;j<=rows;j++)for(const side of [0,cols-1]){
        const k=j*cols+side
        oldPoints.add([source.getX(k),source.getY(k),source.getZ(k)].join(':'))
      }
      let contacts=0
      for(let k=0;k<p.count;k++){
        const x=p.getX(k),y=p.getY(k),z=p.getZ(k),d=-z
        assert.ok(Number.isFinite(x+y+z+n.getX(k)+n.getY(k)+n.getZ(k)))
        assert.ok(Math.abs(x-c.center(d))-c.half(d)>deepest+44.6,'no rock mesh near the skiable corridor')
        if(oldPoints.has([x,y,z].join(':')))contacts++
      }
      assert.equal(contacts,2*(rows+1),'both fine edges have every original vertex')
    }
  }finally{dispose()}
})

test('each resort has a distinct near-ridge profile even on identical terrain and seed',()=>{
  const base=makeCourse(8,0),profiles=new Set()
  for(const {id} of mountains){
    // Deliberately hold the run, climate, seed, and original edge fixed.
    // Shortening the fixture only avoids constructing the distant unused chunks.
    const c={...base,length:250,m:{...base.m,id}}, {field,sky,dispose}=fixture(c)
    try{
      sky.setDecorDetail(1)
      const q=field.sections.find(q=>q.d===152),g=q.ridge.geometry,p=g.attributes.position
      assert.ok(g.index.count>1000)
      const row=coast(g,152),left=row.slice(0,row.length/2)
      const outer=left.at(-1)
      profiles.add(left.map(([x,y])=>Math.round((y-outer[1])*20)).join(','))
      assert.equal(p.count,g.attributes.uv.count)
    }finally{dispose()}
  }
  assert.equal(profiles.size,mountains.length)
})
