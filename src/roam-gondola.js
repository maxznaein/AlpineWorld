// The actual piste-side gates and the ride on one existing gondola cabin.
// No DOM, renderer, new terrain or replacement station. The clock used here
// is the same clock the lift draws (world.time).
import {cabinAt,gondolaLine,gauge} from './gondola.js'
import {clamp,mix,smooth} from './trails.js'
import {gondolaStairs} from './gondola-stairs.js'
import {summitEgress} from './gondola-egress.js'
import {bootWalk,stillBoots,distance,between,bearing,turnTo} from './gondola-walk.js'

export const cabinDeck=3.07 // top of the cabin floor: 3.10 m under the grip, 0.06 m thick
const walkU=3,gateL=gauge/2+3.55,deckL=gauge/2+1.75,maxBoardSpeed=5.5
const {atan2,hypot,sin,cos,PI}=Math
const point=(c,x,d)=>({x,d,y:c.heightAt(x,d)})
export function roamGates(c){
  const line=gondolaLine(c)
  const gates=line.stations.map(st=>{
    const from=(u,l)=>line.at(st.s+st.dir*u,l)
    const door=from(walkU,gateL),deck=from(walkU,deckL)
    const gate=point(c,door.x,door.d),platform={...deck,y:st.y+.045}
    const d=gate.d+2.5,x=c.center(d)-c.half(d)+.85
    return {gate,platform,piste:point(c,x,d),stairs:gondolaStairs(c,line,st)}
  })
  const upper=gates[0]
  upper.exit=summitEgress(c,upper.stairs.snow,upper.piste)
  upper.piste=upper.exit.at(-1)
  return {line,lower:gates[1],upper}
}

// Come down the piste beside the real lower entrance. No need to fight the
// normal off-piste boundary or to enter a roof or wall on skis.
export function gondolaApproach(c,r,station){
  const center=c.center(r.d),edge=center-c.half(r.d)
  const near=r.d>=station.gate.d-12&&r.d<=station.gate.d+8&&r.x>=station.gate.x-1&&r.x<Math.min(center-1.2,edge+7)
  if(!near)return ''
  return r.contact&&!r.crash&&!r.down&&r.speed<=maxBoardSpeed?'ready':'brake'
}
export const summitNear=(r,station)=>hypot(r.x-station.piste.x,r.d-station.piste.d)<15

// Select among the existing cabins, picking the first slow, open departure
// past the lower platform. Do not reset the lift clock or generate a cabin.
export function nextRoamCabin(line,clock){
  let best=null
  for(let i=0;i<line.cabins;i++){
    const off=i*line.interval,loop=Math.ceil((clock+1.12+off-line.ride.from)/line.cycle)
    const board=line.ride.from+loop*line.cycle-off
    if(!best||board<best.board)best={cabin:i,board,arrival:line.ride.to+loop*line.cycle-off}
  }
  return best
}
function cabinPoint(line,tau){
  const st=cabinAt(line,tau),p=line.at(st.s,st.l)
  return {...p,y:st.y-cabinDeck}
}

