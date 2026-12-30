import {clamp,mix,smooth} from './trails.js'
import {low} from './crash.js'
const {cos,sin,max,atan,atan2,abs,tan,tanh,exp,hypot,sign,asin,round,PI}=Math
// The ride camera, as plain numbers so it can be run without a renderer.
// `s` carries what lasts between frames (followAngle, followPitch, extraY,
// camY, camPace ...: the world itself in the game) and says which view is wanted
// (cameraMode, calm). The answer is left in s.shot: a position and a YXZ
// rotation.

// Ease s[key] toward a goal that has moved in a straight line since the last
// frame. A plain damp() takes the goal as it is at the end of the frame, so
// at 20 frames a second the camera ran up to 4 degrees ahead of where it is
// at 120. This lands in the same place however the time is cut up.
function glide(s,m,key,goal,rate,dt){
  const from=m[key]??goal,a=s[key]??goal
  m[key]=goal
  if(!(dt>0))return s[key]=a
  const e=exp(-rate*dt)
  return s[key]=goal+(a-from)*e-(goal-from)*(1-e)/(rate*dt)
}
// Up to a metre short of a limit nothing changes; beyond that the excess is
// squeezed so the limit is approached and never crossed, with no corner.
const within=(u,limit)=>u<limit-1?u:limit-exp(limit-1-u)
// Sideways shove that keeps the camera out of the trunks of a tree run.
// Each trunk keeps the side the camera first met it on (`sides`), so the
// push cannot flip and throw the camera across as it passes behind it.
// A chalet or the groomer (solids.js view, `reach` its widest) is looked
// for further along the run than a trunk.
function dodge(trees,x,d,room=.9,sides=null){
  const w=max(2.5,(trees.reach||0)+room+.6)
  let lo=0,hi=trees.length
  while(lo<hi){const mid=lo+hi>>1;if(trees[mid].d<d-w)lo=mid+1;else hi=mid}
  let push=0
  for(let j=lo;j<trees.length&&trees[j].d<d+w;j++){
    const t=trees[j],ex=x-t.x,dd=d-t.d,gap=hypot(ex,dd),clear=t.r+room
    if(gap>=clear+.6){sides?.delete(t);continue}
    // Outside the trunk the side follows the camera; inside, it holds.
    let side=sides?.get(t)
    if(side==null||gap>=clear){side=ex<0?-1:1;sides?.set(t,side)}
    if(gap<clear)push+=side*Math.sqrt(max(0,clear*clear-dd*dd))-ex
  }
  if(sides&&sides.size>64)sides.clear()
  return push
}
// How much of the slope's pitch each view cancels. All of it made a black
// run look no steeper than a blue one.
export const slope={eyes:.8,chase:.85,lift:0}
export function chase(s,r,c,aspect,dt){
  const v=s.shot??={x:0,y:0,z:0,pitch:0,yaw:0,roll:0,fov:55}
  // A new run, a restart, a move to another place or another view: nothing
  // to ease from (what was eased in the other view is long out of date).
  let m=s.rig
  if(!m||abs(r.d-m.at)>12||s.anim<.045||m.mode!==s.cameraMode){m=s.rig={mode:s.cameraMode};s.camY=s.seenY=s.dodge=s.dip=s.camLean=s.camPace=s.camAway=s.camLoad=s.eyeDown=s.eyeFace=undefined}
  m.at=r.d
  const k=clamp(r.speed/32)
  const fp=s.cameraMode==='eyes'
  const far=s.cameraMode==='wide'
  const portrait=aspect<.89
  // A rider who is down (crash.js): the heading followed is the one the
  // body is coming round to (less r.crash.swing, what a knock has just
  // turned it by), so a bounce off the bank or a wall swings the camera
  // round, never jerks it. On foot they turn every way, and more than once
  // round: only where they face counts, folded so that facing up the hill
  // is the same to the camera as facing down it (asin of the sine: the
  // angle itself out to a quarter turn each way, and back again past it).
  const direction=c.direction(r.d+5),fell=r.crash,heading=fell?r.yaw+(fell.swing||0):r.yaw
  const off=fell?asin(sin(heading-direction)):heading-direction
  // While the rider steers, the camera goes about half way round with them
  // and keeps the piste ahead in view. Once they hold a line it comes round
  // behind their skis (up to a traverse of 40 degrees or so), so the snow
  // never slides sideways across the picture: before, it stayed half way and
  // a rider going straight looked as if they were drifting.
  const busy=smooth(.08,.5,abs(r.turn||0))
  const aim=fp?heading-.12*busy*off:direction+.75*tanh(off/.75)*(1-.5*busy)
  // The helmet view follows the heading itself: set back onto its own turn
  // when the rider sets off again (r.yaw then starts from within one), the
  // view carries on from where it is and does not spin back round.
  if(fp&&m.followAngle!=null){
    const turns=round((aim-m.followAngle)/(2*PI))*2*PI
    if(turns){m.followAngle+=turns;s.followAngle+=turns}
  }
  // (Put down somewhere else while on foot, having turned more than once round: the view comes round the short way.)
  else if(fp&&s.followAngle!=null)s.followAngle+=round((aim-s.followAngle)/(2*PI))*2*PI
  const a=glide(s,m,'followAngle',aim,fp?7.2:5.2,dt)
  const tilt=glide(s,m,'followPitch',atan((c.middle(r.d+3)-c.middle(r.d+23))/20),4.3,dt)
  glide(s,m,'extraY',r.jump,6.5,dt)
  const ratio=clamp(aspect/.91,.5,1)
  // The horizon banks a little in a hard carve and not at all on a straight.
  // It follows the edges softly, so a quick change of side is one sway.
  const lean=s.calm?0:glide(s,m,'camLean',r.edge*smooth(.15,.6,abs(r.edge)),9,dt)
  // Speed is felt: a rider who picks up speed draws away and one who brakes
  // comes close (metres back); the view sinks as they load a turn and lifts
  // as they let go (metres up); and it opens out the faster they go.
  const pace=glide(s,m,'camPace',r.speed,1.5,dt),open=s.calm?0:clamp(pace/32)**2
  const away=s.calm?0:glide(s,m,'camAway',.5*tanh(.17*(r.speed-pace)),5,dt)
  const lift=s.calm?0:-.16*glide(s,m,'camLoad',r.contact?k*smooth(.2,.95,abs(r.edge)):0,6,dt)
  // Rough snow is felt as a slow, small sway. Never a rattle.
  const rough=s.calm?0:smooth(.12,.5,r.rough||0)*k,t=r.time
  if(fp){
    // The jolt of a landing arrives over a few frames, as knees take it.
    const dip=glide(s,m,'dip',r.land,26,dt)
    const bob=s.calm?0:.035*clamp(r.terrainLoad||0,-1,1)+.012*rough*sin(t*8.3)
    // In a fall the eyes go down to the snow with the head, and come up
    // again as the rider gets to their feet (crash.js low).
    const fallen=glide(s,m,'eyeDown',low(r),9,dt)
    const eyeHeight=mix(1.36-.17*r.tuck-.16*dip-.10*abs(r.edge)-bob,.45,fallen)
    // The head leans to the inside of the turn, across the skis.
    v.x=r.x+.15*r.edge*cos(a)-.28*sin(a);v.y=r.y+eyeHeight;v.z=-r.d+.15*r.edge*sin(a)+.28*cos(a)
    // In the halfpipe the head is out along the wall's normal (the rider's
    // own up), so up the vertical the eyes are out over the pipe, not in its wall.
    if(r.pipe||r.pipeAir){
      const b=r.bank,p=r.pitch,y=r.yaw,ux=-sin(b)*cos(y)-cos(b)*sin(p)*sin(y),uz=-sin(b)*sin(y)+cos(b)*sin(p)*cos(y)
      v.x+=eyeHeight*ux;v.y+=eyeHeight*(cos(b)*cos(p)-1);v.z+=eyeHeight*uz
    }
    // On a wall ridden outside the pipe's own handling (over its lip from
    // the side, or getting up after a fall in it) the snow just behind the
    // boots stands far above them: the eyes are never closer to the snow
    // under them than a crouch.
    v.y=max(v.y,c.heightAt(v.x,-v.z)+mix(.62,.42,fallen))
    // The eyes follow only four fifths of the pitch, so a steep run falls
    // away below the horizon and looks steep.
    // (Lying in the snow they look along it, not down into it.)
    // (Walking they face any way: up the hill the snow ahead rises, and the eyes with it,
    // so the ski they are walking to is in the picture and not above it. Coming up to it
    // they go down to it again, and stood at it to click in they are on it, as riding.)
    const ski=fell?.gear?.[fell.target],far=ski?smooth(1,3,hypot(ski.x-r.x,ski.d-r.d)):1
    const facing=glide(s,m,'eyeFace',fell&&fell.phase==='walk'?mix(1,cos(heading-direction),far):1,4,dt)
    v.pitch=-slope.eyes*tilt*facing-.237+.18*fallen+r.jump*.009+.003*rough*sin(t*6.7+2)
    // And the eyes go a little further into the turn than the shoulders.
    v.yaw=-a-(s.calm?0:.07*(r.turn||0)*smooth(2,12,r.speed))
    v.roll=-lean*(.08+.03*k)
    v.fov=70+8*k+4*open
  }else{
    const back=((far?7.45:4.42)+.48*k+away)/(ratio*.25+.75)
    let x=r.x-sin(a)*back
    const z=-r.d+cos(a)*back
    // Swinging out behind a turn must not carry the camera through the
    // netting or into the trees: it stays on the piste, or no further out
    // than the rider, and looks at them from there.
    const mid=c.center(-z),out=x-mid
    x=mid+sign(out)*within(abs(out),max(c.half(-z)+.15,abs(r.x-c.center(r.d))))
    // Glade trunks, and with scenery loaded every chalet, rock and tree a rider can reach (solids.js).
    const trunks=c.solids?.view||c.trees
    if(trunks?.length){
      x+=glide(s,m,'dodge',dodge(trunks,x,-z,.9,s.trunks??=new Map()),12,dt)
      // Limit sudden reversals in the avoidance spring. The final clearance
      // pass can still move the camera further if solid geometry requires it.
      if(dt>0&&m.lastX!=null){
        const step=dt*34+abs(r.x-m.lastRider)
        x=clamp(x,m.lastX-step,m.lastX+step)
      }
      // and if a trunk still comes too close, step out of it there and then.
      x+=dodge(trunks,x,-z,.35,s.trunkSides??=new Map())
    }
    m.lastX=x;m.lastRider=r.x
    const reach=hypot(r.x-x,r.d+z),floor=c.heightAt(x,-z)
    const h=(far?3.32:2.16)+k*.28
    const absorbed=c.moguls?r.bump*c.moguls.height*.74:0
    // Riding a little below the slope line shows the pitch falling away.
    let targetY=max(r.ground-absorbed+s.extraY+h+back*tan(slope.chase*tilt),floor+1.45)
    // A lip or the crest of a roller between the two must not hide the rider.
    for(const u of [.4,.7])targetY=max(targetY,(c.heightAt(mix(x,r.x,u),mix(-z,r.d,u))+.35-(r.y+.9)*u)/(1-u))
    const rate=c.moguls?10:21
    const y=max(glide(s,m,'camY',targetY,rate,dt)+lift,floor+1.33)
    v.x=x;v.y=y;v.z=z
    // Aim at where the rider is on the whole, not at every ripple under the
    // skis, so they ride the bumps and the horizon stays put.
    const dir=atan((y-lift-glide(s,m,'seenY',r.y,rate,dt)-.90)/reach)-(portrait?.105:.111)
    // Look a little ahead of the rider into the turn.
    // (Down or on foot: by where they face, whichever turn they are on.)
    const lead=s.calm?0:clamp(.25*(fell?sin(heading-a):r.yaw-a),-.09,.09)
    // (slope.lift can raise the aim on steeps; at 0 the skis stay clear of the speed dial on phones.)
    v.pitch=-dir+slope.lift*tilt+.003*rough*sin(t*6.7+2)
    v.yaw=-atan2(r.x-x,r.d+z)-lead
    v.roll=-lean*(.04+.035*k)+.0025*rough*sin(t*5.1)
    v.y+=.02*rough*(sin(t*8.3)+.5*sin(t*12.7+1))
    v.fov=(far?61:55)+6*k+5*open+(1-ratio)*15
  }
  return v
}
