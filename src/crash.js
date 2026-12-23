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
// r.crash while down:
//   kind    skis: forward back side tumble; board: toe heel tumble
//   phase   fall roll slide rest strap up walk clickin turn
//   gear    loose skis [{side,x,d,y,yaw,pitch,bank,on,at}] (none on a board): where each is
//           drawn, and `at` {x,d,yaw,dir,v,spin} where it is for the rules (trail())
//   strap   board: the back binding has to be done up again
// o.quickup (the Quick recovery setting) or r.quickup (set for lessons)
// stands the rider up and brings the gear back without input.
import {contact,body as person} from './solids.js'
import {bound} from './offpiste.js'
const {abs,sin,cos,atan,atan2,hypot,max,min,PI,floor,ceil}=Math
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
  reach:6,        // m: furthest a loose ski is left from where the rider stops
  walk:1.5,       // m/s on foot across or down the slope
  climb:.95,      // m/s side-stepping straight up it
  wait:.4,        // s on the snow before a press counts
  hold:.15,       // s a press has to be held to get up (a tap of jump is enough)
  quick:.75,      // s on the snow before Quick recovery stands the rider up
  up:1.35,        // s to get up
  strapTime:1.5,  // s to do the strap up
  click:.6,       // s to step into a ski
  turn:.5,        // s to face down the hill again
  say:2.6         // s between reminders while the game waits for the player
}
// How hard each way of lying in the snow holds the body back (m/s²).
const body={forward:5.2,back:4.6,side:4.8,tumble:4.6,toe:5,heel:4.6}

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
  const s=r.crash={kind,cause:how.kind||'',speed,side:side||1,phase:'fall',t:0,age:0,
    roll:0,rest:0,press:0,said:-9,yaw:r.yaw,stride:0,target:-1,gear:[],strap:false,seed,walked:0}
  if(board){
    s.strap=kind==='tumble'||speed>=values.strap
    return s
  }
  // A forward fall at speed opens a binding, a fast one both; a tumble
  // always throws both. The ski that comes off first stays near the spot.
  const n=kind==='tumble'?2:kind==='forward'&&speed>=values.release?(speed>=values.both?2:1):0
  const first=seed<.5?-1:1
  for(let i=0;i<n;i++){
    const k=i?-first:first,h=hash(seed*91+i,k)
    const yaw=r.yaw+(h-.5)*.9
    const x=r.x+cos(r.yaw)*k*.2,d=r.d-sin(r.yaw)*k*.2
    s.gear.push({side:k,x,d,y:r.y,yaw:r.yaw,pitch:0,bank:0,on:false,
      at:{x,d,yaw:r.yaw+(h-.5)*1.6,dir:yaw,v:speed*(i?.55+.35*h:.15+.3*h),spin:(h-.5)*9}})
  }
  return s
}

