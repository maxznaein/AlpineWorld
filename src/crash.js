// Falls, getting back up and fetching the gear.
//
// physics.js starts a fall through tumble(r,side,emit,how) -> begin() and,
// while the rider is down, runs step() at the top of every tick and slide()
// after the speed update; skid() is where the body points against its slide.
// pose() turns the same state into targets for the figure (stance.js reads
// it, rider.js draws it). Pure: no three.js, no clock, seeded from the state.
//
//   how = {kind:'tree'|'bank'|'solid'|'person'|'land'|'ice'|'scripted',
//          speed:<m/s at impact>, dir:'front'|'back'|'side'}  (all optional)
//
// A fall runs in this order (r.crash.phase):
//   grab    still on the feet, arms out, fighting for balance (values.grab s)
//   fall    going down onto the snow (values.drop s)
//   roll    a tumble: over and over while there is speed to roll on
//   slide   on the snow, slowing; a fall over the tips rolls once onto the
//           back, one with the skis still on comes round onto the hip
//   rest    lying still; a press (or Quick recovery) starts the get-up
//   strap   board: the back binding done up again
//   up      sit up, bring the skis across the hill below the hips, push up
//   walk    on foot to a ski that came off
//   clickin snow knocked off the sole, toe in, heel stamped down
//   turn    a look up the hill, then round to face down it and away
// r.crash while down:
//   kind    skis: forward back side tumble; board: toe heel tumble
//   gear    loose skis [{side,x,d,y,yaw,pitch,bank,v,spin,on,held,h,brake}] (none on a board)
//   strap   board: the back binding has to be done up again
// Nothing happens without the player: a press gets the rider up and, on foot,
// sets them walking; a control held hurries each part. o.quickup (the Quick
// recovery setting) or r.quickup (set for lessons) stands the rider up and
// brings the gear back without input, as quickly as it always did.
import {contact,body as person} from './solids.js'
const {abs,sin,cos,atan,atan2,hypot,max,min,PI,floor,ceil,sign}=Math
const TAU=2*PI
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v
const mix=(a,b,t)=>a+(b-a)*t
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t)}
const wrap=a=>((a+PI)%TAU+TAU)%TAU-PI
const hash=(a,b=0)=>{const s=sin(a*12.9898+b*78.233)*43758.5453;return s-floor(s)}

export const values={
  release:12.5,   // m/s: a forward fall this fast opens a binding
  both:17,        // m/s: and both of them
  tumble:19,      // m/s: faster than this a fall rolls over
  obstacle:22,    // m/s: a tree or a wall is a fall forward below this
  strap:17,       // m/s: a board slam this fast pops the back strap
  reach:6,        // m: furthest a loose ski comes to rest from where the rider stops
  walk:1.5,       // m/s on foot across or down the slope, hurrying (a control held)
  climb:.95,      // m/s side-stepping straight up it, hurrying
  stroll:.25,     // share of that pace when the rider is left to walk by themselves
  wait:.9,        // s lying still on the snow before a press counts
  hold:.15,       // s a press has to be held to get up (a tap of jump is enough)
  quick:.75,      // s on the snow before Quick recovery stands the rider up
  up:3.6,         // s to sit up, bring the skis across below the hips and push up
  upLoose:2.6,    // s to get to the feet with a ski off (nothing to bring round)
  upBoard:2.2,    // s for a board rider to rock up over the edge
  quickUp:1.35,   // s to get up under Quick recovery
  strapTime:1.5,  // s to do the strap up
  click:8,        // s to knock the snow off the sole, put the toe in and stamp the heel down
  turn:1.2,       // s to look up the hill and come round to face down it
  turnLoose:2.6,  // s for it after fetching a ski: a proper look up the hill first
  quickTurn:.5,   // s for that under Quick recovery
  hurry:[1.6,4,2],// with a control held: how many times faster up, clickin and turn go
  say:2.6,        // s between reminders while the game waits for the player
  grab:.42,       // s of fighting for balance before going down
  grabHit:.3,     // s of it off a tree, a wall or a person
  drop:.5,        // s from the feet to the snow
  round:1.1,      // s for a fall forward with the skis on to come round onto the hip
  plough:.004,    // 1/m: drag of a body pushing snow, times speed squared
  dig:[3.5,7.5],  // s sliding before the rider starts to dig in, and has
  arrest:3.2,     // m/s2 that digging in holds back over and above the slope
  long:11,        // s sliding after which anything stops
  rollOut:8.5,    // m/s: slower than this a tumble stops rolling and slides
  rollTime:3.6,   // s: and it never rolls for longer than this
  ski:[4.4,5],    // m/s2 a loose ski is held back: sliding on its brake arms, and more as they dig in
  fetch:3.5       // m/s a ski slides the last of the way to where it can be reached
}
// How hard each way of lying in the snow holds the body back (m/s2), before
// the snow it ploughs (values.plough) and digging in (values.dig).
const body={forward:4.4,back:4.2,side:4.3,tumble:4.3,toe:4.5,heel:4.2}

export function choose(board,how={},r={},side=1){
  const speed=how.speed??r.speed??0,cause=how.kind||(r.ice>.4?'ice':'bank')
  let dir=how.dir
  if(!dir){
    if(cause==='land'){
      // Short of the spin the rider lands across and goes onto the hip;
      // otherwise it is a sit-back onto the tails or the heel edge.
      const left=(r.spin||0)-PI*Math.round((r.spin||0)/PI)
      dir=abs(left)>.6?'side':'back'
    }else if(cause==='bank')dir=speed>14?'front':'side'
    else if(cause==='ice')dir='side'
    else dir='front'
  }
  const limit=cause==='tree'||cause==='solid'||cause==='person'?values.obstacle:cause==='bank'?values.tumble+3:cause==='land'?15:cause==='scripted'?14:values.tumble
  if(speed>=limit)return 'tumble'
  if(!board)return dir==='front'?'forward':dir==='back'?'back':'side'
  if(dir==='front')return 'toe'
  if(dir==='back')return 'heel'
  // On a board the hip it goes onto is the toe side or the heel side.
  return side*(r.switch?-1:1)>0?'toe':'heel'
}

