// How a skier stands and moves (rider.js pose, stance.js feet), measured
// the way an instructor would look at it: where the feet are, what the
// ankles, knees and hips are doing, and whether the chest keeps quiet.
// States come from physics.js tick(), so these are poses a player sees.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier,defaultBoard,solveKnee,solveJoint} from '../src/rider.js'
import {stance} from '../src/stance.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'

const deg=a=>a*180/Math.PI
const hipWidth=.196
// The figure measured in the frame of travel: x to the right, y off the
// snow, -z the way it is going.
function measure(a,r){
  const g=a.spinGroup,P=p=>p.clone().applyQuaternion(g.quaternion).add(g.position)
  const m={ankle:[],knee:[],hip:[],shoulder:[],hand:[],tip:[],flex:[],bend:[],side:[],leg:[]}
  for(const p of a.parts){
    m.ankle.push(P(p.ankle));m.knee.push(P(p.knee));m.hip.push(P(p.hip));m.shoulder.push(P(p.shoulder));m.hand.push(P(p.glove.position))
    m.tip.push(P(new T.Vector3(0,-1.2,0).applyQuaternion(p.pole.quaternion).add(p.pole.position)))
    // The shin in the boot's own frame: forward flex, and any bend to the side.
    const shin=p.knee.clone().sub(p.ankle).normalize().applyQuaternion(p.base.quaternion.clone().invert())
    m.flex.push(deg(Math.atan2(-shin.z,shin.y)));m.side.push(deg(Math.atan2(shin.x,shin.y)))
    const thigh=p.hip.clone().sub(p.knee).normalize(),calf=p.ankle.clone().sub(p.knee).normalize()
    m.bend.push(180-deg(Math.acos(thigh.dot(calf))))
    m.leg.push(p.hip.distanceTo(p.ankle))
  }
  const chest=new T.Vector3(0,0,-1).applyQuaternion(a.body.quaternion).applyQuaternion(g.quaternion)
  const skis=new T.Vector3(0,0,-1).applyQuaternion(g.quaternion)
  m.chest=Math.atan2(chest.x,-chest.z)            // off the line of travel, + to the right
  m.pitch=deg(Math.asin(-chest.y))                // the trunk forward off upright
  m.grip=a.parts.map(p=>P(p.pole.position))
  m.skis=Math.atan2(skis.x,-skis.z)
  const line=m.shoulder[1].clone().sub(m.shoulder[0]),pelvis=m.hip[1].clone().sub(m.hip[0])
  m.shoulders=deg(Math.atan2(line.y,Math.hypot(line.x,line.z)))   // + right shoulder high
  m.pelvis=deg(Math.atan2(pelvis.y,Math.hypot(pelvis.x,pelvis.z)))
  // Along and across the skis.
  const ahead=v=>v.x*Math.sin(m.skis)-v.z*Math.cos(m.skis),across=v=>v.x*Math.cos(m.skis)+v.z*Math.sin(m.skis)
  const mid=(a,b)=>a.clone().add(b).multiplyScalar(.5)
  const feet=mid(...m.ankle),hips=mid(...m.hip),top=mid(...m.shoulder)
  m.feet=across(m.ankle[1])-across(m.ankle[0])
  m.lead=ahead(m.ankle[1])-ahead(m.ankle[0])      // + right boot ahead
  m.seat=ahead(feet)-ahead(hips)                  // hips behind the ankles
  m.inside=across(hips)-across(feet)              // hips to the right of the feet
  m.hipY=hips.y
  m.head=P(new T.Vector3(0,.14,0).applyQuaternion(a.head.quaternion).add(a.head.position).applyQuaternion(a.body.quaternion).add(a.body.position)).y
  m.face=P(a.head.position.clone().applyQuaternion(a.body.quaternion).add(a.body.position))
  m.hips=P(a.hips);m.top=top
  m.handsApart=m.hand[0].distanceTo(m.hand[1])
  m.handsAhead=m.hand.map(h=>h.clone().sub(top).dot(chest))
  m.tipAhead=m.tip.map(t=>-t.z)
  return m
}
// The nearest two segments come to each other (a pole and a leg, a pole and the spine).
function apart(p1,q1,p2,q2){
  const d1=q1.clone().sub(p1),d2=q2.clone().sub(p2),r=p1.clone().sub(p2),a=d1.dot(d1),e=d2.dot(d2),f=d2.dot(r),c=d1.dot(r),b=d1.dot(d2),den=a*e-b*b
  let s=den>1e-9?Math.min(1,Math.max(0,(b*f-c*e)/den)):0,t=(b*s+f)/e
  if(t<0){t=0;s=Math.min(1,Math.max(0,-c/a))}else if(t>1){t=1;s=Math.min(1,Math.max(0,(b-c)/a))}
  return p1.clone().addScaledVector(d1,s).distanceTo(p2.clone().addScaledVector(d2,t))
}
// Ride a real course with scripted inputs, posing every other tick (60 Hz).
// `seen` changes the state the figure is posed from (what another rider is sent).
function ride({input,hold=0,until=10,from=0,patch={},course=[0,1,{},'free'],each,seen=r=>r,assist=true}){
  const c=makeCourse(...course),r=Object.assign(spawn(c,false),patch),u=still(),a=new Rider(null,false,defaultSkier,null)
  for(let i=0;r.time<until&&!r.ended;i++){
    u.steer=0;u.brake=false;u.tuck=false;u.jump=false
    input?.(u,r)
    if(hold&&r.time>1.2&&r.contact&&!u.brake)r.speed=hold
    tick(r,c,u,step,assist)
    if(i%2)continue
    a.pose(r.time,seen(r),'ride')
    if(r.time>=from)each(measure(a,r),r,a)
  }
  a.dispose()
}
const keys=(u,r)=>{u.steer=Math.floor(r.time/1.3)%2?-.9:.9}
const state=o=>({x:0,d:20,y:0,yaw:0,pitch:0,bank:0,speed:14,time:3,contact:true,jump:0,edge:0,lean:0,skid:0,brake:0,tuck:0,wedge:0,...o})
const posed=(o,frames=1)=>{
  const a=new Rider(null,false,defaultSkier,null),r=state(o)
  for(let i=0;i<frames;i++){r.time+=1/60;a.pose(r.time,r,'ride')}
  const m=measure(a,r);a.dispose();return m
}

