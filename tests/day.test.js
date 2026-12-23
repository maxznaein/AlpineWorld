import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {conditions,hours,skies,forecastSkies,parseDay,dayKey,lights} from '../src/day.js'
import {makePack} from '../src/snowpack.js'
import {spawn,tick,step} from '../src/physics.js'
import {par,pilot} from '../src/goals.js'
import {recordKey} from '../src/save.js'

// Mean snow state over the groomed width of a run.
function snow(c){
  const sum={ice:0,soft:0,wet:0,grip:0,glide:0},o={}
  let n=0
  for(let d=100;d<c.length-70;d+=9)for(const f of [-.6,-.3,0,.3,.6]){
    c.surface(c.center(d)+f*c.half(d),d,o)
    for(const k in sum){
      assert.ok(Number.isFinite(o[k]),k)
      sum[k]+=o[k]
    }
    assert.ok(o.ice>=0&&o.ice<=1&&o.soft>=0&&o.soft<=1&&o.wet>=0&&o.wet<=1)
    assert.ok(o.grip>.3&&o.grip<1.1&&o.glide>.4&&o.glide<2.6)
    n++
  }
  for(const k in sum)sum[k]/=n
  return sum
}
const day=(hour,sky)=>({hour,sky:skies.findIndex(s=>s.id===sky)})

test('with no day chosen a mountain keeps its own conditions',()=>{
  assert.equal(conditions(mountains[0],null),null)
  const c=makeCourse(0,1)
  assert.equal(c.day,null)
  assert.equal(c.dayKey,'')
  assert.equal(c.m.temp,mountains[0].temp)
  assert.equal(c.m.weather,mountains[0].weather)
  assert.equal(makeCourse(0,0).m.light,undefined)
  const player={board:false,prefs:{assist:true}}
  assert.ok(!recordKey(c,'race',player).includes('day'))
  // The day comes before the line (the runs are reshaped: line 2, see save.js lineOf).
  assert.ok(recordKey(makeCourse(0,1,{},'race',day(3,'clear')),'race',player).endsWith('.day3-0.l2'))
  assert.ok(recordKey({...makeCourse(0,1,{},'race',day(3,'clear')),line:1},'race',player).endsWith('.day3-0'))
})
test('neighbouring pistes are seen at different hours, and nothing but the light knows it',()=>{
  mountains.forEach((m,n)=>{
    const own=m.all.map((_,r)=>makeCourse(n,r,{},'free'))
    for(const [r,c] of own.entries()){
      assert.equal(c.day,null);assert.equal(c.m.temp,m.temp);assert.equal(c.m.weather,m.weather);assert.equal(c.dayKey,'')
      if(r&&m.weather!==5)assert.notDeepEqual((c.m.light||lights[m.weather]).slice(0,8),(own[r-1].m.light||lights[m.weather]).slice(0,8),c.name+' has the light of its neighbour')
    }
  })
})

