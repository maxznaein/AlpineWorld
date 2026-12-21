import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'
import {chase,slope} from '../src/camera.js'
import {classic,stand} from './camera-classic.js'

const deg=Math.PI/180
// Record a scripted run at the physics rate, one snapshot a step, so any
// camera can be played over the very same run at any frame rate.
function record(c,plan,limit=60){
  const r=spawn(c,false),tape=[]
  while(!r.ended&&r.time<limit){tick(r,c,Object.assign(still(),plan(r)),step,true);tape.push({...r})}
  return tape
}
// Frames drawn every `gap` seconds, the physics caught up first as in main.js.
function* frames(tape,gap){
  let acc=0,i=-1
  for(;;){
    acc+=gap
    while(acc>=step-1e-9){i++;acc-=step}
    if(i>=tape.length)return
    if(i>=0)yield {r:tape[i],i,dt:gap}
  }
}
const camera=(mode='follow',aspect=1.6,calm=false)=>{
  const s={cameraMode:mode,calm,anim:0,followAngle:0,followPitch:0,extraY:0}
  return (r,c,dt)=>{s.anim+=dt;return {...chase(s,r,c,aspect,dt)}}
}
const before=(mode='follow',aspect=1.6)=>{
  const w=stand(mode,aspect)
  return (r,c,dt)=>{w.anim+=dt;const k=classic(w,r,c,dt);return {x:k.position.x,y:k.position.y,z:k.position.z,pitch:k.rotation.x,yaw:k.rotation.y,roll:k.rotation.z,fov:k.fov}}
}
const play=(tape,c,cam,gap=1/60)=>[...frames(tape,gap)].map(f=>({...f,v:cam(f.r,c,f.dt)}))
// Where the rider's middle lands across the screen (-1 left edge, 1 right).
function across(v,r,aspect=1.6){
  const x=r.x-v.x,z=-r.d-v.z,cy=Math.cos(v.yaw),sy=Math.sin(v.yaw)
  const x1=cy*x-sy*z,z1=sy*x+cy*z,y=r.y+.9-v.y
  const z2=-Math.sin(v.pitch)*y+Math.cos(v.pitch)*z1
  return x1/-z2/(Math.tan(v.fov*deg/2)*aspect)
}
// One firm turn to the right on Vento's Falcon Ridge, then hands off.
const turned=makeCourse(0,1,{},'free')
const turnTape=record(turned,r=>({steer:r.time>7&&r.time<9.5?1:0}),16)

test('the camera lands in the same place at 120, 60, 30 and 20 frames a second',()=>{
  for(const mode of ['follow','eyes','wide']){
    const ref=new Map(play(turnTape,turned,camera(mode),1/120).map(q=>[q.i,q.v]))
    for(const hz of [60,30,20]){
      let place=0,angle=0
      for(const q of play(turnTape,turned,camera(mode),1/hz)){
        if(q.r.time<1)continue
        const b=ref.get(q.i)
        place=Math.max(place,Math.hypot(q.v.x-b.x,q.v.y-b.y,q.v.z-b.z))
        angle=Math.max(angle,Math.abs(q.v.yaw-b.yaw),Math.abs(q.v.pitch-b.pitch),Math.abs(q.v.roll-b.roll))
      }
      assert.ok(place<.12,`${mode} at ${hz} fps is ${place.toFixed(3)} m out`)
      assert.ok(angle<1*deg,`${mode} at ${hz} fps is ${(angle/deg).toFixed(2)} degrees out`)
    }
  }
})

