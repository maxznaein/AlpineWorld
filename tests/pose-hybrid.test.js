// The combined skier (the branch's legs, stop and pole plant with main's lively touches, each applied once):
// what the owner asked for when both poses were to be made into one. Numbers are from the scripted runs the
// two parents were compared on (40 km/h short turns, 60 km/h long turns, a tuck, a stop, the moguls).
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier} from '../src/rider.js'
import {stance} from '../src/stance.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'
import {ghostState} from '../src/goals.js'
import {encodeState,decodeState,samplePose} from '../src/race-protocol.js'

const deg=a=>a*180/Math.PI,V=(x,y,z)=>new T.Vector3(x,y,z)
// The figure in the frame of travel: x right, y off the snow, -z ahead.
function measure(a){
  const g=a.spinGroup,P=p=>p.clone().applyQuaternion(g.quaternion).add(g.position),m={ankle:[],knee:[],hip:[],hand:[],tip:[],bend:[],flex:[],shoulder:[]}
  for(const p of a.parts){
    m.ankle.push(P(p.ankle));m.knee.push(P(p.knee));m.hip.push(P(p.hip));m.hand.push(P(p.glove.position));m.shoulder.push(P(p.shoulder))
    m.tip.push(P(V(0,-1.2,0).applyQuaternion(p.pole.quaternion).add(p.pole.position)))
    const shin=p.knee.clone().sub(p.ankle).normalize().applyQuaternion(p.base.quaternion.clone().invert())
    m.flex.push(deg(Math.atan2(-shin.z,shin.y)))
    m.bend.push(180-deg(Math.acos(p.hip.clone().sub(p.knee).normalize().dot(p.ankle.clone().sub(p.knee).normalize()))))
  }
  const chest=V(0,0,-1).applyQuaternion(a.body.quaternion).applyQuaternion(g.quaternion),skis=V(0,0,-1).applyQuaternion(g.quaternion)
  const yaw=Math.atan2(skis.x,-skis.z),ahead=v=>v.x*Math.sin(yaw)-v.z*Math.cos(yaw),across=v=>v.x*Math.cos(yaw)+v.z*Math.sin(yaw)
  const mid=(a,b)=>a.clone().add(b).multiplyScalar(.5),feet=mid(...m.ankle),hips=mid(...m.hip)
  m.skis=yaw;m.twist=deg(Math.atan2(Math.sin(Math.atan2(chest.x,-chest.z)-yaw),Math.cos(Math.atan2(chest.x,-chest.z)-yaw)))
  m.feet=across(m.ankle[1])-across(m.ankle[0]);m.seat=ahead(feet)-ahead(hips);m.hipY=hips.y;m.top=mid(...m.shoulder);m.hips=hips
  m.tipAhead=m.tip.map((t,i)=>ahead(t)-ahead(m.ankle[i]));m.tipOut=m.tip.map((t,i)=>(across(t)-across(m.ankle[i]))*(i?1:-1))
  m.gap=m.hand[0].distanceTo(m.hand[1])
  const hq=a.root.quaternion.clone().multiply(g.quaternion).multiply(a.body.quaternion).multiply(a.head.quaternion)
  m.headRoll=deg(Math.atan2(V(1,0,0).applyQuaternion(hq).y,V(0,1,0).applyQuaternion(hq).y))
  return m
}
function apart(p1,q1,p2,q2){
  const d1=q1.clone().sub(p1),d2=q2.clone().sub(p2),r=p1.clone().sub(p2),a=d1.dot(d1),e=d2.dot(d2),f=d2.dot(r),c=d1.dot(r),b=d1.dot(d2),den=a*e-b*b
  let s=den>1e-9?Math.min(1,Math.max(0,(b*f-c*e)/den)):0,t=(b*s+f)/e
  if(t<0){t=0;s=Math.min(1,Math.max(0,-c/a))}else if(t>1){t=1;s=Math.min(1,Math.max(0,(b-c)/a))}
  return p1.clone().addScaledVector(d1,s).distanceTo(p2.clone().addScaledVector(d2,t))
}
// One scripted run, posed 60 times a second as the game draws it; the figure is placed as world.js places it.
function ride({input,hold=0,holdUntil=0,until,from=0,lively=true,course=[0,1,{},'free'],patch={},each}){
  const c=makeCourse(...course),r=Object.assign(spawn(c,false),patch),u=still(),a=Object.assign(new Rider(null,false,defaultSkier,null),{lively})
  for(let i=0;r.time<until&&!r.ended;i++){
    u.steer=0;u.brake=false;u.tuck=false;u.jump=false
    input?.(u,r)
    if(hold&&r.time>1.2&&r.contact&&!u.brake&&!(holdUntil&&r.time>=holdUntil))r.speed=hold
    tick(r,c,u,step,true)
    if(i%2)continue
    a.root.position.set(r.x,r.y+.012-.15*(r.sink||0),-r.d);a.root.rotation.set(r.pitch||0,-(r.yaw||0),r.bank||0,'YXZ')
    a.pose(r.time,r,'ride')
    if(r.time>=from)each(measure(a),r,a)
  }
  a.dispose()
}
const state=o=>({x:0,d:20,y:0,yaw:0,pitch:0,bank:0,speed:14,time:3,contact:true,jump:0,edge:0,lean:0,skid:0,brake:0,tuck:0,wedge:0,...o})
const posed=o=>{const a=new Rider(null,false,defaultSkier,null),r=state(o);r.time+=1/60;a.pose(r.time,r,'ride');const m=measure(a);a.dispose();return m}
const short=(u,r)=>{u.steer=Math.floor(r.time/.8+1e-6)%2?-.9:.9},long=(u,r)=>{u.steer=Math.floor(r.time/1.2+1e-6)%2?-.5:.5}

