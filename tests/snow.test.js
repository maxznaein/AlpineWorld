import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {makeWind,shelter,driftThreshold} from '../src/wind.js'
import {spawn,step,still,tick,grabName} from '../src/physics.js'

test('wind is deterministic, bounded, moves as a front and is sheltered in the forest',()=>{
  for(const m of mountains){
    const a=makeWind(m,m.seed),b=makeWind(m,m.seed)
    let calm=0,gusty=0
    for(let t=0;t<240;t+=.7){
      const p=a.sample(t,12,-340,1,{}),q=b.sample(t,12,-340,1,{})
      assert.deepEqual(p,q)
      assert.ok(p.gust>=0&&p.gust<=1&&p.speed>=0&&p.speed<a.mean+a.amp+.01)
      assert.ok(Math.abs(Math.hypot(p.x,p.z)-1)<1e-9)
      calm+=p.gust<.2;gusty+=p.gust>.7
      const lee=a.sample(t,12,-340,0,{})
      assert.ok(Math.abs(lee.speed-p.speed*shelter)<1e-9)
    }
    assert.ok(calm>8&&gusty>8,m.name+' needs both lulls and gusts')
    // The same gust reaches a point downwind later, at the front's speed.
    const here=a.gust(30,0,0),there=a.gust(30+25/a.travel,25*a.dx,25*a.dz)
    assert.ok(Math.abs(here-there)<1e-9)
  }
  assert.ok(driftThreshold>4&&driftThreshold<9)
})
test('the exposed top of every piste gives way to sheltered forest',()=>{
  for(let n=0;n<mountains.length;n++)for(let r=0;r<4;r++){
    const c=makeCourse(n,r)
    assert.equal(c.exposure(0),1)
    let last=1
    for(let d=0;d<=c.length;d+=20){
      const e=c.exposure(d)
      assert.ok(e>=0&&e<=last+1e-12)
      last=e
    }
  }
  assert.ok(makeCourse(3,0).exposure(400)<.01,'Asahi is forested almost to the top')
  assert.ok(makeCourse(8,0).exposure(900)>.3,'Cóndor is above the tree line most of the way')
})
test('snow conditions are bounded, stay off the start and finish, and suit the mountain',()=>{
  const share=(c,key)=>{
    let hit=0,all=0
    const o={}
    for(let d=0;d<c.length;d+=3)for(let k=-1;k<=1;k+=.2){
      const s=c.surface(c.center(d)+k*c.half(d)*.92,d,o)
      for(const v of [s.ice,s.soft,s.crust])assert.ok(v>=0&&v<=1)
      assert.ok(s.grip>.55&&s.grip<=1&&s.glide>.55&&s.glide<1.8)
      if(d<46||d>c.length-22)assert.equal(s.ice,0)
      hit+=s[key]>.5;all++
    }
    return hit/all
  }
  assert.ok(share(makeCourse(1,2,{},'free'),'ice')>.02,'thin cold snow scrapes to ice')
  assert.equal(share(makeCourse(3,2,{},'free'),'ice'),0,'deep fresh snow hides it')
  assert.equal(share(makeCourse(1,3,{},'free'),'ice'),0,'an itinerary is never groomed to ice')
  assert.ok(share(makeCourse(7,1),'crust')>share(makeCourse(3,1),'crust'),'wind crust belongs on the exposed, windy mountain')
  assert.ok(share(makeCourse(3,1),'soft')>.1)
  assert.equal(share(makeCourse(1,2,{},'bumps'),'ice'),0)
})
// Ride straight, then hold a full turn, on a chosen kind of snow.
function carve(patch,board=false,assist=true,seconds=3){
  const base=makeCourse(0,0,{},'free')
  const c={...base,surface:(x,d,o={})=>Object.assign(o,{ice:0,soft:0,crust:0,grip:1,glide:1},patch)}
  const r=spawn(c,board),u=still()
  for(let i=0;i<120*14;i++)tick(r,c,u,step,true)
  r.speed=27
  let peak=0,slip=0,loss=r.speed
  u.steer=1
  for(let i=0;i<120*seconds;i++){
    tick(r,c,u,step,assist)
    peak=Math.max(peak,r.load);slip=Math.max(slip,r.slip)
  }
  return {r,peak,slip,loss:loss-r.speed}
}
test('an edge holds about two g on groomed snow and far less on ice',()=>{
  const groomed=carve({}),ice=carve({ice:1,grip:.6,glide:.6})
  assert.ok(groomed.peak>1.6&&groomed.peak<3.3,'groomed peak load '+groomed.peak)
  assert.ok(ice.peak<groomed.peak-.3,'ice '+ice.peak+' against '+groomed.peak)
  assert.ok(ice.slip>groomed.slip)
  assert.ok(ice.r.wobble>0||ice.r.washTime>0||ice.slip>.5)
  const board=carve({},true)
  assert.ok(board.peak<=groomed.peak+.05,'one board edge holds no more than two ski edges')
})
test('ice is fast in a straight line and soft snow is slow',()=>{
  const run=patch=>{
    const base=makeCourse(4,1,{},'free')
    const c={...base,surface:(x,d,o={})=>Object.assign(o,{ice:0,soft:0,crust:0,grip:1,glide:1},patch)}
    const r=spawn(c,false),u=still()
    for(let i=0;i<120*20;i++)tick(r,c,u,step,true)
    return r.d
  }
  const groomed=run({}),ice=run({ice:1,grip:.6,glide:.6}),soft=run({soft:1,grip:.9,glide:1.75})
  assert.ok(ice>groomed&&groomed>soft)
})
test('a headwind costs speed and a tailwind gives it back',()=>{
  const run=push=>{
    const base=makeCourse(0,1,{},'free')
    const c={...base,exposure:()=>1,wind:{sample:(t,x,z,e,o={})=>Object.assign(o,{x:0,z:push,gust:1,speed:12})}}
    const r=spawn(c,false),u=still()
    for(let i=0;i<120*25;i++)tick(r,c,u,step,true)
    return r.d
  }
  // The fall line runs toward negative z, so a wind blowing that way is behind.
  assert.ok(run(-1)>run(0)&&run(0)>run(1))
})
test('only an unassisted rider who forces a turn on ice goes down, and gets back up',()=>{
  const ice={ice:1,grip:.6,glide:.6}
  assert.equal(carve(ice,false,true,4).r.falls,0)
  const {r}=carve(ice,false,false,4)
  assert.ok(r.falls>=1,'forcing full lock on ice at speed should end on the hip')
  const base=makeCourse(0,0,{},'free'),u=still()
  for(let i=0;i<120*4;i++)tick(r,base,u,step,true)
  assert.equal(r.down,0)
  assert.ok(r.speed>3,'the rider pushes off again')
})
test('a grab is held with the tuck in the air, scored in the park and must be released',()=>{
  const c=makeCourse(2,1,{},'park')
  const ride=hold=>{
    const r=spawn(c,true),u=still(),styles=[]
    for(let i=0;i<40000&&!r.ended;i++){
      u.tuck=hold(r)
      tick(r,c,u,step,true,(name,v)=>{if(name==='style')styles.push(v)})
    }
    return {r,styles}
  }
  const plain=ride(()=>false)
  const held=ride(r=>!r.contact&&r.air>.12&&r.air<.75)
  const late=ride(r=>!r.contact)
  assert.ok(held.r.grabs>=1&&held.styles.some(s=>s.grab==='Indy'))
  assert.ok(held.r.points>plain.r.points)
  assert.ok(late.styles.some(s=>!s.clean&&s.late)&&late.r.falls>=1)
  assert.equal(grabName(false,2),'Japan')
  // The controls drop the tuck while the brake is held, so the brake
  // alone has to reach the tail in the air.
  const tail={r:spawn(c,true),styles:[]},u=still()
  for(let i=0;i<40000&&!tail.r.ended;i++){
    u.brake=!tail.r.contact&&tail.r.air>.12&&tail.r.air<.75
    tick(tail.r,c,u,step,true,(name,v)=>{if(name==='style')tail.styles.push(v)})
  }
  assert.ok(tail.styles.some(s=>s.grab==='Tail grab'))
})
