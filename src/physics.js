import {clamp,mix,damp,smooth} from './trails.js'
import * as tricks from './tricks.js'
import {hitSolids} from './solids.js'
import * as crash from './crash.js'
import * as park from './park.js'
import {bound as sideBound} from './offpiste.js'
const {abs,atan,atan2,sin,cos,max,min,tan,hypot,floor}=Math
export const step = 1/120
export const penalty=2
export const elapsedText = (seconds, decimals=2) => {
  const whole = Math.round(seconds*10**decimals), unit=10**decimals
  return Math.floor(whole/(60*unit))+':'+String(Math.floor(whole/unit)%60).padStart(2,'0')+(decimals?'.'+String(whole%unit).padStart(decimals,'0'):'')
}
export function spawn(course, board = false) {
  return {
    x:0,d:0,y:course.heightAt(0,0),ground:course.heightAt(0,0),yaw:0,turn:0,edge:0,vy:0,speed:0,
    tuck:0, brake:0, pitch:-.043,bank:0,off:0,air:0,maxAir:0,jump:0,land:0,
    bump:0,fields:0,time:0, top:0, length:0, index:0, passes:0, streak:0,bestStreak:0, ended:false,board,
    trace:[], points:0, spins:0, spin:0, spinVelocity:0, switch:false, skid:0, skidSide:1, lean:0, edgeRate:0, press:0, terrainLoad:0, gaze:0, launch:0, takeoff:0, pumping:0, result:0, carve:0, rough:0, contact:true, lastTakeoff:-1, collision:0,
    // Snow contact: sideways load in g, how much of the turn is skidded,
    // what is under the edges, and the wind along the direction of travel.
    load:1, slip:0, wash:0, washTime:0, ice:0, soft:0, crust:0, wind:0, gust:0,
    // How far the skis are in the snow (metres), meltwater under the base,
    // and how packed or piled the snow here was left by earlier passes.
    sink:0, wet:0, rock:0, packed:0, pile:0,
    // Balance: a stagger that the rider saves, or a slide on the hip.
    wobble:0, down:0, downSide:1, falls:0,
    grab:0, grabTime:0, grabKind:0, grabs:0,
    // Freestyle (tricks.js): the inverted axis, how far round it, the combo.
    axis:0, flip:0, flipVelocity:0, flipGoal:0, flipDir:1, flips:0, combo:0,
    // Tree run and speed trap.
    tree:0, struck:-1, hits:0, trapIn:0, trapSpeed:0
  }
}
export const still = () => ({steer:0,brake:false,tuck:false,jump:false})
export const grabs={board:['Indy','Mute','Melon','Tail grab'],ski:['Safety','Mute','Japan','Tail grab']}
export const grabName=(board,kind)=>(board?grabs.board:grabs.ski)[kind]||''
// What a rider can do at each stage of learning (r.tech 0 to 3, set by the
// game; absent or 4 is everything): how much the edge holds, how quickly the
// feet answer, how low a tuck goes, how much plough or side slip is held,
// and how much of every turn is skidded. Names are in technique.js.
export const stages={
  ski:[[.46,.72,0,1,0],[.58,.8,.3,.55,.15],[.74,.9,.7,0,.4],[.92,1,1,0,.1]],
  board:[[.46,.7,0,1,0],[.58,.8,.3,.5,.2],[.74,.9,.7,0,.4],[.92,1,1,0,.1]]
}
// A fall (crash.js): how = {kind, speed, dir} picks the way it goes. The
// rider stays down (r.down) until they have got up and have their gear.
// The medal pilot (o.classic) still falls the 2.8 way: up by itself after
// 1.25 s, so par times do not move.
export function tumble(r,side,emit,how={}){
  if(r.crash)return
  if(r.classic){r.down=1.25;r.downSide=side;r.wobble=1;r.falls++;emit('fall');return}
  r.down=1;r.downSide=side;r.falls++
  // (begin keeps the stagger the rider was in, so the figure eases out of it.)
  const s=crash.begin(r,side,how)
  r.wobble=1
  emit('fall',s.kind)
  if(s.gear.length)emit('skioff')
}
// `o` carries the player's settings (save.js prefs): o.gentle keeps bank and
// ice falls away (absent, the assist does as it always did). o.classic is the
// 2.8 unassisted steering, which the medal pilot still rides so par stays put.
// A short Suncrest Free Ride pilot. Fractions of piste width keep the
// treatment consistent on bends, with soft changes at each boundary.
export const suncrestSnow=Object.freeze({from:245,to:365})
export function snowFeel(c,x,d,r={}){
  if(c.mode!=='free'||c.line<2||c.m?.id!=='vento'||c.route!==0||c.park||r.form!=null||d<=suncrestSnow.from||d>=suncrestSnow.to)return null
  const intensity=smooth(245,257,d)*(1-smooth(351,365,d))
  const side=(x-c.center(d))/max(1,c.half(d))
  const soft=smooth(.63,.98,abs(side)),ice=smooth(273,289,d)*(1-smooth(323,338,d))*smooth(.18,.38,-side)*(1-soft)
  return {ice:ice*intensity,soft:soft*intensity,groomed:(1-soft-ice)*intensity}
}
export function tick(r,c,u,dt,assist=true,emit=()=>{},o=null){
  if(r.ended)return
  const gentle=o?.gentle??assist,manual=!assist&&!o?.classic
  const board=r.board,freeTricks=tricks.freeTricks(c)
  r.time+=dt
  // The open mountain answers for the piste the rider is on now.
  c.follow?.(r)
  // By hand in free ride the powder beside the run can be skied (offpiste.js), once what stands in it is solid.
  r.wide=(manual||!!c.open)&&c.mode==='free'&&!!c.solids
  // On a rail, a box, a jib or the wall, or in the halfpipe (park.js).
  if((r.grind||r.pipe)&&park.ride(r,c,u,dt,emit,o,tumble))return settle(r,c,r.x,r.d,emit)
  // Evaluate the fall line and ski pressure at two contact points.
  const x=r.x,d=r.d, c0=c.center(d), w=c.half(d), offset=x-c0
  const off=c.border?c.border(x,d):abs(offset)-w
  const speed=r.speed, speedK=smooth(1,16,speed)
  const traveling = r.contact
  const field=c.moguls?.zone(d)||0
  if(c.moguls){
    const cap=field>0?c.moguls.bump(offset,d,w)/c.moguls.height:0
    r.bump=damp(r.bump,traveling?clamp(cap+.05,-.16,1):0,23,dt)
    const band=c.moguls.bands[r.fields]
    if(band&&r.d>band.finish){r.fields++;emit('field',r.fields)}
  }
  const fall=(c.heightAt(x,d-.45)-c.heightAt(x,d+.45))/.9
  const cross=(c.heightAt(x-.45,d)-c.heightAt(x+.45,d))/.9
  const rising = r.time<.48
  r.classic=!!o?.classic
  if(r.down>0&&!r.classic||r.crash)crash.step(r,c,u,dt,emit,o,manual)
  const down=r.down>0
  r.down=max(0,r.down-dt)
  // A rider short of form (r.form below 1, set only by the story) has less
  // in the legs: the edge lets go sooner, the feet answer later, a stagger
  // lasts longer, a tuck cannot be held as low and high speed starts to
  // shake them. Absent, nothing changes.
  const weak=1-clamp(r.form??1)
  r.wobble=damp(r.wobble,0,2.3*(1-.45*weak),dt)
  if(weak&&r.contact&&r.speed>34-16*weak)r.wobble=max(r.wobble,min(.8,(r.speed-34+16*weak)/9))
  const stage=r.tech>=0&&r.tech<4?stages[board?'board':'ski'][floor(r.tech)]:null
  const [grip,quick,low,plough,scrub]=stage||[1,1,1,0,0]
  const brake=!!u.brake&&!down&&(r.contact||r.air<.1)
  // Without the assist nothing pushes a slow rider: Tuck held then poles
  // or skates them along (a board pushes with the back foot).
  const poling=manual&&!!u.tuck&&!brake&&!down&&traveling&&speed<5
  const tuck=!!u.tuck&&!brake&&!down&&low>0&&!poling
  const snow=traveling&&c.surface?c.surface(x,d,r.snow??={}):null
  const feel=traveling&&!down?snowFeel(c,x,d,r):null
  if(feel||r.snowFeel)r.snowFeel=feel
  const edgeDrag=feel?.soft||0
  if(edgeDrag>.48&&speed>5&&!r.edgePuff){r.edgePuff=true;emit('snow-puff',edgeDrag)}
  else if(r.edgePuff&&edgeDrag<.23)r.edgePuff=false
  // Earlier passes changed this spot. A packed line carries the rider
  // higher and holds better, until a thin snowpack is polished to ice.
  // A pile pushed up by somebody's skid is soft and catches the skis.
  const trod=snow&&c.pack?c.pack.read(x,d,r.under??={}):null
  if(trod&&(trod.pack||trod.pile)){
    const polish=.3*trod.pack*clamp(1.08-c.m.snow/34)*(1-snow.wet)
    snow.ice=clamp(snow.ice+polish)
    snow.soft=clamp(snow.soft*(1-.6*trod.pack)+.8*trod.pile)
    snow.grip+=.04*trod.pack-.4*polish-.08*trod.pile
    snow.glide+=-.35*polish-.3*trod.pack*snow.soft+.6*trod.pile
  }
  // Steep ground off the pistes of an open mountain is bare rock where its shader draws it (alpine.js `crags`): no snow to
  // sink into, a poor hold, and stone that drags (`glide` multiplies the friction), but not from
  // one who poles or steps across it.
  const rock=snow&&c.open?smooth(.205,.39,1-1/hypot(1,fall,cross))*smooth(2.3,8,off):0
  if(rock){snow.soft*=1-rock;snow.crust*=1-rock;snow.grip*=1-.45*rock;snow.glide+=13*rock*smooth(.5,5,speed)}
  r.rock=damp(r.rock||0,rock,14,dt)
  r.packed=damp(r.packed,trod?trod.pack:0,14,dt)
  r.pile=damp(r.pile,trod?trod.pile:0,14,dt)
  const ice=snow?snow.ice:0
  r.ice=damp(r.ice,ice,18,dt)
  r.soft=damp(r.soft,snow?snow.soft:0,12,dt)
  r.wet=damp(r.wet,snow?snow.wet||0:0,8,dt)
  // Loose snow gives way under a slow rider and carries a fast one. A
  // board has more area than two skis and planes sooner.
  const loose=min(.5,c.m.snow*.0055)
  const plane=smooth(3,17,speed)*(board?.8:.62)
  // Off the piste nobody has packed it: the further out, the deeper and slower.
  const deep=r.wide?smooth(2.4,11,off):0
  r.sink=damp(r.sink,snow?snow.soft*loose*(1-plane)+.13*deep*(1-rock):0,6,dt)
  const bogged=clamp(r.sink/.25)
  r.crust=damp(r.crust,snow?snow.crust:0,12,dt)
  // At speed a rider pivots across the fall line to shed velocity. A
  // slower skier can brake with a wedge and the board uses its uphill edge.
  // A skier's stop is as far across as the speed it began at (r.stopFrom)
  // and stays there until it is over: the skis do not come back round
  // into a wedge as the speed runs out. Only a stop from a jog or less is
  // a wedge. A learner still in the plough has no other stop: theirs is
  // the plough turned a little across, squaring up as it slows.
  if(brake&&r.brake<.05){r.skidSide=Math.sign(r.turn)||Math.sign(r.edge)||(board?(r.switch?-1:1):1);r.stopFrom=speed}
  r.brake=damp(r.brake,brake?1:0,8,dt)
  const check=board?1.10:plough?.91*smooth(5,15,speed):1.2*smooth(3,7.5,brake?max(speed,r.stopFrom||0):speed)
  // When the edges let go the tails step out, so the skis point further
  // into the turn than the rider is travelling. On the hip they go sideways.
  // A beginner holds a plough the whole way, or opens one to start each
  // turn. On a board the same thing is a side slip on the heel edge.
  if(stage||r.wedge)r.wedge=damp(r.wedge||0,traveling&&!down?plough*(r.tech<1?1:.3+.7*clamp(abs(r.turn)*1.6)):0,5,dt)
  const slipping=board&&r.wedge?.55*r.wedge*(r.switch?-1:1):0
  const drift=down?crash.skid(r):Math.sign(r.edge)*r.wash*(board?.3:.25)+slipping
  // Skis left across by a stop (a skid in a turn never passes .25) come
  // back into line as the skier lets the edges go and moves off, not on
  // the spot: slowly at first, and no faster than the speed carries the
  // tips round.
  const across=board||down?0:smooth(.28,.6,abs(r.skid))
  r.skid=damp(r.skid,brake&&traveling?check*r.skidSide:traveling?drift:0,brake?5:7.1*mix(1,(1-r.brake)*smooth(.2,4,speed),across),dt)
  r.tuck=damp(r.tuck,tuck?low:0,5,dt)
  r.turn=damp(r.turn,down?0:clamp(u.steer||0,-1,1)*(1-.3*r.wobble),(board?6.4:8.8)*(1-.3*bogged)*(1-.28*weak)*quick,dt)
  const steer=r.turn, side=Math.sign(offset)
  // The steering aid looks 23 m down the trail (less for a slow rider who
  // lets go). While the rider steers it also draws them a little towards
  // the middle, as it always has, and gates are still up to them. Let go
  // and it keeps the line they chose: the line moves with them until the
  // skis run with the trail again, and is then held without dragging them
  // back across the piste, except to ease them in off its outer part.
  // Without the aid nothing steers for the rider: the stick asks for a rate
  // of turn and let go the skis hold their heading, as far as across the
  // hill. Only gravity swings a sliding ski slowly round to the fall line.
  let aim=atan(cross*.55)
  if(assist){
    r.hands=u.steer?1:damp(r.hands||0,0,6,dt)
    const hands=r.hands,reach=mix(clamp(speed*1.1,8,23),23,hands),ahead=c.center(d+reach)-c0
    if(abs(steer)>.02||hands>.05)r.free=1
    else if(r.free&&abs(r.yaw-atan(ahead/reach))<.03)r.free=0
    if(r.free||r.lane===undefined)r.lane=offset
    aim=atan(ahead/mix(reach,30,hands)+(mix(clamp(r.lane,-w*.6,w*.6),0,hands)-offset)/30)
  }
  const turnLimit=board?.975:.894
  const pressure=(1-r.tuck*.18)*(1-r.brake*.24)
  let target
  if(manual){
    const swing=-sin(r.yaw-atan2(cross,max(.04,fall)))*min(1,hypot(fall,cross)*2.5)*smooth(1,8,speed)*(1-abs(steer))*.03
    target=clamp(r.yaw+steer*turnLimit*pressure*.45+swing,-1.5,1.5)
  }else{
    const wall=c.open?0:smooth(w*.67,w+3.15,abs(offset))
    target=clamp(aim*(1-abs(steer)*.85)+steer*turnLimit*pressure,-1.08,1.08)
    target=mix(target,-side*.75,wall*wall)
  }
  const maxRate=(board?1.43:1.62)*(1-.39*speedK)*quick*dt
  // In the park, steer in the air spins the rider (tricks.js), not the line.
  const next=damp(r.yaw,target,traveling?3.80:tricks.freestyle(c)?0:1.05,dt)
  let twist=clamp(next-r.yaw,-maxRate,maxRate)
  // An edge holds only so much. Groomed snow carries well over two g for a
  // strong skier, a little less for one board edge, and ice far less.
  // Past that the turn opens out whatever the rider asks for.
  const pilotGrip=feel?1+.14*feel.groomed-.38*feel.ice-.12*feel.soft:1
  const hold=(9.81*(board?2.1:2.3)*(snow?snow.grip:1)*(1-.28*r.off)*(1-.2*weak)*grip)*pilotGrip
  let demand=speed*abs(twist)/dt
  if(traveling&&demand>hold*1.22){twist*=hold*1.22/demand;demand=hold*1.22}
  r.yaw+=twist
  // Held on round past across the hill, the turn runs up into the slope.
  const climb=manual?smooth(1.25,1.5,abs(r.yaw))*clamp(steer*Math.sign(r.yaw)):0
  const lateral=speed*twist/dt
  // A ski bent onto its edge follows an arc of its sidecut radius times
  // the cosine of the edge angle. Any tighter and the tail has to be
  // pushed round, which is how short turns at low speed are made.
  const carved=(board?8.4:15.5)*cos(min(1.25,atan(demand/9.81)*1.12+.1))
  const pivot=demand>.6?smooth(1.15,2.7,carved*demand/max(1,speed*speed)):0
  const slide=smooth(.8,1.22,demand/hold)
  r.wash=damp(r.wash,traveling?max(slide,.55*pivot*speedK):0,11,dt)
  r.slip=damp(r.slip,traveling?clamp(max(r.wash,abs(r.skid)*.8)):0,13,dt)
  // Short of carving, part of every turn is pushed round on a flat ski.
  if(scrub&&traveling)r.slip=max(r.slip,scrub*clamp(demand/5))
  r.load=damp(r.load,traveling?clamp(hypot(1,lateral/9.81)*(1+.45*r.terrainLoad)+.7*r.land,.2,3.4):0,10,dt)
  // Ice that will not hold at speed first unsettles the rider, then puts
  // a rider who keeps forcing the turn onto their hip, unless falls are gentle.
  r.washTime=traveling&&slide>.92&&speed>15?r.washTime+dt:max(0,r.washTime-2*dt)
  if(r.washTime>.2)r.wobble=max(r.wobble,.5+.5*ice)
  if(r.washTime>.8&&!gentle&&!down&&ice>.4){r.washTime=0;tumble(r,Math.sign(twist)||1,emit)}
  // The ski rolls first. The mass of the rider follows the new edge,
  // and carries through it briefly on a change of direction.
  const lastEdge=r.edge
  const requested=clamp(atan(lateral/12)*.75+steer*.25,-.97,.97)
  r.edge=damp(lastEdge,traveling?requested*(.27+speedK*.73)*(stage?.4+.6*grip:1):0,9.4,dt)
  r.edgeRate=damp(r.edgeRate,clamp((r.edge-lastEdge)/dt*.25,-1,1),10,dt)
  r.lean=damp(r.lean,r.edge,9,dt)
  const lookAhead=c.gates[r.index]
  const headTarget=lookAhead&&lookAhead.d-d<44?atan((lookAhead.x-x)/max(10,lookAhead.d-d)):atan((c.center(d+30)-x)/31)
  r.gaze=damp(r.gaze,clamp(headTarget-r.yaw,-.58,.58),8.5,dt)
  r.pumping=damp(r.pumping,traveling&&!board&&!brake&&r.time>0?max((1-smooth(4.3,9.8,speed))*(1-smooth(1.55,2.52,r.time)),poling?1-smooth(3.5,5,speed):0):0,11,dt)
  r.off=damp(r.off,smooth(-.6,2.9,off),9,dt)
  r.rough=damp(r.rough,clamp((abs(fall-c.grade)+abs(cross))*.62)*speedK,7,dt)
  r.carve=traveling?clamp(abs(twist/dt)*.66+abs(steer)*.48+r.brake*.88):0
  r.land=damp(r.land,0,5.8,dt)
  r.collision=max(0,r.collision-dt)
  const along=fall*cos(r.yaw)+cross*sin(r.yaw)
  const incline=-atan(clamp(along,-.65,.96))
  const bank=atan(clamp(-cross*cos(r.yaw)+fall*sin(r.yaw),-.57,.57))
  const nearSnow=!traveling&&r.vy<0&&r.air>.19?1-smooth(.01,1.25,r.jump):0
  const lastPitch=r.pitch
  r.pitch=damp(r.pitch,traveling?incline:mix(-.025,incline,nearSnow),traveling?30:3.1+nearSnow*23,dt)
  r.bank=damp(r.bank,traveling?bank:bank*nearSnow,traveling?23:7+nearSnow*18,dt)
  r.terrainLoad=damp(r.terrainLoad,traveling?clamp((r.pitch-lastPitch)*speed/dt/10,-1,1):0,11,dt)
  r.press=damp(r.press,traveling?clamp(.74*abs(r.edge)+abs(r.edgeRate)*.14+r.terrainLoad*.27+r.brake*.42):0,8.5,dt)
  r.takeoff=damp(r.takeoff,0,9,dt)
  // Turned across a rail (park.js), the body comes back round off it.
  if(r.slide)r.slide=damp(r.slide,0,10,dt)
  if(u.jump&&traveling&&!down&&(speed>1.4||freeTricks)&&r.time-r.lastTakeoff>.58&&r.launch===0){
    r.launch=.088
    if(freeTricks)r.trickPop=!!(u.tuck||u.brake)
  }
  const released=r.launch>0&&r.launch<=dt
  r.launch=max(0,r.launch-dt)
  let accel=0
  if(traveling){
    // Drag acts on the air the rider moves through, so a headwind on an
    // open face costs speed and a gust from behind gives some back. Near
    // the snow the wind is about six tenths of its speed at mast height.
    const air=c.wind?c.wind.sample(r.time,x,-d,c.exposure(d),r.airflow??={}):null
    const tail=air?(air.x*sin(r.yaw)-air.z*cos(r.yaw))*air.speed*.6:0
    r.wind=tail;r.gust=air?air.gust:0
    const through=speed-tail
    const drag=((board?.00345:.00312)+field*.0088)*(1-.43*r.tuck*(1-.45*weak))*through*abs(through)
    // A carved turn costs little. A skidded one ploughs snow sideways,
    // though on ice there is not much to plough.
    const turning=demand*(.03+.07*r.slip*(1-.45*ice))
    // Powder drags with speed more than at a standstill, so a gentle slope still carries the rider.
    const powder=r.wide?r.off:0
    const friction=((board?.34:.29)+c.m.snow*.0021)*(snow?snow.glide:1)+r.off*(r.wide?.04+.04*speed:1.2+.08*speed)+turning+(down?3.1:0)
    const gravity=9.81*along/hypot(1,along)
    // Loose snow piles up ahead of a skidding edge. On packed snow the
    // same steering angle costs less speed, especially on a clean carve.
    const resistance=(c.m.snow/75)*(.12+.88*r.off)*speed*(.029+.083*abs(r.skid)+.035*r.carve)+r.sink*6*(.3-.24*powder+(.06+.03*powder)*speed)
    if(c.pack&&snow){
      // Leave this pass in the snow for the next one.
      const firm=(1-.7*ice)*(1-rock)
      c.pack.press(x,d,(.2+.25*snow.soft)*firm*speed*dt/1.2)
      const thrown=max(r.slip,abs(r.skid))*(.25+.75*snow.soft)*firm*speed*dt*.22
      if(thrown>.0004){
        const out=brake?0:-(Math.sign(twist)||Math.sign(r.edge)||1)
        c.pack.push(x+out*cos(r.yaw)*.9+sin(r.yaw)*.5,d-out*sin(r.yaw)*.9+cos(r.yaw)*(brake?1.3:.5),thrown)
      }
      // A pile across the line of travel is a soft bump.
      if(trod&&trod.pile>.5&&speed>9)r.wobble=max(r.wobble,.3*trod.pile*speedK)
    }
    accel=gravity-drag-friction-resistance-r.brake*(6.6+.18*speed)
    if(feel)accel-=edgeDrag*(.55+.055*speed)
    // Climbing out of a turn costs speed, and stopped across the hill the
    // edges hold the rider where they are.
    if(manual){
      accel-=climb*(4+.1*speed)
      if(speed<.3&&!poling&&gravity<1.2)accel=min(accel,0)
    }
    // A plough pushes snow the whole time, and harder the faster it goes.
    if(r.wedge)accel-=r.wedge*(.3+.02*speed*speed)*smooth(1.5,5,speed)
    // A short push gets the rider over the starting lip, and with the assist
    // out of a stop. Without it the rider pushes when they choose.
    if(!brake&&(rising||!manual))accel+=max(0,1-speed/5)*(rising?10.4:5.5)
    else if(poling)accel+=(1-speed/5)*(board?4.4:5.5)
    if(brake && speed <.09)accel=-10
  }else accel=-.0012*speed*speed
  r.speed=clamp(speed+accel*dt,0,43)
  if(r.crash)crash.slide(r,speed,along,dt)
  r.top=max(r.top,r.speed)
  const ds=r.speed*dt*(traveling?cos(r.pitch):1)
  r.x+=sin(r.yaw)*ds
  r.d+=cos(r.yaw)*ds
  r.length+=r.speed*dt
  if(r.pipeAir)park.hold(r,c)
  // What the heading was before anything knocks it round (crash.swerve below).
  const heading=r.yaw
  // A catch of the uphill edge scrubs speed in the deep snow.
  const edge=r.x-c.center(r.d), bound=sideBound(c,r,r.x,r.d)
  if(abs(edge)>bound){
    r.x=c.center(r.d)+Math.sign(edge)*bound
    // Steering by hand, only a rider still heading into the bank bounces off
    // it, back along the piste. One sliding along it or creeping is held there.
    const into=!manual||r.speed*sin(r.yaw-c.direction(r.d))*Math.sign(edge)>1.2
    // A rider already down is not bounced in one tick: the bank takes the
    // same from them, eased over a third of a second (crash.banked), and
    // there is no 'bank' message over the fall's own.
    if(r.crash)crash.banked(r,c.direction(r.d),Math.sign(edge),dt)
    else if(manual&&into&&!(r.speed>17&&!gentle)){
      // Steering by hand, the deep snow drags and turns the skis along the edge; nothing throws the rider back.
      r.yaw=damp(r.yaw,c.direction(r.d)-Math.sign(edge)*.05,5,dt)
      r.speed*=Math.exp(-1.2*dt)
      if(r.collision<=0)emit('bank')
      r.collision=1.2
    }else if(r.collision<=0&&into){
      if(r.speed>17&&!gentle)tumble(r,Math.sign(edge),emit)
      else r.wobble=1
      r.speed*=.55
      r.collision=1.2
      r.yaw=(manual?c.direction(r.d):0)-Math.sign(edge)*.30
      emit('bank')
    }
  }
  // Only the velocity into the trunk contributes to the impact.
  if(c.trees?.length){
    const all=c.trees
    while(r.tree>0&&all[r.tree-1].d>=r.d-1.5)r.tree--
    while(r.tree<all.length&&all[r.tree].d<r.d-1.5)r.tree++
    for(let j=r.tree;j<all.length&&all[j].d<r.d+1.5;j++){
      const t=all[j]
      if(r.jump<2.4&&hypot(r.x-t.x,r.d-t.d)<t.r+.28){
        const dx=r.x-t.x,dd=r.d-t.d,gap=hypot(dx,dd)
        const nx=gap>1e-6?dx/gap:0,nd=gap>1e-6?dd/gap:-1
        const vx=sin(r.yaw),vd=cos(r.yaw),into=max(0,-vx*nx-vd*nd)
        const impact=r.speed*into,side=Math.sign(dx)||Math.sign(vx)||1
        if(impact>6&&j!==r.struck&&!(r.down>0)){
          r.x=t.x+side*(t.r+.55)
          r.struck=j;r.hits++
          const before=r.speed
          r.speed*=.3
          tumble(r,side,emit,{kind:'tree',speed:before,dir:'front'})
          emit('tree')
        }else{
          // Guide a slow, square contact around one shoulder of the trunk.
          const push=t.r+.30-gap
          r.x+=nx*push+side*.02*into
          r.d+=nd*push
          r.yaw=clamp(atan2(vx+nx*into+.24*side*into,max(.06,vd+nd*into)),-1.5,1.5)
          if(j!==r.struck&&into>.01){
            r.struck=j;r.hits++;r.speed*=1-.35*into
            r.wobble=max(r.wobble,.3*into)
            emit('tree')
          }
        }
        break
      }
    }
  }
  // Chalets, the gantry, cannons, rocks, the forest edge, poles, nets, people (solids.js).
  hitSolids(r,c,dt,emit,tumble)
  // Whatever turned a falling or sliding rider's way in this tick (the bank
  // that began the fall, a wall), the body keeps facing as it did and comes
  // round as it slides.
  if(r.crash&&r.yaw!==heading)crash.swerve(r,heading)
  if(c.trap&&!r.trapSpeed){
    if(!r.trapIn&&r.d>=c.trap.start)r.trapIn=r.time
    if(r.d>=c.trap.end&&r.trapIn){
      r.trapSpeed=(c.trap.end-c.trap.start)/max(.5,r.time-r.trapIn)
      emit('trap',r.trapSpeed)
    }
  }
  // Onto a feature or down into the pipe (park.js).
  if(c.layout&&park.mount(r,c,u,emit,tumble,dt))return settle(r,c,x,d,emit)
  const ground=c.heightAt(r.x,r.d)
  const slopeSpeed=(ground-r.ground)/dt
  tricks.presses(r,u)
  // The big kicker's lip always throws a rider who is on it, even where
  // the run around it is steeper than the lip.
  const k=c.kicker,lip=k&&d<k.d&&r.d>=k.d&&r.speed>6&&k.on(abs(r.x-c.center(r.d)),c.half(r.d))
  let tookOff=false
  if(traveling && (released||lip||(r.speed>10+field*8&&r.vy-slopeSpeed>dt*(10.25+field*13)&&r.vy>-.7 && r.time-r.lastTakeoff>1))){
    r.spin=0;r.spinVelocity=0;r.lastTakeoff=r.time;r.takeoff=1
    r.grabTime=0
    r.contact=false
    const hopping=released||r.launch>0
    const boosted=freeTricks&&hopping&&(r.trickPop||u.tuck||u.brake)
    r.vy+=hopping?(boosted?tricks.trickPop:3.72):.26
    if(freeTricks){r.trickAir=!!boosted;r.trickPop=false;r.hopped=hopping}
    tookOff=true
    r.launch=0
    tricks.takeoff(r)
    emit('air')
  }
  const tap=!r.contact&&!!u.jump
  u.jump=false
  if(!r.contact){
    r.vy-=9.81*dt
    r.y+=r.vy*dt
    r.air+=dt
    // Spins, flips and corks are for the park and the park line (tricks.js).
    // Without Trick assist (o.trickassist false) the rider turns the spin
    // and the flip themselves; with it, or for a scripted rider, they finish.
    // A rider down in the air starts nothing (the control they hold is to
    // hurry the get-up), but a flip or spin they were in carries on round.
    const own=r.crash?still():u,byHand=!r.crash&&!(o?.trickassist??true)
    if(tricks.freestyle(c))tricks.air(r,own,dt,tap&&!r.crash,c,byHand,c.layout?park.height(r,c):r.jump)
    else if(freeTricks)tricks.freeAir(r,own,dt,tap&&!tookOff&&!r.crash,r.trickAir&&tookOff&&!r.crash,byHand)
    else r.peak=max(r.peak||0,r.jump)
    r.maxAir=max(r.maxAir,r.air)
    // Hold the tuck in the air to reach down for the board or a ski. The
    // grab is chosen as the hand goes down and has to be let go to land.
    // (Not while falling: the hands are for that, and Tuck hurries the get-up.)
    const reach=(!!u.tuck||!!u.brake)&&r.air>.1&&r.jump>.3&&!r.crash
    if(reach&&r.grab<.04)r.grabKind=u.brake?3:u.steer>.3?1:u.steer<-.3?2:0
    r.grab=damp(r.grab,reach?1:0,reach?10:14,dt)
    if(r.grab>.82)r.grabTime+=dt
    if(r.y<=ground){
      const fell=r.vy
      r.land=r.pipeAir?park.impact(r,c):clamp((slopeSpeed-r.vy)/8)
      if(r.air>.16){
        // A body thrown off the snow in a fall and coming back to it has
        // not jumped: the thump is heard, but there is no airtime, no
        // trick and nothing for the Highest Jump board.
        const fallen=!!r.crash
        emit('land',fallen?0:r.air)
        if(r.land>.72)r.wobble=max(r.wobble,r.land)
        // Named, graded and scored in tricks.js. A fall is a tumble as it
        // always was; a sketchy landing costs speed and a stagger.
        // A plain drop off a rail or box is not a jump: no style (tricks.js).
        if(fallen)r.dropped=false
        const style=fallen?null:tricks.land(r,c,board)
        if(style?.landing==='fall'){r.speed*=.62;r.land=1;tumble(r,Math.sign(r.spin-Math.PI*Math.round(r.spin/Math.PI))||1,emit,{kind:'land',speed:r.speed/.62})}
        else if(style?.landing==='sketchy'){r.speed*=tricks.freestyle(c)?.86:.95;r.wobble=max(r.wobble,.85)}
        if(style)emit('style',style)
      }
      r.grab=0
      r.flip=0;r.flipVelocity=0;r.axis=0
      const halfTurns=Math.round(r.spin/Math.PI)
      if(halfTurns%2)r.switch=!r.switch
      r.spin-=Math.PI*halfTurns
      r.pitch=incline
      r.bank=bank
      r.spinVelocity=0
      r.air=0
      r.contact=true
      // Back down a wall of the pipe, the wall carries the speed on.
      if(c.layout)park.landed(r,c,fell)
    }
  }
  if(r.contact){
    // No lip lifts by more than half the speed. Without the limit the half-pipe's walls, met side on, throw 400 m high.
    r.y=ground;r.vy=min(slopeSpeed,.55*r.speed)
    r.spin=damp(r.spin,0,14,dt)
  }
  r.ground=ground
  r.jump=r.y-ground
  settle(r,c,x,d,emit)
}
// Gates, the trace a ghost is made from, and the finish: after every tick.
function settle(r,c,x,d,emit){
  const gate=c.gates[r.index]
  if(gate && gate.d<=r.d){
    const gx=mix(x,r.x,clamp((gate.d-d)/(r.d-d||1)))
    const ok=abs(gx-gate.x)<gate.half
    r.index++
    r.passes+=Number(ok)
    r.streak=ok?r.streak+1:0
    r.bestStreak=max(r.bestStreak,r.streak)
    emit(ok?'pass':'miss',gate)
  }
  if((!r.trace.length || r.time>=r.trace.length*.1) && r.trace.length<9000){
    r.trace.push([r.x,r.d,r.y,atan2(sin(r.yaw),cos(r.yaw)),r.edge].map(k=>Math.round(k*100)))
  }
  if(r.d>=c.length){
    r.ended=true
    r.result=r.time+penalty*(r.index-r.passes)
    emit('finish')
  }
}