test('stood at the start the skier is tall and easy; under way lower, and lower again at speed',()=>{
  const rest=posed({speed:0}),slow=posed({speed:20/3.6}),fast=posed({speed:60/3.6})
  assert.ok(rest.bend[0]>31&&rest.bend[0]<38&&rest.seat>0&&rest.seat<.03,`stood: knee ${rest.bend[0].toFixed(0)}, hips ${rest.seat.toFixed(3)} behind`)
  assert.ok(slow.bend[0]>rest.bend[0]+8&&fast.bend[0]>slow.bend[0]+2.5&&fast.bend[0]<56,`knees ${[rest,slow,fast].map(m=>m.bend[0].toFixed(0))}`)
  for(const m of [rest,slow,fast])assert.ok(m.feet>.24&&m.feet<.3&&m.seat<.094)
})

test('a tuck is low, fists together, poles in close: not out to the sides and not through the jacket',()=>{
  let m
  ride({hold:60/3.6,until:6.4,from:6.3,lively:false,input:(u,r)=>{u.tuck=r.time>1.2},each(x){m=x}})
  assert.ok(m.hipY>.66&&m.hipY<.72&&m.bend[0]>98&&m.bend[0]<108&&m.flex[0]<40,`hips ${m.hipY.toFixed(2)}, knee ${m.bend[0].toFixed(0)}, ankle ${m.flex[0].toFixed(0)}`)
  assert.ok(m.gap<.25)
  for(const k of [0,1]){
    assert.ok(m.tipOut[k]<.25,`a pole tip ${m.tipOut[k].toFixed(2)} m out from its boot (the branch had .31)`)
    assert.ok(apart(m.hand[k].clone().lerp(m.tip[k],.2),m.tip[k],m.hips,m.top)>.21,'a pole through the trunk')
  }
})

