// A fall as it should look, in the order it happens: a grab for balance,
// down the way it went wrong, a slide that slows, a rest, and an unhurried
// get-up; a ski that comes off slides, digs in and stops, and is walked to.
// The distances and times are the ones asked for, measured from real ticks.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step,tumble} from '../src/physics.js'
import {values,pose,skid} from '../src/crash.js'
import {Rider,defaultSkier,defaultBoard} from '../src/rider.js'
import {colliders,contact} from '../src/solids.js'
import {roamRide} from '../src/roam.js'
import {propsOf} from '../src/scenery.js'
import {solidsOf} from '../src/signage.js'
import {shots} from '../src/audio-mix.js'

const kmh=v=>v/3.6
const blue=[0,5,400],red=[0,1,300]   // ordinary pitches: about 1 in 5 and 1 in 4
// A rider set down at a spot on a run, settled on the snow at a speed (or
// `air` s after being set down, still in the air), and put down by `how`.
// `before(r)` is called on the last riding tick, just before the fall starts.
function fall(how,{at=blue,board=false,side=1,quick=false,mode='free',air=0,falls=0,solids=false,before=null}={}){
  const [ci,cj,d0]=at,c=makeCourse(ci,cj,{},mode),r=spawn(c,board),u=still(),events=[]
  if(solids)c.solids=colliders(c,propsOf(c),solidsOf(c))
  r.time=5;r.d=d0;r.x=c.center(d0);r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(d0);r.speed=how.speed
  if(air)for(let i=0;i<120*air;i++)tick(r,c,u,step,true)
  else for(let i=0,on=0;i<1200&&on<60;i++){r.speed=how.speed;tick(r,c,u,step,true);on=r.contact?on+1:0}
  r.speed=how.speed;r.quickup=quick;r.falls=falls
  const emit=(n,v)=>events.push([n,v,r.time])
  before?.(r)
  tumble(r,side,emit,how)
  const from={length:r.length,time:r.time}
  // Run until `until(r)` or for `seconds`; `input(r)` gives the controls each tick.
  const run=(seconds,input=null,until=null,each=null)=>{
    for(let i=0;i<120*seconds&&!(until&&until(r));i++){
      Object.assign(u,{steer:0,brake:false,tuck:false,jump:false},input?.(r))
      tick(r,c,u,step,true,emit)
      each?.(r)
    }
  }
  return {c,r,u,events,run,from}
}
const phase=p=>r=>r.crash?.phase===p
const up=r=>!(r.down>0)
const falls=[['side',{kind:'ice',speed:kmh(40)}],['back',{kind:'land',speed:10}],['forward',{kind:'tree',speed:10}],['forward',{kind:'bank',speed:16}],['forward',{kind:'bank',speed:19}],['tumble',{kind:'ice',speed:25}]]
const slams=[['toe',{kind:'ice',speed:kmh(40)},1],['heel',{kind:'land',speed:10},1],['tumble',{kind:'ice',speed:24},1]]

test('a fall starts with a grab for balance on the feet, then goes down, slides and rests, in that order',()=>{
  for(const [kind,how,board] of [...falls.map(f=>[...f,false]),...slams.map(f=>[f[0],f[1],true])]){
    const {r,run,from}=fall(how,{board})
    assert.equal(r.crash.kind,kind)
    assert.equal(r.crash.phase,'grab')
    const seen=[],p={}
    let grabbed=0,down=0,high=0
    run(40,null,phase('rest'),r=>{
      const ph=r.crash.phase
      if(seen.at(-1)!==ph)seen.push(ph)
      pose(r,p)
      if(ph==='grab'){grabbed=r.time-from.time;high=Math.max(high,p.on)}
      if(!down&&p.on>=.99)down=r.time-from.time
    })
    const want=kind==='tumble'?'grab,fall,roll,slide,rest':'grab,fall,slide,rest'
    assert.equal(seen.join(),want,`${kind} ${how.speed}`)
    assert.ok(grabbed>=.29&&grabbed<=.5,`${kind}: ${grabbed.toFixed(2)} s of grab`)
    assert.ok(high<.75,`${kind}: still on the feet in the grab (${high.toFixed(2)})`)
    assert.ok(down>grabbed+.2&&down<1.2,`${kind}: on the snow ${down.toFixed(2)} s after it went wrong`)
  }
})

test('the fall is announced when it starts and again as the body goes down; the thump and the binding knock wait for the picture',()=>{
  const {r,run,events,from}=fall({kind:'bank',speed:19})
  assert.deepEqual(events.map(e=>e[0]),['fall','skioff'])
  // At the start there is only the scrape of the edges letting go, and the knock is held back to the release.
  const at=l=>Math.min(...l.map(s=>s.at(-1)))
  assert.ok(shots('fall',r.crash.kind,r).every(s=>s[0]!=='thump'))
  assert.ok(Math.abs(at(shots('skioff',null,r))-(r.crash.gear[0].at+.05))<1e-9)
  run(1,null,phase('fall'))
  const down=events.find(e=>e[0]==='down')
  assert.ok(down&&down[1]==='forward')
  assert.ok(Math.abs(down[2]-from.time-values.grab)<.02,'as the grab ends')
  const thumps=shots('down',r.crash.kind,r).filter(s=>s[0]==='thump')
  assert.equal(thumps.length,1)
  // The first thump lands as the figure does.
  const p={}
  let landed=0
  run(1,null,r=>landed>0,r=>{if(pose(r,p).on>=.99)landed=r.time-down[2]})
  assert.ok(Math.abs(at(thumps)-landed)<.12,`thump ${at(thumps).toFixed(2)} s after, down ${landed.toFixed(2)} s after`)
  // With no fall state (the medal pilot, a bare call) it all comes at once, as it always did.
  assert.equal(at(shots('fall',null,null).filter(s=>s[0]==='thump')),0)
  assert.equal(at(shots('fall',null,{classic:true}).filter(s=>s[0]==='thump')),0)
})

test('in the grab the arms go out wide and the figure is still upright',()=>{
  const v=new T.Vector3(),w=new T.Vector3()
  for(const [board,how] of [[false,{kind:'ice',speed:kmh(40)}],[false,{kind:'land',speed:10}],[false,{kind:'bank',speed:16}],[true,{kind:'ice',speed:kmh(40)}]]){
    const {r,run}=fall(how,{board})
    const a=new Rider(null,board,board?defaultBoard:defaultSkier,null)
    const g=a.spinGroup,y=p=>v.copy(p).applyQuaternion(g.quaternion).add(g.position).y
    const hands=()=>a.parts[0].glove.position.distanceTo(a.parts[1].glove.position)
    const top=()=>y(w.copy(a.head.position).applyQuaternion(a.body.quaternion).add(a.body.position))
    let wide=0,head=9
    run(1,null,r=>r.crash.phase!=='grab',r=>{
      a.pose(r.time,r,'ride')
      wide=Math.max(wide,hands())
      head=Math.min(head,top())
    })
    assert.ok(wide>1.2,`hands ${wide.toFixed(2)} m apart in the grab`)
    assert.ok(head>1,`neck ${head.toFixed(2)} m up: still on the feet`)
    a.dispose()
  }
})

test('the arms come out over the first tenth of a second of the grab: nothing jumps on its first frame',()=>{
  // The figure is drawn on the last riding ticks and on every tick of the
  // grab: no hand ever moves faster than a quick reach (they jumped half a
  // metre in one frame when the stagger was switched full on with the fall).
  for(const [board,how] of [[false,{kind:'ice',speed:kmh(40)}],[false,{kind:'land',speed:10}],[false,{kind:'bank',speed:16}],[false,{kind:'tree',speed:10,dir:'front'}],[false,{kind:'ice',speed:25}],[true,{kind:'ice',speed:kmh(40)}],[false,{kind:'scripted',speed:8}]]){
    const a=new Rider(null,board,board?defaultBoard:defaultSkier,null)
    let was=null,most=0,first=0,n=0,swayed=0
    const watch=r=>{
      a.pose(r.time,r,'ride')
      const now=a.parts.map(p=>p.glove.position.clone())
      if(was){const v=120*Math.max(now[0].distanceTo(was[0]),now[1].distanceTo(was[1]));most=Math.max(most,v);if(n===0)first=v}
      was=now
    }
    const {r,run}=fall(how,{board,before:r=>{for(let i=0;i<3;i++)watch(r);most=0}})
    assert.equal(r.crash.sway,0,'the stagger starts from what it was before the fall')
    run(1,null,r=>r.crash.phase!=='grab',r=>{watch(r);n++;swayed=Math.max(swayed,r.crash.sway)})
    assert.ok(first<8,`${how.kind}: a hand at ${first.toFixed(1)} m/s on the first frame of the grab`)
    assert.ok(most<8,`${how.kind}: a hand at ${most.toFixed(1)} m/s in the grab`)
    assert.ok(swayed>.5,`and the stagger is there before the end of it (${swayed.toFixed(2)})`)
    a.dispose()
  }
})

test('the way down comes from how it happened: over the tips, a sit-down, or out sideways',()=>{
  const v=new T.Vector3(),w=new T.Vector3(),p={}
  const figure=r=>{
    const a=new Rider(null,false,defaultSkier,null),g=a.spinGroup
    const at=q=>v.copy(q).applyQuaternion(g.quaternion).add(g.position).clone()
    return {a,read:()=>{a.pose(r.time,r,'ride');return {head:at(w.copy(a.head.position).applyQuaternion(a.body.quaternion).add(a.body.position)),hip:at(a.hips),skis:a.parts.map(p=>p.base.userData.ski.visible)}}}
  }
  // Forward at speed: the heels release, head first over the tips, one roll, onto the back.
  for(const [speed,n] of [[16,1],[19,2]]){
    const {r,run}=fall({kind:'bank',speed}),s=r.crash
    assert.equal(s.kind,'forward')
    assert.equal(s.gear.length,n)
    assert.ok(s.over)
    run(1,null,r=>s.phase!=='grab',r=>{if(s.phase==='grab')assert.ok(s.gear.every(g=>g.held)&&!pose(r,p).off.some(Boolean),'on the boots through the grab')})
    let dive=0,rolls=0,last=0,freed=9
    run(1,null,r=>s.phase!=='fall',r=>{dive=pose(r,p).ax;if(s.gear.every(g=>!g.held))freed=Math.min(freed,s.t)})
    assert.ok(freed<.2,`heels let go ${freed.toFixed(2)} s into the fall`)
    assert.ok(dive<-1.3&&dive>-1.8,`head first: laid ${dive.toFixed(2)} rad over the front`)
    run(30,null,phase('rest'),r=>{assert.ok(s.roll>=last&&s.roll<=Math.PI+1e-9);last=s.roll;if(s.roll>0&&s.roll<Math.PI)rolls++})
    assert.equal(s.roll,Math.PI,'once over the head')
    assert.ok(rolls/120>.4&&rolls/120<1.2,`the roll took ${(rolls/120).toFixed(2)} s`)
    pose(r,p)
    assert.equal(p.off[0]+p.off[1],n)
    const {a,read}=figure(r)
    for(let i=0;i<30;i++)read()
    const f=read()
    assert.ok(f.hip.y<.4&&f.head.z>f.hip.z+.3,'on the back, head up the hill')
    assert.equal(f.skis.filter(Boolean).length,2-n,'the ski that stayed on is on the boot')
    a.dispose()
  }
  // Sat back: down onto the seat behind the feet, skis on.
  {
    const {r,run}=fall({kind:'land',speed:10}),{a,read}=figure(r)
    assert.equal(r.crash.kind,'back')
    assert.equal(r.crash.gear.length,0)
    run(2,null,null,()=>read())
    const f=read()
    assert.ok(f.hip.y<.25&&f.hip.z>.35,`sat ${f.hip.z.toFixed(2)} m behind the boots`)
    assert.ok(f.head.y>.5&&f.head.z>f.hip.z,'sitting, leant back')
    assert.deepEqual(f.skis,[true,true])
    a.dispose()
  }
  // Out sideways: onto that hip, body across the slide, skis on.
  for(const side of [1,-1]){
    const {r,run}=fall({kind:'ice',speed:kmh(40)},{side}),{a,read}=figure(r)
    assert.equal(r.crash.kind,'side')
    run(2,null,null,()=>read())
    const f=read()
    assert.ok(f.hip.y<.25&&f.head.x*side>.25,'on the '+(side>0?'right':'left')+' hip')
    assert.ok(Math.abs(skid(r)-1.22*side)<1e-9&&Math.abs(r.skid-1.22*side)<.1,'across the slide')
    assert.equal(pose(r,p).side,side)
    assert.deepEqual(f.skis,[true,true])
    a.dispose()
  }
  // Forward with the skis still on: onto the hands, then round onto the hip.
  {
    const {r,run}=fall({kind:'tree',speed:10,dir:'front'}),{a,read}=figure(r)
    assert.equal(r.crash.kind,'forward')
    assert.ok(!r.crash.over&&!r.crash.gear.length)
    let front=0,high=9
    run(1,null,r=>r.crash.phase==='slide',()=>{const f=read();if(f.head.z<front){front=f.head.z;high=f.head.y}})
    let f=read()
    assert.ok(front<-.65&&high<1.3,`pitched forward: head ${(-front).toFixed(2)} m ahead of the boots, ${high.toFixed(2)} m up`)
    // It does not kneel on the skis first: they are already coming round as
    // the body lands, and the hips are down beside them.
    assert.ok(r.crash.round>.3&&r.skid>.25,`skis ${r.skid.toFixed(2)} rad round as it lands`)
    assert.ok(f.head.y<.8&&f.hip.y<.4,`down: head ${f.head.y.toFixed(2)} m, hips ${f.hip.y.toFixed(2)} m up`)
    run(values.round+.6,null,null,()=>read())
    f=read()
    assert.ok(f.hip.y<.25&&Math.abs(r.skid-1.22)<.15,'round onto the hip, skis below')
    a.dispose()
  }
  // Fast: over and over, both skis thrown, one after the other.
  {
    const {r,run}=fall({kind:'ice',speed:25}),s=r.crash
    assert.equal(s.kind,'tumble')
    assert.equal(s.gear.length,2)
    assert.ok(s.gear[1].at>s.gear[0].at+.2)
    run(40,null,phase('rest'))
    assert.ok(s.roll>2*Math.PI*2,`${(s.roll/2/Math.PI).toFixed(1)} times over`)
    assert.ok(s.gear.every(g=>!g.held&&!g.on))
  }
})

