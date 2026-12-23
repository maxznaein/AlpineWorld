import test from 'node:test'
import assert from 'node:assert/strict'
import {crewAction,refreshLodge,shiftContributions} from '../src/resort-ui.js'
import {duties} from '../src/resort.js'

const player=(slot,alias,role,patch={})=>({slot,alias,role,gear:{board:false},active:true,playing:true,pose:[0],shifts:39,earned:9999,stars:87,...patch})
const report=(role,credits,stars=1,detail='Job report')=>({role,success:!!credits,credits,stars,detail})
const event=(id,round,slot,alias,res,type='duty_finished')=>({id,round,type,by:{slot,alias},...res})
function room(players,recent=[],extra={}){
  return {self:'a',code:'ABC001',clock:10000,round:4,starts:5000,course:{n:0,r:0,tuning:{powder:20}},host:true,
    players,resort:{day:3,seed:0,rules:2,credits:154,stars:33,opened:2,today:[],paid:[],built:[],weather:{now:'clear',next:'clear'},plan:{night:false,park:false},recent},...extra}
}
function markup(r,tab='shift'){
  const el=()=>({dataset:{},textContent:'',innerHTML:'',scrollTop:0,contains:()=>false,setAttribute(){},querySelectorAll:()=>[]})
  const parts={},root={querySelector:q=>parts[q]||(parts[q]=el()),querySelectorAll:()=>[]}
  const had='document' in globalThis,prior=globalThis.document
  if(!prior)globalThis.document={activeElement:null}
  try{refreshLodge(root,r,tab)}finally{if(!had)delete globalThis.document;else globalThis.document=prior}
  return Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,v.innerHTML]))
}
const summary=o=>[o.slot,o.jobs,o.credits,o.stars,o.status]

test('verified shift jobs and stars stay separate from lifetime credit and from team bonus events',()=>{
  const rescue=report('rescue',80,3), lesson=report('school',50,1)
  const players=[player('a','Ann','rescue',{result:rescue}),player('b','Bo','school',{result:lesson}),player('c','Cam','survey')]
  const r=room(players,[
    event(1,3,'a','Ann',report('rescue',70,3)),event(2,4,'a','Ann',rescue),event(2,4,'a','Ann',rescue),
    {...event(3,4,'a','Ann',report('rescue',90,5),'piste_opened'),bonus:60,n:0,r:0},
    event(4,4,'b','Bo',lesson),event(5,5,'b','Bo',report('school',99,4))
  ])
  assert.deepEqual(shiftContributions(r).map(summary),[['a',1,80,3,'Finished'],['b',1,50,1,'Finished'],['c',0,0,0,'Still skiing']])
  const html=markup(r)['#lodge-log']
  assert.match(html,/This shift · Crew contributions/)
  assert.match(html,/>80 credits</);assert.match(html,/>3 stars</);assert.match(html,/>Still skiing</)
  assert.doesNotMatch(html,/9,999|87 stars|39 jobs/)
  assert.match(markup(r,'mates')['#lodge-task'],/39 jobs/,'lifetime totals remain in Crew')
})

test('fast-quad reports count exactly once per confirmed job before, during and after the second lap',()=>{
  const rescue=report('rescue',85,3),deliver=report('supplies',40,2)
  const theRider=player('a','Ann','supplies',{result:null,lapped:true,playing:false})
  const recent=[event(6,4,'a','Ann',rescue)]
  const r=room([theRider],recent,{waiting:true})
  const first=shiftContributions(r)[0]
  assert.deepEqual(summary(first),['a',1,85,3,'Ready for the next lap'])
  assert.equal(first.partial,false)
  assert.match(markup(r)['#lodge-log'],/85 credits/,'still visible while waiting to start lap two')
  theRider.playing=true;theRider.pose=null
  assert.equal(shiftContributions(r)[0].status,'Starting')
  theRider.result=deliver
  assert.deepEqual(summary(shiftContributions(r)[0]),['a',2,125,5,'Finished'])
  recent.push(event(7,4,'a','Ann',deliver))
  assert.deepEqual(summary(shiftContributions(r)[0]),['a',2,125,5,'Finished'])
  recent.shift()
  const truncated=shiftContributions(r)[0]
  assert.deepEqual(summary(truncated),['a',1,40,2,'Finished'])
  assert.ok(truncated.partial,'a truncated ledger does not guess an earlier paid job')
  assert.match(markup(r)['#lodge-log'],/earlier report unavailable/)
})

test('a failed job or a disconnected rider never gains invented credit; departed names come from the report',()=>{
  const noPay=report('supplies',0,0),done=report('crew',50,2)
  const players=[player('a','Ann','supplies',{result:noPay}),player('b','Bea','crew',{active:false}),
    player('d','Dee','survey',{playing:false})]
  const r=room(players,[event(9,4,'b','Bea',done),event(10,4,'z','<Nico & crew>',done),event(11,4,'unknown','',done)])
  assert.deepEqual(shiftContributions(r).map(summary),[
    ['a',0,0,0,'Back at base'],['b',1,50,2,'Disconnected'],['d',0,0,0,'At the lodge'],['z',1,50,2,'Left the crew']
  ])
  const m=markup(r)
  assert.match(m['#lodge-log'],/&lt;Nico &amp; crew&gt;/)
  assert.doesNotMatch(m['#lodge-log'],/<Nico|unknown/)
  assert.match(m['#lodge-log'],/Delivery \(no credit\)/)
  assert.match(m['#lodge-options'],/No credit for this job/)
  r.starts=0
  assert.deepEqual(shiftContributions(r),[],'no stale shift rows in the next lobby')
})

test('quad CTA and action agree on available jobs, without clearing a report on a full crew',()=>{
  const session={finalWork:{phase:'carry'},room:room(duties.map((role,i)=>player(i===0?'a':'p'+i,'Rider '+i,role,
    i===0?{result:report(role,70,2)}:{})))}
  const r=session.room
  r.resort.paid=[duties[0]];r.resort.built=['quad']
  assert.doesNotMatch(markup(r)['#lodge-options'],/Ride the quad/)
  assert.deepEqual(crewAction('again',session),['pulse',{}])
  assert.deepEqual(session.finalWork,{phase:'carry'})
  r.players[3].playing=r.players[3].active=false
  assert.match(markup(r)['#lodge-options'],/Ride the quad/)
  assert.deepEqual(crewAction('again',session),['again',{role:duties[3]}])
  assert.equal(session.finalWork,null)
})
