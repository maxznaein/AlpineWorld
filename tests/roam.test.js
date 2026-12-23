import test from 'node:test'
import assert from 'node:assert/strict'
import {createRoam,loadLog,unlocked,ownSky,liftsAt,logKey} from '../src/roam.js'
import {roamKey} from '../src/config.js'
import {makeCourse,mountains} from '../src/trails.js'
import {hours,skies,parseDay,conditions} from '../src/day.js'
import {liftFor,liftNames} from '../src/lifts.js'
import {makePack} from '../src/snowpack.js'

function memory(initial={}){
  const data={...initial}
  return {getItem:k=>k in data?data[k]:null,setItem:(k,v)=>{data[k]=String(v)},data}
}
const broken={getItem(){throw Error('denied')},setItem(){throw Error('denied')}}

test('free roam opens only when the story has been won',()=>{
  assert.equal(roamKey,'alpineworld.roam.v1')
  assert.equal(unlocked(memory()),false)
  for(const v of ['0','true','yes','',' 1','{"won":true}'])assert.equal(unlocked(memory({[roamKey]:v})),false,v)
  assert.equal(unlocked(memory({[roamKey]:'1'})),true)
  assert.equal(unlocked(broken),false)
  assert.equal(unlocked(null),false)
  assert.equal(createRoam(memory()).open(),false)
  assert.equal(createRoam(memory({[roamKey]:'1'})).open(),true)
  // Reading the lock never writes anything.
  const db=memory()
  createRoam(db).open()
  assert.deepEqual(db.data,{})
})

test('a day runs from first chair to last lift, one hour a lap',()=>{
  const db=memory(),roam=createRoam(db)
  assert.equal(roam.on,false)
  assert.equal(roam.view().on,false)
  assert.equal(roam.lap({drop:300}),true)
  assert.equal(roam.lift('chair'),false)
  assert.equal(roam.finish(),null)
  const first=roam.begin({n:0})
  assert.equal(roam.on,true)
  assert.deepEqual([first.hour,first.clock,first.label,first.laps,first.vertical,first.left],[0,'08:40','First chair',0,0,5])
  let vertical=0
  for(let i=0;i<hours.length;i++){
    const v=roam.view(),c=makeCourse(0,i,{},'free',parseDay(v.day))
    assert.equal(v.hour,i)
    assert.equal(v.clock,hours[i].clock)
    assert.equal(c.day.day.hour,i)
    vertical+=c.drop
    const over=roam.lap({n:0,r:i,drop:c.drop,top:20+i,falls:i%2})
    assert.equal(over,i===hours.length-1)
    assert.equal(roam.view().laps,i+1)
    assert.equal(roam.view().vertical,vertical)
    if(!over)assert.equal(roam.lift(liftFor(c)),true)
  }
  const end=roam.view()
  assert.equal(end.over,true)
  assert.equal(end.clock,'16:20')
  // The lifts have closed: nothing more is counted.
  assert.equal(roam.lift('chair'),false)
  assert.equal(roam.lap({drop:999}),true)
  const s=roam.finish()
  assert.equal(roam.on,false)
  assert.deepEqual([s.runs,s.vertical,s.top,s.falls,s.rides,s.full],[5,vertical,24,2,4,true])
  assert.deepEqual(s.lifts,{button:1,tbar:0,chair:2,gondola:1})
  assert.deepEqual(s.peaks,[0])
  assert.deepEqual([s.from,s.until],['08:40','16:20'])
  assert.deepEqual(s.totals,{days:1,runs:5,vertical,saved:true})
  assert.deepEqual(JSON.parse(db.data[logKey]),{days:1,runs:5,vertical})
  assert.equal(roam.finish(),null)
})

test('the weather is the mountain’s own unless the rider set a snow report',()=>{
  const roam=createRoam(memory())
  for(const [n,m] of mountains.entries()){
    const v=roam.begin({n})
    assert.equal(v.own,true)
    assert.equal(v.sky,ownSky(m))
    assert.equal(skies[v.sky].id,m.weather===3?'snow':'clear',m.name)
    assert.ok(conditions(m,parseDay(v.day)),m.name)
  }
  // Asahi is the mountain where it is always snowing.
  assert.equal(roam.begin({n:3}).weather,'Snowing')
  const set=roam.begin({n:3,sky:3})
  assert.deepEqual([set.own,set.sky,set.day,set.weather],[false,3,'0-3','Spring thaw'])
  for(const junk of [9,-1,1.5,'2',NaN])assert.equal(roam.begin({n:0,sky:junk}).own,true)
  for(const junk of [mountains.length,-1,1.5,'2',undefined])assert.equal(roam.begin({n:junk}).n,0)
})