test('short turns, the player\'s own figure: one plant a turn, hands below the chin, head level, a rise between the turns',()=>{
  let plants=0,down=[false,false],changes=0,last=null,high=0,gap=[9,0],roll=0,tipV=0,feet=0,changed=0,late=0,again=0,deep=[0,0],carried=0,dabs=0,snow=[false,false],low=9
  const change=[],apex=[]
  ride({hold:40/3.6,until:8,from:4.8,input:short,each(m,r,a){
    if(last&&Math.sign(last.edge)!==Math.sign(r.edge)){changes++;changed=r.time}
    for(const k of [0,1]){
      if(a.swing.t<0){carried=Math.max(carried,m.tipOut[k]);low=Math.min(low,m.tip[k].y)}
      const on=m.tip[k].y<.005&&m.tipAhead[k]>.25
      if(on&&!down[k]){plants++;late=Math.max(late,r.time-changed);deep[k]=9}
      // Once it has touched, the tip is taken away: how far it comes forward again past where it stood in the snow.
      if(on)deep[k]=Math.min(deep[k],m.tipAhead[k]);else if(deep[k]&&m.tipAhead[k]>.25)again=Math.max(again,m.tipAhead[k]-deep[k]);else deep[k]=0
      down[k]=on
      // Any touch of the snow at all, wherever the tip is: the plant is the only one.
      if(m.tip[k].y<.005&&!snow[k])dabs++;snow[k]=m.tip[k].y<.005
      high=Math.max(high,m.hand[k].y)
      if(last)tipV=Math.max(tipV,m.tip[k].distanceTo(last.m.tip[k])*60)
    }
    gap=[Math.min(gap[0],m.gap),Math.max(gap[1],m.gap)];roll=Math.max(roll,Math.abs(m.headRoll));feet=Math.max(feet,m.feet)
    if(Math.abs(r.edge)<.12)change.push(m.hipY);else if(Math.abs(r.edge)>.55)apex.push(m.hipY)
    last={edge:r.edge,m}
  }})
  const mean=l=>l.reduce((s,v)=>s+v,0)/l.length
  assert.equal(plants,changes,`${plants} plants in ${changes} turns (moves.js's tap is not a second one)`)
  assert.equal(dabs,plants,`a pole tip touched the snow ${dabs} times for ${plants} plants (main's tap, out beside the boot, is not a second touch)`)
  assert.ok(low>.1,`a carried pole tip dipped to ${low.toFixed(3)} m off the snow (with main's tap under it: .09)`)
  assert.ok(high<1.17,`a hand came up to ${high.toFixed(2)} m (both lifts together reached 1.30)`)
  assert.ok(gap[0]>.55&&gap[1]<.8,`hands ${gap.map(v=>v.toFixed(2))} apart`)
  assert.ok(roll<7,`the head rolled ${roll.toFixed(0)} degrees off the horizon`)
  assert.ok(mean(change)>mean(apex)+.03,`rise between turns ${(mean(change)-mean(apex)).toFixed(3)}`)
  assert.ok(tipV<13.6&&feet<.33,`pole tip ${tipV.toFixed(1)} m/s, boots ${feet.toFixed(2)} apart`)
  // The plant touches within a sixth of a second of the edge change (the branch: .10 s at 14 m/s of tip; a slower swing alone: .17).
  assert.ok(late>0&&late<.16,`the pole touched ${late.toFixed(2)} s after the edge change`)
  assert.ok(again<.1,`out of the snow the tip came ${again.toFixed(2)} m forward again (the branch: .14)`)
  // Between plants the poles are carried in close, not out like an outrigger (the branch: .83 here, main .76).
  assert.ok(carried<.74,`a carried pole tip ${carried.toFixed(2)} m out from its boot`)
})