export function begin(r,side=1,how={}){
  const board=!!r.board,speed=how.speed??r.speed??0
  const kind=choose(board,how,r,side)
  const seed=hash(r.falls+1,r.d*.37+r.x)
  const hit=how.kind==='tree'||how.kind==='solid'||how.kind==='person'
  // grab: s of balance grab; slid: s on the snow; over: goes over the tips and
  // rolls once onto the back; done: when that roll ended; across: 0..1 the
  // skis brought round across the hill to get up; go: set walking by a press;
  // span: s the get-up takes; look: -1 or 1, the side the hill is on in `turn`;
  // loose: a ski was still running when the rider stopped; round: 0..1 a fall
  // forward with the skis still on comes round onto the hip as it slides.
  const s=r.crash={kind,cause:how.kind||'',speed,side:side||1,phase:'grab',t:0,age:0,
    roll:0,rest:0,press:0,said:-9,yaw:r.yaw,stride:0,target:-1,gear:[],strap:false,seed,walked:0,
    grab:hit?values.grabHit:values.grab,slid:0,over:false,done:0,across:0,go:0,span:values.up,look:0,quick:false,loose:false,round:0}
  if(board){
    s.strap=kind==='tumble'||speed>=values.strap
    return s
  }
  // A forward fall at speed opens a binding, a fast one both; a tumble
  // always throws both. They stay on the boots (held) through the balance
  // grab and let go as the body goes down: the heels release and the rider
  // goes over the tips; in a tumble the second is thrown a moment later.
  const n=kind==='tumble'?2:kind==='forward'&&speed>=values.release?(speed>=values.both?2:1):0
  const first=seed<.5?-1:1
  for(let i=0;i<n;i++){
    const k=i?-first:first,h=hash(seed*91+i,k)
    s.gear.push({side:k,x:r.x,d:r.d,y:r.y,yaw:r.yaw,pitch:0,bank:0,dir:r.yaw,v:0,spin:0,on:false,
      held:true,at:s.grab+i*(kind==='tumble'?.25+.4*h:.1),luck:h,h:0,vy:0,tip:0,flip:0,t:0,brake:0,
      turn:h<.5?-1:1,leash:values.reach*(i?.42+.25*h:.7+.3*h),tx:r.x,td:r.d,cut:false})
  }
  s.over=n>0&&kind==='forward'
  return s
}