// A gentler turn that ends on the piste, so the steering aid leaves the line
// alone once it is let go and the skis hold it: the camera alone is measured.
const heldTape=record(turned,r=>({steer:r.time>7&&r.time<9.5?.6:0}),16)
// From the moment the steering is let go: how long until the camera looks
// within 1.5 degrees of where the rider is going, and stays there; how far it
// swings beyond the skis; and how far beyond them it ever turns on, away from
// them (trailing skis that are still turning is following, not swinging past).
const settle=(cam,tape=heldTape)=>{
  const run=play(tape,turned,cam).filter(q=>q.r.time>9.5)
  const free=run.find(q=>Math.abs(q.r.turn)<.05).r.time
  let last=free,past=0,away=0,prev=null
  for(const q of run){
    const gap=q.r.yaw+q.v.yaw
    if(Math.abs(gap)>1.5*deg)last=q.r.time
    if(q.r.time>free){
      past=Math.max(past,gap)
      if(prev!=null&&prev<q.v.yaw&&gap>0)away=Math.max(away,gap)
    }
    prev=q.v.yaw
  }
  return {time:last-free,past,away}
}
test('after a turn the view is back behind the skis within about half a second, with no swing past',()=>{
  const now=settle(camera('follow')),then=settle(before('follow'))
  assert.ok(now.time<.6,`settles in ${now.time.toFixed(2)} s`)
  assert.ok(now.past<1*deg,`swings ${(now.past/deg).toFixed(2)} degrees past`)
  // The camera it replaces held the view off to the side for well over a
  // second (more than two after the hardest turns, before the steering aid).
  assert.ok(then.time>2*now.time&&then.time>1,`the old camera took ${then.time.toFixed(2)} s`)
  assert.ok(settle(camera('eyes')).time<.5)
})

test('when the steering aid turns the skis back toward the piste the view trails them and never swings past',()=>{
  for(const mode of ['follow','eyes']){
    const run=settle(camera(mode),turnTape)
    assert.ok(run.away<.25*deg,`${mode} turns ${(run.away/deg).toFixed(2)} degrees on past the skis`)
    assert.ok(run.time<.9,`${mode} settles in ${run.time.toFixed(2)} s`)
  }
})

test('in a turn the camera goes part way round and looks into it',()=>{
  const run=play(turnTape,turned,camera('follow')).filter(q=>q.r.time>7.6&&q.r.time<8.4)
  for(const q of run){
    const aim=-q.v.yaw,dir=turned.direction(q.r.d+5)
    assert.ok(aim>dir&&aim<q.r.yaw,'between the piste and the skis')
    assert.ok(across(q.v,q.r)<0,'the rider sits a little to the outside, the turn ahead in view')
  }
})

const straights=[[0,1,'free'],[4,0,'bumps'],[2,3,'free'],[0,4,'race']].map(([m,route,mode])=>{
  const c=makeCourse(m,route,{},mode)
  return [c,record(c,()=>({steer:0}),36)]
})
test('on a straight the rider is centred and the horizon level',()=>{
  for(const [c,tape] of straights){
    for(const mode of ['follow','wide','eyes']){
      const run=play(tape,c,camera(mode)).filter(q=>q.r.time>3)
      for(const q of run){
        assert.ok(Math.abs(q.v.roll)<(mode==='eyes'?1:.5)*deg,`${c.m.name} ${mode} rolls ${(q.v.roll/deg).toFixed(2)}`)
        if(mode!=='eyes')assert.ok(Math.abs(across(q.v,q.r))<.03,`${c.m.name} ${mode} off centre`)
        // Looking down the way the rider goes, so nothing slides sideways.
        if(mode!=='eyes'&&Math.abs(q.r.turn)<.02)assert.ok(Math.abs(q.r.yaw+q.v.yaw)<4*deg)
      }
    }
  }
})

test('a steady camera does not bank or sway',()=>{
  const run=play(turnTape,turned,camera('follow',1.6,true))
  for(const q of run)assert.ok(q.v.roll===0)
})