test('a twitch of the stick throws no pole plant; quick turns and slow ones still get theirs',()=>{
  // The player judge's runs: the stick wobbled a third of the way over four times a second, and dabbed for .15 s once a second.
  const swings=(input,hold=40/3.6,lively=true)=>{let n=0,was=-1;ride({hold,until:8,from:4,lively,input,each(m,r,a){if(a.swing.t>=0&&was<0)n++;was=a.swing.t}});return n}
  for(const lively of [true,false]){
    assert.equal(swings((u,r)=>{u.steer=r.time>=4?(Math.floor((r.time-4)/.25)%2?-.3:.3):0},40/3.6,lively),0,'a wobble of the stick swung a pole (the branch: 7 in 4 s)')
    assert.equal(swings((u,r)=>{u.steer=r.time>=4?(Math.floor((r.time-4)/.25)%2?-.5:.5):0},40/3.6,lively),0,'a harder wobble swung a pole')
    assert.ok(swings((u,r)=>{u.steer=r.time>=4&&(r.time-4)%1<.15?.5:0},40/3.6,lively)<=1,'dabs at the stick swung a pole')
    // Real turns are not gated: .4 s a side at full stick, and .8 s a side at 20 km/h where the edge is only .3.
    assert.ok(swings((u,r)=>{u.steer=r.time>=4?(Math.floor((r.time-4)/.4)%2?-.9:.9):0},40/3.6,lively)>=4,'quick turns lost their plants')
    assert.ok(swings(short,20/3.6,lively)>=5,'slow short turns lost their plants')
  }
})

test('the plant keeps time: every quick turn, slow turns too, short turns at any speed, and none out of a long fast carve',()=>{
  // Turns of `gap` seconds a side from t=4: the plants begun and the edge changes they belong to.
  const count=(kmh,gap,stick,lively=true)=>{let n=0,was=-1,turns=0,edge=0
    ride({hold:kmh/3.6,until:10,from:4.6,lively,input:(u,r)=>{u.steer=r.time<4?0:Math.floor((r.time-4)/gap+1e-6)%2?-stick:stick},each(m,r,a){
      if(r.edge*edge<0)turns++;edge=r.edge;if(a.swing.t>=0&&was<0)n++;was=a.swing.t}})
    return [n,turns]}
  // Half a second a side: the swing is over in time for the next one (it ran .51 s once, and every fourth plant was lost).
  for(const kmh of [30,40,50]){const [n,turns]=count(kmh,.5,.9);assert.ok(n>=turns,`${n} plants in ${turns} quick turns at ${kmh} km/h`)}
  // Slow turns: the player's figure plants where a plain one does (it threw 1 in 11 and 0 in 5 at 20 km/h).
  for(const [gap,least] of [[.5,9],[.6,8],[1,4]]){const [n,turns]=count(20,gap,.9);assert.ok(n>=least,`${n} plants in ${turns} turns of ${gap} s at 20 km/h`)}
  // Fast: short turns keep their plant (none above 60 km/h once), a carve held over a second has none.
  for(const kmh of [60,70,85]){
    for(const [gap,stick] of [[.8,.9],[1,.7]]){const [n,turns]=count(kmh,gap,stick);assert.ok(n>=turns-1,`${n} plants in ${turns} turns of ${gap} s at ${kmh} km/h`)}
    if(kmh<85)for(const gap of [1.2,1.6,2.2])assert.equal(count(kmh,gap,.5)[0],0,`a plant out of a ${gap} s carve at ${kmh} km/h`)
  }
  // Below that speed a turn of 1.2 s a side is started off the pole, every one.
  for(const kmh of [45,50,56]){const [n,turns]=count(kmh,1.2,.5);assert.ok(n>=turns-1&&n<=turns+1,`${n} plants in ${turns} medium turns at ${kmh} km/h`)}
  // And one held longer is not (main's lighter touch after a long turn).
  for(const kmh of [45,50,56])assert.equal(count(kmh,1.6,.5)[0],0,`a plant out of a 1.6 s turn at ${kmh} km/h`)
})

