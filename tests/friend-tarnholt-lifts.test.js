// Two independent local clients on an in-memory ordered channel. The ordinary
// invite handshake, room, checked replies, move, lift actions and reconnect
// path all run unchanged. The clock is advanced instead of sleeping 45s.
import test from 'node:test'
import assert from 'node:assert/strict'
import {hostTransport,guestTransport,checkedRoom} from '../src/friend-wire.js'
import {protocol,encodeState} from '../src/race-protocol.js'
import {liftStops,nearFriendLift,summitSeat} from '../src/friend-lift.js'
import {openCourse,tarnholt} from '../src/open-mountain.js'
import {contact,shape} from '../src/solids.js'

const course={open:'tarnholt',n:0,r:0,day:'',mode:'free'}
const ms={gondola:45000,crest:36000,larch:32000,drag:24000}
const gate={gondola:[46,14],chair:[22,7],button:[20,4]}
const looks={jacket:1,pants:0,helmet:0,goggles:0,deck:0,pack:0}
class Link extends EventTarget{
  readyState='open';bufferedAmount=0
  send(data){queueMicrotask(()=>{if(this.other.readyState==='open')this.other.dispatchEvent(new MessageEvent('message',{data}))})}
  close(){if(this.readyState==='closed')return;this.readyState='closed';this.dispatchEvent(new Event('close'));this.other.close()}
}
async function startPair(t){
  let at=100000
  const now=()=>at,host=hostTransport({now}),views={}
  const post=async(actor,op,extra={})=>{
    at+=100
    const self=views[actor],args={op,protocol,code:(self||views.host)?.code,ticket:self?.ticket,seq:(self?.seq||0)+1,round:self?.round,
      alias:actor,gear:{board:actor==='guest',look:looks},...extra}
    const raw=await (actor==='host'?host:guest).post('room',args)
    if(op==='leave')return raw
    return views[actor]=checkedRoom(raw,raw.code)
  }
  const rewire=()=>{const a=new Link,b=new Link;a.other=b;b.other=a;assert.ok(host.acceptChannel(a,'guest'));return b}
  await post('host','create',{course})
  const link=rewire(),guest=guestTransport(link,{now})
  t.after(()=>{guest.close();host.close()})
  assert.equal(await guest.hello,views.host.code)
  await post('guest','join');await post('guest','ready',{ready:true})
  at=(await post('host','start')).starts
  const move=(actor,id,changes={})=>{
    const {at:d,x}=liftStops(course)[id]
    return post(actor,'move',{pose:encodeState({time:at/1000,x,d,speed:0,jump:0,...changes})})
  }
  const board=(actor,id)=>post(actor,'liftBoard',{kind:id})
  return {post,move,board,advance:n=>at+=n,now,set:t=>at=t,link,rewire,guest,views}
}

test('station gates use each real line: strict radial/left reach; separate adjacent dismounts on local terrain',()=>{
  const c=openCourse(null,shape),catalog=liftStops(c)
  assert.deepEqual(Object.keys(catalog).sort(),Object.keys(ms).sort())
  for(const l of tarnholt.lifts){
    const s=catalog[l.id],[d,x]=l.board,[to,endX]=l.leave,[r,left]=gate[l.kind]
    assert.equal(s.name,l.name);assert.equal(s.kind,l.kind);assert.deepEqual([s.at,s.x],l.board)
    for(const [dx,dd,inside] of [[0,0,true],[r-.1,0,true],[-left+.01,0,true],[-left,0,false],[0,r,false],[r*.72,r*.72,false]])
      assert.equal(nearFriendLift([0,x+dx,d+dd],s),inside,l.name)
    assert.ok(!nearFriendLift(null,s))
    const seats=[0,1].map(i=>summitSeat(c,l.id,i))
    for(const e of seats){
      assert.equal(e.d,to);assert.equal(e.y,c.heightAt(e.x,to));c.follow({...e,time:1})
      assert.ok(c.solids.every(o=>Math.abs(e.x-o.x)>o.R+1||Math.abs(e.d-o.d)>o.R+1||!contact(o,e.x,e.d,.7)),
        l.name+' exit clear of buildings, trees, rocks and equipment')
    }
    assert.ok(Math.abs(seats[1].x-seats[0].x-.92)<1e-8);assert.equal((seats[0].x+seats[1].x)/2,endX)
  }
})

