import test from 'node:test'
import assert from 'node:assert/strict'
import {database} from '../workspace/local.js'
import {manageResort,isResort} from '../workspace/resorts.js'
import {api} from '../workspace/api.js'
import {protocol,validCode,activeMs,decodeState} from '../src/race-protocol.js'
import {spawn} from '../src/physics.js'
import {pilotRoom} from './resort-pilot.js'
import {startWork,resumeWork} from '../src/work.js'
import {checkpoint} from '../src/resort.js'
import {projects,duties,resortLifetime,weathers} from '../src/resort.js'

function run(t){
  const db=database()
  t.after(()=>db.close())
  let now=Date.now()
  const actor=i=>({id:'private-member-'+i,label:'Player '+i,member:true})
  const gear=i=>({board:!!(i%2),look:{jacket:i%6,pants:1,deck:0,goggles:1,pack:0,helmet:1}})
  const state=[]
  const raw=(i,op,s=state[i]||state[0]||{},data={})=>
    manageResort(db,actor(i),{op,protocol,code:s.code,ticket:s.ticket,seq:s.seq+1,round:s.round,
      gear:gear(i),...data},now)
  async function send(i,op,data={}){
    const result=await raw(i,op,undefined,data)
    if(result.ticket)state[i]=result
    return result
  }
  const me=i=>state[i].players.find(p=>p.slot===state[i].self)
  const team=async(n=2)=>{
    await send(0,'create',{course:{n:0,r:0,mode:'race',tuning:{powder:24}}})
    await Promise.all(Array.from({length:n-1},(_,i)=>send(i+1,'join')))
    await send(0,'pulse')
  }
  const group=(n,op,data)=>Promise.all(Array.from({length:n},(_,i)=>send(i,op,data)))
  const launch=async(n=2)=>{
    await group(n,'ready',{ready:true})
    await send(0,'start')
    await group(n,'pulse')
    now=state[0].starts+1
  }
  async function ski(n){
    const descents=state.slice(0,n).map(s=>pilotRoom(s))
    const last=Math.ceil(Math.max(...descents.map(d=>d.skier.time))*1000)
    for(let ms=0;ms<last;ms+=18000){
      now+=Math.min(18000,last-ms)
      await group(n,'pulse')
    }
    await Promise.all(descents.map((d,i)=>send(i,'move',d.last)))
    await group(n,'pulse')
    return descents
  }
  return {db,actor,gear,state,raw,send,team,me,group,launch,ski,clock:()=>now,advance:ms=>{now+=ms}}
}

