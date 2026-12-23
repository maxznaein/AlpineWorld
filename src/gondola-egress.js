// Free Roam gondola exit only. Plan a short way around the existing safety
// furniture, using the same colliders as skiing. Don't remove a net, move a
// station, or change the ordinary rider's collision rules.
import {contact,hard} from './solids.js'
const {hypot,ceil,abs}=Math
const skiPoint=(c,x,d)=>({x,d,y:c.heightAt(x,d)})
const surface=(c,d,band)=>skiPoint(c,c.center(d)+band*c.half(d),d)
export function summitEgress(c,snow,nominal){
  const obs=c.solids?.filter(o=>(o.kind==='net'||hard(o.kind))&&abs(o.d-snow.d)<60+o.R)||[]
  if(!obs.length)return [nominal]
  const free=(a,b,clearance)=>{
    const n=Math.max(1,ceil(hypot(b.x-a.x,b.d-a.d)/.38))
    for(let i=0;i<=n;i++){
      const u=i/n,x=a.x+(b.x-a.x)*u,d=a.d+(b.d-a.d)*u
      if(obs.some(o=>abs(o.d-d)<o.R+clearance&&contact(o,x,d,clearance)))return false
    }
    return true
  }
  const runway=p=>{
    const f=surface(c,p.d,p.band)
    return free(f,surface(c,p.d+7,p.band),1.35)
  }
  const at=(d,band)=>({...surface(c,d,band),band})
  const nominalBand=(nominal.x-c.center(nominal.d))/c.half(nominal.d)
  if(free(snow,nominal,.62)&&runway(at(nominal.d,nominalBand)))return [nominal]
  // The safer lane is further onto the piste. Start with the existing
  // exit's vicinity, then find a gap at the end of a net if necessary.
  let best=null,score=Infinity
  const span=(a,b)=>hypot(a.x-b.x,a.d-b.d, a.y-b.y)
  const choose=(points,s)=>{
    if(s<score){score=s;best=points}
  }
  for(let i=0;i<=22;i++)for(const dir of i?[-1,1]:[1]){
    const d=snow.d+2*i*dir
    if(d<2||d+7>=c.length)continue
    for(const lane of [-.58,-.38,0]){
      const end=at(d,lane)
      if(!runway(end))continue
      const dist=span(snow,end)
      if(dist<score&&free(snow,end,.62))choose([end],dist)
      for(const offset of [2.4,4.4,6.4,8.4]){
        const bend=skiPoint(c,c.center(d)-c.half(d)-offset,d)
        const s=span(snow,bend)+span(bend,end)+.8
        if(s<score&&free(snow,bend,.62)&&free(bend,end,.62))choose([bend,end],s)
      }
    }
  }
  // If fenced in, leave the player safely stopped at the steps. They can
  // pick another trail from the board instead of gliding through a net.
  return best||[snow]
}