test('the body slides and slows gradually: 8 to 15 m from 20 km/h, 30 to 60 m from 40 km/h',()=>{
  for(const at of [blue,red])for(const [how,name] of [[{kind:'ice'},'hip'],[{kind:'land'},'seat'],[{kind:'tree',dir:'front'},'front']])for(const [speed,lo,hi] of [[20,8,15],[40,30,60]]){
    const {r,run,from,c}=fall({...how,speed:kmh(speed)},{at})
    const grade=(c.heightAt(r.x,r.d-10)-c.heightAt(r.x,r.d+10))/20
    let worst=0,back=r.speed,n=0,gain=0,top=99
    run(40,null,phase('rest'),r=>{
      // Over any quarter second it never loses more than a braking skier would.
      if(++n%30===0){worst=Math.max(worst,(back-r.speed)/.25);back=r.speed}
      // (Through the grab the skis still run; it is the body on the snow that only slows.)
      if(r.crash.phase!=='grab'){gain=Math.max(gain,r.speed-top);top=Math.min(top,r.speed)}
    })
    const m=r.length-from.length,s=r.time-from.time
    console.log(`${at[0]},${at[1]} 1 in ${(1/grade).toFixed(1)} ${name} ${speed} km/h: ${m.toFixed(1)} m in ${s.toFixed(1)} s, at most ${worst.toFixed(1)} m/s2`)
    assert.equal(r.crash.phase,'rest')
    assert.ok(m>=lo&&m<=hi,`${name} from ${speed} km/h slid ${m.toFixed(1)} m`)
    assert.ok(worst<6.5,`${name}: ${worst.toFixed(1)} m/s2`)
    assert.ok(gain<.5,'never picks up speed again')
    assert.ok(s>m/kmh(speed)*1.3,'slowing all the way, not stopped dead')
  }
})

test('on a steep black the slide is long but always ends, on the run; a fast fall tumbles',()=>{
  // The steepest pitch there is, found by looking.
  const c=makeCourse(4,2,{},'free')
  let steep=0,d0=0
  for(let d=60;d<c.length-200;d+=5){const g=(c.heightAt(c.center(d),d-5)-c.heightAt(c.center(d),d+5))/10;if(g>steep){steep=g;d0=d-10}}
  assert.ok(steep>.5,'1 in '+(1/steep).toFixed(1))
  for(const [how,board] of [[{kind:'ice',speed:kmh(20)},false],[{kind:'ice',speed:kmh(40)},false],[{kind:'bank',speed:16},false],[{kind:'ice',speed:25},false],[{kind:'ice',speed:kmh(40)},true],[{kind:'ice',speed:24},true]]){
    const {r,run,from,c}=fall(how,{at:[4,2,d0],board})
    let off=0
    run(40,null,phase('rest'),r=>{off=Math.max(off,Math.abs(r.x-c.center(r.d))-c.half(r.d))})
    const m=r.length-from.length,s=r.time-from.time
    console.log(`steep ${board?'board':'skis'} ${r.crash.kind} ${(how.speed*3.6).toFixed(0)} km/h: ${m.toFixed(0)} m in ${s.toFixed(1)} s`)
    assert.equal(r.crash.phase,'rest',`stopped (${m.toFixed(0)} m)`)
    assert.ok(s<16,`${s.toFixed(1)} s`)
    assert.ok(off<3,`${off.toFixed(1)} m off the side of the run`)
    for(const g of r.crash.gear)assert.ok(Math.hypot(g.x-r.x,g.d-r.d)<values.reach+.5)
  }
  // A slow fall on a black is not a 25 m ride: the rider digs in (values.steep).
  for(const [how,name] of [[{kind:'ice'},'hip'],[{kind:'land'},'seat'],[{kind:'tree',dir:'front'},'front']])for(const [speed,lo,hi] of [[20,10,18],[40,32,48]]){
    const {r,run,from,c}=fall({...how,speed:kmh(speed)},{at:canalone})
    const grade=(c.heightAt(r.x,r.d-10)-c.heightAt(r.x,r.d+10))/20
    assert.ok(grade>.34,'1 in '+(1/grade).toFixed(1))
    let top=0
    run(40,null,phase('rest'),r=>{if(r.crash.phase==='slide')top=Math.max(top,r.speed)})
    const m=r.length-from.length
    assert.ok(m>=lo&&m<=hi,`on a black, ${name} from ${speed} km/h slid ${m.toFixed(1)} m`)
    assert.ok(top<kmh(speed)+1.5,`${name}: never much faster than it fell (${(top*3.6).toFixed(0)} km/h)`)
  }
  // 90 km/h on an ordinary red: over and over, then a long slide.
  const {r,run,from}=fall({kind:'ice',speed:25},{at:red})
  let rolled=0
  run(40,null,phase('rest'),r=>{if(r.crash.phase==='roll')rolled+=1/120})
  const m=r.length-from.length
  assert.ok(rolled>1.5&&r.crash.roll>4*Math.PI,`rolled for ${rolled.toFixed(1)} s`)
  assert.ok(m>60&&m<200,`${m.toFixed(0)} m`)
})

// The loose skis of a fall, followed tick by tick: how far each moved in a
// tick, when it stopped, and that it is drawn once, where the state says.
function follow(f,a,{input,seconds=200,each=null}={}){
  const {r,run,c}=f,s=r.crash
  const was=s.gear.map(g=>({x:g.x,d:g.d,held:true,on:false,most:0,run:0,stopped:0,after:0,far:0,click:9,air:0}))
  let ticks=0,seen=0,rested=0
  run(seconds,input,up,r=>{
    if(!r.crash)return
    ticks++
    if(s.phase==='rest'&&!rested)rested=r.time
    s.gear.forEach((g,k)=>{
      const w=was[k],moved=Math.hypot(g.x-w.x,g.d-w.d)
      if(!g.held&&w.held){
        const head=r.yaw+r.skid
        w.air=g.h;w.y=g.y-r.y;w.from=Math.hypot(g.x-(r.x+Math.cos(head)*g.side*.19),g.d-(r.d-Math.sin(head)*g.side*.19))
      }
      if(!g.held&&!w.held&&!g.on){
        w.most=Math.max(w.most,moved);w.run+=moved
        if(w.stopped)w.after=Math.max(w.after,moved)
        else if(g.v===0&&g.h===0){w.stopped=r.time;w.far=Math.hypot(g.x-r.x,g.d-r.d)}
      }
      // Clicked in where it lay: the boot stepped over to the ski, not the ski to the boot.
      if(g.on&&!w.on)w.click=Math.max(moved,Math.hypot(g.x-(r.x+Math.cos(s.yaw)*g.side*.13),g.d-(r.d-Math.sin(s.yaw)*g.side*.13)))
      w.x=g.x;w.d=g.d;w.held=g.held;w.on=g.on
    })
    each?.(r)
    if(!a||ticks%6)return
    a.pose(r.time,r,'ride')
    s.gear.forEach(g=>{
      const i=g.side>0?1:0,boot=a.parts[i].base.userData.ski.visible,lying=a.loose[i].visible
      assert.notEqual(boot,lying,'one ski, drawn once')
      assert.equal(lying,!g.on&&!g.held)
      if(lying){
        seen++
        assert.ok(Math.abs(a.loose[i].position.x-g.x)<1e-9&&Math.abs(a.loose[i].position.z+g.d)<1e-9)
        assert.ok(a.loose[i].position.y>c.heightAt(g.x,g.d)-.01,'on the snow, not under it')
      }
    })
  })
  return {was,seen,rested}
}
// Tap to get up, tap to set off walking, then leave them to it; or hold a control throughout.
const taps=r=>({jump:(r.crash?.phase==='rest'&&r.crash.t>values.wait+.05)||(r.crash?.phase==='walk'&&r.crash.t<.05)})
const held=r=>({tuck:!!r.crash&&r.crash.phase!=='grab'&&r.crash.phase!=='fall'})

test('a ski that comes off is never lost: it slides on its own, digs in, turns across the hill and stops, and stays there until it is walked to',()=>{
  const scene=new T.Scene()
  for(const [how,at] of [[{kind:'bank',speed:16},blue],[{kind:'bank',speed:19},red],[{kind:'ice',speed:25},blue],[{kind:'tree',speed:18,dir:'front'},red]]){
    const f=fall(how,{at}),{r,c}=f,s=r.crash,a=new Rider(scene,false,defaultSkier,null)
    assert.ok(s.gear.length)
    const {was,seen,rested}=follow(f,a,{input:taps})
    assert.equal(r.crash,null)
    assert.ok(seen>100)
    s.gear.forEach((g,k)=>{
      const w=was[k]
      // (One tick on its own way: out to its side, and back if it was thrown.)
      assert.ok(w.from<.1,`it leaves from the boot (${w.from.toFixed(3)} m)`)
      // (A body sliding into it shoves it along for a tick or two; it never jumps.)
      assert.ok(w.most*120<=how.speed+3,`it only ever slides, never faster than the fall (${(w.most*120).toFixed(1)} m/s)`)
      assert.ok(w.run>10,`it slid ${w.run.toFixed(0)} m`)
      assert.ok(w.stopped>0,'and stopped')
      assert.equal(w.after,0,'and nothing moved it again')
      assert.ok(w.far<=values.reach,`${w.far.toFixed(1)} m from the rider`)
      assert.ok(w.click<.08,`boot ${w.click.toFixed(2)} m from its ski at the click`)
    })
    // It stops by itself, not when the rider does.
    assert.ok(was.some(w=>Math.abs(w.stopped-rested)>.3),`skis stopped ${was.map(w=>(w.stopped-rested).toFixed(2))} s from the rider`)
    // The brake arms are part of the loose ski.
    for(const m of a.loose){
      assert.equal(m.children.length,2)
      assert.equal(m.children[1].geometry,a.arms)
    }
    a.dispose()
  }
  // Over the tips at 58 km/h on a blue: the ski stops up the hill from the
  // rider, a walk away and not a hike, before the rider has stopped sliding.
  for(let n=0;n<5;n++){
    const f=fall({kind:'bank',speed:16},{at:blue,falls:n}),{r,c}=f,g=r.crash.gear[0]
    let t=0,rest=0
    f.run(40,null,r=>r.crash.phase==='rest'&&g.v===0&&g.h===0&&r.crash.t>1.5,r=>{if(!t&&!g.held&&g.v===0&&g.h===0)t=r.time;if(!rest&&r.crash.phase==='rest')rest=r.time})
    const line=Math.atan2(c.heightAt(g.x-.5,g.d)-c.heightAt(g.x+.5,g.d),c.heightAt(g.x,g.d-.5)-c.heightAt(g.x,g.d+.5))
    const across=Math.abs(Math.sin(g.yaw-line)),gap=Math.hypot(g.x-r.x,g.d-r.d)
    assert.equal(g.brake,1,'brake arms dug in')
    assert.ok(across>.9,`lying ${(Math.asin(across)*180/Math.PI).toFixed(0)} degrees to the fall line`)
    assert.ok(gap>2&&gap<24&&g.d<r.d,`${gap.toFixed(1)} m up the hill from the rider`)
    assert.ok(t<rest-.3,`stopped ${(rest-t).toFixed(1)} s before the rider did`)
  }
})