const gaitStep=.30
const minExit=x=>Math.min(1,x)
const bootCeiling=(p,entry)=>entry?smooth(.05,.48,p):1-smooth(.43,.95,p)
// Crossing the moving sill on foot: the boots work in the line's frame,
// the common base follows the actual cabin rather than another queue clock.
function doorway(a,b,t,entry){
  const u=clamp(t),k=smooth(0,1,u),p=between(a,b,k),yaw=bearing(a,b)
  const pulse=sin(PI*u)**2,w=stride=>Math.max(0,sin(PI*2.8*u+stride))*pulse
  const base=stillBoots(p,yaw,{duck:bootCeiling(u,entry),bob:pulse*.019,walk:pulse})
  for(const [i,f] of base.feet.entries()){
    const s=i?1:-1,shift=s*gaitStep*cos(PI*2.8*u)*pulse
    f.x+=sin(yaw)*shift;f.d+=cos(yaw)*shift;f.y+=w(i?PI:0)*.089
  }
  return base
}
// Meter the short ski traverse over the *surface length*, not the map
// length. Some existing pads are cut into tall banks; uniform x/z movement
// there briefly threw the rider several vertical metres per frame.
export function snowTransfer(c,a,b,route=[b]){
  const rows=[a],dist=[0]
  const startLift=a.y-c.heightAt(a.x,a.d)
  let from=a
  for(const next of route){
    const n=Math.min(256,Math.max(160,Math.ceil(distance(from,next)*25)))
    for(let i=1;i<=n;i++){
      const u=i/n,p=between(from,next,u)
      p.y=c.heightAt(p.x,p.d)+(from===a?startLift*(1-u):0)
      rows.push(p);dist.push(dist.at(-1)+distance(rows.at(-2),p))
    }
    from=next
  }
  const n=rows.length-1
  const length=dist[n]
  return {length,at(k){
    const goal=length*clamp(k)
    let i=1,j=n
    while(i<j){const m=(i+j)>>1;if(dist[m]<goal)i=m+1;else j=m}
    return between(rows[i-1],rows[i],clamp((goal-dist[i-1])/Math.max(1e-8,dist[i]-dist[i-1])))
  }}
}
export const unclipSeconds=1.06,clickSeconds=.9
export function createRoamGondola(c,stops,rider,clock){
  const {line,lower,upper}=stops,low=lower.stairs,high=upper.stairs
  const start={x:rider.x,d:rider.d,y:rider.y,yaw:rider.yaw,speed:rider.speed}
  const inbound=snowTransfer(c,start,low.snow),outbound=snowTransfer(c,high.snow,upper.piste,upper.exit)
  const glideIn=Math.max(.72,inbound.length/4.65)
  const up=bootWalk(low.snow,[...low.treads,low.lip],lower.platform)
  const down=bootWalk(upper.platform,[high.lip,...high.treads.slice().reverse()],high.snow)
  const toGate=bearing(start,low.snow),skiYaw=outbound.length>.03?bearing(high.snow,upper.exit[0]):c.direction(high.snow.d)
  const leave=1.45,glideOut=Math.max(1.18,outbound.length/4.4)
  const liftWait=clock+glideIn+unclipSeconds+up.duration,cap=1.12
  const plan=nextRoamCabin(line,liftWait),{cabin,board,arrival}=plan
  const tauAt=t=>t+cabin*line.interval
  let untilBottom=0,untilSummit=0
  const state={
    ...plan,aboard:false,tau:tauAt(clock),phase:'approach',pose:'glide',
    canSkip:true,walkTime:0,release:0,
    skip(t){
      if(!state.canSkip||state.aboard||state.phase==='waiting'||state.phase==='boarding'||state.phase==='done')return false
      if(state.phase==='exit'){
        if(untilSummit)return false
        untilSummit=t
      }else{
        if(untilBottom)return false
        untilBottom=t
      }
      state.canSkip=false
      return true
    },
    lowerAt(t){
      const local=t-clock
      if(!untilBottom&&local<glideIn){
        state.phase='approach';state.pose='glide'
        const u=clamp(local/glideIn),p=inbound.at(smooth(0,1,u))
        return {...p,yaw:turnTo(start.yaw,toGate,smooth(0,.9,u)),speed:start.speed*(1-u)+.8*sin(PI*u)}
      }
      const onFoot=up.at(0),u=clamp((local-glideIn)/unclipSeconds)
      if(!untilBottom&&u<1){
        state.pose='unclip'
        return stillBoots(low.snow,turnTo(toGate,onFoot.yaw,smooth(.52,.98,u)),
          {bend:sin(PI*u)**1.22,carry:smooth(.32,.78,u),mount:smooth(0,.36,u)})
      }
      if(!untilBottom&&t<liftWait){
        state.pose='walk'
        state.walkTime=local-glideIn-unclipSeconds
        return up.at(state.walkTime)
      }
      state.canSkip=false
      if(t<board-cap){
        state.phase='waiting';state.pose='wait'
        const p=up.at(up.duration)
        return {...p,walk:0}
      }
      state.phase=t<board?'boarding':'riding'
      state.pose='board'
      const p=cabinPoint(line,tauAt(t))
      return doorway(lower.platform,p,(t-board+cap)/cap,true)
    },
    rideAt(t){
      state.tau=tauAt(Math.min(t,arrival))
      return t>=arrival
    },
    startExit(){
      state.phase='exit';state.pose='exit';state.canSkip=true;state.release=0
    },
    upperAt(t){
      const dt=Math.max(0,t-arrival),from=cabinPoint(line,tauAt(arrival))
      state.phase='exit'
      if(!untilSummit&&dt<leave){
        state.pose='exit'
        return doorway(from,upper.platform,dt/leave,false)
      }
      const walkTime=dt-leave
      if(!untilSummit&&walkTime<down.duration){
        state.pose='walk';state.walkTime=walkTime
        return down.at(walkTime)
      }
      const prep=untilSummit?clickSeconds+t-untilSummit:dt-leave-down.duration
      if(prep<clickSeconds){
        state.pose='click'
        const u=clamp(prep/clickSeconds),out=down.at(down.duration)
        return stillBoots(high.snow,turnTo(out.yaw,skiYaw,smooth(0,.64,u)),
          {bend:sin(PI*u)**1.1,carry:1-smooth(.12,.60,u),mount:1-smooth(.64,1,u)})
      }
      const u=clamp((prep-clickSeconds)/glideOut),p=outbound.at(smooth(0,1,u))
      state.pose='glide';state.release=smooth(0,.8,u);state.canSkip=false
      state.phase=u<1?'exit':'done'
      const q=outbound.at(minExit(u+.026)),before=outbound.at(Math.max(0,u-.026))
      const along=u<.98&&distance(before,q)>.01?bearing(before,q):c.direction(p.d)
      return {...p,yaw:turnTo(along,c.direction(p.d),smooth(.87,1,u)),speed:u<1&&outbound.length>.03?3.1*sin(PI*u):0}
    }
  }
  return state
}