for(const id of Object.keys(ms))test(id+': two consenting profiles, one host clock, two exits and freshly skiable seats',async t=>{
  const s=await startPair(t)
  await s.move('host',id);await s.move('guest',id,{x:liftStops(course)[id].x+1})
  const a=(await s.board('host',id)).friendLift
  assert.deepEqual(a.seats,[s.views.host.self]);assert.equal(a.started,0)
  assert.deepEqual((await s.board('host',id)).friendLift,a)
  const b=(await s.board('guest',id)).friendLift
  assert.equal(b.kind,id);assert.equal(b.started,s.now()+900);assert.equal(b.until-b.started,ms[id])
  assert.deepEqual(b.seats,[s.views.host.self,s.views.guest.self]);assert.equal(b.terminal,false)
  assert.deepEqual((await s.post('host','pulse')).friendLift,b)
  assert.deepEqual(s.views.host.players.map(p=>p.gear.board).sort(),[false,true])
  assert.equal('ticket' in b,false);assert.equal('alias' in b,false)
  await assert.rejects(s.post('host','liftUnload',{rideId:b.id}),/upper station/)
  await assert.rejects(s.post('host','nextCourse',{course:{n:0,r:1,mode:'free'}}),/shared lift/)
  s.set(b.started+ms[id]/2)
  for(const who of ['host','guest'])assert.deepEqual((await s.post(who,'pulse')).friendLift,b)
  s.set(b.until)
  const h=await s.post('host','liftUnload',{rideId:b.id})
  assert.deepEqual(h.liftExit,{id:b.id,kind:id,seat:0});assert.equal(h.players.find(p=>p.slot===h.self).pose,null)
  assert.ok(h.players.find(p=>p.slot!==h.self).pose)
  const g=await s.post('guest','liftUnload',{rideId:b.id})
  assert.deepEqual(g.liftExit,{id:b.id,kind:id,seat:1});assert.equal(g.friendLift,null)
  const landing=liftStops(course)[id].exit
  await s.move('host',id,landing);await s.move('guest',id,{...landing,x:landing.x+1})
  const replay=await s.post('guest','liftUnload',{rideId:b.id})
  assert.deepEqual(replay.liftExit,g.liftExit)
  assert.equal(replay.players.find(p=>p.slot===replay.self).pose[2],landing.d)
  await assert.rejects(s.board('guest',id),/lower station/)
  await s.move('host',id);await s.move('guest',id)
  const next=(await s.board('guest',id)).friendLift
  assert.ok(next.id>b.id);assert.equal(next.started,0)
  assert.deepEqual((await s.board('host',id)).friendLift.seats,[s.views.guest.self,s.views.host.self])
})

test('same-route grounded slow approach on both devices, no remote runout shortcut; queue cancels if its owner moves away',async t=>{
  const s=await startPair(t)
  await assert.rejects(s.board('host','gondola'),/lower station/)
  await s.move('host','gondola',{x:-260})
  await assert.rejects(s.board('host','gondola'),/lower station/)
  for(const change of [{speed:5.51},{jump:.035}]){await s.move('host','crest',change);await assert.rejects(s.board('host','crest'),/lower station/)}
  await s.move('host','crest',{speed:5.5});const q=(await s.board('host','crest')).friendLift
  await s.move('guest','larch')
  await assert.rejects(s.board('guest','crest'),/lower station/)
  await assert.rejects(s.board('guest','larch'),/Another lift/)
  await assert.rejects(s.post('guest','liftCancel',{rideId:q.id}),/no longer open/)
  await assert.rejects(s.post('host','poleAccept',{key:1}),/Get off/)
  const away=await s.move('host','larch');assert.equal(away.friendLift,null)
  const q2=(await s.board('guest','larch')).friendLift
  assert.notEqual(q.id,q2.id);assert.equal(q2.started,0)
  assert.equal((await s.post('guest','liftCancel',{rideId:q2.id})).friendLift,null)
  await assert.rejects(s.board('host','chair'),/Invalid shared lift/)
})

test('guest returns on a replacement local channel mid-ride: same seat, departure, arrival and summit',async t=>{
  const s=await startPair(t)
  await s.move('guest','larch');await s.move('host','larch')
  await s.board('guest','larch');const r=await s.board('host','larch'),ride=r.friendLift
  const self=s.views.guest.self
  s.link.close();s.advance(10000)
  assert.deepEqual((await s.post('host','pulse')).friendLift,ride)
  assert.equal(await s.guest.resume(s.rewire()),r.code)
  const back=await s.post('guest','pulse')
  assert.equal(back.self,self);assert.deepEqual(back.friendLift,ride)
  s.set(ride.until)
  assert.equal((await s.post('guest','liftUnload',{rideId:ride.id})).liftExit.seat,0)
  assert.equal((await s.post('host','liftUnload',{rideId:ride.id})).liftExit.seat,1)
})

test('departed rider cannot hold the line; resumed local guest can start another ride without restarting Tarnholt',async t=>{
  const s=await startPair(t)
  await s.move('host','gondola');await s.move('guest','gondola')
  await s.board('host','gondola');const prior=(await s.board('guest','gondola')).friendLift
  s.link.close();s.advance(29000)
  assert.equal((await s.post('host','pulse')).friendLift,null)
  await s.guest.resume(s.rewire())
  assert.equal((await s.post('guest','pulse')).friendLift,null)
  await s.move('guest','drag');await s.move('host','drag');await s.board('guest','drag')
  const next=(await s.board('host','drag')).friendLift;assert.ok(next.id>prior.id)
  await s.post('guest','leave');assert.equal((await s.post('host','pulse')).friendLift,null)
  assert.equal((await s.post('host','nextCourse',{course})).round,2)
})

test('idle queue times out even with both clients connected; route/duration and no finish-teleport checked on receipt',async t=>{
  const s=await startPair(t)
  await s.move('host','crest');await s.move('guest','crest');const r=await s.board('host','crest'),q=r.friendLift
  for(let i=0;i<6;i++){s.advance(10000);await s.post('guest','pulse');await s.post('host','pulse')}
  assert.equal(s.views.host.friendLift,null)
  await s.board('host','crest');const g=await s.board('guest','crest'),ride=g.friendLift
  assert.notEqual(ride.id,q.id)
  for(const change of [{kind:'chair'},{kind:'larch'},{terminal:true},{until:ride.until+1}]){
    assert.throws(()=>checkedRoom({...g,friendLift:{...ride,...change}},g.code),/Invalid shared lift/)
  }
  assert.throws(()=>checkedRoom({...g,liftExit:{id:1,kind:'chair',seat:0}},g.code),/Invalid shared lift/)
})
