import test from 'node:test'
import assert from 'node:assert/strict'
import {liftFeature,releaseLiftSeat,liftStops,nearFriendLift,summitSeat} from '../src/friend-lift.js'
import {makeCourse} from '../src/trails.js'
const host='HHHHHHHH',guest='GGGGGGGG',other='MMMMMMMM'
const start=1000000
function sim(mode='free'){
 const c=makeCourse(0,1,{},mode),st=liftStops(c),pose=(k)=>[1,st[k].x,st[k].at]
 const row=(slot,i)=>({slot,active:true,pose:pose('chair'),result:null,host:!i})
 const reply={round:1,code:'ABC234',starts:start,clock:start,self:host,course:{n:0,r:1,mode,tuning:{}},players:[host,guest,other].map(row)}
 const reduce=liftFeature.create()
 return {c,st,pose,reply,go(self,op,arg={},ms=50){reply.self=self;reply.clock=start+ms;return reduce({data:{op,...arg},reply,now:reply.clock})}}
}
test('real piste side stations: no acceptance across the valley or more than 26m downhill; upper exits on groomed snow',()=>{
 const {c,st}=sim()
 for(const k of ['gondola','chair']){
   const p=st[k];assert.ok(nearFriendLift([0,p.x,p.at],p));assert.ok(!nearFriendLift([0,p.x+12,p.at],p));assert.ok(!nearFriendLift([0,p.x,p.at-27],p))
   for(const i of [0,1]){const e=summitSeat(c,k,i);assert.ok(e.d<p.at&&Math.abs(e.x-c.center(e.d))<c.half(e.d));assert.equal(e.y,c.heightAt(e.x,e.d))}
 }
})
test('two authenticated individual consents, deterministic adjacent seats, client cannot specify seat or timestamps',()=>{
 const a=sim(),one=a.go(host,'liftBoard',{kind:'chair',slot:guest,started:2})
 assert.deepEqual(one.friendLift.seats,[host]);assert.equal(one.friendLift.started,0)
 assert.equal(a.go(host,'liftBoard',{kind:'chair'}).friendLift.seats.length,1)
 const two=a.go(guest,'liftBoard',{kind:'chair'},2000),l=two.friendLift
 assert.deepEqual(l.seats,[host,guest]);assert.equal(l.started,start+2900);assert.equal(l.until,l.started+22000)
 assert.throws(()=>a.go(other,'liftBoard',{kind:'chair'}),/boarding/)
 assert.throws(()=>a.go(host,'gameStart',{},2500),/Get off/)
 assert.throws(()=>a.go(host,'liftUnload',{rideId:l.id},23999),/not reached/)
 assert.throws(()=>a.go(other,'liftUnload',{rideId:l.id},25500),/not reached/)
 let hm=a.go(host,'liftUnload',{rideId:l.id},25500)
 assert.equal(hm.liftExit.seat,0);assert.ok(hm.liftJustUnloaded)
 const reply={...a.reply,self:host,...hm},state={people:[{slot:host,pose:'a',result:'b'},{slot:guest,pose:'c',result:'d'}]}
 releaseLiftSeat({reply,state});assert.deepEqual(state.people.map(p=>p.result),[null,'d']);assert.ok(!('liftJustUnloaded' in reply))
 const gm=a.go(guest,'liftUnload',{rideId:l.id},25800);assert.equal(gm.liftExit.seat,1);assert.equal(gm.friendLift,null)
 hm=a.go(host,'liftUnload',{rideId:l.id},25900);assert.equal(hm.liftExit.id,l.id);assert.ok(!hm.liftJustUnloaded)
})
test('op invalid/wrong lobby or race, station, reserved IDs and wrong round all fail closed; no reserve by alias',()=>{
 const a=sim();assert.throws(()=>a.go(host,'liftBoard',{kind:'drag'}))
 a.reply.players[0].pose=[0,115,0];assert.throws(()=>a.go(host,'liftBoard',{kind:'chair'}),/station/)
 const race=sim('race');assert.throws(()=>race.go(host,'liftBoard',{kind:'chair'}),/only available/)
 a.reply.starts=0;assert.throws(()=>a.go(host,'liftBoard',{kind:'chair'}),/only available/);a.reply.starts=start
 a.reply.players[0].pose=a.pose('chair')
 let l=a.go(host,'liftBoard',{kind:'chair'}).friendLift
 assert.throws(()=>a.go(guest,'liftCancel',{rideId:l.id}),/no longer/)
 assert.equal(a.go(host,'liftCancel',{rideId:l.id}).friendLift,null)
 l=a.go(host,'liftBoard',{kind:'chair'}).friendLift
 assert.equal(a.go(guest,'pulse',{},65001).friendLift,null)
 l=a.go(host,'liftBoard',{kind:'chair'},66000).friendLift
 a.reply.round++;assert.equal(a.go(host,'pulse',{},66100).friendLift,null)
})
test('gondola uses lower platform or finish transfer but never mixes the two; departure disappears after last exit',()=>{
 const a=sim();a.reply.players[0].result={time:50};const l=a.go(host,'liftBoard',{kind:'gondola'}).friendLift
 assert.ok(l.terminal);assert.throws(()=>a.go(guest,'liftBoard',{kind:'gondola'}),/same station/)
 a.reply.players[1].result={time:52};const d=a.go(guest,'liftBoard',{kind:'gondola'}).friendLift;assert.equal(d.until-d.started,30000)
})
test('guests check fields against room, clock, enum and roster; arbitrary pose/HTML is not reflected',()=>{
 const a=sim();a.go(host,'liftBoard',{kind:'chair'});const l=a.go(guest,'liftBoard',{kind:'chair'}).friendLift,r=a.reply
 assert.deepEqual(liftFeature.check({friendLift:{...l,html:'bad'}},r).friendLift,l)
 for(const extra of [{seats:[host,host]},{kind:'<img>'},{round:3},{until:1},{started:9e9},{id:-1},{seats:[host,'ALIEN']}])assert.throws(()=>liftFeature.check({friendLift:{...l,...extra}},r))
 assert.throws(()=>liftFeature.check({liftExit:{kind:'chair',id:1,seat:8}},r))
 assert.deepEqual(liftFeature.check({},r),{friendLift:null})
})
test('a booking protects the completed run from rematch until both have stepped off, and another seat cannot start games mid-lift',()=>{
 const a=sim();a.go(host,'liftBoard',{kind:'chair'});const l=a.go(guest,'liftBoard',{kind:'chair'}).friendLift
 assert.throws(()=>a.go(other,'gameStart',{},550),/Get off/)
 assert.throws(()=>a.go(host,'rematch',{},550),/Wait for the shared lift/)
 assert.equal(a.go(host,'pulse',{},650).friendLift.id,l.id)
})
test('real private room: authenticated finish transfer reopens each seat, rejects foreign ticket and an old round, preserves host & code',async()=>{
 const {createPeerRoom}=await import('../src/peer-room.js'),{protocol,encodeState}=await import('../src/race-protocol.js')
 const {checkedRoom}=await import('../src/friend-wire.js')
 let now=200000;const room=createPeerRoom({now:()=>now}),selves={}
 const course={mode:'free',n:0,r:1,day:'',tuning:{}},gear={board:false,look:{jacket:1,pants:0,helmet:0,goggles:0,deck:2,pack:0}}
 async function send(who,op,extra={}){
   const self=selves[who],code=(self||selves.host)?.code
   const raw=await room.request(who,'room',{protocol,op,code,round:self?.round,ticket:self?.ticket,seq:(self?.seq||0)+1,alias:who,course,gear,...extra})
   const r=checkedRoom(raw,raw.code);selves[who]=r;return r
 }
 await send('host','create');await send('guest','join');await send('guest','ready',{ready:true});const start=await send('host','start')
 now=start.starts+100000;await send('guest','pulse')
 for(const who of ['host','guest']){
   const pose=encodeState({time:95,d:start.course.length,x:0,y:0,index:start.course.gates,passes:start.course.gates})
   await send(who,'move',{pose,finish:{top:20,air:0}})
 }
 await send('host','liftBoard',{kind:'gondola'})
 await assert.rejects(send('guest','liftBoard',{kind:'gondola',ticket:selves.host.ticket}),{tag:'lost'})
 await assert.rejects(send('guest','liftBoard',{kind:'gondola',round:0}),{tag:'wait'})
 const r=await send('guest','liftBoard',{kind:'gondola'});assert.equal(r.friendLift.seats.length,2)
 now=r.friendLift.until;const a=await send('host','liftUnload',{rideId:r.friendLift.id});assert.equal(a.players.find(p=>p.slot===a.self).result,null)
 assert.ok(a.players.find(p=>p.slot!==a.self).result);const b=await send('guest','liftUnload',{rideId:r.friendLift.id});assert.ok(b.players.every(p=>!p.result))
 assert.equal(b.round,start.round);assert.equal(b.code,start.code)
 const p=encodeState({time:130,x:1,d:72,y:0});const ski=await send('guest','move',{pose:p})
 assert.deepEqual(ski.players.find(x=>x.slot===ski.self).pose,p);room.close()
})