test('a ski let go in the air leaves from the boot, not from the snow below',()=>{
  // Set down above a steep pitch and put down while still in the air.
  const f=fall({kind:'tree',speed:22.5,dir:'front'},{at:[0,3,500],air:.5}),{r,c}=f
  assert.equal(r.contact,false)
  const up=r.y-c.heightAt(r.x,r.d)
  assert.ok(up>.5,`${up.toFixed(2)} m up`)
  // While both are in the air it flies beside them, a little above the
  // boots from the kick: it does not drop to the snow ahead of the rider.
  let below=0,above=0,both=0
  const {was}=follow(f,null,{seconds:1.2,each:r=>{
    for(const g of r.crash.gear)if(!g.held&&g.h>0&&r.contact===false){both++;below=Math.max(below,r.y-g.y);above=Math.max(above,g.y-r.y)}
  }})
  assert.ok(both>20,`${both} ticks with a ski and the rider both in the air`)
  assert.ok(below<.05,`${below.toFixed(2)} m below the boots in the air`)
  assert.ok(above<1.5,`${above.toFixed(2)} m above the boots in the air`)
  for(const w of was){
    assert.ok(w.air>.4,`let go ${w.air.toFixed(2)} m off the snow`)
    assert.ok(Math.abs(w.y)<.2,`${w.y.toFixed(2)} m from the boot's height`)
    assert.ok(w.most*120<26,`${(w.most*120).toFixed(1)} m/s at most`)
  }
})

test('among trees and props nothing jumps and everybody gets their skis back',()=>{
  // Falls at the edge of glade and piste runs, heading for the side.
  let n=0,far=0
  for(const [m,j,mode,d,side] of [[1,2,'glade',420,1],[1,2,'glade',700,-1],[2,3,'glade',380,1],[5,6,'glade',520,-1],[7,1,'glade',600,1],[0,1,'race',500,1],[3,4,'free',450,-1],[8,2,'glade',640,1]]){
    for(const speed of [17,24]){
      const c0=makeCourse(m,j,{},mode),x=c0.center(d)+side*(c0.half(d)-2)
      const f=fall({kind:'bank',speed},{at:[m,j,d],mode,solids:true,side}),{r,c}=f
      // Over by the side of the run, heading out of it.
      r.x=x;r.yaw=c.direction(d)+side*.35;r.y=r.ground=c.heightAt(r.x,r.d)
      r.crash=null;r.down=0;r.falls=n
      tumble(r,side,()=>{},{kind:'bank',speed})
      const s=r.crash
      if(!s.gear.length)continue
      n++
      let inside=0
      const {was}=follow(f,null,{input:held,seconds:240,each:r=>{
        for(const g of s.gear){
          if(g.on||g.held||g.v>0||g.h>0)continue
          for(const t of c.trees||[])if(Math.hypot(g.x-t.x,g.d-t.d)<t.r)inside++
        }
      }})
      assert.equal(r.crash,null,`${mode} ${m},${j} at ${d}: up and away`)
      assert.equal(inside,0,'no ski at rest in a trunk')
      for(const w of was){
        // A tick's slide, and at most as much again pushed clear of what it met.
        assert.ok(w.most<=2*speed/120+.03,`a ski moved ${w.most.toFixed(2)} m in a tick`)
        assert.ok(w.after<=3.5/120+1e-9,'and lay where it stopped')
        assert.ok(w.click<.35)
        far=Math.max(far,w.far)
      }
    }
  }
  assert.ok(n>=8,n+' falls with a ski off')
  console.log(`glades and pistes with props: ${n} falls, furthest ski ${far.toFixed(0)} m from the rider`)
})

test('a ski let go hard against a side net stays on the run side of it, and is soon fetched',()=>{
  // Into the net at the side of a race piste at 75 km/h: the rider is held
  // by it with the outside boot past its middle.
  const c=makeCourse(1,1,{},'race'),r=spawn(c,false),u=still()
  c.solids=colliders(c,propsOf(c),solidsOf(c))
  r.time=5;r.d=1037.4;r.x=c.center(r.d)+11.05;r.yaw=.62;r.speed=20.8;r.y=r.ground=c.heightAt(r.x,r.d)
  tumble(r,1,()=>{},{kind:'solid',speed:r.speed,dir:'front'})
  const s=r.crash
  assert.equal(s.gear.length,2)
  let walk=0
  for(let i=0;i<120*60&&r.crash;i++){
    const ph=s.phase
    tick(r,c,{steer:ph==='walk'?.6:0,tuck:false,brake:false,jump:ph==='rest'},step,false,()=>{},{gentle:true})
    if(ph==='walk')walk+=step
    if(ph!=='rest')continue
    // Stopped: neither ski lies behind a net that runs along the side.
    for(const g of s.gear)for(const o of c.solids){
      if(o.kind!=='net'||Math.abs(Math.sin(o.a))<.5)continue
      const sa=Math.sin(o.a),ca=Math.cos(o.a),k=Math.sign((c.center(o.d)-o.x)*sa)
      const w=((g.x-o.x)*sa-(g.d-o.d)*ca)*k,along=Math.abs((g.x-o.x)*ca+(g.d-o.d)*sa)
      assert.ok(!(along<=o.ex&&w<0&&w>-3),`a ski ${(-w).toFixed(2)} m behind a net`)
    }
  }
  assert.equal(r.crash,null)
  assert.ok(walk<15,`${walk.toFixed(1)} s on foot, hurrying`)
})

test('on foot the rider goes round a tree, not through it',()=>{
  const f=fall({kind:'bank',speed:16},{at:blue}),{r,run,c}=f,g=r.crash.gear[0]
  run(60,taps,phase('walk'))
  run(1,r=>({tuck:true}))
  // A trunk planted square in the way.
  const t={x:(r.x+g.x)/2,d:(r.d+g.d)/2,r:.35,h:9}
  c.trees=[t]
  let near=9
  run(120,r=>({tuck:true}),up,r=>{if(r.crash?.phase==='walk')near=Math.min(near,Math.hypot(r.x-t.x,r.d-t.d)-t.r)})
  assert.equal(r.crash,null,'still got there')
  assert.ok(near>.25&&near<1,`passed ${near.toFixed(2)} m from the bark`)
  assert.ok(g.on)
})

test('on foot the rider goes along a wall and round the end of it, and the ski stays where it lay',()=>{
  for(const hold of [false,true]){
    const f=fall({kind:'bank',speed:16},{at:blue}),{r,run,c}=f,g=r.crash.gear[0]
    run(60,taps,phase('walk'))
    run(.5,r=>({tuck:true}))
    // A wall 4 m long square across the way, half way to the ski.
    const a=Math.atan2(g.x-r.x,-(g.d-r.d))
    const o={kind:'building',x:(r.x+g.x)/2,d:(r.d+g.d)/2,a,ex:2,ez:.2,rr:0,R:2.1,h:3,top:1e9}
    c.solids=Object.assign([o],{reach:o.R})
    const lay=[g.x,g.d]
    let inside=0,most=0
    run(120,r=>({tuck:hold||r.crash?.phase==='walk'&&r.crash.t<.05}),up,r=>{
      if(r.crash?.phase!=='walk')return
      if(contact(o,r.x,r.d,.3))inside++
      most=Math.max(most,r.crash.tries)
    })
    assert.equal(r.crash,null,'still got there')
    assert.equal(inside,0,'never in the wall')
    assert.ok(most>=1&&most<=4,`${most} tries at a way round`)
    assert.ok(Math.hypot(g.x-lay[0],g.d-lay[1])<.2,'to the ski where it lay')
  }
})

test('on foot a net is ducked under, and a ski out of reach at the side is drawn in under the boot',()=>{
  // A net right across the way to the ski: straight through, no going round.
  {
    const f=fall({kind:'bank',speed:16},{at:blue}),{r,run,c}=f,g=r.crash.gear[0]
    run(60,taps,phase('walk'))
    run(.5,r=>({tuck:true}))
    const o={kind:'net',x:(r.x+g.x)/2,d:(r.d+g.d)/2,a:Math.atan2(g.x-r.x,-(g.d-r.d)),ex:6,ez:.07,rr:0,R:6.1,h:1.9,top:1e9}
    c.solids=Object.assign([o],{reach:o.R})
    let most=0,t=0
    run(120,r=>({tuck:true}),up,r=>{if(r.crash?.phase==='walk'){most=Math.max(most,r.crash.tries);t+=step}})
    assert.equal(r.crash,null)
    assert.equal(most,0,'no going round')
    assert.ok(t<values.dash+3,`${t.toFixed(1)} s on foot`)
  }
  // A ski lying just past where the rider can get to at the side of the run.
  {
    const f=fall({kind:'bank',speed:16},{at:blue}),{r,run,c}=f,g=r.crash.gear[0]
    run(60,taps,phase('walk'))
    g.x=c.center(g.d)+c.half(g.d)+3.75
    const lay=[g.x,g.d]
    let off=9
    run(120,r=>({tuck:true}),up,r=>{
      if(g.on&&off===9)off=Math.hypot(g.x-(r.x+Math.cos(r.crash.yaw)*g.side*.13),g.d-(r.d-Math.sin(r.crash.yaw)*g.side*.13))
    })
    assert.equal(r.crash,null)
    const moved=Math.hypot(g.x-lay[0],g.d-lay[1])
    assert.ok(off<.05,`boot ${off.toFixed(2)} m off the binding at the click`)
    assert.ok(moved>.1&&moved<.7,`the ski drawn in ${moved.toFixed(2)} m`)
  }
})

test('the poles stay in the hands all the way through a fall and the get-up',()=>{
  for(const [,how] of falls){
    const {r,run}=fall(how),a=new Rider(null,false,defaultSkier,null)
    let far=0,n=0
    const input=r=>({jump:r.crash?.phase==='rest'&&r.crash.t>values.wait+.05,tuck:r.crash?.phase==='walk'||r.crash?.phase==='clickin'})
    run(90,input,up,r=>{
      if(++n%5)return
      a.pose(r.time,r,'ride')
      for(const p of a.parts){
        assert.ok(p.pole.visible)
        far=Math.max(far,p.pole.position.distanceTo(p.glove.position))
      }
    })
    assert.equal(r.crash,null)
    assert.ok(far<.12,`${how.kind} ${how.speed}: a pole ${far.toFixed(2)} m from its glove`)
    a.dispose()
  }
})

// From stopping to riding again, by phase. `mode`: 'tap' presses once to
// get up and once to set off walking; 'hold' keeps a control held; 'none'.
function recover(how,mode,o={}){
  const f=fall(how,o),{r,run}=f,time={},p={}
  let stopped=0,last='',across=0,looked=0,sat=0
  const input=r=>{
    const s=r.crash
    if(!s||mode==='none'||!stopped)return null
    if(mode==='hold')return {tuck:true}
    return {jump:(s.phase==='rest'&&s.t>values.wait+.05)||(s.phase==='walk'&&s.t<.05)}
  }
  run(200,input,up,r=>{
    const s=r.crash
    if(!s)return
    if(s.phase==='rest'&&!stopped)stopped=r.time
    if(stopped)time[s.phase]=(time[s.phase]||0)+1/120
    pose(r,p)
    if(s.phase==='up'&&p.on>.99)across=Math.max(across,Math.abs(r.skid||0))
    if(s.phase==='up'&&p.on>.99&&s.t/s.span>.4&&s.t/s.span<.5)sat=p.hip[1]
    if(s.phase==='turn')looked=Math.max(looked,Math.abs(p.look))
    last=s.phase
  })
  return {...f,time,total:r.time-stopped,across,looked,sat,order:Object.keys(time).join()}
}

