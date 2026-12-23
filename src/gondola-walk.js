// A small deterministic boarding walk. Each mark is a real level or tread;
// the planted boot stays in world space as the other boot swings. No
// terrain or collision changes, and no animation clock enters ski physics.
import {clamp,mix,smooth} from './trails.js'
const {atan2,sin,cos,hypot,PI}=Math
export const distance=(a,b)=>hypot(b.x-a.x,b.d-a.d,b.y-a.y)
export const between=(a,b,t)=>({x:mix(a.x,b.x,t),d:mix(a.d,b.d,t),y:mix(a.y,b.y,t)})
export const bearing=(a,b)=>atan2(b.x-a.x,b.d-a.d)
export const turnTo=(a,b,k)=>a+atan2(sin(b-a),cos(b-a))*k
const stance=(p,a,s)=>({...p,x:p.x+cos(a)*s*.107,d:p.d-sin(a)*s*.107,yaw:a})
const mid=(a,b)=>between(a,b,.5)

// For stairs, the caller passes nodes marked as actual treads. These must
// not be subdivided. Little steps across flat ground use a natural stride.
export function bootWalk(a,steps,b){
  const marks=[a]
  function append(p,tread){
    const prev=marks.at(-1),L=distance(prev,p)
    if(L<.025)return
    const n=tread?1:Math.max(1,Math.ceil(L/.47))
    for(let i=1;i<=n;i++)marks.push(i===n?p:between(prev,p,i/n))
  }
  for(const p of steps)append(p,true)
  append(b,false)
  const m=marks.length-1
  const interval=.31,duration=(m+1)*interval
  const direction=(i)=>{
    if(!m)return 0
    return bearing(marks[Math.max(0,i-1)],marks[Math.min(m,i+1)])
  }
  const get=(i,s)=>stance(marks[i],direction(i),s)
  return {duration,marks,at(time){
    const q=clamp(time/interval,0,m+1),i=Math.min(m,Math.floor(q)),u=clamp(q-i),j=Math.min(m,i+1),h=Math.max(0,i-1)
    const step=smooth(0,1,u),side=i%2?-1:1
    const hold=get(i,-side),prev=get(h,side),next=get(j,side),foot=between(prev,next,step)
    const dist=distance(prev,next)
    // Stay on the tread for the beginning/end of each swing, then clear
    // the riser with enough room for a ski boot, not just a point.
    if(dist>.02){
      const clear=(.12+Math.min(.12,Math.abs(next.y-prev.y)*.40))*sin(PI*u)
      foot.y+=clear
    }
    foot.yaw=turnTo(prev.yaw,next.yaw,step)
    const start=mid(marks[h],marks[i]),end=mid(marks[i],marks[j])
    const center=between(start,end,u)
    const yaw=turnTo(direction(i),direction(j),smooth(.30,1,u))
    return {...center,yaw,speed:0,feet:side<0?[foot,hold]:[hold,foot],
      walk:smooth(0,.4,time)*(1-smooth(duration-.35,duration,time)),carry:1,
      bob:.015*sin(PI*u)**2,duck:0,bend:0}
  }}
}
export function stillBoots(p,yaw,extra={}){
  return {...p,yaw,speed:0,feet:[stance(p,yaw,-1),stance(p,yaw,1)],walk:0,carry:1,duck:0,bend:0,...extra}
}
