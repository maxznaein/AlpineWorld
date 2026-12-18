// Rules 2 of the co-op resort: weather, trouble on the hill that two riders
// clear well and one clears slowly, projects that change the shift, the
// lead's plan, the fast quad, fair credit, old peers and locked phones.
import test from 'node:test'
import assert from 'node:assert/strict'
import {database} from '../workspace/local.js'
import {manageResort} from '../workspace/resorts.js'
import {manageRoom} from '../workspace/rooms.js'
import {protocol} from '../src/race-protocol.js'
import {pilotRoom,skiShift} from './resort-pilot.js'
import {projects,legacy,weatherAt,troubleAt,troubles,needed,shiftPay,nextProject,weathers,rules} from '../src/resort.js'
import {shiftScene,crewAction} from '../src/resort-ui.js'
import {teamLog} from '../src/resort-log.js'
import {Session} from '../src/network.js'
import {readFileSync} from 'node:fs'
import {refreshLodge} from '../src/resort-ui.js'

// The lodge's footer as a browser would show it, on a bare stand-in for the page.
function footerOf(room){
  const el=()=>({dataset:{},textContent:'',innerHTML:'',scrollTop:0,contains:()=>false,setAttribute(){},querySelectorAll:()=>[]})
  const parts={},root={querySelector:q=>parts[q]||(parts[q]=el()),querySelectorAll:()=>[]}
  // The suite shares one process: leave no page behind for the other tests.
  const had='document' in globalThis,page=globalThis.document
  if(!page)globalThis.document={activeElement:null}
  try{refreshLodge(root,room)}finally{if(!had)delete globalThis.document;else globalThis.document=page}
  return parts['#lodge-footer'].innerHTML
}

function run(t,course={n:0,r:0,mode:'race',tuning:{powder:24}}){
  const db=database()
  t.after(()=>db.close())
  let now=Date.now()
  const actor=i=>({id:'private-member-'+i,label:'Player '+i,member:true})
  const gear=i=>({board:!!(i%2),look:{jacket:i%6,pants:1,deck:0,goggles:1,pack:0,helmet:1}})
  const state=[]
  const raw=(i,op,s=state[i]||state[0]||{},data={})=>
    manageResort(db,actor(i),{op,protocol,code:s.code,ticket:s.ticket,seq:s.seq+1,round:s.round,gear:gear(i),...data},now)
  async function send(i,op,data={}){
    const result=await raw(i,op,undefined,data)
    if(result.ticket)state[i]=result
    return result
  }
  const me=i=>state[i].players.find(p=>p.slot===state[i].self)
  const group=(n,op,data)=>Promise.all(Array.from({length:n},(_,i)=>send(i,op,data)))
  async function team(n){
    await send(0,'create',{course})
    for(let i=1;i<n;i++)await send(i,'join')
    await send(0,'pulse')
  }
  async function launch(n){
    await group(n,'ready',{ready:true})
    await send(0,'start')
    await group(n,'pulse')
    now=state[0].starts+1
  }
  // Ski the riders in `who` with their scripted pilots and check in at the base.
  async function ski(who){
    const descents=who.map(i=>pilotRoom(state[i]))
    const last=Math.ceil(Math.max(...descents.map(d=>d.skier.time))*1000)+4100
    for(let ms=0;ms<last;ms+=18000){now+=Math.min(18000,last-ms);await Promise.all(state.map((_,i)=>send(i,'pulse')))}
    for(const [k,i] of who.entries())await send(i,'move',descents[k].last)
    await Promise.all(state.map((_,i)=>send(i,'pulse')))
    return descents
  }
  // Rewrite the saved resort, as a long season would have left it.
  function poke(change){
    const code=state[0].code
    const row=db.prepare('SELECT state FROM resort_rooms WHERE code=?').bind(code).first()
    const s=JSON.parse(row.state)
    change(s)
    db.prepare('UPDATE resort_rooms SET state=?,revision=revision+1 WHERE code=?').bind(JSON.stringify(s),code).run()
  }
  const next=async n=>{await send(0,'rematch');await group(n,'pulse')}
  return {db,state,raw,send,me,group,team,launch,ski,poke,next,advance:ms=>{now+=ms},clock:()=>now}
}

