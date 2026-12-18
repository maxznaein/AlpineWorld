import test from 'node:test'
import assert from 'node:assert/strict'
import {createGovernor,rungs,rungOf,worst,firstRung,slowAt,smoothAt} from '../src/governor.js'

const run=(g,ms,seconds)=>{let r=g.rung;for(let t=0;t<seconds*1000;t+=ms)r=g.feed(ms);return r}

test('Each rung is cheaper than the one before, and the four hand settings are among them',()=>{
  assert.equal(rungs.length,6)
  for(let i=1;i<rungs.length;i++){
    assert.ok(rungs[i].pixels<rungs[i-1].pixels)
    assert.ok(rungs[i].shadow<=rungs[i-1].shadow)
    assert.ok(rungs[i].detail<=rungs[i-1].detail)
  }
  assert.deepEqual(rungOf,{ultra:0,high:1,medium:2,eco:4})
  assert.equal(rungs[rungOf.high].pixels,2360000,'High is what it was')
  assert.equal(rungs[rungOf.eco].pixels,770000,'Battery is what it was')
  assert.equal(rungs[rungOf.eco].shadow,0)
  assert.equal(rungs[worst].name,'Minimum')
  assert.ok(slowAt>smoothAt)
})

test('Automatic starts lower on a touch screen and where it settled last time',()=>{
  assert.equal(firstRung(),1)
  assert.equal(firstRung({touch:true}),2)
  assert.equal(firstRung({touch:true,saved:4}),4)
  assert.equal(firstRung({saved:0}),1,'never Ultra by itself')
  assert.equal(firstRung({saved:99}),1)
  assert.equal(firstRung({touch:true,saved:'3'}),2)
})

test('A smooth device stays where it is',()=>{
  const g=createGovernor({start:1})
  assert.equal(run(g,16.7,30),1)
  assert.equal(run(g,8.3,30),1,'a 120 Hz screen too')
})

test('A tablet at 20 frames a second is stepped down within a second or so, and keeps going down while it is slow',()=>{
  const g=createGovernor({start:2})
  assert.equal(run(g,50,1.2),4,'two rungs at once when it is very slow')
  assert.equal(run(g,50,3),worst)
  assert.equal(run(g,50,10),worst,'and stops at the bottom')
  const mild=createGovernor({start:1})
  assert.equal(run(mild,28,1.2),2,'one rung when it is only a little slow')
  assert.equal(run(mild,16.7,20),2,'and it holds there once it is smooth')
})

test('One long frame is a stall and is ignored; a crawl is not',()=>{
  const g=createGovernor({start:1})
  run(g,16.7,2);g.feed(900);g.feed(2500)
  assert.equal(run(g,16.7,3),1)
  g.feed(-5);g.feed(NaN);g.feed(0)
  assert.equal(g.rung,1)
  const crawl=createGovernor({start:1})
  for(let i=0;i<3;i++)crawl.feed(600)
  assert.equal(crawl.rung,3)
  for(let i=0;i<12;i++)crawl.feed(600)
  assert.equal(crawl.rung,worst)
})

test('A hitch in a smooth run does not cost a rung',()=>{
  const g=createGovernor({start:1})
  for(let i=0;i<600;i++)g.feed(i%30===0?120:16.7)
  assert.equal(g.rung,1)
})

test('A better picture is only tried between runs, after a long smooth spell, and not again once it failed',()=>{
  const g=createGovernor({start:4,best:1})
  run(g,16.7,3)
  assert.equal(g.rest(),4,'three seconds is not long enough')
  assert.equal(run(g,16.7,12),4,'never steps up in the middle of a run')
  assert.equal(g.rest(),3)
  // It cannot hold rung 3: straight back down, and 3 is not tried again.
  assert.equal(run(g,30,2),4)
  assert.equal(g.ceiling,4)
  run(g,16.7,20)
  assert.equal(g.rest(),4)
  // A device that can hold it climbs one rung a run up to the best allowed.
  const good=createGovernor({start:5,best:1})
  const seen=[]
  for(let i=0;i<8;i++){run(good,16.7,10);seen.push(good.rest())}
  assert.deepEqual(seen,[4,3,2,1,1,1,1,1])
})

test('A setting picked by hand is held exactly, and automatic can be switched back on',()=>{
  const g=createGovernor({start:rungOf.ultra,best:rungOf.ultra})
  assert.equal(g.rung,0)
  g.set(rungOf.eco,rungOf.eco)
  assert.equal(g.rung,4)
  run(g,16.7,30)
  assert.equal(g.rest(),4,'a hand setting never climbs')
  g.set(2,1)
  assert.equal(g.rung,2)
  run(g,16.7,10)
  assert.equal(g.rest(),1)
  for(const bad of [{start:-1},{start:99},{start:'x'},{best:7},{}])assert.ok(createGovernor(bad).rung>=0)
  assert.equal(createGovernor({start:0,best:1}).rung,1,'automatic never starts above its best')
})

