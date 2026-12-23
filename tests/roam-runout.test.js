import test from 'node:test'
import assert from 'node:assert/strict'
import {baseRunout,roamRide} from '../src/roam.js'
import {makeCourse} from '../src/trails.js'
import {step,spawn,still,tick} from '../src/physics.js'
import {hud,roamBase} from '../src/ui.js'

function onSnow(c,d,v,board=false){
  const r=spawn(c,board),x=c.center(d),h=c.heightAt(x,d)
  return Object.assign(r,{x,d,y:h,ground:h,time:24,yaw:c.direction(d),speed:v})
}
test('the same gantry finishes ordinary Free Ride, but only counts one crossing in Free Roam',()=>{
  const c=makeCourse(0,0,{},'free'),d=c.length-.5
  const regular=onSnow(c,d,8),roamer=onSnow(c,d,8),events=[],signals=[]
  const ride=roamRide(c,n=>signals.push(n))
  let crossings=0
  for(let i=0;i<360;i++){
    tick(regular,c,still(),step,true,n=>events.push(n))
    if(ride.step(roamer,still(),step,true))crossings++
  }
  assert.equal(regular.ended,true);assert.equal(events.filter(n=>n==='finish').length,1)
  assert.ok(regular.result>0);assert.equal(roamer.result,0)
  assert.equal(roamer.ended,false);assert.equal(ride.atBase,true)
  assert.equal(crossings,1);assert.equal(signals.includes('finish'),false)
  assert.ok(roamer.d>c.length+5)
})

test('skis and boards can park on either side of the gantry, stay still, and push away again',()=>{
  const c=makeCourse(0,0,{},'free')
  for(const assist of [true,false])for(const board of [true,false])for(const offset of [-20,14]){
    const rider=onSnow(c,c.length+offset,2.8,board),ride=roamRide(c)
    for(let i=0;i<330;i++)ride.step(rider,{...still(),brake:true},step,assist)
    assert.equal(rider.speed,0)
    const {x,d}=rider
    for(let i=0;i<200;i++)ride.step(rider,still(),step,assist)
    assert.equal(rider.x,x);assert.equal(rider.d,d)
    for(let i=0;i<240;i++)ride.step(rider,{...still(),tuck:true},step,assist)
    assert.ok(rider.d>d+.3);assert.equal(rider.ended,false)
  }
})

test('coasting through the base stays on the existing snow field and never ends the day',()=>{
  const c=makeCourse(0,0,{},'free'),ride=roamRide(c),r=onSnow(c,c.length+baseRunout-9,20)
  for(let i=0;i<1600;i++)ride.step(r,{...still(),tuck:true},step,true)
  assert.ok(r.d<=c.length+baseRunout);assert.ok(r.d>c.length+baseRunout-2)
  assert.equal(r.ended,false);assert.ok(Number.isFinite(r.y))
})
test('the roam HUD has no racing controls or clock; normal Free Ride keeps all of them',()=>{
  const c=makeCourse(0,0,{},'free'),v={clock:'08:40',label:'First chair'}
  const roam=hud(c,false,{},v),ordinary=hud(c,false,{})
  for(const raceBit of ['id="clock"','id="counter"','id="delta"','class="track-progress"']){
    assert.ok(!roam.includes(raceBit));assert.ok(ordinary.includes(raceBit))
  }
  assert.doesNotMatch(roam,/08:40|finish|medal|\bpts\b|result|score/i)
  assert.match(roam,/id="roam-base-control" hidden/)
  assert.match(roam,/data-hold="brake"/);assert.match(roam,/id="speed"/)
  const station=roamBase(c,{},v,['chair'])
  assert.match(station,/Keep skiing/);assert.doesNotMatch(station,/results|08:40|metrics|score/i)
})
