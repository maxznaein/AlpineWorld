import test from 'node:test'
import assert from 'node:assert/strict'
import {database} from '../workspace/local.js'
import {manageRoom} from '../workspace/rooms.js'
import {createPeerRoom} from '../src/peer-room.js'
import {encodeState,protocol,maxRiders} from '../src/race-protocol.js'

const gear={board:false,look:{jacket:1,pants:2,helmet:3,goggles:4,deck:0,pack:0}}
const course={n:0,r:0,mode:'free',tuning:{powder:40}}
const common={course,gear,protocol,alias:'Rider'}
function fixture(t,backend){
  let time=1000000
  const state=new Map(),db=backend==='sqlite'?database():null
  const peer=db?null:createPeerRoom({now:()=>time})
  t.after(()=>db?db.close():peer.close())
  const raw=(actor,body)=>db?manageRoom(db,{id:actor,label:'Rider'},body,time):peer.request(actor,'room',body)
  const post=async(actor,op,add={})=>{
    const previous=state.get(actor),s=await raw(actor,{...common,op,code:(previous||state.get('host'))?.code,
      round:previous?.round,ticket:previous?.ticket,seq:(previous?.seq??0)+1,...add})
    state.set(actor,s);return s
  }
  return {raw,post,state,peer,later:ms=>time+=ms}
}
for(const backend of ['sqlite','memory']){
  test(backend+' · same lifecycle, private seats, authenticated updates and finish rules',async t=>{
    const {raw,post,later}=fixture(t,backend)
    const h=await post('host','create')
    await assert.rejects(post('guest','join',{alias:'<bad>'}),{tag:'invalid'})
    const g=await post('guest','join',{alias:'Lena'})
    assert.equal(g.players.length,2)
    assert.ok(g.players.every(x=>!('user_id' in x)&&!('ticket' in x)))
    assert.notEqual(h.ticket,g.ticket)
    await assert.rejects(post('guest','pulse',{ticket:h.ticket}),{tag:'lost'})
    await assert.rejects(post('host','start'),{tag:'wait'})
    await post('guest','ready',{ready:true})
    await assert.rejects(post('guest','start'),{tag:'wait'})
    const start=await post('host','start')
    assert.equal(start.starts,1005350)
    await assert.rejects(post('late','join'),{tag:'locked'})
    const again=await post('guest','join',{alias:'Other'})
    assert.equal(again.self,g.self)
    assert.notEqual(again.ticket,g.ticket)
    assert.equal(again.players.find(p=>p.slot===again.self).alias,'Lena')
    await assert.rejects(post('guest','pulse',{ticket:g.ticket}),{tag:'lost'})
    const stale=await raw('guest',{protocol,op:'leave',code:g.code,ticket:g.ticket})
    assert.equal(stale.left,true)
    later(5400)
    const pose=encodeState({time:1,d:20,speed:12})
    await assert.rejects(post('guest','move',{pose:[1]}),{tag:'invalid'})
    await assert.rejects(post('guest','move',{pose,song:87}),{tag:'invalid'})
    await assert.rejects(post('guest','move',{pose,finish:{top:12,air:0}}),{tag:'finish'})
    const first=await post('guest','move',{pose,seq:4})
    assert.equal(first.seq,4)
    assert.deepEqual((await post('guest','move',{seq:3,pose:encodeState({d:10})})).players.find(v=>v.slot===g.self).pose,pose)
    // A peer can transmit only a pose. A field called save has no destination.
    const againHost=await post('host','pulse',{save:'unused'})
    assert.ok(!('save' in againHost)&&!('save' in againHost.players[0]))
    await assert.rejects(post('host','rematch'),{tag:'wait'})
    later(68000);await post('host','pulse')
    const finishPose=encodeState({time:65,d:h.course.length,index:h.course.gates,passes:h.course.gates,points:25})
    for(const id of ['guest','host'])await post(id,'move',{pose:finishPose,finish:{top:19,air:1.4}})
    const board=await post('host','pulse')
    assert.equal(board.players.filter(x=>x.result?.time===65).length,2)
    const reset=await post('host','rematch')
    assert.equal(reset.round,2)
    assert.ok(reset.players.every(x=>!x.result&&!x.pose))
  })
  test(backend+' · concurrent join and start do not overwrite seats',async t=>{
    const {post}=fixture(t,backend)
    await post('host','create')
    const joins=await Promise.allSettled(Array.from({length:maxRiders+1},(_,i)=>post('r'+i,'join')))
    assert.equal(joins.filter(v=>v.status==='fulfilled').length,maxRiders-1)
    assert.ok(joins.filter(v=>v.status==='rejected').every(v=>v.reason.tag==='locked'))
    const who=joins.flatMap((v,i)=>v.status==='fulfilled'?['r'+i]:[])
    await Promise.all(who.map(id=>post(id,'ready',{ready:true})))
    const [a,b]=await Promise.allSettled([post('host','start'),post('host','start')])
    assert.equal([a,b].filter(v=>v.status==='fulfilled').length,1)
    assert.deepEqual([a,b].find(v=>v.status==='rejected').reason.tag,'wait')
    assert.equal((await post('host','pulse')).players.length,maxRiders)
  })
  test(backend+' · old rooms expire, disconnected guest no longer blocks lobby',async t=>{
    const {post,later}=fixture(t,backend)
    await post('host','create');await post('old','join')
    later(181000);await post('host','pulse')
    const s=await post('new','join')
    assert.equal(s.players.length,2)
    later(3*60*60*1000)
    await assert.rejects(post('late','join'),{tag:'room'})
  })
}
test('memory backend is closed to remote creates, unrelated paths and oversized bursts',async t=>{
  const {peer,post,later}=fixture(t,'memory')
  await assert.rejects(post('guest','create'),{status:403})
  const s=await post('host','create')
  await assert.rejects(peer.request('guest','studio',{...common,op:'join',code:s.code}),{tag:'path'})
  await assert.rejects(peer.request('guest','room',{op:'join',alias:'x'.repeat(8192)}),{status:413})
  for(let n=0;n<22;n++)await post('host','pulse')
  assert.equal((await post('host','pulse')).code,s.code)
  await assert.rejects(post('host','pulse'),{tag:'rate'})
  later(1000);await post('guest','join');await post('host','leave')
  await assert.rejects(post('guest','pulse'),{tag:'room'})
})
test('workspace still elects a live racer after the original host leaves',async t=>{
  const {post}=fixture(t,'sqlite')
  await post('host','create');await post('guest','join');await post('host','leave')
  assert.equal((await post('guest','pulse')).host,true)
})
for(const backend of ['memory','sqlite'])test(backend+' · a sleeping host stays reserved only for a page-hosted room',async t=>{
  const {post,later}=fixture(t,backend)
  const host=await post('host','create')
  await post('guest','join');await post('other','join')
  later(30000)
  const pulse=await post('guest','pulse')
  assert.equal(pulse.players.some(p=>p.slot===host.self&&p.host&&!p.active),backend==='memory')
  assert.equal(pulse.host,backend==='sqlite') // unchanged workspace host election
  assert.equal(pulse.players.length,backend==='memory'?2:1) // unrelated sleeping racers stay hidden
  later(151000)
  const joined=await post('new','join')
  assert.equal(joined.players.some(p=>p.slot===host.self&&p.host&&!p.active),backend==='memory')
  if(backend==='memory')assert.equal((await post('host','pulse')).host,true)
})