// A device as the governor sees it: the graphics cost `cost[rung]` ms a frame and
// the screen shows a frame every `period` ms, so a frame takes whole periods.
// Every frame is drawn and timed; `beat` hears the same frames' timestamps.
function ride(g,period,cost,seconds,t0=0){
  let t=t0
  while(t<t0+seconds*1000){
    const gap=Math.max(1,Math.ceil(cost[g.rung]/period-1e-9))*period
    t+=gap;g.beat(t);g.feed(gap)
  }
  return t
}
const light=[12,10,8,6,5,4],heavy=[40,30,24,18,14,10],slower=[60,45,35,25,15,10]
test('60 Hz, light: stays where it starts and keeps it',()=>{
  const g=createGovernor({start:2,best:1})
  ride(g,16.7,light,20)
  assert.equal(g.rung,2);assert.equal(g.capped,false);assert.equal(g.keep,2)
})
test('60 Hz, heavy: a steady 30 a second that a cheaper picture can beat is stepped down to the smooth rung and kept',()=>{
  const g=createGovernor({start:2,best:1})
  ride(g,16.7,heavy,20)
  assert.equal(g.rung,4,'the first rung that holds 60')
  assert.equal(g.capped,false)
  assert.equal(g.keep,4,'and that is remembered')
})
test('30 Hz cap (Low Power Mode), light: not driven down to Minimum, and nothing is saved from it',()=>{
  const g=createGovernor({start:2,best:1})
  const seen=new Set()
  let t=0
  for(let i=0;i<20;i++){t=ride(g,33.3,light,1,t);seen.add(g.rung);assert.equal(g.keep,2,'the next launch still starts at Medium')}
  assert.equal(g.capped,true)
  assert.equal(g.rung,2,'back to where it was once the cap is known')
  t=ride(g,33.3,light,30,t)
  assert.equal(g.rung,2,'and it holds there')
  // Between runs it may try a better picture: 30 a second is smooth for a capped screen.
  assert.equal(g.rest(),1)
  ride(g,33.3,light,10,t)
  assert.equal(g.rung,1,'and holds it')
  assert.equal(g.keep,2,'a capped session still leaves the saved rung alone')
})
test('30 Hz cap, heavy: steps down until it keeps the 30, then stops short of Minimum',()=>{
  const g=createGovernor({start:2,best:1})
  ride(g,33.3,slower,30)
  assert.equal(g.capped,true)
  assert.equal(g.rung,4,'the first rung that keeps pace with the cap')
  assert.equal(g.keep,2,'not saved for a launch without the cap')
  // Without the cap known, 33 ms frames alone would have gone on to Minimum.
  assert.equal(run(createGovernor({start:4,best:1}),33.3,3),worst)
})
test('The cap lifts when quick frames come back (Low Power Mode switched off)',()=>{
  const g=createGovernor({start:2,best:1})
  let t=ride(g,33.3,light,10)
  assert.equal(g.capped,true)
  ride(g,16.7,light,2,t)
  assert.equal(g.capped,false)
  assert.equal(g.keep,g.rung)
  // Paused frames and hidden pages say nothing about the pace.
  const h=createGovernor({start:2});h.beat(0);h.beat(5000);h.beat(NaN);h.beat(-1)
  assert.equal(h.capped,false);assert.equal(h.rung,2)
})
// Safari stamps a frame with the time its update ran, not the vsync: under a
// 30 Hz cap a frame a few ms late is followed by a short gap. Seeded lateness.
function late(g,{jitter,spike=0,every=Infinity,seconds,seed=1}){
  let s=seed,t=1000,prev=1000,hi=-1
  const rnd=()=>(s=(s*1103515245+12345)%2147483648)/2147483648
  for(let k=1;k<seconds*30;k++){
    const t1=1000+k*33.333+(k%every===0?spike:rnd()*jitter),ms=t1-prev
    prev=t=t1;g.beat(t);g.feed(ms)
    // The worst rung once the cap is known (before it, steps are taken and then undone).
    if(g.capped)hi=Math.max(hi,g.rung)
  }
  return {hi}
}
test('30 Hz cap with late frames: the jitter is not taken for quick frames or a faster pace',()=>{
  for(const jitter of [0,2,5,8,10,14]){
    const g=createGovernor({start:1,best:1}),{hi}=late(g,{jitter,seconds:180})
    assert.equal(g.capped,true,'jitter '+jitter)
    assert.equal(g.rung,1,'back at High and held, jitter '+jitter)
    assert.equal(hi,1,'never stepped down once the cap is known, jitter '+jitter)
    assert.equal(g.keep,1,'nothing worse saved, jitter '+jitter)
  }
  // Steady frames with now and then one frame very late (a GC pause, a touch handler).
  for(const spike of [4,7.5,8,9,12,20]){
    const g=createGovernor({start:1,best:1}),{hi}=late(g,{jitter:1,spike,every:600,seconds:300})
    assert.equal(g.capped,true,'spike '+spike);assert.equal(g.rung,1,'spike '+spike)
    assert.equal(hi,1,'spike '+spike);assert.equal(g.keep,1,'spike '+spike)
  }
})
test('A 60 Hz screen that misses the vsync on most frames is not taken for a cap',()=>{
  for(const p of [.3,.5,.7]){
    let s=7,t=0;const rnd=()=>(s=(s*1103515245+12345)%2147483648)/2147483648
    const g=createGovernor({start:1,best:1})
    for(let i=0;i<60*45;i++){const gap=rnd()<p?33.33:16.67;t+=gap;g.beat(t);g.feed(gap);assert.equal(g.capped,false,'p '+p)}
    assert.equal(g.rung,worst);assert.equal(g.keep,worst,'and where it ends is remembered')
  }
})
