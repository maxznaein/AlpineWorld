// Just the camera for the automatic walk by a gondola. No control, lift,
// camera setting or save data changes. Each take is made from the actual
// outgoing camera, then handed back to the existing ride/chase camera.
import {Vector3,Quaternion,Matrix4} from 'three'
import {clamp,mix,smooth} from './trails.js'

export const walkupAngles=Object.freeze(['steps','landing','shoulder'])
export function walkupAngle(previous,seed=0){
  const n=walkupAngles.indexOf(previous)
  // Three views, not two: alternating stations still get a different view
  // on later rides. The seed sets the first view only. Keep previous in RAM.
  return walkupAngles[n>=0?(n+1)%walkupAngles.length:(seed>>>0)%walkupAngles.length]
}

const poses={
  // [along station relative to the stairs, distance past foot, eye over deck]
  steps:[1.85,4.5,1.49],
  landing:[-2.4,5.3,3.15],
  shoulder:[.45,5.1,2.15]
}
const vec=(p,h=0)=>new Vector3(p.x,p.y+h,-p.d)
const minFov=50,rad=Math.PI/180
export function gondolaWalkShot(camera,course,stops,which,name,{reducedMotion=false,stairs}={}){
  const {line}=stops,stop=stops[which],st=line.stations[which==='upper'?0:1]
  const world=(u,l,y)=>{
    const p=line.at(st.s+st.dir*u,l)
    return new Vector3(p.x,y,-p.d)
  }
  const origin=line.at(st.s),coords=({x,d})=>{
    const dx=x-origin.x,dd=d-origin.d
    return [(dx*line.ox+dd*line.od)*st.dir,dx*line.nx+dd*line.nd]
  }
  const base=stairs?.foot||stairs?.snow||stop.gate,head=stairs?.top||stairs?.lip||stop.platform
  const [uf,lf]=coords(base),[ut]=coords(head)
  const viewport=Math.max(.36,camera.aspect||1),vertical=clamp((1.18-viewport)/.67)
  const [along,back,height]=poses[reducedMotion?'shoulder':name]||poses.shoulder
  // Show the boots, handrails and entrance aperture at once. Limit the pull
  // back in portrait so the actor is not a dot. Upper and lower share an
  // envelope but have opposite orientations along the slope.
  const foot=vec(base,.18),tread=vec(head,.12)
  const helmet=vec(head,1.86),boots=foot.clone().add(new Vector3(0,1.48,0))
  const lintel=world(3,6.38,st.y+2.63),portal=world(3,5.8,st.y+1.16)
  const aim=tread.clone().lerp(foot,.47).add(new Vector3(0,1.02,0))
  const start=camera.position.clone(),startQ=camera.quaternion.clone(),f0=camera.fov
  const m=new Matrix4(),q=new Quaternion(),blendQ=new Quaternion(),activeAim=new Vector3()
  const pos=new Vector3(),check=new Vector3(),right=new Vector3(),up=new Vector3(),out=new Vector3()
  const body=new Vector3(),local=new Vector3(),toBody=new Quaternion(),inverse=new Quaternion()
  const playback=[foot,tread,helmet,boots,lintel,portal]
  const rise=(eye,focus)=>{
    eye.y=Math.max(eye.y,course.heightAt(eye.x,-eye.z)+1.23)
    for(let i=1;i<18;i++){
      const k=i/18
      const ground=course.heightAt(mix(eye.x,focus.x,k),-mix(eye.z,focus.z,k))
      const y=(ground+Math.min(.34,1.2*(1-k))-k*focus.y)/(1-k)
      eye.y=Math.max(eye.y,y)
    }
  }
  const compose=(delta)=>{
    const l=Math.max(9.1,lf+back+vertical*3.5+delta)
    let u=mix(uf,ut,.55)+along+delta*.18
    // Looking from the side into the clear doorway (3 ± 1.65m) rather
    // than through the station's queue, back wall or heavy portal post.
    const deckL=4.75,postL=6.17,f=clamp((l-postL)/(l-deckL)),cut=mix(u,3,f)
    u+=(clamp(cut,2.14,3.86)-cut)/Math.max(.1,1-f)
    const eye=world(u,l,st.y+height+vertical*.35)
    rise(eye,aim)
    // The low snow in front of the bank needs its own clearance ray:
    // looking at the top of the skis isn't enough to show the boots.
    rise(eye,foot)
    return eye
  }
  const outer=compose(reducedMotion?0:1.08),inner=reducedMotion?outer:compose(0)
  let time=0,heading=null,last=0
  const fovFor=(eye,focus)=>{
    m.lookAt(eye,focus,camera.up)
    right.setFromMatrixColumn(m,0);up.setFromMatrixColumn(m,1);out.setFromMatrixColumn(m,2)
    let want=0
    for(const target of playback){
      check.subVectors(target,eye)
      const depth=Math.max(.5,-check.dot(out))
      want=Math.max(want,Math.abs(check.dot(up))/.81/depth,Math.abs(check.dot(right))/.87/depth/viewport)
    }
    return clamp(2*Math.atan(want)*180/Math.PI,minFov,72)
  }
  const plannedFov=Math.max(fovFor(outer,aim),fovFor(inner,aim))
  const riderExtent=cam=>{
    let n=0
    const aspect=Math.max(.36,cam.aspect||1)
    inverse.copy(cam.quaternion).invert()
    for(let i=0;i<2;i++){
      local.copy(body);local.y+=i?.86:-.91;local.sub(cam.position).applyQuaternion(inverse)
      const depth=Math.max(.11,-local.z-.12)
      n=Math.max(n,(Math.abs(local.x)+.29)/(.85*aspect*depth),(Math.abs(local.y)+.10)/(.88*depth))
    }
    return n
  }
  // A take can drift inward slightly while the character climbs. No drifting
  // or rider-tracking at all in reduced motion, after the short entry blend.
  return function apply(cam,dt,rider,release=0,eyes=false){
    // Out of a cabin it is a straight cut: easing out from the seat went
    // through the wall and the rider, and spun half round on the way.
    time+=Math.max(0,dt)
    const u=reducedMotion?1:smooth(.2,3.4,time),a=which==='upper'?1:smooth(0,reducedMotion?.55:.98,time)
    pos.copy(outer).lerp(inner,u)
    activeAim.copy(aim)
    // Keep even the initial glide in shot, without panning into the adjacent
    // queue or the skis sitting in a cabin rack. Inside the walk envelope
    // most of the framing stays on the real stairs and doorway.
    if(rider&&!reducedMotion&&rider.y>=st.y-5){
      check.set(rider.x,rider.y+1.10,-rider.d).sub(aim)
      activeAim.addScaledVector(check.clampLength(0,2.4),.19)
    }
    // On the summit traverse the station is no longer the subject.
    // Unweight its framing *before* the first turn (including a detour
    // around a piste net), and stay with the body all the way to chase.
    const follow=which==='upper'&&rider&&release>0&&release<(eyes?.7:1)
    // Into the helmet it is a cut, where main.js hides the head: easing in
    // went through the rider's own body.
    const b=eyes?+(release>=.7):smooth(0,1,release)
    blendQ.copy(cam.quaternion)
    cam.position.lerpVectors(pos,cam.position,b).lerp(start,(1-a)*(1-b))
    if(follow){
      body.set(rider.x,rider.y+.99,-rider.d)
      const watch=smooth(0,.034,release)
      activeAim.lerp(body,watch)
      // This path is long enough that the static tripod can briefly be
      // right above the rider. Keep room to see helmet and skis instead
      // of widening past them or flipping the yaw when crossing overhead.
      const room=(2.7+vertical*1.5)*watch*(1-smooth(.68,1,b))
      const dx=cam.position.x-body.x,dz=cam.position.z-body.z,L=Math.hypot(dx,dz)
      const backX=L>.15?dx:pos.x-origin.x,backZ=L>.15?dz:pos.z+origin.d
      // Passing under the tripod changes sides at once: swing round over
      // what is left of the glide, so it lands on the ride camera.
      const side=Math.atan2(backX,backZ),turn=side-(heading??side)
      heading=(heading??side)+Math.atan2(Math.sin(turn),Math.cos(turn))*clamp((release-last)/(1-last))
      last=release
      const reach=Math.max(L,room)
      cam.position.x=body.x+Math.sin(heading)*reach
      cam.position.z=body.z+Math.cos(heading)*reach
      // Don't interpolate the eye through an intervening snow bank. Only
      // sample during the handoff; ordinary skiing keeps its own chase.
      for(let j=1;j<=6;j++){
        const k=j/7,y=course.heightAt(mix(cam.position.x,body.x,k),-mix(cam.position.z,body.z,k))+.13
        cam.position.y=Math.max(cam.position.y,mix(cam.position.y,(y-k*body.y)/(1-k),watch*(1-b)))
      }
    }
    // Retain the exact opening pose when dt=0 and the exact chosen ride
    // camera when released; otherwise don't dip down into the snow.
    if(a>0&&b<1){
      const y=course.heightAt(cam.position.x,-cam.position.z)+.12
      cam.position.y=Math.max(cam.position.y,y)
    }
    m.lookAt(cam.position,activeAim,cam.up);q.setFromRotationMatrix(m)
    cam.quaternion.slerpQuaternions(startQ,q,a).slerp(blendQ,b)
    cam.fov=mix(mix(f0,plannedFov,a),cam.fov,b)
    if(follow){
      // Blending the two camera rotations and positions independently can
      // still push a rider behind the edge in phone portrait. Recenter and
      // widen just enough for their actual projected height, not the station.
      m.lookAt(cam.position,body,cam.up);toBody.setFromRotationMatrix(m)
      let extent=riderExtent(cam),half=Math.tan(cam.fov*rad*.5)
      const fix=smooth(.9,1.14,extent/half)
      if(fix>0){
        cam.quaternion.slerp(toBody,fix)
        extent=riderExtent(cam)
        cam.fov=Math.min(78,Math.max(cam.fov,Math.atan(extent)*2/rad))
      }
    }
  }
}
