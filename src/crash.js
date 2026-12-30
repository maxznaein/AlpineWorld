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
//   gear    skis that come off [{side,x,d,y,yaw,pitch,bank,dir,v,spin,on,held,at,h,brake,tied,clear,caught,in,ease,out}] (none on a board).
//           One place for a ski: x,d,y is where it is, where it is drawn and where the walk goes. `at` is a time:
//           s into the fall (s.age) at which it lets go of the boot; `held` until then.
//   swing   rad the body has still to come round to the way it is sliding,
//           after a knock turned that way in one tick (swerve)
//   strap   board: the back binding has to be done up again
// Nothing happens without the player: a press gets the rider up and, on foot,
// sets them walking; a control held hurries each part. o.quickup (the Quick
// recovery setting) or r.quickup (set for lessons) stands the rider up and
// brings the gear back without input, as quickly as it always did.
import {contact,body as person} from './solids.js'
import {bound} from './offpiste.js'
const {abs,sin,cos,asin,atan,atan2,hypot,max,min,PI,floor,ceil,sign,tan}=Math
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
  reach:10,       // m: the furthest a loose ski is left from where the rider stops (its own run keeps it there: trail)
  walk:1.5,       // m/s on foot across or down the slope
  climb:.95,      // m/s side-stepping straight up it
  pace:[1,1.45,2.5],// how many times that pace: left to walk after a press, hurrying (a control held), and the most a hurry goes up to for a ski left further off than values.reach
  pivot:[3.2,2],  // rad/s a rider on foot turns round at most: on boots alone, and with a ski on
  wait:.9,        // s lying still on the snow before a press counts
  hold:.15,       // s a press has to be held to get up (a tap of jump is enough)
  quick:.75,      // s on the snow before Quick recovery stands the rider up
  up:3.6,         // s to sit up, bring the skis across below the hips and push up
  upLoose:3,      // s to get to the feet with a ski off (nothing to bring round)
  upBoard:2.2,    // s for a board rider to rock up over the edge
  quickUp:1.35,   // s to get up under Quick recovery
  strapTime:1.5,  // s to do the strap up
  click:2.8,      // s to knock the snow off the sole, put the toe in and stamp the heel down
  turn:1.2,       // s to look up the hill and come round to face down it
  turnLoose:2.6,  // s for it after fetching a ski: a proper look up the hill first
  quickTurn:.5,   // s for that under Quick recovery
  hurry:[1.6,1.4,2],// with a control held: how many times faster up, clickin and turn go
  dash:8,         // s: hurrying, about the longest the walking to the loose skis takes (values.reach at the hurried climb); only for a ski further off than that is the pace put up to suit, to pace[2]
  stride:5.2,     // rad of step cycle per metre walked (two steps of .6 m); the steps lengthen as the pace goes up
  say:2.6,        // s between reminders while the game waits for the player
  grab:.42,       // s of fighting for balance before going down
  grabHit:.3,     // s of it off a tree, a wall or a person
  grabDead:.12,   // s of it when the hit took all the speed: nothing to balance on, the body folds at once
  grabLand:.12,   // s of it at a bad landing: the rider is on the snow already
  carry:5,        // m/s a hit has to leave the rider with for the body to go over the tips or to roll
  askew:.9,       // rad short of round a flip lands at for the body to come down as it is and roll on from there
  swerve:4,       // 1/s a sliding body comes round to its new way after a knock (the bank, a wall), at 4 m/s or more
  bank:[2.5,.45,.35,.3],// the bank at the side of the run, met by a body already down: rad/s it turns the slide back along the run,
                  // the share of the speed it takes (as from a rider on their feet), the s it takes it over, and rad in off the bank it turns it to
  deep:[1.2,.08], // m/s2, and per m/s: what the deep snow off the side of the run holds a body back by (times r.off), as it does a rider on their feet
  spinUp:3,       // rad/s the rider steps round to face down the run before setting off (half as much again hurrying)
  drop:.5,        // s from the feet to the snow
  round:1.1,      // s for a fall forward with the skis on to come round onto the hip
  plough:.004,    // 1/m: drag of a body pushing snow, times speed squared
  dig:[3.5,7.5],  // s sliding before the rider starts to dig in, and has
  arrest:3.2,     // m/s2 that digging in holds back over and above the slope
  long:11,        // s sliding after which anything stops
  rollOut:8.5,    // m/s: about this slow a tumble stops rolling and slides
  rollTime:3.6,   // s: and it never rolls for much longer than this
  flop:[1,2.2],   // rad: the roll is left with this much of a turn to go, onto the back
  steep:[2,.7],   // m/s2, share: of the slope's pull over the first, a rider on the snow holds back the second
  ski:[5,3],      // m/s2 a loose ski is held back: sliding on its brake arms, and more as they dig in
  skiDig:[2,5],   // s on the snow over which they dig right in
  aside:[1.7,1.6,2.2,1.8],// m/s a ski leaves at to its own side: least and spread, off the boot and thrown in a tumble
  fling:[.9,.1,.6,.2],// share of the rider's speed it leaves with (least, spread): off the boot, and flung up and back in a tumble
  land:[.8,.12],  // share of its speed a ski keeps where its tip comes down: least and spread
  shun:.45,       // m every part of a loose ski is kept off the line a body in the snow lies along
  follow:[2.2,3.4],// m: Quick recovery keeps a loose ski sliding down after the rider this far behind: the nearer of the two, and the other (both in the chase picture, and back at the boot at a walking pace as they get up)
  trail:[1,2.5],  // m behind the rider over which a ski let go comes to run on down after them, by hand too
  lose:[.12,.15], // share of the rider's speed a ski running on behind them drops back at, at the most: by hand, and under Quick recovery
  open:5,         // s on the snow over which, by hand, the gap it runs on at opens, from the far end of values.trail to the most it is left (so it is never held at one distance)
  close:[4,.8,1,1.9],// by hand: 1/s its speed answers to being nearer or further than that gap; m/s it gains on the rider from further back (least, spread); and the most it ever runs faster than them, when it would be left out of reach
  gain:[0,4,12],  // m/s2 a ski running on picks up, over and above what its slope gives it: by hand none; one that something held up and that would be left out of reach; and (all told) under Quick recovery
  part:[1.5,3.5,1.5],// m the rider has left to slide: as that comes down through these the ski is left to itself and stops on its arms, before they do; and how much sooner (m) one ski is left than the other
  room:4.5,       // m of values.reach kept for that last stretch, when the rider slides on from a ski that is stopping
  near:.3,        // share of the rest (values.reach less values.room) one ski runs on nearer than the other
  beside:[.7,1],  // m to its own side of the rider's way that a ski running on makes for: least and spread
  steer:2,        // 1/s it turns to that line, and comes round to run along its own length
  clear:[.25,.7,2.5,1.25],// m a loose ski is kept off a trunk: still running on (the trunk itself), and where it is left (room to stand beside it); m up the hill from a trunk it is not left either, and how wide of it there, so the rider clicks in and sets off with nothing in the way
  ease:[.6,1.5],  // m/s a ski slides on out of that room at, not coming to rest in it; and s of that at the most
  sway:9          // 1/s the stagger of a balance grab comes on at (r.wobble, eased for the figure)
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
  let kind=choose(board,how,r,side)
  const seed=hash(r.falls+1,r.d*.37+r.x)
  const hit=how.kind==='tree'||how.kind==='solid'||how.kind==='person'
  // How hard it was (how.speed) says what comes off and whether a strap
  // pops. How the body goes is what is left to go on: a hit has taken its
  // speed away before the fall begins (physics.js, solids.js), and with
  // less than values.carry left there is nothing to carry a body over its
  // tips or round in a roll. It folds up against what it hit and goes down
  // there, forward onto the hands or onto a hip, with hardly a grab.
  const thrown=kind==='tumble',dead=hit&&r.speed<values.carry
  if(dead&&thrown)kind=choose(board,{kind:how.kind,dir:how.dir,speed:0},r,side)
  // A flip not finished at a landing (tricks.js r.flip about r.axis: 2 back,
  // 3 front; physics.js clears them once the fall is begun): the body comes
  // down as it is, part of the way over, and rolls on from there over its
  // front. No balance grab and no going down: it is on the snow already.
  // `turned`: that attitude as a roll over the front, 0..TAU.
  // (Still off the snow as physics.js and park.js call it; a `land` fall
  // begun on the snow is a sit-back like any other, grab and all.)
  const land=how.kind==='land'&&r.contact===false
  const turned=land&&!board&&(r.axis===2||r.axis===3)?(((r.axis===3?r.flip:-r.flip)||0)%TAU+TAU)%TAU:0
  const flipped=turned>values.askew&&turned<TAU-values.askew
  if(flipped)kind='tumble'
  // A skier going backwards (r.switch, or landed that way round) rolls the
  // way they are going all the same: over their back, to lie head down the hill.
  const fore=!board&&kind==='tumble'&&cos((r.switch?PI:0)+(r.spin||0))<0?-1:1
  // grab: s of balance grab; slid: s on the snow; over: goes over the tips and
  // rolls once onto the back; done: when that roll ended; across: 0..1 the
  // skis brought round across the hill to get up; go: set walking by a press;
  // span: s the get-up takes; look: -1 or 1, the side the hill is on in `turn`;
  // round: 0..1 a fall forward with the skis still on comes round onto the hip
  // as it slides; spin: rad/s a tumble turns at; from, arc, coast: where its
  // last part-turn started, how far it goes (arc) and how long it takes; foot: has
  // stood on foot beside a ski; step: 0..1 stepping; near, stall: the walk's best
  // so far and how long it has been held up; detour, tries: s left of going
  // along whatever is in the way, and how many times it has had to; rush,
  // amble: how many times the hurrying pace the walk goes at, a control held
  // and left alone; sway: the stagger the figure shows (r.wobble, eased in
  // from what it was before the fall, so the arms never jump out); pipe: it
  // began on the halfpipe's wall; rise: m each boot (left, right) is lifted
  // on foot so that the ski on it lies on the snow (bridge); swing: rad the
  // body has still to come round to the way it slides (swerve); flipped: it
  // came down part of the way over a flip and rolls on from there; fore: 1,
  // or -1 for a roll over the back (going backwards); told: 'down' was sent;
  // reel: 0..reeling how much of the balance grab's pose shows; shed: m/s
  // the bank has still to take, at `shedding` m/s2 (banked).
  const s=r.crash={kind,cause:how.kind||'',speed,side:side||1,phase:flipped?'roll':'grab',t:0,age:0,
    roll:flipped?turned:0,rest:0,press:0,said:-9,yaw:r.yaw,stride:0,target:-1,gear:[],strap:false,seed,walked:0,
    grab:flipped?0:land?values.grabLand:dead?values.grabDead:hit?values.grabHit:values.grab,
    slid:0,over:false,done:0,across:0,go:0,span:values.up,look:0,quick:false,round:0,
    spin:0,from:0,arc:0,coast:0,foot:0,step:0,near:0,stall:0,detour:0,tries:0,rush:0,amble:0,aside:0,nx:0,nd:0,
    sway:how.kind==='scripted'?0:r.wobble||0,pipe:!!r.pipe,rise:[0,0],swing:0,flipped,fore,told:false,reel:0,shed:0,shedding:0,slow:0}
  // (A grab too short to be one shows less of the reach for balance.)
  s.reel=reeling*clamp(s.grab/values.grabHit)
  if(board){
    s.strap=thrown||speed>=values.strap
    return s
  }
  // A forward fall at speed opens a binding, a fast one both; a tumble
  // always throws both. They stay on the boots (held) through the balance
  // grab and let go as the body goes down, while the feet are still on the
  // snow: the heels release and the rider goes over the tips.
  const n=thrown||kind==='tumble'?2:kind==='forward'&&speed>=values.release?(speed>=values.both?2:1):0
  const first=seed<.5?-1:1
  for(let i=0;i<n;i++){
    const k=i?-first:first,h=hash(seed*91+i,k)
    s.gear.push({side:k,x:r.x,d:r.d,y:r.y,yaw:r.yaw,pitch:0,bank:0,dir:r.yaw,v:0,spin:0,on:false,
      held:true,at:s.grab+(kind==='tumble'?.05+i*(.12+.2*h):i*.1),luck:h,h:0,vy:0,tip:0,flip:0,t:0,brake:0,
      turn:h<.5?-1:1,cut:false,set:0,tied:false,clear:false,caught:false,in:false,ease:0,out:k})
  }
  s.over=n>0&&kind==='forward'&&!dead
  return s
}