test('feet about hip width: running, at speed, in a stop; only a wedge is wide',()=>{
  for(const speed of [2,8,14,22,30]){
    const s=stance(state({speed})),w=Math.abs(s.skis[1].x-s.skis[0].x)
    assert.ok(w>=.24&&w<=.3,`skis ${w.toFixed(3)} m apart at ${speed} m/s`)
    const m=posed({speed})
    assert.ok(m.feet/hipWidth>1.15&&m.feet/hipWidth<1.5,`boots ${m.feet.toFixed(3)} against hips ${hipWidth}`)
    // (Below walking pace the feet slide with each push of the poles.)
    if(speed>=8)assert.ok(Math.abs(m.lead)<.005,'boots level when running straight')
  }
  // A carve needs a little more room for the inside leg, not a straddle.
  const carve=posed({speed:20,edge:.9,lean:.9,press:.7})
  assert.ok(carve.feet<.36,`carving ${carve.feet}`)
  // A skidded stop stays narrow; the braking wedge and a learner's plough open out.
  const stop=posed({speed:12,brake:1,skid:.9})
  assert.ok(stop.feet<.34,`hockey stop ${stop.feet}`)
  const plough=stance(state({speed:4,wedge:1}))
  assert.ok(Math.abs(plough.skis[1].x-plough.skis[0].x)>.55)
})

