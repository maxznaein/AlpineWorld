import test from 'node:test'
import assert from 'node:assert/strict'
import {createBoarding,lifts,grades} from '../src/boarding.js'
import {createPass} from '../src/lifts.js'
import {mountains} from '../src/trails.js'

const dt=1/120
// Run until `when` is true, or for `limit` seconds. Returns the events seen.
function run(m,when=()=>false,limit=60){
  const seen=[]
  for(let i=0;i<limit/dt&&m.phase!=='done'&&!when(m);i++)seen.push(...m.step(dt))
  return seen
}
// Bring the next carrier to `x` metres from the loading line, at the load line if the lift has one.
function bring(m,x){
  if(m.phase==='back')run(m,m=>m.phase==='hold')
  if(m.phase==='hold'){
    run(m,m=>m.can)
    assert.equal(m.press().type,'move')
    run(m,m=>m.phase==='ready')
  }
  run(m,m=>!m.spent&&m.x>=x&&m.x<x+.5)
  assert.ok(Math.abs(m.x-x)<.05,m.kind+' at '+m.x+' wanted '+x)
}
const kinds=Object.keys(lifts)
function memory(initial=null){
  let value=initial
  return {getItem:()=>value,setItem:(k,v)=>{value=v},get value(){return value}}
}

test('pressed as the carrier arrives, every lift boards perfectly and cleanly',()=>{
  for(const kind of kinds)for(const assist of [true,false]){
    const m=createBoarding({kind,assist,seed:7})
    bring(m,0)
    const e=m.press()
    assert.equal(e.type,'perfect',kind)
    assert.equal(e.clean,true)
    assert.ok(e.say.length>8,'the liftie says something')
    assert.equal(m.phase,'aboard')
    assert.equal(m.misses,0)
    const end=run(m,()=>false,5)
    assert.deepEqual(end.at(-1),{type:'done',grade:'perfect'})
    assert.equal(m.press(),null)
    // The line keeps running while the rider settles, so the picture can follow the carrier out.
    assert.ok(m.x>lifts[kind].settle*lifts[kind].speed*.5)
  }
})
test('a press inside the window but off the mark is good, then late with a jerk',()=>{
  for(const kind of kinds){
    const w=createBoarding({kind,seed:3}).win()
    assert.ok(w.perfect<w.clean&&w.clean<=w.rough&&w.perfect<w.early,kind)
    let m=createBoarding({kind,seed:3})
    bring(m,-(w.perfect+w.early)/2)
    assert.equal(m.press().type,'good',kind)
    assert.equal(m.clean,true)
    m=createBoarding({kind,seed:3})
    bring(m,(w.perfect+w.clean)/2)
    assert.equal(m.press().type,'good',kind)
    if(w.rough>w.clean){
      m=createBoarding({kind,seed:3})
      bring(m,(w.clean+w.rough)/2)
      const e=m.press()
      assert.equal(e.type,'late',kind)
      assert.equal(e.clean,false)
      assert.equal(m.phase,'aboard')
    }
  }
})
test('too early on a drag lift or a chair spends that carrier; the next comes within seconds',()=>{
  for(const kind of ['button','tbar','chair']){
    const m=createBoarding({kind,seed:11}),w=m.win()
    bring(m,-w.early-1)
    const n=m.n,at=m.t
    assert.equal(m.press().type,'early',kind)
    assert.equal(m.misses,1)
    assert.equal(m.spent,true)
    assert.notEqual(m.phase,'aboard')
    // A second press at the same hanger changes nothing.
    if(kind!=='chair'){assert.equal(m.press().type,'wait');assert.equal(m.misses,1)}
    else assert.equal(m.phase,'back')
    bring(m,0)
    assert.equal(m.n,n+1)
    assert.equal(m.misses,1,'one press, one miss')
    assert.ok(m.t-at<9,kind+' waited '+(m.t-at))
    assert.equal(m.press().type,'perfect')
  }
})
test('a cabin with closed doors only makes the rider wait',()=>{
  const m=createBoarding({kind:'gondola',seed:5}),w=m.win()
  bring(m,-w.early-.4)
  const e=m.press()
  assert.equal(e.type,'wait')
  assert.match(e.say,/doors/i)
  assert.equal(m.misses,0)
  assert.equal(m.spent,false)
  bring(m,-w.early+.05)
  assert.equal(m.press().type,'good')
  // The doors stay open for a few seconds.
  const open=(w.early+w.rough)/m.pace()
  assert.ok(open>3&&open<6,'open '+open)
})
test('too late is a miss, counted once, and the carrier leaves without the rider',()=>{
  for(const kind of kinds){
    const m=createBoarding({kind,seed:2}),w=m.win()
    bring(m,w.rough-.05)
    const seenMiss=run(m,m=>m.misses>0,2)
    assert.equal(seenMiss.at(-1).type,'miss')
    assert.ok(seenMiss.at(-1).say.length>8)
    assert.ok(m.x>w.rough&&m.x<w.rough+.1)
    assert.equal(m.misses,1,kind)
    assert.equal(m.spent,true)
    const e=m.press()
    assert.ok(!e||e.type==='wait',kind)
    assert.equal(m.misses,1)
    const seen=run(m,m=>m.x<-1&&m.phase!=='back',12)
    assert.ok(seen.some(e=>e.type==='next'))
    assert.equal(m.misses,1)
    assert.notEqual(m.phase,'aboard')
  }
})
test('the chair has two beats: wait for the chair in front, move up, then sit',()=>{
  const m=createBoarding({kind:'chair',seed:9})
  assert.equal(m.phase,'hold')
  assert.equal(m.label,'Move up')
  // The chair in front is still passing.
  assert.equal(m.can,false)
  assert.equal(m.press().type,'wait')
  assert.equal(m.phase,'hold')
  assert.equal(m.misses,0)
  run(m,m=>m.can)
  assert.ok(m.x>0&&m.x<2,'the chair in front has just gone')
  assert.match(m.hint,/Move up/)
  assert.equal(m.press().type,'move')
  assert.equal(m.phase,'move')
  assert.equal(m.press(),null)
  run(m,m=>m.phase==='ready')
  assert.equal(m.label,'Sit')
  assert.equal(m.misses,0,'the chair in front is not a miss')
  bring(m,0)
  assert.equal(m.press().type,'perfect')
  // A chair that goes by unsat sends the rider back to the wait line.
  const b=createBoarding({kind:'chair',seed:9})
  bring(b,b.win().rough-.05)
  run(b,m=>m.misses>0,2)
  assert.equal(b.phase,'back')
  run(b,m=>m.phase==='hold',3)
  assert.equal(b.phase,'hold')
})
test('after two misses the liftie slows the lift and any press gets the rider on',()=>{
  for(const kind of kinds)for(const assist of [true,false]){
    const m=createBoarding({kind,assist,seed:4}),before=m.win(),pace=m.pace()
    const seen=run(m,m=>m.misses>=2,40)
    assert.equal(m.misses,2,kind)
    assert.equal(m.slowed,true)
    assert.equal(seen.filter(e=>e.type==='slow').length,1)
    assert.ok(seen.find(e=>e.type==='slow').say.length>8)
    const after=m.win()
    assert.ok(after.early>=before.early*1.45&&after.rough>=before.rough*1.45)
    assert.ok(m.pace()<=pace*.81,'slower through the loading zone')
    // In seconds the window is at least twice as wide as it was.
    assert.ok((after.early+after.rough)/m.pace()>=1.8*(before.early+before.rough)/pace)
    // A press at any moment is enough now.
    run(m,m=>m.phase==='ready'&&!m.spent&&m.x<-after.early-.3,20)
    assert.equal(m.phase,'ready',kind)
    assert.equal(m.press().type,'queued')
    assert.match(m.hint,/liftie/)
    const end=run(m,m=>m.phase==='aboard',20)
    assert.equal(m.grade,'helped',kind)
    assert.equal(m.clean,false)
    assert.ok(end.some(e=>e.type==='helped'&&e.say))
    assert.equal(m.misses,2)
  }
})
test('nobody is left at the bottom: no press at all still ends on the lift',()=>{
  for(const kind of kinds)for(const assist of [true,false])for(const seed of [1,2,3]){
    const m=createBoarding({kind,assist,seed})
    const seen=run(m,()=>false,90)
    assert.equal(m.phase,'done',kind)
    assert.equal(m.grade,'helped')
    assert.equal(m.misses,3)
    assert.equal(seen.filter(e=>e.type==='auto').length,1)
    assert.ok(m.t<40,kind+' took '+m.t)
  }
})
test('hammering the button never locks a rider out',()=>{
  for(const kind of kinds)for(const seed of [1,2,3,4,5]){
    const m=createBoarding({kind,assist:seed%2>0,seed})
    let i=0
    for(;i<60/dt&&m.phase!=='done';i++){m.step(dt);if(i%9===0)m.press()}
    assert.equal(m.phase,'done',kind)
    assert.ok(grades.includes(m.grade))
    assert.ok(m.misses<=3)
    assert.ok(m.t<45,kind+' took '+m.t)
  }
})
test('steering assist makes the window generous',()=>{
  for(const kind of kinds){
    const on=createBoarding({kind,assist:true,seed:1}),off=createBoarding({kind,assist:false,seed:1})
    const a=on.win(),b=off.win()
    const wide=(a.early+a.rough)/on.pace(),tight=(b.early+b.rough)/off.pace()
    assert.ok(wide>=tight*1.3,kind+' '+wide+' against '+tight)
    assert.ok(tight>.6,'even without assist there is more than half a second')
    assert.ok(2*b.perfect/off.pace()>=.19,'the perfect window is hittable')
  }
  // The same press, just outside the tight window, boards with assist and misses without.
  for(const kind of ['button','chair']){
    const off=createBoarding({kind,assist:false,seed:1}),x=-off.win().early-.12
    bring(off,x)
    assert.equal(off.press().type,'early')
    const on=createBoarding({kind,assist:true,seed:1})
    bring(on,x)
    assert.equal(on.press().type,'good')
  }
})
test('carriers keep their real speed and spacing',()=>{
  const m=createBoarding({kind:'button',assist:false,seed:1})
  assert.equal(m.speed,2.4)
  assert.equal(m.gap,12)
  const x0=m.x
  const seen=run(m,m=>m.n===1,20)
  // Position is always the start plus what the line has travelled, less whole gaps.
  assert.ok(Math.abs(m.x-(x0+m.travel-m.gap))<1e-6)
  assert.ok(Math.abs(m.travel-2.4*m.t)<1e-6,'the drag line never changes speed until it is slowed')
  assert.equal(seen.filter(e=>e.type==='next').length,1)
  run(m,m=>m.n===3,40)
  assert.ok(Math.abs(m.x-(x0+m.travel-3*m.gap))<1e-6)
  // A hanger every five seconds at full speed.
  assert.ok(Math.abs(m.gap/2.4-5)<1e-9)
  // The view may give the true spacing of the hangers it draws.
  assert.equal(createBoarding({kind:'button',gap:11.8}).gap,11.8)
  // A chair passes the load line at 2.3 m/s; a cabin creeps.
  const chair=createBoarding({kind:'chair',assist:false})
  bring(chair,-1)
  assert.ok(Math.abs(chair.speed-2.3)<1e-9)
  const cabin=createBoarding({kind:'gondola',assist:false})
  bring(cabin,-1)
  assert.ok(Math.abs(cabin.speed-.7)<1e-9)
  // Between cabins the line hurries, then brakes to the creep by the time the next one is in the station.
  const far=createBoarding({kind:'gondola',assist:false})
  run(far,m=>m.n===1,30)
  run(far,m=>m.x>-6,5)
  assert.ok(far.speed>2)
  run(far,m=>m.x>=-lifts.gondola.lead,5)
  assert.ok(Math.abs(far.speed-.7)<.05,'arrives at '+far.speed)
})
test('the timing strip matches the window',()=>{
  for(const kind of kinds){
    const m=createBoarding({kind,seed:6}),k=lifts[kind]
    if(kind!=='chair')assert.equal(m.cue().at,null,'nothing on the strip while the carrier is far away')
    bring(m,-1.5*m.win().early)
    let c=m.cue()
    assert.ok(c.at>0&&c.at<c.from,kind)
    assert.equal(c.open,false)
    assert.ok(0<c.from&&c.from<c.sweet[0]&&c.sweet[0]<c.line&&c.line<c.sweet[1]&&c.sweet[1]<c.clean&&c.clean<=c.to&&c.to<1)
    bring(m,0)
    c=m.cue()
    assert.ok(Math.abs(c.at-c.line)<.02)
    assert.ok(Math.abs(c.line-k.lead/(k.lead+k.out))<1e-9)
    assert.equal(c.open,true)
    m.press()
    assert.equal(m.cue().at,null)
  }
})
test('the same seed plays the same boarding, and a programmatic board is always there',()=>{
  const trace=seed=>{
    const m=createBoarding({kind:'chair',seed}),out=[m.x]
    for(let i=0;i<40/dt&&m.phase!=='done';i++){
      for(const e of m.step(dt))out.push(e.type+':'+e.say)
      if(i%301===0){const e=m.press();if(e)out.push(e.type+':'+e.say)}
    }
    return out.join('|')+m.t.toFixed(4)
  }
  assert.equal(trace(5),trace(5))
  assert.notEqual(trace(5),trace(6))
  assert.notEqual(createBoarding({kind:'button',seed:1}).x,createBoarding({kind:'button',seed:2}).x)
  for(const kind of kinds)for(const grade of [...grades,'nonsense']){
    const m=createBoarding({kind,seed:8})
    m.step(.4)
    const e=m.force(grade)
    assert.equal(e.type,grades.includes(grade)?grade:'helped')
    assert.equal(m.phase,'aboard')
    assert.equal(m.clean,grade==='perfect'||grade==='good')
    assert.equal(m.force('perfect'),null)
    run(m,()=>false,5)
    assert.equal(m.phase,'done')
  }
  // An unknown lift rides as a chair rather than failing.
  assert.equal(createBoarding({kind:'rocket'}).kind,'chair')
  // A frame as long as the game ever allows does not skip the window.
  const slow=createBoarding({kind:'button',seed:1})
  for(let i=0;i<400&&slow.phase!=='done';i++){slow.step(.16);if(slow.cue().open)slow.press()}
  assert.ok(['perfect','good','late'].includes(slow.grade))
})
test('the lift pass counts clean boardings and still reads an old pass',()=>{
  const old='{"issued":1765432100123,"rides":{"vento":{"button":3,"tbar":0,"chair":1,"gondola":0}},"climbed":912}'
  const db=memory(old),pass=createPass(db,mountains,'k')
  assert.equal(pass.view().saved,true)
  assert.equal(pass.view().total,4)
  assert.equal(pass.view().clean,0)
  assert.equal(pass.clean(),1)
  assert.equal(pass.clean(),2)
  const again=createPass(db,mountains,'k').view()
  assert.equal(again.clean,2)
  assert.equal(again.total,4)
  assert.equal(again.climbed,912)
  // A damaged counter is dropped; the rides it sits beside are kept.
  for(const bad of [-3,1.5,'many',null,{}]){
    const v=createPass(memory(JSON.stringify({...JSON.parse(old),clean:bad})),mountains).view()
    assert.equal(v.clean,0)
    assert.equal(v.total,4)
    assert.equal(v.saved,true)
  }
  // A pass that has never been scanned can still record one.
  const fresh=createPass(memory(),mountains)
  assert.equal(fresh.clean(),1)
  assert.equal(fresh.view().total,0)
})
