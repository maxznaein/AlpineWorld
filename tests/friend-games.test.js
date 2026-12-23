import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createPeerRoom} from '../src/peer-room.js'
import {encodeState,protocol} from '../src/race-protocol.js'
import {checkedRoom} from '../src/friend-wire.js'
import {createFriendGames,checkedGames} from '../src/friend-games.js'
import {gameLine,gamesLobby,signalTag,syncGames} from '../src/friend-games-ui.js'
const gear={board:false,look:{jacket:0,pants:0,helmet:0,goggles:0,deck:0,pack:0}}
async function pair(mode='free'){
  let t=86400000
  const server=createPeerRoom({now:()=>t}),old={}
  async function post(who,op,extra={}){
    const r=old[who]
    const reply=await server.request(who,'room',{op,protocol,code:old.host?.code,ticket:r?.ticket,seq:(r?.seq||0)+1,round:r?.round,...extra})
    return old[who]=reply
  }
  await post('host','create',{gear,alias:'Birch',course:{n:0,r:0,mode,tuning:{}}})
  await post('guest','join',{gear,alias:'Ash'})
  return {post,old,add:d=>{t+=d},launch:async()=>{await post('guest','ready',{ready:true});await post('host','start');t+=5350}}
}
const game=r=>r.games.game
test('only the host can start; tickets, round, Free ride and enums checked',async()=>{
  const f=await pair()
  for(const [who,over] of [['guest',{}],['host',{kind:'__proto__'}],['host',{round:88}],['guest',{ticket:f.old.host.ticket}]]){
    await assert.rejects(f.post(who,'gameStart',{kind:'track',...over}))
  }
  assert.equal(game(await f.post('host','pulse')),null)
  assert.equal(game(await f.post('host','gameStart',{kind:'track'})).phase,'ready')
  const g=await pair('race');await assert.rejects(g.post('host','gameStart',{kind:'line'}))
  await assert.rejects(g.post('guest','signal',{kind:'wave'}))
})
test('formation needs forward movement, lateral room, matching heading and fresh packets',async()=>{
  async function run({x=.1,yaw=0,drift=false,wait=false}){
    const f=await pair();await f.post('host','gameStart',{kind:'line'});await f.launch()
    let last
    for(let i=0;i<=10;i++){
      f.add(300);const d=drift?0:i*3
      for(const [who,l,h] of [['host',0,0],['guest',x,yaw]])last=await f.post(who,'move',{pose:encodeState({time:1+i*.3,d,x:l,speed:8,yaw:h})})
    }
    const earned=game(last).earned
    if(wait){f.add(4000);assert.equal(game(await f.post('host','pulse')).earned,earned)}
    return earned
  }
  assert.ok(await run({x:3,wait:true})>=2000)
  assert.equal(await run({x:.3}),0);assert.equal(await run({x:4,yaw:.9}),0);assert.equal(await run({x:3,drift:true}),0)
})
test('track follows the leader trail at the follower’s distance through turns, not current lateral location',async()=>{
  async function run(good){
    const f=await pair();await f.post('host','gameStart',{kind:'track'});await f.launch()
    let last
    for(let i=0;i<30;i++){
      f.add(300)
      const d=20+i*2,curve=d=>.6*d
      for(const [who,down,x] of [['host',d,curve(d)],['guest',d-10,curve(good?d-10:d)]]){
        last=await f.post(who,'move',{pose:encodeState({time:1+i*.3,d:down,x,speed:7})})
      }
    }
    f.add(22000);return game(await f.post('host','pulse'))
  }
  const good=await run(true);assert.equal(good.phase,'done');assert.ok(good.earned>=6000)
  assert.equal((await run(false)).earned,0)
})
test('a stationary pair earns no formation time, and the clock yields an explicit 30 s result',async()=>{
  const f=await pair();await f.launch()
  const start=game(await f.post('host','gameStart',{kind:'line'}));assert.equal(start.phase,'go')
  await assert.rejects(f.post('host','gameStart',{kind:'team'}))
  for(let i=0;i<32;i++){f.add(1000);await f.post('guest','pulse');await f.post('host','pulse')}
  assert.equal(game(f.old.host).earned,0);assert.match(gameLine(f.old.host),/complete · 0.0 of 30/)
})
test('team totals are from accepted finish results (not peer score); daily best survives local rematch, expires next UTC day',async()=>{
  const {apply}=createFriendGames();const f=await pair();const r=await f.post('host','pulse'),t=86400000
  const calc=(kind,reply,time,who={})=>apply({data:{kind:'team',round:reply.round,op:kind,total:1,...who},reply,now:time}).games.game
  function run(round,time,parts){
    const rr={...r,round};calc('gameStart',rr,time);const started={...rr,starts:time+10};calc('start',started,time)
    const completed={...started,players:r.players.map((p,i)=>({...p,result:{time:parts[i]}}))}
    return calc('pulse',completed,time+100)
  }
  const a=run(1,t,[65.2,61.7]);assert.equal(a.phase,'done');assert.equal(a.total,126900);assert.equal(a.best,126900)
  assert.equal(run(2,t+3000,[70,70]).best,126900);assert.equal(run(3,t+86400000,[70,70]).best,140000)
  assert.equal(run(4,t+86401000,[55,60]).best,115000)
})
test('signals are fixed, seat-derived, one per four seconds and six per minute; no free text or invented slot',async()=>{
  const f=await pair();await f.launch()
  for(const k of ['Joe says hi','__proto__',2])await assert.rejects(f.post('guest','signal',{kind:k}))
  const a=await f.post('guest','signal',{kind:'wave',slot:f.old.host.self,text:'not forwarded'});const sig=a.games.signals[0]
  assert.deepEqual(Object.keys(sig).sort(),['at','id','kind','slot']);assert.equal(sig.slot,a.self)
  assert.match(signalTag(a,a.self),/Wave/);await assert.rejects(f.post('guest','signal',{kind:'wait'}))
  for(let i=0;i<5;i++){f.add(4100);await f.post('guest','signal',{kind:'nice'})}
  f.add(4100);await assert.rejects(f.post('guest','signal',{kind:'way'}));assert.equal((await f.post('host','pulse')).games.signals.length,0)
  f.add(36000);await f.post('guest','signal',{kind:'way'})
})
test('new round clears temporary games/signals; finish results remain untouched',async()=>{
  const f=await pair();await f.launch();await f.post('host','gameStart',{kind:'team'})
  const r=await f.post('host','pulse');for(let i=0;i<8;i++){f.add(15000);await f.post('host','pulse');await f.post('guest','pulse')}
  for(const who of ['guest','host'])await f.post(who,'move',{pose:encodeState({time:120,d:r.course.length,speed:10,index:r.course.gates,passes:r.course.gates}),finish:{top:10,air:0}})
  const rr=await f.post('guest','pulse');assert.equal(game(rr).total,240000);assert.equal(rr.players[0].result.time,120)
  const next=await f.post('host','rematch');assert.deepEqual(next.games,{game:null,signals:[]})
})
test('wire replies copy only bounded values and independent arrays; malformed games rejected',async()=>{
  const f=await pair();let r=await f.post('host','gameStart',{kind:'line'});r=await f.post('guest','pulse')
  r.games.game.save={};let clean=checkedRoom(r,r.code);assert.equal(clean.games.game.save,undefined)
  clean.games.game.slots.length=0;assert.equal(r.games.game.slots.length,2)
  for(const over of [{earned:90000},{phase:'whatever'},{slots:[r.self,r.self]},{best:-1}]){
    assert.throws(()=>checkedGames({...r,games:{...r.games,game:{...r.games.game,...over}}},r))
  }
  assert.throws(()=>checkedGames({...r,games:{game:null,signals:[{id:0}]}},r))
})
test('workspace and solo have no mini-game controls; guest cannot choose; no repeating packet chirp',async()=>{
  const f=await pair();await f.launch();const r=await f.post('guest','signal',{kind:'wait'})
  assert.equal(gamesLobby(null),'');assert.equal(gamesLobby({room:r}),'')
  assert.doesNotMatch(gamesLobby({room:{...r,starts:0},transport:{}}),/crewgame:/)
  let notes=0;const line={},announce={},panel={querySelector:s=>s.includes('announce')?announce:s.includes('host')?null:line},root={querySelector:()=>panel}
  const s={room:r,transport:{}},sound={tone:()=>notes++};syncGames(s,root,sound);syncGames(s,root,sound)
  assert.equal(notes,1);assert.equal(announce.textContent,'You: Wait for me')
})
test('one host can change their mind and just ski; guest cannot cancel another game',async()=>{
  const f=await pair();await f.post('host','gameStart',{kind:'track'});await f.launch()
  await assert.rejects(f.post('guest','gameStart',{kind:'off'}))
  assert.equal(game(await f.post('host','gameStart',{kind:'off'})),null)
})
test('a rider leaving cannot manufacture a partial team best',async()=>{
  const f=await pair();await f.post('host','gameStart',{kind:'team'});await f.launch()
  await f.post('guest','leave')
  const g=game(await f.post('host','pulse'));assert.equal(g.phase,'done');assert.equal(g.reason,'left');assert.equal(g.best,0);assert.equal(g.total,0)
})