test('after stopping: still a moment, sat up, skis brought across below the hips, pushed up; 4 to 10 s',()=>{
  for(const [how,side] of [[{kind:'ice',speed:kmh(40)},1],[{kind:'ice',speed:kmh(20)},-1],[{kind:'land',speed:10},1],[{kind:'tree',speed:10,dir:'front'},-1]]){
    const g=recover(how,'tap',{side})
    console.log(`${g.r.board?'board':'skis'} ${how.kind} ${(how.speed*3.6).toFixed(0)} km/h: up and away ${g.total.toFixed(1)} s after stopping (${Object.entries(g.time).map(([k,v])=>k+' '+v.toFixed(1)).join(', ')})`)
    assert.equal(g.r.crash,null)
    assert.equal(g.order,'rest,up,turn')
    assert.ok(g.total>=4&&g.total<=10,`${g.total.toFixed(1)} s`)
    assert.ok(g.time.rest>=values.wait,'lies still first')
    assert.ok(g.sat<.3,`sat on the snow part way through (hips ${g.sat.toFixed(2)} m up)`)
    assert.ok(Math.abs(g.across-1.22)<.05,`skis ${g.across.toFixed(2)} rad round, across the hill, before the push up`)
    assert.ok(g.looked>.5,'a look up the hill before setting off')
    assert.ok(g.events.some(e=>e[0]==='getup'))
    // Held, it is quicker but still a get-up; left alone, nobody moves.
    const held=recover(how,'hold',{side})
    assert.ok(held.total<g.total-1&&held.total>3,`${held.total.toFixed(1)} s with a control held`)
  }
  const {r,run}=fall({kind:'land',speed:10})
  run(30)
  assert.equal(r.crash.phase,'rest')
})

test('a ski off: walk to it, snow knocked off the sole, toe in, heel stamped down, a look up the hill; hurried by holding a control',()=>{
  for(const [how,n,at] of [[{kind:'bank',speed:16},1,blue],[{kind:'bank',speed:19},2,blue],[{kind:'ice',speed:25},2,red]]){
    const slow=recover(how,'tap',{at}),fast=recover(how,'hold',{at})
    console.log(`${how.kind} ${how.speed}: ${n} off: ${slow.total.toFixed(1)} s left to it (${Object.entries(slow.time).map(([k,v])=>k+' '+v.toFixed(1)).join(', ')}), ${fast.total.toFixed(1)} s hurried`)
    assert.equal(slow.r.crash,null)
    assert.equal(slow.order,'rest,up,walk,clickin,turn')
    assert.ok(slow.total>=30&&slow.total<=90,`${slow.total.toFixed(1)} s`)
    assert.ok(fast.total<slow.total*.55&&fast.total<32,`${fast.total.toFixed(1)} s hurried`)
    // Hurrying, the pace goes up with the distance: the walking is over in about values.dash.
    assert.ok(fast.time.walk<values.dash+3,`${fast.time.walk.toFixed(1)} s on foot, hurrying`)
    assert.ok(fast.r.crash===null&&fast.order==='rest,up,walk,clickin,turn')
    assert.ok(Math.abs(slow.time.clickin-n*values.click)<.1)
    assert.equal(slow.events.filter(e=>e[0]==='clickin').length,n)
    assert.equal(slow.events.filter(e=>e[0]==='skioff').length>0,true)
    assert.ok(slow.looked>.9,'a proper look up the hill')
  }
  // Click-in, in order: boot up and knocked, toe in with the heel up, heel down.
  const {r,run}=fall({kind:'bank',speed:16}),p={}
  run(60,r=>({tuck:r.crash.phase==='rest'||r.crash.phase==='walk'}),phase('clickin'))
  const g=r.crash.gear[0],marks=[]
  let knock=0,heel=0,on=0,taps=0,was=0
  run(20,null,r=>r.crash?.phase!=='clickin',r=>{
    pose(r,p)
    const u=r.crash.t/values.click
    assert.equal(p.stompSide,g.side)
    if(p.stomp>1&&!knock)knock=u
    if(p.heel>.9&&!heel)heel=u
    if(g.on&&!on)on=u
    // Each knock is the heel rocking the other way.
    if(u<.5&&Math.sign(p.heel)!==was&&p.heel!==0){taps++;was=Math.sign(p.heel)}
  })
  assert.ok(knock>0&&knock<heel&&heel<on,`knocked at ${knock.toFixed(2)}, toe in at ${heel.toFixed(2)}, heel down at ${on.toFixed(2)}`)
  assert.ok(taps>=4,taps+' knocks')
  assert.ok(Math.abs(on-.8)<.01)
  // Nobody sets off on foot until the player says so.
  const idle=fall({kind:'bank',speed:16})
  idle.run(60,r=>({jump:r.crash.phase==='rest'}),phase('walk'))
  const x=idle.r.x,d=idle.r.d
  idle.run(8)
  assert.equal(idle.r.crash.phase,'walk')
  assert.ok(idle.r.x===x&&idle.r.d===d)
  assert.ok(idle.events.filter(e=>e[0]==='prompt'&&/Walk to your ski/.test(e[1])).length>=3)
})

test('Quick recovery is as quick as it was, and brings the skis back',()=>{
  for(const [how,board] of [[{kind:'ice',speed:kmh(40)},false],[{kind:'bank',speed:19},false],[{kind:'ice',speed:25},false],[{kind:'ice',speed:kmh(40)},true]]){
    const g=recover(how,'none',{quick:true,board})
    assert.equal(g.r.crash,null)
    assert.ok(Math.abs(g.total-(values.quick+values.quickUp+values.quickTurn))<.1,`${g.total.toFixed(2)} s`)
    assert.ok(Math.abs(g.total-2.6)<.1,'0.75 + 1.35 + 0.5 s, as before')
    assert.ok(!g.time.walk&&!g.time.clickin)
  }
  // The skis slide back to their boots as the rider gets up, and are there, pointing the same way, at the click.
  const f=fall({kind:'bank',speed:19},{quick:true}),{r}=f,s=r.crash
  const was=s.gear.map(()=>({on:false,gap:9,turn:9,step:0}))
  f.run(40,null,up,r=>{
    if(!r.crash)return
    s.gear.forEach((g,k)=>{
      const w=was[k],head=r.yaw+r.skid
      if(g.on&&!w.on){w.gap=Math.hypot(w.x-(r.x+Math.cos(head)*g.side*.19),w.d-(r.d-Math.sin(head)*g.side*.19));w.turn=Math.abs(Math.sin((w.yaw-head)/2))}
      if(!g.on&&!g.held&&w.x!=null&&s.phase==='up')w.step=Math.max(w.step,Math.hypot(g.x-w.x,g.d-w.d))
      w.on=g.on;w.x=g.x;w.d=g.d;w.yaw=g.yaw
    })
  })
  for(const w of was){
    assert.ok(w.gap<.03,`${w.gap.toFixed(3)} m from its boot`)
    assert.ok(w.turn<.02,'pointing the way the boot does')
    assert.ok(w.step<.5,`it slid in, ${w.step.toFixed(2)} m a tick at most`)
  }
  // After a fast tumble too: a ski thrown a long way back is not fetched at
  // motorway speed while the rider gets up (it follows them down the hill
  // while they slide, and has only the last few metres left to come).
  for(const how of [{kind:'bank',speed:19},{kind:'ice',speed:25},{kind:'ice',speed:33},{kind:'ice',speed:40},{kind:'tree',speed:22,dir:'front'}])for(const at of [blue,red,[0,3,500]]){
    const f=fall(how,{quick:true,at}),{r}=f,s=r.crash,was=s.gear.map(g=>({x:g.x,d:g.d}))
    assert.ok(s.gear.length)
    let back=0,tied=0
    f.run(60,null,up,r=>{
      if(r.crash)s.gear.forEach((g,k)=>{
        const w=was[k],v=120*Math.hypot(g.x-w.x,g.d-w.d)
        if(!g.held&&!g.on&&g.tied)tied++
        if(!g.held&&!g.on&&(s.phase==='rest'||s.phase==='up'))back=Math.max(back,v)
        w.x=g.x;w.d=g.d
      })
    })
    assert.equal(r.crash,null)
    assert.ok(tied>0,'it follows the rider')
    assert.ok(back<10,`${how.kind} ${(how.speed*3.6).toFixed(0)} km/h: a ski came back at ${back.toFixed(1)} m/s`)
  }
  // Without Quick recovery nothing ties the ski to the rider.
  const free=fall({kind:'ice',speed:25})
  free.run(40,null,phase('rest'))
  assert.ok(free.r.crash.gear.every(g=>!g.held&&!g.tied))
})

// Least distance between two lines on the snow, each given by its middle,
// half length and heading, sampled along both.
const apart=(ax,ad,ah,al,bx,bd,bh,bl)=>{
  let m=9
  for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++)m=Math.min(m,Math.hypot(ax+Math.sin(ah)*al*i/4-bx-Math.sin(bh)*bl*j/4,ad+Math.cos(ah)*al*i/4-bd-Math.cos(bh)*bl*j/4))
  return m
}
const canalone=[0,3,500]   // a black: 1 in 2.5
test('a ski that comes off goes out to its own side and is left behind up the hill: it does not ride along under the body',()=>{
  let skis=0,above=0,first=0,falls=0
  for(const [how,at] of [[{kind:'bank',speed:16},blue],[{kind:'bank',speed:19},blue],[{kind:'bank',speed:19},red],[{kind:'ice',speed:25},blue],[{kind:'ice',speed:25},red],[{kind:'tree',speed:18,dir:'front'},red],[{kind:'ice',speed:33},blue],
    [{kind:'bank',speed:kmh(60)},canalone],[{kind:'bank',speed:kmh(76)},canalone],[{kind:'ice',speed:kmh(76)},canalone],[{kind:'tree',speed:kmh(52),dir:'front'},canalone]])for(const side of [1,-1])for(const n of [0,3]){
    const f=fall(how,{at,side,falls:n}),{r}=f,s=r.crash
    if(!s.gear.length)continue
    falls++
    const stop=s.gear.map(()=>0),wide=s.gear.map(()=>-1)
    let under=0,rest=0
    f.run(60,null,r=>s.phase==='rest'&&s.t>.5&&s.gear.every(g=>!g.held&&g.v===0&&g.h===0),r=>{
      if(s.phase==='rest'&&!rest)rest=s.age
      s.gear.forEach((g,k)=>{
        if(g.held)return
        if(!stop[k]&&g.v===0&&g.h===0)stop[k]=s.age
        // How far out to the side of the rider's way it has got .7 s after it let go.
        if(wide[k]<0&&s.age>=g.at+.7)wide[k]=Math.abs((g.x-r.x)*Math.cos(r.yaw)-(g.d-r.d)*Math.sin(r.yaw))
        // Under the body: any part of the ski within .3 m of the line the body lies along.
        if(s.phase!=='rest'&&g.h<.6&&s.age>g.at+.7&&apart(r.x,r.d,r.yaw+(r.skid||0),.85,g.x,g.d,g.yaw,.92)<.3)under+=1/120
      })
    })
    const name=`${how.kind} ${(how.speed*3.6).toFixed(0)} km/h at ${at}, side ${side}, fall ${n}`
    assert.ok(under<=.2,`${name}: a ski under the body for ${under.toFixed(2)} s`)
    s.gear.forEach((g,k)=>{
      skis++
      assert.ok(wide[k]>.6,`${name}: ${wide[k].toFixed(2)} m out to the side after 0.7 s`)
      assert.ok(Math.hypot(g.x-r.x,g.d-r.d)>1,`${name}: it does not end beside the rider`)
      if(g.d<r.d)above++
      if(stop[k]<rest)first++
    })
  }
  assert.ok(falls>=36&&skis>=60,`${falls} falls, ${skis} skis`)
  assert.ok(above>=skis*.9,`${above} of ${skis} skis left up the hill from the rider`)
  assert.ok(first>=skis*.9,`${first} of ${skis} skis stopped before the rider did`)
})

