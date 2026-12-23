// What each piste looks like (piste-looks.js) and what stands beside it (beside.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere} from '../src/alpine.js'
import {makeCourse,mountains} from '../src/trails.js'
import {openMountains} from '../src/open-firnhallow.js'
import {soloLine} from '../src/identity.js'
import {looks} from '../src/piste-looks.js'
import {things,crags,fenceTop,drawBeside} from '../src/beside.js'
import {colliders,contact} from '../src/solids.js'
import {band} from '../src/offpiste.js'
import {propsOf,sceneryPlan} from '../src/scenery.js'
import {plantings} from '../src/forest.js'
import {drawnGround} from '../src/homestead.js'
import {Parts} from '../src/mesh.js'
import {SideJob} from '../src/side-jobs.js'

const pair=f=>looks.forEach((list,n)=>list.forEach((a,i)=>list.slice(i+1).forEach((b,j)=>f(a,b,`${mountains[n].all[i][0]} and ${mountains[n].all[i+1+j][0]}`))))

test('every piste has a look, of things that exist',()=>{
  assert.deepEqual(looks.map(list=>list.length),mountains.slice(0,looks.length).map(m=>m.all.length))
  for(const l of looks.flat())for(const kind of l.by.flat())assert.ok(things[kind]||crags[kind],kind)
})

test('no two pistes of a mountain can be taken for each other',()=>pair((a,b,names)=>{
  // Another part of the range, or the same one in the mirror.
  assert.ok(a.side!==b.side||Math.abs(a.turn-b.turn)>.35,names+' look the same way')
  const wooded=a.wood&&b.wood,other=[wooded&&a.trees!==b.trees,Math.max(a.wood,b.wood)>1.4*Math.min(a.wood,b.wood)+.05,wooded&&Math.abs(a.tall-b.tall)>.12,Math.abs(a.rock-b.rock)>.35,a.stone!==b.stone,
    a.cord!==b.cord,a.fence!==b.fence,Math.abs(a.line-b.line)>.25,a.by.flat().join()!==b.by.flat().join()].filter(Boolean).length
  assert.ok(other>=4,`${names} differ in ${other} things only`)
}))

test('the first seven pistes have all of their look in solo free ski, and elsewhere only its paint',()=>{
  mountains.slice(0,looks.length).forEach((m,n)=>{for(let r=0;r<7;r++){
    assert.ok(makeCourse(n,r,{},'free',null,soloLine).look)
    for(const c of [makeCourse(n,r,{},'free'),makeCourse(n,r,{},'race',null,soloLine)]){assert.deepEqual(Object.keys(c.look),['side','turn','trees','stone'],c.name);assert.equal(c.m.forest,m.forest);assert.equal(c.m.open,m.open)}
  }})
})

test('what stands beside a piste is off it, and solid where it looks solid',()=>{
  // The later mountains have scenery of their own (expansion-details.js).
  mountains.slice(0,looks.length).forEach((m,n)=>{for(let r=0;r<12;r++){
    const c=makeCourse(n,r,{},'free',null,soloLine),plan=sceneryPlan(c),all=plan.sections.flatMap(q=>q.beside??[]),rocks=plan.sections.flatMap(q=>q.rocks)
    assert.ok(all.length+rocks.filter(k=>k.tall).length>20,`${c.name} has only ${all.length} things beside it`)
    const solid=colliders(c,propsOf(c,plan,[])),off=o=>Math.abs(o.x-c.center(o.d))-c.half(o.d)-things[o.kind][3]*o.size
    for(const o of all)assert.ok(off(o)>0,`${c.name}: a ${o.kind} at ${o.d|0} is on the piste`)
    // As far out as a rider can get.
    for(const o of all)if(things[o.kind][5]&&off(o)<band(c,o.d,Math.sign(o.x-c.center(o.d))))assert.ok(solid.some(p=>contact(p,o.x,o.d,.1)),`${c.name}: one can ride through the ${o.kind} at ${o.d|0}`)
  }})
})

test('a rider hits what is drawn, not the air beside it',()=>{
  for(const [kind,[, , ,r, ,solid]] of Object.entries(things))if(solid)for(let k=0;k<20;k++){
    const b=new Parts(),x=k*7.3,z=-k*31.7
    drawBeside(b,{kind,x,d:-z,a:0,size:1},()=>0)
    for(const part of b.parts){
      const p=(part.index?part.toNonIndexed():part).attributes.position,at=i=>[p.getX(i)-x,p.getY(i),p.getZ(i)-z]
      for(let i=0;i<p.count;i++){
        // Along each side of each triangle, at the height of a rider's legs.
        const a=at(i),q=at(i%3===2?i-2:i+1)
        for(let t=0;t<=1;t+=.2){const [u,y,w]=a.map((v,j)=>v+(q[j]-v)*t);if(y>.4&&y<1.5)assert.ok(Math.hypot(u,w)<r+.62,`the ${kind} is drawn ${(Math.hypot(u,w)-r).toFixed(2)} m past where it is solid`)}
      }
    }
  }
})

test('a fence of its own follows the snow, stops nobody above its top, and is no safety net to check',()=>{
  for(const [n,r] of [[6,8],[11,7],[10,7],[0,7],[1,7],[0,8],[3,5],[4,4]]){
    const c=makeCourse(n,r,{},'free',null,soloLine),plan=sceneryPlan(c),snow=drawnGround(c)
    for(const run of plan.sections.flatMap(q=>q.rails??[]))run.slice(1).forEach((q,i)=>{
      const p=run[i],over=(p.y+q.y)/2-snow((p.x+q.x)/2,(p.z+q.z)/2)
      assert.ok(over<.35,`${c.name}: the ${c.look.fence} at ${-p.z|0} hangs ${over.toFixed(2)} m over the snow`)
    })
    const nets=propsOf(c,plan,[]).filter(o=>o.kind==='net')
    assert.ok(nets.length&&nets.every(o=>[c.look.fence,...c.identity.marks.map(m=>m.kind)].some(k=>o.h===fenceTop[k])),`${c.name}: ${nets[0]?.h}`)
    c.solids=colliders(c,nets);assert.equal(new SideJob(c,'net').at??null,null)
  }
})

test('the far ridges come down with the rider, and a snowstorm hides them',()=>{
  for(const [c,storm] of [[makeCourse(9,11,{},'free'),false],[makeCourse(10,11,{},'free'),true],...openMountains.map(m=>[m.openCourse(),false])]){
    const sky=new Atmosphere(new Scene(),c,{noise:new Texture(),range:new Texture()},'ultra');sky.setDecorDetail(2)
    const over=d=>{const y=c.middle(d);sky.update(0,{x:c.center(d),y,d},true);return sky.ranges.position.y-y}
    assert.equal(!!sky.storm,storm);assert.ok(Math.abs(over(0)-over(c.length))<1e-6);assert.ok(storm?over(0)<-c.middle(0)-800:over(0)===-c.middle(0));sky.dispose()
  }
})
