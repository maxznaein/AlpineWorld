// What people near the rider make of them, on High and Ultra (folk.js mind()): they lean or step back from somebody fast, hold a hand up
// against the snow, clap, whistle or cheer at a big jump and call out to a rider who stays down. Everybody in their own way and not every
// time. Heads, arms and one foot only: nobody stands anywhere else for it, so nobody is ever in the way. Pure and three-free.
import {clamp,smooth} from './trails.js'
import {trait} from './crowd-people.js'
const {sin,cos,hypot,abs,atan2,max,min,floor,sign}=Math
const wrap=x=>atan2(sin(x),cos(x)),to=(x,y,step)=>x+clamp(y-x,-step,step)
const BIG=1.05,HIGH=1.7,CROWD=42 // seconds in the air or metres over the snow; how far off they still cheer

// What the rider has done lately, asked once a picture. `e` is kept by the course.
export function deeds(e,r,t){
  if(!(t>=e.t))Object.assign(e,{t,air:0,high:0,jump:-99,x:0,d:0,down:0,fell:-99,pace:0})
  const dt=min(.1,t-e.t),down=r.down>0||!!r.crash
  e.t=t
  if(down&&!e.down&&e.pace>9)e.fell=t
  e.down=down?e.down+dt+1e-6:0;e.pace=r.speed
  if(!r.contact){e.air=max(e.air,r.air||0);e.high=max(e.high,r.jump||0)}
  else if(e.air){
    if((e.air>BIG||e.high>HIGH)&&!down){e.jump=t;e.x=r.x;e.d=r.d}
    e.air=e.high=0
  }
  return e
}
// What person `a`, drawn as `q`, does about it at time t: sets q.back, guard, clap, whistle, call ... and returns how much it takes them up, 0..1.
export function feel(q,a,r,e,t,dt){
  // Another meeting, another mood.
  if(!(abs(t-q.met)<5))q.mood=floor(t)
  q.met=t
  const own=k=>trait(.713*a.i+.37*q.mood,k),dx=q.x-r.x,dd=q.d-r.d,far=hypot(dx,dd),v=r.speed||0,down=e.down>0
  const stands=q.speed<.1&&!q.down&&!q.lie&&!(q.sit>.3)&&q.off<2,feet=stands&&!q.seat&&!q.kneel&&!q.tow&&!q.ride,full=!!(a.prop||a.tool||q.foot||q.drink)
  let scared=0,snow=0
  if(stands&&v>3.5&&!down&&far<24){
    const sx=sin(r.yaw),sd=cos(r.yaw),along=dx*sx+dd*sd,off=dx*sd-dd*sx,side=abs(off)
    // Off to the side of the rider's line, whichever they are on.
    if(feet&&v>6&&side<3.5&&along<.95*v&&along>-.4*v&&!(r.jump>2)&&own(90)>.2){
      scared=1
      if(q.back<.05){
        const s=side>.05?sign(off):1,twist=a.pose==='board'?1.25:0
        q.nerve=(.55+.45*own(91))*smooth(5,11,v)*smooth(4,1.8,side);q.from=wrap(atan2(-s*sd,-s*sx)-q.yaw-twist)
      }
    }
    // What a skidding ski throws goes ahead and to the outside of the turn.
    const throws=r.contact?max(r.slip||0,abs(r.skid||0)):0
    if(throws>.35&&far<min(6.5,1.5+.33*v)&&along>-1&&(throws>.7||-off*sign(r.edge||0)>-.5)&&own(92)>.12)snow=1
  }
  q.back=to(q.back,scared,dt*(scared?5:1.1))
  if(snow)q.snowed=t
  const since=t-q.snowed
  q.guard=to(q.guard,since>=0&&since<.45?1:0,dt*(snow?7:2.6))
  let brush=stands&&own(93)<.6?smooth(.9,1.4,since)*smooth(3.6,3,since):0
  // A big jump: at arm's length from each other in time, and some only look.
  let clap=0,cheer=0,whistle=0,wave=0,call=0,woe=0,seen=0
  const j=t-e.jump-.2-.6*own(94),long=2.4+2*own(95)
  if(stands&&j>0&&j<long&&hypot(e.x-q.x,e.d-q.d)<CROWD){
    const w=smooth(0,.35,j)*smooth(long,long-.6,j),way=own(96)
    seen=w
    if(way<.65&&(full||q.guard>.1))wave=way<.4?w:0
    else if(way<.3&&a.pose==='walk')clap=w
    else if(way<.5)whistle=w*smooth(-.9,-.6,sin(2.6*j+1.2))
    else if(way<.72)cheer=w
  }
  // Down: a hand on the helmet, and if they stay there, somebody calls to them, waits for an answer and calls again.
  const f=t-e.fell
  if(stands&&far<26&&f>0&&f<1.9&&!full&&own(99)<.4)woe=smooth(.15,.5,f)*smooth(1.9,1.4,f)
  const wait=1.8+1.4*own(97)
  if(stands&&e.down>wait&&far<32&&v<2&&!full&&own(98)<.55){const c=(e.down-wait)%6;call=smooth(0,.4,c)*smooth(2.8,2.3,c)}
  // Cut off (folk.js mindRider()): they shake their head at the rider, and one or the other lifts a pole.
  const g=q.cut,cross=g>=0?smooth(.9,1.3,g)*smooth(3.9,3.3,g):0
  q.shake=.4*cross*sin(8.2*g)
  if(cross&&own(89)<.4)wave=max(wave,cross*smooth(2.6,2,g))
  const w=max(clap,cheer,whistle,wave,call,woe,q.guard,.8*q.back*q.nerve,.9*brush)
  if(w>.01)for(const k of ['read','stamp','sip','pocket','fuss','bask','film','work','point'])q[k]*=1-min(1,1.4*w)
  q.clap=max(q.clap,clap);q.cheer=max(q.cheer,cheer);q.woe=max(q.woe,woe);q.wave=max(q.wave,wave);q.brush=max(q.brush,brush);q.whistle=whistle;q.call=call
  return max(w,seen,g>=0?smooth(.3,.7,g)*smooth(4.4,3.8,g):0)
}