const moving=s=>s.phase==='grab'||s.phase==='fall'||s.phase==='roll'||s.phase==='slide'
const loose=s=>s.gear.filter(g=>!g.on)
// The rest angle a roll settles to: on the back for a skier, sat on the
// heel side for a board. A roll only ever carries on forwards into it.
// Skis go head over heels (about x) onto the back; a board rolls over its
// toe edge (about z) and comes up sat on the heel side.
const restRoll=board=>board?TAU-.35:PI*1.5
function lie(g,c){
  const L=.9,sx=sin(g.yaw),cx=cos(g.yaw),ground=c.heightAt(g.x,g.d)
  g.y=ground+(g.h||0)
  g.pitch=-atan((c.heightAt(g.x-sx*L,g.d-cx*L)-c.heightAt(g.x+sx*L,g.d+cx*L))/(2*L))+(g.tip||0)
  g.bank=atan((c.heightAt(g.x+cx*.3,g.d-sx*.3)-c.heightAt(g.x-cx*.3,g.d+sx*.3))/.6)
}
// The way straight down the hill at a spot, as a heading.
const fallLine=(c,x,d)=>atan2(c.heightAt(x-.5,d)-c.heightAt(x+.5,d),c.heightAt(x,d-.5)-c.heightAt(x,d+.5))
// The walk goes straight to the ski, so a ski that went under a net, behind
// a chalet or a cannon or into the forest edge is left where that line
// meets it, on the near side. A pole only bends and a person steps aside.
const firm=o=>o.kind!=='pole'&&o.kind!=='person'
function into(c,x,d){
  let most=0
  for(const t of c.trees||[])if(abs(t.d-d)<t.r+1)most=max(most,t.r+.4-hypot(x-t.x,d-t.d))
  for(const o of c.solids||[])if(abs(o.d-d)<o.R+1&&firm(o))most=max(most,contact(o,x,d,person+.05)?.pen||0)
  return most
}
// Move a loose ski to (x,d) if the snow is open there: inside the run and
// short of the finish, and not into a trunk or anything solid. 0 when it
// went, 1 when the side of the run held it, 2 when something was in the
// way and it stayed where it was.
function shift(g,c,x,d){
  d=clamp(d,1,c.length-4)
  const mid=c.center(d),w=c.half(d)+2.4,inside=clamp(x,mid-w,mid+w)
  const now=into(c,g.x,g.d)
  if(into(c,inside,d)>(now>0?now:0))return 2
  g.x=inside;g.d=d
  return inside===x?0:1
}
// Off the boot: thrown clear with most of the rider's speed, turning over.
function release(g,s,r){
  const h=g.luck,later=s.gear.indexOf(g)>0,head=r.yaw+(r.skid||0)
  g.held=false
  g.x=r.x+cos(head)*g.side*.19;g.d=r.d-sin(head)*g.side*.19
  g.yaw=head
  g.dir=r.yaw+(h-.5)*.7
  g.v=r.speed*(later?.85+.15*h:.7+.25*h)
  g.spin=(h-.5)*9
  g.vy=s.kind==='tumble'?2.2+2*h:1+.8*h
  g.h=.05
  // A thrown ski turns right over before it lands; a heel that lets go only kicks up.
  g.flip=(hash(h,7)<.5?-1:1)*(s.kind==='tumble'?TAU:.5)/(2*g.vy/9.81)
  g.t=0
}
// A loose ski, every tick. In the air it turns over; back on the snow the
// brake arms drop and dig in, it swings across the hill and stops. While
// the rider still slides, one left further behind than its leash lets go
// again and slides on down after them; once they have stopped, it slides
// the last of the way to where they can walk to it (settle). It is never
// moved any other way: it is drawn where it lies until it is on the boot.
function ski(g,s,r,c,dt){
  if(g.on)return
  if(g.held){
    g.x=g.tx=r.x;g.d=g.td=r.d;g.y=r.y;g.yaw=g.dir=r.yaw
    if(s.age<g.at)return
    release(g,s,r)
  }
  // While the rider still slides, a ski being left behind up the hill lets
  // go again and runs on down after them, the faster the further back it is.
  const bx=r.x-g.x,bd=r.d-g.d,back=hypot(bx,bd)
  if(moving(s)&&!g.h&&back>.5*g.leash&&bx*sin(g.dir)+bd*cos(g.dir)>0){
    const follow=r.speed*smooth(.5,1,back/g.leash)
    if(follow>g.v){g.v=follow;g.dir+=wrap(atan2(bx,bd)-g.dir)*clamp(dt*4)}
  }
  const sx=sin(g.dir),cx=cos(g.dir)
  g.cut=false
  if(g.h>0){
    g.vy-=9.81*dt
    g.h=max(0,g.h+g.vy*dt)
    if(shift(g,c,g.x+sx*g.v*dt,g.d+cx*g.v*dt))g.v=0
    g.yaw+=g.spin*dt
    g.tip+=g.flip*dt
    if(!g.h){g.v*=.85;g.tip=wrap(g.tip)}
  }else{
    g.t+=dt
    g.tip*=1-clamp(dt*12)
    // The brake arms drag from the start and dig right in as it slows, or
    // within a few seconds whatever the slope.
    const dig=g.brake=max(1-smooth(1,4,g.v),smooth(1.5,4,g.t))
    if(g.v>0){
      const along=(c.heightAt(g.x-sx*.45,g.d-cx*.45)-c.heightAt(g.x+sx*.45,g.d+cx*.45))/.9
      g.v=max(0,g.v+(9.81*along/hypot(1,along)-values.ski[0]*(.85+.5*g.luck)-values.ski[1]*dig-.004*g.v*g.v)*dt)
      if(shift(g,c,g.x+sx*g.v*dt,g.d+cx*g.v*dt))g.v=0
      g.cut=g.v>0
    }
    // One arm catches first: it swings round across the hill and holds there.
    const line=fallLine(c,g.x,g.d)+g.turn*PI/2
    g.yaw+=.4*g.spin*dt*(1-dig)+wrap(line-g.yaw)*clamp(dt*5*dig)
  }
  if(moving(s)||g.v>0||g.h>0){
    // Never further from the rider than its leash while either still moves.
    const dx=g.x-r.x,dd=g.d-r.d,far=hypot(dx,dd)
    if(far>g.leash){
      // Held up by a trunk or a post, it works round it on the piste side.
      if(shift(g,c,r.x+dx*g.leash/far,r.d+dd*g.leash/far)>1&&moving(s))shift(g,c,g.x+(sign(c.center(g.d)-g.x)||1)*6*dt,g.d+sign(r.d-g.d)*2*dt)
      g.cut=!g.h
    }
    if(moving(s)){g.tx=g.x;g.td=g.d}
  }else{
    // Quick recovery brings it back to the feet as the rider gets up.
    if(s.quick&&s.phase==='up'){g.tx=r.x;g.td=r.d}
    const dx=g.tx-g.x,dd=g.td-g.d,far=hypot(dx,dd)
    if(far>1e-4){
      const k=min(1,values.fetch*(s.quick?3:1)*dt/far)
      g.x+=dx*k;g.d+=dd*k
      g.cut=true
    }
  }
  lie(g,c)
}
// Where the rider can walk to a ski that has stopped at (g.x,g.d): inside
// the run, short of the finish, not further than `reach` from the rider, out
// of the trunks, and on a straight walk from `from` (the rider, or the ski
// fetched first) that nothing solid is in. Into g.tx, g.td.
function keep(g,r,c,from=r){
  let x=g.x,d=g.d
  const dx=x-r.x,dd=d-r.d,far=hypot(dx,dd)
  if(far>values.reach){x=r.x+dx*values.reach/far;d=r.d+dd*values.reach/far}
  d=clamp(d,1,c.length-4)
  const mid=c.center(d),w=c.half(d)+2.4
  x=clamp(x,mid-w,mid+w)
  // Never in a trunk, where nobody could reach it.
  for(const t of c.trees||[]){
    if(abs(t.d-d)>3)continue
    const k=hypot(x-t.x,d-t.d)
    if(k<t.r+.7){const a=k>.01?atan2(x-t.x,d-t.d):PI/2;x=t.x+sin(a)*(t.r+.7);d=t.d+cos(a)*(t.r+.7)}
  }
  // Already up against something (a net the rider slid into): only going
  // further into it counts.
  const ex=x-from.x,ed=d-from.d,n=ceil(hypot(ex,ed)/.2),start=into(c,from.x,from.d)
  let u=0
  for(let i=1;i<=n;i++){
    if(into(c,from.x+ex*i/n,from.d+ed*i/n)>(start?start+.05:0))break
    u=i/n
  }
  g.tx=from.x+ex*u;g.td=from.d+ed*u
}
const spot={x:0,d:0}
// The rider has stopped. Every loose ski within reach; the second one from
// where the first will be, and that is the one the walk goes to first.
function settle(s,r,c){
  const off=loose(s)
  for(const g of off){if(g.held)release(g,s,r);keep(g,r,c)}
  if(off.length<2)return
  const [a,b]=hypot(off[0].tx-r.x,off[0].td-r.d)<=hypot(off[1].tx-r.x,off[1].td-r.d)?off:[off[1],off[0]]
  spot.x=a.tx;spot.d=a.td
  keep(b,r,c,spot)
  s.target=s.gear.indexOf(a)
}
function go(s,phase){s.phase=phase;s.t=0;s.press=0}
function say(s,emit,text){s.said=s.age;emit('prompt',text)}
function next(r,s,emit,c){
  const off=loose(s)
  if(off.length){
    go(s,'walk')
    say(s,emit,off.length>1?'Walk to your skis: hold any control':'Walk to your ski: hold any control')
  }else{
    // Which side the hill is on, for the look up it before setting off.
    const a=wrap(s.yaw+(r.skid||0)-atan((c.center(r.d+20)-r.x)/20))
    s.look=abs(a)>.3?sign(a):s.side
    go(s,'turn')
  }
}

