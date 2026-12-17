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
export const help='Steer in the air to spin. Press tuck or brake as you leave the lip to flip (add steer for a cork or a rodeo), tap jump in the air to go round twice, and land with the skis down the hill.'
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
// Leaving the snow: a new trick starts.
export function takeoff(r){
  r.axis=0;r.flip=0;r.flipVelocity=0;r.flipGoal=0;r.flipDir=1;r.picked=false
  r.peak=0;r.fromSwitch=!!r.switch;r.airAt=r.time;r.flight=null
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
// In the air, park and park line only: the inversion runs on by itself to a whole turn
// (quicker folded round a grab) and stops there; a tap of jump adds one.
export function air(r,u,dt,tap,c){
  pick(r,u,c)
  r.peak=max(r.peak,r.jump)
  spin(r,u,dt)
  if(!r.axis)return
  if(tap&&r.flipGoal<2*TAU)r.flipGoal+=TAU
  const left=r.flipGoal-r.flip
  const want=left>1e-4?min(flipRate*(1+.3*(r.grab||0))*(r.flipGoal>TAU?double:1),left*9):0
  r.flipVelocity+=(want-r.flipVelocity)*-Math.expm1(-dt*14)
  r.flip=min(r.flipGoal,r.flip+r.flipVelocity*dt)
}
// Steer spins the rider flat, as it always has. Let go and the spin
// carries on to the next half-turn if it is most of the way there, or
// eases back to the last one, so a spin is timed by when the stick is
// released rather than to a few hundredths of a second.
export const spinRate=7.4,carry=.35
export function spin(r,u,dt){
  const steer=Math.max(-1,Math.min(1,u.steer||0))
  let want=steer*spinRate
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
    grab:held?grabName(board,r.grabKind):'',held,switch:!!r.fromSwitch}
}
export function name(t){
  const deg=t.degrees?String(t.degrees):'',two=t.flips>1?'Double ':''
  let base
  if(t.axis===1)base=two+'Cork'+(deg?' '+deg:'')
  else if(t.axis===2)base=deg?two+'Rodeo '+deg:two+'Backflip'
  else if(t.axis===3)base=deg?two+'Misty '+deg:two+'Frontflip'
  else base=deg
  if(t.axis&&!t.flips)base=axes[t.axis].replace(/^./,s=>s.toUpperCase())+' attempt'
  const words=[t.switch&&(base||t.grab)?'Switch':'',base,t.grab].filter(Boolean).join(' ')
  return words||(t.switch?'Switch air':'Straight air')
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
  t.name=name(t)
  const tried=r.tried??={}
  const first=!!t.axis&&!tried[t.axis]
  if(t.axis)tried[t.axis]=1
  // Only the park puts a rider down for a hand still on the grab. Anywhere
  // else, a racer tucked over a roll reaches for the skis without meaning
  // to, and lands as they always have.
  const grab=c.mode==='park'?r.grab:0
  let landing=grade(t,{tech:r.tech,first,grab})
  const reason=landing==='clean'?'':grab>=.6&&grade(t,{tech:r.tech,first})!==landing?'grab':t.flipOff>t.spinOff?'flip':'spin'
  // Outside the park nobody spins or flips, and nothing there has ever put
  // a rider down.
  if(!park&&landing==='fall')landing='sketchy'
  const chained=r.combo>0&&r.comboFalls===r.falls&&r.airAt-r.comboAt<=values.window
  const combo=landing==='fall'?0:chained?r.combo+1:1
  const points=park?score(t,r,landing,combo||1):0
  if(landing==='fall')r.combo=0
  else{
    r.combo=combo;r.comboAt=r.time;r.comboFalls=r.falls
    const seen=r.seen??={}
    seen[t.name]=(seen[t.name]||0)+1
  }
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
    multiplier:landing==='fall'?1:min(values.comboMax,1+values.combo*(combo-1)),scored:park,air:r.air,reason,board:!!board
  }
}
