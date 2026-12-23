import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {makeCourse} from '../src/trails.js'
import {gondolaLine,cabinAt,gauge} from '../src/gondola.js'
import {cabinGroup,GondolaLift} from '../src/gondola-view.js'
import {publicQueue,trafficCrossing} from '../src/station-traffic.js'

test('station queue sizes and outfits differ between the two Falcon Ridge terminals',()=>{
  const course=makeCourse(0,1,{},'free'),upper=publicQueue(course,0),lower=publicQueue(course,1)
  assert.notEqual(upper.head.style,lower.head.style)
  assert.notEqual(upper.still.length,lower.still.length)
  assert.deepEqual(publicQueue(course,0),upper)
  assert.notDeepEqual(publicQueue(makeCourse(1,0,{},'free'),0),upper)
  for(const q of [upper,lower])for(const p of q.still)assert.ok(p.u<-1.5&&p.l>4.6)
})

test('NPC transfer uses real open, creeping cabin beside the piste platform, clear of main entrance',()=>{
  const c=makeCourse(0,1,{},'free'),line=gondolaLine(c)
  for(const index of [0,1]){
    const head=publicQueue(c,index).head,mark=index===0?line.ride.to+4.0:line.ride.from-3.5
    let seen=[]
    for(let x=-2;x<=2;x+=.04){
      const tau=mark+x,st=cabinAt(line,tau),movement=trafficCrossing(line,index,tau,st,head)
      if(!movement)continue
      seen.push(movement)
      assert.equal(st.station,index)
      assert.equal(st.l,gauge/2)
      assert.ok(st.v<=.51&&st.doors>.98)
      assert.ok(movement.u<2.1&&movement.l<5.5&&movement.l>3.6)
      assert.ok(movement.h>=.052&&movement.h<=.16)
      if(movement.l<4.05)assert.ok(movement.duck>.82,'helmet ducks as it crosses the door line')
      assert.ok(Math.abs(movement.u-line.stations[index].dir*(st.s-line.stations[index].s))<2.15)
    }
    assert.ok(seen.length>=35)
    for(let i=1;i<seen.length;i++)assert.ok(index===0?seen[i].l>=seen[i-1].l:seen[i].l<=seen[i-1].l,'step toward/away from door, no reversal')
    assert.ok(seen.at(-1).complete)
  }
})

test('one character traverses each terminal in the existing lift batch, away from player stair, then stays settled',()=>{
  const c=makeCourse(0,1,{},'free'),lift=new GondolaLift(new Group(),c),line=lift.line
  assert.ok(lift.static.geometry.attributes.queueRig)
  for(const index of [0,1]){
    const st=line.stations[index],mark=index===0?line.ride.to+4.0:line.ride.from-3.5,d=line.at(st.s).d
    let lap=0
    while(lap<100&&!cabinGroup(line,mark+lap*line.cycle,0).count)lap++
    assert.ok(lap<100)
    const time=mark+lap*line.cycle
    for(let x=-.9;x<.7;x+=.04)lift.update(time+x,d)
    assert.ok(lift.queueComplete[index])
    lift.update(time+1,d);assert.equal(lift.queueMove[index].w,index===0?0:-1)
    lift.update(time+2,d+70)
    assert.ok(!lift.queueComplete[index])
  }
  for(const level of [0,1,2]){
    lift.setDetail(level)
    assert.equal(lift.root.children.filter(o=>o.isMesh&&o.visible).length,level===0?2:5)
  }
  lift.dispose()
})