test('on foot nothing whips round and nobody sprints: the pace and the turning have limits, and a ski still on slides flat',()=>{
  for(const [how,at,n] of [[{kind:'bank',speed:16},blue,0],[{kind:'bank',speed:19},blue,1],[{kind:'tree',speed:18,dir:'front'},red,3],[{kind:'ice',speed:33},blue,4],[{kind:'ice',speed:40},canalone,5]])for(const hold of [false,true]){
    const f=fall(how,{at,falls:n}),{r,run}=f,s=r.crash,a=new Rider(null,false,defaultSkier,null)
    let stopped=0,turn=0,turnOn=0,foot=0,px=r.x,pd=r.d,py=0,ticks=0,flat=0,pitch=0,bare=0
    run(300,hold?held:taps,up,r=>{
      if(!r.crash)return
      if(s.phase==='rest'&&!stopped)stopped=r.time
      if(s.phase==='walk'||s.phase==='clickin'){
        const w=120*Math.abs(Math.atan2(Math.sin(s.yaw-py),Math.cos(s.yaw-py))),on=s.gear.length<2||s.gear.some(g=>g.on)
        turn=Math.max(turn,w)
        if(on)turnOn=Math.max(turnOn,w)
        if(s.phase==='walk')foot=Math.max(foot,120*Math.hypot(r.x-px,r.d-pd))
        // The figure, every few ticks while it walks: the boot with a ski on, and the one without.
        if(s.phase==='walk'&&s.go&&ticks++%4===0){
          a.pose(r.time,r,'ride')
          for(let i=0;i<2;i++){
            const b=a.parts[i].base,off=s.gear.some(g=>(g.side>0?1:0)===i&&!g.on)
            if(off)bare=Math.max(bare,b.position.y)
            // (Not counting what it comes up over a hollow: s.rise.)
            else{flat=Math.max(flat,b.position.y-s.rise[i]);pitch=Math.max(pitch,Math.abs(b.rotation.x))}
          }
        }
      }
      px=r.x;pd=r.d;py=s.yaw
    })
    const total=r.time-stopped,name=`${how.kind} ${(how.speed*3.6).toFixed(0)} km/h ${hold?'held':'left alone'}`
    assert.equal(r.crash,null,name)
    // Left alone 30 to 90 s; a control held is a fast-forward of the same walk.
    if(hold)assert.ok(total>8&&total<25,`${name}: ${total.toFixed(1)} s`)
    else assert.ok(total>=30&&total<=90,`${name}: ${total.toFixed(1)} s`)
    assert.ok(s.rush>=1&&s.rush<=values.pace[1]&&s.amble>=values.stroll&&s.amble<=values.pace[0],`${name}: pace ${s.rush.toFixed(2)} hurried, ${s.amble.toFixed(2)} left alone`)
    assert.ok(foot<=values.walk*(hold?values.pace[1]:values.pace[0])+.01,`${name}: ${foot.toFixed(1)} m/s on foot at most`)
    if(!hold)assert.ok(foot<1.6,`${name}: ${foot.toFixed(1)} m/s at a walk`)
    assert.ok(turn<=values.pivot[0]+1e-6,`${name}: turned at ${turn.toFixed(2)} rad/s`)
    assert.ok(turnOn<=values.pivot[1]+1e-6,`${name}: turned at ${turnOn.toFixed(2)} rad/s with a ski on`)
    assert.ok(bare>.05,`${name}: the bare boot steps (${bare.toFixed(3)} m up)`)
    assert.ok(flat<.005&&pitch<.01,`${name}: the boot with its ski on lifts ${flat.toFixed(3)} m and tips ${pitch.toFixed(3)} rad`)
    a.dispose()
  }
})

test('setting off again nothing snaps: the skis are straight and the heading is the run\'s before the fall ends',()=>{
  for(const [mode,quick] of [['tap',false],['hold',false],['none',true]])for(const board of [false,true]){
    const f=fall({kind:'ice',speed:kmh(40)},{quick,board}),{r,run}=f
    let skid=9,yaw=0,wob=0,rested=false
    const input=r=>{
      const s=r.crash
      rested||=s?.phase==='rest'
      if(!s||mode==='none'||!rested)return null
      return mode==='hold'?{tuck:true}:{jump:s.phase==='rest'&&s.t>values.wait+.05}
    }
    run(60,input,up,r=>{if(r.crash){skid=r.skid;yaw=r.yaw;wob=r.wobble}})
    assert.equal(r.crash,null)
    assert.ok(Math.abs(skid)<.01,`${mode}${board?' board':''}: skis ${skid.toFixed(3)} rad across on the last tick down`)
    assert.ok(Math.abs(r.yaw-yaw)<.01&&r.skid===0)
    assert.ok(Math.abs(r.wobble-wob)<.02,'the wobble of setting off has come on by then')
  }
})

test('a tumble rolls out without a jerk: its last part-turn eases from the rate it had onto the back',()=>{
  for(const [at,speed,board] of [[blue,25,false],[red,25,false],[red,32,false],[[0,3,500],25,false],[blue,24,true]]){
    const {r,run}=fall({kind:'ice',speed},{at,board}),s=r.crash
    let last=0,rate=0,jerk=0,top=0,turned=0,left=9
    run(40,null,phase('rest'),r=>{
      if(s.phase!=='roll'&&s.phase!=='slide')return
      const now=(s.roll-last)*120
      assert.ok(now>=-1e-9,'never backwards')
      if(s.phase==='slide'&&s.t<1/100)left=s.arc
      if(last)jerk=Math.max(jerk,Math.abs(now-rate))
      top=Math.max(top,now);rate=now;last=s.roll
    })
    assert.equal(s.roll,s.rest)
    assert.ok(Math.abs(Math.cos(s.rest-(board?2*Math.PI-.35:1.5*Math.PI))-1)<1e-9,'settled the right way up')
    assert.ok(top<=11.5,`never faster than ${top.toFixed(1)} rad/s`)
    assert.ok(jerk<1.2,`turning rate changed by ${jerk.toFixed(2)} rad/s in a tick`)
    assert.ok(left>=values.flop[0]-.05&&left<=values.flop[1]+.3,`${left.toFixed(2)} rad to go when the roll ran out`)
  }
})

test('over the tips with one ski still on, that ski never stands in the snow',()=>{
  const v=new T.Vector3()
  for(const [at,speed] of [[blue,16],[red,15],[[0,3,500],16],[[0,4,600],15]]){
    const f=fall({kind:'bank',speed},{at}),{r,run,c}=f,s=r.crash
    assert.equal(s.gear.length,1)
    const scene=new T.Scene(),a=new Rider(scene,false,defaultSkier,null),keep=s.gear[0].side>0?0:1
    let low=0,splayed=0
    run(40,null,phase('rest'),r=>{
      a.root.position.set(r.x,r.y+.012-.8*(r.sink||0),-r.d);a.root.rotation.set(r.pitch,-r.yaw,r.bank,'YXZ')
      a.pose(r.time,r,'ride');scene.updateMatrixWorld(true)
      const ski=a.parts[keep].base.userData.ski
      assert.ok(ski.visible)
      for(const z of [-.9,-.45,.45,.9]){v.set(0,0,z).applyMatrix4(ski.matrixWorld);low=Math.min(low,v.y-c.heightAt(v.x,-v.z))}
      splayed=Math.max(splayed,Math.abs(pose(r).splay))
    })
    assert.ok(low>-.08,`${(-low).toFixed(2)} m under the snow at worst`)
    assert.equal(splayed,1,'twisted out square while the body goes over')
    assert.equal(pose(r).splay,0,'and pointing down the hill again at rest')
    a.dispose()
  }
})

test('holding Tuck through a fall does not reach for a trick grab',()=>{
  const f=fall({kind:'bank',speed:19},{air:.3}),{r,run}=f
  assert.equal(r.contact,false)
  let most=0
  run(3,r=>({tuck:true}),null,r=>{most=Math.max(most,r.grab)})
  assert.equal(most,0)
})

test('on foot the figure stays stood up from one ski to the next',()=>{
  const {r,run}=fall({kind:'bank',speed:19}),s=r.crash,p={}
  let low=1,phases=[]
  run(200,r=>({tuck:!!r.crash&&r.crash.phase!=='grab'&&r.crash.phase!=='fall'}),phase('turn'),r=>{
    if(!s.foot||s.phase==='turn')return
    if(phases.at(-1)!==s.phase)phases.push(s.phase)
    pose(r,p)
    low=Math.min(low,p.on)
    assert.equal(p.walk,1,'feet close together')
  })
  assert.equal(phases.join(),'clickin,walk,clickin')
  assert.equal(low,1)
})

test('a board gets the same grab and slide, and an unhurried get-up',()=>{
  for(const [kind,how] of slams){
    const g=recover(how,'tap',{board:true})
    console.log(`board ${kind}: ${(g.r.length-g.from.length).toFixed(1)} m, up ${g.total.toFixed(1)} s after stopping`)
    assert.equal(g.r.crash,null)
    assert.ok(g.total>=4&&g.total<=10,`${g.total.toFixed(1)} s`)
    assert.ok(g.time.up>=values.upBoard-.01)
    if(kind==='tumble')assert.ok(Math.abs(g.time.strap-values.strapTime)<.02)
  }
  const m=at=>{const f=fall({kind:'ice',speed:kmh(40)},{board:true,at});f.run(40,null,phase('rest'));return f.r.length-f.from.length}
  assert.ok(m(blue)>=30&&m(blue)<=60&&m(red)>=30&&m(red)<=60)
})

test('stood in a hollow on foot, a ski on the boot bridges it: the boot comes up, the ski ends are not buried',()=>{
  // Both skis thrown on a blue; the second one stops in the gutter at the
  // side of the run, 0.3 m deep and 4 m across, and the rider stands in it
  // to click in with the first ski already on the other boot.
  const v=new T.Vector3()
  const f=fall({kind:'ice',speed:25},{at:blue}),{r,run,c}=f,s=r.crash
  const scene=new T.Scene(),a=new Rider(scene,false,defaultSkier,null)
  let low=0,hollow=0,rise=0,rate=0,stood=0
  const was=[0,0]
  run(200,taps,up,r=>{
    if(!r.crash)return
    for(let i=0;i<2;i++){rate=Math.max(rate,120*Math.abs(s.rise[i]-was[i]));was[i]=s.rise[i];rise=Math.max(rise,s.rise[i])}
    if(s.phase!=='clickin'||!s.gear.some(g=>g.on))return
    stood++
    a.root.position.set(r.x,r.y+.012-.8*(r.sink||0),-r.d);a.root.rotation.set(r.pitch,-r.yaw,r.bank,'YXZ')
    a.pose(r.time,r,'ride');scene.updateMatrixWorld(true)
    // How hollow the snow is under a ski length here, along the way the rider faces.
    const dip=q=>c.heightAt(r.x+Math.sin(r.yaw)*q,r.d+Math.cos(r.yaw)*q)
    hollow=Math.max(hollow,(dip(-.9)+dip(.9))/2-dip(0))
    for(let i=0;i<2;i++){
      if(s.gear.some(g=>(g.side>0?1:0)===i&&!g.on))continue
      const ski=a.parts[i].base.userData.ski
      for(const z of [-.9,-.45,0,.45,.9]){v.set(0,0,z).applyMatrix4(ski.matrixWorld);low=Math.min(low,v.y-c.heightAt(v.x,-v.z))}
    }
  })
  assert.equal(r.crash,null)
  assert.ok(stood>500&&hollow>.06,`stood ${(stood/120).toFixed(1)} s where the snow dips ${hollow.toFixed(2)} m under a ski`)
  assert.ok(low>-.03,`a ski on the boot ${(-low).toFixed(3)} m under the snow at worst`)
  assert.ok(rise>.05&&rise<=.3,`the boot came up ${rise.toFixed(3)} m`)
  assert.ok(rate<3,`never faster than ${rate.toFixed(2)} m/s`)
  assert.deepEqual(pose(r).rise,[0,0],'and nothing is left of it riding')
  a.dispose()
  // On flat-lying snow nothing lifts, and a board never does.
  const flat=fall({kind:'bank',speed:19},{at:blue})
  let most=0
  flat.run(200,taps,up,r=>{if(r.crash)most=Math.max(most,...r.crash.rise)})
  assert.ok(most<.04,`${most.toFixed(3)} m`)
  const board=fall({kind:'ice',speed:24},{board:true})
  board.run(60,held,up,r=>{if(r.crash)assert.deepEqual(r.crash.rise,[0,0])})
})

test('in a board tumble the arms stay open: no elbow flips from one side to the other',()=>{
  for(const [board,how] of [[true,{kind:'ice',speed:22.2}],[true,{kind:'ice',speed:28}],[false,{kind:'ice',speed:25}]]){
    const {r,run}=fall(how,{board}),a=new Rider(null,board,board?defaultBoard:defaultSkier,null)
    assert.equal(r.crash.kind,'tumble')
    let was=null,most=0
    run(40,null,phase('rest'),r=>{
      a.pose(r.time,r,'ride')
      const now=a.parts.map(p=>p.elbow.clone())
      if(was)for(let i=0;i<2;i++)most=Math.max(most,120*now[i].distanceTo(was[i]))
      was=now
    })
    assert.ok(most<6.5,`${board?'board':'skis'} at ${(how.speed*3.6).toFixed(0)} km/h: an elbow at ${most.toFixed(1)} m/s in the body's own frame`)
    a.dispose()
  }
})

