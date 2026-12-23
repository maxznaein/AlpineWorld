import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {parseDay} from '../src/day.js'
import {startLesson} from '../src/lesson.js'
import {GroomRun,cat} from '../src/groomer.js'
import {spawn} from '../src/physics.js'
import {createCareer} from '../src/career.js'
import {createSaga,script} from '../src/saga.js'
import {career,paused,workCounter} from '../src/ui.js'

test('stopping alongside the box is not presented as being inside it',()=>{
  const c=makeCourse(0,4,{},'free',parseDay('3-0')),r=spawn(c),work=startLesson(script[0],c,r,false)
  const {box0,box1,cx}=work.drill.station,w=work.drill.def.wide
  Object.assign(r,{x:cx+w+.1,d:(box0+box1)/2})
  assert.equal(work.hud(r),'In the box','unchanged simulation label')
  assert.equal(workCounter(work,r),'Beside the box')
  work.drill.fails=1
  assert.equal(workCounter(work,r),'Try 2 of 3 · Beside the box')
  r.x=cx-w
  assert.equal(workCounter(work,r),'Try 2 of 3 · In the box')
  r.x=cx+w+.1
  r.d=box0-10
  assert.equal(workCounter(work,r),'Try 2 of 3 · Box in 10 m')
  r.d=box1+1
  assert.equal(workCounter(work,r),'Try 2 of 3 · Past the box')
  work.drill.state='pass'
  assert.equal(workCounter(work,r),'Passed')
  assert.equal(workCounter({kind:'rescue',hud:()=> 'In the box'},r),'In the box')
})

test('The box briefing explains existing keyboard and touch controls, not other lessons or story text',()=>{
  const mem={getItem:()=>null,setItem:()=>{}}
  const v=createSaga(mem).view()
  const first=career(v)
  assert.match(first,/← → to steer. Hold ↓ to brake, ↑ to push off/)
  assert.match(first,/Drag the steering pad to turn. Hold Brake to stop; Tuck · Push to move again/)
  const start=first.indexOf('data-first-lesson'),details=first.indexOf('<details open data-first-lesson-transcript>')
  assert.ok(start>first.indexOf('Glide down Strada del Bosco')&&details>start)
  assert.ok(first.indexOf(v.lines[0][1])>details,'original dialogue kept in the brief')
  assert.ok(first.indexOf('Ranking points')>details)
  assert.doesNotMatch(career({...v,item:script[1]}),/data-first-lesson/)
  assert.doesNotMatch(career({...v,stage:'debrief'}),/data-first-lesson/)
  assert.match(first,/Glide down Strada del Bosco/)
  const another=career({...v,item:script[1]})
  assert.doesNotMatch(another,/arrow keys to steer/)
  assert.doesNotMatch(career({...v,stage:'debrief'}),/arrow keys to steer/)
})


test('grooming HUD shows no completion percent before any lane passes the tiller',()=>{
  const c=makeCourse(0,0,{},'free',parseDay('4-4')),r=spawn(c),run=new GroomRun(c).begin(r)
  assert.equal(run.result().cover,0)
  assert.equal(run.hud(),'Lane groomed 100%','original scoring/runtime status function unchanged')
  assert.equal(workCounter(run,r),'Grooming lane ahead')
  Object.assign(r,{d:run.lane.d0+cat.tiller+2.5,x:run.lane.x(run.lane.d0+2.5),yaw:0})
  run.sweep(r)
  const result=run.result()
  assert.ok(run.passed>0)
  assert.match(workCounter(run,r),/^Coverage so far · \d+%$/)
  assert.deepEqual(run.result(),result,'looking at the HUD cannot change the score')
})
test('One winter at Vento: the keys on the first job, the goal in the pause menu and the counted votes at the assembly',()=>{
  const at=(step,more={})=>createCareer({getItem:()=>JSON.stringify({step,stage:'brief',tier:'',pick:-1,cash:-5000,guests:670,votes:21,picks:{},tiers:{},...more}),setItem(){}}).view()
  assert.match(career(at(0)),/left and right arrow keys/)
  assert.doesNotMatch(career(at(1)),/arrow keys/)
  const c=makeCourse(0,1,{},'slalom')
  assert.match(paused(c,'Miss no more than two gates.'),/<p class="sub">Miss no more than two gates/)
  assert.match(paused(c),/Vento · Falcon Ridge · Slalom/)
  // 21 members with you, two lost to the overdraft: the panel and Ilaria say the same.
  const vote=career(at(21))
  assert.match(vote,/19 to 19/)
  assert.match(vote,/<b>19 \/ 38<\/b><span>Votes to keep the lifts · 20 needed/)
  assert.match(career(at(20)),/<b>21 \/ 38<\/b><span>Members with you/)
})
