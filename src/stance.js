// Where the skis or the board are, from the physics state alone. One source
// for the figure (rider.js), the grooves it leaves (Tracks in powder.js) and
// the spray off its edges. Pure: no three.js, no clock, nothing kept.
//
//   stance(r, {scale}=opts, out?) -> out
//     r      the rider state from physics.js (tick), or null for standing still.
//     scale  the size of the figure (world.riderScale: a child is smaller).
//     out    an object from an earlier call, reused so a frame allocates nothing.
//   out.contact  false in the air: leave no track and throw no spray.
//   out.board    true for a snowboard: skis holds one entry, the board.
//   out.travel   direction of travel, radians, as r.yaw (0 = straight down, + toward +x).
//   out.skis[i]  one per ski (left then right) or the board:
//     side          -1 left ski, 1 right ski, 0 the board
//     x d y         course metres under the binding (x across, d downhill, y height)
//     tip tail      {x,d,y}: the two ends of the running surface
//     heading       where the tip points, radians, as r.yaw
//     skid          heading less travel, -PI..PI: 0 carving, about PI/2 side on
//     roll          tilt off the snow, radians: + means the right-hand edge is down
//     edge          the edge in the snow: 1 right, -1 left, 0 running flat
//     toe           the board only: true on the toe edge, false on the heel edge
//     bite          0..1 how hard that edge is set (angle, load, no slip)
//     load          share of the rider's weight on this ski (both sum to 1)
//     width length  of the running surface, metres, already scaled
//
// read() and feet() are the two halves: read() turns the state into the
// shared pose inputs, feet() places the feet in the figure's own frame.
// rider.js calls them directly so the figure and the tracks never disagree.
import {pose as fallPose} from './crash.js'
const {sin,cos,abs,max,min,sqrt,atan2,asin,PI}=Math
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v
const mix=(a,b,t)=>a+(b-a)*t
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t)}
// Running surfaces: the ski from its tip to its tail (the boot sits .076 m
// back of centre), and the board, both at the waist.
export const ski={length:1.85,width:.103,mount:.076}
export const deck={length:1.63,width:.246}

export function read(r,k={},board=r?.board){
  const glide=r?clamp(r.speed/17):0
  k.speed=glide*glide*(3-2*glide)
  k.reversed=r?.switch?-1:1
  // A fall (crash.js) says how far down the rider is and which way. On the
  // hip the skis come across onto their uphill edges; in other falls they
  // lie flat. A held state with only r.down (a cut scene) is on the hip.
  const fall=k.crash=r?.crash?fallPose(r,k.held??={}):null
  const downTime=r?.down||0
  k.fallen=fall?fall.on:downTime>0?smooth(0,.17,1.25-downTime)*smooth(0,.45,downTime):0
  k.fallSide=fall?fall.side:(r?.downSide||1)*k.reversed
  k.walk=fall?fall.walk:0
  k.step=fall?fall.step:0
  k.stride=fall?fall.stride:0
  k.stomp=fall?fall.stomp:0
  k.stompSide=fall?fall.stompSide:0
  k.heel=fall?fall.heel:0
  k.splay=fall?fall.splay:0
  k.edge=mix((r?.edge||0)*k.reversed,k.fallSide,k.fallen)
  k.lean=mix((r?.lean??r?.edge??0)*k.reversed,k.fallSide,k.fallen)
  // Inclination grows faster than the edge signal near the limit.
  k.deep=1+.36*k.edge*k.edge
  // The stagger: a fall brings its own in with the balance grab (crash.js
  // sway), and the story's fall (r.down set, a tick before the fall starts)
  // waits for it, so the arms never jump out in one frame.
  k.wobble=fall?fall.sway:downTime>1.25?0:r?.wobble||0
  k.grab=r?.grab||0
  k.grabKind=r?.grabKind||0
  k.transfer=(r?.edgeRate||0)*k.reversed
  k.mass=abs(k.lean)
  k.pressure=r?.press??k.mass
  k.air=smooth(.002,.84,r?.jump||0)
  k.tuck=(r?.tuck||0)*(1-.83*k.air)
  k.brake=(r?.brake||0)*(1-k.air)
  k.plough=(r?.wedge||0)*(1-k.air)
  k.load=r?.terrainLoad||0
  k.land=r?.land||0
  k.pop=r?.takeoff||0
  k.prepare=r?.launch>0?1-clamp(r.launch/.088):0
  k.elapsed=r?.time||0
  k.sit=r?.sit||0
  // Pushing with the poles: out of the start, and on the flat at walking pace.
  const crawl=r&&r.contact!==false&&!board&&!r.ended?smooth(.15,.6,r.speed)*(1-smooth(1.2,4.6,r.speed))*smooth(.6,1.4,r.time)*(1-k.brake)*(1-k.plough)*(1-k.sit):0
  k.stroke=max(r?.pumping||0,crawl)*(1-.74*abs(k.edge))
  k.plant=sin(k.elapsed*(r?.pumping>.05?7.82:5.2)-.57)
  // (What a knock has just turned a falling rider's way by, crash.js swing,
  // is not a skid of the skis: the body has only not come round to it yet.)
  k.skew=((r?.skid||0)-(r?.crash?.swing||0))*k.reversed
  // A skier's skis set across on purpose: while the brake is on, and
  // after it for as long as they are still on their way back round (a
  // skid in a turn never passes .25; a board has only the brake).
  // `bite` is how hard they are set:
  // the edges and the lean into the hill hold the skier against the
  // braking, so they go with the brake and with the speed left to lose.
  // Stopped, or let go, the skier stands over skis that are nearly flat.
  k.stop=board?k.brake:max(k.brake,smooth(.28,.9,abs(k.skew))*(1-k.air))
  k.bite=k.stop*mix(.3,1,smooth(0,1,k.brake)*smooth(.3,4,r?.speed||0))
  k.spinning=clamp((r?.spinVelocity||0)/7.4,-1,1)
  k.spin=(k.reversed<0?PI:0)+(r?.spin||0)-(r?.skid||0)
  // Turned across a rail for a slide (park.js), the whole figure comes round.
  k.spin+=r?.slide||0
  // The direction of travel, as r.yaw: a skier's chest holds the line of
  // the last second or so while the skis turn under it (rider.js).
  // (Knocked round in a fall, the line is still the one the body was on:
  // the heading less what the knock turned it by, crash.js swing.)
  k.travel=(r?.yaw||0)+(r?.crash?.swing||0)
  k.rail=0;k.railLean=0;k.railPress=0
  if(r?.grind)rail(k,r)
  return k
}
// On a rail, a box, a jib or the wall (park.js): stood on it with the skis
// or the board flat, knees soft, leaning with the balance (steer saves it),
// the weight on the tips or the tails for a press. Not in the air, though
// the snow may be a metre below.
function rail(k,r){
  const g=r.grind
  k.air=0;k.brake=0;k.plough=0;k.skew=0;k.stroke=0;k.prepare=0
  k.edge=0
  k.lean=clamp(g.bal*.55,-.55,.55)*k.reversed
  k.mass=abs(k.lean)
  k.rail=1;k.railLean=g.bal;k.railPress=g.press||0
}

