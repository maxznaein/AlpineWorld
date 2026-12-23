import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {propsOf} from '../src/scenery.js'
import {solidsOf} from '../src/signage.js'
import {colliders,contact,hard} from '../src/solids.js'
import {roamGates,createRoamGondola} from '../src/roam-gondola.js'
import {summitEgress} from '../src/gondola-egress.js'

test('Falcon Ridge summit release passes the actual end of the net before entering the piste',()=>{
  const c=makeCourse(0,1,{},'free')
  const old=roamGates(c)
  c.solids=colliders(c,propsOf(c),solidsOf(c))
  const {lower,upper,line}=roamGates(c),net=c.solids.filter(o=>o.kind==='net')
  const oldP=old.upper.piste,p=upper.piste
  assert.ok(net.some(o=>contact(o,oldP.x,oldP.d,2)),'reproduce the old park point by the net')
  assert.ok(upper.exit.length>=2,'not a shortcut through the red net')
  assert.ok(!net.some(o=>contact(o,p.x,p.d,2)),'new park has space')
  const trip=createRoamGondola(c,{lower,upper,line},{...lower.piste,yaw:0,speed:0},11)
  trip.startExit()
  const obs=c.solids.filter(o=>o.kind==='net'||hard(o.kind))
  for(let i=0;i<3600&&trip.phase!=='done';i++){
    const q=trip.upperAt(trip.arrival+i/120)
    if(trip.pose==='glide'){
      assert.ok(Number.isFinite(q.y))
      assert.ok(!obs.some(o=>contact(o,q.x,q.d,.48)), 'no intersections during automated snow glide')
    }
  }
  assert.equal(trip.phase,'done')
})

test('unobstructed exits keep their original piste point',()=>{
  const c=makeCourse(0,0,{},'free')
  const {upper}=roamGates(c)
  assert.deepEqual(summitEgress(c,upper.stairs.snow,upper.piste),[upper.piste])
})