test('day keys round trip and bad ones are refused',()=>{
  for(let h=0;h<hours.length;h++)for(let s=0;s<skies.length;s++)assert.deepEqual(parseDay(dayKey({hour:h,sky:s})),{hour:h,sky:s})
  for(const bad of ['', '5-0','0-5','1','a-b',null,undefined,12])assert.equal(parseDay(bad),null)
  assert.equal(conditions(mountains[0],{hour:9,sky:0}),null)
})
test('a piste gets icier as the day goes on and new snow covers it',()=>{
  const first=snow(makeCourse(0,1,{},'free',day(0,'clear'))),late=snow(makeCourse(0,1,{},'free',day(3,'clear')))
  assert.ok(late.ice>first.ice*2,first.ice+' '+late.ice)
  const storm=makeCourse(0,1,{},'free',day(3,'snow')),dump=snow(storm)
  assert.ok(dump.ice<late.ice&&dump.soft>late.soft)
  assert.equal(storm.m.snow,mountains[0].snow+20)
  assert.equal(storm.m.snowing,true)
})
test('a thaw turns the piste to slush and the evening sets it hard',()=>{
  const noon=makeCourse(0,1,{},'race',day(2,'thaw')),last=makeCourse(0,1,{},'race',day(4,'thaw'))
  const slush=snow(noon),set=snow(last),plain=makeCourse(0,1,{},'race')
  assert.ok(slush.wet>.8&&slush.ice<.03)
  assert.ok(set.ice>.2&&set.wet<.2)
  assert.ok(noon.m.temp>0)
  // Wet snow is slow, and the bottom of the run is wetter than the top.
  assert.ok(par(noon,false)>par(plain,false)*1.04)
  const cool=conditions(mountains[0],day(1,'thaw'),500),top=cool.at(0,{}).wet,bottom=cool.at(1,{}).wet
  assert.ok(bottom>top)
})
test('a hard frost is ice from the first chair until the sun softens it',()=>{
  const dawn=snow(makeCourse(0,1,{},'free',day(0,'frost'))),noon=snow(makeCourse(0,1,{},'free',day(2,'frost')))
  assert.ok(dawn.ice>.5&&noon.ice<dawn.ice)
  assert.ok(dawn.grip<snow(makeCourse(0,1,{},'free')).grip-.1)
})
test('every mountain can be ridden in every hour and sky',()=>{
  for(const [n,m] of mountains.entries())for(let h=0;h<hours.length;h++)for(let s=0;s<skies.length;s++){
    const cond=conditions(m,{hour:h,sky:s},400)
    assert.ok(cond.notes.length&&cond.notes.every(t=>typeof t==='string'&&t.length>5))
    assert.equal(cond.set.length,lights[0].length)
    for(const [i,v] of cond.set.entries())assert.equal(typeof v,typeof lights[0][i])
    assert.ok(cond.set.filter(v=>typeof v==='string').every(v=>/^#[0-9a-f]{6}$/.test(v)),cond.set.join())
    if((h+s+n)%7)continue
    const c=makeCourse(n,(h+s)%3,{},'race',{hour:h,sky:s})
    snow(c)
    assert.ok(Number.isFinite(c.wind.mean)&&c.wind.mean>0)
    assert.ok(par(c,false)>20,m.name+' '+cond.label)
    assert.ok(par(c,true)>20,m.name+' '+cond.label+' board')
  }
})
test('polar night stays night whatever the clock says',()=>{
  const boreal=mountains.findIndex(m=>m.id==='boreal')
  for(let h=0;h<hours.length;h++)assert.equal(makeCourse(boreal,0,{},'free',day(h,'clear')).m.weather,5)
})

test('the snowpack remembers what was pressed and pushed',()=>{
  const p=makePack()
  assert.deepEqual(p.read(3,40,{}),{pack:0,pile:0})
  p.press(3,40,.4);p.push(5,42,.5)
  assert.equal(p.read(3.1,40.1,{}).pack,.4)
  assert.equal(p.read(5,42,{}).pile,.5)
  p.press(5,42,.2)
  assert.ok(p.read(5,42,{}).pile<.5)
  for(let i=0;i<20;i++)p.press(3,40,.2)
  assert.equal(p.read(3,40,{}).pack,1)
  p.settle(.5)
  assert.equal(p.read(3,40,{}).pack,.5)
  p.settle()
  assert.equal(p.size,0)
})
function descend(c,board=false,ticks=60000){
  const r=spawn(c,board),u={steer:0}
  for(let i=0;i<ticks&&!r.ended;i++){u.steer=pilot(c,r)??0;tick(r,c,u,step,true)}
  return r
}
test('a second descent rides on the tracks of the first',()=>{
  const asahi=mountains.findIndex(m=>m.id==='asahi')
  const c=makeCourse(asahi,1,{},'race'),bare=descend(c)
  // Without a snowpack the run is the same every time.
  assert.equal(descend(c).result,bare.result)
  c.pack=makePack()
  const first=descend(c)
  assert.ok(first.ended&&c.pack.size>500)
  const again=descend(c)
  assert.ok(again.ended)
  assert.notEqual(again.result,first.result)
  // The reference rider takes the same line, so most of it is packed now.
  let packed=0,n=0
  const r=spawn(c,false),u={steer:0}
  for(let i=0;i<60000&&!r.ended;i++){u.steer=pilot(c,r)??0;tick(r,c,u,step,true);if(i%60===0&&r.d>120){packed+=r.packed;n++}}
  assert.ok(packed/n>.35,String(packed/n))
})
test('slow riders sink into soft snow and a board floats better than skis',()=>{
  const asahi=mountains.findIndex(m=>m.id==='asahi')
  const c=makeCourse(asahi,3,{},'free')
  // Find a soft spot on the itinerary and hold a rider there at two speeds.
  let spot=null
  const o={}
  for(let d=200;d<c.length-100&&!spot;d+=3)if(c.surface(c.center(d),d,o).soft>.8)spot=d
  assert.ok(spot)
  function sinkAt(speed,board){
    const r=spawn(c,board)
    for(let i=0;i<240;i++){
      r.d=spot;r.x=c.center(spot);r.y=r.ground=c.heightAt(r.x,r.d);r.speed=speed;r.contact=true;r.yaw=0
      tick(r,c,{steer:0},step,true)
    }
    return r.sink
  }
  const slow=sinkAt(3,false),fast=sinkAt(20,false),board=sinkAt(10,true),skis=sinkAt(10,false)
  assert.ok(slow>.12&&fast<slow*.6,slow+' '+fast)
  assert.ok(board<skis)
})
test('fog, storm and peak glow have codes of their own and leave the old five alone',()=>{
  assert.deepEqual(forecastSkies.slice(0,5),skies)
  assert.equal(forecastSkies.length,8)
  for(let hour=0;hour<hours.length;hour++)for(let sky=0;sky<8;sky++){
    const key=dayKey({hour,sky})
    assert.equal(key,sky<5?hour+'-'+sky:hour+'-k'+sky)
    assert.deepEqual(parseDay(key),{hour,sky})
  }
  for(const bad of ['0-5','0-k4','0-k8','5-k5','k5'])assert.equal(parseDay(bad),null)
})
