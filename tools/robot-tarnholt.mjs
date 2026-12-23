// Whole-physics calibration, not synthetic checkpoints. Stage at the sign once;
// thereafter the pilot may use only the same steer / push / brake / pop as a rider.
import {fieldControl,newCrewPilot} from './robot-field-days.mjs'
import {pathToFileURL} from 'node:url'
import {openCourse} from '../src/open-mountain.js'
import {shape} from '../src/solids.js'
import {spawn,step} from '../src/physics.js'
import {roamRide} from '../src/roam.js'
import {challengeSites,beginChallenge,stepChallenge} from '../src/tarnholt-challenges.js'
const {max,min,atan,cos,sin,atan2,abs,hypot,sqrt}=Math,clip=(x,a,b)=>max(a,min(b,x))
export function ride(c,s,board){
 const r=spawn(c,board),sim=roamRide(c)
 Object.assign(r,{x:s.start.x,d:s.start.d,y:c.heightAt(s.start.x,s.start.d),ground:c.heightAt(s.start.x,s.start.d),yaw:atan(s.start.slope),speed:2.4})
 const a=beginChallenge(s,r)
 const buddy=s.kind==='crew'?newCrewPilot(c,s,board):null
 let jumps=new Set(),top=0
 for(let k=0;k<36000;k++){
  const ahead=clip(r.speed*.55,4,12),D=r.d+ahead,rail=s.path(D),total=s.end.d-s.start.d,ratio=(r.d-s.start.d)/total
  let X=rail.x,v=32,jump=false
  if(s.kind==='slalom'||s.kind==='needles'){
    const posts=[s.start,...s.gates,s.end]
    let i=1;while(i<posts.length-1&&posts[i].d<D)i++
    const p=posts[i-1],q=posts[i],u=clip((D-p.d)/(q.d-p.d),0,1)
    const d0=p.x-s.path(p.d).x,d1=q.x-s.path(q.d).x
    X+=d0+(d1-d0)*u
    v=s.kind==='slalom'?8.3:12.0
  }else if(s.kind==='links'){
    X+=5.2*sin((D-s.start.d)*.118)
    v=11.0
  }else if(s.kind==='pace')v=7.6
  else if(s.kind==='regularity'){
    const wait=max(.15,30-r.time)
    v=clip(hypot(s.end.x-r.x,s.end.d-r.d)/wait,2.0,32)
  }else if(s.kind==='stop'){
    const rem=hypot(s.end.x-r.x,s.end.d-r.d)
    v=min(14,sqrt(max(0,2*3.6*(rem-.45))))
    if(rem<1.2)v=0
  }else if(s.kind==='hops'){
    v=8.2
    const ix=s.gates.findIndex(g=>r.d>=g.d-5&&r.d<=g.d+1)
    if(ix>=0&&!jumps.has(ix)&&r.contact){jump=true;jumps.add(ix)}
  }else if(s.kind==='air'){
    if(ratio>.64&&ratio<.80&&!jumps.size&&r.contact){jump=true;jumps.add(0)}
  }else if(s.kind==='ribbon')v=12
  else if(s.kind==='clean')v=12
  const aim=atan2(X-r.x,ahead),steer=clip((aim-r.yaw)*2.7,-1,1)
  const input=s.fieldDay?fieldControl(s,r,a):{steer,brake:r.speed>v,tuck:r.speed<=v,jump}
  if(buddy)buddy.sim.step(buddy.r,fieldControl(s,buddy.r,a,true),step,false,{gentle:true})
  sim.step(r,input,step,false,{gentle:true})
  top=max(top,r.speed)
  const result=stepChallenge(a,r,buddy?[buddy.r]:undefined)
  if(result)return {...result,board,ticks:k+1,seconds:r.time,speed:top*3.6}
 }
 return {id:s.id,medal:'none',board,reason:'timed out'}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const c=openCourse(null,shape),sites=challengeSites()
 let bad=false
 for(const s of sites.filter(e=>!process.argv[2]||e.id===process.argv[2]))for(const board of [false,true]){
   const r=ride(c,s,board);console.log(JSON.stringify(r));if(r.medal!=='gold')bad=true
 }
 if(bad)process.exitCode=1
}
