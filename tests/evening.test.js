import {skyHour} from '../src/day.js'
import {sunShade} from '../src/alpine.js'
// The painted light, the lamps' glow and the smoke after dark (evening.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {mountains,makeCourse} from '../src/trails.js'
import {Scenery} from '../src/scenery.js'
import {drawnGround,flues,landmarkExtras,Crafted} from '../src/homestead.js'
import {hutDesigns,landmarkGeometry} from '../src/expansion-huts.js'
import {stageLight} from '../src/evening.js'

const fauxCanvas=new Proxy({},{get:(_,name)=>name==='measureText'?()=>({width:50}):name.startsWith('create')?()=>({addColorStop(){}}):()=>{},set:()=>true})
globalThis.document={createElement:()=>({getContext:()=>fauxCanvas})}
const texture=()=>new T.Texture(),scenery=c=>new Scenery(new T.Scene(),c,{spruce:texture(),boughs:texture(),noise:texture()})
const seen=s=>{let n=0;s.root.traverseVisible(o=>{if(o.isMesh)n++;assert.ok(!o.isLight)});return n}

test('after dark there is one draw more on Medium and up, none on the levels below and none by day',()=>{
  for(const [n,hour,dark] of [[5,1,true],[0,4,true],[0,2,false],[9,4,true]]){
    const c=makeCourse(n,1,{},'free');c.day={day:{hour,cloud:0}}
    const s=scenery(c)
    s.update(60,true,1,'eco');const plain=seen(s)
    assert.ok(!s.evening,'nothing is made on Light and Battery')
    s.update(60,true,1,'high');assert.equal(!!s.evening,dark,'Medium '+c.name+' '+hour)
    s.setDecorDetail(2);s.update(60,true,1,'high')
    assert.equal(!!s.evening,dark,c.name+' '+hour)
    if(dark){
      const lit=s.evening.geometry;assert.equal(s.evening.castShadow,false);assert.ok(lit.index.count/3<16000,c.name+' '+lit.index.count/3)
      s.setDecorDetail(0);s.update(60,true,1,'eco');assert.equal(s.evening.visible,false);assert.equal(seen(s),plain)
    }
    s.dispose()
  }
})
test('light falls on the drawn snow and leaves the piste as it is',()=>{
  for(const n of [0,5,10]){
    const c=makeCourse(n,1,{},'free');c.day={day:{hour:4,cloud:0}}
    const s=scenery(c);s.setDecorDetail(1);s.update(60,true,1,'high')
    const {position:p,lit}=s.evening.geometry.attributes,ground=drawnGround(c);let pools=0,smoke=0
    for(const a of [p,lit])assert.ok(a.array.every(Number.isFinite))
    for(let i=0;i<p.count;i++){
      if(lit.getX(i)>1.5)smoke++
      if(lit.getX(i)>.5)continue
      pools++;assert.ok(Math.abs(p.getY(i)-ground(p.getX(i),p.getZ(i))-.03)<1e-3)
      if(Math.abs(p.getX(i)-c.center(-p.getZ(i)))<c.half(-p.getZ(i)))assert.equal(lit.getW(i),0)
    }
    assert.ok(pools>200&&smoke>60,`${c.name} ${pools} ${smoke}`);s.dispose()
  }
})
test('every floodlight glows, and its pool starts at the edge of the piste',()=>{
  const c=makeCourse(5,0,{},'free'),s=scenery(c);s.setDecorDetail(1);s.update(60,true,1,'high')
  const g=s.evening.geometry,{position:p,lit}=g.attributes,lamps=s.sections.flatMap(q=>q.plan.lamps);let glows=0,pools=0
  for(let i=0;i<p.count;i++){
    if(lit.getZ(i)!==2||lit.getX(i)>1.5)continue
    if(lit.getX(i)>.5){glows++;continue}
    pools++;const d=-p.getZ(i),out=Math.abs(p.getX(i)-c.center(d))-c.half(d)
    assert.ok(out>0);if(out<.02)assert.ok(lit.getW(i)<.01)
  }
  assert.ok(lamps.length>20);assert.equal(glows,4*lamps.length);assert.equal(pools,54*lamps.length);s.dispose()
})
test('landmark huts smoke from a flue that is there, no higher than the room kept for the hut',()=>{
  for(const [id,[x,y,z]] of Object.entries(flues)){
    const b=new Crafted();b.add(landmarkGeometry({landmark:id,piers:[]},true),null);landmarkExtras(b,id,()=>.5,()=>-1)
    const p=b.geo().attributes.position;let near=0
    for(let i=0;i<p.count;i++)if(Math.hypot(p.getX(i)-x,p.getZ(i)-z)<.5&&Math.abs(p.getY(i)-y)<.35)near++
    assert.ok(near>3,id+' smokes out of thin air');assert.ok(y<=hutDesigns[id].h,id)
  }
})
test('the boarding stage has its own light after dark, and none by day',()=>{
  for(const [n,hour,dark] of [[5,1,true],[0,4,true],[0,2,false]]){
    const c=makeCourse(n,1,{},'free');c.day={day:{hour,cloud:0}}
    const m=stageLight(c,()=>7,p=>p.round(3,-4,2,.4),x=>x>3?1:0)
    assert.equal(!!m,dark);if(!m)continue
    const {position:p,lit}=m.geometry.attributes
    for(let i=0;i<p.count;i++){assert.ok(Math.abs(p.getY(i)-7.03)<1e-5);if(p.getX(i)<3)assert.equal(lit.getW(i),0)}
    m.geometry.dispose();m.material.dispose()
  }
})

test('shadows fall straight away from the sun in the sky, on every light',async()=>{
  const {lightSets,shadowRay,sunVector}=await import('../src/alpine.js')
  for(const light of lightSets){
    const ray=shadowRay(light),sun=sunVector({m:{light}})
    const turn=Math.atan2(ray.x*sun.z-ray.z*sun.x,ray.x*sun.x+ray.z*sun.z)
    assert.ok(Math.abs(turn)<1e-6,`shadow turned ${turn} from the sun`)
    assert.ok(ray.y>0)
  }
})

test('a piste with an hour of its own on a sunset mountain has the sky and shade of that hour',()=>{
  for(const n of mountains.keys()){
    const first=makeCourse(n,0),dusk=[2,4].includes(first.m.weather)
    if(!dusk)continue
    assert.equal(skyHour(first),undefined,first.name+' keeps the mountain’s own sky')
    assert.ok(sunShade(first).low===1,first.name+' lies in evening or morning shade')
    for(let r=1;r<first.m.all.length;r++){
      const c=makeCourse(n,r),hour=skyHour(c)
      assert.ok(hour>=1&&hour<=3,c.name)
      assert.ok(sunShade(c).low<1&&sunShade(c).reach>1,c.name+' lies in the sun')
    }
    assert.equal(skyHour(makeCourse(n,3,{},'free',{hour:4,sky:0})),4,'a chosen hour wins')
  }
})
