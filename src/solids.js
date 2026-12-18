// What a rider can run into besides the glade trunks (c.trees): chalets,
// the finish gantry, lamp posts, snow cannons, the parked groomer, boulders,
// signs, the forest edge, marker poles, netting and people. No three.js
// here, so physics.js (and the race server that imports it) stays light:
// scenery.js plans where every prop stands, draws it from that plan and
// hands the same plan to colliders(), which keeps those a rider can reach.
//
// A collider is a rounded rectangle in course metres: centre (x, d), yaw a
// (three.js rotation.y of the prop), an inner half size (ex, ez) and a
// round radius rr. A circle is ex=ez=0; a box is rr=0. `top` is the height
// of its top (world y): a rider in the air above it passes over.
import {clamp} from './trails.js'
const {abs,sin,cos,hypot,atan2,max,min,sign}=Math

// The rider as a disc: skis, boots and arms.
export const body=.4
// The side bound in physics.js: no rider gets further out than this.
export const reach=3.45
// Rigid: a hit above `fall` m/s into the surface is a fall.
const rigid=new Set(['building','gantry','tower','cannon','machine','rock','tree','sign'])
export const kinds=['building','tree','pole','net','cannon','sign','gantry','tower','rock','machine','person']
export const hard=k=>rigid.has(k)
const fall=6,netFall=16