test('running straight: ankles and knees flexed, hips over the boots, nothing twisted',()=>{
  for(const speed of [0,5,10,16,24]){
    const m=posed({speed})
    for(const k of [0,1]){
      assert.ok(m.flex[k]>12&&m.flex[k]<30,`ankle ${m.flex[k].toFixed(1)} at ${speed}`)
      assert.ok(m.bend[k]>30&&m.bend[k]<65,`knee ${m.bend[k].toFixed(1)} at ${speed}`)
      assert.ok(Math.abs(m.side[k])<1,'the shin stays in line with the boot')
    }
    assert.ok(Math.abs(m.bend[0]-m.bend[1])<2,'both legs alike')
    // The heel of the boot is .094 behind the ankle: the hips stay over the sole.
    assert.ok(m.seat>0&&m.seat<.094,`hips ${m.seat.toFixed(3)} behind the ankles at ${speed}`)
    assert.ok(Math.abs(m.chest)<.02&&Math.abs(m.shoulders)<1&&Math.abs(m.inside)<.01)
  }
  // Across the hill on a steady line the chest comes round to the skis: no standing twist.
  const traverse=posed({speed:16,yaw:.5},240)
  assert.ok(Math.abs(traverse.chest)<.03,`chest ${traverse.chest} off the skis on a traverse`)
})

test('linked turns: legs lean, shoulders stay level, outside leg long, inside boot leads, rise and sink',()=>{
  const apex=[],between=[]
  let worstSide=0,minKnee=99,minAnkle=99,maxAnkle=0,chestLo=9,chestHi=-9,skiLo=9,skiHi=-9,lowTip=9,apart=[9,0],ahead=9
  ride({hold:14,until:11,from:5.2,input:(u,r)=>{u.steer=Math.floor(r.time/1.3)%2?-.9:.9},each(m,r){
    worstSide=Math.max(worstSide,...m.side.map(Math.abs))
    minKnee=Math.min(minKnee,...m.bend);minAnkle=Math.min(minAnkle,...m.flex);maxAnkle=Math.max(maxAnkle,...m.flex)
    const heading=r.yaw+r.skid
    chestLo=Math.min(chestLo,r.yaw+m.chest);chestHi=Math.max(chestHi,r.yaw+m.chest)
    skiLo=Math.min(skiLo,heading);skiHi=Math.max(skiHi,heading)
    lowTip=Math.min(lowTip,m.tip[0].y,m.tip[1].y)
    apart=[Math.min(apart[0],m.handsApart),Math.max(apart[1],m.handsApart)];ahead=Math.min(ahead,...m.handsAhead)
    if(Math.abs(r.edge)>.75&&Math.abs(r.edgeRate)<.1)apex.push([m,Math.sign(r.edge)])
    // Between two turns is where the body crosses over the skis (r.lean), a moment after the edges change.
    if(Math.abs(r.lean)<.12)between.push(m)
  }})
  assert.ok(apex.length>40&&between.length>4)
  assert.ok(worstSide<3,`a shin bent ${worstSide.toFixed(1)} degrees sideways out of its boot`)
  assert.ok(minKnee>20,`a knee straightened to ${minKnee.toFixed(1)}`)
  assert.ok(minAnkle>8&&maxAnkle<36,`ankles ${minAnkle.toFixed(1)} to ${maxAnkle.toFixed(1)}`)
  let longer=0
  for(const [m,side] of apex){
    const out=side>0?0:1,inn=1-out
    longer+=m.leg[out]-m.leg[inn]
    assert.ok(m.leg[out]>m.leg[inn]+.05,'outside leg longer')
    assert.ok(m.bend[out]<55&&m.bend[inn]>m.bend[out]+15,`outside knee ${m.bend[out].toFixed(0)}, inside ${m.bend[inn].toFixed(0)}`)
    assert.ok(m.lead*side>.08&&m.lead*side<.2,'inside boot a little ahead')
    assert.ok(m.inside*side>.3,'hips well inside the feet')
    assert.ok(Math.abs(m.shoulders)<7,`shoulders ${m.shoulders.toFixed(1)} off level`)
    assert.ok(Math.abs(m.pelvis)>Math.abs(m.shoulders)+5&&m.pelvis*side<0,'the turn is made at the hips')
  }
  // Taller between turns than through them, measured up the legs.
  const mean=(list,f)=>list.reduce((s,m)=>s+f(m),0)/list.length,up=m=>(m.leg[0]+m.leg[1])/2
  const tall=mean(between,up),low=mean(apex.map(a=>a[0]),up)
  assert.ok(tall>low+.005&&tall<low+.09,`rise ${tall.toFixed(3)} sink ${low.toFixed(3)}`)
  assert.ok(mean(between,m=>m.hipY)>mean(apex.map(a=>a[0]),m=>m.hipY)+.08)
  // A quiet upper body: the chest swings less than half as far as the skis.
  assert.ok(skiHi-skiLo>.9&&chestHi-chestLo<.5*(skiHi-skiLo),`chest ${(chestHi-chestLo).toFixed(2)} skis ${(skiHi-skiLo).toFixed(2)}`)
  // Hands forward and apart, and no pole through the snow.
  assert.ok(apart[0]>.5&&apart[1]<.85&&ahead>.3,`hands ${apart} apart, ${ahead} ahead`)
  // (At a plant the spike goes in; the basket is .095 up the shaft from it.)
  assert.ok(lowTip>-.06,`a pole tip ${lowTip} under the snow`)
})

