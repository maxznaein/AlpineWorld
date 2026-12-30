// The lost ski as the two versions of it were joined: it leaves the boot and
// flies and lands as on liam/real-motion, runs on down behind the sliding
// rider and stops by itself a short walk above them (never further than
// values.reach on open snow, which is main's promise), is walked to at
// main's pace round what is in the way, and is stepped into where it lies.
// Running on it is a free ski, not a towed one: it picks up no faster than
// its slope gives, never comes up on the rider at more than a walk, and is
// never held at one distance from them. Held up by a trunk, a net or a pole
// it goes along it and on after the rider, with no spring back; and for the
// few still left further off than values.reach (held up far back, thrown on
// ahead off a bank) a hurrying rider steps out more, as on liam/real-motion,
// so the walk is never long (tests/recover.test.js). Where it is left, the
// rider can click in and push off with no trunk in the way, as on main.
// The numbers are the ones the joined rules give, measured from real ticks.
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,random} from '../src/trails.js'
import {spawn,tick,still,step,tumble} from '../src/physics.js'
import {values} from '../src/crash.js'
import {chase} from '../src/camera.js'
import {colliders,contact} from '../src/solids.js'
import {propsOf} from '../src/scenery.js'
import {solidsOf} from '../src/signage.js'

const blue=[0,5,400],red=[0,1,300],black=[0,3,500]
function fall(how,{at=blue,quick=false,falls=0}={}){
  const [ci,cj,d0,off,yaw,piste=ci%5]=at,side=off!=null,c=makeCourse(ci,side?piste:cj,{},side?cj:'free'),r=spawn(c,false),u=still()
  if(side){
    // At the side of a run heading out of it, with the trunks, nets, poles and cannons that stand there
    // (the set-up of tests/recover.test.js: `edge` below are falls of its own 448, as plain numbers).
    c.solids=colliders(c,propsOf(c),solidsOf(c))
    r.time=5;r.d=d0;r.x=c.center(d0)+off;r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=yaw
  }else{
    r.time=5;r.d=d0;r.x=c.center(d0);r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(d0);r.speed=how.speed
    for(let i=0,on=0;i<1200&&on<60;i++){r.speed=how.speed;tick(r,c,u,step,true);on=r.contact?on+1:0}
  }
  r.speed=how.speed;r.quickup=quick;r.falls=falls
  // (To the side they were heading out to.)
  tumble(r,Math.sign(off)||1,()=>{},how)
  const run=(seconds,input=null,until=null,each=null)=>{
    for(let i=0;i<120*seconds&&!(until&&until(r));i++){
      Object.assign(u,{steer:0,brake:false,tuck:false,jump:false},input?.(r))
      tick(r,c,u,step,true)
      each?.(r)
    }
  }
  return {c,r,run}
}
const up=r=>!(r.down>0)
const moving=s=>s.phase==='grab'||s.phase==='fall'||s.phase==='roll'||s.phase==='slide'
const taps=r=>({jump:(r.crash?.phase==='rest'&&r.crash.t>values.wait+.05)||(r.crash?.phase==='walk'&&r.crash.t<.05)})
const held=r=>({tuck:!!r.crash&&r.crash.phase!=='grab'&&r.crash.phase!=='fall'})
// Open snow, no trees or nets: a slow fall forward, two faster, a tumble on a blue and two on a black.
const open=[[{kind:'bank',speed:16},blue],[{kind:'bank',speed:19},red],[{kind:'tree',speed:18,dir:'front'},red],[{kind:'ice',speed:25},blue],[{kind:'ice',speed:33},blue],[{kind:'ice',speed:40},black]]
// One fall, every tick: where each ski was when the rider stopped, when it stopped, what moved it after, and the time on foot.
function watch(how,at,input,opts={}){
  const f=fall(how,{at,...opts}),{r,run,c}=f,s=r.crash
  const was=s.gear.map(g=>({x:g.x,d:g.d,held:true,let:0,stopped:0,after:0,late:0,most:0,rest:0,higher:0,click:0,off:9,tied:false,min:9,max:0,back:0,v:0,snow:false,gain:0,over:0,gap0:-9,same:0,fixed:0,woke:0}))
  let rested=0,foot=0,pace=0,click=0,px=r.x,pd=r.d,stood=0,apart=9,held0=true
  run(200,input,up,r=>{
    if(!r.crash)return
    const now=r.time
    if(s.phase==='rest'&&!rested){
      rested=now
      s.gear.forEach((g,k)=>{was[k].rest=Math.hypot(g.x-r.x,g.d-r.d);was[k].higher=c.heightAt(g.x,g.d)-r.y})
      if(s.gear.length>1)apart=Math.hypot(s.gear[0].x-s.gear[1].x,s.gear[0].d-s.gear[1].d)
    }
    if(s.phase==='up'&&!stood)stood=now
    if(s.phase==='clickin')click+=step
    if(s.phase==='walk'&&s.go){foot+=step;pace=Math.max(pace,120*Math.hypot(r.x-px,r.d-pd))}
    s.gear.forEach((g,k)=>{
      const w=was[k],moved=Math.hypot(g.x-w.x,g.d-w.d),gap=Math.hypot(g.x-r.x,g.d-r.d)
      // `at` is a time: the ski is on the boot until the fall is that old.
      if(g.held)held0=held0&&s.age<g.at+1e-9
      else if(!w.let){w.let=s.age;held0=held0&&s.age>=g.at-1/120-1e-9}
      w.tied=w.tied||g.tied
      // (Not the tick it lets go on: out to its side of the boot.)
      if(!g.held&&!w.held&&!g.on){
        w.most=Math.max(w.most,moved)
        // (late: once it has settled, and before the boot is at it. Stopped against something it is eased out to leave
        // standing room, for half a second; and held off the last of the way to one, the boot draws it in at the click.)
        if(w.stopped){w.after=Math.max(w.after,moved);if(now>w.stopped+.8&&s.phase!=='clickin')w.late=Math.max(w.late,moved)}
        else if(g.v===0&&g.h===0)w.stopped=now
        // (woke: moved once the rider has lain still, got up or is walking.)
        if(rested&&now>rested+.8&&s.phase!=='clickin')w.woke=Math.max(w.woke,moved)
        // Under Quick recovery: how far behind it runs once it has dropped back, while the rider still slides.
        if(opts.quick&&(s.phase==='slide'||s.phase==='roll')&&s.age>w.let+2.5){w.min=Math.min(w.min,gap);w.max=Math.max(w.max,gap)}
        if(s.phase==='up')w.back=Math.max(w.back,moved*120)
      }
      // On the snow: s it picks up over 1 m/s2 more than the slope under it gives, s it runs over 2 m/s faster than the
      // sliding rider, and the longest it keeps one distance (to .1 m) from them while both go at over 3 m/s.
      if(!g.held&&!w.held&&!g.on){
        const v=moved*120,body=Math.hypot(r.x-px,r.d-pd)*120,on=!(g.h>0)
        if(on&&w.snow&&v>.5){
          const sx=(g.x-w.x)/moved,sd=(g.d-w.d)/moved,along=(c.heightAt(g.x-sx*.45,g.d-sd*.45)-c.heightAt(g.x+sx*.45,g.d+sd*.45))/.9
          if((v-w.v)*120>9.81*along/Math.hypot(1,along)+1)w.gain+=step
          if(moving(s)&&v>body+2&&body>1)w.over+=step
        }
        if(on&&w.snow&&v>3&&body>3){if(Math.abs(gap-w.gap0)>.1){w.gap0=gap;w.same=0}else w.fixed=Math.max(w.fixed,w.same+=step)}else w.gap0=-9
        w.v=v;w.snow=on
      }
      if(g.on&&w.off===9)w.off=Math.max(moved,Math.hypot(g.x-(r.x+Math.cos(s.yaw)*g.side*.13),g.d-(r.d-Math.sin(s.yaw)*g.side*.13)))
      w.x=g.x;w.d=g.d;w.held=g.held
    })
    px=r.x;pd=r.d
  })
  return {r,s,was,rested,foot,pace,click:click/s.gear.length,total:r.time-rested,apart,held0,stood}
}
const name=(how,at)=>`${how.kind} ${(how.speed*3.6).toFixed(0)} km/h at ${at.slice(0,3).join('-')}`
// At the very side of a run, heading out [mountain, mode, d, m off the middle, heading]. Three where something
// holds a ski up as it lets go (a trunk at the side limit, a marker pole met in the air, a trunk met level
// with the rider): left to itself each lay 44 to 52 m up the hill. And two where the bank stops the rider short
// and a ski let go there flies on 25 m down the hill.
const caught=[[{kind:'solid',speed:19.108,dir:'front'},[2,'race',905.89,35.678,.4024]],[{kind:'solid',speed:16.166,dir:'front'},[11,'race',92.2,14.519,.3532]],[{kind:'solid',speed:20.516,dir:'front'},[1,'glade',1261.72,9.15,.4005]]]
const thrown=[[{kind:'solid',speed:21.689,dir:'front'},[11,'glade',1720.22,15.522,.7813]],[{kind:'solid',speed:21.272,dir:'front'},[9,'race',1559.04,8.553,.6472]]]
// Skis a trunk or a net knocks as the rider slides on. Two falls where the rider stops within reach of where they were
// knocked, and three where they slide on well past it (left there, those skis lay 13 to 15 m up the hill).
const knocked=[[{kind:'solid',speed:20.215,dir:'front'},[0,'glade',810.86,14.203,.8739]],[{kind:'solid',speed:21.603,dir:'front'},[3,'race',217.44,-5.173,-.8226]]]
const outrun=[[{kind:'solid',speed:20.768,dir:'front'},[13,'glade',1417.57,-4.804,-.8682]],[{kind:'solid',speed:20.302,dir:'front'},[7,'glade',513.4,11.709,.8083]],[{kind:'solid',speed:20.821,dir:'front'},[3,'glade',410.97,-5.627,-.4744]]]
// And one a trunk stops in the air beside the forest edge, at 126 km/h off a bank: it comes down past the side limit behind
// two trunks of that edge, where nobody can walk to it [.., the run].
const wedged=[{kind:'bank',speed:34.9457,dir:'front'},[14,'glade',79.667,-10.4055,-.63497,3]]

