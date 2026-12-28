import test from 'node:test'
import assert from 'node:assert/strict'
import {courseLifts,createRideMap,networkFix,readNetwork,viewBearing} from '../src/ride-map.js'
import {openMountains} from '../src/open-firnhallow.js'
import {makeCourse} from '../src/trails.js'
const p=(x,d)=>({x,d}),id={x:0,y:0,z:0,w:1}
// A test fixture, never registered in the mountain picker or any save.
const split={pistes:[
  {id:'meadow',name:'Meadow',level:'green',points:[p(0,0),p(0,50)],junctions:['fork']},
  {id:'crags',name:'Crags',level:'red',points:[p(0,50),p(20,95)],junctions:['fork']},
  {id:'willow',name:'Willow',level:'blue',points:[p(0,50),p(-20,100)],junctions:['fork']},
  {id:'overpass',name:'Skyway',points:[p(-20,45),p(25,45)]}
],junctions:[{id:'fork',name:'Split Rock',x:0,d:50}],lifts:[
  {name:'Village chair',base:p(-20,103),top:p(0,7)},{name:'East gondola',base:p(24,96),top:p(4,4)}
]}
test('Graph only connects explicit junctions and selects exits in the viewing direction',()=>{
  const n=readNetwork(split),fix=networkFix(n,p(0,30),p(0,1),'meadow')
  assert.equal(fix.piste,'Meadow');assert.match(fix.ahead,/Split Rock · 20 m → Crags \/ Willow/);assert.doesNotMatch(fix.ahead,/Skyway/)
  assert.match(networkFix(n,p(0,30),p(0,-1),'meadow').ahead,/to the top/)
  const back=networkFix(n,p(14,82),p(0,-1),'crags')
  assert.match(back.ahead,/Split Rock.*Meadow/);assert.doesNotMatch(back.ahead,/Willow/)
})
test('Live map reads data, never splices fixtures into legacy mountains, and resolves nearest lift by base not cable',()=>{
  const n=readNetwork(split)
  assert.equal(networkFix(n,p(-18,99),p(0,1),'willow').lift.name,'Village chair')
  assert.equal(networkFix(n,p(17,93),p(0,1),'crags').lift.name,'East gondola')
  assert.equal(networkFix(n,p(17,93),p(0,1),'crags').piste,'Crags')
  assert.equal(readNetwork({pistes:[]}),null)
  assert.equal(readNetwork({...split,pistes:[{id:0,points:[p(0,0),p(0,0)]}]}),null)
})
test('The view arrow reads the camera quaternion including reverse and straight down fallback',()=>{
  assert.deepEqual(viewBearing(id),p(-0,1))
  assert.ok(viewBearing({x:0,y:1,z:0,w:0}).d<-.99)
  assert.ok(viewBearing({x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2}).x<-.99)
  assert.ok(viewBearing({x:Math.SQRT1_2,y:0,z:0,w:Math.SQRT1_2},Math.PI/2).x>.99)
})
test('Ordinary closest bases use course tow, gondola and actual chair plan coordinates',()=>{
  const c=makeCourse(0,0,{},'free'),chair={nodes:[p(7,30),p(8,210)]}
  const a=courseLifts(c,chair)
  assert.deepEqual(a.map(x=>x.name),['Gondola','Chairlift','Button lift'])
  assert.deepEqual(a[0].base,c.lift.M);assert.deepEqual(a[1].base,p(8,210));assert.equal(a[2].base.d,c.tow.d1)
})
test('Existing piste positions include across-slope offset; section, direction and distance update without rebuilding the art',()=>{
  const c=makeCourse(0,0,{},'free'),r={x:0,d:0},camera={position:{x:0,z:0},quaternion:id}
  let calls=0,enabled=true,summit=false
  const map=createRideMap(()=>enabled?{c,r,summit,world:{camera},courses:()=>{calls++;return [c]}}:null)
  const a=map(),mark=str=>str.match(/data-live-fix transform="([^"]+)"/)[1]
  assert.match(a,/data-ride-nav/);assert.match(a,/0 m down · centre line/)
  assert.match(a,/data-nav-base/);assert.match(a,/Looking toward the valley/);assert.doesNotMatch(a,/data-do=/)
  r.x=4;assert.notEqual(mark(map()),mark(a))
  r.d=c.length*.6;r.x=c.center(r.d);camera.quaternion={x:0,y:1,z:0,w:0}
  assert.match(map(),/Looking toward the summit/);assert.notEqual(mark(map()),mark(a));assert.equal(calls,1)
  summit=true;assert.match(map(),/Summit trail board · Suncrest/)
  enabled=false;assert.equal(map(),null,'falls back to the existing phone screen when not enabled')
})
test('Open mountain uses shared metres and moving passenger position, not stale ski state',()=>{
  const c={m:{name:'Practice <Fork>',openMountain:split}},r=p(0,30),cam={position:{x:19,z:-96},quaternion:id}
  let lift=false
  const map=createRideMap(()=>({c,r,onLift:lift,world:{camera:cam},courses:()=>{throw Error('unused')}}))
  const first=map();assert.match(first,/Practice &#60;Fork&#62;/);assert.match(first,/20 m → Crags \/ Willow/);assert.doesNotMatch(first,/Skyway · /)
  lift=true;const second=map();assert.match(second,/On the lift/);assert.match(second,/East gondola · 5 m right/)
})

for(const map of openMountains)test('on the open mountain the map shows its own pistes, and names the one the rider is on: '+map.name,()=>{
  const c=map.openCourse(),rider={x:c.center(600),d:600,yaw:0},camera={position:{x:rider.x,z:-600},quaternion:{x:0,y:0,z:0,w:1}}
  c.follow({...rider,time:1})
  const html=createRideMap(()=>({c,world:{camera},r:rider,courses:()=>[]}))()
  assert.equal(html.match(/<polyline/g).length,c.m.pistes.length+c.m.lifts.length)
  assert.ok(html.includes(c.name))
  assert.doesNotMatch(html,/NaN|undefined/)
  assert.match(html,/viewBox="0 0 1000 950"/)
})
test('Every distance on the live map is written in the units it is given',()=>{
  const feet=m=>Math.round(m*3.28084)+' ft',cam={position:{x:19,z:-96},quaternion:id}
  const open=createRideMap(()=>({c:{m:{name:'Fork',openMountain:split}},r:p(0,30),world:{camera:cam},courses:()=>[]}))(undefined,feet)
  assert.match(open,/66 ft → Crags/);assert.doesNotMatch(open,/\d m\b/)
  const c=makeCourse(0,0,{},'free'),piste=createRideMap(()=>({c,r:{x:c.center(100)+4,d:100},world:{camera:cam},courses:()=>[c]}))(undefined,feet)
  assert.match(piste,/328 ft down · 13 ft right/);assert.doesNotMatch(piste,/\d m (down|left|right|uphill|downhill)/)
})