const moving=s=>s.phase==='fall'||s.phase==='roll'||s.phase==='slide'
const loose=s=>s.gear.filter(g=>!g.on)
// The rest angle a roll settles to: on the back for a skier, sat on the
// heel side for a board. A roll only ever carries on forwards into it.
// Skis go head over heels (about x) onto the back; a board rolls over its
// toe edge (about z) and comes up sat on the heel side.
const restRoll=board=>board?TAU-.35:PI*1.5
// Out of the roll into it at about the pace of the roll, never a whip.
const unroll=(s,dt)=>{if(s.kind==='tumble')s.roll+=min((s.rest-s.roll)*7,6)*dt}
function lie(g,c){
  const L=.9,sx=sin(g.yaw),cx=cos(g.yaw)
  g.y=c.heightAt(g.x,g.d)
  g.pitch=-atan((c.heightAt(g.x-sx*L,g.d-cx*L)-c.heightAt(g.x+sx*L,g.d+cx*L))/(2*L))
  g.bank=atan((c.heightAt(g.x+cx*.3,g.d-sx*.3)-c.heightAt(g.x-cx*.3,g.d+sx*.3))/.6)
}
// Where the game can still reach: inside the run, short of the finish,
// not further than a short walk from the rider, and on a straight walk
// from `from` (the rider, or the ski fetched first) that nothing solid is in.
function keep(g,r,c,from=r){
  const dx=g.x-r.x,dd=g.d-r.d,far=hypot(dx,dd)
  if(far>values.reach){g.x=r.x+dx*values.reach/far;g.d=r.d+dd*values.reach/far}
  g.d=clamp(g.d,1,c.length-4)
  const mid=c.center(g.d),w=bound(c,r,g.x,g.d)-1.05
  g.x=clamp(g.x,mid-w,mid+w)
  // Never in a trunk, where nobody could reach it.
  for(const t of c.trees||[]){
    if(abs(t.d-g.d)>3)continue
    const k=hypot(g.x-t.x,g.d-t.d)
    if(k<t.r+.7){const a=k>.01?atan2(g.x-t.x,g.d-t.d):PI/2;g.x=t.x+sin(a)*(t.r+.7);g.d=t.d+cos(a)*(t.r+.7)}
  }
  clear(g,c,from)
  g.v=0
}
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
function clear(g,c,from){
  const dx=g.x-from.x,dd=g.d-from.d,n=ceil(hypot(dx,dd)/.2)
  // Already up against something (a net the rider slid into): only going
  // further into it counts.
  const start=into(c,from.x,from.d)
  let u=0
  for(let i=1;i<=n;i++){
    if(into(c,from.x+dx*i/n,from.d+dd*i/n)>(start?start+.05:0))break
    u=i/n
  }
  g.x=from.x+dx*u;g.d=from.d+dd*u
}
// Where a loose ski is drawn. The rules above put it within reach of the
// rider in one step, metres away; the eye sees it slide there, never further
// off than that. Fetched, or brought back by Quick recovery, it slides under the boot.
function trail(g,r,c,s,dt,quick){
  const a=g.at,held=s.gear[s.target]===g&&s.phase==='clickin',back=quick&&s.phase==='up'
  if(held||back){
    // The time left until it is on; all of it is covered by then.
    const left=held?values.click*.5-s.t:values.up-s.t,k=clamp(dt/max(dt,left))
    if(back&&left>.8)return
    const f=g.side*(r.switch?-1:1)*.19
    g.x=mix(g.x,r.x+cos(s.yaw)*f,k);g.d=mix(g.d,r.d-sin(s.yaw)*f,k);g.yaw+=wrap(s.yaw-g.yaw)*k
  }else{
    // While the rider slides it follows them; once they lie still it runs to its spot.
    const k=1-Math.exp(-8*dt),far=moving(s)?max(1,hypot(a.x-r.x,a.d-r.d)/values.reach):1
    const from=moving(s)?g.from??={x:r.x,d:r.d}:r
    g.x+=r.x-from.x;g.d+=r.d-from.d
    if(from!==r)from.x=r.x,from.d=r.d
    g.x+=(r.x+(a.x-r.x)/far-g.x)*k;g.d+=(r.d+(a.d-r.d)/far-g.d)*k;g.yaw+=wrap(a.yaw-g.yaw)*k
  }
  lie(g,c)
}
// Every loose ski within reach; the second one from where the first is,
// and that is the one the walk goes to first.
function settle(s,r,c){
  const off=loose(s)
  for(const g of off)keep(g.at,r,c)
  if(off.length<2)return
  const [a,b]=hypot(off[0].at.x-r.x,off[0].at.d-r.d)<=hypot(off[1].at.x-r.x,off[1].at.d-r.d)?off:[off[1],off[0]]
  keep(b.at,r,c,a.at)
  s.target=s.gear.indexOf(a)
}
function go(s,phase){s.phase=phase;s.t=0;s.press=0}
function say(s,emit,text){s.said=s.age;emit('prompt',text)}
function next(r,s,emit){
  const off=loose(s)
  if(off.length){
    go(s,'walk')
    say(s,emit,off.length>1?'Walk to your skis: hold any control':'Walk to your ski: hold any control')
  }else go(s,'turn')
}