test('a pole plant starts each turn, on the inside of the turn to come',()=>{
  const frames=[]
  ride({hold:14,until:11,from:5,input:(u,r)=>{u.steer=Math.floor(r.time/1.3)%2?-.9:.9},each(m,r){frames.push({t:r.time,edge:r.edge,tip:m.tip.map(t=>({y:t.y,ahead:-t.z}))})}})
  let plants=0
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1],b=frames[i]
    if(Math.sign(a.edge)===Math.sign(b.edge)||b.t>10.5)continue
    // b.edge<0 is a turn to the left: the left pole (0) is planted.
    const hand=b.edge<0?0:1,near=frames.filter(f=>Math.abs(f.t-b.t)<.3)
    const touch=near.filter(f=>f.tip[hand].y<.04&&f.tip[hand].ahead>.25)
    assert.ok(touch.length>=2,`no plant at ${b.t.toFixed(2)}`)
    assert.ok(touch.every(f=>f.tip[hand].ahead<1.15),'within reach, short of the ski tips')
    assert.ok(near.every(f=>!(f.tip[1-hand].y<.04&&f.tip[1-hand].ahead>.25)),'the other pole stays back')
    // Carried between plants: off the snow, behind the boots.
    const later=frames.find(f=>f.t>b.t+.55)
    assert.ok(later.tip[hand].y>.05&&later.tip[hand].ahead<0)
    plants++
  }
  assert.ok(plants>=4,`${plants} plants`)
})

test('a tuck is compact with the hips over the boots',()=>{
  let m
  ride({hold:24,until:5,from:4.8,input:u=>{u.tuck=true},each(x){m=x}})
  assert.ok(m.seat<.17,`hips ${m.seat.toFixed(3)} behind the ankles (the tails begin at .094)`)
  assert.ok(m.bend[0]>85&&m.bend[0]<110&&m.flex[0]>28&&m.flex[0]<40)
  assert.ok(m.head<1.15&&m.hipY<.8,`head ${m.head.toFixed(2)}, hips ${m.hipY.toFixed(2)}`)
  // Fists together under the chin: below the goggles, ahead of the face.
  assert.ok(m.handsApart<.3,`fists ${m.handsApart} apart`)
  for(const h of m.hand)assert.ok(h.y<m.face.y-.05&&h.y>m.face.y-.25&&h.z<m.face.z-.1,`fist ${h.toArray()} against the face ${m.face.toArray()}`)
  // The poles run back under the arms, outside the ribs: not through the jacket (.2 wide each side of the spine).
  for(const k of [0,1])assert.ok(apart(m.grip[k].clone().lerp(m.tip[k],.2),m.tip[k],m.hips,m.top)>.21,'a pole through the trunk')
  assert.ok(m.feet<.27)
})

