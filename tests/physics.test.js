import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {spawn,step,still,tick,penalty,elapsedText} from '../src/physics.js'
import {settingsFor} from '../src/config.js'
import {levelOf} from '../src/identity.js'
import {openMountains} from '../src/open-firnhallow.js'
import {loading,looseness} from '../src/snow-flow.js'
import {ride} from '../src/audio-mix.js'

function complete(c,board=false,control=()=>{}){
  const r=spawn(c,board), u=still(),events=[]
  const onEvent=(name,value)=>events.push([name,value])
  for(let i=0;i<36000&&!r.ended;i++){
    control(u,r)
    tick(r,c,u,step,true,onEvent)
    assert.ok(Number.isFinite(r.y+r.speed+r.pitch+r.edge+r.jump+r.x+r.spin))
    assert.ok(r.jump>=0)
  }
  assert.ok(r.ended,c.name+' should finish')
  assert.equal(events.filter(e=>e[0]==='finish').length,1)
  assert.equal(r.index,c.gates.length)
  assert.equal(r.result,r.time+penalty*(r.index-r.passes))
  return {r,events}
}
for(let n=0;n<mountains.length;n++){
  test(mountains[n].name+' · both equipment types can complete all three pistes',()=>{
    for(let i=0;i<3;i++){
      const c=makeCourse(n,i)
      assert.ok(c.gates.length>=9)
      for(const board of [true,false]){
        const {r}=complete(c,board)
        // A green is gentle all the way (identity.js): no steeper than 15 percent anywhere.
        assert.ok(r.top>(levelOf(n,i).level==='green'?11:15))
      }
    }
  })
}
test('every park has working jumps, flight, landings and scoring',()=>{
  for(let n=0;n<6;n++)for(let i=0;i<3;i++){
    const c=makeCourse(n,i,{},'park')
    assert.equal(c.gates.length,0)
    const {r,events}=complete(c,true)
    assert.ok(r.maxAir>.48&&r.points>0&&events.some(e=>e[0]==='style'))
  }
})
test('brakes slow the rider, tuck increases speed, manual jump returns to snow',()=>{
  const c=makeCourse(0,0,{},'free')
  const {r:idle}=complete(c)
  const {r:tuck}=complete(c,false,u=>{u.tuck=true})
  assert.ok(tuck.time<idle.time)
  const {r:braked}=complete(c,true,(u,r)=>{u.brake=r.time>10&&r.time<19;u.jump=r.time>22&&r.time<22.15})
  assert.ok(braked.time>idle.time&&braked.maxAir>.5)
  assert.equal(braked.result,braked.time)
})
test('project settings are bounded and deterministic',()=>{
  const m=mountains[0]
  assert.deepEqual(settingsFor(m,{trees:13,pitch:201,bends:'55',gates:75,powder:63,note:''}),{trees:100,pitch:100,bends:100,gates:75,powder:63,jumps:100,moguls:100})
  const a=makeCourse(3,1),b=makeCourse(3,1,{pitch:110})
  assert.notEqual(a.drop,b.drop)
  assert.equal(a.center(678),b.center(678))
  assert.equal(elapsedText(59.999),'1:00.00')
})
test('jump-free low slope and a steep expert line are both traversable',()=>{
  for(const patch of [{bends:135,pitch:80,powder:75,jumps:0},{bends:135,pitch:125,powder:0,jumps:150}]){
    complete(makeCourse(3,0,patch))
    complete(makeCourse(4,2,patch,'park'),true)
  }
})
test('mogul fields vary in height and can be cleared on skis or a snowboard',()=>{
  for(let n=0;n<6;n++)for(let i=0;i<3;i++){
    const c=makeCourse(n,i,{},'bumps')
    const m=c.moguls
    assert.ok(m.bands.length>=4)
    const row=m.bands[0].start+24
    const heights=Array.from({length:80},(_,i)=>m.bump(i*.19-7.6,row,c.half(row)))
    assert.ok(Math.max(...heights)-Math.min(...heights)>.111)
    assert.ok(m.bump(c.half(row),row,c.half(row))===0)
    const {r,events}=complete(c,!!((n+i)%2))
    assert.equal(r.fields,m.bands.length)
    assert.equal(events.filter(e=>e[0]==='field').length,r.fields)
  }
})
test('bare rock on an open mountain drags, holds less, scrapes and throws no snow',()=>{
  const c=openMountains.find(m=>m.name==='Firnhallow').openCourse(),face=(rocky,x=337.9,d=1560)=>{
    const r=spawn(c),bare=c.surface(x,d,{});Object.assign(r,{x,d,yaw:0,speed:7,time:5});c.follow(r);r.y=r.ground=c.heightAt(x,d);r.vy=0
    // The same face with its rock out of reach: off the open mountain nothing is stone.
    const at=rocky?c:Object.create(c,{open:{value:false},follow:{value:null}});let most=0
    for(let i=0;i<30;i++){tick(r,at,still(),step,false);most=Math.max(most,r.rock)}
    return {r,most,bare}
  }
  const stone=face(true),snow=face(false),{r}=stone
  assert.ok(stone.most>.6&&snow.most===0,'rock '+stone.most)
  assert.ok(r.speed<snow.r.speed-.3,`${r.speed} against ${snow.r.speed}`)
  assert.ok(r.snow.grip<snow.r.snow.grip-.2&&r.sink<snow.r.sink*.6)
  const spray=r=>loading({...r,loose:looseness(r,c)}).grains
  assert.ok(spray(r)<spray(snow.r)*.4);assert.ok(ride(r).scrape[0]>ride(snow.r).scrape[0]*2)
  // The ground tiles ask surface() too: it goes on answering for snow alone.
  assert.deepEqual(c.surface(337.9,1560,{}),stone.bare)
})