test('posing a fall makes no garbage: the key poses are built once and reused',async()=>{
  const {PerformanceObserver}=await import('node:perf_hooks')
  const wait=()=>new Promise(r=>setTimeout(r,20))
  let collections=0
  for(const [how,board,ph] of [[{kind:'ice',speed:kmh(40)},false,'slide'],[{kind:'ice',speed:25},false,'roll'],[{kind:'bank',speed:19},false,'rest'],[{kind:'ice',speed:24},true,'roll']]){
    const {r,run}=fall(how,{board}),p={}
    run(40,null,phase(ph));run(.2)
    for(let i=0;i<3000;i++)pose(r,p)
    let n=0
    const seen=new PerformanceObserver(l=>{n+=l.getEntries().length})
    seen.observe({entryTypes:['gc']})
    await wait();n=0
    // 60,000 poses: at a kilobyte or more each (the key poses rebuilt every
    // call) that was twenty collections and more; with nothing made, next to none.
    for(let i=0;i<60000;i++)pose(r,p)
    await wait();seen.disconnect()
    collections+=n
    const hand=p.hand,foot=p.foot
    pose(r,p)
    assert.ok(p.hand===hand&&p.foot===foot,'the same arrays filled in again')
  }
  console.log(`${collections} collections in 240,000 poses of a fall`)
  assert.ok(collections<=8,`${collections} collections in 240,000 poses`)
})

test('a fall on the wall of the halfpipe comes round to slide down the pipe: nobody is thrown off the lip',async()=>{
  const {pilot}=await import('../src/park.js')
  const c=makeCourse(0,0,{},'park'),r=spawn(c,false),u=still(),pipe=c.layout.pipe
  let fell=false
  for(let i=0;i<120*120&&!fell;i++){
    pilot(c,r,2,u);tick(r,c,u,step,true,()=>{},{trickassist:true})
    if(r.pipe&&Math.abs(r.x-c.center(r.d))>3&&r.d>pipe.p0+15){tumble(r,1,()=>{},{kind:'land',speed:r.speed});fell=true}
  }
  assert.ok(fell&&r.crash.pipe,'put down part way up the wall')
  assert.ok(r.speed>8,`${(r.speed*3.6).toFixed(0)} km/h`)
  let high=0,t=0
  for(;t<20&&r.crash.phase!=='rest';t+=step){
    tick(r,c,still(),step,true,()=>{},{trickassist:true})
    high=Math.max(high,r.y-c.heightAt(r.x,r.d))
  }
  assert.ok(high<4,`${high.toFixed(1)} m off the snow at most`)
  assert.ok(t<9,`stopped ${t.toFixed(1)} s after the fall began`)
  assert.ok(Math.abs(r.x-c.center(r.d))<pipe.edge+1&&r.d<pipe.d1,'in the pipe')
  // Anywhere else the fall does not touch the heading while the rider fights for balance.
  assert.equal(fall({kind:'land',speed:10}).r.crash.pipe,false)
})

test('stood on the halfpipe wall outside pipe riding (getting up after a fall there), the first-person eyes are not in the snow',async()=>{
  const {chase}=await import('../src/camera.js')
  const c=makeCourse(5,2,{},'park'),pipe=c.layout.pipe
  let least=9,n=0
  for(let d=pipe.p0+10;d<pipe.p1-10;d+=20)for(const side of [-1,1])for(const out of [pipe.F+1,pipe.lip-1.5,pipe.lip-.3,pipe.lip])for(let yaw=-3;yaw<=3;yaw+=.5){
    const r=spawn(c,false),view={cameraMode:'eyes',calm:false,anim:0,followAngle:0,followPitch:0,extraY:0}
    r.d=d;r.x=c.center(d)+side*out;r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=yaw;r.speed=3;r.pipe=null
    let v
    for(let i=0;i<30;i++)v=chase(view,r,c,1.6,1/60)
    least=Math.min(least,v.y-c.heightAt(v.x,-v.z));n++
  }
  assert.ok(n>500&&least>.6,`eyes ${least.toFixed(2)} m over the snow at the least, in ${n} places on the walls`)
})

const blank2d=()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})
test('a sliding ski leaves a groove in the snow that stays',async()=>{
  const had=globalThis.document
  globalThis.document={createElement:()=>({getContext:blank2d})}
  try{
    const {Tracks}=await import('../src/powder.js')
    const {r,run,c}=fall({kind:'bank',speed:19}),tracks=new Tracks(new T.Group(),c)
    const before=tracks.written
    let slid=0,px=0,pd=0,cut=0
    const g=r.crash.gear[0]
    run(40,null,phase('rest'),r=>{
      r.crash.gear.forEach((g,i)=>tracks.groove(g,i))
      if(!g.held&&g.h===0&&g.cut){slid+=Math.hypot(g.x-px,g.d-pd);cut++}
      px=g.x;pd=g.d
    })
    const laid=tracks.written-before
    assert.ok(slid>10)
    // Two furrows, one for each brake arm, in pieces half a metre long.
    assert.ok(laid%2===0&&laid>2*slid/.75&&laid<2*2*slid/.5+4,`${laid} pieces for ${slid.toFixed(1)} m, two skis`)
    // The last pieces end at a ski, on the snow, no further apart than the arms are.
    const a=tracks.older.data,size=14,end=k=>{const o=((tracks.kept-1-(tracks.oi-k+tracks.kept)%tracks.kept)*4+2)*size;return {x:(a[o]+a[o+size])/2,d:-(a[o+2]+a[o+size+2])/2,y:a[o+1]}}
    const one=end(1),other=end(2)
    assert.ok(r.crash.gear.some(g=>Math.hypot(one.x-g.x,one.d-g.d)<.6),'the groove ends at a ski')
    assert.ok(Math.abs(one.y-c.heightAt(one.x,one.d))<.12)
    const gap=Math.hypot(one.x-other.x,one.d-other.d)
    assert.ok(gap>=.089&&gap<=.151,`${gap.toFixed(3)} m between the two furrows`)
    // Nothing is cut while it is in the air or back on the boot, and the groove is kept.
    const kept=tracks.written
    tracks.groove({...g,h:.3},0);tracks.groove({...g,on:true},0);tracks.groove(null,1)
    assert.equal(tracks.written,kept)
  }finally{globalThis.document=had}
})

test('the same fall goes the same way every time',()=>{
  const once=()=>{
    const {r,run,from}=fall({kind:'ice',speed:25},{at:red})
    run(40,null,phase('rest'))
    return JSON.stringify([r.length-from.length,r.time,r.x,r.d,r.crash])
  }
  assert.equal(once(),once())
})

// What a play-through of the two parts joined showed (round 4): each of
// these went wrong in the real game and is pinned here.

// The figure's neck, hands and pole tips over the snow under the rider.
function figure(board=false){
  const a=new Rider(null,board,board?defaultBoard:defaultSkier,null),g=a.spinGroup
  const at=p=>p.clone().applyQuaternion(g.quaternion).add(g.position)
  return {a,
    neck:()=>at(a.head.position.clone().applyQuaternion(a.body.quaternion).add(a.body.position)),
    tips:()=>a.parts.map(p=>at(new T.Vector3(0,-1.2,0).applyQuaternion(p.pole.quaternion).add(p.pole.position)))}
}
const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))

test('a body sliding into the bank at the side of the run is turned along it, not bounced: no heading set and no speed cut in one tick',()=>{
  for(const how of [{kind:'ice',speed:20},{kind:'ice',speed:kmh(50)},{kind:'bank',speed:16}]){
    for(const side of [-1,1]){
      const f=fall(how,{at:blue,before:r=>{
        const c=makeCourse(blue[0],blue[1],{},'free')
        r.x=c.center(r.d)+side*(c.half(r.d)+2.8);r.yaw=c.direction(r.d)+side*.7;r.y=r.ground=c.heightAt(r.x,r.d)
      }}),{r,run,c,events}=f
      let was=[r.yaw,r.speed,r.yaw+r.skid],step=0,cut=0,face=0,out=0,pressed=0
      run(40,null,phase('rest'),r=>{
        const off=Math.abs(r.x-c.center(r.d))-c.half(r.d)
        out=Math.max(out,off)
        if(off>3.44)pressed++
        step=Math.max(step,Math.abs(r.yaw-was[0]));cut=Math.max(cut,was[1]-r.speed);face=Math.max(face,Math.abs(r.yaw+r.skid-was[2]))
        was=[r.yaw,r.speed,r.yaw+r.skid]
      })
      assert.equal(r.crash.phase,'rest')
      assert.ok(pressed>=5,`${how.speed}: it did reach the bank (${pressed} ticks against it)`)
      assert.ok(out<3.46,'and is held at it')
      assert.equal(events.filter(e=>e[0]==='bank').length,0,'no Deep snow message over the fall')
      assert.ok(step<.035,`${how.speed}: heading ${step.toFixed(3)} rad in one tick (it was set .3 rad off the run in one)`)
      assert.ok(cut<.8,`${how.speed}: ${cut.toFixed(2)} m/s lost in one tick (45 % of it went in one)`)
      assert.ok(face<.1,`the body turns ${face.toFixed(3)} rad in a tick at most`)
      // Turned along the bank: going down the run, not into the snow beside it.
      assert.ok(side*(r.yaw-c.direction(r.d))<.08,'it ends up going along the bank')
    }
  }
})

test('the bank that begins a fall turns the slide at once, but the body comes round to it over the next half second',()=>{
  const c=makeCourse(blue[0],blue[1],{},'free'),r=spawn(c,false),u=still(),events=[]
  r.time=5;r.d=blue[2];r.x=c.center(r.d)+c.half(r.d)+3.2;r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(r.d)+.6;r.speed=20
  // The hands, over the snow: the figure's own turn (stance.js spin) and the heading together.
  const a=new Rider(null,false,defaultSkier,null),up=new T.Vector3(0,1,0)
  const hands=()=>{a.pose(r.time,r,'ride');return a.parts.map(p=>p.glove.position.clone().applyQuaternion(a.spinGroup.quaternion).add(a.spinGroup.position).applyAxisAngle(up,-r.yaw))}
  let was=null,jump=0,face=0,swing=0,held=hands(),reach=0
  for(let i=0;i<120*3;i++){
    const before=r.crash
    tick(r,c,u,step,true,(n,v)=>events.push(n),{gentle:false})
    if(!before&&!r.crash)r.speed=20
    if(was&&r.crash){jump=Math.max(jump,Math.abs(r.yaw-was[0]));face=Math.max(face,Math.abs(r.yaw+r.skid-was[1]))}
    if(r.crash)swing=Math.max(swing,Math.abs(r.crash.swing))
    was=[r.yaw,r.yaw+r.skid]
    if(i%2)continue
    const now=hands()
    if(r.crash&&r.crash.age<.2)for(let k=0;k<2;k++)reach=Math.max(reach,now[k].distanceTo(held[k]))
    held=now
  }
  assert.ok(r.crash&&events.includes('bank'),'the bank brought the rider down')
  assert.ok(jump>.5,`the way they are going was turned ${jump.toFixed(2)} rad there and then`)
  assert.ok(swing>.5,'and the body was left that much to come round')
  assert.ok(face<.06,`but the figure never turned more than ${face.toFixed(3)} rad in a tick`)
  // (The chest holds its line and the skis are not read as skidding: neither takes the knock for a turn.)
  assert.ok(reach<.15,`and no hand went further than ${reach.toFixed(2)} m in a frame as it happened`)
  assert.ok(Math.abs(r.crash.swing)<.1,`three seconds on it has come round (${r.crash.swing.toFixed(3)} rad left)`)
})

test('getting up with the skis on, no pole flips end over end: a tip never goes further than a hand can swing it in one frame',()=>{
  for(const side of [-1,1])for(const hold of [false,true])for(const how of [{kind:'solid',speed:14,dir:'side'},{kind:'ice',speed:kmh(40)},{kind:'land',speed:10}]){
    const {r,run}=fall(how,{side}),{a,tips}=figure()
    run(40,null,phase('rest'))
    let was=null,most=0,n=0
    run(30,r=>hold?{tuck:true}:taps(r),up,r=>{
      if(++n%2)return
      a.pose(r.time,r,'ride')
      const now=tips()
      if(was&&r.crash?.phase==='up')most=Math.max(most,now[0].distanceTo(was[0]),now[1].distanceTo(was[1]))
      was=now
    })
    assert.equal(r.crash,null)
    // (2.3 m in one frame before: the pole lay the way the forearm pointed, and flipped as the forearm passed upright.)
    assert.ok(most<.3,`${how.kind} side ${side}${hold?' hurried':''}: a pole tip moved ${most.toFixed(2)} m in one 60 Hz frame`)
    a.dispose()
  }
})

