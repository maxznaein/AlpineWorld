// Feedback controllers only. No score mutation, checkpoint injection, or post-start relocation.
import {spawn,step} from '../src/physics.js'
import {roamRide} from '../src/roam.js'
const clip=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
export function newCrewPilot(c,s,board){
 const r=spawn(c,!board),sim=roamRide(c),x=s.start.x+1.4,d=s.start.d
 Object.assign(r,{x,d,y:c.heightAt(x,d),ground:c.heightAt(x,d),yaw:Math.atan(s.start.slope),speed:2.4})
 return {r,sim}
}
export function fieldControl(s,r,a,companion=false){
 const k=s.kind,idx=a.field.active,gate=s.gates[idx],ahead=clip(r.speed*.5,3.8,9)
 const D=r.d+ahead,rail=s.path(D)
 let X=rail.x,v=k==='messenger'?5:9,jump=false
 if(k==='carving'){X+=5.8*Math.sin((D-s.start.d)*.12);v=10}
 else if(k==='landings'){v=9;jump=r.contact&&r.d-s.start.d>9&&(r.d-Math.max(s.start.d,a.field.lastLanding)>12)}
 else{
   const stations=[s.start,...s.gates,s.end];let j=1
   while(j<stations.length-1&&stations[j].d<D)j++
   const p=stations[j-1],q=stations[j],t=clip((D-p.d)/(q.d-p.d),0,1)
   const offset=m=>m.x-s.path(m.d).x
   X+=offset(p)*(1-t)+offset(q)*t
   if(k==='crew')X+=(companion?-4:4)*Math.hypot(1,rail.slope)
   if(gate){
     const rem=(gate.d-r.d)*Math.hypot(1,gate.slope)
     if(k==='scenic'||k==='parking'||(k==='crew'&&idx===2)){
       if(rem>=-5)v=Math.min(v,Math.sqrt(Math.max(0,5.2*(rem-.3))))
       if(Math.abs(rem)<2.6)v=0
     }
     if(k==='crew'&&idx===0)v=4
   }
   if(k==='crew'&&companion&&idx===2&&gate&&r.d>gate.d+2.8)v=0
 }
 const aim=Math.atan2(X-r.x,ahead)
 return {steer:clip((aim-r.yaw)*2.8,-1,1),brake:r.speed>v||v===0,tuck:r.speed<=v&&v>0,jump}
}
