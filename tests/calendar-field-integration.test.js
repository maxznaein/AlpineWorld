import test from 'node:test'
import assert from 'node:assert/strict'
import {createTrials,trialSaveKey} from '../src/tarnholt-trials.js'
import {challengeSites} from '../src/tarnholt-challenges.js'
import {openCourse} from '../src/open-mountain.js'
import {openLanding} from '../src/friend-round.js'
import {shape} from '../src/solids.js'
import {spawn} from '../src/physics.js'
import {createCalendar,calendarKey} from '../src/mountain-calendar.js'

const sites=challengeSites(),race=sites.find(s=>s.kind==='race')
const area={id:'tarnholt',name:'Tarnholt',trials:sites.map(({id,name,kind})=>({id,name,kind,solo:kind!=='crew'}))}
// The fixed UTC fixture makes Last Post the daily and Field honours the weekly.
const now=()=>Date.UTC(2027,0,11,12)
function storage(){
  const values=new Map(),writes=[]
  return {writes,getItem:k=>values.get(k)??null,setItem(k,v){values.set(k,v);writes.push(k)}}
}
function setup(store){
  const calendar=createCalendar({store,now}),starts=[],finishes=[]
  let token=null
  const trials=createTrials({store,sites,onStart(site){
    starts.push(site.id);token=calendar.begin(area)
  },onFinish(site,result){
    assert.ok(token,'finish must follow a local push-off')
    finishes.push({medal:result.medal,earned:calendar.finish(token,{trialId:site.id,medal:result.medal})})
    token=null
  }})
  return {calendar,trials,starts,finishes}
}
function push(h,base=0){
  const r={...race.start,time:base,contact:true,crash:0,speed:0,falls:0,hits:0}
  h.trials.step(r,{})
  assert.equal(h.trials.mode,'armed')
  r.time+=.25;h.trials.step(r,{tuck:true})
  assert.equal(h.trials.mode,'running')
  return r
}
function ride(trials,r,seconds){
  const t=r.time,startOffset=race.start.x-race.path(race.start.d).x
  for(let i=1;i<=1200;i++){
    const u=i/1200;r.time=t+u*seconds
    r.d=race.start.d+(race.end.d-race.start.d)*u;r.x=race.path(r.d).x+startOffset*(1-u)
    trials.step(r,{})
  }
}
test('physical Last Post push-off and finish post the real medal once; a better run upgrades and survives a restart',()=>{
  const store=storage(),h=setup(store)
  assert.equal(h.calendar.view(area).daily.trialId,race.id)
  assert.equal(h.calendar.view(area).weekly.variant,'fieldPoints')
  const bronze=push(h)
  assert.deepEqual(h.starts,[race.id]);assert.deepEqual(h.finishes,[]);assert.deepEqual(store.writes,[])
  ride(h.trials,bronze,43)
  assert.equal(h.trials.result.medal,'bronze')
  assert.equal(h.finishes.length,1)
  assert.deepEqual(h.finishes[0].earned.map(e=>[e.period,e.medal]),[['daily',1],['weekly',1]])
  assert.equal(h.calendar.view(area).weekly.progressText,'1 / 9 points')
  const n=store.writes.length
  for(let i=0;i<90;i++)h.trials.step({...bronze,time:bronze.time+i/60},{})
  assert.equal(h.finishes.length,1);assert.equal(store.writes.length,n)
  // Leave the sign's radius before skiing back; simply dismissing does not rearm it.
  h.trials.leave();h.trials.step({...bronze,time:50},{})
  ride(h.trials,push(h,55),31)
  assert.deepEqual(h.starts,[race.id,race.id])
  assert.deepEqual(h.finishes.map(f=>f.medal),['bronze','gold'])
  assert.deepEqual(h.finishes[1].earned.map(e=>[e.period,e.medal]),[['daily',3]])
  const restarted=setup(store)
  assert.equal(restarted.trials.marks[race.id].medal,'gold')
  assert.equal(restarted.calendar.view(area).daily.medal,3)
  assert.equal(restarted.calendar.view(area).weekly.progressText,'3 / 9 points')
  assert.deepEqual(new Set(store.writes),new Set([calendarKey,trialSaveKey]))
})
test('departures, falls and a remote rider at the finish cannot earn a local calendar medal',()=>{
  const store=storage(),h=setup(store),r=push(h)
  const peer={id:'teammate',...race.end,contact:true,speed:12,time:15}
  r.time=15;h.trials.step(r,{},[peer]);assert.equal(h.trials.mode,'running')
  assert.deepEqual(h.finishes,[]);assert.equal(h.trials.leave(),true)
  h.trials.step({...r,...race.end,time:16},{},[peer])
  assert.deepEqual(h.finishes,[]);assert.deepEqual(store.writes,[])
  // A fresh attempt loses its local rider to a fall; the remote finisher doesn't substitute.
  const retry=push(h,20);h.trials.step({...retry,time:21,falls:1},{},[peer])
  assert.equal(h.trials.result.reason,'Fall · try again')
  assert.deepEqual(h.finishes,[{medal:'none',earned:[]}])
  assert.equal(h.calendar.view(area).daily.medal,0);assert.equal(h.calendar.view(area).weekly.medal,0)
  assert.deepEqual(store.writes,[])
})

test('the full 21-day Tarnholt rotation safely lands and arms every actual solo sign without a free medal',()=>{
  const course=openCourse(null,shape),store=storage(),seen=new Set()
  let day=now()
  const cal=createCalendar({store,now:()=>day})
  for(let i=0;i<21;i++,day+=86400000){
    const target=cal.view(area).daily.trialId,s=sites.find(s=>s.id===target)
    assert.ok(s&&s.kind!=='crew',target);seen.add(target)
    for(const board of [false,true]){
      const trials=createTrials({store,sites,onStart(){assert.fail('Launch must wait for a tuck: '+target)},
        onFinish(){assert.fail('Launch must not finish: '+target)}})
      const landing=openLanding(course,s.start.x,s.start.d)
      assert.ok(landing,'Obstructed daily start: '+target)
      const r=Object.assign(spawn(course,board),landing,{ground:landing.y,time:0,speed:0})
      course.follow(r)
      assert.equal(trials.arm(target,r),true,'Landing cannot arm: '+target)
      r.time=.5;trials.step(r,{})
      assert.equal(trials.mode,'armed',target);assert.equal(trials.site.id,target)
      assert.equal(trials.result,null);assert.deepEqual(trials.marks,{})
      assert.equal(cal.view(area).daily.medal,0);assert.deepEqual(store.writes,[])
    }
  }
  assert.deepEqual(seen,new Set(sites.filter(s=>s.kind!=='crew').map(s=>s.id)))
})