test('after fetching a ski the rider steps round the short way to face down the run, however many times the walk turned them about',()=>{
  for(const wound of [0,1,-2,3])for(const hold of [false,true]){
    const {r,run,c}=fall({kind:'bank',speed:16},{at:blue})
    run(120,r=>hold?{tuck:true}:taps(r),phase('clickin'))
    // As a walk round a hut or a net leaves it: whole turns on the heading.
    r.crash.yaw+=wound*2*Math.PI
    run(60,r=>hold?{tuck:true}:taps(r),phase('turn'))
    const from=r.crash.yaw,ahead=Math.atan((c.center(r.d+20)-r.x)/20)
    let was=from,turned=0,fastest=0
    run(20,r=>hold?{tuck:true}:null,up,r=>{
      if(!r.crash)return
      turned+=Math.abs(r.crash.yaw-was);fastest=Math.max(fastest,Math.abs(r.crash.yaw-was)/step);was=r.crash.yaw
    })
    assert.equal(r.crash,null)
    assert.ok(Math.abs(turned-Math.abs(turn(from,ahead)))<.05,`wound ${wound}: turned ${turned.toFixed(2)} rad on the spot, the short way is ${Math.abs(turn(from,ahead)).toFixed(2)}`)
    assert.ok(turned<=Math.PI+.01)
    assert.ok(fastest<=values.spinUp*(hold?1.5:1)+.01,`stepped round at ${fastest.toFixed(1)} rad/s at most`)
    assert.ok(Math.abs(r.yaw-ahead)<.03&&Math.abs(r.yaw)<1.6,'and sets off with a heading inside one turn')
  }
})

// A wall square across the rider's way, `ahead` m on, as solids.js keeps them.
function walled(c,r,ahead=9,tilt=.25){
  const dir=c.direction(r.d+ahead)
  const o={kind:'building',x:r.x+Math.sin(dir)*ahead,d:r.d+Math.cos(dir)*ahead,a:-dir+tilt,ex:3,ez:.4,rr:0,R:3.1,h:3,top:1e9}
  c.solids=Object.assign([o],{reach:o.R})
  return o
}
test('a hit that stops the rider dead is no roll over the tips: they fold up where they are, and the figure does not turn with the bounce',()=>{
  for(const v of [kmh(40),kmh(63),kmh(90)]){
    const c=makeCourse(blue[0],blue[1],{},'free'),r=spawn(c,false),u=still(),events=[]
    r.time=5;r.d=blue[2];r.x=c.center(r.d);r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(r.d);r.speed=v
    for(let i=0,on=0;i<1200&&on<60;i++){r.speed=v;tick(r,c,u,step,true);on=r.contact?on+1:0}
    walled(c,r)
    const p={}
    let was=null,yawed=0,faced=0,hit=null,laid=0,grabbed=0,seen=[]
    for(let i=0;i<120*8;i++){
      if(!r.crash)r.speed=v
      tick(r,c,u,step,true,(n,x)=>events.push([n,x]))
      if(r.crash){
        if(!hit){hit={x:r.x,d:r.d,left:r.speed};yawed=Math.abs(r.yaw-was[0]);faced=Math.abs(r.yaw+r.skid-was[1])}
        else faced=Math.max(faced,Math.abs(r.yaw+r.skid-was[1]))
        pose(r,p);laid=Math.max(laid,Math.abs(p.ax))
        if(seen.at(-1)!==r.crash.phase)seen.push(r.crash.phase)
        if(r.crash.phase==='grab')grabbed=r.crash.t
        if(r.crash.phase==='rest')break
      }
      was=[r.yaw,r.yaw+r.skid]
    }
    const s=r.crash
    assert.ok(hit&&hit.left<values.carry,`${(v*3.6).toFixed(0)} km/h: stopped by the wall (${hit?.left.toFixed(1)} m/s left)`)
    assert.equal(s.cause,'solid')
    assert.equal(s.kind,'forward','down forward, whatever the speed was')
    assert.equal(s.over,false,'not over the tips')
    assert.equal(seen.join(),'grab,fall,slide,rest','and no roll')
    assert.ok(laid<.01,'the figure is never turned over')
    assert.ok(grabbed<=values.grabDead+.01,`hardly a grab: ${grabbed.toFixed(2)} s`)
    // What comes off is still what the speed of the hit says.
    assert.equal(s.gear.length,s.speed>=values.both?2:s.speed>=values.release?1:0)
    assert.ok(Math.hypot(r.x-hit.x,r.d-hit.d)<1.5,'they go down where they were stopped')
    assert.ok(yawed>.8,`solids.js turned the heading ${yawed.toFixed(2)} rad in the tick of the hit`)
    assert.ok(faced<.06,`the figure turned ${faced.toFixed(3)} rad in a tick at most`)
    // With a ski off the get-up is the one out of a squat, and then the walk.
    if(s.gear.length){
      for(let i=0;i<120*30&&r.crash?.phase!=='walk';i++){Object.assign(u,still(),{tuck:true});tick(r,c,u,step,true)}
      assert.equal(r.crash?.phase,'walk')
    }
  }
  // With speed left to go on (a tree clipped at 80 km/h keeps three tenths of it) the fall is as it was.
  const {r}=fall({kind:'tree',speed:kmh(80),dir:'front'},{before:r=>{r.speed*=.3}})
  assert.equal(r.crash.kind,'tumble')
  const over=fall({kind:'tree',speed:16,dir:'front'}).r
  assert.ok(over.crash.over&&over.crash.kind==='forward')
})

// A rider coming down in the park part of the way through a flip (tricks.js).
function bailed(axis,flip,{sw=false,v=24}={}){
  const c=makeCourse(0,1,{},'park'),r=spawn(c,false),u=still(),events=[]
  r.time=5;r.d=300;r.x=c.center(300);r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(300);r.speed=v
  for(let i=0,on=0;i<1200&&on<60;i++){r.speed=v;tick(r,c,u,step,true);on=r.contact?on+1:0}
  r.speed=v
  Object.assign(r,{contact:false,y:r.y+2.2,vy:1,air:.5,jump:2.2,axis,flip,flipVelocity:5.7,flipGoal:2*Math.PI,flipDir:1,picked:true,switch:sw,fromSwitch:sw,peak:3,airAt:r.time-.5,lastTakeoff:r.time-.5})
  return {c,r,u,events,emit:(n,x)=>events.push([n,x,r.time])}
}
test('a flip that is not round at the landing is a crash there and then: no standing up, no balance grab, the body rolls on from where it was',()=>{
  for(const [axis,flip,sw] of [[3,2.4,false],[2,2.6,false],[3,2.4,true],[2,1.2,false]]){
    const {c,r,u,events,emit}=bailed(axis,flip,{sw}),{a,neck}=figure()
    let landed=0,high=0,was=null,step1=0,seen=[],n=0,rolled=null,back=0
    for(let i=0;i<120*14;i++){
      tick(r,c,u,step,true,emit,{trickassist:false})
      if(r.crash&&!landed){
        landed=r.time
        const want=r.crash.roll
        assert.ok(r.crash.flipped,'it came down part of the way over')
        assert.equal(r.crash.phase,'roll','and is rolling at once')
        assert.equal(r.crash.kind,'tumble')
        assert.ok(want>values.askew&&want<2*Math.PI-values.askew)
      }
      if(r.crash&&seen.at(-1)!==r.crash.phase)seen.push(r.crash.phase)
      if(r.crash&&r.crash.phase==='roll'){if(rolled!==null)back=Math.min(back,r.crash.roll-rolled);rolled=r.crash.roll}
      if(++n%2)continue
      a.pose(r.time,r,'ride')
      const at=neck()
      if(landed&&r.time-landed<1.5)high=Math.max(high,at.y)
      if(was&&landed&&r.time-landed<.25)step1=Math.max(step1,at.distanceTo(was))
      was=at
      if(r.crash?.phase==='rest')break
    }
    assert.ok(landed,'a fall')
    assert.equal(seen.join(),'roll,slide,rest')
    assert.equal(back,0,'the roll only ever goes on the way they are travelling')
    assert.deepEqual(events.filter(e=>e[0]==='fall'||e[0]==='down').map(e=>e[0]),['fall','down'])
    assert.ok(events.find(e=>e[0]==='down')[2]-landed<.02,'down at once')
    assert.equal(a.springs.flip.x,0,'rider.js has nothing left of the flip to ease upright')
    // (Before: on its feet .1 s after the landing, neck 1.4 m up, arms out for .4 s.)
    assert.ok(high<1.25,`axis ${axis} from ${flip} rad${sw?' switch':''}: the neck is never more than ${high.toFixed(2)} m off the snow after the landing`)
    assert.ok(step1<.3,`and the figure carries on from how it came down: the neck moved ${step1.toFixed(2)} m in a frame at most`)
    assert.equal(r.crash.gear.length,2,'both skis thrown')
    a.dispose()
  }
})

test('a landing short of the spin, or a cork or a board flip not round, goes down at once too: a tenth of a second, not a balance grab',()=>{
  // Sideways at the snow, at 20 m/s: a tumble by its speed, begun without the reel.
  {
    const {c,r,u,emit}=bailed(0,0,{v:20});r.spin=1.9
    for(let i=0;i<120*3&&!r.crash;i++)tick(r,c,u,step,true,emit,{trickassist:false})
    assert.ok(r.crash&&!r.crash.flipped)
    assert.equal(r.crash.cause,'land')
    assert.equal(r.crash.grab,values.grabLand)
    assert.ok(r.crash.reel<.35,'with little of the arms-out pose')
  }
  // A cork half way round: no roll to hand it to, so the figure brings it out as it goes down, not before.
  {
    const {c,r,u,emit}=bailed(1,2.6),a=new Rider(null,false,defaultSkier,null)
    let landed=0,early=9,n=0
    for(let i=0;i<120*3;i++){
      tick(r,c,u,step,true,emit,{trickassist:false})
      if(r.crash&&!landed)landed=r.time
      if(++n%2)continue
      a.pose(r.time,r,'ride')
      if(landed&&r.time-landed>.09&&r.time-landed<.11)early=Math.abs(a.springs.flip.x-Math.round(a.springs.flip.x/(2*Math.PI))*2*Math.PI)
    }
    assert.ok(r.crash&&!r.crash.flipped&&r.crash.grab===values.grabLand)
    assert.ok(early>.8,`a tenth of a second on it is still ${early.toFixed(2)} rad over (it was upright by then)`)
    a.dispose()
  }
})

test('a body thrown off the snow while it is down has not jumped: no airtime, no trick, no flip from the held control, nothing for the Highest Jump board',async()=>{
  const {jumpRun,leastJump}=await import('../src/boards.js')
  for(const mode of ['free','park']){
    const {r,run,events,c}=fall({kind:'ice',speed:25},{at:red,mode})
    const store={},leap=jumpRun({getItem:k=>store[k]??null,setItem(k,v){store[k]=v},removeItem(k){delete store[k]}},{c,board:false,name:'t',date:'d',id:'i'})
    run(3,null,phase('slide'))
    assert.ok(moving(r))
    // Bounced two metres up off a roll in the piste, Tuck held to hurry the get-up.
    Object.assign(r,{contact:false,y:r.y+2.2,vy:2,air:0,lastTakeoff:r.time,peak:0})
    const from=events.length
    let said=''
    run(4,r=>({tuck:true}),r=>r.contact,r=>{for(const e of events.slice(from))if(e[0]==='style')said=leap.land(r,e[1])||said})
    assert.ok(r.contact&&r.crash,'back on the snow, still down')
    const since=events.slice(from)
    assert.equal(since.filter(e=>e[0]==='style').length,0,`${mode}: no trick called`)
    assert.deepEqual(since.filter(e=>e[0]==='land').map(e=>e[1]),[0],'the thump is heard, with no airtime to show')
    assert.equal(r.flip||0,0,'and the control held did not flip them')
    assert.equal(said,'')
    assert.equal(Object.keys(store).length,0,'nothing written to the board')
    assert.ok(leastJump<2.2)
  }
})
const moving=r=>['grab','fall','roll','slide'].includes(r.crash?.phase)