test('the numbers the joined ski rules are set by',()=>{
  assert.equal(values.reach,10)
  assert.deepEqual([values.walk,values.climb,values.pace],[1.5,.95,[1,1.45,2.5]])
  assert.equal(values.click,2.8)
  assert.deepEqual(values.hurry,[1.6,1.4,2])
  assert.deepEqual(values.follow,[2.2,3.4])
  assert.deepEqual([values.trail,values.part,values.room,values.near,values.open],[[1,2.5],[1.5,3.5,1.5],4.5,.3,5])
  // By hand a ski running on picks up no more than its slope gives; one held up and out of reach a little more; never 2 m/s faster than the rider.
  assert.deepEqual([values.gain,values.close],[[0,4,12],[4,.8,1,1.9]])
  assert.ok(values.close[1]+values.close[2]<=values.close[3]&&values.close[3]<2)
  // Off a trunk: the trunk itself while it runs on; where it is left, main's .7 m, and clear up the hill from it for setting off.
  assert.deepEqual([values.clear,values.ease],[[.25,.7,2.5,1.25],[.6,1.5]])
  // Nothing is paced from how far the ski is any more, short of values.reach (values.dash: see the last test).
  assert.ok(values.pace[1]*values.climb*values.dash>=values.reach)
  assert.equal(values.stroll,undefined)
  assert.equal(values.amble,undefined)
})

