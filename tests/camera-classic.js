// The follow camera exactly as it was written inside World.frame() before it
// moved to src/camera.js (commit 1dec5d8), kept so tests can replay a run
// through both. `w` stands in for the world, `cam` for the three.js camera.
import {clamp,damp,mix} from '../src/trails.js'
const {cos,sin,max,atan,abs}=Math
export const stand=(mode='follow',aspect=1.6)=>{
  const cam={aspect,fov:50,position:{x:0,y:0,z:0,set(x,y,z){this.x=x;this.y=y;this.z=z}},rotation:{x:0,y:0,z:0,set(x,y,z){this.x=x;this.y=y;this.z=z}}}
  return {camera:cam,cameraMode:mode,calm:false,anim:0,followAngle:0,followPitch:0,extraY:0}
}
export function classic(w,r,c,motion){
  const cam=w.camera,ar=cam.aspect,portrait=ar<.89
  const k=clamp(r.speed/32)
  const fp=w.cameraMode==='eyes'
  const far=w.cameraMode==='wide'
  const direction=c.direction(r.d+5)
  w.followAngle=damp(w.followAngle,mix(direction,r.yaw,fp?.9:.56),fp?7.2:4.4,motion)
  w.followPitch=damp(w.followPitch,atan((c.middle(r.d+3)-c.middle(r.d+23))/20),4.3,motion)
  const a=w.followAngle
  const tilt=w.followPitch
  w.extraY=damp(w.extraY,r.jump,6.5,motion)
  const ratio=clamp(ar/.91,.5,1)
  if(fp){
    const eyeHeight=1.36-.17*r.tuck-.16*r.land-.10*abs(r.edge)
    cam.position.set(r.x+.15*r.edge-.28*sin(a),r.y+eyeHeight,-r.d+.28*cos(a))
    cam.rotation.set(-tilt-.237+r.jump*.009,-a,w.calm?0:-r.edge*.092,'YXZ')
    cam.fov=70+8*k
  }else{
    const back=((far?7.45:4.42)+.48*k)/(ratio*.25+.75)
    const x=r.x-sin(a)*back, z=-r.d+cos(a)*back
    const h=(far?3.32:2.16)+k*.28
    const absorbed=c.moguls?r.bump*c.moguls.height*.74:0
    const targetY=max(r.ground-absorbed+w.extraY+h+back*Math.tan(tilt),c.heightAt(x,-z)+1.45)
    if(w.anim<.045)w.camY=targetY
    w.camY=damp(w.camY??targetY,targetY,c.moguls?10:21,motion)
    const y=max(w.camY,c.heightAt(x,-z)+1.33)
    cam.position.set(x,y,z)
    const dir=atan((y-r.y-.90)/back)-(portrait?.105:.111)
    cam.rotation.set(-dir,-a,w.calm?0:-r.edge*.035,'YXZ')
    cam.fov=(far?61:55)+6*k+(1-ratio)*15
  }
  return cam
}