export function step(r,c,u,dt,emit=()=>{},o=null,manual=false){
  let s=r.crash
  // The story can put the rider down itself (saga.js sets r.down).
  if(!s)s=begin(r,r.downSide||1,{kind:'scripted',speed:r.speed})
  s.t+=dt;s.age+=dt
  r.down=max(r.down,1)
  const quick=s.quick=!!(r.quickup||o?.quickup),board=!!r.board
  const active=abs(u.steer||0)>.05||!!u.brake||!!u.tuck||!!u.jump
  for(const g of s.gear)ski(g,s,r,c,dt)
  // Caught on the hands with the skis still on, the legs swing on round and
  // the rider ends up on a hip, skis below, the way a hip slide does.
  if(s.kind==='forward'&&!s.over&&s.phase!=='grab'&&s.phase!=='fall')s.round=min(1,s.round+dt/values.round)
  switch(s.phase){
    case 'grab':
      if(s.t>=s.grab)go(s,'fall')
      break
    case 'fall':
      if(s.t>=values.drop)go(s,s.kind==='tumble'?'roll':'slide')
      break
    case 'roll':
      // Over and over while there is speed to roll on.
      s.roll+=dt*min(11,2+.55*r.speed)*(1-.4*smooth(0,1.6,s.t))
      if(r.speed<values.rollOut||s.t>values.rollTime){
        const at=restRoll(board)
        s.rest=at+TAU*ceil((s.roll-at)/TAU)
        go(s,'slide')
      }
      break
    case 'slide':
      if(s.kind==='tumble')s.roll=mix(s.roll,s.rest,clamp(dt*7))
      // Over the tips: on over the head and round onto the back, once.
      if(s.over&&s.roll<PI){
        s.roll=min(PI,s.roll+dt*(2.8+.12*r.speed))
        if(s.roll>=PI)s.done=s.t
      }
      if(s.stopped&&!(s.over&&s.roll<PI)){
        if(s.kind==='tumble')s.roll=s.rest
        s.yaw=r.yaw
        settle(s,r,c)
        s.loose=true
        go(s,'rest')
        if(!quick)say(s,emit,'Get up: press any control')
      }
      break
    case 'rest':
      // A ski still running when the rider stopped: where it can be reached
      // is worked out again until it has stopped too.
      if(s.loose){settle(s,r,c);s.loose=s.gear.some(g=>!g.on&&(g.v>0||g.h>0))}
      if(quick){if(s.t>=values.quick)up(r,s,emit)}
      else if(s.t>=values.wait){
        s.press=active?s.press+dt:0
        if(s.press>=values.hold||u.jump)up(r,s,emit)
        else if(s.age-s.said>values.say)say(s,emit,'Get up: press any control')
      }
      break
    case 'strap':
      if(s.t>=values.strapTime){s.strap=false;emit('clickin');go(s,'up')}
      break
    case 'up':
      s.t+=dt*((quick?s.span/values.quickUp:active?values.hurry[0]:1)-1)
      // Sat up with the skis on, they come round across the hill below the hips.
      if(!board&&!s.gear.length)s.across=smooth(.12,.5,s.t/s.span)
      if(s.t>=s.span){
        // Quick recovery brings the skis back to the feet.
        if(quick)for(const g of s.gear)g.on=true
        next(r,s,emit,c)
      }
      break
    case 'walk':{
      const off=loose(s)
      if(!off.length){next(r,s,emit,c);break}
      // One ski at a time: the nearest, or the one settle() said to fetch first.
      let g=s.gear[s.target]
      if(!g||g.on){
        let near=1e9
        for(const o of off){const k=hypot(o.x-r.x,o.d-r.d);if(k<near){near=k;g=o}}
        s.target=s.gear.indexOf(g);s.walked=0
      }
      const best=hypot(g.x-r.x,g.d-r.d)
      // However it went, a long way on foot ends at the ski.
      if(best<.32||s.walked>3*values.reach+6){go(s,'clickin');say(s,emit,'Click in');break}
      // A press sets them walking; held, they hurry.
      if(active)s.go=1
      if(quick||s.go){
        // Turn to face it, then across or down the hill at walking pace and
        // up it a sidestep at a time. The heading only ever turns, never jumps.
        const err=wrap(atan2(g.x-r.x,g.d-r.d)-s.yaw),hurry=quick||active?1:values.stroll
        s.yaw+=clamp(err,-5*hurry*dt,5*hurry*dt)
        const climb=(c.heightAt(g.x,g.d)-c.heightAt(r.x,r.d))/max(.5,best)
        const pace=mix(values.walk,values.climb,smooth(0,.35,climb))*hurry*smooth(0,.4,s.t)*max(0,cos(err))
        const k=min(best-.3,pace*dt)/best
        r.x+=(g.x-r.x)*k;r.d+=(g.d-r.d)*k
        s.walked+=pace*dt
        s.stride+=max(pace,.4)*dt*4.4
      }else if(s.age-s.said>values.say)say(s,emit,loose(s).length>1?'Walk to your skis: hold any control':'Walk to your ski: hold any control')
      break
    }
    case 'clickin':{
      const g=s.gear[s.target],rate=active?values.hurry[1]:1
      s.t+=dt*(rate-1)
      if(g&&!g.on){
        // Square up along the ski and step across so the boot is over its
        // binding; a ski the walk never reached comes the last of the way.
        s.yaw+=clamp(wrap(g.yaw-s.yaw),-3*rate*dt,3*rate*dt)
        const x=g.x-cos(s.yaw)*g.side*.13,d=g.d+sin(s.yaw)*g.side*.13,far=hypot(x-r.x,d-r.d),k=clamp(4*rate*dt)
        if(far<.6){r.x+=(x-r.x)*k;r.d+=(d-r.d)*k}
        else{g.tx=r.x+cos(s.yaw)*g.side*.13;g.td=r.d-sin(s.yaw)*g.side*.13}
        // Snow off the sole, toe in, and the heel goes down.
        if(s.t>=values.click*.8){g.on=true;emit('clickin')}
      }
      if(s.t>=values.click)next(r,s,emit,c)
      break
    }
    case 'turn':{
      // A look up the hill, then round to face back down the run (unwinding
      // whatever turning the walk did, so the heading the camera follows
      // never jumps) and push off.
      const span=s.gear.length&&!quick?values.turnLoose:values.turn
      const ahead=atan((c.center(r.d+20)-r.x)/20),rate=quick?values.turn/values.quickTurn:active?values.hurry[2]:1
      s.t+=dt*(rate-1)
      if(s.t>=span*.4)s.yaw+=clamp(ahead-s.yaw,-5*rate*dt,5*rate*dt)
      if(s.t>=span&&abs(ahead-s.yaw)<.03){
        finish(r,s,ahead)
        // Without the steering assist nothing pushes a stopped rider.
        if(manual)emit('prompt','Hold Tuck to push off')
      }
      break
    }
  }
}
function up(r,s,emit){
  emit('getup')
  // With a ski off there is nothing to bring round: straight to the feet.
  s.span=r.board?values.upBoard:loose(s).length?values.upLoose:values.up
  if(s.strap){go(s,'strap');emit('prompt','Strap back in');return}
  go(s,'up')
}
function finish(r,s,ahead){
  r.crash=null;r.down=0
  r.yaw=ahead;r.skid=0;r.turn=0;r.speed=0;r.wobble=max(r.wobble,.25)
  r.struck=-1
}