test('the ghost of a best run and a friend\'s figure plant their poles where the player\'s own does, in slow turns too',()=>{
  // A ghost is posed from its ten-a-second trace (goals.js ghostState: its lean is its edge) and a friend from packets
  // (race-protocol.js). Reading the lean half way to the state's own took every plant from the ghost under about 35 km/h.
  for(const [kmh,gap] of [[25,.8],[30,1],[45,1.6],[40,.8]]){
    const c=makeCourse(0,1,{},'free'),r=spawn(c,false),u=still(),trace=[],sent=[],own=[]
    for(let i=0;r.time<12;i++){
      u.steer=Math.floor(r.time/gap+1e-6)%2?-.9:.9;if(r.time>1.2&&r.contact)r.speed=kmh/3.6
      if(i%12===0)trace.push([r.x,r.d,r.y,r.yaw,r.edge].map(v=>Math.round(v*100)))
      if(i%32===0)sent.push(decodeState(encodeState(r)))
      tick(r,c,u,step,true)
      if(i%2===0)own.push({...r})
    }
    const plants=(look,at)=>{const a=Object.assign(new Rider(null,false,look,null),{lively:true});let n=0,was=-1
      for(let t=1;t<11;t+=1/60){const s=at(t);if(!s)continue;a.pose(t,s,'ride');if(t>3&&a.swing.t>=0&&was<0)n++;was=a.swing.t}
      a.dispose();return n}
    const mine=plants(defaultSkier,t=>own[Math.round(t*60)]),pacer={}
    const ghost=plants({...defaultSkier,ghost:true},t=>ghostState(trace,t,c,pacer))
    const friend=plants(defaultSkier,t=>{const s=samplePose(sent.filter(p=>p.time<=t+.3),t-.15,c);return s&&{...s,contact:true}})
    assert.ok(mine>=4,`${mine} plants by the player's own figure at ${kmh} km/h`)
    assert.ok(ghost>=mine-1&&ghost<=mine+1,`the ghost planted ${ghost} times to the player's ${mine} in ${gap} s turns at ${kmh} km/h`)
    assert.ok(friend>=mine-1&&friend<=mine+1,`a friend's figure planted ${friend} times to the player's ${mine} in ${gap} s turns at ${kmh} km/h`)
  }
})

test('out of a hard turn the chest unwinds one way: no flick of the chest or the hands as the turn lets go',()=>{
  for(const [kmh,gap,stick] of [[50,.8,.9],[60,.8,.9],[70,.8,.9],[60,1,.7]]){
    let step=0,hand=0,p=null,q=null
    ride({hold:kmh/3.6,until:9.7,from:4.8,input:(u,r)=>{u.steer=Math.floor(r.time/gap+1e-6)%2?-stick:stick},each(m){
      if(p)step=Math.max(step,Math.abs(m.twist-p.twist))
      if(q)for(const k of [0,1])hand=Math.max(hand,m.hand[k].clone().sub(p.hand[k]).sub(p.hand[k].clone().sub(q.hand[k])).length())
      q=p;p=m
    }})
    assert.ok(step<2.8,`the chest turned ${step.toFixed(1)} degrees against the skis in one frame at ${kmh} km/h (with the limit let go at once: 4 to 6)`)
    assert.ok(hand<.045,`a hand's step changed ${(100*hand).toFixed(1)} cm in one frame at ${kmh} km/h (it was 6 to 9; the branch 2 to 3.5)`)
  }
})

test('a tuck held through hard turns: the poles stay clear of the thighs',()=>{
  for(const lively of [true,false]){
    let near=9,n=0
    ride({hold:50/3.6,until:6.3,from:4.3,lively,input:(u,r)=>{u.steer=Math.floor(r.time/.9+1e-6)%2?-.8:.8;u.tuck=r.time>4.3&&r.time<6.2},each(m,r,a){
      if(a.k.tuck<.95)return
      n++;for(const k of [0,1])for(const j of [0,1])near=Math.min(near,apart(m.hand[k].clone().lerp(m.tip[k],.08),m.tip[k],m.hip[j],m.knee[j]))
    }})
    assert.ok(n>40&&near>.085,`a pole ${near.toFixed(3)} m from the middle of a thigh in a tucked turn (it was .03 to .06; the branch .11)`)
  }
})

