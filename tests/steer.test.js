import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {routeCount} from '../src/config.js'
import {spawn,tick,step,still} from '../src/physics.js'
import {classic} from '../src/goals.js'
import {encodeState,validPose} from '../src/race-protocol.js'
const {abs,atan2,sin,max}=Math

// A straight, even slope: the fall line is the d axis and the middle is x=0,
// so anything that turns a rider towards it is an aid, not the terrain.
function plane(grade=.3,half=15){
  const base=makeCourse(0,0,{},'free')
  return {...base,center:()=>0,direction:()=>0,half:()=>half,heightAt:(x,d)=>-grade*d,grade,
    surface:null,pack:null,wind:null,moguls:null,trees:[],trap:null,kicker:null,gates:[],length:5000}
}
// Rolling at `speed`, `x` across, heading `yaw`.
function rider(c,{x=0,d=100,yaw=0,speed=12}={}){
  const r=spawn(c,false)
  Object.assign(r,{x,d,yaw,speed,time:5})
  r.y=r.ground=c.heightAt(x,d);r.vy=(c.heightAt(x,d+1)-r.y)*speed*Math.cos(yaw)
  return r
}
const ride=(r,c,u,seconds,assist,o)=>{for(let i=0;i<seconds*120&&!r.ended;i++)tick(r,c,u,step,assist,()=>{},o)}

test('steering by hand: let go and nothing turns you towards the middle',()=>{
  const c=plane()
  // Well inside the old edge wall, running straight down the fall line.
  for(const x of [-11,-6,6,11]){
    const hand=rider(c,{x}),old=rider(c,{x}),help=rider(c,{x})
    ride(hand,c,still(),3,false)
    ride(old,c,still(),3,false,classic)
    ride(help,c,still(),3,true)
    assert.ok(abs(hand.yaw)<1e-6,'the heading is kept: '+hand.yaw)
    assert.ok(abs(hand.x-x)<.01,'no drift to the middle: '+(hand.x-x))
    // The 2.8 unassisted steering pulled off the edge; the assist still eases in.
    assert.ok(abs(help.x)<=abs(x)+1e-6)
  }
  // The 2.8 unassisted steering (still the medal pilot's) pulled off the edge.
  const old=rider(c,{x:13.5}),hand=rider(c,{x:13.5})
  ride(old,c,still(),3,false,classic)
  ride(hand,c,still(),3,false)
  assert.ok(old.x<12.5&&abs(hand.x-13.5)<.01,old.x+' '+hand.x)
  // Set off across the hill and let go: the line is held, out towards the edge.
  const r=rider(c,{x:4,yaw:.35})
  ride(r,c,still(),2,false)
  assert.ok(r.yaw>.25,'still heading out: '+r.yaw)
  assert.ok(r.x>4+.25*2*12*.8,'and still travelling out: '+r.x)
})

test('steering by hand: the stick turns, and holding it keeps turning',()=>{
  const c=plane(),r=rider(c),u={...still(),steer:.5}
  ride(r,c,u,.6,false)
  const part=r.yaw
  ride(r,c,u,.6,false)
  assert.ok(part>.1&&r.yaw>part+.1,'the turn keeps coming round: '+part+' then '+r.yaw)
  // Partial stick turns slower than full lock: not an on-off switch.
  const full=rider(c)
  ride(full,c,{...still(),steer:1},.6,false)
  assert.ok(full.yaw>part*1.3,full.yaw+' against '+part)
})

test('a rider can turn across the hill and stop, and push off again',()=>{
  for(const board of [false,true]){
    const c=plane(.3,30),r=rider(c,{speed:9})
    r.board=board
    let most=0
    const u={...still(),steer:1}
    // Hold the turn round until it runs up into the hill, then let go.
    for(let i=0;i<120*8&&r.speed>.2;i++){tick(r,c,u,step,false);most=max(most,abs(r.yaw))}
    u.steer=0
    for(let i=0;i<120*2;i++)tick(r,c,u,step,false)
    assert.ok(most>1.3,'across the hill: '+most)
    assert.ok(r.speed<.3,'stopped: '+r.speed)
    assert.ok(abs(r.x)<30+3.45,'before the edge: '+r.x)
    assert.ok(!r.ended&&!(r.down>0))
    // Nothing pushes a stopped rider who does not ask.
    const at=r.d
    ride(r,c,u,2,false)
    assert.ok(r.speed<.3&&r.d-at<.6,'stays put')
    // Tuck held: poles (skis) or the back foot (board), then gravity once pointed down.
    u.tuck=true
    ride(r,c,u,1.5,false)
    assert.ok(r.speed>1.5,'pushed off: '+r.speed)
    if(!board)assert.ok(r.pumping>.2,'the poles are working')
  }
})