test('by hand a loose ski lets go at its time, runs on behind the rider and stops by itself a short walk above them',()=>{
  for(const [how,at] of open){
    const w=watch(how,at,held),n=name(how,at)
    assert.equal(w.r.crash,null,n)
    assert.ok(w.held0,`${n}: gear.at is the time it lets go`)
    w.was.forEach((k,i)=>{
      const g=w.s.gear[i]
      assert.ok(g.at>=w.s.grab&&g.at<=w.s.grab+.5,`${n}: lets go ${g.at.toFixed(2)} s in`)
      assert.ok(k.stopped>0&&k.stopped<w.rested-.15,`${n}: it stops ${(w.rested-k.stopped).toFixed(2)} s before the rider`)
      assert.equal(k.after,0,`${n}: nothing moves it again`)
      assert.ok(k.rest>=3&&k.rest<=values.reach,`${n}: ${k.rest.toFixed(1)} m from the rider`)
      // A free ski, not a towed one.
      assert.ok(k.gain<.1,`${n}: it picks up no faster than its slope gives (${k.gain.toFixed(2)} s of more)`)
      assert.ok(k.over<.2,`${n}: it does not come up on the rider (${k.over.toFixed(2)} s at over 2 m/s more than them)`)
      assert.ok(k.fixed<1.5,`${n}: it is not held at one distance (${k.fixed.toFixed(2)} s within .1 m)`)
      assert.ok(k.higher>.3,`${n}: up the hill from them (${k.higher.toFixed(1)} m higher)`)
      assert.ok(k.most*120<=how.speed+3,`${n}: it only slides (${(k.most*120).toFixed(1)} m/s)`)
      assert.equal(k.tied,false,`${n}: tied is for Quick recovery`)
      assert.ok(k.off<.08,`${n}: the boot steps to the ski (${k.off.toFixed(2)} m)`)
    })
    if(w.was.length>1){
      assert.ok(w.apart>=.8&&w.apart<=6,`${n}: the two lie ${w.apart.toFixed(1)} m apart`)
      // (Nor do the two stop in step.)
      assert.ok(Math.abs(w.was[0].stopped-w.was[1].stopped)>.04,`${n}: they stop ${Math.abs(w.was[0].stopped-w.was[1].stopped).toFixed(2)} s apart`)
    }
  }
})

