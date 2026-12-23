import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Form,propFinish} from '../src/furniture-form.js'
import {detailedTrailProp,fixedScreen,craftTrailProp} from '../src/trail-craft.js'
import {things} from '../src/beside.js'
import {makeCourse} from '../src/trails.js'
import {soloLine} from '../src/identity.js'
import {Scenery} from '../src/scenery.js'
test('only the timber barn, canvas shelter and mine cart opt in; touch screens opt out even on High',()=>{
  assert.deepEqual(Object.keys(things).filter(detailedTrailProp).sort(),['barn','cart','tent'])
  assert.equal(fixedScreen({maxTouchPoints:4},()=>({matches:false})),false)
  assert.equal(fixedScreen({maxTouchPoints:0},()=>({matches:true})),false)
  assert.equal(fixedScreen({maxTouchPoints:0},()=>({matches:false})),true)
})
test('replacement forms rotate about the existing footprint without changing the seeded site; feet follow the slope',()=>{
  for(const kind of ['barn','tent','cart']){
    const site=Object.freeze({kind,x:7,d:11,size:.95,a:.73}),ground=(x,z)=>1.5+(x-7)*.11+(z+11)*.06
    const make=()=>{const f=new Form();craftTrailProp(f,site,ground);return f.geo()},g=make(),q=make()
    assert.deepEqual(g.attributes.position.array,q.attributes.position.array)
    const P=g.attributes.position,N=g.attributes.normal,F=g.attributes.propFinish,grounded=[]
    assert.ok(P.count>100&&g.index.count/3<2200,kind+' finite size')
    for(let i=0;i<P.count;i++){
      const x=P.getX(i),y=P.getY(i),z=P.getZ(i),h=y-ground(x,z)
      assert.ok(Number.isFinite(x+y+z+N.getY(i)));if(h>.4&&h<1.45)assert.ok(Math.hypot(x-site.x,z+site.d)<.95*(things[kind][3]+.60))
      if(h<.08)grounded.push(i)
    }
    assert.ok(grounded.length>=4,kind+' sits on the snow')
    assert.ok(F.array.includes(kind==='tent'?propFinish.fabric:propFinish.wood))
    g.dispose();q.dispose()
  }
})
test('real I Fienili course: same collision plan and same scene mesh when the stock shed and premium shed swap',t=>{
  const doc=globalThis.document;globalThis.document={createElement:()=>({getContext:()=>new Proxy({},{get:()=>()=>({width:4,addColorStop(){}}),set:()=>true})})};t.after(()=>{globalThis.document=doc})
  const c=makeCourse(0,9,{},'free',null,soloLine),s=new Scenery(new Scene(),c,{spruce:new Texture(),boughs:new Texture(),noise:new Texture()}),solids=c.solids
  const q=s.sections.find(q=>q.plan.beside?.some(o=>o.kind==='barn')),mesh=q.mesh,base=q.base
  const f=new Form();craftTrailProp(f,q.plan.beside.find(o=>o.kind==='barn'),s.ground)
  const point=f.P.slice(0,3),contains=g=>{const a=g.attributes.position;for(const i of g.index.array)if(Math.hypot(a.getX(i)-point[0],a.getY(i)-point[1],a.getZ(i)-point[2])<.001)return true;return false}
  assert.ok(q);assert.equal(s.decorDetail,0);assert.equal(mesh.geometry,base);assert.equal(contains(base),false)
  s.setDecorDetail(2);s.lastD=q.d+44;s.showFractures(q,true)
  assert.equal(q.mesh,mesh);assert.notEqual(mesh.geometry,base);assert.ok(q.fine);assert.equal(contains(q.fine),true);assert.equal(c.solids,solids)
  s.setDecorDetail(0);assert.equal(q.mesh,mesh);assert.equal(mesh.geometry,base);assert.equal(c.solids,solids);s.dispose()
})
