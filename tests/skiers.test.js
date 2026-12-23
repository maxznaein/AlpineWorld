import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import '../src/scenery.js'
import {makeCourse} from '../src/trails.js'
import {Crowd,folkPlan,place} from '../src/folk.js'
import {pose,WIDTH,CHEST,PELVIS,HAND,FOOT,at} from '../src/crowd-pose.js'

const c=makeCourse(0,0,{},'free'),plan=folkPlan(c),riders=plan.list.filter(a=>a.type==='cruise'),level=a=>a.look[3]>>4
// Everything one of them does in a while, ten times a second, past the ends of the run.
const film=(a,seconds=900)=>Array.from({length:seconds*10},(_,i)=>({...place(plan,a,i/10,c,{}),t:i/10}))

test('good skiers make long turns and short ones, all inside the same width as before',()=>{
  const a=riders.find(a=>a.mixed&&a.ride>200),edges=[]
  let last=0
  for(const q of film(a)){if(q.k>.05||!q.show){last=0;continue}if(last*q.roll<0)edges.push(q.d);last=q.roll||last}
  const long=edges.slice(1).map((d,i)=>d-edges[i]).filter(l=>l>0).sort((x,y)=>x-y)
  assert.ok(long.at(-3)>1.5*long[2],`${long[2]} .. ${long.at(-3)}`)
  assert.ok(long[2]>.35*a.wave)
})
test('a fall is harmless: over, up on the seat, snow off, on their feet before the others go on',()=>{
  let whole=0
  for(const a of riders.filter(a=>a.m===a.clumsy)){
    let lay=0,sat=0,brushed=0
    for(const q of film(a,400)){
      if(q.lie)lay=q.t
      if(q.sit&&lay&&!q.strap)sat=q.t
      if(q.brush>.5&&q.sit>.9)brushed=q.t
      if(q.sit>.5||Math.abs(q.lie)>.8)assert.ok(q.speed<.5,'nobody rides on while down')
      if(q.speed>.6&&!q.sit&&!q.lie){if(lay){assert.ok(sat>lay&&brushed>lay);whole++}lay=sat=brushed=0}
    }
  }
  assert.ok(whole>3,`${whole}`)
})
test('boarders sit down for the binding and are up again before they ride',()=>{
  const a=riders.find(a=>a.pose==='board'),all=film(a)
  assert.ok(all.some(q=>q.strap>.9&&q.sit>.9))
  assert.ok(all.every(q=>q.k===1||!q.strap))
})
test('the weight is on the outer ski: hips inside for a good skier, over the outer ski in a snowplough, whose arms are wide',()=>{
  const row=style=>pose(new Float32Array(4*WIDTH),0,0,1,1,.4,style),x=(r,b)=>r[8*b+4]
  const good=row(3),slow=row(1)
  assert.ok(x(good,PELVIS)<-.06&&x(slow,PELVIS)>0) // leaning to -x: that is the inside
  assert.ok(Math.abs(x(slow,at(HAND,1))-x(slow,at(HAND,-1)))>1.3*Math.abs(x(good,at(HAND,1))-x(good,at(HAND,-1))))
  assert.ok(Math.abs(x(slow,at(FOOT,1))-x(slow,at(FOOT,-1)))>.5)
})
test('snow leaves slow skis too, on High and Ultra only',()=>{
  const thrown=decor=>{
    const c=makeCourse(0,0,{},'free');c.decor=decor
    const crowd=new Crowd(new T.Group(),c);let slow=0,fast=0
    crowd.setDetail(2);crowd.spray=q=>{q.speed>4?fast++:slow++}
    for(let t=600;t<640;t+=.25)crowd.update(t,c.length*.75)
    assert.ok(fast>0);return slow
  }
  assert.ok(thrown(1)>20);assert.equal(thrown(0),0)
})