const moving=s=>s.phase==='grab'||s.phase==='fall'||s.phase==='roll'||s.phase==='slide'
// How many skis are off the boots.
const loose=s=>{let n=0;for(const g of s.gear)if(!g.on)n++;return n}
// On foot the figure stands on the flat physics.js lays under the rider
// (r.pitch along the heading, r.bank across it), and a ski on the boot lies
// in that flat. Where the snow is hollow under it (stood in the gutter at
// the side of a run) its ends would be buried: the boot comes up by s.rise
// so the ski bridges the hollow on its ends, as a real one does. Eased, and
// let down again as the rider turns to set off.
function bridge(s,r,c,dt){
  const afoot=!r.board&&(s.phase==='walk'||s.phase==='clickin'||(s.phase==='turn'&&s.foot))
  const tp=tan(r.pitch),tb=tan(r.bank),sy=sin(r.yaw),cy=cos(r.yaw)
  const ease=s.phase==='turn'?1-smooth(.4,.9,s.t/values.turnLoose):1
  for(let i=0;i<2;i++){
    const side=i?1:-1
    let want=0,worn=afoot
    // (The boot stepping into a ski is over it already: up before the click.)
    if(worn)for(const g of s.gear)if(g.side===side&&!g.on&&!(s.phase==='clickin'&&g===s.gear[s.target]))worn=false
    // (Along the ski and a step past each end: the boot swings to and fro as it walks.)
    if(worn)for(let j=-2;j<=2;j++){
      const q=.6*j,w=.13*side
      want=max(want,c.heightAt(r.x+cy*w+sy*q,r.d-sy*w+cy*q)-(r.y+q*tp+w*tb))
    }
    s.rise[i]+=(min(.3,want)*ease-s.rise[i])*clamp(dt*12)
  }
}
// The rest angle a roll settles to: on the back for a skier, sat on the
// heel side for a board. A roll only ever carries on forwards into it.
// Skis go head over heels (about x) onto the back; a board rolls over its
// toe edge (about z) and comes up sat on the heel side.
// (A skier going backwards rolls over their back, fore -1, and the same
// lie is a quarter turn on from upright, not three.)
const restRoll=(board,fore=1)=>board?TAU-.35:fore<0?PI/2:PI*1.5
function lie(g,c){
  const L=.9,sx=sin(g.yaw),cx=cos(g.yaw),ground=c.heightAt(g.x,g.d)
  g.y=ground+(g.h||0)
  g.pitch=-atan((c.heightAt(g.x-sx*L,g.d-cx*L)-c.heightAt(g.x+sx*L,g.d+cx*L))/(2*L))+(g.tip||0)
  g.bank=atan((c.heightAt(g.x+cx*.3,g.d-sx*.3)-c.heightAt(g.x-cx*.3,g.d+sx*.3))/.6)
}
// The way straight down the hill at a spot, as a heading.
const fallLine=(c,x,d)=>atan2(c.heightAt(x-.5,d)-c.heightAt(x+.5,d),c.heightAt(x,d-.5)-c.heightAt(x,d+.5))
// The lie of the snow at a spot, left in lineA (the way straight down it,
// a heading) and lineG (m/s2 it pulls a thing lying on it down that way).
let lineA=0,lineG=0
function grade(c,x,d){
  const gx=c.heightAt(x-.5,d)-c.heightAt(x+.5,d),gd=c.heightAt(x,d-.5)-c.heightAt(x,d+.5),k=hypot(gx,gd)
  lineA=atan2(gx,gd);lineG=9.81*k/hypot(1,k)
}
// A pole only bends and a person steps aside; the rest is firm.
const firm=o=>o.kind!=='pole'&&o.kind!=='person'
// Move a loose ski to (x,d): short of the finish, and no further off the
// side of the run than the rider can still get to it: 1.05 m inside their
// own side bound (offpiste.js), which is 2.4 m past the piste edge for most,
// the powder beside the run for a rider who can ski it, and the whole of the
// open mountain. One let go further out than that is drawn back in as it
// slides, never jumped; nor is one let go past the finish (the runout of
// free roam, the village at the foot): it goes no further down and stays.
function shift(g,r,c,x,d){
  d=clamp(d,1,max(c.length-4,g.d))
  const mid=c.center(d),w=max(bound(c,r,x,d)-1.05,abs(g.x-c.center(g.d))-.3*hypot(x-g.x,d-g.d))
  g.x=clamp(x,mid-w,mid+w);g.d=d
}
// What pushes a ski (a trunk, a wall, the rider's body) never pushes it
// further off the side of the run than shift lets it slide: from (x0,d0),
// no further out than it was, once it is past that bound.
function inside(g,r,c,x0,d0){
  const mid=c.center(g.d),w=max(bound(c,r,g.x,g.d)-1.05,abs(x0-c.center(d0)))
  g.x=clamp(g.x,mid-w,mid+w)
}
// Keep a loose ski out of the trunks and anything solid, with room round
// them for the rider to stand beside it (physics.js holds a rider .3 m off
// a trunk and .4 m off a solid, round() below a little more): pushed back
// out, at most `most` m a tick. Returns how squarely it is running into
// one (0 clear or sliding along it, 1 straight at it) and turns its way
// (g.dir) along what it met, so a glancing blow carries on down beside it.
// `room` (0..1): how much of that standing room is kept: none round a trunk
// for a ski still running on behind a sliding rider (free: its way on), all
// of it for one left to itself. `fended`: m it was moved. `struck`: how
// squarely it ran into a trunk itself or a solid, not just the room kept up
// the hill of a trunk: only that takes its speed (ski()).
let fended=0,struck=0
const ways=[0,1,0,1,0,1]
function fend(g,c,most,free=null,room=1){
  let hit=0,nx=0,nd=0,n=1
  struck=0
  const x0=g.x,d0=g.d,cl=values.clear,off=mix(cl[0],cl[1],room),up=cl[2]
  // The room kept round a trunk reaches up the hill from it as well
  // (values.clear): where a ski is left, up each way a rider stood at it
  // may set off (for the middle of the run ahead as step() turns them,
  // straight down the hill, and between), and wider there, so they click in
  // and push off with nothing in the way; and while it still runs on, up its
  // own way, so it is turned aside before it meets the trunk.
  ways[0]=sin(g.dir);ways[1]=cos(g.dir)
  if(room>0){
    const a0=atan((c.center(g.d+20)-g.x)/20),a1=a0+wrap(fallLine(c,g.x,g.d)-a0)
    for(let i=n=3;i--;){const a=mix(a0,a1,i/2),x=mix(sin(g.dir),sin(a),room),d=mix(cos(g.dir),cos(a),room),k=hypot(x,d)||1;ways[2*i]=x/k;ways[2*i+1]=d/k}
  }
  for(const t of c.trees||[]){
    if(abs(t.d-g.d)>t.r+cl[3]+.8+up)continue
    let deep=0,bx=0,bd=0,bu=0
    for(let i=0;i<n;i++){
      const wx=ways[2*i],wd=ways[2*i+1]
      let dx=g.x-t.x,dd=g.d-t.d
      const u=clamp(-(dx*wx+dd*wd),0,up),wide=mix(off,max(off,cl[3]*room),smooth(0,.6,u))
      dx+=wx*u;dd+=wd*u
      if(hypot(dx,dd)<1e-3){dx=wd*g.out*1e-3;dd=-wx*g.out*1e-3}
      const k=hypot(dx,dd)
      if(t.r+wide-k>deep){deep=t.r+wide-k;bx=dx/k;bd=dd/k;bu=u}
    }
    if(deep>0){const m=min(deep,most);g.x+=bx*m;g.d+=bd*m;const a=-(sin(g.dir)*bx+cos(g.dir)*bd);if(a>hit){hit=a;nx=bx;nd=bd}if(!bu&&a>struck)struck=a}
  }
  for(const o of c.solids||[]){
    // (A marker pole too: a body only bends it, but a ski is turned aside
    // by it, and is left with room beside it for the rider to stand.)
    if(abs(o.d-g.d)>=o.R+1.5||o.kind==='person'||free!=null&&o.kind==='pole')continue
    // (A trunk of the forest edge as any trunk: where the ski is left, wider room.)
    const b=person+.35+(o.kind==='tree'?.45*room:0),q=contact(o,g.x,g.d,b)
    if(q){
      // A net along the side of the run lets a ski out only on the run's
      // side of it (a rider hard into one can have a boot past its middle):
      // from the far side it comes back under the net, never away behind it.
      if(o.kind==='net'){
        const sa=sin(o.a),ca=cos(o.a),k=sign((c.center(o.d)-o.x)*sa),w=((g.x-o.x)*sa-(g.d-o.d)*ca)*k
        if(k&&w<0&&abs(sa)>.5&&abs((g.x-o.x)*ca+(g.d-o.d)*sa)<=o.ex){q.nx=sa*k;q.nd=-ca*k;q.pen=o.ez+o.rr+person+.35-w}
      }
      const m=min(q.pen,most);g.x+=q.nx*m;g.d+=q.nd*m;const a=-(sin(g.dir)*q.nx+cos(g.dir)*q.nd);if(a>hit){hit=a;nx=q.nx;nd=q.nd}if(a>struck)struck=a
    }
  }
  if(hit>0&&hit<.98)g.dir=atan2(sin(g.dir)+hit*nx,cos(g.dir)+hit*nd)
  // (Met square on, or turned right away, while it runs on behind a sliding rider, `free` its way on: along it, the way round that suits.)
  if(hit>0&&free!=null&&(hit>=.98||cos(g.dir-free)<0)){const k=sin(free)*-nd+cos(free)*nx>=0?1:-1;g.dir=atan2(-nd*k,nx*k)}
  // (The room kept up the hill of a trunk met square on, with nothing there to stop it: round it, to the ski's own side.)
  else if(hit>=.98&&struck<.98)g.dir=atan2(-nd*g.out,nx*g.out)
  fended=hypot(g.x-x0,g.d-d0)
  return hit
}
// Where the boot on side k is, and the way its ski points.
const heading=r=>r.yaw+(r.skid||0)
const bootX=(r,k)=>r.x+cos(heading(r))*k*.19
const bootD=(r,k)=>r.d-sin(heading(r))*k*.19
// A body in the snow turns a loose ski aside as a trunk does: no part of
// it gets under the rider. The ski is kept values.shun off the line the
// body lies along (.85 m each way from the rider's middle): moved out the
// shortest way, and off to the side it is already on, so one met end on is
// shouldered aside, not pushed along in front; and it loses speed against
// them. Never moved faster than they can close on one another. A ski
// just let go starts on that line, at the boot: until it has got clear
// once (g.clear) it is only eased out to its side, at 2 m/s, whichever
// way the body is turning. Only while one of them is sliding: a ski that
// has stopped is not moved by a rider at rest or on foot. Returns how far
// it moved the ski (a trunk or a wall still comes first: fend).
function shun(g,s,r,c,dt){
  if(g.h>.6||!(moving(s)||g.v>0&&(s.phase==='rest'||s.phase==='strap'||s.phase==='up')))return 0
  const a=heading(r),ax=sin(a),ad=cos(a),sx=sin(g.yaw),sd=cos(g.yaw),side=(g.x-r.x)*ad-(g.d-r.d)*ax
  let near=9,nx=0,nd=0
  // The ski's middle and ends against the body's line, then the body's ends against the ski.
  for(let i=-1;i<2;i++){
    const px=g.x+sx*.92*i-r.x,pd=g.d+sd*.92*i-r.d,t=clamp(px*ax+pd*ad,-.85,.85),dx=px-ax*t,dd=pd-ad*t,k=hypot(dx,dd)
    if(k<near){near=k;nx=dx;nd=dd}
  }
  for(let i=-1;i<2;i+=2){
    const px=r.x+ax*.85*i-g.x,pd=r.d+ad*.85*i-g.d,t=clamp(px*sx+pd*sd,-.92,.92),dx=sx*t-px,dd=sd*t-pd,k=hypot(dx,dd)
    if(k<near){near=k;nx=dx;nd=dd}
  }
  if(near>=values.shun){g.clear=true;return 0}
  const most=(g.clear?1+max(r.speed,g.v):2)*dt,k=g.clear?sign(side)||g.out:g.out
  let x=g.x+ad*k*.5*most,d=g.d-ax*k*.5*most
  if(near>1e-6&&nx*ad*k-nd*ax*k>=0){const m=min(values.shun-near,most)/near;x+=nx*m;d+=nd*m}
  // (Never further off the side of the run than the rider can walk: shift.)
  const x0=g.x,d0=g.d
  shift(g,r,c,x,d)
  if(g.clear)g.v*=1-clamp(dt*5)
  return hypot(g.x-x0,g.d-d0)
}
// Off the boot, from where the boot is: with nearly all the rider's speed
// (a tumble flings it up and back, with a good deal less: values.fling)
// and out to its own side at a pace of its own (values.aside), so within
// the first metres it is clear of the body however fast the fall is, and
// behind it; the tail kicks up, and a tumble throws it right over.
function release(g,s,r,c){
  const h=g.luck,thrown=s.kind==='tumble',a=values.aside
  g.held=false
  const f=values.fling
  g.v=r.speed*(thrown?f[2]+f[3]*h:f[0]+f[1]*h)
  // (At the side of the run both leave toward the run, where they can be walked to.)
  const off=r.x-c.center(r.d)
  g.out=abs(off)>c.half(r.d)-2&&off*g.side*cos(r.yaw)>0?-g.side:g.side
  g.dir=r.yaw+g.out*asin(min(.6,(thrown?a[2]+a[3]*h:a[0]+a[1]*h)/max(g.v,3)))
  g.spin=(h-.5)*9
  // Quick recovery (set when it lets go): it slides down after the rider.
  g.tied=!!s.quick
  // As high off the snow as the boot is: in the air it leaves from there.
  g.h=max(.05,r.y-c.heightAt(g.x,g.d))
  // Its climb or drop is counted in the world, not over the snow (the hill
  // falls away under it as it flies): the rider's own in the air, the
  // slope's under it on the snow, and the kick on top (the snow gives the
  // kick: in the air it only drifts up off the boot).
  const kick=thrown?2.2+2*h:1+.8*h,sx=sin(g.dir),cx=cos(g.dir)
  g.vy=r.contact===false?(r.vy||0)+.3*kick:(c.heightAt(g.x+sx,g.d+cx)-c.heightAt(g.x,g.d))*g.v+kick
  // A thrown ski turns right over before it lands; a heel that lets go only kicks up.
  g.flip=(hash(h,7)<.5?-1:1)*(thrown?TAU:.5)/(2*kick/9.81)
  g.t=0
  lie(g,c)
}
// A ski on the snow behind a rider who is still sliding runs on down after
// them: it is not left 20 to 50 m up the hill (a hike), and it is not towed
// at a fixed distance either. Within the first metres (values.trail) it is
// on its own and drops back. From there its brake arms stay up and it runs
// on at the rider's speed, a little less while it is nearer than the gap it
// is let (values.lose), a little more from further back (values.close): and
// that gap opens steadily the longer it slides (values.open), to a most of
// its own (values.reach less values.room; one ski nearer than the other,
// values.near), so the two are never held at one distance or in step. It
// picks up speed no faster than the slope under it gives (values.gain), so
// one thrown back in a tumble comes up to the rider's speed only as they
// slow. It makes for a line to its own side of the rider's way
// (values.beside), so the two come down either side and lie apart. As the
// rider comes to the last metres of their slide (values.part, from the rate
// they are slowing at: s.slow) it is left to itself, one ski sooner than the
// other, and stops on its brake arms before they do.
// One that a trunk or a wall has held up (g.caught) is on its own from there,
// as on the branch, unless that would leave it out of reach: then it runs
// on, picking up a little more than its slope gives and never more than
// values.close[3] faster than the rider.
// Quick recovery (g.tied): the branch's own rule, held at values.follow to
// the end of the slide; and there a ski that has stopped sets off again if
// it is left.
// Left in runV (m/s it runs on at), runK (0..1 how much it is running on),
// runA and runT (the way to its line, and how hard it turns to it), runG
// (0..1 how much it is still going on after the rider, near or far: then
// what it meets does not keep it, ski() and fend()), runF (the rider is
// still sliding on) and runB (it has gone on past the rider: held hard until
// they come by).
let runV=0,runK=0,runA=0,runT=0,runG=0,runB=false,runF=false
function trail(g,s,r){
  runV=runK=runT=runG=0;runB=false
  const quick=g.tied&&s.quick,a=r.yaw,dx=r.x-g.x,dd=r.d-g.d,gap=hypot(dx,dd),on=moving(s)||quick&&s.phase==='rest'
  // (The rider's speed over the ground, as the ski's is: r.speed is along the slope.)
  const rv=r.speed*(r.contact===false?1:cos(r.pitch||0))
  // (How far the rider has still to slide, at the rate they are slowing; `own`: which of the two this ski is, the one that runs on nearer and is left sooner.)
  const own=(g.side===s.side?.75:0)+.25*hash(g.luck,5),left=r.speed*r.speed/(2*max(.5,s.slow))-values.part[2]*own
  const alive=quick?1:smooth(values.part[0],values.part[1],left)
  // (Level with them or gone on past, its way on is the way they slide.)
  runF=alive>0&&on;runA=a
  const most=quick?mix(values.follow[1],values.follow[0],own):(values.reach-values.room)*(1-values.near*own)
  // (One that something has held up is on its own from there, as long as that does not leave it out of reach: the gap and what the rider has still to slide.)
  runG=on?alive*(g.caught&&!quick?smooth(values.reach-2,values.reach,gap+max(0,left)):1):0
  // (Gone on past the rider, it is held hard, as one thrown ahead is, until it stops or they come by.)
  if(dx*sin(a)+dd*cos(a)<=0){runB=gap>values.trail[0]&&s.phase!=='walk'&&s.phase!=='clickin';return}
  if(!on)return
  if(quick){
    const w=smooth(most-1.5,most,gap)
    runK=smooth(most-1.7,most-.4,gap)
    runV=rv*(1-values.lose[1]*(1-w))+min(6,2*max(0,gap-most))
    runT=max(w,.5)*runK*2
  }else{
    // (The gap it is let: opening with the time it has slid. Nearer, it drops back; further, it gains, a little; out of reach, more.)
    const want=min(values.reach-2,mix(values.trail[1],most,g.t/values.open))
    runK=runG*smooth(values.trail[0],values.trail[1],gap)
    runV=rv+clamp(values.close[0]*(gap-want),-values.lose[0]*rv,mix(values.close[1]+values.close[2]*hash(g.luck,3),values.close[3],smooth(most+1,values.reach,gap)))
    runT=runK
  }
  const k=g.side*(values.beside[0]+values.beside[1]*g.luck)
  runA=atan2(dx+cos(a)*k,dd-sin(a)*k)
}
// A loose ski, every tick, on its own: nothing the rider does moves it. In
// the air it turns over. Where its tip comes down it loses a good part of
// its speed. On the snow it slides on its brake arms, held back harder
// than a sliding body from the first (values.ski), so it drops behind the
// rider; from a few metres back it runs on down after them (trail), along
// its own length, and is left a short walk up the hill; its way bends round
// to the fall line, a little from the first and soon as it slows; the arms
// dig in, more as it slows and the longer it has slid, one catches first and
// swings it across the hill (only as it stops, not while it runs on), and
// it stops there. A trunk or anything solid turns it aside or stops it; it
// does not come to rest in the room kept round a trunk (fend), and once it
// lies still nothing moves it. It is drawn where it lies until it is back
// on the boot.
// One that has gone on past the rider is held hard until they come by.
// Quick recovery (g.tied) has no walk to the skis: there it runs on behind
// them to the end (values.follow), and slides the last of the way to the
// boot as they get up.
function ski(g,s,r,c,dt){
  if(g.on)return
  if(g.held){
    g.x=bootX(r,g.side);g.d=bootD(r,g.side);g.y=r.y;g.yaw=g.dir=heading(r)
    if(s.age<g.at)return
    release(g,s,r,c)
  }
  g.cut=false
  const x0=g.x,d0=g.d
  if(s.quick&&s.phase==='up'){
    // Quick recovery: it slides back to its boot as the rider gets up, and
    // is there, pointing the way the boot does, as they come to their feet.
    // (Riding switch the figure faces back along its heading: that boot is
    // on the other side of it.)
    const left=(s.span-s.t)*values.quickUp/s.span,k=left>dt?dt/left:1,b=g.side*(r.switch?-1:1)
    g.x+=(bootX(r,b)-g.x)*k;g.d+=(bootD(r,b)-g.d)*k
    g.yaw+=wrap(heading(r)-g.yaw)*k
    g.v=g.h=g.tip=0;g.brake=1-k;g.cut=true
    lie(g,c)
    return
  }
  trail(g,s,r)
  // (By hand a ski that has stopped has stopped for good. Quick recovery
  // has no walk: there one that is being left sets off again.)
  if(!(g.v>0||g.h>0)&&!(g.caught&&runK>0)&&!(g.tied&&s.quick&&runK*runV>.05)){
    // Stopped: it rocks the last of the way round on the arm that caught, and lies there.
    if(g.set<1){g.set+=2*dt;g.yaw+=wrap(fallLine(c,g.x,g.d)+g.turn*PI/2-g.yaw)*clamp(dt*6);fend(g,c,.6*dt);inside(g,r,c,x0,d0);lie(g,c)}
    // A body still sliding pushes it out of its way.
    if(moving(s)){const m=shun(g,s,r,c,dt);if(m){fend(g,c,m+.6*dt);inside(g,r,c,x0,d0);lie(g,c);g.cut=true}}
    return
  }
  const sx=sin(g.dir),cx=cos(g.dir)
  if(g.h>0){
    const y=c.heightAt(g.x,g.d)+g.h
    g.vy-=9.81*dt
    shift(g,r,c,g.x+sx*g.v*dt,g.d+cx*g.v*dt)
    g.h=max(0,y+g.vy*dt-c.heightAt(g.x,g.d))
    g.yaw+=g.spin*dt
    g.tip+=g.flip*dt
    // It lands: the tip digs and it loses a good part of its speed there.
    if(!g.h){g.v*=values.land[0]+values.land[1]*g.luck;g.tip=wrap(g.tip)}
  }else{
    g.t+=dt
    g.tip*=1-clamp(dt*12)
    // The brake arms drag from the start and dig right in as it slows, or
    // after a few seconds whatever the slope.
    // (Running on behind the rider they do not dig right in for the time it has slid: only as it slows.)
    const dig=g.brake=max(1-smooth(1,4,g.v),smooth(values.skiDig[0],values.skiDig[1],g.t)*(1-.7*runK))
    const along=(c.heightAt(g.x-sx*.45,g.d-cx*.45)-c.heightAt(g.x+sx*.45,g.d+cx*.45))/.9,pull=9.81*along/hypot(1,along)
    // Off the side of the run the snow is deep and soon stops it.
    const deep=clamp((abs(g.x-c.center(g.d))-c.half(g.d))/1.5)*(6+.6*g.v)
    const own=max(0,g.v+(pull-(values.ski[0]+values.plough*g.v*g.v)*(.9+.3*g.luck)-dig*(values.ski[1]+max(0,pull))-deep)*dt)
    // Run on down after the rider (trail): at that speed, coming up to it no faster than its slope gives
    // (values.gain) and down to it no faster than a ski brakes; all the more so the more it is running on.
    // (Quick recovery: held to it, as on the branch.)
    const tied=g.tied&&s.quick
    g.v=runB?max(0,min(own,g.v-9*dt)):mix(own,own<runV?min(43,runV,max(own,g.v+(tied?values.gain[2]:max(0,pull)+values.gain[g.caught?1:0])*dt)):tied?runV:max(runV,min(own,g.v-9*dt)),runK)
    // (It does not come to rest in the room kept round a trunk: it slides on out of it first, for values.ease[1] s at the most.)
    if(g.in&&g.v<values.ease[0]&&g.ease<values.ease[1]){g.v=values.ease[0];g.ease+=dt}
    grade(c,g.x,g.d)
    g.dir+=wrap(lineA-g.dir)*clamp(dt*(.5+lineG/max(1.5,g.v)+2*dig))
    if(runT)g.dir+=wrap(runA-g.dir)*clamp(dt*values.steer*runT)
    shift(g,r,c,g.x+sin(g.dir)*g.v*dt,g.d+cos(g.dir)*g.v*dt)
    g.cut=g.v>0
    // One arm catches first: it swings round across the hill and holds there. (Running on, it comes round to run along its length, tip or tail first.)
    g.yaw+=.4*g.spin*dt*(1-dig)*(1-runK)+wrap(lineA+g.turn*PI/2-g.yaw)*clamp(dt*6*dig*(1-runK))+wrap(g.dir+(cos(g.yaw-g.dir)<0?PI:0)-g.yaw)*clamp(dt*values.steer*runK)
  }
  // What it meets takes the speed it had into it: square on, all of it.
  // (A trunk itself or something solid, `struck`: the room kept up the hill of a trunk only turns it and moves it aside.)
  // (Still going on after a sliding rider, runG, what it meets does not keep it: it goes along it and on,
  // in the air as well, and level with them or ahead; and only the trunk itself is in its way, not the room
  // kept round one. Out at the side limit, where shift holds it, its way on is in toward the run and down it,
  // so it is never wedged between a trunk or a net and that limit. A hard knock (g.caught): see trail.)
  const mid=c.center(g.d),free=runG>0?abs(g.x-mid)>bound(c,r,g.x,g.d)-1.25?atan2(sign(mid-g.x),1):runA:null,hit=fend(g,c,max(.02,g.v*dt)+shun(g,s,r,c,dt),free,1-runG)
  g.in=fended>1e-6
  if(struck>0){g.v*=struck<.98?Math.sqrt(1-struck*struck)*(1-.3*struck):free!=null?.25:0;g.spin*=1-struck;if(runF&&struck>=.5)g.caught=true}
  inside(g,r,c,x0,d0)
  lie(g,c)
}
// A rider on foot goes round a trunk or anything solid, not through it:
// pushed back out of it, a little at a time, along the way out, and from a
// little further off than physics.js would knock into it.
// A net they duck under (solids.js lets them). s.nx, s.nd: the way out of
// the deepest thing met this tick, for going along it.
function round(r,c,most,s){
  let deep=0
  s.nx=s.nd=0
  for(const t of c.trees||[]){
    if(abs(t.d-r.d)>t.r+1)continue
    const k=hypot(r.x-t.x,r.d-t.d),in_=t.r+.4-k
    if(in_>0&&k>1e-6){
      const m=min(in_,most)/k
      if(in_>deep){deep=in_;s.nx=(r.x-t.x)/k;s.nd=(r.d-t.d)/k}
      r.x+=(r.x-t.x)*m;r.d+=(r.d-t.d)*m
    }
  }
  for(const o of c.solids||[]){
    // (On foot a marker pole is walked round as well, not stood in.)
    if(abs(o.d-r.d)>=o.R+1||o.kind==='person'||o.kind==='net')continue
    const q=contact(o,r.x,r.d,person+.1)
    if(q){
      const m=min(q.pen,most)
      if(q.pen>deep){deep=q.pen;s.nx=q.nx;s.nd=q.nd}
      r.x+=q.nx*m;r.d+=q.nd*m
    }
  }
}
function go(s,phase){s.phase=phase;s.t=0;s.press=0}
function say(s,emit,text){s.said=s.age;emit('prompt',text)}
function next(r,s,emit,c){
  const off=loose(s)
  if(off){
    // On foot nobody goes backwards: a skier who fell riding switch (the
    // figure is drawn facing back along r.yaw) faces the way they walk
    // from here on, and sets off forwards. Half a turn on the heading and
    // the switch off together: the figure does not move.
    if(r.switch&&!r.board){r.switch=false;s.yaw+=PI;r.yaw=s.yaw}
    go(s,'walk')
    say(s,emit,off>1?'Walk to your skis: hold any control':'Walk to your ski: hold any control')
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
  // The stagger the figure shows comes on with the grab, never in one frame.
  s.sway+=(r.wobble-s.sway)*clamp(dt*values.sway)
  // Down from the first moment (a flip landed part of the way over).
  if(s.phase!=='grab'&&!s.told){s.told=true;emit('down',s.kind)}
  // Knocked onto a new way (swerve), the body comes round to it as it
  // slides: not at all stopped dead, where it lies as it fell; and the
  // rest of the way as the rider gets up.
  if(s.swing)s.swing*=1-clamp(dt*(moving(s)?values.swerve*clamp(r.speed/4):s.phase==='rest'?0:3))
  bridge(s,r,c,dt)
  // Going down forward with the skis still on, the legs swing round from
  // the moment the body goes: the rider lands on the hands beside the skis
  // and ends up on a hip, skis below, the way a hip slide does.
  if(s.kind==='forward'&&!s.over&&s.phase!=='grab')s.round=min(1,s.round+dt/values.round)
  let walking=0
  switch(s.phase){
    case 'grab':
      // On the halfpipe's wall the rider comes round to slide down the pipe:
      // left running up it they would be thrown off the lip.
      if(s.pipe)r.yaw+=clamp(c.direction(r.d)-r.yaw,-8*dt,8*dt)
      // 'down' is the moment the fight is lost and the body starts to go.
      if(s.t>=s.grab){go(s,'fall');s.told=true;emit('down',s.kind)}
      break
    case 'fall':
      if(s.t>=values.drop)go(s,s.kind==='tumble'?'roll':'slide')
      break
    case 'roll':{
      // Over and over while there is speed to roll on. It ends as the body
      // comes round toward its back with a last part-turn (values.flop) to
      // go, which the slide eases out, so the roll never stops short and
      // never has to hurry round.
      s.spin=min(11,2+.55*r.speed)*(1-.4*smooth(0,1.6,s.t))
      s.roll+=dt*s.spin
      const at=restRoll(board,s.fore)
      let left=((at-s.roll)%TAU+TAU)%TAU
      // (Looked for from a little above rollOut, a turn's worth of slowing
      // before; `late` is only there so it always ends.)
      const due=r.speed<values.rollOut+4.5||s.t>values.rollTime-1.2,late=r.speed<values.rollOut-4.5||s.t>values.rollTime+.8
      if(due&&left>=values.flop[0]&&left<=values.flop[1]||late){
        left=max(left,.05)
        s.from=s.roll;s.arc=left;s.rest=s.roll+left
        s.coast=clamp(2*left/s.spin,.3,1.6)
        go(s,'slide')
      }
      break
    }
    case 'slide':
      if(s.kind==='tumble'){
        // The last of the roll: from the rate it had to none, onto the back.
        const u=clamp(s.t/s.coast),m=min(2.6,s.spin*s.coast/s.arc)
        s.roll=u<1?s.from+s.arc*u*(m+u*(3-2*m+u*(m-2))):s.rest
      }
      // Over the tips: on over the head and round onto the back, once.
      if(s.over&&s.roll<PI){
        s.roll=min(PI,s.roll+dt*(2.8+.12*r.speed))
        if(s.roll>=PI)s.done=s.t
      }
      if(s.stopped&&!(s.over&&s.roll<PI)&&!(s.kind==='tumble'&&s.t<s.coast)){
        s.yaw=r.yaw
        go(s,'rest')
        if(!quick)say(s,emit,'Get up: press any control')
      }
      break
    case 'rest':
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
        // Quick recovery has brought the skis back to the boots (ski()).
        if(quick)for(const g of s.gear)g.on=true
        next(r,s,emit,c)
      }
      break
    case 'walk':{
      if(!loose(s)){next(r,s,emit,c);break}
      // One ski at a time, the nearest first.
      let g=s.gear[s.target]
      if(!g||g.on){
        let near=1e9
        for(const o of s.gear){if(o.on)continue;const k=hypot(o.x-r.x,o.d-r.d);if(k<near){near=k;g=o}}
        s.target=s.gear.indexOf(g);s.walked=0;s.near=near;s.stall=0;s.detour=0;s.tries=0
      }
      const best=hypot(g.x-r.x,g.d-r.d)
      // foot: stood on foot beside a ski; from here on the figure stays stood up.
      if(best<.32){go(s,'clickin');s.foot=1;say(s,emit,quick?'Click in':'Click in: hold any control to hurry');break}
      // A press sets them walking; held, they hurry.
      if(active)s.go=1
      if(quick||s.go){
        // To the spot beside the ski where the boot is over its binding.
        // Turn to face it, then across or down the hill at walking pace and
        // up it a sidestep at a time; over the last steps square up along
        // the ski. The heading only ever turns, never jumps.
        const close=1-smooth(.5,1.5,best),tx=g.x-cos(g.yaw)*g.side*.13,td=g.d+sin(g.yaw)*g.side*.13,far=hypot(tx-r.x,td-r.d)
        // A walking pace whatever the distance (values.walk, values.climb):
        // left to it after the press, or hurrying with a control held
        // (values.pace). The ski is never far (trail), so nothing is paced to it.
        // Only for a ski left further off than values.reach (held up far
        // back, thrown on ahead) does a hurrying rider step out more, so the
        // walking is still over in about values.dash; and only so far (pace[2]).
        if(!s.rush){
          let way=best,far=best
          for(const o of s.gear)if(!o.on&&o!==g){way+=hypot(o.x-g.x,o.d-g.d);far=max(far,hypot(o.x-r.x,o.d-r.d))}
          s.amble=values.pace[0];s.rush=far>values.reach?clamp(way/(values.climb*values.dash),values.pace[1],values.pace[2]):values.pace[1]
        }
        const hurry=quick||active?s.rush:s.amble
        // Round on the spot no faster than a person steps round, and slower
        // with a ski on, which has to be lifted round with the foot.
        const swing=min(5*hurry,values.pivot[loose(s)<2?1:0])*dt
        // Held up (a net, a hut): along it for a few steps, the way the
        // middle of the run lies, and then for the ski again.
        const direct=atan2(tx-r.x,td-r.d)
        if(s.stall>1.2/max(1,hurry)){
          // Along what is in the way (the way round that suits the ski
          // first, then the other, a little further each time); with
          // nothing touching, off towards the middle of the run.
          s.stall=0;s.tries++;s.detour=(2+.3*s.tries)/hurry
          if(s.nx||s.nd){
            const k=(sin(direct)*-s.nd+cos(direct)*s.nx>=0?1:-1)*(s.tries%2?1:-1)
            s.aside=atan2(-s.nd*k,s.nx*k)
          }else s.aside=direct+1.25*(sign(wrap(atan2(c.center(r.d)-r.x,1e-3)-direct))||1)
        }
        const aside=s.detour>0,to=aside?s.aside:direct,err=wrap(to-s.yaw)
        s.yaw+=clamp(wrap(to+wrap(g.yaw-to)*close-s.yaw),-swing,swing)
        const climb=(c.heightAt(g.x,g.d)-c.heightAt(r.x,r.d))/max(.5,best)
        const pace=mix(values.walk,values.climb,smooth(0,.35,climb))*hurry*smooth(0,.4,s.t)*mix(max(0,cos(err)),.5,close)
        if(aside){r.x+=sin(to)*pace*dt;r.d+=cos(to)*pace*dt;s.detour-=dt;s.near=best+.05}
        else{
          const k=far>1e-6?min(far,pace*dt)/far:0
          r.x+=(tx-r.x)*k;r.d+=(td-r.d)*k
          // Held up is no nearer for a while once faced the right way (turning round is not held up).
          if(best<s.near-.05){s.near=best;s.stall=0}else if(abs(err)<.8)s.stall+=dt
        }
        round(r,c,2*pace*dt,s)

        // No way round after a good many tries, or a few once they stand beside it: the ski is slid out to the rider.
        if(s.tries>(best<4?3:10)){
          const x=r.x+cos(g.yaw)*g.side*.13,d=r.d-sin(g.yaw)*g.side*.13,k=min(1,3.5*dt/max(.01,hypot(x-g.x,d-g.d)))
          g.x+=(x-g.x)*k;g.d+=(d-g.d)*k;g.cut=true;lie(g,c)
        }
        s.walked+=pace*dt
        // Faster on foot is longer steps as well as quicker ones.
        s.stride+=pace*dt*values.stride/(1+.25*max(0,hurry-1))
        walking=pace>.05?1:0
      }else if(s.age-s.said>values.say)say(s,emit,loose(s)>1?'Walk to your skis: hold any control':'Walk to your ski: hold any control')
      break
    }
    case 'clickin':{
      const g=s.gear[s.target],rate=active?values.hurry[1]:1
      s.t+=dt*(rate-1)
      if(g&&!g.on){
        // Square up along the ski and step across so the boot is over its
        // binding: the ski stays where it lies.
        const swing=min(3*rate,values.pivot[loose(s)<2?1:0])*dt
        s.yaw+=clamp(wrap(g.yaw-s.yaw),-swing,swing)
        const k=clamp(4*rate*dt)
        r.x+=(g.x-cos(s.yaw)*g.side*.13-r.x)*k;r.d+=(g.d+sin(s.yaw)*g.side*.13-r.d)*k
        // Held off the last of the way (the side of the run, a wall): the
        // ski is drawn in under the boot before the toe goes in.
        if(s.t>values.click*.5){
          const x=r.x+cos(s.yaw)*g.side*.13,d=r.d-sin(s.yaw)*g.side*.13,far=hypot(x-g.x,d-g.d)
          if(far>.02){const m=min(1,.6*rate*dt/far);g.x+=(x-g.x)*m;g.d+=(d-g.d)*m;lie(g,c)}
        }
        // Snow off the sole, toe in, and the heel goes down.
        if(s.t>=values.click*.8){g.on=true;emit('clickin')}
      }
      if(s.t>=values.click)next(r,s,emit,c)
      break
    }
    case 'turn':{
      // A look up the hill, then round to face back down the run, the
      // short way (however many times the walk turned them about: s.yaw is
      // not kept within a turn, and camera.js follows it whichever turn it
      // is on), and push off.
      const span=s.gear.length&&!quick?values.turnLoose:values.turn
      const ahead=atan((c.center(r.d+20)-r.x)/20),rate=quick?values.turn/values.quickTurn:active?values.hurry[2]:1
      s.t+=dt*(rate-1)
      // (Stepped round on the skis, not spun: hurrying is only half as quick
      // again. Quick recovery comes round as it always did.)
      const swing=(quick?5*rate:values.spinUp*mix(1,rate,.5))*dt
      if(s.t>=span*.4)s.yaw+=clamp(wrap(ahead-s.yaw),-swing,swing)
      // The skis come round with the clock, however it is hurried, so they
      // are straight when the rider sets off (physics.js only eases r.skid).
      r.skid=skid(r)
      // Unsteady setting off, coming on as they turn (not all at once).
      r.wobble=max(r.wobble,.25*smooth(.5,1,s.t/span))
      if(s.t>=span&&abs(wrap(ahead-s.yaw))<.03){
        finish(r,s,ahead)
        // Without the steering assist nothing pushes a stopped rider.
        if(manual)emit('prompt','Hold Tuck to push off')
      }
      break
    }
  }
  // step: 0..1 the feet are stepping (eased, so a walk starts and stops on both feet).
  s.step+=(walking-s.step)*clamp(dt*7)
}
function up(r,s,emit){
  emit('getup')
  // With a ski off there is nothing to bring round: straight to the feet.
  s.span=r.board?values.upBoard:loose(s)?values.upLoose:values.up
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
// and ploughs (more the faster it goes, and more tumbling), what the rider
// holds back on a steep pitch (values.steep), and after a few seconds the
// rider digging in, which holds on any slope. Off the snow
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
      // On a steep pitch the rider fights it from the first: heels, hands
      // and edges hold back a share of what the slope adds over an ordinary one.
      const held=down*values.steep[1]*max(0,g-values.steep[0])
      // Off the side of the run the snow is deep and soon stops a body
      // (r.off, physics.js: 0 on the piste, 1 from 2.9 m out).
      a=g-held-down*rolling*(body[s.kind]+values.plough*speed*speed)-down*(r.off||0)*(values.deep[0]+values.deep[1]*speed)
        -smooth(values.dig[0],values.dig[1],s.slid)*(values.arrest+max(0,g-held))-(s.slid>values.long||s.age>20?8:0)
    }
    // (slow: m/s2 the body is losing, for the loose ski behind it: trail.)
    s.slow=-a
    // What the bank took (banked), over a third of a second.
    if(s.shed>0){a-=s.shedding;s.shed-=s.shedding*dt}
    r.speed=clamp(speed+a*dt,0,43)
    s.stopped=s.phase==='slide'&&s.t>.25&&r.speed<.5
    if(s.stopped)r.speed=0
  }else if(r.contact!==false){
    r.speed=0
    r.yaw=s.yaw
  }else if(s.shed>0&&moving(s)){
    // (Thrown off the snow at the bank, it is the bank that slows the body all the same.)
    const lose=min(s.shed,s.shedding*dt)
    r.speed=max(0,r.speed-lose);s.shed-=lose
  }
}
// Where the body points against its slide (r.skid): a hip slide goes
// sideways, a board comes across the hill into it, the rest go straight.
// To get up, a skier brings the skis round across the hill (s.across) and
// stands there for the look up it, then lets the tips drop.
export function skid(r){
  const s=r.crash
  if(!s)return 1.22*(r.downSide||1)
  // (On foot, and from then on: the rider faces the way they stand.)
  if(s.phase==='walk'||s.phase==='clickin'||s.foot)return 0
  const rev=r.switch?-1:1
  let a=0
  if(s.kind==='side')a=1.22*s.side
  else if(s.kind==='forward'&&!s.over)a=1.22*s.side*smooth(0,1,s.round)
  else if(s.kind==='toe')a=PI/2*rev
  else if(s.kind==='heel'||(s.kind==='tumble'&&r.board))a=-PI/2*rev
  // (s.swing: what a knock turned the slide by is still to come round.)
  if(s.phase==='grab')return .7*a*smooth(0,s.grab,s.t)+s.swing
  if(!r.board)a=mix(a,1.22*s.side,s.across)
  a+=s.swing
  // A board swings straight as the rider stands; skis after the look up the hill.
  if(s.phase==='turn')return a*(1-(r.board?smooth(0,.6,s.t/values.turn):smooth(.4,.9,s.t/values.turn)))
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
// The key poses of a fall, made once for each way it can go and kept
// (nothing is made while a fall is drawn; nobody writes to them).
const kinds={side:0,back:1,forward:2,tumble:3,toe:4,heel:5},made=[]
const keys=(kind,board,s)=>made[((((kinds[kind]??5)*2+(board?1:0))*2+(s.side>0?1:0))*2+(s.over?1:0))*3+min(2,s.gear.length)]??=make(kind,board,s)
// Sat up on the snow with a ski off, before the feet are drawn under.
const satUp=key([0,.13,.45],[.35,0,0],[[-.42,.05,.45],[.42,.05,.45]],[0,1,-.3,.15],0,0,[0,0,0],0,.6)
function make(kind,board,s){
  const o=s.side>0?1:-1
  // (A ski off in a fall that would have kept them, stopped dead against
  // something: up out of a squat, with nothing to push up over.)
  const sit=s.gear.length?satUp:sat(o),push=s.gear.length?squat:pushed(o)
  switch(kind){
    case 'side':return {
      // (Not a T: the arm up the hill reaches up and forward, bent; the
      // one down the hill goes out low toward the snow it is about to meet.)
      reel:key([.24*o,.72,.06],[.12,-.42*o,.1*o],hands(o,[.78,.36,-.3],[.5,1.38,-.38]),[-.25*o,.5,-1,.06],0,0,[0,0,0],0,.2),
      rest:key([.52*o,.13,.12],[.2,-1.2*o,.35*o],o>0?[[.3,.3,-.25],[.95,.05,.15]]:[[-.95,.05,.15],[-.3,.3,-.25]],[-.4*o,.7,-.6,.05],0,0,[0,0,0],.2),
      sit,push}
    case 'back':return {
      reel:key([0,.6,.3],[-.32,0,0],[[-.85,1.5,-.15],[.85,1.5,-.15]],[0,.5,-1,.1],0,0,[0,0,0],.2,.2),
      rest:key([0,.13,.6],[-.55,0,0],[[-.38,.05,.95],[.38,.05,.95]],[0,1,-.2,.14],0,0,[0,0,0],-.25),
      sit,push}
    case 'forward':{
      // (Thrown forward the arms go out wide and ahead, one high and one low
      // as they windmill: not level out to the sides like a T.)
      const reel=key([0,.9,-.2],[.95,0,0],hands(o,[.85,.95,-.5],[.7,1.45,-.55]),[0,.3,-1,.1],0,0,[0,0,0],-.5,.2)
      // The skis stayed on, or the rider was stopped dead: down onto the
      // hands and knees, then round onto the hip.
      if(!s.over)return {reel,
        down:key([.3*o,.42,-.16],[1.25,-.35*o,.25*o],hands(o,[.5,.05,-.8],[.2,.05,-.85]),[-.3*o,.35,-1,.08],0,0,[0,0,0],-.35),
        rest:key([.52*o,.13,.12],[.2,-1.2*o,.35*o],o>0?[[.3,.3,-.25],[.95,.05,.15]]:[[-.95,.05,.15],[-.3,.3,-.25]],[-.4*o,.7,-.6,.05],0,0,[0,0,0],.2),
        sit,push}
      // Over the tips: a dive onto the chest, a roll over the head, and
      // onto the back, flat with both skis gone, knees up with one still on.
      return {reel,
        dive:key([0,.95,.02],[.1,0,0],[[-.32,1.55,-.25],[.32,1.55,-.25]],[0,.1,-1,.1],-PI/2,0,[0,.95,0],-.5),
        roll:key([0,.6,.05],[1.1,0,0],[[-.2,.55,-.45],[.2,.55,-.45]],[0,.3,-1,.1],0,0,[0,.6,-.2]),
        rest:s.gear.length>1?
          key([0,.93,0],[-.05,0,0],[[-.65,.9,.1],[.65,.9,.1]],[0,.2,-1,.08],PI/2,0,[0,.93,0],.2):
          key([0,.13,.62],[-1.25,0,0],[[-.6,.05,.8],[.6,.05,.8]],[0,1,-.25,.12],0,0,[0,0,0],.5),
        sit:satUp,push:squat}
    }
    case 'tumble':
      if(board)return {
        reel:key([.2,.76,0],[.5,0,B],[[.3,1.25,-.62],[.3,1.25,.62]],[1,.3,0,.05],0,0,[0,0,0],0,.2),
        // (Hands round the knees, a forearm's length off the shoulders: held
        // in at the chest the arm is folded shut and the elbow swings wildly.)
        roll:key([-.15,.5,0],[.9,0,B],[[.42,.38,-.3],[.42,.38,.3]],[.6,.3,0,.05],0,0,[0,.5,0]),
        rest:key([-.55,.14,0],[-.25,0,B],[[-.85,.05,-.25],[-.85,.05,.25]],[.6,1,0,.05],0,.35,[-.16,0,0],-.1),
        mid:key([-.2,.45,0],[.45,0,B],[[-.4,.05,-.2],[-.4,.05,.2]],[.6,.6,0,.05],0,.1,[-.16,0,0])}
      return {
        reel:key([0,.9,-.2],[.95,0,0],hands(o,[.85,.95,-.5],[.7,1.45,-.55]),[0,.3,-1,.1],0,0,[0,0,0],-.5,.2),
        roll:key([0,.6,.05],[1.1,0,0],[[-.2,.55,-.45],[.2,.55,-.45]],[0,.3,-1,.1],0,0,[0,.6,-.2]),
        rest:key([0,.93,0],[-.05,0,0],[[-.65,.9,.1],[.65,.9,.1]],[0,.2,-1,.08],PI/2,0,[0,.93,0],.2),
        sit:satUp,push:squat}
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
const blended=['hip','torso','knee','pivot']
function blend(a,b,t,o){
  for(const k of blended){o[k]=arr(o[k],a[k].length);for(let i=0;i<a[k].length;i++)o[k][i]=mix(a[k][i],b[k][i],t)}
  o.hand??=[[0,0,0],[0,0,0]]
  for(let h=0;h<2;h++)for(let i=0;i<3;i++)o.hand[h][i]=mix(a.hand[h][i],b.hand[h][i],t)
  o.ax=mix(a.ax,b.ax,t);o.az=mix(a.az,b.az,t);o.head=mix(a.head,b.head,t);o.elbow=mix(a.elbow,b.elbow,t)
  return o
}
const copy=(a,o)=>blend(a,a,0,o)
// A rider who has slid long enough to be digging in comes up off the snow
// onto the uphill hand as they slow, part of the way to sitting, and stops
// like that. (Not from flat on the back, which has further to come.)
const prop=(s,k)=>!k.sit||k.rest.ax||s.kind==='tumble'||k.sit===satUp?0:.32*smooth(values.dig[0]-1,values.dig[0]+1.5,s.slid)
// How much of a balance grab shows before the body goes down.
const reeling=.7

// The figure's targets for this moment of the fall, into out (reused).
//   on      0..1 how far the figure is in the fall pose rather than riding
//   side    the hip a skier slides on (+1 right), 0 when on neither
//   walk    0..1 stood on foot, feet close; step: 0..1 stepping, at `stride`
//           (rad of step cycle); stomp/stompSide the boot lifted to step
//           into a ski, heel: 0..1 its toe in the binding and the heel still up
//   off     [left,right] a ski is off that foot; tracks: skis still cut the snow
//   look    radians the head turns to look up the hill before setting off
//   splay   -1..1 a ski kept on in a fall over the tips is twisted out square
//           (+ the right one), so it lies level whichever way up the body is
//   sway    0..1 the stagger to show (r.wobble, eased in through a fall)
//   rise    [left,right] m each boot is lifted on foot so its ski lies on the snow
//   settle  0..1 how firmly the figure's lowest point is put on the snow: as
//           `on`, but sooner for a body that comes down already turned over
const part={}
// Turning over and over: laid about x on skis and about z on a board.
// (fore -1: a skier going backwards goes over their back.)
const laid=(out,board,a,fore=1)=>{out.ax=board?0:-a*fore;out.az=board?-a:0}
// The middle a flip turns about (rider.js), where a roll that carries one on begins.
const flipMiddle=[0,.95,0]
export function pose(r,out={}){
  const s=r?.crash
  out.settle=-1
  out.on=0;out.walk=0;out.step=0;out.stomp=0;out.heel=0;out.side=0;out.tracks=false;out.look=0;out.elbow=1;out.splay=0
  out.sway=s&&moving(s)?s.sway:r?.wobble||0
  out.off=arr(out.off,2);out.off[0]=out.off[1]=0
  out.rise=arr(out.rise,2);out.rise[0]=s?s.rise[0]:0;out.rise[1]=s?s.rise[1]:0
  if(!s)return out
  const board=!!r.board,k=keys(s.kind,board,s),t=s.t
  for(const g of s.gear)if(!g.on&&!g.held)out.off[g.side>0?1:0]=1
  out.kind=s.kind;out.phase=s.phase
  out.side=s.kind==='side'?s.side*(r.switch?-1:1):s.kind==='forward'&&!s.over?s.side*(r.switch?-1:1)*smooth(0,1,s.round):0
  out.stride=s.stride
  const roll=s.kind==='tumble'
  // Over the tips with one ski gone, the other is still on: which foot.
  const kept=s.over&&s.gear.length===1?-s.gear[0].side:0
  switch(s.phase){
    case 'grab':
      // Arms out and the body going the way of the fall, still on the feet.
      out.on=s.reel*smooth(0,s.grab,t)
      copy(k.reel,out)
      out.tracks=true
      break
    case 'fall':{
      // From the feet to the snow, gathering pace as it goes; a board slam
      // overshoots onto the back and rocks forward again as it slides.
      const u=clamp(t/values.drop),v=u*u*(3-2*u)*u
      out.on=mix(s.reel,1,smooth(0,.6,u))
      // (With the skis on, forward: onto the hands and already coming round.)
      blend(k.reel,roll?k.roll:s.over?k.dive:k.down?blend(k.down,k.rest,smooth(0,1,s.round),part):k.rest,v,out)
      if(roll)out.ax=out.az=0
      if(s.kind==='heel')out.az=1.1*v
      if(s.kind==='toe')out.az=-1.35*v
      if(kept)out.splay=kept*smooth(0,.5,u)
      out.tracks=(s.kind==='side'||!!k.down)&&!out.off[0]&&!out.off[1]
      break
    }
    case 'roll':
      out.on=1;copy(k.roll,out);laid(out,board,s.roll,s.fore)
      if(s.flipped){
        // Down from a flip part of the way over: the figure is as it was
        // in the air, about the same middle, and folds into the roll.
        // (It drops the last of the way to the snow in a tenth of a second:
        // lying back in the air its boots' height was still that of its feet.)
        const v=smooth(0,.25,s.age)
        out.on=max(.02,v);out.settle=smooth(0,.12,s.age)
        for(let i=0;i<3;i++)out.pivot[i]=mix(flipMiddle[i],k.roll.pivot[i],v)
      }
      break
    default:{
      out.on=1
      if(s.phase==='slide'||s.phase==='rest'||s.phase==='strap'){
        const up=prop(s,k)
        if(k.down)blend(k.down,k.rest,smooth(0,1,s.round),out)
        else copy(k.rest,out)
        if(roll&&s.phase==='slide'){
          // Uncurl into the lie as the roll runs out.
          const u=smooth(.25,1,s.t/s.coast)
          blend(k.roll,k.rest,u,out)
          laid(out,board,s.roll,s.fore)
          // A board rider's hands go from the knees to the snow behind
          // them: out wide on the way, not back through the shoulders
          // (where the elbows would flip over).
          if(board){const w=.25*sin(PI*u);out.hand[0][2]-=w;out.hand[1][2]+=w}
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
          // The ski still on stays square until the foot is flat on the
          // snow again, then swings round to point down the hill.
          if(kept)out.splay=kept*(s.roll<PI?1:1-smooth(.4,1.1,s.t-s.done))
        }
        if(up)blend(out,k.sit,up*(s.over&&s.phase==='slide'?s.roll<PI?0:smooth(.45,1.2,s.t-s.done):1),out)
        if(s.kind==='heel'&&s.phase==='slide')out.az=mix(1.1,k.rest.az,smooth(.05,.7,s.t))
        if(s.kind==='toe'&&s.phase==='slide')out.az=mix(-1.35,k.rest.az,smooth(0,.4,s.t))
        out.tracks=(s.kind==='side'||!!k.down)&&s.phase==='slide'&&!out.off[0]&&!out.off[1]
        if(s.phase==='slide'){
          // The snow knocks a sliding body about, less as it slows.
          const a=clamp(r.speed/9)*(board?.5:1)*smooth(0,.3,s.t),w=s.age*8.3+s.seed*9
          out.torso[0]+=.09*a*sin(w)
          out.head+=.12*a*sin(w*1.3+1)
          out.hand[0][1]+=.14*a*(.5+.5*sin(w*.9+2));out.hand[1][1]+=.14*a*(.5+.5*sin(w*1.1+4))
          out.knee[1]+=.2*a*sin(w*.7+3)
          if(!s.over&&!roll){
            // Arms and knees thrown about as it lands, settling in a second or so.
            const f=a*(1-smooth(.2,1.4,s.t))
            out.hand[0][1]+=.2*f*(.5+.5*sin(w*1.6));out.hand[1][1]+=.2*f*(.5+.5*sin(w*1.9+2))
            out.knee[3]+=.12*f*(.5+.5*sin(w*1.5))
          }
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
        }else if(u<.45)blend(k.rest,k.sit,mix(prop(s,k),1,smooth(0,.34,u)),out)   // sit up; the skis come round
        else if(u<.72)blend(k.sit,k.push,smooth(.45,.72,u),out)   // over the feet, off the uphill hand
        else{copy(k.push,out);out.on=1-smooth(.72,1,u)}            // and up
      }else{
        // On foot, or stood by the ski: upright over the feet, poles in hand.
        copy(afoot,out)
        out.step=s.step
        if(s.phase==='walk'){
          // A rider on foot steps. Coming to their feet the walking stance eases in, it does not
          // pop; once they have stood beside a ski (foot) they stay stood, feet close.
          out.on=s.foot?1:smooth(0,.3,t)
          out.walk=s.foot?1:smooth(0,.25,t)
        }else if(s.phase==='clickin'){
          out.walk=1
          // The boot comes up and is knocked twice to shed the snow, goes
          // toe first into the binding, and the heel is stamped down.
          const g=s.gear[s.target],u=clamp(t/values.click),o=g?.side||1,i=o>0?1:0
          out.stompSide=o
          const knock=smooth(.04,.14,u)*(1-smooth(.46,.56,u))
          out.stomp=1.6*knock+.5*smooth(.56,.64,u)*(1-smooth(.76,.8,u))
          out.heel=smooth(.5,.62,u)*(1-smooth(.76,.8,u))-.5*knock*sin(u*TAU*5)
          // The hand on that side goes down to it with the pole.
          out.hand[i][0]=mix(out.hand[i][0],.3*o,knock);out.hand[i][1]=mix(out.hand[i][1],.6,knock);out.hand[i][2]=mix(out.hand[i][2],-.3,knock)
          out.torso[0]+=.3*knock+.12*out.heel
          out.torso[1]=.14*o*knock
          out.head=-.35*smooth(.02,.12,u)*(1-smooth(.82,.95,u))
        }else{
          // Stood up: the look up the hill, and the pose eases back to
          // riding, from stood on foot or from the push up. A board rider
          // is in their riding stance as soon as they are up.
          const u=clamp(t/(s.gear.length&&!s.quick?values.turnLoose:values.turn)),back=1-smooth(.35,.8,u)
          out.on=board?0:s.foot?back:.7*back*smooth(0,.3,u)
          out.walk=s.foot*back
          out.look=-1.15*s.look*smooth(0,.25,u)*(1-smooth(.45,.8,u))
        }
      }
    }
  }
  if(out.settle<0)out.settle=out.on
  return out
}
// A knock has turned the way a body on the snow is going, all in one tick
// (the bank at the side of the run, a wall it slid into, the hit that began
// the fall): physics.js says what the heading was before it (`from`). The
// body does not turn with it there and then: it keeps the way it faced
// (r.skid takes the turn up) and comes round as it slides (s.swing, eased
// out in step). camera.js follows the same eased heading.
export function swerve(r,from){
  const s=r.crash,by=s&&moving(s)?wrap(r.yaw-from):0
  if(!by)return
  r.skid-=by;s.swing=wrap(s.swing-by)
}
// The bank at the side of the run (physics.js holds every rider inside it),
// met by a rider who is already down. On their feet it bounces them: 45 %
// of the speed gone and the heading set .3 rad back in off it, in one tick.
// Down, it takes the same share of the speed over values.bank[2] s (slide
// does the taking), and for as long as the body is against it turns the
// slide round toward that heading at values.bank[0] rad/s: never further,
// and not at all once it is going along the bank or away from it. `along`
// is the run's direction there, `side` the side of the run (+1 right).
// r.collision spaces the touches, as it does for a rider on their feet.
export function banked(r,along,side,dt){
  const s=r.crash
  if(!s||!moving(s))return
  const [rate,share,over,back]=values.bank
  if(r.collision<=0&&r.speed>1){r.collision=1.2;s.shed=share*r.speed;s.shedding=s.shed/over}
  const out=wrap(r.yaw-along)*side
  if(out>0)r.yaw-=side*min(out+back,rate*dt)
}
// How far down the rider's head is, 0 stood up to 1 on the snow, for the
// helmet camera: down through the balance grab and the fall, up again as
// the rider gets to their feet.
export function low(r){
  const s=r?.crash
  if(!s)return 0
  switch(s.phase){
    case 'grab':return .25*smooth(0,s.grab,s.t)
    case 'fall':return mix(.25,1,smooth(0,1,s.t/values.drop))
    case 'roll':case 'slide':case 'rest':case 'strap':return 1
    case 'up':return 1-smooth(.3,1,s.t/s.span)
  }
  return 0
}