test('a hockey stop: skis across the hill, body leaning back up it, chest down the hill',()=>{
  let seen=0,across=0,stopped=0
  ride({hold:14,until:8,from:4.3,input:(u,r)=>{if(r.time<4)u.steer=r.time>3.6?.5:0;else u.brake=true},each(m,r,a){
    if(r.brake<.9||Math.abs(r.skid)<.5)return
    seen++
    const side=Math.sign(r.skid),s=stance(r)
    for(const e of s.skis)assert.ok(Math.abs(e.skid)>.45&&e.edge===side&&Math.abs(e.roll)>.25&&Math.abs(e.roll)<.6,`across, on the uphill edges (${e.skid}, ${e.roll})`)
    assert.ok(Math.abs(m.skis)>.45)
    // Once it is set, the skis are well across the way down (60 degrees and more) and stay there to a standstill.
    if(r.time>4.8){
      across++
      assert.ok(Math.abs(m.skis)>1.05,`skis ${m.skis.toFixed(2)} rad across at ${r.speed.toFixed(1)} m/s`)
      if(r.speed<.5)stopped++
    }
    // In the figure's own frame +x is uphill when the skis are turned to the right.
    assert.ok(a.hips.x*side>.12,`hips ${a.hips.x} toward the hill`)
    const lean=new T.Vector3(0,1,0).applyQuaternion(a.body.quaternion)
    assert.ok(lean.x*side>.03,`the trunk leans uphill too ${[r.time,r.skid,r.brake,r.edge,r.lean,lean.x,lean.z]}`)
    assert.ok(Math.abs(m.chest)<.3,`chest ${m.chest.toFixed(2)} off the way down`)
    assert.ok(m.feet<.36&&Math.max(...m.side.map(Math.abs))<3)
    assert.ok(m.bend[0]>40&&m.bend[1]>40)
  }})
  assert.ok(seen>10&&across>30&&stopped>10,`${[seen,across,stopped]}`)
  // Braking from walking pace is still the wedge.
  const slow=stance(state({speed:3,brake:1}))
  assert.ok(Math.abs(slow.skis[1].x-slow.skis[0].x)>.5)
})

test('a learner\'s plough keeps its V, knees in over the inside edges',()=>{
  let m,s
  ride({course:[0,4,{},'free'],patch:{tech:0},until:5,from:4.8,each(x,r){m=x;s=stance(r)}})
  assert.ok(s.skis[0].skid>.2&&s.skis[1].skid<-.2&&s.skis[0].edge===1&&s.skis[1].edge===-1)
  assert.ok(m.feet>.5&&m.knee[1].distanceTo(m.knee[0])<m.feet-.2,'knees closer than the boots')
  assert.ok(Math.max(...m.side.map(Math.abs))<3&&Math.min(...m.flex)>12)
})

test('solveKnee keeps the bone lengths and puts the knee in the plane of the boot',()=>{
  const v=(x,y,z)=>new T.Vector3(x,y,z),right=v(Math.cos(.6),-Math.sin(.6),0),toe=v(0,0,-1)
  const ankle=v(.1,.17,0),pole=v(.4,0,-1)
  for(const hip of [v(.5,.75,.08),v(.3,.9,.05),v(.6,.6,.2),v(.1,.8,-.1)]){
    const k=solveKnee(ankle,hip,pole,right,toe,1,.428,.444)
    assert.ok(Math.abs(k.distanceTo(ankle)-.428)<1e-9&&Math.abs(k.distanceTo(hip)-.444)<1e-9)
    assert.ok(k.clone().sub(ankle).dot(toe)>0,'bent forward')
    // As near the boot's plane as the two bones allow.
    const off=Math.abs(k.clone().sub(ankle).dot(right))
    for(let i=0;i<60;i++){
      const other=solveJoint(ankle,hip,v(Math.cos(i/60*6.283),Math.sin(i/60*6.283),-.5),.428,.444)
      if(other.clone().sub(ankle).dot(toe)>0)assert.ok(off<=Math.abs(other.clone().sub(ankle).dot(right))+1e-6)
    }
    assert.ok(solveKnee(ankle,hip,pole,right,toe,0,.428,.444).distanceTo(solveJoint(ankle,hip,pole,.428,.444))<1e-12,'free of the boot it is solveJoint')
  }
})