test('the walk is at a walking pace whatever the distance, and the whole of it is short',()=>{
  for(const [how,at] of open)for(const hold of [true,false]){
    const w=watch(how,at,hold?held:taps),n=`${name(how,at)} ${hold?'held':'left alone'}`
    assert.equal(w.r.crash,null,n)
    assert.deepEqual([w.s.amble,w.s.rush],values.pace.slice(0,2),n)
    assert.ok(w.pace<=values.walk*values.pace[hold?1:0]+.01,`${n}: ${w.pace.toFixed(2)} m/s on foot at most`)
    assert.ok(w.foot<(hold?15:24),`${n}: ${w.foot.toFixed(1)} s walking`)
    assert.ok(hold?w.total>9&&w.total<28:w.total>14&&w.total<40,`${n}: ${w.total.toFixed(1)} s from lying still to skiing`)
    // A ski is stepped into in values.click, or that over values.hurry[1] with a control held.
    const want=hold?values.click/values.hurry[1]:values.click
    assert.ok(Math.abs(w.click-want)<.1,`${n}: ${w.click.toFixed(2)} s to click a ski in`)
    assert.equal(w.s.tries,0,n)
  }
})

test('Quick recovery on open snow: the skis run on 2 to 3.5 m behind, in the chase picture, one nearer than the other, and come back at a walking pace as the rider gets up',()=>{
  // (Open snow only: a ski something held up far back is still slid to the boot in values.quickUp, so it comes in fast.)
  for(const [how,at] of open){
    const w=watch(how,at,null,{quick:true}),n=name(how,at)
    assert.equal(w.r.crash,null,n)
    w.was.forEach((k,i)=>{
      assert.equal(k.tied,true,n)
      if(k.max)assert.ok(k.min>=1.7&&k.max<=4.2,`${n}: ${k.min.toFixed(1)} to ${k.max.toFixed(1)} m behind in the slide`)
      assert.ok(k.rest>=1.7&&k.rest<=3.8,`${n}: ${k.rest.toFixed(1)} m behind at the stop`)
      assert.ok(k.back<=2.8,`${n}: it comes back at ${k.back.toFixed(1)} m/s`)
      assert.ok(w.s.gear[i].on,n)
    })
    if(w.was.length>1)assert.ok(Math.abs(w.was[0].rest-w.was[1].rest)>.15,`${n}: the two are ${w.was[0].rest.toFixed(1)} and ${w.was[1].rest.toFixed(1)} m behind`)
    // No walk, and no longer on the ground than before: up, skis on, facing down.
    assert.equal(w.foot,0,n)
    assert.ok(w.total<values.wait+values.quickUp+values.quickTurn+.5,`${n}: ${w.total.toFixed(1)} s from lying still`)
  }
})

