import test from 'node:test'
import assert from 'node:assert/strict'
import {packInvite,readInvite} from '../src/friend-invite.js'
import {hostTransport,guestTransport,checkedRoom,friendVersion} from '../src/friend-wire.js'
import {protocol} from '../src/race-protocol.js'

const id='f'.repeat(24),sdp='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n',time=1700000000000
test('manual offer and reply round-trip within a text, expire, and have different types',()=>{
  for(const kind of ['offer','answer']){
    const t=packInvite(kind,id,time+30000,sdp),x=readInvite(t,kind,time)
    assert.equal(x.description.type,kind);assert.equal(x.description.sdp,sdp);assert.equal(x.id,id);assert.ok(t.length<1600)
    assert.throws(()=>readInvite(t,kind,time+30000),/expired/);assert.throws(()=>readInvite(t,kind==='answer'?'offer':'answer',time))
  }
})
test('an overlong, foreign, corrupted or media-bearing invite is refused before a connection',()=>{
  for(const s of ['abc','AW-I1.**','x'.repeat(4000),packInvite('offer',id,time+30000,'v=0\r\nm=audio 9 RTP/AVP 0\r\n')])assert.throws(()=>readInvite(s,'offer',time))
  assert.throws(()=>packInvite('offer',id,time,'x'.repeat(10000)))
})
const args={op:'create',protocol,course:{n:0,r:0,mode:'free',tuning:{}},alias:'River',gear:{board:false,look:{jacket:1,pants:0,helmet:2,goggles:0,pack:0,deck:0}}}
class Wire extends EventTarget{
  readyState='open';bufferedAmount=0;send(data){queueMicrotask(()=>{if(this.other.readyState==='open')this.other.dispatchEvent(new MessageEvent('message',{data}))})}
  close(){if(this.readyState==='closed')return;this.readyState='closed';this.dispatchEvent(new Event('close'));this.other.close()}
}
const pair=()=>{const a=new Wire(),b=new Wire();a.other=b;b.other=a;return [a,b]}
test('direct RPC shares the real host room, readiness, host start, wrong-name denial and clean guest departure',async()=>{
  const h=hostTransport(),a=await h.post('room',args),[aa,bb]=pair();h.acceptChannel(aa,'Snow')
  const g=guestTransport(bb),code=await g.hello
  assert.equal(code,a.code);const b=await g.post('room',{...args,op:'join',code,alias:'Snow'})
  assert.equal(b.host,false);assert.deepEqual(b.players.map(p=>p.alias).sort(),['River','Snow'])
  const next={protocol,code,ticket:b.ticket,seq:1,round:1}
  await assert.rejects(g.post('room',{...next,op:'start'}),{tag:'wait'})
  await g.post('room',{...next,op:'ready',ready:true})
  const started=await h.post('room',{...next,ticket:a.ticket,op:'start'});assert.ok(started.starts>Date.now())
  await g.post('room',{...next,op:'leave'});g.close();assert.equal(h.guestCount,0)
  const [cc,dd]=pair();h.acceptChannel(cc,'Real');const mismatch=guestTransport(dd);await mismatch.hello
  await assert.rejects(mismatch.post('room',{...args,op:'join',code,alias:'Another'}),{tag:'room'});h.close()
})
test('guest drops malformed or oversized input and cannot dispatch API paths or create rooms',async()=>{
  const h=hostTransport(),a=await h.post('room',args)
  for(const payload of ['{',' '.repeat(8200),JSON.stringify({v:1,id:1,p:{...args,code:a.code}})]){
    const [s,c]=pair();h.acceptChannel(s);const g=guestTransport(c);await g.hello;c.send(payload);await new Promise(r=>setTimeout(r,0));assert.equal(c.readyState,'closed')
  }
  const [s,c]=pair();h.acceptChannel(s);const g=guestTransport(c);await g.hello;await assert.rejects(g.post('resort',args));h.close()
})
test('host snapshots are whitelisted; names, gear, courses, result/pose bounds and host closure checked',async()=>{
  const h=hostTransport();const s=await h.post('room',args),code=s.code
  assert.equal(checkedRoom({...s,unexpected:'discard'},code).unexpected,undefined)
  for(const mut of [x=>x.course.n=300,x=>x.players[0].alias='<b>friend</b>',x=>x.course.tuning.pitch=10000,x=>x.players[0].gear.look.deck=99,x=>x.players[0].pose=[],x=>x.players[0].result={time:-1},x=>x.players.push(x.players[0]),x=>x.clock=null,x=>x.room=4]){
    const x=structuredClone(s);mut(x);if('room' in x)assert.equal(checkedRoom(x,code).room,undefined);else assert.throws(()=>checkedRoom(x,code))
  }
  const [a,b]=pair();h.acceptChannel(a);const g=guestTransport(b);await g.hello;h.close();await new Promise(r=>setTimeout(r,2));await assert.rejects(g.post('room',args),{tag:'room'})
})
test('guest rejects a host supplying a mismatched canonical course before accepting a session',async()=>{
  const core=hostTransport();const state=await core.post('room',args);const [server,client]=pair()
  const expected={...state,host:false,players:[...state.players,{...state.players[0],slot:'BBBBBBBB',alias:'Guest',host:false}],self:'BBBBBBBB'}
  server.addEventListener('message',e=>{const m=JSON.parse(e.data);server.send(JSON.stringify(m.hello?{v:1,hello:state.code,friendVersion}:{v:1,id:m.id,result:{...expected,course:{...expected.course,length:expected.course.length+1}}}))})
  const guest=guestTransport(client);await guest.hello
  await assert.rejects(guest.post('room',{...args,op:'join',code:state.code}),{tag:'room'});core.close()
})

test('a brief stall reports reconnecting: a late reply is discarded and a fresh pulse succeeds',async()=>{
  const h=hostTransport(),a=await h.post('room',args),[s,c]=pair();h.acceptChannel(s)
  const g=guestTransport(c,{replyMs:80}),code=await g.hello
  const b=await g.post('room',{...args,op:'join',code,alias:'Snow'})
  const pulse={protocol,code,ticket:b.ticket,round:1,seq:1,op:'pulse'}
  const next=s.send.bind(s);let late
  s.send=m=>{late=m}
  await assert.rejects(g.post('room',pulse),{tag:'retry'})
  assert.equal(c.readyState,'open');s.send=next;s.send(late)
  const again=await g.post('room',pulse);assert.equal(again.self,b.self)
  h.close()
})