test('long carved turns at 60 km/h: no pole plant, the chest nearer square, only a little of main\'s sink on the branch\'s own',()=>{
  let touch=0,deep=0,hip=[9,0],roll=0
  ride({hold:60/3.6,until:9.6,from:4.8,input:long,each(m,r){
    for(const k of [0,1])if(m.tip[k].y<.03&&m.tipAhead[k]>0)touch++
    if(Math.abs(r.edge)>.8)deep=Math.max(deep,Math.abs(m.twist))
    hip=[Math.min(hip[0],m.hipY),Math.max(hip[1],m.hipY)];roll=Math.max(roll,Math.abs(m.headRoll))
  }})
  assert.equal(touch,0,'a pole was planted at speed')
  assert.ok(deep<21,`chest ${deep.toFixed(0)} degrees off the skis on a deep edge (the branch: 31)`)
  assert.ok(hip[1]-hip[0]<.19,`hips ${(hip[1]-hip[0]).toFixed(3)} m up and down (both sinks together: .22)`)
  assert.ok(roll<8)
})

test('moguls: the legs work, deepest on the crest, knees never straight, head level',()=>{
  const bump=[],hipY=[];let knee=99,roll=0
  ride({course:[0,1,{},'bumps'],hold:30/3.6,until:16,from:12,each(m,r){bump.push(r.bump);hipY.push(m.hipY);knee=Math.min(knee,...m.bend);roll=Math.max(roll,Math.abs(m.headRoll))}})
  const range=Math.max(...hipY)-Math.min(...hipY)
  assert.ok(range>.12&&range<.17,`hips travel ${range.toFixed(3)} m`)
  assert.ok(knee>35&&roll<6,`straightest knee ${knee.toFixed(0)}, head roll ${roll.toFixed(0)}`)
  // The lowest hips come within a tenth of a second of the highest bump under the skis.
  const mean=l=>l.reduce((s,v)=>s+v,0)/l.length,mb=mean(bump),mh=mean(hipY)
  let best=0,lag=0
  for(let k=-30;k<=30;k++){let s=0,n=0;for(let i=0;i<bump.length;i++){const j=i+k;if(j>=0&&j<hipY.length){s+=(bump[i]-mb)*(mh-hipY[j]);n++}}if(s/n>best){best=s/n;lag=k}}
  assert.ok(Math.abs(lag)<=6,`deepest flex ${(lag/60).toFixed(2)} s from the crest`)
})

test('the hockey stop is the branch\'s, to either side, and no pole passes through a leg in it',()=>{
  for(const side of [-1,1]){
    let near=9,feet=0,across=0
    ride({hold:40/3.6,holdUntil:4,until:8.5,from:4.1,input:(u,r)=>{u.brake=r.time>=4-1e-6;u.steer=r.time>3.7&&r.time<4.3?.5*side:0},each(m,r){
      for(const k of [0,1])for(const j of [0,1])near=Math.min(near,apart(m.hand[k],m.tip[k],m.ankle[j],m.knee[j]),apart(m.hand[k],m.tip[k],m.knee[j],m.hip[j]))
      feet=Math.max(feet,m.feet);if(r.speed<.3)across=r.skid
    }})
    assert.ok(near>.07,`a pole ${near.toFixed(3)} m from the middle of a leg (before: through it)`)
    assert.ok(feet<.36&&Math.abs(across)>1.05,`feet ${feet.toFixed(2)}, stood ${across.toFixed(2)} rad across`)
    assert.equal(Math.sign(across),side,'the stop went to the other side')
  }
})

test('a plough keeps main\'s wedge, and the skis stay parallel in the air',()=>{
  const c=makeCourse(0,4,{},'free'),r=Object.assign(spawn(c,false),{tech:0}),u=still()
  while(r.time<4.5)tick(r,c,u,step,true)
  const s=stance(r),d=(a,b)=>Math.hypot(a.x-b.x,a.d-b.d)
  assert.ok(Math.abs(s.skis[1].x-s.skis[0].x)>.58&&d(s.skis[0].tip,s.skis[1].tip)>.13&&d(s.skis[0].tip,s.skis[1].tip)<.17,`tips ${d(s.skis[0].tip,s.skis[1].tip).toFixed(3)} apart`)
  const air=stance(state({contact:false,jump:1.2,air:.5}))
  assert.ok(Math.abs(air.skis[0].heading-air.skis[1].heading)<.05,'the tips splay in the air')
})