test('One code box resolves both room types. No member identifiers or other tickets leave the server.',async t=>{
  const f=run(t)
  await f.team(1)
  const a=f.state[0]
  assert.ok(validCode(a.code)&&await isResort(f.db,a.code))
  assert.ok(a.resort&&a.course.mode==='free'&&a.course.tuning.powder===24)
  const origin='https://alpine.test'
  const request=()=>new Request(origin+'/api/room',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({op:'join',code:a.code,gear:f.gear(1),protocol})})
  assert.equal((await api(request(),f.db,()=>null)).status,403)
  const joined=await (await api(request(),f.db,()=>f.actor(1))).json()
  assert.ok(joined.resort)
  assert.ok(!JSON.stringify(joined).includes('private-member-'))
  assert.ok(!JSON.stringify(joined).includes(a.ticket))
  assert.equal(joined.players[1].gear.board,true)
  await assert.rejects(f.raw(1,'pulse',a),{tag:'lost'})
  await assert.rejects(f.raw(1,'join',a,{alias:'<x>'}),{status:400})
  await assert.rejects(f.raw(1,'history',a,{after:0}),{tag:'lost'})
})
test('Six simultaneous members have distinct jobs, a common clock and a role-aware late entry',async t=>{
  const f=run(t)
  await f.team(5)
  assert.equal(new Set(f.state[0].players.map(m=>m.role)).size,5)
  await assert.rejects(f.send(0,'start'),{tag:'wait'})
  await assert.rejects(f.send(1,'role',{role:'rescue'}),{tag:'taken'})
  await assert.rejects(f.send(1,'role',{role:'unavailable'}),{status:400})
  await f.launch(5)
  assert.ok(f.state.every(s=>s.starts===f.state[0].starts))
  const late=await f.send(5,'join')
  assert.ok(late.waiting)
  assert.equal(new Set(late.players.map(m=>m.role)).size,6)
  assert.deepEqual(new Set(late.players.map(m=>m.role)),new Set(duties))
  await assert.rejects(f.send(6,'join'),{tag:'locked'})
  const drop=await f.send(5,'drop')
  assert.ok(!drop.waiting&&drop.starts===f.clock()+4000)
  await f.send(4,'say',{line:2})
  const msg=await f.send(1,'pulse')
  assert.equal(msg.players.find(p=>p.slot===f.state[4].self).radio.line,2)
  await assert.rejects(f.send(4,'say',{line:2}),{tag:'slow'})
  await assert.rejects(f.send(4,'say',{line:18}),{status:400})
  f.advance(7800)
  assert.ok((await f.send(1,'pulse')).players.every(p=>!p.radio))
})
test('A mid-shift connection restores the sled and the original rider. Only one finish can pay.',async t=>{
  const f=run(t)
  await f.team()
  await f.launch()
  const a=f.state[0],data=pilotRoom(a,true)
  const packet=data.packets.find(p=>p.work.phase==='carry'&&p.pose[2]>a.course.length*.6)
  assert.ok(packet)
  await assert.rejects(f.send(0,'move',{...packet,finish:true}),{tag:'finish'})
  await assert.rejects(f.send(0,'move',{...packet,work:{...packet.work,hits:-1}}),{status:400})
  await assert.rejects(f.send(0,'move',{...packet,work:{...packet.work,cover:50}}),{status:400})
  await assert.rejects(f.send(0,'move',{...packet,work:{...packet.work,path:'L'}}),{status:400})
  f.advance(19600)
  await f.send(0,'move',packet)
  const before=f.state[0]
  const rejoined=await f.send(0,'join',{gear:f.gear(1)})
  assert.equal(f.me(0).gear.board,false)
  assert.notEqual(before.ticket,rejoined.ticket)
  await assert.rejects(f.raw(0,'pulse',before),{tag:'lost'})
  assert.deepEqual(await f.raw(0,'leave',before),{left:true})
  assert.equal((await f.raw(0,'pulse',rejoined)).self,rejoined.self)
  assert.deepEqual(f.me(0).work,packet.work)
  const r=Object.assign(spawn(data.c),decodeState(f.me(0).pose))
  const j=startWork('rescue',data.c,r,a.resort.seed)
  resumeWork(j,packet.work)
  assert.deepEqual(checkpoint(j),packet.work)
  assert.ok(j.loaded)
  f.advance(200000)
  const final={...data.last,credits:900000,stars:500}
  const [one,two]=await Promise.all([f.raw(0,'move',rejoined,final),f.raw(0,'move',rejoined,final)])
  assert.equal(one.resort.credits,two.resort.credits)
  assert.equal(one.resort.counts.rescue,1)
  assert.ok(one.resort.credits<=55&&one.resort.credits>=35)
  const history=await f.raw(0,'history',rejoined,{after:0})
  assert.equal(history.events.filter(e=>e.type==='duty_finished').length,1)
  assert.equal(history.through,one.resort.eventId)
  assert.deepEqual(history.events.map(e=>e.id),history.events.map((_,i)=>i+1))
  assert.ok(!JSON.stringify(history).includes(rejoined.ticket))
})
test('Two shifts, three different duties, one piste opening and an approved facility survive an empty lodge',async t=>{
  const f=run(t)
  await f.team()
  await assert.rejects(f.send(0,'vote',{project:'snow'}),{tag:'funds'})
  await f.launch()
  const descents=await f.ski(2)
  assert.ok(descents.every(d=>d.score.success))
  let v=f.state[0].resort
  assert.equal(v.today.length,2)
  assert.equal(v.opened,0)
  await assert.rejects(f.send(1,'rematch'),{tag:'wait'})
  const old=f.state[0]
  await f.send(0,'rematch')
  await f.group(2,'pulse')
  assert.equal(f.state[1].round,2)
  assert.equal(f.state[0].resort.day,1)
  assert.equal((await f.raw(0,'move',old,descents[0].last)).resort.credits,v.credits)
  assert.ok(f.state[0].players.every(p=>!p.result&&!p.pose))
  await f.send(0,'role',{role:'school'})
  await f.send(1,'role',{role:'supplies'})
  await f.launch()
  await f.ski(2)
  v=f.state[0].resort
  assert.equal(v.opened,1)
  assert.equal(v.today.length,4)
  assert.equal(v.recent.filter(e=>e.type==='piste_opened').length,1)
  await f.send(0,'rematch')
  await f.group(2,'pulse')
  assert.equal(f.state[0].resort.day,2)
  assert.equal(f.state[1].course.r,1)
  const one=await f.send(1,'vote',{project:'snow'})
  assert.equal(one.resort.built.length,0)
  const beforeVote=f.state[0]
  await f.send(0,'vote',{project:'snow'})
  await assert.rejects(f.raw(0,'vote',beforeVote,{project:'snow'}),{tag:'built'})
  const saved=await f.send(1,'pulse')
  assert.deepEqual(saved.resort.built,['snow'])
  assert.equal(saved.course.tuning.powder,34+weathers[saved.resort.weather.now].powder)
  assert.equal(saved.resort.credits,v.credits-projects.snow.cost)
  const log=await f.send(0,'history',{after:0})
  assert.equal(log.events.filter(e=>e.type==='piste_opened').length,1)
  assert.equal(log.events.filter(e=>e.type==='improvement_built').length,1)
  assert.deepEqual((await f.send(0,'history',{after:log.through})).events,[])
  await f.send(1,'leave')
  await f.send(0,'leave')
  f.advance(7*86400000)
  const visitor=await f.send(2,'join')
  assert.ok(visitor.host)
  assert.equal(visitor.resort.credits,saved.resort.credits)
  assert.deepEqual(visitor.resort.built,saved.resort.built)
  assert.equal(visitor.course.r,1)
  f.advance(resortLifetime+5000)
  await assert.rejects(f.send(2,'pulse'),{tag:'room'})
})
test('A crew can retire from a shift and transfer host authority without free credit',async t=>{
  const f=run(t)
  await f.team(3)
  await f.launch(3)
  await f.send(0,'abandon')
  assert.equal(f.me(0).result.credits,0)
  await assert.rejects(f.send(0,'rematch'),{tag:'wait'})
  await f.send(1,'abandon')
  f.advance(activeMs+10)
  const s=await f.send(1,'pulse')
  assert.equal(s.host,true)
  await f.send(1,'rematch')
  assert.equal(f.state[1].resort.credits,0)
  await f.send(1,'leave')
  const a=await f.send(0,'pulse')
  assert.ok(a.host)
  assert.ok(!a.starts)
})