test('Weather and trouble follow the round and the first piste only, and the first shift is always fair',()=>{
  const seen={},kinds={}
  for(let n=0;n<9;n++)for(let r=0;r<5;r++)for(let round=1;round<40;round++){
    const w=weatherAt({n,r},round),k=troubleAt({n,r},round,w)
    assert.equal(w,weatherAt({n,r},round))
    assert.ok(Object.hasOwn(weathers,w))
    if(round===1)assert.equal(w,'clear')
    if(round<3&&w!=='storm')assert.equal(k,null)
    if(w==='storm')assert.equal(k,'storm')
    seen[w]=(seen[w]||0)+1
    if(k)kinds[k]=(kinds[k]||0)+1
  }
  assert.deepEqual(Object.keys(seen).sort(),['clear','cloud','snow','storm'])
  assert.deepEqual(Object.keys(kinds).sort(),['lift','lost','storm'])
  // Some trouble on roughly every third or fourth shift, not every shift.
  const total=Object.values(kinds).reduce((a,b)=>a+b,0)
  assert.ok(total>9*5*39*.2&&total<9*5*39*.5,total)
})
test('Plan pay, trouble halving and the next project are plain rules',()=>{
  const job={role:'school',stars:3,success:true,detail:'40 turns',credits:55}
  assert.deepEqual(shiftPay(job,{},0),job)
  assert.equal(shiftPay(job,{night:true},0).credits,65)
  assert.equal(shiftPay(job,{park:true},400).credits,65)
  assert.equal(shiftPay(job,{park:true},99999).credits,85)
  assert.equal(shiftPay(job,{stopped:true},0).credits,45)
  assert.match(shiftPay(job,{night:true,park:true,stopped:true},120).detail,/night \+10 · air \+3 · chair stopped −10/)
  assert.equal(shiftPay({...job,success:false,credits:0,stars:0},{night:true},500).credits,0)
  for(const k of Object.keys(troubles)){assert.equal(needed(k,[]),2);assert.equal(needed(k,[troubles[k].fix]),1)}
  assert.equal(nextProject({built:[],credits:0,stars:0}).id,'workshop')
  assert.equal(nextProject({built:Object.keys(projects),credits:0,stars:0}),null)
  assert.equal(nextProject({built:['workshop','glades','snow','patrol'],credits:50,stars:3}).id,'lights')
  assert.deepEqual(legacy,Object.keys(projects).slice(0,3))
})
test('A storm closure: two riders in one shift clear it well, credited to both',async t=>{
  const f=run(t)
  await f.team(2)
  assert.equal(f.state[0].resort.rules,rules)
  assert.deepEqual(f.state[0].resort.weather,{now:'clear',next:weatherAt({n:0,r:0},2)})
  assert.equal(f.state[0].resort.trouble,null)
  await f.launch(2);await f.ski([0,1]);await f.next(2)
  await f.launch(2);await f.ski([0,1]);await f.next(2)
  // Shift 3 on this mountain is a storm: deep snow, a snowing sky and the top to close.
  let v=f.state[0]
  assert.equal(v.round,3)
  assert.equal(v.resort.weather.now,'storm')
  assert.equal(v.course.day,'1-2')
  assert.equal(v.course.tuning.powder,24+weathers.storm.powder)
  assert.deepEqual(v.resort.trouble,{kind:'storm',since:3,need:2,done:[]})
  const c=shiftScene(v.course)
  assert.equal(c.day.sky.id,'snow')
  const pick=f.me(1).role==='scout'?['survey','scout']:['scout','survey']
  await f.send(0,'role',{role:pick[0]});await f.send(1,'role',{role:pick[1]})
  await f.launch(2)
  await f.ski([0,1])
  v=f.state[1].resort
  assert.equal(v.trouble,null)
  const done=v.recent.find(e=>e.type==='trouble_cleared')
  assert.deepEqual([done.kind,done.well,done.credits,done.stars],['storm',true,40,3])
  assert.deepEqual(new Set(done.helpers),new Set(f.state[1].players.map(p=>p.slot)))
  for(const p of f.state[1].players){assert.equal(p.fixes,1);assert.equal(p.stars,p.result.stars+6)}
  // Fair credit: the stars on the board add up to the resort's reputation less the fix bonus.
  assert.equal(f.state[1].players.reduce((a,p)=>a+p.stars,0)+3,v.stars)
})
test('Alone, the same storm takes two shifts, costs reputation in between and pays less',async t=>{
  const f=run(t)
  await f.team(1)
  for(let i=0;i<2;i++){await f.launch(1);await f.ski([0]);await f.next(1)}
  await f.send(0,'role',{role:'scout'})
  await f.launch(1);await f.ski([0])
  let v=f.state[0].resort
  assert.equal(v.trouble.done.length,1)
  const before=v.stars
  await f.next(1)
  v=f.state[0].resort
  assert.equal(v.stars,before-2)
  assert.equal(v.recent.filter(e=>e.type==='shift_ended').at(-1).cost,2)
  assert.equal(v.trouble.kind,'storm')
  await f.send(0,'role',{role:'survey'})
  await f.launch(1);await f.ski([0])
  v=f.state[0].resort
  const done=v.recent.find(e=>e.type==='trouble_cleared')
  assert.deepEqual([done.well,done.credits,done.stars],[false,15,1])
  assert.equal(v.trouble,null)
  assert.equal(f.me(0).fixes,2)
})
test('Projects need reputation and credits, change the shift for everyone, and an old lodge never sees a new event type',async t=>{
  const f=run(t)
  await f.team(2)
  f.poke(s=>{s.progress.credits=2000;s.progress.stars=5})
  await f.group(2,'pulse')
  await assert.rejects(f.send(0,'vote',{project:'glades'}),{tag:'reputation'})
  await assert.rejects(f.send(0,'plan',{night:true,park:false}),{tag:'built'})
  f.poke(s=>{s.progress.stars=40})
  for(const id of ['snow','glades','lights','park','quad']){
    await f.send(1,'vote',{project:id})
    await f.send(0,'vote',{project:id})
  }
  let v=f.state[0]
  assert.deepEqual(v.resort.built,['snow','glades','lights','park','quad'])
  assert.equal(v.course.tuning.trees,65)
  assert.equal(v.course.tuning.powder,34)
  const log=await f.send(0,'history',{after:0})
  assert.deepEqual(log.events.filter(e=>e.type==='improvement_built').map(e=>e.project),['snow'])
  assert.deepEqual(log.events.filter(e=>e.type==='upgrade_built').map(e=>e.project),['glades','lights','park','quad'])
  assert.ok(log.events.filter(e=>e.type==='improvement_built').every(e=>legacy.includes(e.project)))
  // Only the lead plans, only at the lodge, only with booleans.
  await assert.rejects(f.send(1,'plan',{night:true,park:true}),{tag:'wait'})
  await assert.rejects(f.send(0,'plan',{night:1,park:true}),{status:400})
  assert.deepEqual(crewAction('night',{room:f.state[0]}),['plan',{night:true,park:false}])
  await f.send(0,'plan',{night:true,park:true})
  await f.group(2,'pulse')
  v=f.state[1]
  assert.deepEqual(v.resort.plan,{night:true,park:true})
  assert.ok(v.course.night&&v.course.park&&v.course.tuning.jumps===150)
  const c=shiftScene(v.course)
  assert.ok(c.m.dark&&c.dayKey.endsWith('n'))
  assert.ok(c.rolls.every(r=>r.size>1.4))
  await f.launch(2)
  await assert.rejects(f.send(0,'plan',{night:false,park:false}),{tag:'wait'})
  const runs=await f.ski([0,1])
  for(const [i,p] of f.state[0].players.entries()){
    assert.match(p.result.detail,/night \+10/)
    assert.equal(p.result.credits,runs[i].score.credits+p.result.bonus)
  }
  assert.equal(f.state[0].resort.recent.find(e=>e.type==='shift_started').night,true)
  // The anonymous team log carries the new fields without names.
  const all=await f.send(1,'history',{after:0})
  const report=teamLog(f.state[1],all.events)
  assert.ok(report.events.some(e=>e.type==='upgrade_built'&&e.project==='quad'))
  assert.ok(!JSON.stringify(report).includes('Player '))
})
test('The fast quad: back at base, a rider takes a second job in the same shift and is paid for both',async t=>{
  const f=run(t)
  await f.team(1)
  await assert.rejects(f.send(0,'again',{role:'school'}),{tag:'built'})
  f.poke(s=>{s.progress.built.push('quad')})
  await f.send(0,'pulse')
  await f.launch(1)
  await assert.rejects(f.send(0,'again',{role:'school'}),{tag:'wait'})
  const first=f.me(0).role
  await f.ski([0])
  assert.ok(f.me(0).result.success)
  await assert.rejects(f.send(0,'again',{role:first}),{status:400})
  const session={room:f.state[0],finalWork:{phase:'carry'}}
  const [op,data]=crewAction('again',session)
  assert.equal(op,'again')
  assert.equal(session.finalWork,null)
  assert.notEqual(data.role,first)
  const back=await f.send(0,'again',data)
  assert.ok(back.waiting&&f.me(0).lapped&&!f.me(0).result)
  // The lodge offers the second job, to the lead of a solo crew too.
  assert.ok(footerOf(back).includes('data-do="drop"'))
  await assert.rejects(f.send(0,'again',data),{tag:'wait'})
  await f.send(0,'drop')
  // The second job starts at the top with a clean report, not at the base with the first lap's.
  assert.equal(f.me(0).lap,1)
  assert.equal(f.me(0).pose,null)
  assert.equal(f.me(0).work,null)
  f.advance(4001)
  await f.ski([0])
  const v=f.state[0].resort
  assert.equal(v.today.length,2)
  assert.equal(f.me(0).shifts,2)
  assert.deepEqual(v.recent.filter(e=>e.type==='duty_finished').map(e=>e.role),[first,data.role])
  assert.ok(!footerOf(f.state[0]).includes('data-do="drop"'),'two jobs a shift at most')
  await f.next(1)
  assert.equal(f.me(0).lapped,false)
})
test('A crewmate on a second quad lap is followed from the top, not held at the base',async t=>{
  const rooms=[]
  const real=globalThis.fetch
  t.after(()=>{globalThis.fetch=real})
  globalThis.fetch=async()=>({ok:true,json:async()=>rooms.shift()})
  const pose=(time,d)=>[time,0,d,...Array(12).fill(0)]
  const room=(round,time,d,lap)=>({code:'ABC234',ticket:'t',round,seq:1,self:'a',starts:1,clock:Date.now(),resort:{},
    players:[{slot:'a',active:true,pose:null},{slot:'b',active:true,pose:pose(time,d),...(lap==null?{}:{lap})}]})
  const s=new Session({receive:()=>{}})
  s.schedule=()=>{}
  const times=()=>s.samples.get('b').map(p=>p.time)
  // An older service sends no lap: samples still only move forward.
  for(const [time,d] of [[108,1000],[109.8,1020],[2,30]]){rooms.push(room(4,time,d));await s.send('pulse')}
  assert.deepEqual(times(),[108,109.8])
  // The rider's second lap: its clock restarts and is taken at once.
  for(const [time,d,lap] of [[2,30,1],[2.3,40,1],[2.6,52,1]]){rooms.push(room(4,time,d,lap));await s.send('pulse')}
  assert.deepEqual(times(),[2,2.3,2.6])
  assert.equal(s.samples.get('b').at(-1).d,52)
  assert.ok(s.samples.get('b').received)
})
test('The Done button style leaves the chapter and job strips alone',()=>{
  const css=readFileSync(new URL('../src/style.css',import.meta.url),'utf8')
  // A segment <i class="done"> of a chapter strip inside a dialog must keep flex:1.
  const rules=[...css.matchAll(/(^|})([^{}]*\.done[^{}]*)\{([^}]*)\}/gm)]
    .filter(m=>/(^|;)\s*(flex|width)\s*:/.test(m[3])).map(m=>m[2].trim())
  for(const sel of rules)for(const part of sel.split(',')){
    if(!/\.modal\b/.test(part))continue
    assert.ok(/:where\(button\)\.done|button\.done|\.modal>\.done/.test(part),'only the button: '+part)
  }
  assert.ok(rules.some(r=>r.includes('.modal :where(button).done')))
})
test('An old lodge still plays: legacy ops and a resort saved before rules 2 load and run',async t=>{
  const f=run(t)
  await f.team(2)
  // A resort from before the second package: no plan, no trouble field, old course.
  f.poke(s=>{delete s.plan;delete s.progress.trouble;s.course={n:0,r:0,mode:'free',tuning:s.course.tuning,length:s.course.length,gates:0}})
  const v=await f.send(1,'pulse')
  assert.equal(v.resort.trouble,null)
  assert.deepEqual(v.resort.plan,{night:false,park:false})
  assert.equal(shiftScene(v.course).m.dark,undefined)
  await f.launch(2);await f.ski([0,1])
  assert.ok(f.state[0].players.every(p=>p.result.success))
  await f.next(2)
  assert.equal(f.state[0].course.weather,weatherAt({n:0,r:0},2))
  // An old client's lodge only knows the first three projects and the old fields.
  const old={...f.state[0],resort:{...f.state[0].resort,rules:undefined}}
  assert.deepEqual(crewAction('night',{room:old}),['pulse',{}])
})
test('A locked phone keeps its seat: resort and race room',async t=>{
  const f=run(t)
  await f.team(6)
  const seat=f.me(5).slot
  f.advance(60000)
  for(let i=0;i<5;i++)await f.send(i,'pulse')
  // Off duty, but still holding the place: a seventh member cannot take it yet.
  await assert.rejects(f.send(6,'join'),{tag:'locked'})
  assert.equal((await f.send(5,'pulse')).self,seat)
  f.advance(200000)
  for(let i=0;i<5;i++)await f.send(i,'pulse')
  await f.send(6,'join')
  await assert.rejects(f.send(5,'pulse'),{tag:'lost'})

  let now=1e6
  const gear={board:false,look:{jacket:0,pants:0,deck:0,goggles:0,pack:0,helmet:0}}
  const user=n=>({id:'u'+n,label:'U'+n,member:true})
  const call=(n,op,s={},data={})=>manageRoom(f.db,user(n),{op,protocol,gear,code:s.code,ticket:s.ticket,round:s.round,seq:(s.seq||0)+1,...data},now)
  const a=await call(1,'create',{},{course:{n:0,r:0,mode:'race',tuning:{}}})
  const b=await call(2,'join',a)
  now+=60000
  await call(3,'join',a)
  const back=await call(2,'pulse',b)
  assert.equal(back.self,b.self)
  assert.ok(back.players.some(p=>p.slot===b.self))
})
test('Every job still works on the stormiest, darkest shift',()=>{
  const tuning={powder:60,trees:65}
  let n=0
  for(const [m,r] of [[0,0],[2,3],[5,1],[7,4],[8,2]])for(const role of ['rescue','crew','school','scout','supplies','survey']){
    const x=skiShift(m,r,tuning,role,m*7+r,!!(n++%2),0,false,1,{day:'1-2',night:true})
    assert.ok(x.last.finish&&x.score.success,[m,r,role,x.score.detail].join(' '))
  }
})
