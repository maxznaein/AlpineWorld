// A button carries one person. The two friends use consecutive actual hangers;
// both hangers and both players follow the same timestamp, not a second rope.
import * as T from 'three'
import {Rider} from './rider.js'
import {towBar} from './stance.js'
import {towSpeed} from './chairlift.js'

export function createFriendTowView(w,room,ride,line){
  const drag=line.view,c=w.c,cam=w.camera,gap=2*drag.length/drag.count
  const pulls=new Map(),saved=drag.sharedPulls
  drag.sharedPulls=pulls
  const riders=ride.seats.map((slot,i)=>{
    const {gear}=room.players.find(p=>p.slot===slot),own=slot===room.self
    const figure=own?w.rider:new Rider(w.scene,gear.board,gear.look,w.assets?.range)
    figure.firstPerson(false);figure.root.visible=true
    pulls.set(i,{i,lag:0,hold:1,x:0,figure:figure.root})
    return figure
  })
  const old={position:cam.position.clone(),rotation:cam.quaternion.clone(),fov:cam.fov,up:cam.up.clone()}
  const hidden=new Map(),focus=new T.Vector3(),r={...w.idle,jump:0,speed:2.4}
  let done=false
  function frame(dt,now){
    if(done)return
    dt=Math.max(0,Math.min(.25,dt));w.time+=dt;w.wind=(w.wind||0)+dt
    const p=Math.max(0,Math.min(1,(now-ride.started)/(ride.until-ride.started)))
    // Both hangers stay on the uphill strand. Use the built-in native spacing,
    // clock and sheave rather than putting two avatars on a single button.
    const s=4+p*(drag.length-gap-8),clock=s/towSpeed-(drag.plan?.shift||0)
    for(const [i,figure] of riders.entries()){
      const d=line.d1-drag.along(clock,i)+towBar.back+.25,x=line.x(d)+drag.sheave
      const y=c.heightAt(x,d),pitch=Math.atan((c.heightAt(line.x(d-2)+drag.sheave,d-2)-c.heightAt(line.x(d+2)+drag.sheave,d+2))/4)
      figure.root.position.set(x,y+.02,-d);figure.root.rotation.set(pitch-.04,Math.PI+Math.atan(line.x(d+1)-line.x(d)),0,'YXZ')
      figure.pose(w.time,{x:0},'tow')
    }
    focus.copy(riders[0].root.position).lerp(riders[1].root.position,.5);focus.y+=1
    r.x=c.at.x=focus.x;r.d=c.at.d=-focus.z;r.y=r.ground=c.heightAt(r.x,r.d)
    line.ahead=clock-w.time
    w.field.update(r.d-70);w.scenery.update(r.d-70,false,w.wind,w.quality);w.sky.update(w.time,r,false);w.lift.update(clock,r.d,w.wind)
    for(const o of [w.shade?.root,w.liftLegs,w.cabin,...ride.seats.map(i=>w.others?.get(i)?.root)])if(o){
      if(!hidden.has(o))hidden.set(o,o.visible)
      o.visible=false
    }
    // Look along the cleared cable corridor rather than through the bordering
    // firs. A raised, slightly offset camera separates both riders vertically
    // on a phone; a desktop sees the two hangers from a wider three-quarter.
    const narrow=cam.aspect<1,back=gap*(narrow?1.03:.95)+4
    const eyeD=r.d+back,side=narrow?2.8:6
    cam.position.set(line.x(eyeD)+drag.sheave+side,focus.y+gap*(narrow?.52:.43)+3,-eyeD)
    cam.position.y=Math.max(cam.position.y,c.heightAt(cam.position.x,eyeD)+3)
    cam.fov=narrow?43:48;cam.up.set(0,1,0);cam.lookAt(focus);w.present(dt,false,r,false)
  }
  function dispose(){
    if(done)return;done=true;drag.sharedPulls=saved
    for(const [o,visible] of hidden)o.visible=visible
    for(const f of riders)if(f!==w.rider)f.dispose()
    cam.position.copy(old.position);cam.quaternion.copy(old.rotation);cam.up.copy(old.up);cam.fov=old.fov;cam.updateProjectionMatrix()
  }
  return {frame,dispose}
}