test('walking, the helmet view looks along the snow the way the rider faces: up the hill the eyes come up with it, and at the ski they are down on it again',()=>{
  const [ci,cj,d0]=black,c=makeCourse(ci,cj,{},'free'),r=spawn(c,false)
  r.d=d0;r.x=c.center(d0);r.y=r.ground=c.heightAt(r.x,r.d);r.yaw=c.direction(d0);r.speed=0;r.time=5
  const look=(crash,yaw)=>{
    const s={cameraMode:'eyes',calm:true,anim:1,followAngle:0,followPitch:0,extraY:0}
    r.crash=crash&&{...crash,yaw};r.down=crash?1:0;r.yaw=yaw
    let v
    for(let i=0;i<360;i++)v=chase(s,r,c,1.6,1/120)
    return v.pitch
  }
  const dir=c.direction(d0),foot={phase:'walk',kind:'forward',gear:[],t:1,age:9,go:true,foot:true,walk:1}
  const riding=look(null,dir),down=look(foot,dir),across=look(foot,dir+Math.PI/2),upward=look(foot,dir+Math.PI)
  r.crash=null;r.down=0;r.yaw=dir
  // Facing down the run on foot the view is the riding one; across it the slope is level ahead; up it, it rises.
  assert.ok(Math.abs(down-riding)<.03,`down ${down.toFixed(3)} riding ${riding.toFixed(3)}`)
  assert.ok(across>down+.05,`across ${across.toFixed(3)} down ${down.toFixed(3)}`)
  assert.ok(upward>across+.05,`up ${upward.toFixed(3)} across ${across.toFixed(3)}`)
  // Come up to the ski (it is at the boots), and stood at it clicking in, the eyes are where both parents had them:
  // down the slope's own pitch, on the ski. Still some metres off up the hill, they are up on it.
  const ski=m=>({...foot,target:0,gear:[{x:r.x-Math.sin(dir)*m,d:r.d-Math.cos(dir)*m}]})
  const at=look(ski(.5),dir+Math.PI),off=look(ski(6),dir+Math.PI),click=look({...ski(.3),phase:'clickin'},dir+Math.PI/2)
  r.crash=null;r.down=0;r.yaw=dir
  assert.ok(Math.abs(at-down)<.03,`at the ski ${at.toFixed(3)} down ${down.toFixed(3)}`)
  assert.ok(Math.abs(click-down)<.03,`clicking in ${click.toFixed(3)} down ${down.toFixed(3)}`)
  assert.ok(Math.abs(off-upward)<.01,`6 m off ${off.toFixed(3)} up ${upward.toFixed(3)}`)
})

test('held up at the side of a run (a trunk at the side limit, a pole, a trunk beside the rider) a ski is not left there: it goes along it and on, with no spring back',()=>{
  for(const [how,at] of caught)for(const hold of [true,false]){
    const w=watch(how,at,hold?held:taps),n=`${name(how,at)} ${hold?'held':'left alone'}`
    assert.equal(w.r.crash,null,n)
    w.was.forEach(k=>{
      assert.ok(k.rest<=values.reach+1,`${n}: ${k.rest.toFixed(1)} m from the rider`)
      assert.ok(k.stopped>0&&k.stopped<w.rested,`${n}: stopped before the rider`)
      assert.equal(k.late,0,`${n}: nothing moves it again`)
      assert.ok(k.most<.3,`${n}: and it never jumps (${k.most.toFixed(3)} m in a tick)`)
      // It picks up again as a ski on a slope does (values.gain[1] over the slope at the most, for a second or two), and never comes up on the rider.
      assert.ok(k.gain<2.5&&k.over<.2,`${n}: ${k.gain.toFixed(2)} s picking up, ${k.over.toFixed(2)} s at over 2 m/s more than the rider`)
      assert.equal(k.tied,false,n)
    })
    // A walking pace, as for any fall (a step more only for one just out of reach).
    assert.ok(w.s.amble===values.pace[0]&&w.s.rush>=values.pace[1]&&w.s.rush<1.6,`${n}: ${w.s.rush.toFixed(2)} times the pace`)
    assert.ok(w.pace<=values.walk*(hold?w.s.rush:values.pace[0])+.01&&w.foot<(hold?10:15),`${n}: ${w.foot.toFixed(1)} s walking, ${w.pace.toFixed(2)} m/s at most`)
  }
})