// The speed while down. Through the balance grab the skis still run. Then
// gravity along the slope against a body on the snow: the snow it lies in
// and ploughs (more the faster it goes, and more tumbling), and after a
// few seconds the rider digging in, which holds on any slope. Off the snow
// (resting, getting up, on foot) the rider does not move with the slope.
export function slide(r,speed,along,dt){
  const s=r.crash
  if(!s)return
  if(moving(s)&&r.contact!==false){
    const g=9.81*along/hypot(1,along)
    let a
    if(s.phase==='grab')a=g-(s.kind==='forward'||s.kind==='tumble'?1:2.2)-.004*speed*speed
    else{
      const down=s.phase==='fall'?clamp(s.t/values.drop):1,rolling=s.phase==='roll'?1.5:1
      if(s.phase!=='roll')s.slid+=dt
      a=g-down*rolling*(body[s.kind]+values.plough*speed*speed)
        -smooth(values.dig[0],values.dig[1],s.slid)*(values.arrest+max(0,g))-(s.slid>values.long||s.age>20?8:0)
    }
    r.speed=clamp(speed+a*dt,0,43)
    s.stopped=s.phase==='slide'&&s.t>.25&&r.speed<.5
    if(s.stopped)r.speed=0
  }else if(r.contact!==false){
    r.speed=0
    r.yaw=s.yaw
  }
}
// Where the body points against its slide (r.skid): a hip slide goes
// sideways, a board comes across the hill into it, the rest go straight.
// To get up, a skier brings the skis round across the hill (s.across) and
// stands there for the look up it, then lets the tips drop.
export function skid(r){
  const s=r.crash
  if(!s)return 1.22*(r.downSide||1)
  if(s.phase==='walk'||s.phase==='clickin')return 0
  const rev=r.switch?-1:1
  let a=0
  if(s.kind==='side')a=1.22*s.side
  else if(s.kind==='forward'&&!s.over)a=1.22*s.side*smooth(0,1,s.round)
  else if(s.kind==='toe')a=PI/2*rev
  else if(s.kind==='heel'||(s.kind==='tumble'&&r.board))a=-PI/2*rev
  if(s.phase==='grab')return .7*a*smooth(0,s.grab,s.t)
  if(!r.board)a=mix(a,1.22*s.side,s.across)
  if(s.phase==='turn')return r.board?0:a*(1-smooth(.4,.9,s.t/values.turn))
  return a
}