test('a roam can wander to another mountain and the clock keeps running',()=>{
  const roam=createRoam(memory())
  roam.begin({n:0})
  roam.lap({n:0,r:1,drop:431,top:28})
  roam.lift('chair')
  assert.equal(roam.dayAt(0),'1-0')
  assert.equal(roam.dayAt(3),'1-2')
  roam.go(3)
  const v=roam.view()
  assert.deepEqual([v.n,v.hour,v.day,v.laps,v.vertical],[3,1,'1-2',1,431])
  roam.lap({n:3,r:0,drop:200})
  roam.go(8)
  assert.equal(roam.view().day,'2-0')
  const s=roam.finish()
  assert.deepEqual(s.peaks,[0,3])
  assert.deepEqual([s.runs,s.vertical,s.full,s.until],[2,631,false,'10:30'])
  // A chosen sky travels with the rider.
  roam.begin({n:0,sky:4})
  roam.go(3)
  assert.equal(roam.view().day,'0-4')
  // Roam again starts a new day where the last one ended, same report.
  roam.finish()
  const again=roam.again()
  assert.deepEqual([again.n,again.hour,again.day,again.laps],[3,0,'0-4',0])
})

test('every base offers its own lift first, then the chair and the gondola',()=>{
  for(const n of mountains.keys())for(let r=0;r<5;r++){
    const c=makeCourse(n,r,{},'free'),list=liftsAt(c)
    assert.equal(list[0],liftFor(c))
    assert.equal(new Set(list).size,list.length)
    assert.ok(list.includes('chair')&&list.includes('gondola'))
    assert.ok(list.every(k=>liftNames[k]))
    // A drag lift is only offered where its line is built.
    const expectedTow=n<12?r===0||r===4:true
    assert.equal(list.some(k=>k==='button'||k==='tbar'),expectedTow)
    assert.equal(!!c.tow,expectedTow)
    if(n>=12)assert.equal(c.length-c.tow.d1,28)
  }
})

test('the all-time log adds up and rejects junk',()=>{
  const db=memory(),roam=createRoam(db)
  roam.begin({n:1})
  // A day with nothing skied leaves no trace.
  roam.stop()
  assert.equal(db.data[logKey],undefined)
  roam.begin({n:1})
  roam.lap({drop:300.4,top:19,falls:1})
  roam.lap({drop:-50,top:NaN,falls:-3})
  roam.lap({drop:Infinity,top:'fast',falls:null})
  assert.deepEqual([roam.view().vertical,roam.view().top,roam.view().falls],[300,19,1])
  roam.stop()
  assert.deepEqual(JSON.parse(db.data[logKey]),{days:1,runs:3,vertical:300})
  const next=createRoam(db)
  next.begin({n:2});next.lap({drop:500});next.finish()
  assert.deepEqual(next.totals(),{days:2,runs:4,vertical:800,saved:true})
  for(const junk of ['','null','[]','7','"x"','{','{"days":1}','{"days":-1,"runs":2,"vertical":3}','{"days":1.5,"runs":2,"vertical":3}',
    '{"days":"1","runs":2,"vertical":3}','{"days":3,"runs":2,"vertical":30}','{"days":1,"runs":2,"vertical":1e99}','{"days":1,"runs":2,"vertical":null}']){
    const v=loadLog(memory({[logKey]:junk}))
    assert.deepEqual(v,{days:0,runs:0,vertical:0,saved:false},junk)
  }
  assert.deepEqual(loadLog(memory()),{days:0,runs:0,vertical:0,saved:true})
  assert.deepEqual(loadLog(broken),{days:0,runs:0,vertical:0,saved:false})
  // Storage that refuses to save does not stop the day.
  const dry=createRoam(broken)
  dry.begin({n:0});dry.lap({drop:400})
  const s=dry.finish()
  assert.deepEqual(s.totals,{days:1,runs:1,vertical:400,saved:false})
  // The log is the only key free roam ever writes.
  assert.deepEqual(Object.keys(db.data),[logKey])
})

test('your tracks stay on a run through the day and are groomed overnight',()=>{
  const roam=createRoam(memory())
  // Outside a roam the pack is passed straight through.
  const loose=makePack()
  assert.equal(roam.snow('0-1',loose),loose)
  roam.begin({n:0})
  const first=makePack()
  assert.equal(roam.snow('0-1',first),first)
  first.press(3,200,.8)
  first.push(5,210,.6)
  roam.lap({r:1,drop:431})
  // The same run an hour later: the same snow, a little skied over.
  const later=roam.snow('0-1',makePack())
  assert.equal(later,first)
  assert.ok(Math.abs(later.read(3,200).pack-.6)<1e-9)
  assert.ok(Math.abs(later.read(5,210).pile-.45)<1e-9)
  // Another run has its own snow.
  const other=makePack()
  assert.equal(roam.snow('0-2',other),other)
  assert.equal(other.size,0)
  // Falling snow fills tracks in faster.
  roam.begin({n:3})
  const deep=makePack()
  roam.snow('3-0',deep)
  deep.press(0,100,1)
  roam.lap({drop:200})
  assert.ok(Math.abs(roam.snow('3-0',makePack()).read(0,100).pack-.4)<1e-9)
  // A new day starts on fresh corduroy, even if the old pack is handed back.
  roam.finish()
  roam.again()
  assert.equal(roam.snow('3-0',deep),deep)
  assert.equal(deep.size,0)
})
