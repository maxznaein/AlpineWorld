// The gondola's top section (gondola.js) and the groomed tow track of the
// drag lift (trails.js towTrack): real speeds, straight lines, clearance,
// and not one height changed where a rider can be.
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,reach} from '../src/trails.js'
import {gondolaLine,cabinAt,gondolaClear,speed,gauge,mouth,length,floor,clear,creep} from '../src/gondola.js'
import {dragLine} from '../src/chairlift.js'
const modes=['race','slalom','downhill','cross','glade','bumps','park','free']
const every=f=>{for(const mode of modes)for(let m=0;m<9;m++)for(let r=0;r<5;r++)f(makeCourse(m,r,{},mode),`${mode} ${m}/${r}`)}
const band=(c,x,d)=>Math.abs(x-c.center(d))-c.half(d)

test('a gondola cabin rides at the rope\'s own speed and eases in and out of the stations',()=>{
  every((c,at)=>{
    const line=gondolaLine(c),dt=.1,{from,to,time}=line.ride
    assert.ok(time>55&&time<75,`${at}: the ride takes ${time.toFixed(1)} s`)
    let prev=null,pv=null,top=0,jolt=0,push=0
    for(let t=from;t<=to+1e-9;t+=dt){
      const st=cabinAt(line,t),p=line.at(st.s,st.l),P=[p.x,st.y,p.d]
      push=Math.max(push,Math.abs(st.a))
      if(st.doors>.5)assert.ok(st.v<=creep+1e-9,`${at}: doors open at ${st.v} m/s`)
      if(prev){
        const v=P.map((x,i)=>(x-prev[i])/dt)
        top=Math.max(top,Math.hypot(...v))
        if(pv)jolt=Math.max(jolt,Math.hypot(...v.map((x,i)=>(x-pv[i])/dt)))
        pv=v
      }
      prev=P
    }
    assert.ok(top<=7,`${at}: ${top.toFixed(2)} m/s`)
    assert.ok(jolt<=8,`${at}: ${jolt.toFixed(2)} m/s² over a tenth of a second`)
    assert.ok(push<=1.6,`${at}: speeds up at ${push.toFixed(2)} m/s²`)
    // It starts by the doors on the mid station's platform and ends with them open at the top.
    const a=cabinAt(line,from),b=cabinAt(line,to)
    assert.equal(a.station,1);assert.equal(b.station,0)
    assert.ok(a.doors>.5&&b.doors>.9)
  })
})

test('the line runs straight, and the cabins clear the snow and the trees',()=>{
  every((c,at)=>{
    const line=gondolaLine(c),{T,M}=line
    assert.ok(Math.abs(Math.hypot(M.x-T.x,M.d-T.d)-length)<1e-6)
    let low=99,near=99
    for(let t=line.ride.from;t<=line.ride.to;t+=.25){
      const st=cabinAt(line,t)
      if(st.station!=null)continue
      // On the rope: exactly half the gauge off the straight line between the bullwheels.
      const p=line.at(st.s,st.l),across=((p.x-T.x)*(M.d-T.d)-(p.d-T.d)*(M.x-T.x))/length
      assert.ok(Math.abs(Math.abs(across)-gauge/2)<1e-6,`${at}: off the line by ${across}`)
      const under=Math.max(...[-1,0,1].map(e=>c.heightAt(p.x+e*line.od,p.d-e*line.ox))),room=st.y-floor-under
      near=Math.min(near,room)
      if(st.s>mouth+90&&st.s<length-mouth-90)low=Math.min(low,room)
    }
    assert.ok(low>=clear,`${at}: ${low.toFixed(1)} m over the snow`)
    assert.ok(near>=0,`${at}: ${near.toFixed(2)} m over the snow by a station`)
  })
})

test('the towers and stations stand outside the band a rider can reach',()=>{
  every((c,at)=>{
    const line=gondolaLine(c)
    for(const t of line.towers)for(const l of [-gauge/2-1,0,gauge/2+1]){
      const p=line.at(t.s,l)
      assert.ok(band(c,p.x,p.d)>reach,`${at}: tower at ${t.s} in the band`)
      assert.ok(t.y-t.ground>=8&&t.y-t.ground<=40,`${at}: tower ${t.y-t.ground} m`)
    }
    for(const st of line.stations)for(let u=-6;u<=20;u+=2)for(const l of [-6.5,0,6.5]){
      const p=line.at(st.s+st.dir*u,l)
      assert.ok(band(c,p.x,p.d)>reach,`${at}: station in the band`)
      // Its deck is level: the snow under it was laid flat.
      if(u>-3&&u<18&&Math.abs(l)<5)assert.ok(Math.abs(c.heightAt(p.x,p.d)-(st.y-.3))<1e-9,`${at}: station deck`)
    }
  })
})

