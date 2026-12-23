import {gauge} from './gondola.js'
import {smooth,mix} from './trails.js'

const styles=6
export function publicQueue(course,stationIndex){
  const text=course.m.id+'/'+course.name
  let seed=17
  for(let i=0;i<text.length;i++)seed=(Math.imul(seed,31)+text.charCodeAt(i))>>>0
  // Each terminus has a different group even on the same course; the
  // side passage to the skier's stair stays clear at u=3.
  const base=(seed%3)+stationIndex*3
  const upper=stationIndex===0
  const still=[{u:-1.6-(seed%4)*.13,l:5.34,style:(base+1)%styles,size:.93+(seed%5)*.029,yaw:upper?2.18:1.84}]
  if((seed%2===0)===upper)still.push({u:-2.96,l:4.83,style:(base+2)%styles,size:.90+(seed%3)*.054,yaw:upper?-1.40:1.18})
  return {head:{u:upper?.10:.18,l:upper?5.35:5.28,style:base,yaw:upper?Math.PI/2:-Math.PI/2},still}
}

export const trafficRange=38
// Walk to a downhill terminal's *actual* uphill-running cabin; its door
// faces this platform. On top we show unloading, not walking across the
// loop to the downhill cabin. The event happens earlier/later than the
// game player's boarding mark, out of the stairs and the marked lane.
export function trafficCrossing(line,stationIndex,tau,st,head){
  if(st.station!==stationIndex||st.l!==gauge/2||st.turn!==null||st.doors<.98)return null
  const upper=stationIndex===0
  const mark=upper?line.ride.to+4.0:line.ride.from-3.5
  let elapsed=tau-mark
  elapsed-=Math.round(elapsed/line.cycle)*line.cycle
  if(elapsed<-.94||elapsed>.64)return null
  const s=line.stations[stationIndex],u=(st.s-s.s)*s.dir,q=(elapsed+.94)/1.58,t=smooth(0,1,q)
  const doorL=gauge/2+.64 // behind step sill, short of the cabin's central aisle
  const share=upper?1-t:t
  return {u:mix(head.u,u,share),l:mix(head.l,doorL,share),h:mix(.052,.16,share),
    duck:smooth(.28,.85,share),phase:q*Math.PI*4,amp:smooth(0,.18,q)*(1-smooth(.85,1,q)),complete:q>.96}
}
