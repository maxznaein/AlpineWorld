import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {spawn} from '../src/physics.js'
import {roles,duties,marks,posts,routePlan,blank,cleanWork,reportWork,payment,liveTask,checkpoint} from '../src/resort.js'
import {startWork,workFor,resumeWork} from '../src/work.js'
import {skiShift} from './resort-pilot.js'

test('Six jobs, each with a run of its own and words for the lodge',()=>{
  assert.deepEqual(duties,['rescue','crew','school','scout','supplies','survey'])
  const c=makeCourse(2,1,{},'free')
  for(const role of duties){
    const run=startWork(workFor(role),c,spawn(c,false),5)
    assert.ok(run&&run.tip&&typeof run.hud(run.r)==='string',role)
    assert.ok(roles[role].task.length>30&&roles[role].task.length<170,role)
    assert.deepEqual(Object.keys(checkpoint(run)),Object.keys(blank()))
    assert.ok(liveTask(role,checkpoint(run),5).length>3)
  }
  assert.equal(startWork('',c,spawn(c,false)),null)
})
test('A careful rider earns the job and a careless one is not handed it',()=>{
  for(const role of ['school','scout','survey']){
    assert.ok(skiShift(1,1,{},role,4).score.stars>=2,role)
    // Riding straight down can pass a post or two on the right side by luck, never a class or a survey.
    if(role!=='scout')assert.equal(skiShift(1,1,{},role,4,false,0,false,0).score.success,false,role)
  }
  assert.ok(skiShift(1,1,{},'supplies',4).score.success)
})
test('The same shift number plants the same posts for the whole crew',()=>{
  const c=makeCourse(4,2,{},'free')
  const a=startWork('scout',c,spawn(c,false),11),b=startWork('scout',c,spawn(c,true),11)
  assert.deepEqual(a.posts,b.posts)
  assert.equal(a.posts.map(p=>p.side<0?'L':'R').join(''),routePlan(11))
  assert.deepEqual(a.posts.map(p=>p.d),posts(c.length))
})
test('The service keeps only counters a job can have and scores them itself',()=>{
  const L=1500,at=d=>({d})
  const w=o=>({...blank(),...o})
  assert.ok(cleanWork(w({}),'survey',at(10),L))
  assert.equal(cleanWork(w({hits:-1}),'survey',at(10),L),null)
  assert.equal(cleanWork(w({hits:1.5}),'supplies',at(10),L),null)
  assert.equal(cleanWork(w({cover:101}),'crew',at(10),L),null)
  assert.equal(cleanWork(w({cover:40}),'school',at(10),L),null)
  assert.equal(cleanWork(w({jolts:1}),'crew',at(10),L),null)
  assert.equal(cleanWork(w({phase:'carry'}),'scout',at(10),L),null)
  assert.equal(cleanWork(w({}),'rescue',at(10),L),null)
  assert.ok(cleanWork(w({phase:'reach'}),'rescue',at(10),L))
  // A sweep reports one letter for each post behind the rider, no more and no fewer.
  const [p1,p2]=posts(L)
  assert.ok(cleanWork(w({}),'scout',at(p1-5),L))
  assert.equal(cleanWork(w({path:'L'}),'scout',at(p1-5),L),null)
  assert.ok(cleanWork(w({path:'L'}),'scout',at(p1+5),L))
  assert.equal(cleanWork(w({}),'scout',at(p2+5),L),null)
  assert.equal(cleanWork(w({path:'LX'}),'scout',at(p2+5),L),null)
  assert.equal(cleanWork({...w({}),credits:900,stars:3},'survey',at(10),L).credits,undefined)
  assert.equal(cleanWork(w({}),'nothing',at(10),L),null)
  // Stars and pay come from the counters alone.
  assert.equal(reportWork('crew',1,w({cover:marks.crew[0]-1}),[]).success,false)
  assert.equal(reportWork('crew',1,w({cover:marks.crew[2]}),[]).stars,3)
  assert.equal(reportWork('rescue',1,w({phase:'load'}),[]).success,false)
  assert.equal(reportWork('rescue',1,w({phase:'carry',jolts:4}),[]).stars,1)
  assert.equal(reportWork('supplies',1,w({hits:2,hard:1}),[]).success,false)
  assert.equal(reportWork('scout',0,w({path:routePlan(0)}),[]).stars,3)
  assert.equal(reportWork('scout',0,w({path:'RLR'}),[]).success,false)
  assert.equal(payment('crew',3,['workshop']),70)
  assert.equal(payment('rescue',3,['workshop','patrol']),80)
  assert.equal(payment('survey',0,['patrol']),0)
})
test('A rider who reconnects picks the job up where the lodge last saw it',()=>{
  const c=makeCourse(0,1,{},'free')
  for(const role of duties){
    const full=skiShift(0,1,{},role,9,false,0,true)
    const packet=full.packets[Math.floor(full.packets.length*.7)]
    const r=spawn(c,false)
    const run=startWork(workFor(role),c,r,9)
    Object.assign(r,{d:packet.pose[2],x:packet.pose[1]})
    resumeWork(run,packet.work)
    assert.deepEqual(checkpoint(run),packet.work,role)
  }
})