test('a rider who turned back uphill never runs the course backwards',()=>{
  const c=plane(.3,40),r=rider(c,{speed:14})
  let last=r.d
  for(let i=0;i<120*10;i++){
    tick(r,c,{...still(),steer:i<600?1:-1},step,false)
    assert.ok(r.d>=last-1e-9,'d went back at '+i);last=r.d
    assert.ok(abs(r.yaw)<=1.5+1e-9)
  }
})

test('steering assist on: the lane is held as before',()=>{
  const c=plane()
  const r=rider(c,{speed:12}),u={...still(),steer:.6}
  ride(r,c,u,.7,true)
  u.steer=0
  ride(r,c,u,1.5,true)
  const lane=r.x
  ride(r,c,u,4,true)
  assert.ok(lane>1,'moved over: '+lane)
  assert.ok(abs(r.x-lane)<1.2&&abs(r.yaw)<.05,'held near '+lane+': '+r.x+' heading '+r.yaw)
  // And the edge still eases a rider back in.
  const e=rider(c,{x:13.5})
  ride(e,c,still(),3,true)
  assert.ok(e.x<13)
})

test('gentle falls: the bank and ice decide on the setting, not on the assist',()=>{
  const c=plane(.35,12)
  const into=(assist,o)=>{
    const r=rider(c,{x:14.6,yaw:.5,speed:22}),events=[]
    for(let i=0;i<120*2;i++)tick(r,c,still(),step,assist,e=>events.push(e),o)
    return {r,events}
  }
  assert.equal(into(false,{gentle:false}).r.falls,1)
  assert.equal(into(false,{gentle:true}).r.falls,0)
  assert.equal(into(true,{gentle:false}).r.falls,1)
  assert.ok(into(false,{gentle:true}).events.includes('bank'))
  // Old callers without the options keep their old rule: falls only with the assist off.
  assert.equal(into(false).r.falls,1)
  assert.equal(into(true).r.falls,0)
})

test('at the side bound a rider sliding along it is not thrown about',()=>{
  const c=plane(.3,12),bound=12+3.45
  // Sliding along it at a shallow angle: held there, not bounced.
  const along=rider(c,{x:bound-.05,yaw:.05,speed:15})
  ride(along,c,still(),1,false)
  assert.equal(along.collision,0)
  assert.ok(abs(along.x)<=bound+1e-9&&along.speed>14)
  // Running into it by hand: deep snow slows the rider and turns them along the edge, with no bounce back.
  const into=rider(c,{x:bound-.3,yaw:.6,speed:12})
  ride(into,c,still(),.2,false)
  assert.ok(into.collision>0&&into.yaw>0&&into.yaw<.6,'eased, not thrown: '+into.yaw)
  assert.ok(into.speed>8&&into.speed<12.5&&!(into.down>0),'dragged, not thumped: '+into.speed)
  ride(into,c,still(),2,false)
  assert.ok(abs(into.x)<=bound+1e-9&&abs(into.yaw)<.2&&!(into.down>0),'runs along the edge: '+into.yaw)
  // With the steering assist the bank still bounces the rider back onto the piste.
  const helped=rider(c,{x:bound-.3,yaw:.6,speed:12})
  ride(helped,c,still(),.2,true)
  assert.ok(helped.collision>0&&helped.yaw<0)
  // Already turned away from it: no bounce, no speed lost to it.
  const away=rider(c,{x:bound+.02,yaw:-.2,speed:12}),v=away.speed
  tick(away,c,still(),step,false)
  assert.equal(away.collision,0)
  assert.ok(away.speed>v-.2&&abs(away.yaw+.2)<.01)
})

