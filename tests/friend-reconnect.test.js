import test from 'node:test'
import assert from 'node:assert/strict'
import {hostTransport,guestTransport,friendVersion,reconnectMs} from '../src/friend-wire.js'
import {protocol} from '../src/race-protocol.js'

const args={op:'create',protocol,course:{n:0,r:0,mode:'free',tuning:{}},alias:'Pine',gear:{board:false,look:{jacket:1,pants:0,helmet:2,goggles:0,pack:0,deck:0}}}
class Ch extends EventTarget{
 readyState='open';bufferedAmount=0
 send(data){queueMicrotask(()=>{if(this.other.readyState==='open')this.other.dispatchEvent(new MessageEvent('message',{data}))})}
 close(){if(this.readyState==='closed')return;this.readyState='closed';this.dispatchEvent(new Event('close'));this.other.close()}
}
const pair=()=>{const a=new Ch(),b=new Ch();a.other=b;b.other=a;return [a,b]}
const message=ch=>new Promise(res=>ch.addEventListener('message',e=>res(JSON.parse(e.data)),{once:true}))
async function setup(t){
 let time=50000,drops=0
 const now=()=>time,h=hostTransport({now}),host=await h.post('room',args),code=host.code
 const link=(name='Spruce')=>{const [a,b]=pair();assert.ok(h.acceptChannel(a,name));return b}
 const first=link(),g=guestTransport(first,{now,onDrop:()=>{drops++}});assert.equal(await g.hello,code)
 const seat=await g.post('room',{...args,op:'join',code,alias:'Spruce'})
 const p={protocol,code,op:'pulse',round:1,seq:1,ticket:seat.ticket}
 t.after(()=>{g.close();h.close()})
 return {h,g,host,first,p,seat,link,code,advance:n=>time+=n,now,drops:()=>drops}
}
test('replacement direct channel reclaims the same slot, ticket, gear and ready state just before two minutes',async t=>{
 const {h,g,host,first,p,seat,link,advance,drops}=await setup(t)
 await g.post('room',{...p,op:'ready',ready:true})
 const race=await h.post('room',{...p,ticket:host.ticket,op:'start'})
 first.close();await Promise.resolve();assert.equal(drops(),1)
 await assert.rejects(g.post('room',p),{tag:'retry'})
 const proof=g.resumeProof
 assert.ok(/^[0-9a-v]{32}$/.test(proof));advance(reconnectMs-1)
 assert.equal(h.canResume(proof,'Birch'),false);assert.equal(h.canResume(proof,'Spruce'),true)
 const replacement=link();assert.equal(await g.resume(replacement),seat.code)
 assert.equal(g.reconnectUntil,0);assert.equal(h.canResume(proof,'Spruce'),false)
 const s=await g.post('room',p)
 assert.equal(s.self,seat.self);assert.equal(s.ticket,seat.ticket);assert.equal(s.starts,race.starts);assert.equal(s.round,race.round)
 const me=s.players.find(p=>p.slot===seat.self);assert.equal(me.ready,true);assert.deepEqual(me.gear,seat.players.find(p=>p.slot===seat.self).gear)
})
test('an ordinary named knock cannot reclaim a reserved seat; invalid proof does not consume the reservation',async t=>{
 const {g,h,first,p,seat,link,code}=await setup(t);first.close()
 const other=guestTransport(link());await other.hello
 await assert.rejects(other.post('room',{...args,op:'join',alias:'Spruce',code}),{tag:'locked'});other.close()
 const fresh=link();let resp=message(fresh);fresh.send(JSON.stringify({v:1,hello:true,returning:true,friendVersion}));await resp
 resp=message(fresh);fresh.send(JSON.stringify({v:1,reclaim:'x'.repeat(32)}));assert.equal((await resp).resumed,false);fresh.close()
 assert.ok(h.canResume(g.resumeProof,'Spruce'));await g.resume(link());assert.equal((await g.post('room',p)).self,seat.self)
})
test('expiry at exactly 120 seconds drops the reservation; deliberate leave does not reserve a seat',async t=>{
 const {g,h,first,link,advance,code,p,seat}=await setup(t);first.close()
 const saved=g.resumeProof;advance(reconnectMs);assert.equal(h.canResume(saved,'Spruce'),false)
 await assert.rejects(g.resume(link()),{tag:'room'});await assert.rejects(g.post('room',p),{tag:'room'})
 const next=guestTransport(link());await next.hello;const b=await next.post('room',{...args,op:'join',alias:'Spruce',code})
 assert.notEqual(b.self,seat.self)
 await next.post('room',{...p,op:'leave',ticket:b.ticket});next.close()
 const after=guestTransport(link());await after.hello
 const c=await after.post('room',{...args,op:'join',alias:'Spruce',code})
 assert.notEqual(c.self,b.self);after.close()
})
test('host closure is terminal, not a new reservation',async t=>{
 const {g,h,p,drops}=await setup(t);h.close();await new Promise(r=>setTimeout(r,3))
 await assert.rejects(g.post('room',p),{tag:'room'});assert.equal(g.resumeProof,'');assert.equal(drops(),0)
})
test('both directions of a friend-release mismatch receive an explicit update message',async t=>{
 let hostMessage=''
 const h=hostTransport({onVersionMismatch:s=>hostMessage=s}),s=await h.post('room',args),[a,b]=pair();t.after(()=>h.close());h.acceptChannel(a)
 let answer=message(b);b.send(JSON.stringify({v:1,hello:true}));assert.equal((await answer).hello,s.code)
 answer=message(b);b.send(JSON.stringify({v:1,id:1,p:{...args,op:'join',code:s.code}}))
 const denial=await answer;assert.equal(denial.tag,'upgrade');assert.match(denial.error,/update your game/i);assert.match(hostMessage,/update your game/i);b.close()
 const [older,newer]=pair();older.addEventListener('message',()=>older.send(JSON.stringify({v:1,hello:s.code})))
 const fresh=guestTransport(newer);await assert.rejects(fresh.hello,e=>e.tag==='upgrade'&&/update your game/i.test(e.message));fresh.close()
})
