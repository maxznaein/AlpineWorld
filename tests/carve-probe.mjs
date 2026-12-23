// people 21 Dec (carving job): numbers of the drawn skier through a left-right-left link at a held speed.
import {Rider,defaultSkier} from '../src/rider.js'
import {makeCourse} from '../src/trails.js'
import {spawn,tick,still,step} from '../src/physics.js'
export function carve(kmh,script=[[-1,1.2],[1,1.2],[-1,1.2]],every=6){
  const c=makeCourse(0,0,{},'free'),r=spawn(c,false),u=still()
  for(let i=0;r.d<200&&i<22000;i++){tick(r,c,u,step);r.speed=kmh/3.6}
  const a=new Rider(null,false,{...defaultSkier,hero:false},null),out=[]
  let t=0
  const total=script.reduce((s,x)=>s+x[1],0)
  for(let n=0;t<total;n++){
    let tt=t,steer=0;for(const [s,len] of script){if(tt<len){steer=s;break}tt-=len}
    u.steer=steer;tick(r,c,u,step);r.speed=kmh/3.6;t+=step
    a.pose(r.time,r,'ride')
    if(n%every)continue
    const [L,R]=a.parts,mid=(L.ankle.x+R.ankle.x)/2
    const outer=r.edge<0?R:L,inner=r.edge<0?L:R   // edge<0: turning left, right ski outside
    const len=p=>p.hip.distanceTo(p.ankle)
    const sh=[L.shoulder,R.shoulder]
    out.push({t,steer,edge:r.edge,
      hipIn:a.hips.x-mid,                         // hips across from the boots (rider frame, + right)
      kneeL:L.knee.x-L.ankle.x,kneeR:R.knee.x-R.ankle.x,
      outLeg:len(outer),inLeg:len(inner),
      shoulderRoll:Math.atan2(sh[1].y-sh[0].y,sh[1].x-sh[0].x),hipRoll:Math.atan2(R.hip.y-L.hip.y,R.hip.x-L.hip.x),
      chestYaw:Math.atan2(-(sh[1].z-sh[0].z),sh[1].x-sh[0].x),skiYaw:L.base.rotation.y,
      gap:R.ankle.x-L.ankle.x,kneeGap:R.knee.x-L.knee.x,hipY:a.hips.y,
      skiTiltL:L.base.rotation.z,skiTiltR:R.base.rotation.z,yaw:r.yaw})
  }
  a.dispose();return out
}
if(process.argv[1].endsWith('carve-probe.mjs')){
  for(const k of [30,50,70]){
    console.log('== kmh',k,'  t steer edge | hipIn kneeL kneeR | outLeg inLeg | shRoll hipRoll | chestYaw skiYaw | gap kneeGap | hipY tiltL tiltR')
    for(const s of carve(+k,undefined,12))console.log([s.t,s.steer,s.edge,s.hipIn,s.kneeL,s.kneeR,s.outLeg,s.inLeg,s.shoulderRoll,s.hipRoll,s.chestYaw,s.skiYaw,s.gap,s.kneeGap,s.hipY,s.skiTiltL,s.skiTiltR].map(x=>(+x).toFixed(2).padStart(6)).join(''))
  }
}