test('the snowboard figure is as it was',()=>{
  const st={x:0,d:20,y:0,yaw:.2,pitch:-.2,bank:.05,speed:15,time:3,contact:true,jump:0,edge:.7,lean:.65,skid:.1,brake:.2,tuck:.3,wedge:0,press:.5,edgeRate:-.3,board:true,gaze:.1,land:.2}
  const a=new Rider(null,true,defaultBoard,null)
  a.pose(st.time,st,'ride')
  const near=(v,w)=>assert.ok(Math.hypot(v.x-w[0],v.y-w[1],v.z-w[2])<2e-6,JSON.stringify([v.toArray(),w]))
  near(a.hips,[.301444,.7262,-.017222])
  near(a.parts[0].knee,[.435433,.436118,-.346158]);near(a.parts[1].knee,[.464213,.372956,.373346])
  near(a.parts[0].glove.position,[.236626,1.068138,-.707042]);near(a.parts[1].glove.position,[.963678,.571647,.127764])
  a.body.quaternion.toArray().forEach((q,i)=>assert.ok(Math.abs(q-[-.225036,-.425162,-.198238,.853989][i])<2e-6))
  a.dispose()
})

test('a quiet back: rough ground and a take-off go into the legs, not the trunk',()=>{
  // Nothing touched on a run with rolls in it: the legs work, the back holds its angle.
  const pitch=[],hip=[];let load=[9,-9]
  ride({until:12,from:6,each(m,r){
    const ok=r.contact&&r.jump<.01&&r.land<.05
    pitch.push(ok?m.pitch:NaN);hip.push(ok?m.hipY:NaN)
    load=[Math.min(load[0],r.terrainLoad),Math.max(load[1],r.terrainLoad)]
  }})
  let swing=0,legs=0,step=0,n=0
  for(let i=30;i<pitch.length;i++){
    const w=pitch.slice(i-30,i+1),h=hip.slice(i-30,i+1)
    if(w.some(Number.isNaN))continue
    swing=Math.max(swing,Math.max(...w)-Math.min(...w));legs=Math.max(legs,Math.max(...h)-Math.min(...h))
    step+=Math.abs(pitch[i]-pitch[i-12]);n++
  }
  assert.ok(load[1]-load[0]>.5&&n>200,'the run has rolls in it')
  assert.ok(legs>.03,`the hips ride ${legs.toFixed(3)} m up and down on the legs`)
  assert.ok(swing<3.5,`the trunk nods ${swing.toFixed(1)} degrees inside half a second`)
  assert.ok(step/n<1,`the trunk moves ${(step/n).toFixed(2)} degrees in a fifth of a second`)
  // The hop off a lip: the whole figure goes up 4 cm; the back does not snap upright.
  let jumped=false,last=null,snap=0,head=0,airs=0
  ride({course:[4,2,{jumps:140},'park'],until:4.2,from:2.8,input(u,r){if(!jumped&&r.time>3){u.jump=true;jumped=true}},each(m,r){
    if(last){snap=Math.max(snap,Math.abs(m.pitch-last.pitch));head=Math.max(head,Math.abs(m.head-last.head))}
    if(!r.contact)airs++
    last=m
  }})
  assert.ok(airs>10,'it jumped')
  assert.ok(snap<3&&head<.1,`at the take-off the trunk turned ${snap.toFixed(1)} degrees and the head moved ${head.toFixed(3)} m in a frame`)
})

