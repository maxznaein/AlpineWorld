import test from 'node:test'
import assert from 'node:assert/strict'
import {challengeSites,beginChallenge,stepChallenge,medalFor} from '../src/tarnholt-challenges.js'
import {fieldTick} from '../src/tarnholt-field-days.js'
import {cardView,createTrials} from '../src/tarnholt-trials.js'
const catalogue=challengeSites(),field=k=>catalogue.find(s=>s.kind===k)
const rider=(p,t=0,more={})=>({...p,time:t,contact:true,speed:0,edge:0,slip:0,skid:0,falls:0,...more})
// Reducer fixtures exercise missed stations and invalid runs separately from
// the full-physics golds in robot-tarnholt. No test hooks in production code.
function fixture(k){
 const s=field(k),a=beginChallenge(s,rider(s.start))
 function tick(r,peers=[]){
   const dt=r.time-a.last.t,ds=Math.hypot(r.x-a.last.x,r.d-a.last.d)
   const result=fieldTick(a,r,peers,ds,dt)
   a.last={x:r.x,d:r.d,t:r.time};return result
 }
 function station(i,opts={},peers=[]){
   const q=s.gates[i];return tick(rider(q,a.last.t+1,opts),peers)
 }
 const finish=(opts={})=>tick(rider(s.end,a.last.t+1,opts))
 return {s,a,station,tick,finish}
}
test('all ten challenge names and inclusive bronze/silver/gold targets match the approved field card',()=>{
 const expected=[['Village Slalom',12,17,20],['Powder Explorer',3,6,10],['Perfect Parking',2,4,5],['Airborne Alpine',1,3,5],['Scenic Route',2,4,6],['Carving Master',5,10,20],['Mountain Messenger',1,2,3],['Snowflake Chase',10,20,30],['Gentle Giant',1,2,3],['Tarnholt Together',1,3,5]]
 assert.deepEqual(catalogue.slice(12).map(s=>[s.name,...s.thresholds]),expected)
 for(const s of catalogue.slice(12)){const t=createTrials(),r=rider(s.start);assert.ok(t.arm(s.id,r));assert.ok(cardView(t).includes(s.name));assert.equal(medalFor(s,0),'none')}
})
test('gate misses do not count on retry, discovery marks and flakes only count once',()=>{
 for(const k of ['village','powder','flakes']){
   const {s,a,station,tick}=fixture(k),q=s.gates[0]
   tick(rider({x:q.x+30,d:q.d+.5},1));station(0);station(0);assert.equal(a.field.points,0)
   station(1);station(1);assert.equal(a.field.points,1)
 }
})
test('parking and viewpoints require genuine stops or dwell; no medal for just passing',()=>{
 for(const k of ['parking','scenic']){
   const {a,station}=fixture(k);station(0,{speed:9});assert.equal(a.field.points,0)
   station(0,{speed:0,contact:false});assert.equal(a.field.points,0)
   station(0,{speed:0});station(0,{speed:0});assert.equal(a.field.points,1)
 }
})
test('Gentle Giant lets beginners finish after falling; silver and gold differ by checkpoint completeness',()=>{
 for(const [falls,miss,score] of [[1,false,1],[0,true,2],[0,false,3]]){
   const {s,station,finish}=fixture('gentle')
   s.gates.forEach((g,i)=>station(i,{x:g.x+(i===1&&miss?99:0),falls}))
   assert.equal(finish({falls}).score,score)
 }
})
test('messenger carries between the actual lower-village clusters; missing pickups and falls cap the medal',()=>{
 for(const [falls,n,score] of [[0,3,3],[1,3,2],[0,1,1]]){
   const {s,station,finish}=fixture('messenger')
   assert.ok(s.start.d>3800&&s.start.x<0&&s.end.x>100)
   s.gates.forEach((g,i)=>station(i,{x:g.x+(i>=n&&i<3?55:0),falls}))
   assert.equal(finish({falls}).score,score)
 }
})
test('Tarnholt Together rejects absent or same-lane friends and checks the role at each paired station',()=>{
 const {s,a,station}=fixture('crew'),q=s.gates[0],w=Math.hypot(1,q.slope),x=q.x+4*w
 station(0,{x});station(0,{x},[{x,d:q.d}]);station(0,{x,speed:7},[{x:q.x-4*w,d:q.d}])
 assert.equal(a.field.points,0)
 station(0,{x,speed:4},[{x:q.x-4*w,d:q.d}]);assert.equal(a.field.points,1)
})
test('a crash landing is never a clean jump; linking restarts after a broken carve',()=>{
 const {s,a,tick}=fixture('landings')
 tick(rider({...s.start,d:s.start.d+1},.2,{contact:false,air:.2,jump:.2}))
 tick(rider({...s.start,d:s.start.d+3},.5,{falls:1,crash:1}));assert.equal(a.field.points,0)
 const z=fixture('carving');let d=z.s.start.d
 for(const dir of [1,-1,1]){d+=9;z.tick(rider(z.s.path(d),z.a.last.t+1,{edge:.65*dir}))}
 assert.equal(z.a.field.chain,3);z.tick(rider(z.s.path(++d),z.a.last.t+1,{skid:.8}))
 assert.equal(z.a.field.chain,0);assert.equal(z.a.field.points,3)
})
test('new trials still reject teleports and preserve closed results',()=>{
 const s=field('gentle'),r=rider(s.start),a=beginChallenge(s,r)
 const done=stepChallenge(a,rider(s.end,.01));assert.equal(done.medal,'none');assert.equal(stepChallenge(a,r),done)
})

