import {clamp,damp,mix} from './trails.js'
const {cos,sin,max,atan,abs,tan}=Math
// The ride camera, as plain numbers so it can be run without a renderer.
// `s` carries what lasts between frames (followAngle, followPitch, extraY,
// camY: the world itself in the game) and says which view is wanted
// (cameraMode, calm, anim). The answer is left in s.shot: a position and a
// YXZ rotation.
export function chase(s,r,c,aspect,dt){
  const v=s.shot??={x:0,y:0,z:0,pitch:0,yaw:0,roll:0,fov:55}
  const k=clamp(r.speed/32)
  const fp=s.cameraMode==='eyes'
  const far=s.cameraMode==='wide'
  const portrait=aspect<.89
  const direction=c.direction(r.d+5)
  s.followAngle=damp(s.followAngle,mix(direction,r.yaw,fp?.9:.56),fp?7.2:4.4,dt)
  s.followPitch=damp(s.followPitch,atan((c.middle(r.d+3)-c.middle(r.d+23))/20),4.3,dt)
  const a=s.followAngle
  const tilt=s.followPitch
  s.extraY=damp(s.extraY,r.jump,6.5,dt)
  const ratio=clamp(aspect/.91,.5,1)
  if(fp){
    const eyeHeight=1.36-.17*r.tuck-.16*r.land-.10*abs(r.edge)
    v.x=r.x+.15*r.edge-.28*sin(a);v.y=r.y+eyeHeight;v.z=-r.d+.28*cos(a)
    v.pitch=-tilt-.237+r.jump*.009;v.yaw=-a;v.roll=s.calm?0:-r.edge*.092
    v.fov=70+8*k
  }else{
    const back=((far?7.45:4.42)+.48*k)/(ratio*.25+.75)
    const x=r.x-sin(a)*back, z=-r.d+cos(a)*back
    const h=(far?3.32:2.16)+k*.28
    const absorbed=c.moguls?r.bump*c.moguls.height*.74:0
    const targetY=max(r.ground-absorbed+s.extraY+h+back*tan(tilt),c.heightAt(x,-z)+1.45)
    if(s.anim<.045)s.camY=targetY
    s.camY=damp(s.camY??targetY,targetY,c.moguls?10:21,dt)
    const y=max(s.camY,c.heightAt(x,-z)+1.33)
    v.x=x;v.y=y;v.z=z
    const dir=atan((y-r.y-.90)/back)-(portrait?.105:.111)
    v.pitch=-dir;v.yaw=-a;v.roll=s.calm?0:-r.edge*.035
    v.fov=(far?61:55)+6*k+(1-ratio)*15
  }
  return v
}
