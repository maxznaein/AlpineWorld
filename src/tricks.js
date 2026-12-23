// Freestyle in the air: which axis a trick turns on, what it is called, how
// it landed and what it scores. Pure numbers on the rider state from
// physics.js, so the 120 Hz tick stays the only truth and a race or a ghost
// replays the same on every client. No clock, no Math.random.
//
// The rider asks at the lip: a fresh press of tuck or brake just before or
// just after leaving the snow picks an inverted axis (held all the way down
// the in-run it is only a tuck). With steer as well, tuck is a cork and
// brake a rodeo; alone, tuck is a front flip and brake a back flip. Steer
// spins as it always has. A tap of jump in the air goes round once more.
import {grabName} from './physics.js'
const {abs,round,max,min,PI}=Math
const TAU=2*PI
// 0 flat spin, 1 cork (rolled over sideways), 2 back (rodeo with a spin),
// 3 front (misty with a spin).
export const axes=['flat','cork','back','front']
export const help='Steer in the air to spin; tuck or brake at the lip flips (add steer: cork, rodeo), jump in the air goes twice. Ride onto a rail lined up to slide it, steer to balance, jump to pop off.'
// A press this long before the takeoff still counts as "at the lip"; after
// it the window stays open until the hands go down for a grab.
export const early=.32,late=.1
// One inversion takes about 1.1 s open, a little less folded round a grab.
export const flipRate=TAU/1.1
// Going round twice the rider folds up tighter and turns over quicker.
export const double=1.4
// Degrees off at the landing: up to `clean` rides away, up to `sketchy`
// is saved with a stagger, beyond is a fall (55 as it always was).
export const limits={clean:30,sketchy:55}
// Points for each part of a trick. Air, half-turns and the grab are 2.7's
// formula unchanged.
export const values={half:180,flip:360,axis:[0,150,100,120],combo:.25,comboMax:2,window:4.5,sketchy:.5}

// Every tick, on the snow or not: when tuck and brake were last pressed.
export function presses(r,u){
  const t=!!u.tuck,b=!!u.brake
  if(t&&!r.tuckHeld)r.tuckAt=r.time
  if(b&&!r.brakeHeld)r.brakeAt=r.time
  r.tuckHeld=t;r.brakeHeld=b
}
// Where tricks are done: the park, and a co-op shift on the park line.
export const freestyle=c=>c.mode==='park'||!!c.park
// Every piste can be ridden in Free Ride. Do not change timed/special modes
// or the co-op park line: their existing traces and scoring stay intact.
export const freeTricks=c=>c.mode==='free'&&!freestyle(c)
export const trickPop=6.4
const freeFlipRate=11.25