// Key poses, in the figure's own frame before its spin: x right (a board
// rider's toes), y up off the snow, -z forward (the board's nose).
//   hip     where the pelvis goes
//   torso   [pitch forward, bend (about z: + leans toward -x), twist]
//   hand    [left, right] palm targets
//   knee    [x,y,z,out]: the way the knees point, out mirrored per leg
//   ax az   the whole figure laid over about x (- goes over the front)
//           and about z (- goes over onto the toes), about pivot
//   head    its pitch; elbow: 0 the elbows hang as they do standing, 1 they
//           point up off the snow as they do lying
const key=(hip,torso,hand,knee,ax=0,az=0,pivot=[0,0,0],head=0,elbow=1)=>({hip,torso,hand,knee,ax,az,pivot,head,elbow})
const B=-1.18 // a board rider's chest faces the toes
// One hand each side of the figure: `a` on the side o, `b` on the other.
const hands=(o,a,b)=>o>0?[[-b[0],b[1],b[2]],[a[0],a[1],a[2]]]:[[-a[0],a[1],a[2]],[b[0],b[1],b[2]]]
// Standing on foot, and the two ways up for a skier: with the skis on, sat
// on the uphill hip beside them and pushed up over them off the uphill
// hand; with a ski off, sat up, feet drawn under, and up out of a squat.
const afoot=key([0,.97,.02],[.14,0,0],[[-.27,.84,-.2],[.27,.84,-.2]],[0,.3,-1,.05],0,0,[0,0,0],0,0)
const squat=key([0,.46,.14],[.72,0,0],[[-.32,.3,-.34],[.32,.3,-.34]],[0,.45,-1,.14],0,0,[0,0,0],-.2,.2)
const sat=o=>key([.46*o,.15,.1],[.42,-.12*o,.3*o],hands(o,[.9,.05,.32],[.1,.5,-.32]),[-.28*o,.9,-.5,.06],0,0,[0,0,0],-.1,.6)
const pushed=o=>key([.2*o,.56,.02],[.78,-.1*o,.16*o],hands(o,[.64,.05,-.02],[.16,.52,-.4]),[-.1*o,.5,-1,.08],0,0,[0,0,0],-.25,.3)
function keys(kind,board,s){
  const o=s.side
  switch(kind){
    case 'side':return {
      reel:key([.24*o,.72,.06],[.12,-.42*o,.1*o],hands(o,[.9,.42,-.05],[.75,1.55,-.1]),[-.25*o,.5,-1,.06],0,0,[0,0,0],0,.2),
      rest:key([.52*o,.13,.12],[.2,-1.2*o,.35*o],o>0?[[.3,.3,-.25],[.95,.05,.15]]:[[-.95,.05,.15],[-.3,.3,-.25]],[-.4*o,.7,-.6,.05],0,0,[0,0,0],.2),
      sit:sat(o),push:pushed(o)}
    case 'back':return {
      reel:key([0,.6,.3],[-.32,0,0],[[-.85,1.5,-.15],[.85,1.5,-.15]],[0,.5,-1,.1],0,0,[0,0,0],.2,.2),
      rest:key([0,.13,.6],[-.55,0,0],[[-.38,.05,.95],[.38,.05,.95]],[0,1,-.2,.14],0,0,[0,0,0],-.25),
      sit:sat(o),push:pushed(o)}
    case 'forward':{
      const reel=key([0,.9,-.2],[.95,0,0],[[-.75,1.15,-.7],[.75,1.15,-.7]],[0,.3,-1,.1],0,0,[0,0,0],-.5,.2)
      // The skis stayed on: down onto the hands and knees, then round onto the hip.
      if(!s.over)return {reel,
        down:key([0,.6,-.3],[1.5,0,0],[[-.35,.05,-.85],[.35,.05,-.85]],[0,-.1,-1,.1],0,0,[0,0,0],-.4),
        rest:key([.52*o,.13,.12],[.2,-1.2*o,.35*o],o>0?[[.3,.3,-.25],[.95,.05,.15]]:[[-.95,.05,.15],[-.3,.3,-.25]],[-.4*o,.7,-.6,.05],0,0,[0,0,0],.2),
        sit:sat(o),push:pushed(o)}
      // Over the tips: a dive onto the chest, a roll over the head, and
      // onto the back, flat with both skis gone, knees up with one still on.
      return {reel,
        dive:key([0,.95,.02],[.1,0,0],[[-.32,1.55,-.25],[.32,1.55,-.25]],[0,.1,-1,.1],-PI/2,0,[0,.95,0],-.5),
        roll:key([0,.6,.05],[1.1,0,0],[[-.2,.55,-.45],[.2,.55,-.45]],[0,.3,-1,.1],0,0,[0,.6,-.2]),
        rest:s.gear.length>1?
          key([0,.93,0],[-.05,0,0],[[-.65,.9,.1],[.65,.9,.1]],[0,.2,-1,.08],PI/2,0,[0,.93,0],.2):
          key([0,.13,.62],[-1.25,0,0],[[-.6,.05,.8],[.6,.05,.8]],[0,1,-.25,.12],0,0,[0,0,0],.5),
        sit:key([0,.13,.45],[.35,0,0],[[-.42,.05,.45],[.42,.05,.45]],[0,1,-.3,.15],0,0,[0,0,0],0,.6),
        push:squat}
    }
    case 'tumble':
      if(board)return {
        reel:key([.2,.76,0],[.5,0,B],[[.3,1.25,-.62],[.3,1.25,.62]],[1,.3,0,.05],0,0,[0,0,0],0,.2),
        roll:key([-.15,.5,0],[.9,0,B],[[.25,.55,-.25],[.25,.55,.25]],[.6,.3,0,.05],0,0,[0,.5,0]),
        rest:key([-.55,.14,0],[-.25,0,B],[[-.85,.05,-.25],[-.85,.05,.25]],[.6,1,0,.05],0,.35,[-.16,0,0],-.1),
        mid:key([-.2,.45,0],[.45,0,B],[[-.4,.05,-.2],[-.4,.05,.2]],[.6,.6,0,.05],0,.1,[-.16,0,0])}
      return {
        reel:key([0,.9,-.2],[.95,0,0],[[-.75,1.15,-.7],[.75,1.15,-.7]],[0,.3,-1,.1],0,0,[0,0,0],-.5,.2),
        roll:key([0,.6,.05],[1.1,0,0],[[-.2,.55,-.45],[.2,.55,-.45]],[0,.3,-1,.1],0,0,[0,.6,-.2]),
        rest:key([0,.93,0],[-.05,0,0],[[-.65,.9,.1],[.65,.9,.1]],[0,.2,-1,.08],PI/2,0,[0,.93,0],.2),
        sit:key([0,.13,.45],[.35,0,0],[[-.42,.05,.45],[.42,.05,.45]],[0,1,-.3,.15],0,0,[0,0,0],0,.6),
        push:squat}
    // On the knees: worked back from the snow through the lay over the toe
    // edge, so the shins lie on it and the hands are planted up the hill.
    case 'toe':return {
      reel:key([.2,.76,0],[.5,0,B],[[.3,1.25,-.62],[.3,1.25,.62]],[1,.3,0,.05],0,0,[0,0,0],0,.2),
      rest:key([-.12,.53,0],[-.33,0,B],[[.42,.8,-.25],[.42,.8,.25]],[1,.3,0,.05],0,-1.2,[.16,0,0],-.3),
      mid:key([-.05,.55,0],[-.1,0,B],[[.35,.75,-.25],[.35,.75,.25]],[1,.3,0,.05],0,-.75,[.16,0,0])}
    default:return {
      reel:key([-.28,.6,0],[-.2,0,B],[[-.05,1.3,-.7],[-.05,1.3,.7]],[.6,.6,0,.05],0,0,[0,0,0],.1,.2),
      rest:key([-.55,.14,0],[-.25,0,B],[[-.85,.05,-.25],[-.85,.05,.25]],[.6,1,0,.05],0,.35,[-.16,0,0],-.1),
      mid:key([-.2,.45,0],[.45,0,B],[[-.4,.05,-.2],[-.4,.05,.2]],[.6,.6,0,.05],0,.1,[-.16,0,0])}
  }
}
const arr=(o,n)=>o??=Array.from({length:n},()=>0)
function blend(a,b,t,o){
  for(const k of ['hip','torso','knee','pivot']){o[k]=arr(o[k],a[k].length);for(let i=0;i<a[k].length;i++)o[k][i]=mix(a[k][i],b[k][i],t)}
  o.hand??=[[0,0,0],[0,0,0]]
  for(let h=0;h<2;h++)for(let i=0;i<3;i++)o.hand[h][i]=mix(a.hand[h][i],b.hand[h][i],t)
  o.ax=mix(a.ax,b.ax,t);o.az=mix(a.az,b.az,t);o.head=mix(a.head,b.head,t);o.elbow=mix(a.elbow,b.elbow,t)
  return o
}
const copy=(a,o)=>blend(a,a,0,o)
// How much of a balance grab shows before the body goes down.
const reeling=.7