test('cabins go round the whole loop without a jump',()=>{
  for(const [m,r] of [[0,3],[4,2],[8,4]]){
    const line=gondolaLine(makeCourse(m,r)),dt=.05
    let prev=null
    for(let t=0;t<=line.cycle+1;t+=dt){
      const st=cabinAt(line,t),p=line.at(st.s,st.l),P=[p.x,st.y,p.d]
      if(prev)assert.ok(Math.hypot(...P.map((x,i)=>x-prev[i]))<=speed*dt*1.25,`${m}/${r} jumps at ${t}`)
      prev=P
    }
  }
})

test('the forest leaves the stations, the towers and the cabins clear',()=>{
  const c=makeCourse(0,3),line=gondolaLine(c)
  for(const st of line.stations){const p=line.at(st.s+st.dir*8,4);assert.ok(gondolaClear(c,p.x,p.d,3))}
  for(const t of line.towers)assert.ok(gondolaClear(c,t.x+1,t.d,3))
  const mid=line.at(150,gauge/2+5.5),far=line.at(150,30)
  assert.equal(gondolaClear(c,far.x,far.d,40),false)
  assert.equal(gondolaClear(c,mid.x,mid.d,2,.5),false)
  const under=line.at(150,gauge/2)
  assert.ok(gondolaClear(c,under.x,under.d,60),'a tree up into the rope')
})

test('the drag lift\'s track is a smooth groomed climb',()=>{
  for(const mode of modes)for(let m=0;m<9;m++)for(const r of [0,4]){
    const c=makeCourse(m,r,{},mode),line=dragLine(c),at=`${mode} ${m}/${r}`
    assert.ok(line===c.tow)
    const y=d=>c.heightAt(line.at(d)+.9,d)
    let last=null
    for(let d=line.d0;d+5<=line.d1;d+=5){
      const slope=(y(d)-y(d+5))/5
      assert.ok(slope>=.08&&slope<=.45,`${at}: ${(slope*100).toFixed(0)}% at ${d}`)
      if(last!=null)assert.ok(Math.abs(slope-last)<=.12,`${at}: the pitch jumps ${((slope-last)*100).toFixed(0)} points at ${d}`)
      last=slope
      // Level across the track, the ruts and the hangers' side.
      for(const e of [-2,-1,1])assert.ok(Math.abs(c.heightAt(line.at(d)+.9+e,d)-y(d))<1e-9)
      assert.ok(band(c,line.at(d)+.9,d)>=8,`${at}: track by the piste`)
    }
  }
})

// Heights of the piste and of the band beside it, as 2.8.0 drew them: a
// hash of every height on a grid across the band, run by run, mode by mode.
// Phase 2 reshaped every run (identity.js), so these are the heights as reshaped.
// The park's entry changed on purpose with its lines, features and halfpipe (park.js).
const golden={race:'fcb7021e:1107475',slalom:'fcb7021e:1107475',downhill:'614c21c2:1107475',cross:'f7c4f2e1:1107475',glade:'fcb7021e:1107475',bumps:'5d9f1fde:1107475',park:'2499e3a7:1107475',free:'d02a8d8c:1107475'}
test('every height a rider can reach is exactly as it was',()=>{
  const buf=new Float64Array(1),bytes=new Uint32Array(buf.buffer)
  for(const mode of modes){
    let h=0x811c9dc5>>>0,n=0
    const mixIn=y=>{buf[0]=y;for(const w of bytes)h=Math.imul(h^w,16777619)>>>0;n++}
    for(let m=0;m<9;m++)for(let r=0;r<5;r++){
      const c=makeCourse(m,r,{},mode),K=24
      const row=d=>{
        const cc=c.center(d),w=c.half(d)+reach-.25
        for(let k=0;k<=K;k++){const x=cc+(k/K*2-1)*w,y=c.heightAt(x,d);assert.equal(y,c.terrain(x,d));mixIn(y)}
      }
      for(let d=-20;d<=c.length+60;d+=2.5)row(d)
      if(r===0||r===4)for(let d=c.length-240;d<=c.length+10;d+=.5)row(d)
    }
    assert.equal(h.toString(16)+':'+n,golden[mode],mode)
  }
})