// Towed up a drag lift (world.js dragFrame, chairlift.js DragLift): a
// button's disc, or a T-bar's crossbar, sits under the seat and its pole
// runs forward and up between the thighs toward the spring cord. In the
// figure's frame (x right, y up, -z forward): the disc `y` up and `z`
// back, the pole leaning `tilt` off upright, `length` long, held `hold`
// along it. A towed rider rides `back` metres behind the grip on the cable.
export const towBar={y:.6,z:.15,tilt:.8,length:1.3,hold:.72,back:1.25}
// Where the hand closes on the pole, for a pole `x` across from the rider's middle.
export function towGrip(x=0,out=[0,0,0]){
  out[0]=x;out[1]=towBar.y+towBar.hold*cos(towBar.tilt);out[2]=towBar.z-towBar.hold*sin(towBar.tilt)
  return out
}

const foot=()=>({x:0,y:0,z:0,rx:0,ry:0,rz:0})
// The feet in the frame of the figure's spin group (x right, y up off the
// snow, -z forward): each base is the sole of a boot, the binding of a ski.
export function feet(k,f={base:[foot(),foot()],board:foot()}){
  const {air,edge,deep,lean,skew,fallen,brake,plough,speed,tuck,mass,wobble,grab,grabKind,stroke,plant,sit}=k
  const stop=k.stop??brake,bite=k.bite??brake
  // The edge angle of a turn. Skidded across in a stop the edges are the
  // stop's, whichever way the line of travel is still bending. A skid can
  // flatten the turn's edge and no more: it never tips a flat ski onto its
  // other edge.
  const carve=(.55*edge*deep+.082*lean)*(1-.8*stop*clamp(abs(skew)*1.4)),flat=abs(carve)
  const b=f.board
  if(k.board){
    // The board rolls onto its toe or heel edge, and skids by its skew.
    // A slide on purpose (a stop, a learner's side slip) sets the uphill
    // edge; a skid in a turn only flattens the edge that was holding.
    const set=max(brake,plough)
    const roll=-(.578*edge*deep+skew*(.4*set*(1-.6*min(1,abs(edge)))-.361*(1-set))*(1-fallen))*(1-air)*(1-sit)
    // On a chair the board hangs across in front, toe edge dropping.
    b.rx=air*(.091*sin(k.elapsed*4.3)-.085)-(grabKind===3?.34:grabKind===0?-.1:.08)*grab-.2*(k.railPress||0)
    b.ry=PI/2*sit
    b.rz=roll+(grabKind===2?.3:grabKind<2?-.24:0)*grab-.35*sit
    b.x=0
    b.y=.122*abs(sin(roll))+.012*air+.17*grab+.07*sit
    b.z=-.38*sit
    for(const s of [-1,1]){
      const p=f.base[s>0?1:0]
      p.x=0;p.y=0;p.z=.281*s
      p.rx=p.rz=0;p.ry=-PI/2-.252*s
    }
    return f
  }
  for(const s of [-1,1]){
    const p=f.base[s>0?1:0]
    // The braking wedge, or a learner's plough held all the way down.
    const open=max(brake*(1-clamp(abs(skew)*1.5)),plough)
    const wedge=max(open,1.6*plough)
    // A plough rides the inside edges. A stop sets the uphill edges hard,
    // as far over as the legs lean into the hill; a skid in a turn only
    // flattens them.
    const amount=-(carve-s*wedge*.22+(.55*Math.tanh(1.4*skew)*bite-clamp(.34*skew*(1-stop),-flat,flat))*(1-fallen))*(1-air)
    // Feet about hip width: the hip joints are .196 apart, and a boot is
    // a little outside its own. Wider at speed, on a high edge (the inside
    // leg needs the room to fold) and in a wedge, so that the tips of a plough stay a hand apart; closer in a tuck. A
    // skidded stop is not a wedge, so it stays narrow.
    const spread=.128+.012*speed+.193*open+.035*plough-.02*tuck+.043*air+.03*mass+.05*wobble
    // Each grab has its own shape: a safety tucks both skis up level,
    // a mute crosses the tips, a japan folds one knee in behind, and
    // a tail grab drops the tips so the tail comes up to the hand.
    const cross=grabKind===1?.4*grab:0
    const fold=grabKind===2&&s>0?grab:0
    const tips=grabKind===3?-.42*grab:0
    // Inside boot leads; poling slides the feet a little.
    p.rx=air*(s*.079+.073)+tips+.3*fold-.18*(k.railPress||0)
    p.ry=s*wedge*.18-edge*.021+s*stroke*plant*.047+s*air*.015-s*cross+.5*fold
    p.rz=amount-.35*fold
    // On a rail the skis come together over it.
    p.x=s*(k.rail?.058:spread)-.1*fold
    p.y=.049*abs(sin(amount))+.031*air*(1+s)+.15*grab+.1*fold
    // Level when running straight. In a turn the inside boot leads by up
    // to half a boot, which is what lets that knee fold; in a skidded stop
    // the uphill one does.
    p.z=s*(-.085*lean-.05*skew*stop+.031*air+.056*stroke*plant)+.12*fold
    if(k.walk){
      // On foot after a fall: a step at a time, the lifted boot swinging through.
      const phase=k.stride+(s>0?PI:0),lift=max(0,cos(phase))
      // A boot with its ski still on slides it along flat: lifted and
      // tipped like a bare boot, the tail would go through the snow.
      const bare=k.crash?.off[s>0?1:0]?1:0
      p.x=mix(p.x,s*.13,k.walk);p.y+=.08*lift*k.step*bare;p.z+=-.3*sin(phase)*k.step;p.rx+=.2*lift*k.step*bare
      p.rz*=1-k.walk
    }
    // On foot over a hollow, a boot comes up so its ski lies on the snow (crash.js bridge).
    if(k.crash?.rise)p.y+=k.crash.rise[s>0?1:0]
    // Stepping into a ski: the boot comes up, goes in toe first with the
    // heel still up (k.heel), and stamps down into the binding.
    if((k.stomp||k.heel)&&s===k.stompSide){p.y+=.12*k.stomp+.05*k.heel;p.rx+=.15*k.stomp-.32*k.heel}
    // A ski kept on in a fall over the tips: twisted out square and back
    // behind the other heel, where it lies level however the body turns.
    if(k.splay*s>0){const a=abs(k.splay);p.ry-=s*PI/2*a;p.z+=.24*a;p.x+=s*.05*a}
    if(sit){
      // On a chair the skis hang from the knees, tips dropping a little.
      p.x=mix(p.x,s*.15,sit);p.y=mix(p.y,.03,sit);p.z=mix(p.z,-.4,sit)
      p.rx=mix(p.rx,-.28,sit);p.ry=mix(p.ry,s*.05,sit);p.rz=mix(p.rz,0,sit)
    }
  }
  return f
}

