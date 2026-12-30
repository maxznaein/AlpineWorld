import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Tracks} from '../src/powder.js'
import {SnowFan} from '../src/snow-fan.js'
import {SnowFlow} from '../src/snow-flow.js'
import {drawnGround} from '../src/homestead.js'
import {makeCourse} from '../src/trails.js'
import {spawn} from '../src/physics.js'
import {begin} from '../src/crash.js'
import {chase} from '../src/camera.js'

const c=makeCourse(0,1,{},'free')
const state=(patch={})=>{const r={...spawn(c),d:120,speed:15,edge:.8,lean:.8,press:.6,carve:.7,contact:true,length:0,time:0,...patch};r.x=c.center(r.d);r.y=c.heightAt(r.x,r.d);return r}
const go=(r,f,metres,hz=60)=>{for(let i=0;i<metres/r.speed*hz;i++){r.d+=r.speed/hz;r.length+=r.speed/hz;r.time+=1/hz;r.x=c.center(r.d);r.y=c.heightAt(r.x,r.d);f(r)}}

test('a groove lies on the drawn snow, starts and ends in nothing, and is shallow on ice',()=>{
  const tracks=new Tracks(new T.Group(),c),ground=drawnGround(c),size=14
  const rows=()=>{const d=tracks.fresh.data,out=[];for(let i=0;i<d.length;i+=size)if(d[i+2])out.push(d.slice(i,i+size));return out}
  const r=state();go(r,q=>tracks.update(q),12)
  let all=rows()
  assert.ok(all.length>200)
  for(const p of all)assert.ok(Math.abs(p[1]-ground(p[0],p[2])-.012)<1e-3,'on the snow that is drawn')
  assert.ok(all.slice(0,4).every(p=>p[5]===0),'it runs in')
  const deep=Math.max(...all.map(p=>p[5]))
  assert.ok(deep>.01)
  tracks.update({...r,contact:false})
  const end=Math.min(...rows().map(p=>p[2]))
  assert.ok(rows().filter(p=>p[2]<end+.05).every(p=>p[5]===0),'and runs out where the skis leave the snow')
  // On hard ice an edge scratches; on more than that it leaves nothing.
  const icy=new Tracks(new T.Group(),c),q=state({ice:.55});go(q,s=>icy.update(s),6)
  let most=0;for(let i=5;i<icy.fresh.data.length;i+=size)most=Math.max(most,icy.fresh.data[i])
  assert.ok(most>0&&most<deep*.65)
  icy.update({...q,ice:.9});assert.ok(!icy.last)
})
test('a body sliding on the snow leaves one band, and none while it is thrown',()=>{
  const laid=phase=>{
    const t=new Tracks(new T.Group(),c),r=state({speed:8});begin(r,1);Object.assign(r.crash,{phase,kind:'tumble'})
    go(r,q=>t.update(q),8)
    const d=t.fresh.data,wide=[];for(let i=0;i<d.length;i+=14)if(d[i+5]>0)wide.push(d[i+4])
    return wide
  }
  assert.equal(laid('fall').length,0)
  const slid=laid('slide')
  assert.ok(slid.length>50&&slid.every(w=>w>.1&&w<.65),`${slid.length} ${slid[0]}`)
})
test('only the stretches that were written go to the graphics card, and standing still lets the track be',()=>{
  const tracks=new Tracks(new T.Group(),c),r=state()
  go(r,q=>tracks.update(q),8)
  tracks.fresh.buffer.clearUpdateRanges()
  go(r,q=>tracks.update(q),.2)
  const sent=tracks.fresh.buffer.updateRanges.reduce((n,u)=>n+u.count,0)
  assert.ok(sent>0&&sent<tracks.fresh.data.length*.05)
  r.speed=.1;tracks.update(r)
  const drawn=tracks.fresh.data.slice()
  for(let i=0;i<60;i++){r.yaw+=.02;tracks.update(r)}
  assert.deepEqual(tracks.fresh.data,drawn)
})
test('a fan is thick in soft snow, thin on ice, and gone a moment after the edge lets go',()=>{
  const lighting={focal:{value:800},sunK:{value:1},lit:{value:new T.Color()},dim:{value:new T.Color()}}
  const thrown=patch=>{
    const fan=new SnowFan(new T.Group(),lighting),flow=new SnowFlow(c,{surface:()=>0});flow.fan=fan
    const r=state({speed:20,...patch});r.loose=patch.loose
    for(let i=0;i<40;i++){r.d+=20/60;flow.advance(r,1/60,true)}
    fan.draw(flow.clock,{x:0,z:0},1600,900)
    const data=fan.table.image.data;let much=0
    for(let i=7;i<data.length;i+=24)much+=data[i]
    return {fan,flow,r,much,rows:fan.geom.instanceCount}
  }
  const soft=thrown({loose:.9,soft:.8}),ice=thrown({loose:.05,ice:.55})
  assert.ok(soft.fan.mesh.visible&&soft.rows>20&&soft.much>2.5*ice.much&&ice.much>0,`${soft.much} against ${ice.much}`)
  const {fan,flow,r}=soft
  for(let i=0;i<120;i++){r.edge=r.carve=r.press=0;r.contact=false;flow.advance(r,1/60,true)}
  fan.draw(flow.clock,{x:0,z:0},1600,900)
  assert.ok(!fan.mesh.visible&&fan.geom.instanceCount===0)
  fan.clear();assert.ok(fan.table.image.data.every(v=>v===0))
})
test('the camera falls back as the rider speeds up, comes close as they brake, and stays put when calm',()=>{
  const film=(calm,change)=>{
    const s={cameraMode:'follow',calm,anim:1,followAngle:0,followPitch:0,extraY:0},r=state({speed:12,edge:0,carve:0,turn:0,jump:0,ground:0}),dt=1/60
    let far=0
    const back=()=>Math.hypot(s.shot.x-r.x,s.shot.z+r.d)
    go(r,q=>{q.ground=q.y;q.yaw=c.direction(q.d);chase(s,q,c,1.6,dt)},20)
    const before=back()
    for(let i=0;i<30;i++){r.speed=Math.max(2,r.speed+change*dt);go(r,q=>{q.ground=q.y;q.yaw=c.direction(q.d);chase(s,q,c,1.6,dt)},r.speed/60)}
    // Speed itself takes the camera a little back as well (k): leave that out.
    return back()-before-.48*(Math.min(1,r.speed/32)-12/32)/(1.6/.91>1?1:1)
  }
  assert.ok(film(false,9)>.1,'left behind')
  assert.ok(film(false,-14)<-.1,'caught up')
  assert.ok(Math.abs(film(true,9))<.06&&Math.abs(film(true,-14))<.06,'calm')
})