export function freeAir(r,u,dt,tap,popped,manual=false){
  r.peak=max(r.peak,r.jump)
  // Thrown up by a roll in the middle of a turn, the rider is only steering.
  if(r.hopped||r.picked)spin(r,u,dt,manual)
  const brake=!!u.brake,tuck=!!u.tuck,button=brake?'brakeAt':'tuckAt'
  // Braking or tucking over a natural roll is still just skiing. A hop
  // with a modifier held, or pressed after take-off, asks for a flip.
  if(r.hopped&&!r.picked&&(brake||tuck)&&(popped||r[button]>r.airAt)){
    const turn=abs(u.steer||0)>.3
    r.picked=true
    r.axis=brake?2:turn?1:3
    r.flipDir=r.axis===1?(Math.sign(u.steer)||1):1
    r.flipGoal=TAU
  }
  if(!r.axis)return
  if(tap&&r.flipGoal<3*TAU)r.flipGoal+=TAU
  const held=r.axis===2?brake:tuck
  const rate=freeFlipRate*(held?1:manual?.58:.92)*(r.flipGoal>TAU?double:1)
  // By hand: hold for another turn, let go to finish this one and land it.
  const goal=!manual?r.flipGoal:held?Infinity:Math.ceil(r.flip/TAU-.12)*TAU
  const remaining=goal-r.flip
  const want=remaining>1e-4?min(rate,remaining*24):0
  r.flipVelocity+=(want-r.flipVelocity)*-Math.expm1(-dt*22)
  const next=r.flip+r.flipVelocity*dt
  r.flip=min(max(goal,r.flip),next)
}
// Leaving the snow: a new trick starts.
export function takeoff(r){
  r.axis=0;r.flip=0;r.flipVelocity=0;r.flipGoal=0;r.flipDir=1;r.picked=false;r.folded=false
  r.peak=0;r.fromSwitch=!!r.switch;r.airAt=r.time;r.flight=null;r.dropped=false
}
// How long the flight from here will last: straight on over the run's own
// height with gravity, no drag. Worked out once a jump, so it is the same
// on every client.
export function flight(r,c,most=2.5){
  const sx=Math.sin(r.yaw)*r.speed,sd=Math.cos(r.yaw)*r.speed
  for(let t=1/30;t<most;t+=1/30){
    if(r.y+r.vy*t-4.905*t*t<=c.heightAt(r.x+sx*t,r.d+sd*t))return r.air+t
  }
  return r.air+most
}
// A fresh press at the lip picks the axis. Only once a trick. A press
// made while still on the snow may only be braking or tucking for speed,
// so it turns the rider over only if a whole turn fits in the flight
// ahead; one made in the air always does, as asked.
export function pick(r,u,c){
  if(r.picked||r.air>late)return
  const recent=k=>r[k]!=null&&r.airAt-r[k]<=early&&r[k]<=r.time
  const tuck=!!u.tuck&&recent('tuckAt'),brake=!!u.brake&&recent('brakeAt')
  if(!tuck&&!brake)return
  if(c&&(brake?r.brakeAt:r.tuckAt)<=r.airAt&&(r.flight??=flight(r,c))<TAU/flipRate)return
  const steer=u.steer||0,turn=abs(steer)>.3
  r.picked=true
  r.axis=brake?2:turn?1:3
  r.flipDir=r.axis===1?(Math.sign(steer)||1):1
  r.flipGoal=TAU
}
// In the air, park and park line only. With Trick assist (and for every
// scripted rider) the inversion runs on by itself to a whole turn (quicker
// folded round a grab) and stops there; a tap of jump adds one. Without it
// (`manual`) nothing stops it: the rider keeps turning over as long as they
// are in the air, quicker while the trick's own button is held (tucked up,
// and a grab tucks tighter still), about half as quick let go (opened out),
// and a tap of jump folds up for a double. Landing it is up to them. `high`
// is how high the rider is (park.height: over the pipe, from its coping).
export const open=.6,tight=1.12
export function air(r,u,dt,tap,c,manual=false,high=r.jump){
  pick(r,u,c)
  r.peak=max(r.peak,high)
  spin(r,u,dt,manual)
  if(!r.axis)return
  if(manual){
    if(tap)r.folded=true
    const held=r.axis===2?!!u.brake:!!u.tuck
    const want=flipRate*(held?tight:open)*(1+.3*(r.grab||0))*(r.folded?double:1)
    r.flipVelocity+=(want-r.flipVelocity)*-Math.expm1(-dt*14)
    r.flip+=r.flipVelocity*dt
    r.flipGoal=max(r.flipGoal,Math.ceil(r.flip/TAU-1e-9)*TAU)
    return
  }
  if(tap&&r.flipGoal<2*TAU)r.flipGoal+=TAU
  const left=r.flipGoal-r.flip
  const want=left>1e-4?min(flipRate*(1+.3*(r.grab||0))*(r.flipGoal>TAU?double:1),left*9):0
  r.flipVelocity+=(want-r.flipVelocity)*-Math.expm1(-dt*14)
  r.flip=min(r.flipGoal,r.flip+r.flipVelocity*dt)
}
// Steer spins the rider flat, as it always has. With Trick assist, let go
// and the spin carries on to the next half-turn if it is most of the way
// there, or eases back to the last one, so a spin is timed by when the
// stick is released rather than to a few hundredths of a second. Without
// it the spin runs on after the stick is let go and dies away (`settle`
// per second: some 80 degrees more from a full-speed spin), wherever that
// leaves the rider.
export const spinRate=7.4,carry=.35,settle=5
export function spin(r,u,dt,manual=false){
  const steer=Math.max(-1,Math.min(1,u.steer||0))
  let want=steer*spinRate
  if(manual&&abs(steer)<.25&&r.air>.12){
    r.spinVelocity*=Math.exp(-settle*dt)
    r.spin+=r.spinVelocity*dt
    return
  }
  if(abs(steer)<.25&&r.air>.12){
    const turning=Math.sign(r.spinVelocity)||Math.sign(r.spin)||1,h=r.spin/PI
    const goal=(turning>0?Math.ceil(h-carry):Math.floor(h+carry))*PI
    want=Math.max(-spinRate,Math.min(spinRate,(goal-r.spin)*7))
  }
  r.spinVelocity+=(want-r.spinVelocity)*-Math.expm1(-dt*11.5)
  r.spin+=r.spinVelocity*dt
}
// What really happened, rounded as riders count it: spins to 180, flips to
// whole inversions.
export function describe(r,board){
  const spin=abs(r.spin||0)/PI,half=round(spin)
  // A flip counts once it is at least three quarters of the way round.
  const turn=(r.flip||0)/TAU,flips=r.axis?Math.floor(turn+.25):0
  const held=r.grabTime>.22
  return {axis:r.axis||0,degrees:half*180,half,flips,spinOff:abs(spin-half)*180,flipOff:abs(turn-round(turn))*360,
    grab:held?grabName(board,r.grabKind):'',held,switch:!!r.fromSwitch,pipe:!!r.pipeAir}
}
export function name(t){
  const deg=t.degrees?String(t.degrees):'',two=t.free&&t.flips>=3?'Triple ':t.flips>1?'Double ':''
  let base
  if(t.axis===1)base=two+'Cork'+(deg?' '+deg:'')
  else if(t.axis===2)base=deg?two+'Rodeo '+deg:two+'Backflip'
  else if(t.axis===3)base=deg?two+'Misty '+deg:two+'Frontflip'
  else base=deg
  if(t.axis&&!t.flips)base=axes[t.axis].replace(/^./,s=>s.toUpperCase())+' attempt'
  // Straight up off a pipe wall and back down it is ridden away backwards.
  if(t.pipe&&!base)return [t.switch?'Fakie air':'Air to fakie',t.grab].filter(Boolean).join(' ')
  const words=[t.switch&&(base||t.grab)?'Switch':'',base,t.grab].filter(Boolean).join(' ')
  return words||(t.switch?'Switch air':'Straight air')
}
// Tricks chained within a few seconds of the last landing, without a fall
// between, build a combo; a fall ends it. Each landing is remembered by
// name, so repeats are worth less.
function chain(r,landing){
  const chained=r.combo>0&&r.comboFalls===r.falls&&r.airAt-r.comboAt<=values.window
  return landing==='fall'?0:chained?r.combo+1:1
}
function keep(r,name,landing,combo){
  if(landing==='fall'){r.combo=0;return}
  r.combo=combo;r.comboAt=r.time;r.comboFalls=r.falls
  const seen=r.seen??={}
  seen[name]=(seen[name]||0)+1
}
// Clean, sketchy or a fall. Kinder below technique stage 4 and on the
// first try of an inverted axis this run. A hand still on the grab at the
// snow is a fall, as it always was.
export function grade(t,{tech=4,first=false,grab=0}={}){
  const kind=(tech>=0&&tech<4?1.35:1)*(first?1.15:1)
  const off=max(t.spinOff,t.flipOff)
  let g=off<=limits.clean*kind?0:off<=limits.sketchy*kind?1:2
  if(grab>=.6)g=2
  return ['clean','sketchy','fall'][g]
}
// Coming down onto a rail, box or jib (park.js): the air is not a trick of
// its own (the slide is), but it has to arrive the right way up and turned
// along the feature, graded as a landing would be. A hand on a grab is left
// out: it is how a press is set up.
export function arrival(r){
  const t=describe(r,!!r.board)
  return grade(t,{tech:r.tech,first:!!t.axis&&!r.tried?.[t.axis]})
}
// Points for a landed trick in the park. Straight air, half-turns and the
// grab are worked out as 2.7 did, so a record set then is still a fair
// mark; everything else adds to it. Repeats of the same name this run are
// worth less (the air itself never is), and tricks chained within a few
// seconds of the last landing, without a fall, multiply.
export function score(t,r,landing,combo){
  if(landing==='fall')return 0
  const air=round(10*r.air)*10
  const rot=t.half*values.half
  const grab=t.held?80+round(r.grabTime*20)*10:0
  const inv=t.flips?t.flips*values.flip+values.axis[t.axis]:0
  const amp=round(max(0,(r.peak||0)-3))*10
  const sw=t.switch&&(rot||inv)?50+round(.02*(rot+inv))*10:0
  const seen=r.seen?.[t.name]||0
  const variety=max(.3,1/(1+.5*seen))
  const trick=air+(rot+grab+inv+amp+sw)*variety
  const mult=min(values.comboMax,1+values.combo*(combo-1))
  return round(trick*mult*(landing==='sketchy'?values.sketchy:1)/10)*10
}
// The landing: grade it, score it in the park, keep the combo and the
// record of what was done. Returns the `style` event; physics.js applies
// the fall or the stagger and sends it.
export function land(r,c,board){
  const park=freestyle(c)
  const t=describe(r,board)
  t.free=freeTricks(c)
  t.name=name(t)
  const tried=r.tried??={}
  const first=!!t.axis&&!tried[t.axis]
  if(t.axis)tried[t.axis]=1
  // Only the park puts a rider down for a hand still on the grab. Anywhere
  // else, a racer tucked over a roll reaches for the skis without meaning
  // to, and lands as they always have.
  const grab=c.mode==='park'?r.grab:0
  let landing=grade(t,{tech:r.tech,first,grab})
  // Down to the snow off the end or side of a rail, box or jib (park.js
  // sets r.dropped): no jump, so nothing is called, scored or counted,
  // unless the rider turned something on the way down (a spin out is a
  // trick) or came down badly (a fall is a fall). Already down: nothing.
  if(r.dropped){
    r.dropped=false
    if(r.crash||landing!=='fall'&&!t.half&&!t.flips&&!t.held)return null
  }
  const reason=landing==='clean'?'':grab>=.6&&grade(t,{tech:r.tech,first})!==landing?'grab':t.flipOff>t.spinOff?'flip':'spin'
  // Free-ride inversions can cause a fall. A plain spin is still recoverable.
  if(!park&&landing==='fall'&&!(t.free&&t.axis))landing='sketchy'
  const combo=chain(r,landing)
  const points=park?score(t,r,landing,combo||1):0
  keep(r,t.name,landing,combo)
  if(park){
    r.points+=points
    if(landing!=='fall'){r.spins+=t.half;r.grabs+=Number(t.held);r.flips=(r.flips||0)+t.flips}
  }
  r.trick={name:t.name,points,landing,combo:r.combo,at:r.time}
  return {
    // As before: clean means the rider stayed up (a sketchy landing still
    // counts for the story), angle the flat degrees, grab the held grab.
    clean:landing!=='fall',angle:t.degrees,points,grab:landing!=='fall'&&t.held?t.grab:'',late:grab>=.6,
    name:t.name,axis:axes[t.axis],degrees:t.degrees,flips:t.flips,switch:t.switch,landing,combo:landing==='fall'?0:combo,
    multiplier:landing==='fall'?1:min(values.comboMax,1+values.combo*(combo-1)),scored:park,air:r.air,reason,board:!!board,
    // Out of the halfpipe and back into it (park.js).
    pipe:t.pipe
  }
}

