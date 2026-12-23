import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {berthGround} from '../src/parking-berth.js'
import {makeCourse,mountains} from '../src/trails.js'
import {Scenery,crowdSpots,underLift} from '../src/scenery.js'
import {groomerForm,cannonForm,snowmobileForm,mouth,rise} from '../src/parked-machines.js'
import {snowCannonAnchors} from '../src/snow-cannon.js'
import {people} from '../src/people.js'
import {openMountains} from '../src/open-firnhallow.js'

const fauxCanvas=new Proxy({},{get:(_,name)=>name==='measureText'?()=>({width:50}):name.startsWith('create')?()=>({addColorStop(){}}):()=>{},set:()=>true})
globalThis.document={createElement:()=>({getContext:()=>fauxCanvas})}
const texture=()=>new T.Texture()
const machine=h=>h.kind==='groomer'||h.kind==='cannon'

test('the close machines keep to the outline of the plain ones, which is what a rider can hit',()=>{
  for(const [kind,form,most] of [['groomer',groomerForm,13000],['cannon',cannonForm,5500]])for(const seed of [1,77]){
    const g=form(seed);g.computeBoundingBox()
    const {min,max}=g.boundingBox,p=people[kind].p,at=(a,f)=>f(...p.filter((_,i)=>i%3===a))/1000
    for(const [a,k] of [[0,'x'],[1,'y'],[2,'z']])assert.ok(min[k]>at(a,Math.min)-.04&&max[k]<at(a,Math.max)+.04,`${kind} ${k} ${min[k]} ${max[k]}`)
    assert.ok(g.index.count/3<most,kind+' '+g.index.count/3)
    for(const o of Object.values(g.attributes))assert.ok(o.array.every(Number.isFinite))
  }
  assert.ok(snowmobileForm().index.count/3<5000)
})
test('the spray leaves the close cannon at its mouth, along its barrel',()=>{
  const c=makeCourse(5,0,{},'free'),a=snowCannonAnchors(c)[0],spot=crowdSpots(c).spots.find(s=>s.kind==='cannon')
  assert.ok(Math.abs(Math.hypot(a.muzzle.x-spot.x,a.muzzle.z+spot.d)-mouth[1])<1e-9)
  assert.ok(Math.abs(a.axis.y-Math.sin(rise))<1e-9)
})
test('of the sections with only a machine in them one at most is worked out, and none on Medium',()=>{
  let seen=0
  for(let n=0;n<mountains.length;n+=2){
    const c=makeCourse(n,n%5,{},'free'),s=new Scenery(new T.Scene(),c,{spruce:texture(),boughs:texture(),noise:texture()})
    const lone=s.sections.filter(q=>q.homes.length&&q.homes.every(machine))
    for(s.lastD=0;s.lastD<c.length;s.lastD+=5){
      const on=lone.filter(q=>q.close=s.homesNear(q,s.rocksNear(q)))
      assert.ok(on.length<2,c.name+' '+s.lastD);seen+=on.length
    }
    for(const q of lone)q.close=false
    s.update(30,true,0,'medium');assert.ok(s.sections.every(q=>!q.home))
    s.dispose()
  }
  assert.ok(seen>100)
})
test('the groomer is parked level, off the piste and out from under the lift, on every piste',()=>{
  const rises=[]
  for(let n=0;n<mountains.length;n++)for(let r=0;r<mountains[n].all.length;r++){
    const c=makeCourse(n,r),{x,d,ry}=crowdSpots(c).spots.find(s=>s.kind==='groomer'),ys=[],G=berthGround(c),name=mountains[n].name+' '+(r+1)
    for(const u of [-2,2])for(const v of [-4,0,3.8]){
      const X=x+u*Math.cos(ry)+v*Math.sin(ry),D=d-v*Math.cos(ry)+u*Math.sin(ry);ys.push(G(X,D))
      assert.ok(Math.abs(X-c.center(D))>c.half(D)+3,name+' reaches the piste')
    }
    assert.ok(!underLift(c,x,d,4),name+' under the lift')
    rises.push([Math.max(...ys)-Math.min(...ys),name])
  }
  // It stood up to 17 m out of level over its own length, and 30 degrees askew on Isvel's ninth.
  for(const [y,name] of rises)assert.ok(y<2.8,name+' '+y)
  assert.ok(rises.filter(([y])=>y>1.8).length<20)
})
test('the open mountains, which have no groomer and no single lift, can still be asked what stands by theirs',()=>{
  for(const m of openMountains)for(const {x,d} of crowdSpots(m.openCourse()).spots)assert.ok(Number.isFinite(x+d),m.name)
})