test('the body crosses the skis with the weight, not in a snap with the edges',()=>{
  let last=null,side=0,up=0,flat=0,minAnkle=99
  ride({hold:14,until:11,from:5.2,input:keys,each(m,r,a){
    const now={x:a.hips.x,y:a.hips.y}
    if(last){side=Math.max(side,Math.abs(now.x-last.x)*60);up=Math.max(up,Math.abs(now.y-last.y)*60)}
    last=now
    minAnkle=Math.min(minAnkle,...m.flex)
    // As the skis go flat the hips are still on the old side: the knees lead the change.
    if(Math.abs(r.edge)<.08&&Math.abs(r.lean)>.3){flat++;assert.ok(m.inside*Math.sign(r.lean)>.12,`hips ${m.inside} with the skis flat`)}
  }})
  assert.ok(flat>3)
  // physics.js flips the edges in a tenth of a second on a key; the hips take three times as long.
  assert.ok(side<3.6&&up<1.9,`hips ${side.toFixed(2)} m/s across, ${up.toFixed(2)} m/s up`)
  assert.ok(minAnkle>11,`ankle ${minAnkle.toFixed(1)}`)
})

test('the pole plant is one smooth swing: off the snow, a touch, and away',()=>{
  // `sent` poses from what another rider is sent (race-protocol.js has no edgeRate).
  for(const sent of [false,true]){
    let last=null,jump=0,high=0,wide=0,touches=[],on=[0,0],drag=0
    ride({hold:14,until:11,from:5,input:keys,seen:r=>sent?{...r,edgeRate:0}:r,each(m,r){
      for(const k of [0,1]){
        const ahead=m.tipAhead[k],y=m.tip[k].y
        if(last)jump=Math.max(jump,m.tip[k].distanceTo(last.tip[k]))
        // Coming forward it is in the air; only the end of the swing puts it in the snow.
        if(ahead>-.2&&ahead<.2&&y<.005)drag++
        if(ahead>-.2){high=Math.max(high,m.hand[k].y);wide=Math.max(wide,Math.abs(m.tip[k].x-m.ankle[k].x))}
        if(y<.005&&ahead>.25)on[k]++
        else if(on[k]){touches.push(on[k]/60);on[k]=0}
      }
      last=m
    }})
    assert.ok(touches.length>=4,`${touches.length} plants${sent?' on another rider':''}`)
    assert.ok(Math.min(...touches)>=.03&&Math.max(...touches)<.2,`the basket is on the snow for ${touches.map(t=>t.toFixed(2))} s`)
    assert.ok(jump<.33,`a pole tip moved ${jump.toFixed(2)} m in one frame`)
    assert.ok(drag===0,`the basket dragged through ${drag} frames of its swing`)
    assert.ok(high<1.13,`the planting hand came up to ${high.toFixed(2)} m`)
    assert.ok(wide<1.05,`the basket swung ${wide.toFixed(2)} m out from its boot`)
  }
})

test('nothing stays twisted: after one turn, round a bend, and on a stalled clock',()=>{
  // One turn onto a straight line, no help with the steering.
  let after=9,turned=0
  ride({hold:12,until:4.9,from:3,assist:false,input(u,r){u.steer=r.time>3&&r.time<3.5?.6:0},each(m,r){
    if(r.time<3.8)turned=Math.max(turned,Math.abs(m.chest))
    if(r.time>4.6&&r.contact)after=Math.min(after,Math.abs(m.chest))
  }})
  assert.ok(turned>.25,'the chest held the old line through the turn')
  assert.ok(after<.03,`chest ${after.toFixed(3)} rad off the skis 1.2 s after the turn`)
  // Nothing touched: the trail bends and the chest goes with the skis.
  let off=0
  ride({hold:14,until:6,from:2.5,each(m,r){if(r.contact&&r.jump<.01)off=Math.max(off,Math.abs(m.chest))}})
  assert.ok(off<.09,`chest ${off.toFixed(3)} rad off the skis on a straight run`)
  // Another rider between two packets: the same moment posed again, and a clock that steps back.
  const c=makeCourse(0,1,{},'free'),r=spawn(c,false),u=still(),a=new Rider(null,false,defaultSkier,null)
  let worst=0,checked=0
  for(let i=0;r.time<9;i++){
    u.steer=Math.floor(r.time/1.3)%2?-.9:.9
    if(r.time>1.2)r.speed=14
    tick(r,c,u,step,true)
    if(i%2)continue
    a.pose(r.time,r,'ride')
    if(r.time<5||i%20)continue
    const before=measure(a,r).chest
    a.pose(r.time,r,'ride')
    worst=Math.max(worst,Math.abs(measure(a,r).chest-before))
    a.pose(r.time-.05,r,'ride')
    worst=Math.max(worst,Math.abs(measure(a,r).chest-before))
    a.pose(r.time,r,'ride')
    checked++
  }
  a.dispose()
  assert.ok(checked>15&&worst<.02,`the chest jumped ${worst.toFixed(3)} rad on a stalled clock`)
})

