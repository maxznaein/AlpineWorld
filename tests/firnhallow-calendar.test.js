import test from 'node:test'
import assert from 'node:assert/strict'
import {calendarFieldArea,calendarKey,createCalendar} from '../src/mountain-calendar.js'
import {firnhallow,openCourse} from '../src/open-firnhallow.js'
import {firnhallowTrialSites,firnhallowTrialSaveKey} from '../src/firnhallow-trials.js'
import {tarnholt} from '../src/open-mountain.js'
import {challengeSites} from '../src/tarnholt-challenges.js'
import {createTrials} from '../src/tarnholt-trials.js'
import {openLanding} from '../src/friend-round.js'
import {spawn} from '../src/physics.js'
import {shape} from '../src/solids.js'

const DAY=86400000,monday=Date.UTC(2027,0,11,12)
const native=firnhallowTrialSites(),firn=calendarFieldArea(firnhallow,native)
const tarn=calendarFieldArea(tarnholt,challengeSites())
function fixture(){
 const rows=new Map(),store={getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v)}
 let when=monday
 const now=()=>when,calendar=createCalendar({store,now})
 return {rows,store,now,calendar,date:t=>{when=t},
   finish:(area,id,medal)=>calendar.finish(calendar.begin(area),{trialId:id,medal})}
}
test('ten-day Firnhallow rotation visits ten independent, native start signs, including Last Lift, without auto-awards',()=>{
 const h=fixture(),course=openCourse(null,shape),seen=new Set()
 assert.equal(native.length,10)
 for(let i=0;i<native.length;i++){
   h.date(monday+i*DAY)
   const {daily}=h.calendar.view(firn),s=native.find(s=>s.id===daily.trialId)
   assert.ok(s);assert.equal(daily.title,s.name);assert.match(daily.id,/^firnhallow\/daily\//)
   assert.equal(firn.trials.find(site=>site.id===s.id).piste,s.piste)
   assert.ok(!seen.has(s.id),s.id);seen.add(s.id)
   const spot=openLanding(course,s.start.x,s.start.d)
   assert.ok(spot,s.id);assert.ok(Math.hypot(spot.x-s.start.x,spot.d-s.start.d)<=12,s.id)
   for(const board of [false,true]){
     const rider=Object.assign(spawn(course,board),spot,{ground:spot.y,time:0,speed:0})
     const trials=createTrials({store:h.store,sites:native,saveKey:firnhallowTrialSaveKey,
       onStart:()=>assert.fail('No tuck: '+s.id),onFinish:()=>assert.fail('No ride: '+s.id)})
     course.follow(rider)
     assert.equal(trials.arm(s.id,rider),true,s.id)
     rider.time=.5;trials.step(rider,{})
     assert.equal(trials.mode,'armed');assert.equal(trials.site.id,s.id)
   }
   assert.equal(h.calendar.view(firn).daily.medal,0)
   assert.equal(h.calendar.view(firn).weekly.medal,0)
 }
 assert.ok(seen.has('fh-last-lift'));assert.equal(h.rows.size,0)
 h.date(monday+native.length*DAY)
 assert.equal(h.calendar.view(firn).daily.trialId,[...seen][0])
})
test('fresh local Firnhallow marks are separate from Tarnholt, survive reload and never inherit old bests',()=>{
 const h=fixture()
 const ft=h.calendar.view(firn).daily.trialId,tt=h.calendar.view(tarn).daily.trialId
 h.finish(tarn,tt,'silver')
 const tarnBefore=h.calendar.view(tarn),snapshot=JSON.parse(h.rows.get(calendarKey))
 const oldBest='{"prior":"unchanged"}'
 h.rows.set('alpineworld.tarnholt.fieldmarks.v1',oldBest)
 // The saved Tarnholt mark was earned before Firnhallow was added.
 const restart=()=>createCalendar({store:h.store,now:h.now})
 assert.equal(restart().view(firn).daily.medal,0)
 for(const event of [{trialId:tt,medal:'gold'},{trialId:ft,medal:'none'},{},{route:0,falls:0,hits:0}]){
   assert.deepEqual(h.calendar.finish(h.calendar.begin(firn),event),[])
 }
 assert.deepEqual(h.calendar.finish({}, {trialId:ft,medal:'gold'}),[])
 assert.deepEqual(h.finish(tarn,ft,'gold'),[])
 assert.deepEqual(JSON.parse(h.rows.get(calendarKey)),snapshot)
 const token=h.calendar.begin(firn)
 assert.deepEqual(h.calendar.finish(token,{trialId:ft,medal:'bronze'}).map(m=>[m.period,m.medal]),[['daily',1],['weekly',1]])
 assert.deepEqual(h.calendar.finish(token,{trialId:ft,medal:'gold'}),[])
 h.finish(firn,ft,'gold');h.finish(firn,ft,'silver')
 assert.equal(restart().view(firn).daily.medal,3)
 assert.deepEqual(restart().view(tarn),tarnBefore)
 assert.equal(h.rows.get('alpineworld.tarnholt.fieldmarks.v1'),oldBest)
 const after=JSON.parse(h.rows.get(calendarKey))
 for(const period of ['daily','weekly']){
    assert.deepEqual(after[period].areas.tarnholt,snapshot[period].areas.tarnholt)
    assert.ok(after[period].areas.firnhallow)
 }
})
test('Firnhallow weekly cards alternate passport and best-medal points; repeat attempts cannot farm either',()=>{
 const h=fixture(),variants=new Set(),sites=firn.trials
 for(let week=0;week<2;week++){
   h.date(monday+7*week*DAY)
   const v=()=>h.calendar.view(firn).weekly
   assert.equal(v().medal,0);assert.match(v().id,/^firnhallow\/weekly\//)
   variants.add(v().variant)
   if(v().variant==='fieldStamps')assert.match(v().description,/Firnhallow trial signs/)
   for(const medal of ['bronze','gold','silver','gold'])h.finish(firn,sites[0].id,medal)
   assert.equal(v().progressText,v().variant==='fieldPoints'?'3 / 9 points':'1 / 5 different trials')
   for(const s of sites.slice(1,5))h.finish(firn,s.id,'gold')
   assert.equal(v().medal,3);assert.equal(h.calendar.view(tarn).weekly.medal,0)
 }
 assert.deepEqual(variants,new Set(['fieldStamps','fieldPoints']))
})
test('native Last Lift push-off, fall, finish and retry: only actual local medals reach its daily card',()=>{
 const s=native.find(site=>site.id==='fh-last-lift'),h=fixture()
 for(let d=0;d<10&&h.calendar.view(firn).daily.trialId!==s.id;++d)h.date(monday+(d+1)*DAY)
 assert.equal(h.calendar.view(firn).daily.trialId,s.id)
 const enter=(board)=>{
   let token=null;const marks=[]
   const trials=createTrials({store:h.store,sites:native,saveKey:firnhallowTrialSaveKey,
      onStart(){token=h.calendar.begin(firn)},
      onFinish(site,result){marks.push([result.medal,h.calendar.finish(token,{trialId:site.id,medal:result.medal})]);token=null}})
   const r={...s.start,time:0,board,contact:true,speed:0,falls:0,hits:0,crash:0}
   assert.equal(trials.arm(s.id,r),true);r.time=.3;trials.step(r,{tuck:true})
   assert.ok(token);assert.deepEqual(marks,[])
   return {r,marks,trials}
 }
 const failed=enter(false);failed.r.time+=.5;failed.r.falls++
 failed.trials.step(failed.r,{},[{...s.end,time:1,speed:18}])
 assert.deepEqual(failed.marks,[['none',[]]])
 assert.equal(h.rows.size,0)
 for(const [board,tier] of [[false,0],[true,2]]){
   const {r,marks,trials}=enter(board)
   const t0=r.time,seconds=s.thresholds[tier]-.25
   for(let i=1;i<=600;i++){
     const p=i/600;r.time=t0+p*seconds;r.d=s.start.d+p*(s.end.d-s.start.d)
     r.x=s.path(r.d).x;trials.step(r,{})
   }
   assert.equal(trials.mode,'result');assert.equal(marks.length,1)
   assert.equal(marks[0][0],tier===0?'bronze':'gold')
   assert.equal(marks[0][1].find(m=>m.period==='daily').medal,tier+1)
   assert.equal(h.calendar.view(firn).daily.medal,tier+1)
   assert.equal(h.calendar.view(tarn).weekly.medal,0)
   assert.ok(h.calendar.view(firn).weekly.medal>=1)
   assert.deepEqual(new Set(h.rows.keys()),new Set([firnhallowTrialSaveKey,calendarKey]))
 }
})
