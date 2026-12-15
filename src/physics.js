import {clamp,mix,damp,smooth} from './trails.js'
const {abs,atan,sin,cos,max,min,tan,hypot}=Math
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
    trace:[], points:0, spins:0, spin:0, spinVelocity:0, switch:false, skid:0, skidSide:1, lean:0, edgeRate:0, press:0, terrainLoad:0, gaze:0, launch:0, takeoff:0, pumping:0, result:0, carve:0, rough:0, contact:true, lastTakeoff:-1, collision:0
  }
}
export const still = () => ({steer:0,brake:false,tuck:false,jump:false})
export function tick(r,c,u,dt,assist=true,emit=()=>{}){
  if(r.ended)return
  const board=r.board
  r.time+=dt
  // Evaluate the fall line and ski pressure at two contact points.
  const x=r.x,d=r.d, c0=c.center(d), w=c.half(d), offset=x-c0
  const off=abs(offset)-w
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
  const brake=!!u.brake, tuck=!!u.tuck&&!brake
  // At speed a rider pivots across the fall line to shed velocity. A
  // slower skier can brake with a wedge and the board uses its uphill edge.
  if(brake&&r.brake<.05)r.skidSide=board?(r.switch?-1:1):(Math.sign(r.turn)||Math.sign(r.edge)||1)
  r.brake=damp(r.brake,brake?1:0,8,dt)
  const check=board?1.10:.91*smooth(5,15,speed)
  r.skid=damp(r.skid,brake&&traveling?check*r.skidSide:0,brake?5:7.1,dt)
  r.tuck=damp(r.tuck,tuck?1:0,5,dt)
  r.turn=damp(r.turn,clamp(u.steer||0,-1,1),board?6.4:8.8,dt)
  const steer=r.turn, side=Math.sign(offset)
  // The steering aid follows the trail tangent. The gates are up to the rider.
  const aim=assist?atan((c.center(d+23)-x)/30):atan(cross*.55)
  const wall=smooth(w*.67,w+3.15,abs(offset))
  const turnLimit=board?.975:.894
  const pressure=(1-r.tuck*.18)*(1-r.brake*.24)
  let target=clamp(aim*(1-abs(steer)*.85)+steer*turnLimit*pressure,-1.08,1.08)
  target=mix(target,-side*.75,wall*wall)
  const maxRate=(board?1.43:1.62)*(1-.39*speedK)*dt
  const next=damp(r.yaw,target,traveling?3.80:1.05,dt)
  const twist=clamp(next-r.yaw,-maxRate,maxRate)
  r.yaw+=twist
  const lateral=speed*twist/dt
  // The ski rolls first. The mass of the rider follows the new edge,
  // and carries through it briefly on a change of direction.
  const lastEdge=r.edge
  const requested=clamp(atan(lateral/12)*.75+steer*.25,-.97,.97)
  r.edge=damp(lastEdge,traveling?requested*(.27+speedK*.73):0,9.4,dt)
  r.edgeRate=damp(r.edgeRate,clamp((r.edge-lastEdge)/dt*.25,-1,1),10,dt)
  r.lean=damp(r.lean,r.edge,9,dt)
  const lookAhead=c.gates[r.index]
  const headTarget=lookAhead&&lookAhead.d-d<44?atan((lookAhead.x-x)/max(10,lookAhead.d-d)):atan((c.center(d+30)-x)/31)
  r.gaze=damp(r.gaze,clamp(headTarget-r.yaw,-.58,.58),8.5,dt)
  r.pumping=damp(r.pumping,traveling&&!board&&!brake&&r.time>0?(1-smooth(4.3,9.8,speed))*(1-smooth(1.55,2.52,r.time)):0,11,dt)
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
  if(u.jump&&traveling&&speed>1.4&&r.time-r.lastTakeoff>.58&&r.launch===0)r.launch=.088
  const released=r.launch>0&&r.launch<=dt
  r.launch=max(0,r.launch-dt)
  let accel=0
  if(traveling){
    const drag=((board?.00345:.00312)+field*.0088)*(1-.43*r.tuck)*speed*speed
    const friction=(board?.34:.29)+c.m.snow*.0021+r.off*(1.2+.08*speed)+abs(twist/dt)*speed*.052
    const gravity=9.81*along/hypot(1,along)
    // Loose snow piles up ahead of a skidding edge. On packed snow the
    // same steering angle costs less speed, especially on a clean carve.
    const resistance=(c.m.snow/75)*(.12+.88*r.off)*speed*(.029+.083*abs(r.skid)+.035*r.carve)
    accel=gravity-drag-friction-resistance-r.brake*(6.6+.18*speed)
    // A short push gets the rider over the starting lip and out of a stop.
    if(!brake)accel+=max(0,1-speed/5)*(rising?10.4:5.5)
    if(brake && speed <.09)accel=-10
  }else accel=-.0012*speed*speed
  r.speed=clamp(speed+accel*dt,0,43)
  r.top=max(r.top,r.speed)
  const ds=r.speed*dt*(traveling?cos(r.pitch):1)
  r.x+=sin(r.yaw)*ds
  r.d+=cos(r.yaw)*ds
  r.length+=r.speed*dt
  // A catch of the uphill edge scrubs speed in the deep snow.
  const edge=r.x-c.center(r.d), bound=c.half(r.d)+3.45
  if(abs(edge)>bound){
    r.x=c.center(r.d)+Math.sign(edge)*bound
    if(r.collision<=0){
      r.speed*=.55
      r.collision=1.2
      r.yaw=-Math.sign(edge)*.30
      emit('bank')
    }
  }
  const ground=c.heightAt(r.x,r.d)
  const slopeSpeed=(ground-r.ground)/dt
  if(traveling && (released||(r.speed>10+field*8&&r.vy-slopeSpeed>dt*(10.25+field*13)&&r.vy>-.7 && r.time-r.lastTakeoff>1))){
    r.spin=0;r.spinVelocity=0;r.lastTakeoff=r.time;r.takeoff=1
    r.contact=false
    r.vy+=released||r.launch>0?3.72:.26
    r.launch=0
    emit('air')
  }
  u.jump=false
  if(!r.contact){
    r.vy-=9.81*dt
    r.y+=r.vy*dt
    r.air+=dt
    if(c.mode==='park'){
      r.spinVelocity=damp(r.spinVelocity,clamp(u.steer,-1,1)*7.4,11.5,dt)
      r.spin+=r.spinVelocity*dt
    }
    r.maxAir=max(r.maxAir,r.air)
    if(r.y<=ground){
      r.land=clamp((slopeSpeed-r.vy)/8)
      if(r.air>.16){
        emit('land',r.air)
        if(c.mode==='park'){
          const spin=Math.abs(r.spin)/Math.PI
          const turns=Math.round(spin)
          const clean=Math.abs(spin-turns)<.305
          const points=clean?Math.round(10*r.air)*10+turns*180:0
          r.points+=points
          if(clean)r.spins+=turns
          else {r.speed*=.62;r.land=1}
          emit('style',{clean,angle:turns*180,points})
        }
      }
      const halfTurns=Math.round(r.spin/Math.PI)
      if(halfTurns%2)r.switch=!r.switch
      r.spin-=Math.PI*halfTurns
      r.pitch=incline
      r.bank=bank
      r.spinVelocity=0
      r.air=0
      r.contact=true
    }
  }
  if(r.contact){
    r.y=ground;r.vy=slopeSpeed
    r.spin=damp(r.spin,0,14,dt)
  }
  r.ground=ground
  r.jump=r.y-ground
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
  if((!r.trace.length || r.time>=r.trace.length*.1) && r.trace.length<3600){
    r.trace.push([r.x,r.d,r.y,r.yaw,r.edge].map(k=>Math.round(k*100)))
  }
  if(r.d>=c.length){
    r.ended=true
    r.result=r.time+penalty*(r.index-r.passes)
    emit('finish')
  }
}