test('stood about: the menu figure and the held poses of a cut scene keep their shape',()=>{
  const idle={x:0,d:0,y:0,yaw:0,pitch:0,bank:0,speed:0,time:.64,contact:true,jump:0,edge:0,lean:0,skid:0,brake:0,tuck:0,wedge:0,land:0,down:0,wobble:0,bump:0,terrainLoad:0}
  const held=(o,mode='ride')=>{
    const a=new Rider(null,false,defaultSkier,null)
    for(let i=0;i<3;i++)a.pose(.64+i/60,mode==='ride'?{...idle,...o,time:.64+i/60}:null,mode)
    const m=measure(a);a.dispose();return m
  }
  // cutscene.js hold(): a crouch beside a child is a squat with the back up, at the child's eye level (framed at 1.2 m).
  const crouch=held({land:1,bump:1,terrainLoad:1,tuck:.1})
  assert.ok(crouch.pitch<28&&crouch.face.y>1.08&&crouch.face.y<1.3,`crouch: back ${crouch.pitch.toFixed(0)}, head ${crouch.face.y.toFixed(2)}`)
  assert.ok(crouch.hand[0].y>.4,'hands at the knees, not the boots')
  // Sat on the bench: forward over the knees, head up (framed at 1.05 m), the face not hidden by the fists.
  const sit=held({land:1,tuck:.85,brake:.4})
  assert.ok(sit.pitch>40&&sit.pitch<62&&sit.face.y>.82,`sit: back ${sit.pitch.toFixed(0)}, head ${sit.face.y.toFixed(2)}`)
  for(const h of sit.hand)assert.ok(h.y<sit.face.y-.05)
  const lean=held({tuck:.3})
  assert.ok(lean.pitch<28&&lean.face.y>1.4)
  // The menu and the gear screen: stood easy, knees soft, hands low with the poles trailing.
  for(const mode of ['menu','edit']){
    const m=held(null,mode)
    assert.ok(m.pitch<14&&m.bend[0]>28&&m.bend[0]<45&&m.seat>0&&m.seat<.094,`${mode}: back ${m.pitch.toFixed(0)}, knee ${m.bend[0].toFixed(0)}, hips ${m.seat.toFixed(3)} behind`)
    assert.ok(Math.max(...m.hand.map(h=>h.y))<1.03&&Math.max(...m.tipAhead)<-.1,`${mode}: hands ${m.hand.map(h=>h.y.toFixed(2))}, pole tips ${m.tipAhead.map(t=>t.toFixed(2))} ahead`)
  }
})

test('a carried pole keeps clear of the legs at a high edge',()=>{
  let near=9,deep=0
  ride({hold:22,until:9,from:3,input:(u,r)=>{u.steer=Math.floor(r.time/2)%2?-.8:.8},each(m,r){
    if(Math.abs(r.edge)<.85)return
    deep++
    for(const k of [0,1])for(const j of [0,1])near=Math.min(near,apart(m.grip[k],m.tip[k],m.ankle[j],m.knee[j]),apart(m.grip[k],m.tip[k],m.knee[j],m.hip[j]))
  }})
  assert.ok(deep>30&&near>.05,`a pole ${near.toFixed(3)} m from the middle of a leg`)
})
