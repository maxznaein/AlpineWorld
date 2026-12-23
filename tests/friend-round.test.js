import test from 'node:test'
import assert from 'node:assert/strict'
import {createPeerRoom} from '../src/peer-room.js'
import {roomTransition} from '../src/room-rules.js'
import {catchups,catchupPoint,privateCourse,friendPiste,canChooseNext} from '../src/friend-round.js'
import {checkedRoom} from '../src/friend-wire.js'
import {mountains,makeCourse} from '../src/trails.js'
import {encodeState,protocol} from '../src/race-protocol.js'
import {lobby} from '../src/network.js'

const extra={n:mountains.length-1,r:6,mode:'free',day:'4-k7'}
const first={n:0,r:0,mode:'race',day:''},gear={board:false,look:{jacket:1,pants:0,helmet:0,goggles:1,deck:2,pack:3}}
function setup(t){
  let at=100000;const room=createPeerRoom({now:()=>at}),state={};t.after(()=>room.close())
  const post=async(id,op,fields={})=>{
    const before=state[id],p={protocol,code:(before||state.host)?.code,op,round:before?.round,seq:(before?.seq||0)+1,ticket:before?.ticket,gear,alias:id,course:first,...fields}
    const r=await room.request(id,'room',p);state[id]=r;return r
  }
  return {post,state,step:n=>at+=n}
}
test('private choice keeps the v58 friend catalogue without opening the shared workspace catalogue',()=>{
  assert.ok(friendPiste(extra.n,extra.r));assert.equal(privateCourse(extra).day,extra.day)
  const s=roomTransition(null,{id:'h',label:'H'},{op:'create',gear,course:first,protocol},123).state
  assert.throws(()=>roomTransition(null,{id:'h',label:'H'},{op:'create',gear,course:extra,protocol},123))
  assert.throws(()=>roomTransition(s,{id:'h',label:'H'},{op:'nextCourse',code:s.code,round:1,seq:1,ticket:s.people[0].ticket,course:extra,protocol},124))
  assert.ok(!('day' in JSON.parse(s.course)))
  for(const f of [{n:-1},{n:mountains.length},{r:999},{r:'1'},{mode:['free']},{day:'2-6'},{day:'x'},{day:2},{day:'99-0'}])assert.throws(()=>privateCourse({...extra,...f}))
})
test('host can reset to another mountain, piste, forecast and mode; guest and stale requests cannot; readiness/seats stay honest',async t=>{
  const {post,state}=setup(t),h=await post('host','create'),g=await post('guest','join')
  await post('guest','ready',{ready:true})
  await assert.rejects(post('guest','nextCourse',{course:extra}),{tag:'wait'})
  const next=await post('host','nextCourse',{course:extra})
  assert.equal(next.round,2);assert.equal(next.code,h.code);assert.equal(next.ticket,h.ticket);assert.deepEqual(next.course,privateCourse(extra))
  assert.ok(next.players.find(x=>x.host).ready);assert.ok(!next.players.find(x=>!x.host).ready)
  const fetched=await post('guest','pulse')
  assert.equal(fetched.self,g.self);assert.equal(fetched.ticket,g.ticket);assert.deepEqual(checkedRoom(fetched,g.code).course,next.course)
  assert.match(lobby(next,''),/Choose next run/);assert.ok(!lobby(fetched,'').includes('Choose next run'));assert.match(lobby(next,''),/Peak glow/)
  await assert.rejects(post('host','nextCourse',{round:1}),{tag:'wait'})
  await assert.rejects(post('host','start'),{tag:'wait'})
  await post('guest','ready',{ready:true});const run=await post('host','start');assert.equal(canChooseNext(run),false)
  await assert.rejects(post('host','nextCourse',{course:first}),{tag:'wait'})
})
test('finish then a new race keeps both seat IDs without a fresh join',async t=>{
  const {post,step}=setup(t),h=await post('host','create',{course:extra}),g=await post('guest','join')
  await post('guest','ready',{ready:true});await post('host','start');step(125000)
  const pose=encodeState({time:111,d:h.course.length,index:h.course.gates,passes:h.course.gates}),finish={top:23,air:0}
  await post('guest','move',{pose,finish});await post('host','move',{pose,finish})
  const next=await post('host','nextCourse',{course:{...first,day:'1-3'}})
  assert.equal(next.starts,0);assert.equal(next.round,2);assert.equal(next.course.mode,'race')
  await post('guest','pulse');await post('guest','ready',{ready:true});const go=await post('host','start')
  assert.deepEqual(go.players.map(p=>p.slot).sort(),[h.self,g.self].sort());assert.ok(go.players.every(p=>!p.result&&!p.pose))
})
test('go to friend selects only a live rider at least 35 m ahead in current Free Ride; no guest coords accepted',async t=>{
  const {post,step}=setup(t),h=await post('host','create',{course:extra}),g=await post('guest','join')
  await post('guest','ready',{ready:true});await post('host','start')
  await assert.rejects(post('guest','regroup',{slot:h.self}),{tag:'wait'});step(6000)
  await post('host','move',{pose:encodeState({time:1,d:201,x:4,speed:11})})
  await post('guest','move',{pose:encodeState({time:1,d:161})})
  const yes=await post('guest','regroup',{slot:h.self,d:9000,pose:[]});assert.equal(yes.regroup,h.self);assert.equal(checkedRoom(yes,yes.code).regroup,h.self)
  await assert.rejects(post('host','regroup',{slot:g.self}),{tag:'wait'})
  await assert.rejects(post('guest','regroup',{slot:g.self}),{tag:'wait'})
  await assert.rejects(post('guest','regroup',{slot:h.self,round:111}),{tag:'wait'})
  assert.throws(()=>checkedRoom({...yes,regroup:g.self},yes.code))
  const c=makeCourse(extra.n,extra.r),point=catchupPoint(c,encodeState({d:201,x:900}))
  assert.equal(point.d,199);assert.ok(Math.abs(point.x-c.center(199))<=c.half(199)-1);assert.equal(point.y,c.heightAt(point.x,point.d))
  assert.deepEqual(catchups(yes,170),[])
  step(30000);await assert.rejects(post('guest','regroup',{slot:h.self}),{tag:'wait'})
})
test('no regroup in a race even when both are active and sufficiently far apart',async t=>{
  const {post,step}=setup(t),h=await post('host','create');await post('guest','join');await post('guest','ready',{ready:true});await post('host','start');step(6000)
  await post('host','move',{pose:encodeState({d:241,time:3})});const g=await post('guest','move',{pose:encodeState({d:0,time:3})})
  assert.deepEqual(catchups(g,0),[]);await assert.rejects(post('guest','regroup',{slot:h.self}),{tag:'wait'})
  assert.throws(()=>checkedRoom({...g,regroup:h.self},g.code))
})
test('a still-present private host can ski past the original lifetime; an abandoned room still expires',async t=>{
  const {post,step}=setup(t),h=await post('host','create')
  for(let i=0;i<4;i++){step(60*60*1000);assert.equal((await post('host','pulse')).code,h.code)}
  const g=await post('other','join');assert.equal(g.code,h.code)
  step(3*60*60*1000);await assert.rejects(post('late','join'),{tag:'room'})
})
