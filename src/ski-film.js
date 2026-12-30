// Real session samples only. The edit indexes *screen seconds*, so a long slow-motion
// landing does not turn a twenty-second film into thirty seconds of playback.
import {clearBoom} from './film-clearance.js'
import {moving} from './crash.js'
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t
export const lenses=['Follow drone','Piste-side long lens','Low pass-by','Helicopter']
function locate(list,t,key){let lo=0,hi=list.length-1;while(lo<hi){const m=lo+hi+1>>1;if(list[m][key]<=t)lo=m;else hi=m-1}return lo}
function between(rows,t,x,y){
  const i=locate(rows,t,x),a=rows[i],b=rows[i+1]
  return b?mix(a[y],b[y],clamp((t-a[x])/(b[x]-a[x]),0,1)):a[y]
}
export function skiEdit(tape){
  if(!tape?.ready||!Number.isFinite(tape.duration)||tape.duration<=0)return null
  const first=tape.pose(0).time,last=tape.duration,n=clamp(Math.ceil((last-first)*10),1,4000),step=(last-first)/n
  if(step<=0)return null
  const frames=[],pose={};let oldAir=false,oldCrash=false,oldBrake=false,oldEdge=0
  for(let i=0;i<=n;i++){
    const src=first+step*i,p=tape.pose(src,pose),air=!p.contact,crash=!!(p.crash&&moving(p.crash)),brake=p.brake>.7&&p.speed>4
    const impact=(oldAir&&!air?7:0)+(!oldAir&&air&&i?4:0)+(crash&&!oldCrash?4:0)+(brake&&!oldBrake?2:0)
    const score=impact+clamp(p.speed/28,0,1)*.48+Math.abs(p.edge||0)*.5+
      (air?1.45:0)+Math.min(3,Math.abs(p.spinVelocity||0)+Math.abs(p.flipVelocity||0))*.45+Math.abs(oldEdge-(p.edge||0))*.8+(p.grind?2:0)
    frames.push({src,impact,score,slow:air||crash||oldAir&&!air?1:0,wall:0,energy:0})
    oldAir=air;oldCrash=crash;oldBrake=brake;oldEdge=p.edge||0
  }
  // Ease into and out of action in source time. Wall/source lookups below are
  // deterministic at any display refresh and are also used when scrubbing.
  for(let i=1;i<=n;i++)frames[i].slow=Math.max(frames[i].slow,frames[i-1].slow-step/.48)
  for(let i=n-1;i>=0;i--)frames[i].slow=Math.max(frames[i].slow,frames[i+1].slow-step/.28)
  for(let i=1;i<=n;i++){const a=frames[i-1],b=frames[i],s=(a.slow+b.slow)*.5,rate=1-.55*s*s*(3-2*s)
    b.wall=a.wall+step/rate;b.energy=a.energy+step*(a.score+b.score)*.5}
  const duration=Math.min(20,frames[n].wall);let begin=0,best=-1
  const consider=t=>{const score=between(frames,t+duration,'wall','energy')-between(frames,t,'wall','energy')
    if(score>best){best=score;begin=t}}
  // A linear window integral can peak when either window edge meets a sample.
  for(const a of frames){if(a.wall+duration<=frames[n].wall)consider(a.wall)
    if(a.wall>=duration)consider(a.wall-duration)}
  const sourceAt=t=>between(frames,begin+clamp(t,0,duration),'wall','src')
  const count=clamp(Math.round(duration/5),1,4),boundaries=[0]
  for(let k=1;k<count;k++){
    const nominal=duration*k/count;let cut=nominal,hit=0
    for(const f of frames){const t=f.wall-begin,delta=Math.abs(t-nominal);if(delta>1.15)continue
      const q=f.impact*(1-.35*delta);if(q>hit){hit=q;cut=t}}
    boundaries.push(cut)
  }
  boundaries.push(duration)
  const shots=boundaries.slice(0,-1).map((start,i)=>{const end=boundaries[i+1],reference=tape.pose(sourceAt(mix(start,end,.59)))
    return {start,end,rig:i,side:i%2===0?-1:1,anchor:{x:reference.x,d:reference.d,yaw:reference.yaw||0}}})
  return {duration,sourceAt,shots,start:sourceAt(0),end:sourceAt(duration),shotAt:t=>shots[locate(shots,t,'start')]}
}
export function filmShot(c,r,cut,aspect,time,extra=[],calm=false,manual=-1){
  c.follow?.(r)
  const rig=manual>=0?manual:cut.rig,side=cut.side,center={x:r.x,y:r.y+1.04,d:r.d},a=cut.anchor
  const yaw=c.direction?.(r.d)??r.yaw??0,fx=Math.sin(yaw),fd=Math.cos(yaw),t=time-cut.start
  let x,d,h,fov
  if(rig===0){x=r.x-8*fx+3.4*fd*side;d=r.d-8*fd-3.4*fx*side;h=4.6;fov=39}
  if(rig===1||rig===2){const sideX=Math.cos(a.yaw)*side,sideD=-Math.sin(a.yaw)*side,dist=rig===1?12:4.7
    x=a.x+sideX*dist;d=a.d+sideD*dist;h=rig===1?2.7:.82;fov=rig===1?16:48}
  if(rig===3){const height=19+2.2*Math.sin(t*.28);x=r.x+side*16*fd+(5+t*.84)*fx;d=r.d-side*16*fx+(5+t*.84)*fd;h=height;fov=42}
  // Deterministic small operator drift, never an aim jitter or camera roll.
  if(!calm){x+=.045*Math.sin(time*2.3)+.021*Math.sin(time*3.9);h+=.033*Math.cos(time*1.7)}
  const cand={x,d,y:Math.max(c.heightAt(x,d)+h,rig===0?center.y+2.8:rig===3?center.y+14:-Infinity)}
  let cam=clearBoom(c,center,cand,extra)
  if(Math.hypot(cam.x-r.x,cam.d-r.d,cam.y-center.y)<2.4){
    // Do not whip the lens above a high wall: retract to a safe short alternate.
    const near=clearBoom(c,center,{x:r.x-3*fx-side*1.8*fd,d:r.d-3*fd+side*1.8*fx,y:center.y+3.5},extra)
    if(Math.hypot(near.x-r.x,near.d-r.d,near.y-center.y)>Math.hypot(cam.x-r.x,cam.d-r.d,cam.y-center.y))cam=near
  }
  const range=Math.hypot(cam.x-r.x,cam.y-center.y,cam.d-r.d)
  return {x:cam.x,y:cam.y,z:-cam.d,ax:r.x,ay:center.y,az:-r.d,fov:clamp(Math.max(fov,2*Math.atan2(aspect<.9?2.65:1.95,Math.max(.05,range))*180/Math.PI),15,85),which:rig}
}