test('the camera stays above the snow, on the piste side of the nets and out of the trunks',()=>{
  const weave=r=>({steer:Math.sin(r.time*.9)>.15?1:Math.sin(r.time*.9)<-.15?-1:0,jump:r.time%9<.02})
  for(const [m,route,mode] of [[0,1,'race'],[5,2,'park'],[7,1,'glade']]){
    // The park's lines and halfpipe take a weaving rider longer than a race course: it jumps every nine seconds, lands most of
    // them badly and can go from wall to wall of the pipe for minutes, so how long it takes swings by minutes with any change to a fall.
    const c=makeCourse(m,route,{},mode),tape=record(c,weave,mode==='park'?900:400)
    assert.ok(tape.at(-1).ended,'the whole run')
    for(const view of ['follow','wide','eyes']){
      for(const {v,r} of play(tape,c,camera(view))){
        const d=-v.z
        assert.ok(v.y-c.heightAt(v.x,d)>(view==='eyes'?.6:1.25),`${c.m.name} ${view} low at ${d.toFixed(0)} m`)
        if(view==='eyes')continue
        // No further out than the piste edge, or than the rider if they are out there.
        const out=Math.abs(v.x-c.center(d)),edge=Math.max(c.half(d)+.2,Math.abs(r.x-c.center(r.d))+.05)
        assert.ok(out<edge+(c.trees.length?1:0),`${c.m.name} ${view} out past the edge at ${d.toFixed(0)} m`)
        for(const t of c.trees)if(Math.abs(t.d-d)<2)assert.ok(Math.hypot(t.x-v.x,t.d-d)>t.r+.1,`${c.m.name} ${view} in a trunk at ${d.toFixed(0)} m`)
      }
    }
  }
})

test('a saved camera choice is still honoured',async()=>{
  const store={'aw2.settings':JSON.stringify({camera:'eyes'})}
  globalThis.localStorage={getItem:k=>store[k]??null,setItem(k,v){store[k]=v},removeItem(k){delete store[k]}}
  globalThis.matchMedia??=()=>({matches:false})
  const {loadPrefs}=await import('../src/save.js')
  assert.equal(loadPrefs().camera,'eyes')
  store['aw2.settings']=JSON.stringify({camera:'wide'})
  assert.equal(loadPrefs().camera,'wide')
  store['aw2.settings']=JSON.stringify({camera:'drone'})
  assert.equal(loadPrefs().camera,'follow')
  // And each choice still gives its own view.
  const [c,tape]=straights[0],r=tape[1200]
  const at=mode=>{const cam=camera(mode);let v;for(let i=1100;i<=1200;i++)v=cam(tape[i],c,step);return v}
  const eyes=at('eyes'),follow=at('follow'),wide=at('wide')
  const back=v=>Math.hypot(v.x-r.x,-v.z-r.d)
  assert.ok(back(eyes)<.5&&Math.abs(eyes.y-r.y-1.3)<.2,'eyes at head height')
  assert.ok(back(follow)>4&&back(wide)>back(follow)+2&&wide.y>follow.y)
})

test('changing view in the middle of a run does not throw the camera about',()=>{
  const [c,tape]=straights[0],s={cameraMode:'follow',calm:false,anim:0,followAngle:0,followPitch:0,extraY:0}
  let v
  for(let i=0;i<tape.length;i+=2){
    if(i===1200)s.cameraMode='eyes'
    if(i===2400)s.cameraMode='follow'
    s.anim+=1/60
    v=chase(s,tape[i],c,1.6,1/60)
    const r=tape[i],gap=Math.hypot(v.x-r.x,v.y-r.y,v.z+r.d)
    assert.ok(gap<9,`the camera is ${gap.toFixed(1)} m from the rider at ${(r.time).toFixed(1)} s`)
  }
})

test('in a tree run the camera does not leap from one side of a trunk to the other',()=>{
  const c=makeCourse(7,1,{},'glade')
  const r=spawn(c,false),s={cameraMode:'follow',anim:0,followAngle:0,followPitch:0,extraY:0}
  let prev=null,px=0,hits=0,leaps=0
  for(let f=0;f<24000&&!r.ended;f++){
    tick(r,c,Object.assign(still(),{steer:Math.sin(r.time*1.7)>.15?1:Math.sin(r.time*1.7)<-.15?-1:0}),step,true)
    if(f%2)continue
    s.anim+=1/60
    const v={...chase(s,r,c,1.6,1/60)}
    // Only frames where the rider did not move or hit a tree themselves.
    if(prev&&r.hits===hits&&Math.abs(r.x-px)<.3&&Math.abs(v.x-prev.x)>1.2)leaps++
    prev=v;px=r.x;hits=r.hits
  }
  assert.ok(leaps<=1,`${leaps} sideways leaps of the camera`)
})