// Shape fields from a prop: {x,d,r} is a circle, {x,d,hx,hz,a} a box, and a
// box with `round` has rounded ends (a boulder).
export function shape(p){
  const o={...p,a:p.a||0}
  if(p.hx!=null){
    o.rr=min(p.round||0,p.hx,p.hz);o.ex=p.hx-o.rr;o.ez=p.hz-o.rr
  }else{o.rr=p.r;o.ex=o.ez=0}
  o.R=hypot(o.ex,o.ez)+o.rr
  return o
}
// The colliders a rider can reach, sorted by d, from the props scenery.js
// planned plus any `extra` (signage.js solidsOf(c) at merge). `view` is what
// the chase camera keeps out of: the rigid ones, as the circle round them
// (corners and all: a chalet's are 4.7 m out), and the glade trunks.
export function colliders(c,props,extra=[]){
  const list=[]
  for(const p of props.concat(extra)){
    const o=shape(p)
    if(abs(o.x-c.center(o.d))-o.R>c.half(o.d)+reach+body+.05)continue
    o.top=c.heightAt(o.x,o.d)+o.h
    list.push(o)
  }
  list.sort((a,b)=>a.d-b.d)
  list.reach=list.reduce((m,o)=>max(m,o.R),0)
  list.view=list.filter(o=>hard(o.kind)).map(o=>({x:o.x,d:o.d,r:o.R,h:o.h})).concat(c.trees||[]).sort((a,b)=>a.d-b.d)
  list.view.reach=list.view.reduce((m,o)=>max(m,o.r),0)
  return list
}
// How far a disc of radius `b` at (x, d) is into o, and the way out:
// {nx, nd, pen} or null. Out of the inner rectangle by the nearest point,
// or, from deep inside, along its shortest axis: never through.
export function contact(o,x,d,b=body){
  const ca=cos(o.a),sa=sin(o.a),dx=x-o.x,dd=d-o.d
  const u=dx*ca+dd*sa,w=dx*sa-dd*ca
  let nu=u-clamp(u,-o.ex,o.ex),nw=w-clamp(w,-o.ez,o.ez),pen
  const gap=hypot(nu,nw)
  if(gap>1e-6){
    pen=o.rr+b-gap
    if(pen<=0)return null
    nu/=gap;nw/=gap
  }else{
    const pu=o.ex-abs(u),pw=o.ez-abs(w)
    if(pu<pw){nu=sign(u)||1;nw=0;pen=pu+o.rr+b}else{nu=0;nw=sign(w)||1;pen=pw+o.rr+b}
  }
  return {nx:nu*ca+nw*sa,nd:nu*sa-nw*ca,pen}
}
// One call a tick from physics.js tick(), after the trunk check. `tumble`
// is physics.js's own (passed in so there is no import loop). Gentle falls
// (prefs.gentle) are about the bank and ice: a chalet hit hard is a fall.
export function hitSolids(r,c,dt,emit,tumble){
  const all=c.solids
  let touch=-1
  r.touchT=max(0,(r.touchT||0)-dt)
  // Shut in and stopped (a net jumped, a pocket between two nets, between a
  // tree and the bank): after two seconds the rider ducks under the netting
  // for a second and a half on the way out toward the piste, and if even
  // that will not do, pushes through, round the trees' piste side (straight
  // through the branches only when that failed too).
  const through=(r.through=max(0,(r.through||0)-dt))>0,duck=(r.duck=max(0,(r.duck||0)-dt))>0,out=through||duck
  const hint=sign(c.center(r.d)-r.x)||1
  if(r.sx==null){r.sx=r.x;r.sd=r.d}
  if(through)nudge(r,hint*.9*dt,0)
  if(all?.length){
    const lo=r.d-all.reach-body,hi=r.d+all.reach+body
    let i=min(r.solid|0,all.length)
    while(i>0&&all[i-1].d>=lo)i--
    while(i<all.length&&all[i].d<lo)i++
    r.solid=i
    for(let j=i;j<all.length&&all[j].d<=hi;j++){
      const o=all[j]
      if(r.y>o.top||out&&o.kind==='net')continue
      if(through&&o.kind==='tree'){
        // Slim, between the trunks and under the boughs; straight through
        // them only if that already failed once.
        if(r.forced>1)continue
        const k=contact(o,r.x,r.d,.1)
        if(k)round(r,k,hint,dt)
        continue
      }
      let k=contact(o,r.x,r.d)
      if(k&&beyond(c,r.x+k.nx*k.pen,r.d+k.nd*k.pen))k=within(c,o,r.x,r.d)||k
      if(k&&meet(r,c,o,k,j,emit,tumble))touch=j
    }
  }
  // People on the hill (folk.js folkAt through scenery.js Lift), by the run clock.
  const folk=c.people?.(r.d-1.5,r.d+1.5,r.time)
  if(folk)for(const p of folk){
    if(r.y>c.heightAt(p.x,p.d)+1.7*p.s)continue
    const k=contact({x:p.x,d:p.d,a:0,ex:0,ez:0,rr:.3*p.s},r.x,r.d)
    if(k&&meet(r,c,{kind:'person'},k,-2-p.i,emit,tumble))touch=-2-p.i
  }
  r.touch=touch
  // Pinned: in touch (or ducking) within the last half second and under a
  // quarter metre on from where the rider was half a second ago, however
  // they shake against it (a per-tick test misses a rider traded to and fro
  // between two props, or the bank). Then side-step up and in toward the
  // piste; pushed off whatever is in the way, that walks round its uphill
  // side. The duck is a set time, not "while pinned": with the nets hidden
  // the rider is no longer in touch, and a test on touch alone would bring
  // them straight back. The escape's own steps are not progress.
  r.touched=touch!==-1||out?.5:max(0,(r.touched||0)-dt)
  if((r.sT=(r.sT||0)+dt)>=.5){
    r.pinned=r.touched>0&&r.contact&&hypot(r.x-r.sx,r.d-r.sd)<.25
    r.sx=r.x;r.sd=r.d;r.sT=0
  }
  if(r.pinned&&r.touched>0){
    r.stuck=(r.stuck||0)+dt
    if(r.stuck>4){r.stuck=0;r.duck=0;r.through=1.5;r.forced=(r.forced||0)+1}
    else if(r.stuck>1.5){
      if(r.stuck>2&&!duck&&!through)r.duck=1.5
      nudge(r,hint*.8*dt,-.4*dt)
    }
  }else{
    r.stuck=max(0,(r.stuck||0)-(r.speed>3?1:.25)*dt)
    // Got away: the next pin starts again from a side-step.
    if(!r.stuck&&!out)r.forced=0
  }
}
// The escape's own steps, kept out of the pinned test.
function nudge(r,dx,dd){r.x+=dx;r.d+=dd;r.sx+=dx;r.sd+=dd}
// A prop that stands across the side bound (physics.js holds every rider
// inside it): the way out of it is in toward the piste, up or down the
// hill, whichever is shortest, never out past the bound, where the bound
// would put the rider straight back in and the two would trade them to and
// fro for ever.
const beyond=(c,x,d)=>abs(x-c.center(d))>c.half(d)+reach+.01
function within(c,o,x,d){
  const s=sign(c.center(d)-x)||1
  for(let t=.05;t<=4;t+=.05)for(const [nx,nd] of [[s,0],[0,-1],[0,1]]){
    const u=x+nx*t,v=d+nd*t
    if(!contact(o,u,v)&&!beyond(c,u,v))return {nx,nd,pen:t}
  }
  return null
}
// Through-phase against a trunk: out of it and on round it, the way that
// leads to the piste (uphill when it is square across).
function round(r,{nx,nd,pen},hint,dt){
  r.x+=nx*pen;r.d+=nd*pen;r.speed=min(r.speed,1)
  let ux=-nd,ud=nx
  if(abs(ux)>.2?ux*hint<0:ud>0){ux=-ux;ud=-ud}
  nudge(r,ux*.9*dt,ud*.9*dt)
}
function meet(r,c,o,{nx,nd,pen},id,emit,tumble){
  const fresh=id!==r.touch,kind=o.kind,down=r.down>0,hint=sign(c.center(r.d)-r.x)
  const say=(name,v)=>{if(fresh&&r.touchT<=0){r.touchT=.45;emit(name,v)}}
  // A marker pole bends and springs back: a slap, a little speed, a stagger.
  if(kind==='pole'){
    if(fresh&&!down){r.speed*=.96;r.wobble=max(r.wobble,.4);say('pole')}
    return true
  }
  r.x+=nx*pen;r.d+=nd*pen
  const vx=sin(r.yaw)*r.speed,vd=cos(r.yaw)*r.speed,vn=vx*nx+vd*nd
  // Someone standing or skiing: both stumble, nobody is hurt.
  if(kind==='person'){
    if(vn<0)slide(r,vx-vn*nx,vd-vn*nd,0,nx,nd,hint,-vn*.2)
    if(fresh&&!down){r.speed*=.7;r.wobble=max(r.wobble,.75);say('person')}
    return true
  }
  if(vn>=0)return true
  const impact=-vn,tx=vx-vn*nx,td=vd-vn*nd
  if(kind==='net'){
    // Netting gives and throws back: what went into it is soaked up, the
    // run along it costs a little.
    if(impact>netFall&&!down)return crash(r,hint,o,impact,nx,nd,tx,td,emit,tumble)
    slide(r,tx,td,.3*impact,nx,nd,hint,.3*impact)
    r.wobble=max(r.wobble,min(1,.25+impact*.05))
    say('net',impact)
    return true
  }
  if(impact>fall&&!down)return crash(r,hint,o,impact,nx,nd,tx,td,emit,tumble)
  // Slow: stopped against it with a bump. Glancing: turned along its face,
  // losing what went into it and, by friction, some of the rest.
  slide(r,tx,td,.5*impact,nx,nd,hint,.15*impact)
  if(!down&&impact>1){
    r.wobble=max(r.wobble,min(1,impact/6))
    r.collision=max(r.collision,.4)
    say(kind==='tree'?'tree':'solid',impact)
  }
  return true
}
// Moving along the face, slowed by `scrub` m/s of friction against it,
// thrown back off it by `back` (never uphill). Stopped dead, the rider is turned along the face,
// downhill, or toward the piste (`hint`) on a face that looks uphill, so
// the push off goes round it rather than back into it or into the bank.
function slide(r,tx,td,scrub,nx,nd,hint,back=0){
  const along=hypot(tx,td),keep=along>0?max(0,along-scrub)/along:0
  tx=tx*keep+nx*back;td=td*keep+max(0,nd)*back
  const v=hypot(tx,td)
  // Creeping, skis not pointing into it: only the push into it is lost,
  // the heading stays the rider's.
  if(v<.5&&r.speed<.6&&sin(r.yaw)*nx+cos(r.yaw)*nd>-.3)r.speed=v
  else if(v<.5){
    let ux=-nd,ud=nx
    if(abs(ud)>.5?ud<0:ux*hint<0){ux=-ux;ud=-ud}
    r.yaw=atan2(ux,ud)
    r.speed=v
  }else{r.yaw=atan2(tx,td);r.speed=v}
}
function crash(r,hint,o,impact,nx,nd,tx,td,emit,tumble){
  const side=sign(nx)||1,head=-(sin(r.yaw)*nx+cos(r.yaw)*nd)
  const dir=head>.8?(r.switch?'back':'front'):'side'
  slide(r,tx*.35,td*.35,0,nx,nd,hint)
  r.collision=max(r.collision,1.2)
  // Glade results and story rules count trees touched.
  if(o.kind==='tree')r.hits=(r.hits||0)+1
  tumble(r,side,emit,{kind:'solid',speed:impact,dir,what:o.kind})
  emit(o.kind==='tree'?'tree':'solid',impact)
  r.touchT=.45
  return true
}