test('where a ski is left the rider clicks in and pushes off with no trunk in the way',()=>{
  // The first falls of tests/recover.test.js (the sides of the runs and glades of two mountains), a control held; then a second of pushing off.
  const rng=random(7)
  let falls=0
  for(let m=0;m<2;m++)for(const mode of ['race','glade']){
    const c=makeCourse(m,m%5,{},mode),u=still()
    c.solids=colliders(c,propsOf(c),solidsOf(c))
    const bark=(x,d)=>{let b=99;for(const t of c.trees||[])if(Math.abs(t.d-d)<8)b=Math.min(b,Math.hypot(x-t.x,d-t.d)-t.r);return b}
    for(let k=0;k<14;k++){
      const d=40+rng()*(c.length-120),side=rng()<.5?-1:1,r=spawn(c,false),n=`${m} ${mode} d=${d.toFixed(0)}`
      r.time=5
      Object.assign(r,{d,x:c.center(d)+side*(c.half(d)-3+rng()*3),yaw:side*(.3+rng()*.6),speed:16+rng()*6})
      r.y=r.ground=c.heightAt(r.x,r.d)
      tumble(r,side,()=>{},{kind:'solid',speed:r.speed,dir:'front'})
      const s=r.crash
      if(!s.gear.length)continue
      falls++
      for(let i=0;i<120*150&&r.crash;i++){
        Object.assign(u,{steer:0,brake:false,tuck:!moving(s),jump:false})
        tick(r,c,u,step,true)
        if(r.crash&&s.phase==='clickin')assert.ok(bark(r.x,r.d)>=.6,`${n}: clicking in ${bark(r.x,r.d).toFixed(2)} m from a trunk`)
      }
      assert.equal(r.crash,null,n)
      let hit=''
      Object.assign(u,{steer:0,brake:false,tuck:true,jump:false})
      for(let i=0;i<120&&!hit;i++)tick(r,c,u,step,true,e=>{if(e==='tree')hit=`a tree ${(i*step).toFixed(2)} s after setting off`})
      assert.equal(hit,'',n)
    }
  }
  assert.ok(falls>40)
})

test('only for a ski left further off than values.reach does a hurrying rider step out more, and only so far: the walking stays short',()=>{
  for(const [how,at] of thrown)for(const hold of [true,false]){
    const w=watch(how,at,hold?held:taps),n=`${name(how,at)} ${hold?'held':'left alone'}`
    assert.equal(w.r.crash,null,n)
    const far=Math.max(...w.was.map(k=>k.rest))
    assert.ok(far>2*values.reach&&far<30,`${n}: ${far.toFixed(1)} m to the furthest ski`)
    w.was.forEach(k=>assert.equal(k.late,0,`${n}: nothing moves it`))
    // Left to walk it is the same walk; hurrying, up to values.pace[2] times the pace, so it is over in about values.dash.
    assert.equal(w.s.amble,values.pace[0],n)
    assert.ok(w.s.rush>values.pace[1]&&w.s.rush<=values.pace[2],`${n}: ${w.s.rush.toFixed(2)} times the pace`)
    assert.ok(w.pace<=values.walk*values.pace[hold?2:0]+.01,`${n}: ${w.pace.toFixed(2)} m/s on foot at most`)
    if(hold)assert.ok(w.foot<values.dash+5,`${n}: ${w.foot.toFixed(1)} s walking`)
  }
})

