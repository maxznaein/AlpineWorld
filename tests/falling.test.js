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
import {propsOf} from '../src/scenery.js'
import {solidsOf} from '../src/signage.js'
import {shots} from '../src/audio-mix.js'

const kmh=v=>v/3.6
const blue=[0,5,400],red=[0,1,300]   // ordinary pitches: about 1 in 5 and 1 in 4
// A rider set down at a spot on a run, settled on the snow at a speed (or
// `air` s after being set down, still in the air), and put down by `how`.
function fall(how,{at=blue,board=false,side=1,quick=false,mode='free',air=0,falls=0,solids=false}={}){
  const [ci,cj,d0]=at,c=makeCourse(ci,cj,{},mode),r=spawn(c,board),u=still(),events=[]
  if(solids)c.solids=colliders(c,propsOf(c),solidsOf(c))
  r.time=5;r.d=d0;r.x=c.center(d0);r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(d0);r.speed=how.speed
  if(air)for(let i=0;i<120*air;i++)tick(r,c,u,step,true)
  else for(let i=0,on=0;i<1200&&on<60;i++){r.speed=how.speed;tick(r,c,u,step,true);on=r.contact?on+1:0}
  r.speed=how.speed;r.quickup=quick;r.falls=falls
  const emit=(n,v)=>events.push([n,v,r.time])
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
  assert.equal(thumps.length,3)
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
    run(1,null,r=>r.crash.phase==='slide',()=>read())
    let f=read()
    assert.ok(f.head.z<-.7&&f.head.y<.8,'pitched forward onto the hands')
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
      assert.ok(w.from<.03,`it leaves from the boot (${w.from.toFixed(3)} m)`)
      assert.ok(w.most*120<=how.speed+1,`it only ever slides, never faster than the fall (${(w.most*120).toFixed(1)} m/s)`)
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
    assert.ok(gap>2&&gap<20&&g.d<r.d,`${gap.toFixed(1)} m up the hill from the rider`)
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
    const a=Math.atan2(g.d-r.d,-(g.x-r.x))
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
    const o={kind:'net',x:(r.x+g.x)/2,d:(r.d+g.d)/2,a:Math.atan2(g.d-r.d,-(g.x-r.x)),ex:6,ez:.07,rr:0,R:6.1,h:1.9,top:1e9}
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
    assert.ok(slow.total>=27&&slow.total<=90,`${slow.total.toFixed(1)} s`)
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
    const quads=(tracks.written-before)/6
    console.log(`ski slid ${slid.toFixed(1)} m on the snow: ${quads} groove quads`)
    assert.ok(slid>10)
    assert.ok(quads>slid/.5&&quads<2*slid/.25+8,`${quads} quads for ${slid.toFixed(1)} m, two skis`)
    // The last quad written ends at the ski, on the snow, and is a hand to a ski length wide.
    const a=tracks.oldPos,i=(tracks.oi-1+a.count)%a.count,j=(tracks.oi-3+a.count)%a.count
    const mid={x:(a.getX(i)+a.getX(j))/2,d:-(a.getZ(i)+a.getZ(j))/2},wide=Math.hypot(a.getX(i)-a.getX(j),a.getZ(i)-a.getZ(j))
    const near=r.crash.gear.some(g=>Math.hypot(mid.x-g.x,mid.d-g.d)<.3)
    assert.ok(near,'the groove ends at a ski')
    assert.ok(Math.abs(a.getY(i)-c.heightAt(a.getX(i),-a.getZ(i)))<.08)
    assert.ok(wide>.12&&wide<1,`${wide.toFixed(2)} m wide`)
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
