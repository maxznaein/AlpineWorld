// Exhaled water vapour, not falling snow. One tiny transparent batch, shared by the mouths
// close enough to see; their clouds stay in the air rather than following the animation.
import * as T from 'three'
import {HEAD,SIZES} from './crowd-pose.js'
import {smooth,clamp} from './trails.js'
const TAU=2*Math.PI,N=8
const v=()=>new T.Vector3()
const vs=`
attribute vec4 cloud; attribute vec2 veil;
varying vec2 p; varying float density,swirl;
void main(){
  p=uv*2.-1.; density=veil.x; swirl=veil.y;
  vec4 eye=modelViewMatrix*vec4(cloud.xyz,1.);
  eye.xy+=p*cloud.w*vec2(1.,.77);
  gl_Position=projectionMatrix*eye;
}`
const fs=`
varying vec2 p; varying float density,swirl;
uniform vec3 light;
void main(){
  vec2 q=p; q+=.073*sin(vec2(6.*q.y+swirl,7.*q.x-swirl));
  float a=1.-smoothstep(.05,1.,dot(q,q));
  float w=.72+.18*sin(q.x*8.+2.*sin(q.y*4.+swirl)+swirl)+.10*sin(q.y*9.-swirl);
  gl_FragColor=vec4(light,a*a*w*density);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class ColdBreath {
  constructor(world){
    const plane=new T.PlaneGeometry(2,2),g=this.geometry=new T.InstancedBufferGeometry()
    g.index=plane.index;g.setAttribute('position',plane.attributes.position);g.setAttribute('uv',plane.attributes.uv)
    const attr=n=>new T.InstancedBufferAttribute(new Float32Array(n*N),n).setUsage(T.DynamicDrawUsage)
    g.setAttribute('cloud',this.cloud=attr(4));g.setAttribute('veil',this.veil=attr(2));g.instanceCount=0
    this.material=new T.ShaderMaterial({vertexShader:vs,fragmentShader:fs,transparent:true,depthWrite:false,uniforms:{light:{value:new T.Color()}}})
    this.mesh=new T.Mesh(g,this.material);this.mesh.name='cold-breath';this.mesh.visible=this.mesh.frustumCulled=false
    world.scene.add(this.mesh)
    this.puffs=Array.from({length:N},()=>({p:v(),vel:v(),age:Infinity}))
    this.next=0;this.last=new WeakMap();this.at=v();this.aim=v();this.temp=v();this.q=new T.Quaternion();this.air={}
    // Chairlift has already culled and posed the visible crowd when this scene hook runs.
    this.hooks=world.scene.userData.drawHooks
    this.hook=()=>{if(this.pending){this.pending=false;this.step(this.world,this.r,this.dt,this.work)}}
    this.hooks?.add(this.hook)
  }
  update(w,r,dt,exertion=0){
    if(!r||!w.camera||w.calm||w.vrView||w.renderer?.xr?.isPresenting||w.quality==='eco'||w.rung>=3||
      (w.mode!=='ride'&&w.mode!=='lift')||(w.mode==='lift'&&w.liftRide==='gondola')||
      !Number.isFinite(w.c?.m?.temp)||w.c.m.temp>=4||w.c.day?.sky?.visual==='alpine-storm'||/blizzard/i.test(w.c.m.sky||'')){
      this.hide();return
    }
    if(!(dt>0))return // retain the exact posed image when paused for a photograph
    this.world=w;this.r=r;this.dt=Math.min(dt,.2);this.work=clamp(exertion);this.pending=true
    if(!this.hooks)this.hook()
  }
  hide(){
    this.pending=false
    for(const p of this.puffs)p.age=Infinity
    this.geometry.instanceCount=0;this.mesh.visible=false
  }
  dispose(){this.hooks?.delete(this.hook);this.mesh.removeFromParent();this.geometry.dispose();this.material.dispose()}
  exhale(w,who,phase,speed,work,eyes=false){
    // First release just as the chest descends after inhaling, then a smaller following wisp.
    const wave=(phase-Math.PI*.5)/TAU,turn=Math.floor(wave),f=wave-turn
    if(f>.18)return
    const beat=2*turn+(f>.083?1:0)
    if(this.last.get(who)===beat)return
    this.last.set(who,beat)
    const c=w.c,p=this.at,a=this.aim
    const air=c.wind?.sample(w.wind??w.time,p.x,p.z,c.exposure?.(-p.z)??1,this.air)
    const wind=air?.speed??0,breeze=1-smooth(2,8,wind),wake=1-smooth(3,15,speed)
    const density=smooth(4,-7,c.m.temp)*breeze*wake*(eyes?.30:1)
    if(density<.018)return
    const b=this.puffs[this.next++%N]
    b.p.copy(p).addScaledVector(a,.029)
    b.vel.copy(a).multiplyScalar(.32+.21*work).addScaledVector(this.temp.set(air?.x??0,0,air?.z??0),.32*wind)
    b.vel.y+=.09;b.age=0;b.life=(.55+.32*work)*(.66+.34*breeze)
    b.strength=density*(.38+.31*work)*(f>.083?.71:1)
    b.eyes=eyes;b.seed=phase%TAU+(f>.083?2.77:0)+p.z*.21;b.spread=.86+.4*work
  }
  step(w,r,dt,work){
    const cam=w.camera,hero=w.rider,eyes=w.cameraMode==='eyes'||w.mode==='lift'&&w.liftRide==='chair'
    if(hero?.head&&hero.root?.visible!==false){
      hero.head.updateWorldMatrix(true,false)
      this.at.set(0,-.058,-.108).applyMatrix4(hero.head.matrixWorld)
      this.aim.set(0,-.10,-1).transformDirection(hero.head.matrixWorld)
      this.exhale(w,hero,w.time*2.17+.38,r.speed||0,work,eyes)
    }else if(hero&&w.mode==='lift'&&w.liftRide==='chair'){
      // A chair shows the rider's own legs, not a third-person head; the camera is their eye.
      this.at.set(0,-.095,-.055).applyMatrix4(cam.matrixWorld)
      this.aim.set(0,-.13,-1).transformDirection(cam.matrixWorld)
      this.exhale(w,hero,w.time*2.17+.38,0,work,true)
    }
    const crowd=w.lift?.chairs?.crowd,limit=w.rung===0?3:1
    let n=0
    for(const who of crowd?.near||[]){
      if(n>=limit||who.k>22)break // near is sorted longitudinally around the viewer
      if(who.drawn!==crowd.frame||!who.row||!who.m||who.fade<.6||Math.abs(who.d+cam.position.z)>12||
        (who.x-cam.position.x)**2+(who.d+cam.position.z)**2>144)continue
      const row=who.row,k=HEAD*8,size=row[SIZES+3],s=who.high||1
      this.q.fromArray(row,k)
      this.at.set(0,.013,.106).multiplyScalar(size).applyQuaternion(this.q).add(this.temp.fromArray(row,k+4)).multiplyScalar(s).applyMatrix4(who.m)
      if(this.at.distanceToSquared(cam.position)>144)continue
      this.aim.set(0,-.08,1).applyQuaternion(this.q).transformDirection(who.m)
      // The crowd rigs have an individual pose clock, not the hero's explicit chest sine.
      this.exhale(w,who,(who.phase??w.time)*.7,who.carve||0,clamp((who.speed||0)*.7))
      n++
    }
    const pos=this.cloud,veil=this.veil,air=w.c.wind?.sample(w.wind??w.time,cam.position.x,cam.position.z,w.c.exposure?.(-cam.position.z)??1,this.air)
    const dissolve=1-smooth(4,9,air?.speed??0)
    let j=0
    for(const p of this.puffs){
      if((p.age+=dt)>=p.life||!p.life)continue
      if(dissolve<.015){p.age=Infinity;continue}
      const t=p.age/p.life
      p.p.addScaledVector(p.vel,dt);p.p.y+=.1*t*dt
      const range=p.p.distanceToSquared(cam.position)
      if(range>14**2||range<.09**2)continue
      const width=(.052+.157*t)*p.spread,alpha=p.strength*dissolve*smooth(0,.13,t)*(1-smooth(.22,1,t))*(p.eyes?smooth(.14**2,.45**2,range):1)
      if(alpha<=.003)continue
      pos.setXYZW(j,p.p.x,p.p.y,p.p.z,width);veil.setXY(j,alpha,p.seed+2.4*t);j++
    }
    const light=this.material.uniforms.light.value
    if(w.c.m.weather===5)light.setRGB(.27,.38,.52);else light.setRGB(.84,.91,.97)
    this.geometry.instanceCount=j;this.mesh.visible=!!j
    if(j)pos.needsUpdate=veil.needsUpdate=true
  }
}