// Turn a vector by three.js 'YXZ' Euler angles (Ry * Rx * Rz).
function euler(v,x,y,z){
  let a=v[0]*cos(z)-v[1]*sin(z),b=v[0]*sin(z)+v[1]*cos(z),c=v[2]
  const b2=b*cos(x)-c*sin(x),c2=b*sin(x)+c*cos(x)
  v[0]=a*cos(y)+c2*sin(y);v[1]=b2;v[2]=-a*sin(y)+c2*cos(y)
  return v
}
const end=()=>({x:0,d:0,y:0})
const entry=side=>({side,x:0,d:0,y:0,tip:end(),tail:end(),heading:0,skid:0,roll:0,edge:0,toe:false,bite:0,load:.5,width:0,length:0})
const wrap=a=>a-2*PI*Math.round(a/(2*PI))
const v=[0,0,0],u=[0,0,0],w=[0,0,0]
export function stance(r,opts={},out=null){
  out??={contact:true,board:false,travel:0,skis:[entry(-1),entry(1)],k:{},f:{base:[foot(),foot()],board:foot()}}
  const board=!!r?.board,scale=opts.scale||1,k=read(r,out.k)
  k.board=board
  const f=feet(k,out.f)
  // Down in the snow, only skis sliding across on their edges still cut it.
  out.contact=r?r.contact!==false&&(!k.crash||k.crash.tracks):true
  out.board=board
  out.travel=r?.yaw||0
  // The same object serves a board run and then a ski run: refill the second ski.
  out.skis.length=board?1:2
  if(!board)for(let i=0;i<2;i++)out.skis[i]??=entry(i?1:-1)
  const yaw=r?.yaw||0,pitch=r?.pitch||0,bank=r?.bank||0
  const ox=r?.x||0,oy=(r?.y||0)+.012-.15*(r?.sink||0),od=r?.d||0
  // A point in the frame of a base (or the board) to course metres.
  const place=(p,inBoard,o)=>{
    euler(v,p.rx,p.ry,p.rz);v[0]+=p.x;v[1]+=p.y;v[2]+=p.z
    if(inBoard){euler(v,f.board.rx,f.board.ry,f.board.rz);v[0]+=f.board.x;v[1]+=f.board.y;v[2]+=f.board.z}
    euler(v,0,k.spin,0)
    euler(v,pitch,-yaw,bank)
    o.x=ox+scale*v[0];o.y=oy+scale*v[1];o.d=od-scale*v[2]
    return o
  }
  // A direction in the same frames, left in the figure's own frame (no slope).
  const turn=(dir,p,inBoard)=>{
    euler(dir,p.rx,p.ry,p.rz)
    if(inBoard)euler(dir,f.board.rx,f.board.ry,f.board.rz)
    return euler(dir,0,k.spin,0)
  }
  // How hard the edges are set: angle, then lost to slip and a braking skid.
  const slip=clamp((r?.slip||0)*1.4)
  for(let i=0;i<out.skis.length;i++){
    const e=out.skis[i],p=board?f.board:f.base[i],L=(board?deck.length:ski.length)*scale,back=board?0:ski.mount
    e.side=board?0:i?1:-1
    e.length=L;e.width=(board?deck.width:ski.width)*scale
    const at=board?{x:0,y:0,z:0,rx:0,ry:0,rz:0}:p
    v[0]=0;v[1]=0;v[2]=0;place(at,board,e)
    v[0]=0;v[1]=0;v[2]=-(L/scale)/2-back;place(at,board,e.tip)
    v[0]=0;v[1]=0;v[2]=(L/scale)/2-back;place(at,board,e.tail)
    e.heading=atan2(e.tip.x-e.tail.x,e.tip.d-e.tail.d)
    e.skid=wrap(e.heading-out.travel)
    // Tilt: how far the sole's normal leans toward the ski's own right.
    u[0]=0;u[1]=1;u[2]=0;turn(u,at,board)
    w[0]=1;w[1]=0;w[2]=0;turn(w,at,board)
    const h=sqrt(w[0]*w[0]+w[2]*w[2])||1
    e.roll=asin(clamp((u[0]*w[0]+u[2]*w[2])/h,-1,1))
    e.edge=abs(e.roll)<.05?0:Math.sign(e.roll)
    // The rider's toes point along the board's own +x.
    e.toe=board&&e.roll>0
    e.bite=out.contact?clamp(abs(e.roll)*1.7)*(1-slip)*(1-.7*k.brake):0
    // The outside ski carries most of a turn; a wedge or a tuck shares it.
    const outside=board?0:clamp(-e.side*k.edge*1.6,-1,1)
    e.load=board?1:.5+.36*outside*(1-k.plough)*(1-.5*k.tuck)
  }
  return out
}
