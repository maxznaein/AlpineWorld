// How far past the edge of the piste a rider can go. Everybody is held
// `edge` metres out, as always, except a rider steering by hand in free
// ride (r.wide, set by physics.js): they have the powder beside the run, up
// to `deepest` metres of it. It is narrower where the side is a wall or a
// drop, and shut at the lift stations, the tow track, the start and the
// finish. What else stands out there is solid (solids.js colliders). Pure
// and three-free: physics.js, solids.js and scenery.js share it.
import {liftPlan} from './lift-plan.js'
import {towSheave} from './trails.js'
import {wheel,mouth,length as cableway} from './gondola.js'
const {abs,min,max,sign}=Math
export const edge=3.45,deepest=12
// Metres of run between samples, metres outward between looks, the slopes
// that end it (rise per metre outward), and the most the bound moves in one
// metre of run, so that it eases a rider in and never catches them.
const every=2,look=.5,wall=1.3,drop=-1.1,ease=.22
const bands=new WeakMap()

function shut(c,x,d,s){
  if(d<34||d>c.length-72)return true
  // Along the line further than behind the wheels: the chairs hang low there.
  const l=liftPlan(c)
  if(s===l.side&&(d>l.from-14&&d<l.from+26||d>l.to-26&&d<l.to+18))return true
  if(c.tow&&d>c.tow.d0-28&&d<c.tow.d1+24&&abs(x-c.tow.at(d)-towSheave)<8)return true
  const g=c.lift
  if(g){
    const u=(x-g.T.x)*g.ox+(d-g.T.d)*g.od,v=abs((x-g.T.x)*g.nx+(d-g.T.d)*g.nd)
    // Its two stations with their pads, and the cuttings out of them.
    if(v<11&&u>-wheel-10&&u<cableway+wheel+10&&(u<mouth+44||u>cableway-mouth-44))return true
  }
  return false
}
function survey(c){
  const n=Math.ceil(c.length/every)+1,sides=[-1,1].map(s=>{
    const out=new Float64Array(n)
    for(let i=0;i<n;i++){
      const d=i*every,x0=c.center(d)+s*c.half(d)
      let o=edge,y=c.heightAt(x0+s*o,d)
      while(o<deepest){
        const next=min(deepest,o+look),x=x0+s*next,h=c.heightAt(x,d),slope=(h-y)/(next-o)
        if(slope>wall||slope<drop||shut(c,x,d,s))break
        o=next;y=h
      }
      out[i]=o
    }
    for(let i=1;i<n;i++)out[i]=min(out[i],out[i-1]+ease*every)
    for(let i=n-2;i>=0;i--)out[i]=min(out[i],out[i+1]+ease*every)
    return out
  })
  return {n,sides}
}
// Metres past the piste edge at d that can be skied, on side s (-1, 1).
export function band(c,d,s){
  if(c.mode!=='free')return edge
  let b=bands.get(c)
  if(!b)bands.set(c,b=survey(c))
  const a=b.sides[s<0?0:1],f=min(b.n-1.001,max(0,d/every)),i=f|0
  return a[i]+(a[i+1]-a[i])*(f-i)
}
// The side bound of rider r at (x, d), measured from the middle of the run.
// The open mountain (open-mountain.js) has no edge but its own two sides.
export const bound=(c,r,x,d)=>c.open?c.room(d,x-c.center(d)):c.half(d)+(r.wide?band(c,d,sign(x-c.center(d))):edge)
