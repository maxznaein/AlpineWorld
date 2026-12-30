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
import {edge,band,bound} from './offpiste.js'
const {abs,sin,cos,hypot,atan2,max,min,sign}=Math

// The rider as a disc: skis, boots and arms.
export const body=.4
// The rider against another person: shoulders, not skis. With a person's
// own .3 m (times their size) two adults touch at .6 m between centres,
// which is where two bodies do; a prop still keeps the whole of `body` off.
export const shoulder=.3
// The side bound on the piste; free ride by hand goes further (offpiste.js).
export const reach=edge
// Rigid: a hit above `fall` m/s into the surface is a fall.
const rigid=new Set(['building','gantry','tower','cannon','machine','rock','tree','sign'])
export const kinds=['building','tree','pole','net','cannon','sign','gantry','tower','rock','machine','log','person']
export const hard=k=>rigid.has(k)
const fall=6,logFall=9,netFall=16,personFall=8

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
    // The bound moves less than .25 m a metre, so this covers it all along the prop.
    // A finish-village footprint is kept for the skier and chase camera
    // even when the present base side bound closes before its walls.
    if(!p.village){
      const x=o.x-c.center(o.d),room=band(c,o.d,sign(x))
      if(abs(x)-o.R>c.half(o.d)+room+(room>reach?.25*o.R:0)+body+.05)continue
    }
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
  let touch=-1,held=false
  r.touchT=max(0,(r.touchT||0)-dt)
  const hint=sign(c.center(r.d)-r.x)||1
  if(r.sx==null){r.sx=r.x;r.sd=r.d}
  // Side-step before solving contacts so even the escape obeys every obstacle.
  // Lying by a trunk or getting up beside it is not being stuck there.
  if(r.crash){r.stuck=0;r.pinned=false}
  if(r.stuck>1.5)nudge(r,hint*.22*dt,-.22*dt)
  if(all?.length){
    const lo=r.d-all.reach-body,hi=r.d+all.reach+body
    let i=min(r.solid|0,all.length)
    while(i>0&&all[i-1].d>=lo)i--
    while(i<all.length&&all[i].d<lo)i++
    r.solid=i
    for(let j=i;j<all.length&&all[j].d<=hi;j++){
      const o=all[j]
      // On foot after a fall (crash.js) a net is ducked under, not walked round.
      if((o.kind==='log'?r.jump>o.h:r.y>o.top)||o.kind==='net'&&r.crash?.phase==='walk')continue
      let k=contact(o,r.x,r.d,o.kind==='person'||o.kind==='log'?shoulder:body)
      if(k&&beyond(c,r,r.x+k.nx*k.pen,r.d+k.nd*k.pen))k=within(c,r,o)||k
      if(k&&meet(r,c,o,k,j,emit,tumble)){touch=j;held||=o.kind!=='log'}
    }
  }
  // People on the hill (folk.js folkAt through scenery.js Lift), by the run
  // clock. The rider is left in c.skier for the crowd (folk.js giveWay,
  // mindRider) and handed over too, which lets the skiers near them answer
  // (folk.js heed): they come back as they are this tick, those who have
  // moved over or been knocked down with their own velocity (vx, vd in
  // m/s), `down` when they lie in the snow (a body to jump is .6 m high,
  // not 1.7, or `h` m as they are now: sitting up they are higher than
  // lying) and their own radius `r` (lying, the body is longer than it is
  // wide).
  c.skier=r
  const folk=c.people?.(r.d-1.5,r.d+1.5,r.time,r)
  if(folk)for(const p of folk){
    if(r.y>c.heightAt(p.x,p.d)+(p.h??(p.down?.6:1.7))*p.s)continue
    const k=contact({x:p.x,d:p.d,a:0,ex:0,ez:0,rr:p.r??.3*p.s},r.x,r.d,shoulder)
    if(!k)continue
    // Hit hard enough, they go down too. Someone heed has in hand comes with a velocity and answers in meet() (c.knock: by
    // what the two close at). Anyone else goes down by the crowd's own clock (folk.js knock): the rider's speed into them.
    if(p.vx==null){const vx=sin(r.yaw)*r.speed,vd=cos(r.yaw)*r.speed;folk.knock?.(p.i,-(vx*k.nx+vd*k.nd),vx,vd)}
    if(meet(r,c,{kind:'person',i:p.i,vx:p.vx,vd:p.vd,down:p.down},k,-2-p.i,emit,tumble)){touch=-2-p.i;held||=p.vx==null||p.h==null&&!p.vx&&!p.vd}
  }
  r.touch=touch
  // A genuinely stuck rider is returned to a clear, uphill point on the run.
  // (Nobody is held by a fallen trunk, so standing on one is not being stuck; nor by someone with a velocity of their own, who
  // skis on, or lies there and gets up: `h` is theirs only while they are down or getting up. One of them who just stands
  // there, at rest on their feet, holds a rider as anyone standing does.)
  r.touched=held?.5:max(0,(r.touched||0)-dt)
  if((r.sT=(r.sT||0)+dt)>=.5){
    r.pinned=!r.crash&&r.touched>0&&r.contact&&hypot(r.x-r.sx,r.d-r.sd)<.25
    r.sx=r.x;r.sd=r.d;r.sT=0
  }
  if(r.pinned&&r.touched>0){
    r.stuck=(r.stuck||0)+dt
    if(r.stuck>3&&!r.down){
      for(let back=2;back<=18;back+=2){
        const d=max(0,r.d-back),x=c.center(d)
        if(all?.some(o=>abs(o.d-d)<o.R+1&&contact(o,x,d,.9)))continue
        if(c.trees?.some(o=>hypot(o.x-x,o.d-d)<o.r+1))continue
        if(c.people?.(d-2,d+2,r.time)?.some(p=>hypot(p.x-x,p.d-d)<1.4))continue
        r.x=r.sx=x;r.d=r.sd=d;r.y=r.ground=c.heightAt(x,d)
        r.speed=0;r.yaw=c.direction(d);r.touched=r.stuck=r.sT=0;r.pinned=false
        r.touch=-1;r.forced=(r.forced||0)+1
        emit('reposition')
        break
      }
    }
  }else{
    r.stuck=max(0,(r.stuck||0)-(r.speed>3?1:.25)*dt)
    // Got away: the next pin starts again from a side-step.
    if(!r.stuck)r.forced=0
  }
}
// The escape's own steps, kept out of the pinned test.
function nudge(r,dx,dd){r.x+=dx;r.d+=dd;r.sx+=dx;r.sd+=dd}
// A prop that stands across the side bound (physics.js holds every rider
// inside it): the way out of it is in toward the piste, up or down the
// hill, whichever is shortest, never out past the bound, where the bound
// would put the rider straight back in and the two would trade them to and
// fro for ever.
const beyond=(c,r,x,d)=>abs(x-c.center(d))>bound(c,r,x,d)+.01
function within(c,r,o){
  const {x,d}=r
  const s=sign(c.center(d)-x)||1
  for(let t=.05;t<=4;t+=.05)for(const [nx,nd] of [[s,0],[0,-1],[0,1]]){
    const u=x+nx*t,v=d+nd*t
    if(!contact(o,u,v)&&!beyond(c,r,u,v))return {nx,nd,pen:t}
  }
  return null
}
function meet(r,c,o,{nx,nd,pen},id,emit,tumble){
  const fresh=id!==r.touch,kind=o.kind,down=r.down>0,hint=sign(c.center(r.d)-r.x)
  const say=(name,v)=>{if(fresh&&r.touchT<=0){r.touchT=.45;emit(name,v)}}
  // A marker pole bends and springs back: a slap, a little speed, a stagger.
  if(kind==='pole'){
    if(fresh&&!down){r.speed*=.96;r.wobble=max(r.wobble,.4);say('pole')}
    return true
  }
  // A fallen trunk lies half under the snow: it trips a rider and stops nobody. Slow, they stumble up over it; fast, they
  // go down over the tips. Off the snow already, only low feet meet it.
  if(kind==='log'){
    if(!fresh||down||r.touchT>0)return true
    const vx=sin(r.yaw)*r.speed,vd=cos(r.yaw)*r.speed,hit=max(-vx*nx-vd*nd,abs(vx*sin(o.a)-vd*cos(o.a)))
    if(hit<.5)return true
    say('log',hit)
    r.touchT=1
    if(hit>logFall){
      r.speed*=.6
      tumble(r,sign(nx)||1,emit,{kind:'solid',speed:hit,dir:r.switch?'back':'front',what:'log'})
    }else{
      const kept=1-.5*clamp(hit/5)
      r.speed*=kept
      r.wobble=max(r.wobble,.3+.06*hit)
      // No jump, so nothing of the last one carries on into it (tricks.js).
      if(r.contact){r.contact=r.hopped=r.picked=false;r.grabTime=0;r.dropped=true;r.vy=r.vy*kept+2.3}
    }
    return true
  }
  r.x+=nx*pen;r.d+=nd*pen
  const vx=sin(r.yaw)*r.speed,vd=cos(r.yaw)*r.speed,vn=vx*nx+vd*nd
  // Slow brushes stagger. A direct high-speed collision brings the rider down.
  // A skier on the piste has a velocity of their own (o.vx, o.vd): what
  // counts then is how fast the two close on one another, not how fast the
  // rider goes. Catching up a skier doing 10 m/s at 16 is a 6 m/s bump.
  if(kind==='person'&&o.vx!=null){
    const wn=vn-(o.vx*nx+o.vd*nd)
    // The skier answers too (folk.js knock through scenery.js): a stumble,
    // or from `down` m/s (folk.js manners) they go down themselves.
    if(fresh&&wn<0)c.knock?.(o.i,r,nx,nd,-wn)
    // The rider falls from `personFall` m/s between the two if at least half
    // of that is the rider's own doing (vn is how fast the rider alone goes
    // into them). A rider standing or going slowly who is run into from
    // above is staggered and shoved, as before there was any closing speed:
    // it is the skier who came down on them who goes over.
    if(!down&&-wn>personFall&&vn<=.5*wn){
      say('person')
      // Each takes half of what they closed at: the rider goes on, falling,
      // with what the two now share, not stopped dead as against a wall.
      const ux=vx-.5*wn*nx,ud=vd-.5*wn*nd,head=-(sin(r.yaw)*nx+cos(r.yaw)*nd)
      r.yaw=atan2(ux,ud);r.speed=hypot(ux,ud)
      r.collision=max(r.collision,1.2)
      tumble(r,sign(nx)||1,emit,{kind:'person',speed:-wn,dir:head>.8?(r.switch?'back':'front'):'side',what:'person'})
      emit('solid',-wn)
      r.touchT=.45
      return true
    }
    // What the rider put into them is lost, with a little thrown back: down
    // to their speed, not to a stop. One who runs into a slow rider only
    // shoves them along (the push out of the way above).
    if(vn<0&&wn<0){
      const m=1.2*max(wn,vn),ux=vx-m*nx,ud=vd-m*nd,v=hypot(ux,ud)
      if(v>.5)r.yaw=atan2(ux,ud)
      r.speed=v
    }
    // (A brush at walking pace costs little; from 3 m/s it is the old stagger.)
    if(fresh&&!down&&wn<0){const k=clamp(-wn/3);r.speed*=1-.3*k;r.wobble=max(r.wobble,.75*k);say('person')}
    return true
  }
  // Anyone standing (the queue, people at the side, a figure by a hut).
  if(kind==='person'){
    if(!down&&-vn>personFall){
      say('person')
      return crash(r,hint,o,-vn,nx,nd,vx-vn*nx,vd-vn*nd,emit,tumble)
    }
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