test('the camera through a fall: the helmet view goes down to the snow and comes up again, and neither view jerks at a bounce or when the rider sets off',async()=>{
  const {chase}=await import('../src/camera.js')
  const turned=(a,b)=>Math.abs(turn(a,b))
  // 1. A fall that begins at the bank (the heading is set in one tick) and ends, ski fetched, with the walk's turns still on the heading.
  for(const mode of ['follow','eyes']){
    const c=makeCourse(blue[0],blue[1],{},'free'),r=spawn(c,false),u=still()
    r.time=5;r.d=blue[2];r.x=c.center(r.d)+c.half(r.d)+3.2;r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(r.d)+.6;r.speed=20
    const view={cameraMode:mode,calm:false,anim:1,followAngle:r.yaw,followPitch:0,extraY:0}
    let was=null,most=0,low=9,stood=0,wound=false,n=0,atBank=-1,atGo=-1,fell=false,went=false
    for(let i=0;i<120*90&&atGo<0;i++){
      const had=r.crash
      Object.assign(u,still(),{tuck:!!r.crash})
      tick(r,c,u,step,true,()=>{},{gentle:false})
      if(!had&&!r.crash&&!fell)r.speed=20
      if(!had&&r.crash)fell=true
      if(had&&!r.crash)went=true
      if(r.crash?.phase==='clickin'&&!wound){wound=true;r.crash.yaw+=4*Math.PI}
      if(++n%2)continue
      // The first frame drawn after the bounce, and after setting off.
      const v=chase(view,r,c,1.6,1/60),eye=v.y-c.heightAt(v.x,-v.z)
      if(was!==null){
        const by=turned(was,v.yaw)
        most=Math.max(most,by)
        if(fell&&atBank<0)atBank=by
        if(went){atGo=by;stood=eye}
      }
      if(r.crash&&(r.crash.phase==='slide'||r.crash.phase==='rest'))low=Math.min(low,eye)
      was=v.yaw
    }
    assert.ok(wound&&!r.crash,'down, up, ski fetched and away')
    assert.ok(Math.abs(r.yaw)<1.6,'the heading is back inside one turn')
    // (The bank turned the heading .9 rad in a tick, and setting off took 4 pi off it.)
    assert.ok(atBank<.03,`${mode}: the view turned ${atBank.toFixed(3)} rad in the frame of the bounce`)
    assert.ok(atGo<.03,`${mode}: and ${atGo.toFixed(3)} rad in the frame the rider set off`)
    assert.ok(most<.09,`${mode}: ${most.toFixed(3)} rad in one frame at most, all the way through`)
    if(mode==='eyes'){
      assert.ok(low<.7,`the eyes go down to ${low.toFixed(2)} m with the head`)
      assert.ok(stood>1.2,`and are back up at ${stood.toFixed(2)} m when the rider is`)
    }
  }
})

test('a marker pole: a loose ski is turned aside with room left to stand beside it, and on foot the rider goes round the pole, never through it',()=>{
  const once=pole=>{
    const f=fall({kind:'bank',speed:16},{at:blue}),{r,run,c}=f,g=r.crash.gear[0]
    if(pole)c.solids=Object.assign([pole],{reach:pole.R})
    run(60,null,phase('rest'))
    const lay=[g.x,g.d,g.v]
    let near=9
    run(120,r=>({tuck:true}),up,r=>{if(pole&&r.crash&&r.crash.phase!=='rest'&&r.crash.phase!=='up')near=Math.min(near,Math.hypot(r.x-pole.x,r.d-pole.d))})
    return {r,g,lay,near}
  }
  // Where the ski stops with nothing in its way; then the same fall with a pole standing right there.
  const free=once(null)
  const pole={kind:'pole',x:free.lay[0]+.1,d:free.lay[1]-.2,a:0,ex:0,ez:0,rr:.04,R:.04,h:1.5,top:1e9}
  const {r,g,lay,near}=once(pole)
  assert.equal(lay[2],0,'the ski has stopped')
  const off=Math.hypot(lay[0]-pole.x,lay[1]-pole.d)
  assert.ok(off>.7,`the ski lies ${off.toFixed(2)} m from the pole (it lay against it)`)
  assert.equal(r.crash,null,'fetched and away')
  assert.ok(g.on)
  assert.ok(near>.42,`the rider was never nearer the pole than ${near.toFixed(2)} m (stood in it for the click-in before)`)
})

test('a skier who fell riding switch faces the way they walk, the poles hang behind them, and they set off forwards',()=>{
  const {r,run,c}=fall({kind:'bank',speed:16},{at:blue,before:r=>{r.switch=true}}),{a,tips}=figure()
  const facing=()=>{const q=a.spinGroup.quaternion,v=new T.Vector3(0,0,-1).applyQuaternion(q);return r.yaw+Math.atan2(v.x,-v.z)}
  let was=null,jerk=0,n=0,behind=0,stood=0
  run(120,taps,phase('clickin'),r=>{
    if(++n%2)return
    a.pose(r.time,r,'ride')
    const f=facing()
    // (Stood up and on foot: laid over in the fall the figure has no one way it faces.)
    if(was!==null&&(r.crash.phase==='walk'||r.crash.phase==='up'&&r.crash.t>r.crash.span-.5))jerk=Math.max(jerk,Math.abs(turn(was,f)))
    was=f
    if(r.crash.phase==='walk'&&r.crash.t>1.5){
      stood++
      // Both tips behind the heels (figure frame: +z is behind), not crossed in front of the legs.
      const q=a.spinGroup.quaternion.clone().invert()
      if(tips().every(t=>t.sub(a.spinGroup.position).applyQuaternion(q).z>.1))behind++
      // And the figure faces the way it is walking.
      assert.ok(Math.abs(turn(f,r.crash.yaw))<.2,'faces the way of the walk')
    }
  })
  assert.equal(r.crash.phase,'clickin')
  assert.equal(r.switch,false,'no longer switch once on foot')
  assert.ok(jerk<.12,`getting to the feet the figure turned ${jerk.toFixed(3)} rad in a frame at most`)
  assert.ok(stood>20&&behind===stood,`poles behind in ${behind} of ${stood} frames on foot`)
  run(60,r=>({tuck:true}),up)
  assert.ok(!r.crash&&!r.switch&&Math.abs(r.yaw-Math.atan((c.center(r.d+20)-r.x)/20))<.03)
  a.dispose()
})

test('the click-in prompt says a held control hurries it, and thrown forward the arms are not held out level like a T',()=>{
  const {r,run,events}=fall({kind:'bank',speed:16},{at:blue})
  run(120,taps,phase('clickin'))
  assert.ok(events.some(e=>e[0]==='prompt'&&/^Click in: hold any control/.test(e[1])))
  for(const how of [{kind:'bank',speed:16},{kind:'ice',speed:25},{kind:'ice',speed:kmh(40)}]){
    const f=fall(how),p={}
    f.run(1,null,r=>r.crash.phase!=='grab',r=>pose(r,p))
    const [l,rt]=p.hand
    assert.ok(Math.abs(l[1]-rt[1])>.3,`${f.r.crash.kind}: one hand ${Math.abs(l[1]-rt[1]).toFixed(2)} m higher than the other`)
    assert.ok(Math.abs(l[0]-rt[0])>1.2,'and still wide')
  }
})

test('below the finish line a loose ski stays by the rider: it is not put back up at the line',()=>{
  const c=makeCourse(0,1,{},'free'),r=spawn(c),trip=roamRide(c)
  r.time=5;r.d=c.length+40;r.x=c.center(r.d);r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(r.d);r.speed=20
  tumble(r,1,()=>{},{kind:'solid',speed:20})
  let far=0,off=0
  for(let i=0;i<120&&r.crash;i++){
    trip.step(r,still(),step,true,{})
    r.crash?.gear.forEach(g=>{if(!g.on&&!g.held){off++;far=Math.max(far,Math.abs(g.d-r.d))}})
  }
  assert.ok(off>50,'a ski came off')
  assert.ok(far<15,`a second after the fall it lay ${far.toFixed(0)} m away`)
})
test('coming down upside down, or with some spin left, the figure goes into the snow from where it was in the air',()=>{
  for(const flip of [2.2,3.1,4.2])for(const spin of [0,1.2,-1.2])for(const axis of [2,3]){
    const {c,r,u,emit}=bailed(axis,flip),{a}=figure();r.spin=spin
    let was=null,most=0,landed=0
    for(let i=0;i<120*3;i++){
      if(!r.crash&&!r.contact){r.flip=flip;r.spin=spin}
      tick(r,c,u,step,true,emit,{trickassist:false})
      if(r.crash)landed||=r.time
      if(i%2)continue
      a.pose(r.time,r,'ride')
      const g=a.spinGroup,at=a.parts.map(p=>g.localToWorld(p.ankle.clone()).sub(a.root.position))
      if(was&&landed&&r.time-landed<.3)most=Math.max(most,...at.map((p,i)=>p.distanceTo(was[i])))
      was=at
    }
    assert.ok(landed,'a fall')
    assert.ok(most<.4,`axis ${axis}, ${flip} rad over, ${spin} round: a boot moved ${most.toFixed(2)} m in one frame`)
    a.dispose()
  }
})
test('drawing the same moment of a fall again leaves the poles where they were',()=>{
  const {run}=fall({kind:'ice',speed:16}),{a,tips}=figure();let n=0,most=0
  run(12,null,()=>false,r=>{
    if(++n%2)return
    a.pose(r.time,r,'ride');const was=tips();a.pose(r.time,r,'ride')
    tips().forEach((t,i)=>{most=Math.max(most,t.distanceTo(was[i]))})
  })
  assert.ok(most<.01,`a tip moved ${most.toFixed(2)} m with no time gone by`)
})
test('hit in the middle of a flip, the body keeps going round until it lands',()=>{
  const c=makeCourse(0,1,{},'free'),r=spawn(c);r.time=5;r.d=300;r.x=c.center(300);r.ground=c.heightAt(r.x,300)
  Object.assign(r,{y:r.ground+6,jump:6,contact:false,vy:1,air:.4,airAt:4.6,speed:12,hopped:true,picked:true,axis:3,flip:3,flipVelocity:9,flipGoal:2*Math.PI,flipDir:1})
  tumble(r,1,()=>{},{kind:'tree',speed:12})
  for(let i=0;i<36;i++)tick(r,c,{...still(),tuck:true},step,true)
  assert.ok(!r.contact&&r.flip>5,`it got to ${r.flip.toFixed(1)} rad`)
  assert.ok(r.flip<=2*Math.PI+1e-6,'and the held control asks for no more turns')
})
test('lying by a trunk is not being stuck: the body stays where it came to rest and is not moved as it gets up',()=>{
  const c=makeCourse(1,0,{},'free');c.solids=colliders(c,propsOf(c),solidsOf(c))
  const r=spawn(c),u=still();Object.assign(r,{time:5,x:16.4,d:316.35,yaw:.2,speed:14});r.y=r.ground=c.heightAt(r.x,r.d)
  let at=null,moved=0,put=0
  for(let i=0;i<120*20;i++){
    tick(r,c,u,step,false,n=>{if(n==='reposition')put++},{gentle:false})
    if(r.crash?.phase==='rest'){at??=[r.x,r.d];moved=Math.max(moved,Math.hypot(r.x-at[0],r.d-at[1]))}
  }
  assert.ok(at,'came to rest')
  assert.ok(moved<.1&&!put,`it crept ${moved.toFixed(2)} m in 20 s`)
})
test('a skier who fell riding switch does not lurch as they turn to walk',()=>{
  for(const [m,q] of [[0,1],[2,3]]){
    const c=makeCourse(m,q,{},'free'),r=spawn(c),{a}=figure();Object.assign(r,{time:5,d:150,x:c.center(150),yaw:c.direction(150),speed:26,switch:true});r.y=r.ground=c.heightAt(r.x,r.d)
    tumble(r,1,()=>{},{kind:'land',speed:26})
    let was=null,most=0,walk=0
    for(let i=0;i<120*60&&r.crash&&walk<30;i++){
      const last=r.crash.phase
      tick(r,c,{...still(),tuck:true},step,true)
      a.pose(r.time,r,'ride');a.root.rotation.set(r.pitch,-r.yaw,r.bank,'YXZ');a.root.updateMatrixWorld(true)
      const at=a.head.getWorldPosition(new T.Vector3()).sub(a.root.position)
      if(r.crash?.phase==='walk'){walk++;if(last==='up'||last==='walk')most=Math.max(most,at.distanceTo(was))}
      was=at
    }
    assert.equal(walk,30)
    assert.ok(most<.15,`the head moved ${most.toFixed(2)} m in one tick`)
    a.dispose()
  }
})
test('a fall against a tree is known as one, whichever way the tree was met: the message on the screen goes by it',()=>{
  const c=makeCourse(1,0,{},'free');c.solids=colliders(c,propsOf(c),solidsOf(c))
  const r=spawn(c),said=[];Object.assign(r,{time:5,x:16.4,d:316.35,yaw:.2,speed:14});r.y=r.ground=c.heightAt(r.x,r.d)
  for(let i=0;i<1200&&!said.includes('down');i++)tick(r,c,still(),step,false,n=>said.push(n),{gentle:false})
  assert.ok(said.includes('tree')&&said.includes('down'))
  assert.equal(r.crash.what,'tree')
})
