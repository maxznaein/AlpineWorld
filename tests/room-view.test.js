import test from 'node:test'
import assert from 'node:assert/strict'
import {peerPose,lobby} from '../src/network.js'
import {encodeState,decodeState} from '../src/race-protocol.js'
const course={length:500,heightAt:(x,d)=>12-.19*d}
const pose=(arrival,time,d,speed=9,jump=0)=>({...decodeState(encodeState({time,d,x:1,speed,jump})),arrival})
test('a paused or offline skier stops exactly on the last received patch of snow',()=>{
  const q=[pose(1000,5,22),pose(1270,5.25,24)]
  for(const ms of [1600,1900,3000,45000]){
    const r=peerPose(q,course,ms)
    assert.equal(r.d,24);assert.equal(r.y,course.heightAt(1,24));assert.equal(r.time,5.25)
  }
})
test('uneven frame rates interpolate continuously in arrival time, not wall seconds on the remote clock',()=>{
  const q=[pose(1000,4,10),pose(1265,4.05,11),pose(1530,4.75,19,12,.6)]
  let prev=0
  for(let ms=1000;ms<2100;ms+=8){
    const r=peerPose(q,course,ms)
    assert.ok(r.d>=prev&&r.d<=19);if(prev)assert.ok(r.d-prev<.25)
    assert.equal(r.y,course.heightAt(r.x,r.d)+r.jump);prev=r.d
  }
  assert.equal(peerPose(q,course,1265+265).d,11)
})
test('reconnection holds the last known spot until the short catch-up blend',()=>{
 const q=[pose(1000,1,9),pose(8000,4,35)]
 assert.equal(peerPose(q,course,6500).d,9)
 assert.ok(peerPose(q,course,8000).d>9&&peerPose(q,course,8000).d<35)
 assert.equal(peerPose(q,course,8300).d,35)
})
test('race room lift offered only after the local result is acknowledged',()=>{
 const me={slot:'a',active:true},room={course:{n:0,r:0,mode:'free',tuning:{}},self:'a',players:[me],starts:1}
 assert.doesNotMatch(lobby(room),/data-do="room-lift"/)
 me.result={time:30};assert.match(lobby(room),/data-do="room-lift"/)
 room.starts=0;assert.doesNotMatch(lobby(room),/data-do="room-lift"/)
})