// Where a point lands up the screen (-1 bottom edge, 1 top), and whether it is in front.
function upward(v,x,y,d){
  const dx=x-v.x,dz=-d-v.z,dy=y-v.y,cy=Math.cos(v.yaw),sy=Math.sin(v.yaw)
  const z1=sy*dx+cy*dz,y2=Math.cos(v.pitch)*dy+Math.sin(v.pitch)*z1,z2=-Math.sin(v.pitch)*dy+Math.cos(v.pitch)*z1
  return z2<0?y2/-z2/Math.tan(v.fov*deg/2):NaN
}
test('a steep run looks steep: neither view cancels the whole pitch, and the rider stays in the picture',()=>{
  // How far each view looks down the slope, against the slope itself, on a blue and on the black beside it.
  const lean=(route,mode)=>{
    const c=makeCourse(0,route,{},'free'),tape=record(c,()=>({steer:0}),30)
    const run=play(tape,c,camera(mode)).filter(q=>q.r.time>4)
    return run.reduce((a,q)=>a+q.v.pitch+Math.atan((c.middle(q.r.d+3)-c.middle(q.r.d+23))/20),0)/run.length
  }
  const steeper=mode=>lean(3,mode)-lean(0,mode),now=slope.eyes+','+slope.chase
  for(const mode of ['eyes','follow']){
    const shown=steeper(mode)
    Object.assign(slope,{eyes:1,chase:1})
    const then=steeper(mode)
    Object.assign(slope,{eyes:+now.split(',')[0],chase:+now.split(',')[1]})
    // The helmet view used to give the same answer on both, to a tenth of a degree.
    assert.ok(shown>1.2*deg&&shown-then>.6*deg,`${mode}: the black looks ${(shown/deg).toFixed(2)} degrees steeper than the blue, ${(then/deg).toFixed(2)} before`)
  }
  // On the steepest pitch, on the flats, over the park kicker and through a jump the
  // rider stays well inside the chase picture, and the helmet view still sees the snow ahead.
  for(const [m,route,mode] of [[0,3,'free'],[0,4,'free'],[5,2,'park'],[1,3,'race']]){
    const c=makeCourse(m,route,{},mode),tape=record(c,r=>({steer:0,jump:r.time%7<.02}),90)
    for(const {v,r} of play(tape,c,camera('follow')).filter(q=>q.r.time>1)){
      const y=upward(v,r.x,r.y+.9,r.d)
      assert.ok(y>-.75&&y<.6,`${c.m.name} ${c.name} ${mode} rider at ${y.toFixed(2)} up the screen at ${r.d.toFixed(0)} m`)
    }
    // The skis sit no lower in the chase picture than in 2.8, when the view cancelled the
    // whole pitch: lower and they slip behind the speed dial in a phone's bottom corner.
    const lowest=()=>Math.min(...play(tape,c,camera('follow')).filter(q=>q.r.time>1&&q.r.contact).map(({v,r})=>upward(v,r.x,r.y+.05,r.d)))
    const was=JSON.stringify(slope),now=lowest()
    Object.assign(slope,{eyes:1,chase:1,lift:0})
    const old=lowest()
    Object.assign(slope,JSON.parse(was))
    assert.ok(now>old-.04,`${c.m.name} ${c.name} ${mode} skis down to ${now.toFixed(3)} up the screen, ${old.toFixed(3)} in 2.8`)
    for(const {v,r} of play(tape,c,camera('eyes')).filter(q=>q.r.time>1&&q.r.contact)){
      const d=r.d+12,y=upward(v,c.center(d),c.heightAt(c.center(d),d),d)
      assert.ok(y>-.9&&y<.8,`${c.m.name} ${c.name} ${mode} helmet sees the snow 12 m ahead at ${y.toFixed(2)}`)
    }
  }
})