// Turning by hand, aiming down the trail or at the next gate: every mode can
// still be finished by a rider who steers it themselves.
function byHand(c,r){
  const gate=c.gates[r.index]
  const x=c.lane?c.lane(r.d+14):gate?gate.x:c.center(r.d+20),ahead=gate&&!c.lane?max(3,gate.d-r.d):14
  return Math.max(-1,Math.min(1,(atan2(x-r.x,ahead)-r.yaw)*2.6))
}
test('steering by hand, every mode can be ridden to the bottom',()=>{
  for(const mode of ['race','slalom','downhill','cross','glade','bumps','park','free'])for(const n of [0,4,8]){
    const c=makeCourse(n,(n+mode.length)%routeCount,{},mode),r=spawn(c,n===4),u=still()
    // Down after a fall (crash.js), the rider holds a control to get up and
    // walk to the skis, and once up pushes off with Tuck if the slope will not.
    for(let i=0;i<60000&&!r.ended;i++){u.steer=r.crash?1:byHand(c,r);u.tuck=!r.crash&&r.falls>0&&r.speed<3;tick(r,c,u,step,false)}
    assert.ok(r.ended,mountains[n].name+' '+mode+' at '+Math.round(r.d)+' of '+c.length)
    assert.ok(Number.isFinite(r.x+r.d+r.yaw+r.speed))
  }
})

function store(settings){
  const s=settings===undefined?{}:{'aw2.settings':JSON.stringify(settings)}
  globalThis.localStorage={getItem:k=>s[k]??null,setItem(k,v){s[k]=v},removeItem(k){delete s[k]}}
  globalThis.matchMedia??=()=>({matches:false})
  return s
}
test('new players steer by hand, with gentle falls and boarding help',async()=>{
  const {loadPrefs}=await import('../src/save.js')
  const s=store()
  const p=loadPrefs()
  assert.equal(p.assist,false)
  assert.equal(p.gentle,true)
  assert.equal(p.boardhelp,true)
  assert.equal(p.quickup,false)
  assert.ok(!p.told,'nothing to tell a new player')
  assert.equal(s['aw2.settings'],undefined,'nothing written until they save')
  assert.equal(JSON.parse(JSON.stringify(p)).v29,true)
})
test('a player from before is moved to manual steering once, and nothing else changes',async()=>{
  const {loadPrefs}=await import('../src/save.js')
  const before={quality:'ultra',camera:'eyes',sound:false,assist:true,ghost:false,lefty:true,skis:true,scenes:false,rung:3}
  const s=store(before)
  const p=loadPrefs()
  assert.equal(p.assist,false)
  assert.ok(p.told,'told once')
  // Falls and boarding stay as the assist had them.
  assert.equal(p.gentle,true)
  assert.equal(p.boardhelp,true)
  assert.deepEqual([p.quality,p.camera,p.sound,p.ghost,p.lefty,p.skis,p.scenes,p.rung],['ultra','eyes',false,false,true,true,false,3])
  const saved=JSON.parse(s['aw2.settings'])
  assert.deepEqual(saved,{...before,assist:false,gentle:true,boardhelp:true,v29:true})
  assert.ok(!('told' in saved))
  // Second load: no notice, and a player who turns the assist back on keeps it.
  assert.ok(!loadPrefs().told)
  s['aw2.settings']=JSON.stringify({...saved,assist:true})
  const again=loadPrefs()
  assert.equal(again.assist,true)
  assert.ok(!again.told)
  // One who had the assist off already had falls and strict boarding: kept.
  store({assist:false,sound:true})
  const strict=loadPrefs()
  assert.deepEqual([strict.assist,strict.gentle,strict.boardhelp,!!strict.told],[false,false,false,true])
})

test('a rider turned across the hill is still a packet the room service accepts',()=>{
  const r={time:1,x:0,d:10,y:0,yaw:1.49,speed:2,index:0,passes:0}
  assert.ok(validPose(encodeState(r),1000))
  assert.ok(validPose(encodeState({...r,yaw:-1.49}),1000))
})
