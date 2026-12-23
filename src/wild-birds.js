// Decorations only: no actors, collisions, saved state or simulation input.
import * as T from 'three'
import {random} from './trails.js'
import {featherGeometry,featherMaterial} from './wild-feathers.js'
import {crowdSpots} from './scenery.js'
const {sin,cos,PI,min,max}=Math,TAU=2*PI,limit=8
const osCalm=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
const ease=v=>{v=max(0,min(1,v));return v*v*(3-2*v)}
export const birdKind=m=>m.area==='Andes'?'condor':({Italy:'chough',Switzerland:'chough',France:'chough',Japan:'crow','New Zealand':'kea',Scotland:'raven',Norway:'raven',Canada:'raven'})[m.country]||'raven'
export function birdLight(c){
  if(!c?.m||c.m.dark||c.m.weather===5||c.day?.sky?.visual==='alpine-storm'||/blizzard|storm/i.test(c.m.sky))return 0
  return c.day?.hour?.id==='last'||(!c.day&&c.m.weather===2)?1:4
}
// The same batch articulates every shoulder and neck; no per-bird draw or shadow pass.
function birdMesh(kind,c){
  const g=featherGeometry(kind),angles=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage)
  g.setAttribute('pose',angles)
  const mesh=new T.InstancedMesh(g,featherMaterial(c.day?.snowing??/snowfall|snowing/i.test(c.m.sky)),limit);mesh.name='Local mountain birds';mesh.count=0;mesh.visible=false;mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);return mesh
}
export function birdSites(w){
  const c=w.c,rng=random(c.seed^0x14b1),kind=birdKind(c.m),sites=[],at=(x,y,z,yaw,use,n)=>{
    const b=Array.from({length:n},(_,i)=>({slot:i,phase:i===0&&use==='sign'?0:rng()*25,
      period:24+rng()*8,turn:rng()*TAU,scale:.88+rng()*.21,wing:3.5+rng()*1.1,start:-1e6}))
    sites.push({x,y,z,yaw,use,b})
  }
  if(kind!=='condor'){
    const {sign}=crowdSpots(c);at(sign.x,c.heightAt(sign.x,sign.d)+2.38,-sign.d,sign.ry,'sign',3)
    const top=w.lift?.chairs?.track?.nodes?.[0]
    if(top)at(top.x,top.y+8,top.z,0,'air',3)
    for(const q of w.scenery?.sections||[]){
      const h=q.homes?.find(h=>h.kind==='chalet')
      if(h){const rail=rng()<.42,v=rail?3.35:0
        at(h.x+v*sin(h.yaw)*h.scale,h.y+(rail?1.93:5.48)*h.scale,-h.d+v*cos(h.yaw)*h.scale,rail?h.yaw:h.yaw+PI/2,rail?'rail':'roof',2+Math.floor(rng()*3))}
      else if(q.plan?.rocks?.length&&rng()<.28){const k=q.plan.rocks[0];at(k.x,c.heightAt(k.x,k.d)+7+k.r,-k.d,0,'air',3)}
    }
  }
  const d=c.length*(.23+.52*rng()),x=c.center(d)+(rng()<.5?-1:1)*(45+35*rng())
  at(x,c.heightAt(x,d)+48,-d,0,'raptor',1)
  return sites.sort((a,b)=>a.z-b.z)
}
// Each perch reacts once per approach. Only a visible, locally ridden site
// is visited, and no extra instance or random draw is needed.
export function flushPerch(a,t,r){
  if(a.use==='raptor'||a.use==='air'||!r)return
  const dx=a.x-r.x,dz=a.z+r.d,range=Math.hypot(dx,dz,a.y-(r.y??a.y))
  if(range>17||t<a.visited){a.occupied=false}
  a.visited=t
  if(range>11||a.occupied)return
  a.occupied=true
  const fromLow=dx*cos(a.yaw)-dz*sin(a.yaw)>=0
  for(const b of a.b){
    const cycle=(t+(b.offset??b.phase))%b.period
    if(cycle>=9||t-b.start<12)continue // already airborne
    b.start=t+.14*(fromLow?b.slot:a.b.length-1-b.slot)
    b.escape=Math.atan2(dz,dx)+(b.slot-(a.b.length-1)/2)*.21
    b.perched=cycle
  }
}
export function birdPose(b,site,t,close,out){
  let cycle=(t+(b.offset??b.phase))%b.period,air=site.use==='air',large=site.use==='raptor'
  if(!air&&!large&&close&&cycle<9&&t-b.start>13)b.start=t
  const age=t-b.start,flushing=b.escape!=null&&age>=0&&age<12
  if(b.escape!=null&&age<0)cycle=b.perched
  else if(age>=0&&age<12)cycle=9+age/12*(b.period-9)
  else if(b.escape!=null){b.offset=-(b.start+12);b.escape=undefined;cycle=(t+b.offset)%b.period}
  const u=large||air?1:max(0,min(1,(cycle-9)/(b.period-9)))
  const lift=large||air?1:sin(PI*u),a=(large?t*.12:air?t*.34:u*TAU)+b.turn
  const rest=1-ease(lift/.23),x0=(b.slot-(site.b.length-1)/2)*.37
  const hop=rest*max(0,sin((cycle+b.slot)*2.15)-.82)*.55
  const R=large?17:air?5.4:5+b.slot*.8,z=R*.67
  out.x=site.x+cos(site.yaw)*x0+lift*R*cos(a);out.z=site.z-sin(site.yaw)*x0+lift*z*sin(a)
  out.y=site.y+hop+lift*(large?2*sin(a):air?1.8+sin(a)*.8:4.4+.7*b.slot+1.1*sin(a))
  out.yaw=lift>.15?Math.atan2(-sin(a)*R,cos(a)*z):site.yaw+b.turn
  if(flushing){
    // An outward climb, slight fan, then a smooth banking arc back to the
    // same perch. Face along its tangent instead of sliding sideways.
    const A=b.escape+.90*u,L=lift*R
    out.x=site.x+cos(site.yaw)*x0+L*cos(A);out.z=site.z-sin(site.yaw)*x0+L*sin(A)
    if(lift>.025)out.yaw=Math.atan2(PI*cos(PI*u)*cos(A)-.90*lift*sin(A),PI*cos(PI*u)*sin(A)+.90*lift*cos(A))
  }
  out.roll=large?.15:lift*(-.22+.15*sin(a))+(!large&&b.slot===2&&!air?TAU*ease((u-.38)/.18):0)
  if(flushing)out.roll=-.25*lift
  out.pitch=large?0:-.11*lift*cos(a)
  const beat=large?.035:.10+.49*(1-ease((sin(t*.83+b.turn)+.1)/.8))
  out.fold=rest*.99;out.flap=rest*.08+(1-rest)*(.06+beat*sin(t*(large?.72:b.wing)*TAU+b.turn))
  out.head=rest*.57*sin(cycle*1.3+b.turn);out.large=large
  return out
}
function flock(w){
  const kind=birdKind(w.c.m),mesh=birdMesh(kind,w.c),sites=birdSites(w),obj=new T.Object3D(),ball=new T.Sphere(),fr=new T.Frustum(),pv=new T.Matrix4(),p={},near=[]
  w.scene.add(mesh)
  return {mesh,sites,raptorVisible:false,heard:-90,dispose(){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();mesh.dispose()},
    draw(r){
      const t=w.time,cam=w.camera,pos=cam.position,light=birdLight(w.c),cap=light===1?2:w.rung===0?limit:5
      cam.updateMatrixWorld();fr.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
      let n=0,fine=false;this.raptorVisible=false;near.length=0
      // Cull the entire swept volume before computing a bird pose. Distant sections cost a binary search.
      let lo=0,hi=sites.length;while(lo<hi){const m=(lo+hi)>>1;if(sites[m].z<pos.z-218)lo=m+1;else hi=m}
      for(let j=lo;j<sites.length;j++){
        const a=sites[j],large=a.use==='raptor',rad=large?25:13
        if(a.z>pos.z+218)break
        if(large&&((t+a.b[0].phase*8)%132>39||light===1&&kind!=='condor'))continue
        ball.center.set(a.x,a.y,a.z);ball.radius=rad
        a.dist=pos.distanceToSquared(ball.center)
        if(a.dist<=(large?215:105)**2&&fr.intersectsSphere(ball))near.push(a)
      }
      near.sort((a,b)=>a.dist-b.dist)
      for(const a of near){
        if(n===cap)break
        const large=a.use==='raptor'
        if(t<a.visited){a.occupied=false;for(const b of a.b){b.start=-1e6;b.escape=undefined;b.offset=undefined}}
        flushPerch(a,t,w.mode==='ride'&&!w.vrView?r:null)
        for(let i=0;i<min(a.b.length,light);i++){
          const b=a.b[i];birdPose(b,a,t,false,p)
          ball.center.set(p.x,p.y,p.z);ball.radius=large?2:.75
          if(!fr.intersectsSphere(ball))continue
          obj.position.copy(ball.center);obj.rotation.set(p.pitch,p.yaw,p.roll,'YXZ')
          const k=b.scale*(large?(kind==='condor'?2.8:2.26):kind==='raven'?1.17:1)
          obj.scale.set(k*(large?1.22:1),k*(large?.78:1),k);obj.updateMatrix();mesh.setMatrixAt(n,obj.matrix)
          const detailed=pos.distanceToSquared(ball.center)<(large?45:w.rung===0?25:17)**2
          fine ||= detailed
          mesh.geometry.attributes.pose.setXYZW(n++,p.fold,p.flap,p.head,+large+2*(+detailed));if(large)this.raptorVisible=true
          if(!large&&i===0&&t-this.heard>34&&pos.distanceToSquared(ball.center)<16**2){this.heard=t
            const f=kind==='raven'||kind==='crow'?620:kind==='kea'?1600:2080
            w.localAmbience.tone?.(f,.085,.011);w.localAmbience.tone?.(f*.88,.12,.009,.11)}
          if(n===cap)break
        }
      }
      mesh.geometry.setDrawRange(0,fine?mesh.geometry.index.count:mesh.geometry.userData.coarse)
      mesh.count=n;mesh.visible=n>0
      if(n){mesh.instanceMatrix.needsUpdate=true;mesh.geometry.attributes.pose.needsUpdate=true}
    }}
}
export function updateBirds(w,r,freeze){
  if(!w.localAmbience||w.cut||w.vrView||w.renderer?.xr?.isPresenting||w.calm||osCalm?.matches||w.rung>1||!birdLight(w.c)){
    if(w.birds){w.birds.mesh.visible=false;w.birds.raptorVisible=false}return
  }
  if(freeze)return
  ;(w.birds??=flock(w)).draw(r)
}
