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

const kmh=v=>v/3.6
const blue=[0,5,400],red=[0,1,300]   // ordinary pitches: about 1 in 5 and 1 in 4
// A rider set down at a spot on a run at a speed, and put down by `how`.
function fall(how,{at=blue,board=false,side=1,quick=false}={}){
  const [ci,cj,d0]=at,c=makeCourse(ci,cj,{},'free'),r=spawn(c,board),u=still(),events=[]
  r.time=5;r.d=d0;r.x=c.center(d0);r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(d0);r.speed=how.speed
  for(let i=0;i<12;i++)tick(r,c,u,step,true)
  r.speed=how.speed;r.quickup=quick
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
    let worst=0,back=r.speed,n=0,gain=0,top=r.speed
    run(40,null,phase('rest'),r=>{
      // Over any quarter second it never loses more than a braking skier would.
      if(++n%30===0){worst=Math.max(worst,(back-r.speed)/.25);back=r.speed}
      gain=Math.max(gain,r.speed-top);top=Math.min(top,r.speed)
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

test('a ski that comes off is never lost: it slides, digs in, turns across the hill and stops where it can be reached',()=>{
  const scene=new T.Scene(),p={}
  for(const [how,at] of [[{kind:'bank',speed:16},blue],[{kind:'bank',speed:19},red],[{kind:'ice',speed:25},blue],[{kind:'tree',speed:18,dir:'front'},red]]){
    const {r,run,c}=fall(how,{at}),s=r.crash,a=new Rider(scene,false,defaultSkier,null)
    assert.ok(s.gear.length)
    const was=s.gear.map(g=>({x:g.x,d:g.d,held:true,gone:0,most:0,stopped:0,run:0}))
    let ticks=0,clicks=0,seen=0
    // Tap to get up, tap to set off walking, then leave them to it.
    const input=r=>({jump:(r.crash?.phase==='rest'&&r.crash.t>values.wait+.05)||(r.crash?.phase==='walk'&&r.crash.t<.05)})
    run(120,input,up,r=>{
      if(!r.crash)return
      ticks++
      s.gear.forEach((g,k)=>{
        const w=was[k],moved=Math.hypot(g.x-w.x,g.d-w.d)
        // From the tick after it leaves the boot until it is back on: it only ever slides.
        if(!g.held&&!w.held&&!g.on){
          w.most=Math.max(w.most,moved*120);w.run+=moved
          if(!w.stopped&&g.v===0&&g.h===0&&s.phase!=='slide'&&s.phase!=='roll'&&s.phase!=='fall'&&moved<1e-6)w.stopped=r.time
        }
        if(g.on&&!w.on){
          clicks++
          // Clicked in where it lay: the boot stepped over to the ski, not the ski to the boot.
          const boot={x:r.x+Math.cos(s.yaw)*g.side*.13,d:r.d-Math.sin(s.yaw)*g.side*.13}
          assert.ok(Math.hypot(g.x-boot.x,g.d-boot.d)<.08,`boot ${Math.hypot(g.x-boot.x,g.d-boot.d).toFixed(2)} m from its ski`)
          assert.ok(moved<.02)
        }
        w.x=g.x;w.d=g.d;w.held=g.held;w.on=g.on
      })
      if(ticks%6)return
      a.pose(r.time,r,'ride')
      // Drawn all the time: on the boot, or lying where the state says.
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
    assert.equal(r.crash,null)
    assert.equal(clicks,s.gear.length)
    assert.ok(seen>100)
    s.gear.forEach((g,k)=>{
      const w=was[k]
      assert.ok(w.most<=how.speed+1,`never faster than the fall (${w.most.toFixed(1)} m/s)`)
      assert.ok(w.run>3,'it slid')
      assert.ok(w.stopped>0,'and stopped')
    })
    // The brake arms are part of the loose ski.
    for(const m of a.loose){
      assert.equal(m.children.length,2)
      assert.equal(m.children[1].geometry,a.arms)
    }
    a.dispose()
  }
  // Dug in and stopped: brake arms down, lying across the hill.
  const {r,run,c}=fall({kind:'bank',speed:16},{at:blue}),g=r.crash.gear[0]
  run(40,null,r=>r.crash.phase==='rest'&&g.v===0&&g.h===0&&r.crash.t>1.5)
  const line=Math.atan2(c.heightAt(g.x-.5,g.d)-c.heightAt(g.x+.5,g.d),c.heightAt(g.x,g.d-.5)-c.heightAt(g.x,g.d+.5))
  const across=Math.abs(Math.sin(g.yaw-line))
  assert.equal(g.brake,1)
  assert.ok(across>.9,`lying ${(Math.asin(across)*180/Math.PI).toFixed(0)} degrees to the fall line`)
  assert.ok(Math.hypot(g.x-r.x,g.d-r.d)<=values.reach+.01)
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
  for(const [how,n] of [[{kind:'bank',speed:16},1],[{kind:'bank',speed:19},2],[{kind:'ice',speed:25},2]]){
    const slow=recover(how,'tap'),fast=recover(how,'hold')
    console.log(`${how.kind} ${how.speed}: ${n} off: ${slow.total.toFixed(1)} s left to it (${Object.entries(slow.time).map(([k,v])=>k+' '+v.toFixed(1)).join(', ')}), ${fast.total.toFixed(1)} s hurried`)
    assert.equal(slow.r.crash,null)
    assert.equal(slow.order,'rest,up,walk,clickin,turn')
    assert.ok(slow.total>=25&&slow.total<=90,`${slow.total.toFixed(1)} s`)
    assert.ok(fast.total<slow.total/2&&fast.total<16,`${fast.total.toFixed(1)} s hurried`)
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
