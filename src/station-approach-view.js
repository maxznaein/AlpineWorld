// A short dolly on the public side of the lower terminal. The normal chase
// camera follows the fall line; this booked transfer goes across it instead.
// Called only between Board and cabin entry. The existing cabin blend then
// begins at this shot's actual last pose.
import {Vector3,Quaternion,Matrix4} from 'three'
import {clamp,mix,smooth} from './trails.js'

export function stationApproachShot(camera,course,stops,rider){
  const {line,lower}=stops,st=line.stations[1],gate=lower.gate
  const local=(u,l,h)=>{
    const p=line.at(st.s+st.dir*u,l)
    return new Vector3(p.x,st.y+h,-p.d)
  }
  // Look through the portal toward the people instead of straight at a
  // column or the bank. Step back on tall screens to keep both posts in shot.
  const portrait=clamp((1.25-camera.aspect)/.75),end=local(3.0,11.4+portrait*7.2,2.65)
  const aim=local(1.8-.42*portrait,5.4,1.65),start=camera.position.clone(),q0=camera.quaternion.clone(),f0=camera.fov
  const range=Math.hypot(rider.x-gate.x,rider.d-gate.d)
  const span=Math.max(.7,range/3.7)+.85
  const far=local(5.0,14+portrait*5+Math.min(10,range*.4),3.4)
  // Cache the minimum terrain-clear eye heights along the short rail once.
  // Sample the sightline too: simply lifting the eye over the ground beneath
  // it can still leave the embankment in front of the station.
  const steps=14,path=[]
  for(let i=0;i<=steps;i++){
    const p=far.clone().lerp(end,i/steps)
    p.y=Math.max(p.y,course.heightAt(p.x,-p.z)+1.35)
    for(let k=1;k<14;k++){
      const t=k/14
      const floor=course.heightAt(mix(p.x,aim.x,t),-mix(p.z,aim.z,t))+.22
      p.y=Math.max(p.y,(floor-t*aim.y)/(1-t))
    }
    path.push(p)
  }
  let time=0
  const m=new Matrix4(),q=new Quaternion(),eye=new Vector3(),fov=56+7*portrait
  return function apply(cam,dt){
    time+=Math.max(0,dt)
    const u=smooth(0,1,time/span)*steps,i=Math.min(steps-1,Math.floor(u)),a=smooth(0,.95,time)
    eye.copy(path[i]).lerp(path[i+1],u-i)
    cam.position.lerpVectors(start,eye,a)
    // Preserve the very first position even if the hillside rises between it
    // and the rail, but never let the moving camera dip below the snow.
    if(a>0&&a<1)cam.position.y=Math.max(cam.position.y,course.heightAt(cam.position.x,-cam.position.z)+.12)
    m.lookAt(cam.position,aim,cam.up);q.setFromRotationMatrix(m)
    cam.quaternion.slerpQuaternions(q0,q,a)
    cam.fov=mix(f0,fov,a)
  }
}