export function step(r,c,u,dt,emit=()=>{},o=null,manual=false){
  let s=r.crash
  // The story can put the rider down itself (saga.js sets r.down).
  if(!s)s=begin(r,r.downSide||1,{kind:'scripted',speed:r.speed})
  s.t+=dt;s.age+=dt
  r.down=max(r.down,1)
  const quick=!!(r.quickup||o?.quickup),board=!!r.board
  const active=abs(u.steer||0)>.05||!!u.brake||!!u.tuck||!!u.jump
  // Loose skis run on a little way on their brakes, turning as they go.
  for(const g of s.gear){
    if(g.on)continue
    const a=g.at
    if(a.v>0){
      const v0=a.v
      a.v=max(0,a.v-7.5*dt)
      a.x+=sin(a.dir)*a.v*dt;a.d+=cos(a.dir)*a.v*dt
      a.yaw+=a.spin*dt*clamp(v0/6)
      if(!a.v||!moving(s)){const t=s.gear[s.target];keep(a,r,c,t&&t!==g&&!t.on?t.at:r)}
    }
    trail(g,r,c,s,dt,quick)
  }
  switch(s.phase){
    case 'fall':
      if(s.t>=.32)go(s,s.kind==='tumble'?'roll':'slide')
      break
    case 'roll':
      // Over and over while there is speed to roll on.
      s.roll+=dt*min(11,2+.55*r.speed)*(1-.4*smooth(0,1.6,s.t))
      if(r.speed<7||s.t>1.8){
        const at=restRoll(board)
        s.rest=at+TAU*ceil((s.roll-at)/TAU)
        go(s,'slide')
      }
      break
    case 'slide':
      unroll(s,dt)
      if(s.stopped){
        s.yaw=r.yaw
        settle(s,r,c)
        go(s,'rest')
        if(!quick)say(s,emit,'Get up: press any control')
      }
      break
    case 'rest':
      unroll(s,dt)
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
      if(s.t>=values.up){
        // Quick recovery brings the skis back to the feet.
        if(quick)for(const g of s.gear)g.on=true
        next(r,s,emit)
      }
      break
    case 'walk':{
      const off=loose(s)
      if(!off.length){go(s,'turn');break}
      // One ski at a time: the nearest, or the one settle() said to fetch first.
      let g=s.gear[s.target]
      if(!g||g.on){
        let near=1e9
        for(const o of off){const k=hypot(o.at.x-r.x,o.at.d-r.d);if(k<near){near=k;g=o}}
        s.target=s.gear.indexOf(g);s.walked=0
      }
      const at=g.at,best=hypot(at.x-r.x,at.d-r.d)
      // However it went, a long way on foot ends at the ski.
      if(best<.32||s.walked>3*values.reach+6){go(s,'clickin');say(s,emit,'Click in');break}
      if(quick||active){
        // Turn to face it, then across or down the hill at walking pace and
        // up it a sidestep at a time. The heading only ever turns, never jumps.
        const err=wrap(atan2(at.x-r.x,at.d-r.d)-s.yaw)
        s.yaw+=clamp(err,-5*dt,5*dt)
        const climb=(c.heightAt(at.x,at.d)-c.heightAt(r.x,r.d))/max(.5,best)
        const pace=mix(values.walk,values.climb,smooth(0,.35,climb))*smooth(0,.4,s.t)*max(0,cos(err))
        const k=min(best-.3,pace*dt)/best
        r.x+=(at.x-r.x)*k;r.d+=(at.d-r.d)*k
        s.walked+=pace*dt
        s.stride+=max(pace,.4)*dt*4.4
      }else if(s.age-s.said>values.say)say(s,emit,loose(s).length>1?'Walk to your skis: hold any control':'Walk to your ski: hold any control')
      break
    }
    case 'clickin':{
      // Square up over the ski, then the boot goes down into the binding.
      const g=s.gear[s.target]
      if(g)s.yaw+=clamp(wrap(g.at.yaw-s.yaw),-3*dt,3*dt)
      if(g&&s.t>=values.click*.5&&!g.on){g.on=true;emit('clickin')}
      if(s.t>=values.click)next(r,s,emit)
      break
    }
    case 'turn':{
      // Face back down the run (unwinding whatever turning the walk did,
      // so the heading the camera follows never jumps) and push off.
      const ahead=atan((c.center(r.d+20)-r.x)/20)
      s.yaw+=clamp(ahead-s.yaw,-5*dt,5*dt)
      if(s.t>=values.turn&&abs(ahead-s.yaw)<.03){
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
  if(s.strap){go(s,'strap');emit('prompt','Strap back in');return}
  go(s,'up')
}
function finish(r,s,ahead){
  r.crash=null;r.down=0
  r.yaw=ahead;r.skid=0;r.turn=0;r.speed=0;r.wobble=max(r.wobble,.25)
  r.struck=-1
}

// The speed while down: gravity along the slope against a body ploughing
// the snow, which digs in harder the longer it slides. Off the snow
// (resting, getting up, on foot) the rider does not move with the slope.
export function slide(r,speed,along,dt){
  const s=r.crash
  if(!s)return
  if(moving(s)&&r.contact!==false){
    const g=9.81*along/hypot(1,along)
    const rolling=s.phase==='roll'?.6:1
    const a=g-body[s.kind]*rolling-2.6*smooth(0,1.6,s.age)-.02*speed*speed-(s.age>6?8:0)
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
export function skid(r){
  const s=r.crash
  if(!s)return 1.22*(r.downSide||1)
  if(s.phase==='walk'||s.phase==='clickin'||s.phase==='turn')return 0
  const rev=r.switch?-1:1
  if(s.kind==='side')return 1.22*s.side
  if(s.kind==='toe')return PI/2*rev
  if(s.kind==='heel'||(s.kind==='tumble'&&r.board))return -PI/2*rev
  return 0
}

// Key poses, in the figure's own frame before its spin: x right (a board
// rider's toes), y up off the snow, -z forward (the board's nose).
//   hip     where the pelvis goes
//   torso   [pitch forward, bend (about z: + leans toward -x), twist]
//   hand    [left, right] palm targets
//   knee    [x,y,z,out]: the way the knees point, out mirrored per leg
//   ax az   the whole figure laid over about x (- goes over the front)
//           and about z (- goes over onto the toes), about pivot
const key=(hip,torso,hand,knee,ax=0,az=0,pivot=[0,0,0],head=0)=>({hip,torso,hand,knee,ax,az,pivot,head})
const B=-1.18 // a board rider's chest faces the toes
function keys(kind,board,s){
  const o=s.side
  switch(kind){
    case 'side':return {
      rest:key([.52*o,.13,.12],[.2,-1.2*o,.35*o],o>0?[[.3,.3,-.25],[.95,.05,.15]]:[[-.95,.05,.15],[-.3,.3,-.25]],[-.4*o,.7,-.6,.05],0,0,[0,0,0],.2),
      mid:key([.28*o,.42,.05],[.55,-.45*o,.5*o],o>0?[[.5,.06,.2],[.55,.06,-.1]]:[[-.55,.06,-.1],[-.5,.06,.2]],[-.2*o,.5,-1,.08])}
    case 'back':return {
      rest:key([0,.13,.6],[-.55,0,0],[[-.38,.05,.95],[.38,.05,.95]],[0,1,-.2,.14],0,0,[0,0,0],-.25),
      mid:key([0,.4,.25],[.5,0,0],[[-.45,.06,.25],[.45,.06,.25]],[0,.6,-1,.15])}
    case 'forward':
      if(s.gear.length>1)return {
        rest:key([0,.95,.02],[.1,0,0],[[-.32,1.55,-.25],[.32,1.55,-.25]],[0,.1,-1,.1],-PI/2,0,[0,.95,0],-.5),
        mid:key([0,.45,.25],[.9,0,0],[[-.3,.05,-.35],[.3,.05,-.35]],[0,.5,-1,.15])}
      return {
        rest:key([0,.6,-.3],[1.5,0,0],[[-.35,.05,-.85],[.35,.05,-.85]],[0,-.1,-1,.1],0,0,[0,0,0],-.4),
        mid:key([0,.5,-.05],[.95,0,0],[[-.35,.05,-.55],[.35,.05,-.55]],[0,.3,-1,.12])}
    case 'tumble':
      if(board)return {
        roll:key([-.15,.5,0],[.9,0,B],[[.25,.55,-.25],[.25,.55,.25]],[.6,.3,0,.05],0,0,[0,.5,0]),
        rest:key([-.55,.14,0],[-.25,0,B],[[-.85,.05,-.25],[-.85,.05,.25]],[.6,1,0,.05],0,.35,[-.16,0,0],-.1),
        mid:key([-.2,.45,0],[.45,0,B],[[-.4,.05,-.2],[-.4,.05,.2]],[.6,.6,0,.05],0,.1,[-.16,0,0])}
      return {
        roll:key([0,.6,.05],[1.1,0,0],[[-.2,.55,-.45],[.2,.55,-.45]],[0,.3,-1,.1],0,0,[0,.6,-.2]),
        rest:key([0,.93,0],[-.05,0,0],[[-.65,.9,.1],[.65,.9,.1]],[0,.2,-1,.08],PI/2,0,[0,.93,0],.2),
        mid:key([0,.13,.45],[.35,0,0],[[-.42,.05,.45],[.42,.05,.45]],[0,1,-.3,.15])}
    // On the knees: worked back from the snow through the lay over the toe
    // edge, so the shins lie on it and the hands are planted up the hill.
    case 'toe':return {
      rest:key([-.12,.53,0],[-.33,0,B],[[.42,.8,-.25],[.42,.8,.25]],[1,.3,0,.05],0,-1.2,[.16,0,0],-.3),
      mid:key([-.05,.55,0],[-.1,0,B],[[.35,.75,-.25],[.35,.75,.25]],[1,.3,0,.05],0,-.75,[.16,0,0])}
    default:return {
      rest:key([-.55,.14,0],[-.25,0,B],[[-.85,.05,-.25],[-.85,.05,.25]],[.6,1,0,.05],0,.35,[-.16,0,0],-.1),
      mid:key([-.2,.45,0],[.45,0,B],[[-.4,.05,-.2],[-.4,.05,.2]],[.6,.6,0,.05],0,.1,[-.16,0,0])}
  }
}
const arr=(o,n)=>o??=Array.from({length:n},()=>0)
function blend(a,b,t,o){
  for(const k of ['hip','torso','knee','pivot']){o[k]=arr(o[k],a[k].length);for(let i=0;i<a[k].length;i++)o[k][i]=mix(a[k][i],b[k][i],t)}
  o.hand??=[[0,0,0],[0,0,0]]
  for(let h=0;h<2;h++)for(let i=0;i<3;i++)o.hand[h][i]=mix(a.hand[h][i],b.hand[h][i],t)
  o.ax=mix(a.ax,b.ax,t);o.az=mix(a.az,b.az,t);o.head=mix(a.head,b.head,t)
  return o
}
const copy=(a,o)=>blend(a,a,0,o)

// The figure's targets for this moment of the fall, into out (reused).
//   on      0..1 how far the figure is in the fall pose rather than riding
//   side    the hip a skier slides on (+1 right), 0 when on neither
//   walk stride   stepping on foot; stomp/stompSide stepping into a ski
//   off     [left,right] a ski is off that foot; tracks: skis still cut the snow
export function pose(r,out={}){
  const s=r?.crash
  out.on=0;out.walk=0;out.stomp=0;out.side=0;out.tracks=false
  out.off=arr(out.off,2);out.off[0]=out.off[1]=0
  if(!s)return out
  const board=!!r.board,k=keys(s.kind,board,s),t=s.t
  for(const g of s.gear)if(!g.on)out.off[g.side>0?1:0]=1
  out.kind=s.kind;out.phase=s.phase
  out.side=s.kind==='side'?s.side*(r.switch?-1:1):0
  out.stride=s.stride
  const roll=s.kind==='tumble'
  // Turning over and over, laid about x on skis and about z on a board.
  const spin=a=>{out.ax=board?0:-a;out.az=board?-a:0}
  switch(s.phase){
    case 'fall':{
      // From the feet to the snow in a third of a second; a board slam
      // overshoots onto the back and rocks forward again as it slides.
      out.on=smooth(0,.3,t)
      copy(roll?k.roll:k.rest,out)
      if(roll)out.ax=out.az=0
      if(s.kind==='heel')out.az=1.1*smooth(0,.3,t)
      if(s.kind==='toe')out.az=-1.35*smooth(0,.3,t)
      if(s.kind==='forward'&&s.gear.length>1)out.ax=-PI/2*smooth(0,.3,t)
      out.tracks=s.kind==='side'
      break
    }
    case 'roll':out.on=1;copy(k.roll,out);spin(s.roll);break
    default:{
      out.on=1
      if(s.phase==='slide'||s.phase==='rest'||s.phase==='strap'){
        copy(k.rest,out)
        if(roll&&s.phase!=='strap'&&s.rest-s.roll>1e-3){
          // Uncurl into the lie as the roll runs out.
          const u=(s.phase==='slide'?smooth(0,.5,s.t):1)*(1-smooth(.4,2.4,s.rest-s.roll))
          blend(k.roll,k.rest,u,out)
          spin(s.roll)
        }
        if(s.kind==='heel'&&s.phase==='slide')out.az=mix(1.1,k.rest.az,smooth(.05,.7,s.t))
        if(s.kind==='toe'&&s.phase==='slide')out.az=mix(-1.35,k.rest.az,smooth(0,.4,s.t))
        out.tracks=s.kind==='side'&&s.phase==='slide'
        if(s.phase==='strap'){
          // Sat on the snow, the back hand goes down to the back binding.
          const u=sin(PI*clamp(t/values.strapTime))
          out.hand[1][0]=mix(out.hand[1][0],-.02,u);out.hand[1][1]=mix(out.hand[1][1],.24,u);out.hand[1][2]=mix(out.hand[1][2],.3,u)
          out.torso[0]=mix(out.torso[0],.55,u)
          out.hip[0]=mix(out.hip[0],-.4,u)
          out.az=mix(out.az,.2,u)
        }
      }else if(s.phase==='up'){
        // Into the push-up position, then up off the snow.
        const u=t/values.up
        if(u<.5)blend(k.rest,k.mid,smooth(0,.5,u),out)
        else{copy(k.mid,out);const v=smooth(.5,1,u);out.on=1-v;out.ax*=1-v;out.az*=1-v}
      }else{
        out.on=0;out.ax=out.az=0
        if(s.phase==='walk'){
          out.walk=smooth(0,.25,t)
        }else if(s.phase==='clickin'){
          const g=s.gear[s.target]
          out.walk=1-smooth(0,.25,t)
          out.stomp=sin(PI*clamp(t/values.click))
          out.stompSide=g?.side||1
        }
      }
    }
  }
  return out
}