test('All six jobs can settle in parallel, contributing one opening and charging a majority vote once',async t=>{
  const f=run(t)
  await f.team(6)
  await f.launch(6)
  const data=await f.ski(6)
  assert.ok(data.every(x=>x.score.success),JSON.stringify(data.map(x=>x.score)))
  const first=f.state[0].resort
  assert.equal(first.credits,60+data.reduce((sum,d)=>sum+d.score.credits,0))
  assert.equal(first.opened,1)
  assert.deepEqual(new Set(first.today),new Set(duties))
  assert.deepEqual(Object.values(first.counts),[1,1,1,1,1,1])
  assert.equal(new Set(f.state.map(x=>x.resort.credits)).size,1)
  await f.send(0,'rematch')
  await f.group(6,'pulse')
  const vote=i=>f.send(i,'vote',{project:'patrol'})
  // Three of six without the lead is not enough. The lead breaks the tie.
  await Promise.all([1,2,3].map(vote))
  assert.equal((await f.send(0,'pulse')).resort.credits,first.credits)
  await f.send(1,'vote',{project:null})
  assert.equal((await f.send(0,'vote',{project:'patrol'})).resort.built.length,1)
  const result=await Promise.allSettled([1,4,5].map(vote))
  assert.ok(result.every(r=>r.status==='rejected'&&r.reason.tag==='built'))
  await f.group(6,'pulse')
  for(const room of f.state){
    assert.deepEqual(room.resort.built,['patrol'])
    assert.equal(room.resort.credits,first.credits-projects.patrol.cost)
    assert.ok(room.players.every(m=>!m.vote))
  }
  const history=await f.send(2,'history',{after:0})
  assert.equal(history.events.filter(e=>e.type==='piste_opened').length,1)
  assert.equal(history.events.filter(e=>e.type==='duty_finished').length,6)
  assert.equal(history.events.filter(e=>e.type==='improvement_built').length,1)
})
test('Only one rider can claim a contested job. A stale ready action cannot advance the next shift.',async t=>{
  const f=run(t)
  await f.team(3)
  const picks=await Promise.allSettled([0,1,2].map(i=>f.send(i,'role',{role:'survey'})))
  assert.equal(picks.filter(r=>r.status==='fulfilled').length,1)
  assert.ok(picks.filter(r=>r.status==='rejected').every(r=>r.reason.tag==='taken'))
  await f.launch(3)
  assert.equal(f.state[0].players.filter(m=>m.role==='survey').length,1)
  await f.group(3,'abandon')
  const old=f.state[1]
  await f.send(0,'rematch')
  const reply=await f.raw(1,'ready',old,{ready:true})
  assert.equal(reply.round,2)
  assert.equal(reply.players.find(m=>m.slot===reply.self).ready,false)
  assert.equal(reply.resort.credits,0)
  // Between shifts the lodge always has something to say, and no question yet.
  assert.ok(reply.resort.brief.title&&reply.resort.brief.text&&!reply.resort.brief.choices.length)
  await assert.rejects(f.send(0,'choice',{choice:'anything',revision:reply.resort.eventId}),{tag:'conflict'})
})
test('A team can share an ordered anonymous playtest record spanning multiple pages with a story writer',async t=>{
  const {teamLog}=await import('../src/resort-log.js')
  const f=run(t)
  await f.team(1)
  for(let i=0;i<14;i++){
    await f.send(0,'start')
    await f.send(0,'abandon')
    await f.send(0,'rematch')
  }
  const first=await f.send(0,'history',{after:0})
  assert.equal(first.events.length,50)
  const rest=await f.send(0,'history',{after:50})
  assert.equal(rest.events[0].id,51)
  const events=[...first.events,...rest.events]
  const s=f.state[0]
  const report=teamLog(s,events)
  assert.equal(report.through,s.resort.eventId)
  assert.ok(report.through>=57)
  assert.deepEqual(report.events.map(e=>e.id),Array.from({length:report.through},(_,i)=>i+1))
  assert.ok(report.events.every(e=>!e.by||e.by==='Rider 1'))
  const encoded=JSON.stringify(report)
  for(const secret of [s.self,s.code,s.ticket,'Player 0','private-member-','alias','ticket','uid','starts']){
    assert.ok(!encoded.includes(secret),secret)
  }
  assert.throws(()=>teamLog(s,events.slice(1)),/Incomplete/)
  assert.throws(()=>teamLog(s,first.events),/Incomplete/)
})
test('The story runs on the real ledger: a card for the crew, a question after a signature, one answer from the lead',async t=>{
  const f=run(t)
  await f.team(3)
  const first=f.state[0].resort.brief
  assert.match(first.title,/The lease/)
  assert.ok(first.text.length<=500&&!first.choices.length)
  assert.ok(!('story' in f.state[0].resort))
  await f.launch(3)
  await f.ski(3)
  assert.equal(f.state[0].resort.opened,1)
  await f.send(0,'rematch')
  await f.group(3,'pulse')
  const asked=f.state[1].resort.brief
  assert.equal(asked.choices.length,3)
  assert.ok(asked.choices.every(c=>/^[a-zA-Z0-9_-]{1,32}$/.test(c.id)&&c.label.length<=60))
  assert.deepEqual(asked,f.state[2].resort.brief)
  const pick={choice:asked.choices[1].id,revision:asked.revision}
  await assert.rejects(f.send(1,'choice',pick),{tag:'conflict'})
  await assert.rejects(f.send(0,'choice',{...pick,choice:'nothing'}),{tag:'conflict'})
  await assert.rejects(f.send(0,'choice',{...pick,revision:asked.revision-1}),{tag:'conflict'})
  const told=(await f.send(0,'choice',pick)).resort.brief
  assert.ok(told.text!==asked.text&&!told.choices.length&&told.revision>asked.revision)
  await assert.rejects(f.send(0,'choice',pick),{tag:'conflict'})
  const log=await f.send(2,'history',{after:0})
  assert.deepEqual(log.events.filter(e=>e.type==='story_choice').map(e=>e.choice),[pick.choice])
  // A rider who arrives later reads the same card.
  await f.group(3,'pulse')
  assert.deepEqual(f.state[2].resort.brief,told)
})
