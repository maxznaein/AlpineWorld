import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {makeCourse} from '../src/trails.js'
import {step,spawn,still,tick} from '../src/physics.js'

const flat=()=>({...makeCourse(0,0,{},'free'),heightAt:()=>0,center:()=>0,half:()=>50,trees:[],rolls:[]})
function hop({brakeAt=Infinity,tuckAt=Infinity,steerFor=0,taps=[],height=0,mode='free',manual=false}={}){
  const c={...flat(),mode},r=spawn(c),u=still(),events=[]
  r.speed=12
  if(height){r.contact=false;r.y=height;r.jump=height;r.air=step;r.airAt=0;r.peak=height;r.hopped=true}
  const pressed=new Set()
  for(let i=0;i<720;i++){
    const a=r.contact?-1:r.air
    u.brake=a>=brakeAt
    u.tuck=a>=tuckAt
    u.steer=a>=0&&a<steerFor?1:0
    u.jump=!i&&!height||taps.some(t=>a>=t&&!pressed.has(t)&&(pressed.add(t),true))
    tick(r,c,u,step,true,(e,v)=>{if(e==='style')events.push(v)}, {trickassist:!manual})
    if(events.length)return {style:events[0],r}
  }
  throw new Error('no landing')
}
test('Space then S in the air does one clean backflip without scoring',()=>{
  const {style,r}=hop({brakeAt:.07})
  assert.equal(style.axis,'back')
  assert.equal(style.flips,1)
  assert.equal(style.landing,'clean')
  assert.equal(r.falls,0)
  assert.equal(r.points,0)
})
test('holding a modifier at takeoff boosts the hop; without one there is no inversion',()=>{
  const straight=hop().style,front=hop({tuckAt:-1}).style
  assert.equal(straight.flips,0)
  assert.equal(front.axis,'front')
  assert.equal(front.flips,1)
  assert.equal(front.landing,'clean')
  assert.ok(front.air>straight.air+.4)
})
test('a true double and triple use separate jump presses and enough air',()=>{
  const two=hop({brakeAt:-1,taps:[.2]}).style
  assert.equal(two.flips,2)
  assert.equal(two.landing,'clean')
  const three=hop({height:21,brakeAt:.04,taps:[.23,.55]}).style
  assert.equal(three.flips,3)
  assert.match(three.name,/Triple Backflip/)
  assert.equal(three.landing,'clean')
})
test('late inversions can put a skier down but poorly aligned plain spins cannot',()=>{
  const crashed=hop({brakeAt:.32,manual:true})
  assert.equal(crashed.style.landing,'fall')
  assert.equal(crashed.r.falls,1)
  const spin=hop({steerFor:9,manual:true})
  assert.equal(spin.style.axis,'flat')
  assert.notEqual(spin.style.landing,'fall')
  assert.equal(spin.r.falls,0)
})
test('race hop and spin inputs still have no inversion or higher pop',()=>{
  const a=hop({mode:'race'}).style,b=hop({mode:'race',brakeAt:-1,steerFor:.3}).style
  assert.equal(b.axis,'flat')
  assert.equal(b.flips,0)
  assert.equal(b.air,a.air)
})
test('tuck and steer can land a cork 720 when the terrain gives enough air',()=>{
  const {style}=hop({height:25,tuckAt:.06,steerFor:1.79})
  assert.equal(style.axis,'cork')
  assert.equal(style.degrees,720)
  assert.equal(style.flips,1)
  assert.equal(style.landing,'clean')
})
// Recorded from the unmodified uploaded source. Includes the trace used
// for ghosts, style events, scoring, falls, race gates and finish time.
// (Recorded again on 30 December: skiers stop harder since the hockey stop. The
// trace is 1 cm shorter at the dab of brake; times, points and falls are the same.
// And again that day: ice lies in ragged sheets. The park run is .008 s longer; points and falls are the same.)
for(const [mode,expected] of [
  ['park','4b1fa0ba2d8714823b4524de59322b2da61ba725b06f14c44daecc289b82de10'],
  ['race','53ae9a473ed454323742ab63a92da802cdd1daf0f58deb1503bc10d3dca4bf65']
])test(mode+' replay matches the original exactly',()=>{
  const c=makeCourse(0,1,{},mode),r=spawn(c),u=still(),out=[]
  let pop=false
  for(let i=0;i<35000&&!r.ended;i++){
    const before=(c.kicker?.d??500)-r.d
    u.brake=before<=2.2&&before>-.4
    u.tuck=before>3&&before<100
    u.steer=!r.contact&&before<3&&before>-90&&r.air<.7?1:0
    u.jump=!pop&&!r.contact&&before<0&&r.air>=.32
    pop||=u.jump
    tick(r,c,u,step,true,(n,p)=>{if(n==='style')out.push(p)})
  }
  assert.ok(r.ended)
  const replay={trace:r.trace,result:r.result,passes:r.passes,points:r.points,falls:r.falls,out}
  assert.equal(createHash('sha256').update(JSON.stringify(replay)).digest('hex'),expected)
})

test('a roll in the middle of a turn never starts a spin; a hop with the stick over does',()=>{
  const air=hopped=>{
    const c=flat(),r=spawn(c),u={...still(),steer:1}
    Object.assign(r,{speed:12,contact:false,y:1.2,jump:1.2,air:step,airAt:0,peak:1.2,hopped})
    let most=0
    for(let i=0;i<120&&!r.contact;i++){tick(r,c,u,step,false,()=>{},{trickassist:false});most=Math.max(most,Math.abs(r.spin))}
    return most
  }
  assert.equal(air(false),0)
  assert.ok(air(true)>.5)
})

test('by hand, letting go lands one flip, and braking over a natural roll is not a trick',()=>{
  const air=(hopped,hold)=>{
    const c=flat(),r=spawn(c),u=still(),out=[]
    Object.assign(r,{speed:12})
    if(!hopped)Object.assign(r,{contact:false,y:.5,jump:.5,air:step,airAt:0,peak:.5,hopped:false})
    for(let i=0;i<400&&!out.length;i++){
      u.jump=hopped&&!i
      u.brake=hopped?r.flip<hold:r.air>.1
      tick(r,c,u,step,false,(e,v)=>{if(e==='style')out.push(v)},{trickassist:false})
    }
    return {flips:out[0].flips,axis:out[0].axis,falls:r.falls}
  }
  for(const hold of [1,3,5.2])assert.deepEqual(air(true,hold),{flips:1,axis:'back',falls:0},`let go at ${hold}`)
  assert.equal(air(false).falls,0)
  assert.equal(air(false).flips,0)
})