test('a ski something has knocked is on its own from there, as on liam/real-motion, but is never left out of reach for that',()=>{
  // Within reach of where the rider stops it stays where the knock left it: it does not run on to lie 4 m off as a free one does.
  for(const [how,at] of knocked){
    const w=watch(how,at,held),n=name(how,at)
    assert.equal(w.r.crash,null,n)
    w.was.forEach((k,i)=>{
      assert.ok(w.s.gear[i].caught,`${n}: knocked`)
      assert.ok(k.rest>6&&k.rest<=values.reach,`${n}: ${k.rest.toFixed(1)} m from the rider`)
    })
  }
  // Where that would leave it further off than values.reach it sets off again, even from lying still, and is left within reach.
  for(const [how,at] of outrun){
    const w=watch(how,at,held),n=name(how,at)
    assert.equal(w.r.crash,null,n)
    assert.ok(w.s.gear.some(g=>g.caught),`${n}: knocked`)
    w.was.forEach(k=>{
      assert.ok(k.rest<=values.reach,`${n}: ${k.rest.toFixed(1)} m from the rider`)
      assert.equal(k.woke,0,`${n}: nothing moves it once the rider has stopped`)
    })
  }
})

test('only a trunk itself or something solid takes a ski\'s speed: the room kept up the hill of a trunk turns it aside and no more',()=>{
  // Falls in the glades of six mountains. Every tick a ski on the snow at over 3 m/s loses half its speed or more, a trunk
  // or something solid is there (the room kept up the hill of a trunk, 2.5 m of it, stopped 23 skis here with nothing near).
  const rng=random(3),air=[]
  let skis=0,knocks=0
  for(let m=0;m<6;m++){
    const c=makeCourse(m,m%5,{},'glade'),u=still()
    c.solids=colliders(c,propsOf(c),solidsOf(c))
    for(let f=0;f<8;f++){
      const d=60+rng()*(c.length-200),side=rng()<.5?-1:1,r=spawn(c,false)
      r.time=5
      Object.assign(r,{d,x:c.center(d)+side*rng()*c.half(d)*.9,yaw:c.direction(d)+(rng()-.5)*.8,speed:10+rng()*22})
      r.y=r.ground=c.heightAt(r.x,r.d)
      tumble(r,side,()=>{},{kind:rng()<.5?'ice':'bank',speed:r.speed,dir:'front'})
      const s=r.crash
      skis+=s.gear.length
      for(let i=0;i<120*40&&r.crash&&moving(s);i++){
        const was=s.gear.map(g=>({v:g.v,snow:!g.held&&!g.on&&!(g.h>0)}))
        tick(r,c,u,step,true)
        if(!r.crash)break
        s.gear.forEach((g,k)=>{
          if(!was[k].snow||g.on||was[k].v<3||g.v>.5*was[k].v)return
          let near=99
          for(const t of c.trees||[])if(Math.abs(t.d-g.d)<8)near=Math.min(near,Math.hypot(g.x-t.x,g.d-t.d)-t.r)
          for(const o of c.solids)if(o.kind!=='person'&&Math.abs(o.d-g.d)<o.R+4&&contact(o,g.x,g.d,1.3))near=0
          knocks++
          if(near>1.2)air.push(`mountain ${m} d=${d.toFixed(0)}: from ${was[k].v.toFixed(1)} to ${g.v.toFixed(1)} m/s, ${near.toFixed(1)} m from the nearest bark`)
        })
      }
    }
  }
  assert.ok(skis>60,`${skis} skis`)
  assert.deepEqual(air,[])
  // (A trunk met square on still stops one.)
  assert.ok(knocks>0,`${knocks} knocks`)
})

test('a ski lying where nobody can walk to it is slid out to the rider once they stand beside it, after a few tries and not ten',()=>{
  for(const hold of [true,false]){
    const w=watch(...wedged,hold?held:taps),n=`${name(...wedged)} ${hold?'held':'left alone'}`
    assert.equal(w.r.crash,null,n)
    assert.ok(w.s.tries>3&&w.s.tries<=5,`${n}: ${w.s.tries} tries`)
    // (Ten tries were 51 s on foot hurrying and 133 s left alone; the ski out of reach is 45 m up the hill from where they stopped.)
    assert.ok(w.foot<(hold?32:75),`${n}: ${w.foot.toFixed(1)} s walking`)
  }
})