// Slides and grinds on the park's rails, boxes and jibs (park.js), named
// as riders call them: along the rail a 50-50; turned across it a slide
// (on skis front or back, on a board a boardslide or lipslide, by which
// way the body turned); weight on the tips or tails a nose or tail press;
// on the wall a wall-ride.
export const slides={ski:['Frontslide','Backslide'],board:['Boardslide','Lipslide']}
export function grindName(g,f,board){
  if(f.jib==='wall')return 'Wall-ride'
  if(g.slide)return slides[board?'board':'ski'][g.slide>0?0:1]
  return g.press>0?'Nose press':g.press<0?'Tail press':'50-50'
}
// Points for a slide: the feature, the metres slid, the style and the line
// (a small line is worth less, a large one more). Clean is ridden to the
// end or popped off with the balance kept; a wobble past 0.7 is sketchy
// (half); slipping off scores nothing, and from high up is a fall.
export const grindValues={metre:14,slide:60,press:70,switch:50,wobbly:.7}
export function grind(r,c,f,g,how,fell){
  const board=!!r.board,park=freestyle(c)
  const base=grindName(g,f,board)
  const sw=!!g.switch
  const name=(sw?'Switch ':'')+base
  const landing=how==='slip'?(fell?'fall':'sketchy'):g.worst>grindValues.wobbly?'sketchy':'clean'
  const length=min(g.q,f.len)
  const combo=chain(r,landing==='sketchy'&&how==='slip'?'fall':landing)
  let points=0
  if(park&&how!=='slip'){
    const seen=r.seen?.[name+' '+f.name]||0
    const variety=max(.3,1/(1+.5*seen))
    const style=(g.slide?grindValues.slide:g.press?grindValues.press:0)+(sw?grindValues.switch:0)
    const line=[.75,1,1.35][f.line]??1
    const mult=min(values.comboMax,1+values.combo*((combo||1)-1))
    points=round(((f.points||kindPoints[f.kind]||100)+grindValues.metre*length+style)*line*variety*mult*(landing==='sketchy'?values.sketchy:1)/10)*10
    r.points+=points
    r.grinds=(r.grinds||0)+1
  }
  if(how==='slip'){r.combo=0}
  else keep(r,name+' '+f.name,landing,combo)
  r.trick={name,points,landing,combo:r.combo,at:r.time}
  return {
    // Slipped off is not ridden clean, even when the rider stays up.
    clean:how!=='slip'&&landing!=='fall',angle:0,points,grab:'',late:false,
    name,axis:'flat',degrees:0,flips:0,switch:sw,landing,combo:how==='slip'?0:combo,
    multiplier:how==='slip'?1:min(values.comboMax,1+values.combo*((combo||1)-1)),scored:park,air:0,
    reason:how==='slip'?'balance':landing==='clean'?'':'balance',board,
    grind:{feature:f.name,kind:f.kind,jib:f.jib,line:['S','M','L'][f.line],length:round(length*10)/10,time:round((r.time-g.at)*100)/100,balance:round(g.worst*100)/100,how}
  }
}
const kindPoints={box:80,downbox:110,cbox:130,rail:120,downrail:160,kink:200,rainbow:180,log:90,tube:100,wall:120}
