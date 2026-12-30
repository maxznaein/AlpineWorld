import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {openMountains} from '../src/open-firnhallow.js'
import {contact,shape} from '../src/solids.js'
import {spawn,step,still,tick} from '../src/physics.js'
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
test('every trunk that is drawn is there to trip over, and no other',()=>{
  for(const m of openMountains){
    const c=m.openCourse(null,shape),drawn=c.plan().trees.map(t=>fallenBy(t,c)).filter(Boolean),logs=c.obstacles.filter(o=>o.kind==='log')
    assert.equal(logs.length,drawn.length)
    const key=(x,d)=>x.toFixed(6)+','+d.toFixed(6),at=new Map(logs.map(o=>[key(o.x,o.d),o])),p=new T.Vector3()
    for(const q of drawn){
      p.setFromMatrixPosition(q);const o=at.get(key(p.x,-p.z));assert.ok(o)
      // End to end of the mesh along the collider, with only the disc of the skis to spare.
      for(const x of [-2.2,0,2.2]){p.set(x,0,0).applyMatrix4(q);assert.ok(contact(o,p.x,-p.z,.05),m.id)}
    }
    let most=0
    for(const a of logs)most=Math.max(most,logs.filter(b=>Math.abs(a.d-b.d)<50&&Math.hypot(a.x-b.x,a.d-b.d)<50).length)
    assert.ok(most<=40,m.id+': '+most+' trunks in sight, and FallenTrunks draws 40')
  }
})
test('a fallen trunk trips a slow skier, throws a fast one, and a jump goes over it',()=>{
  const c=openMountains[0].openCourse(null,shape),y=(o,k)=>c.heightAt(o.x,o.d+k)-c.heightAt(o.x,o.d),even=o=>[-8,-4,4,8].reduce((s,k)=>s+Math.abs(y(o,k)+.2*k),0)
  // One across the way down on an even slope of one in five, with nothing else in the way.
  const log=c.obstacles.filter(o=>o.kind==='log'&&Math.abs(Math.sin(o.a))<.3&&!c.obstacles.some(q=>q!==o&&Math.abs(q.d-o.d)<9&&Math.abs(q.x-o.x)<1+q.R)).sort((a,b)=>even(a)-even(b))[0]
  const cross=(speed,jump,before,keys)=>{
    const c=openMountains[0].openCourse(null,shape),r=spawn(c),u=still(),said=[];let kept=1;Object.assign(r,{x:log.x,d:log.d-5,yaw:0,speed,time:5});c.follow(r);r.y=r.ground=c.heightAt(r.x,r.d);r.vy=0;Object.assign(r,before);Object.assign(u,keys)
    assert.ok(c.solids.some(o=>o.kind==='log')&&c.solids.view.length<c.solids.length&&!c.solids.view.some(v=>c.solids.some(o=>o.kind==='log'&&o.x===v.x&&o.d===v.d)),'the camera does not dodge it')
    for(let i=0;i<8/step&&r.d<log.d+5;i++){const v=r.speed;u.jump=jump&&i===2;tick(r,c,u,step,false,n=>said.push(n));kept=Math.min(kept,r.speed/v)}
    return {r,said,kept}
  }
  for(const speed of [2,5]){
    const slow=cross(speed);assert.equal(slow.said.filter(n=>n==='log').length,1);assert.ok(!slow.said.includes('fall'));assert.ok(slow.kept<.8&&slow.r.d>log.d+3,speed+' m/s: over it, and slower')
  }
  assert.ok(cross(14).said.includes('fall'));assert.ok(!cross(9.5,true).said.includes('log'))
  // A stumble is no jump: what the last jump left behind makes no flip, no trick and no fall of it.
  const after=cross(5,false,{hopped:true,picked:false,grabTime:.5},{tuck:true})
  assert.ok(after.said.includes('log')&&!after.said.includes('fall')&&!after.said.includes('style'),after.said.join())
  assert.deepEqual(cross(5).r,cross(5).r)
  // Held by a tree with a trunk underfoot is still being held.
  const place=new Map(c.obstacles.map((o,i)=>[o,i])),near=c.obstacles.filter(o=>o.kind==='log'),held=c.obstacles.filter(q=>q.kind==='tree'&&near.some(o=>Math.abs(o.d-q.d)<3&&place.get(o)>place.get(q)&&contact(o,q.x,q.d-q.R-.3,.2))).slice(0,12)
  const freed=held.filter(q=>{
    const r=spawn(c);Object.assign(r,{x:q.x,d:q.d-q.R-.3,yaw:0,speed:1,time:5});c.follow(r);r.y=r.ground=c.heightAt(r.x,r.d);let moved=false
    for(let i=0;i<14/step&&!moved;i++){r.yaw=Math.atan2(q.x-r.x,q.d-r.d);tick(r,c,still(),step,false,n=>{moved||=n==='reposition'})}
    return moved
  }).length
  assert.ok(held.length>5&&freed>held.length/2,freed+' of '+held.length+' freed')
  // Standing across one is not being stuck: nobody is moved.
  const o=log,r=spawn(c),said=[];Object.assign(r,{x:o.x,d:o.d,yaw:Math.PI/2,speed:0,time:5});c.follow(r);r.y=r.ground=c.heightAt(r.x,r.d)
  for(let i=0;i<9/step&&r.speed<.4;i++)tick(r,c,{...still(),brake:true},step,false,n=>said.push(n))
  assert.ok(!said.includes('reposition'))
})
test('one draw call, and never more trunks than there is room for',()=>{
  const root=new T.Group(),f=new FallenTrunks(root,null,3),c={border:()=>20,heightAt:()=>0}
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