// The figure's targets for this moment of the fall, into out (reused).
//   on      0..1 how far the figure is in the fall pose rather than riding
//   side    the hip a skier slides on (+1 right), 0 when on neither
//   walk stride   stepping on foot; stomp/stompSide the boot lifted to step
//           into a ski, heel: 0..1 its toe in the binding and the heel still up
//   off     [left,right] a ski is off that foot; tracks: skis still cut the snow
//   look    radians the head turns to look up the hill before setting off
export function pose(r,out={}){
  const s=r?.crash
  out.on=0;out.walk=0;out.stomp=0;out.heel=0;out.side=0;out.tracks=false;out.look=0;out.elbow=1
  out.off=arr(out.off,2);out.off[0]=out.off[1]=0
  if(!s)return out
  const board=!!r.board,k=keys(s.kind,board,s),t=s.t
  for(const g of s.gear)if(!g.on&&!g.held)out.off[g.side>0?1:0]=1
  out.kind=s.kind;out.phase=s.phase
  out.side=s.kind==='side'?s.side*(r.switch?-1:1):s.kind==='forward'&&!s.over?s.side*(r.switch?-1:1)*smooth(0,1,s.round):0
  out.stride=s.stride
  const roll=s.kind==='tumble'
  // Turning over and over, laid about x on skis and about z on a board.
  const spin=a=>{out.ax=board?0:-a;out.az=board?-a:0}
  switch(s.phase){
    case 'grab':
      // Arms out and the body going the way of the fall, still on the feet.
      out.on=reeling*smooth(0,s.grab,t)
      copy(k.reel,out)
      out.tracks=true
      break
    case 'fall':{
      // From the feet to the snow, gathering pace as it goes; a board slam
      // overshoots onto the back and rocks forward again as it slides.
      const u=clamp(t/values.drop),v=u*u*(3-2*u)*u
      out.on=mix(reeling,1,smooth(0,.6,u))
      blend(k.reel,roll?k.roll:s.over?k.dive:k.down||k.rest,v,out)
      if(roll)out.ax=out.az=0
      if(s.kind==='heel')out.az=1.1*v
      if(s.kind==='toe')out.az=-1.35*v
      out.tracks=s.kind==='side'
      break
    }
    case 'roll':out.on=1;copy(k.roll,out);spin(s.roll);break
    default:{
      out.on=1
      if(s.phase==='slide'||s.phase==='rest'||s.phase==='strap'){
        if(k.down)blend(k.down,k.rest,smooth(0,1,s.round),out)
        else copy(k.rest,out)
        if(roll&&s.phase==='slide'){
          // Uncurl into the lie as the roll runs out.
          const u=smooth(0,.5,s.t)
          blend(k.roll,k.rest,u,out)
          spin(s.roll)
        }
        if(s.over&&s.phase==='slide'){
          if(s.roll<PI){
            // Tucked through the roll over the head.
            blend(k.dive,k.roll,sin(s.roll),out)
            out.ax=-PI/2-s.roll
          }else{
            // On the back, head up the hill: arms down from over the head.
            const v=smooth(0,.45,s.t-s.done)
            blend(k.dive,k.rest,v,out)
            out.ax=mix(PI/2,k.rest.ax,v)
          }
        }
        if(s.kind==='heel'&&s.phase==='slide')out.az=mix(1.1,k.rest.az,smooth(.05,.7,s.t))
        if(s.kind==='toe'&&s.phase==='slide')out.az=mix(-1.35,k.rest.az,smooth(0,.4,s.t))
        out.tracks=(s.kind==='side'||!!k.down)&&s.phase==='slide'
        if(s.phase==='slide'){
          // The snow knocks a sliding body about, less as it slows.
          const a=clamp(r.speed/9)*(board?.5:1),w=s.age*8.3+s.seed*9
          out.torso[0]+=.09*a*sin(w)
          out.head+=.12*a*sin(w*1.3+1)
          out.hand[0][1]+=.14*a*(.5+.5*sin(w*.9+2));out.hand[1][1]+=.14*a*(.5+.5*sin(w*1.1+4))
          out.knee[1]+=.2*a*sin(w*.7+3)
        }
        if(s.phase==='strap'){
          // Sat on the snow, the back hand goes down to the back binding.
          const u=sin(PI*clamp(t/values.strapTime))
          out.hand[1][0]=mix(out.hand[1][0],-.02,u);out.hand[1][1]=mix(out.hand[1][1],.24,u);out.hand[1][2]=mix(out.hand[1][2],.3,u)
          out.torso[0]=mix(out.torso[0],.55,u)
          out.hip[0]=mix(out.hip[0],-.4,u)
          out.az=mix(out.az,.2,u)
        }
      }else if(s.phase==='up'){
        const u=clamp(t/s.span)
        if(board){
          // Into the push-up position, then up off the snow.
          if(u<.5)blend(k.rest,k.mid,smooth(0,.5,u),out)
          else{copy(k.mid,out);const v=smooth(.5,1,u);out.on=1-v;out.ax*=1-v;out.az*=1-v}
        }else if(u<.45)blend(k.rest,k.sit,smooth(0,.34,u),out)   // sit up; the skis come round
        else if(u<.72)blend(k.sit,k.push,smooth(.45,.72,u),out)   // over the feet, off the uphill hand
        else{copy(k.push,out);out.on=1-smooth(.72,1,u)}            // and up
      }else{
        // On foot, or stood by the ski: upright over the feet, poles in hand.
        copy(afoot,out)
        if(s.phase==='walk'){
          // A rider on foot steps; the springs in rider.js ease it in.
          out.on=smooth(0,.3,t)
          out.walk=1
        }else if(s.phase==='clickin'){
          // The boot comes up and is knocked twice to shed the snow, goes
          // toe first into the binding, and the heel is stamped down.
          const g=s.gear[s.target],u=clamp(t/values.click),o=g?.side||1,i=o>0?1:0
          out.stompSide=o
          const knock=smooth(.04,.14,u)*(1-smooth(.46,.56,u))
          out.stomp=1.6*knock+.5*smooth(.56,.64,u)*(1-smooth(.76,.8,u))
          out.heel=smooth(.5,.62,u)*(1-smooth(.76,.8,u))-.5*knock*sin(u*TAU*9)
          // The hand on that side goes down to it with the pole.
          out.hand[i][0]=mix(out.hand[i][0],.3*o,knock);out.hand[i][1]=mix(out.hand[i][1],.6,knock);out.hand[i][2]=mix(out.hand[i][2],-.3,knock)
          out.torso[0]+=.3*knock+.12*out.heel
          out.torso[1]=.14*o*knock
          out.head=-.35*smooth(.02,.12,u)*(1-smooth(.82,.95,u))
        }else{
          // Stood up: the look up the hill, and the pose eases back to riding.
          const u=clamp(t/(s.gear.length&&!s.quick?values.turnLoose:values.turn))
          out.on=.7*(1-smooth(.35,.8,u))*smooth(0,.12,u)
          out.look=-1.15*s.look*smooth(0,.25,u)*(1-smooth(.45,.8,u))
        }
      }
    }
  }
  return out
}
