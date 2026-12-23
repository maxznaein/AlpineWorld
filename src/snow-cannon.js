// Visual snowmaking only. The existing cannon art, collisions, snow depth
// and game clocks belong to the game. This layer never modifies them.
import * as T from 'three'
import {crowdSpots} from './scenery.js'
import {drawnGround} from './homestead.js'

// 640 soft grains read as one plume; 80 read as a string of dots.
export const thinCoverCm=20,cannonRange=86,particlesPerCannon=640
const capacity=2,reach=18,tilt=.31,cosTilt=Math.sqrt(1-tilt*tilt),range2=cannonRange*cannonRange
const night=c=>c.m.dark===true||c.m.weather===5
export const makingSnow=c=>!!c?.m&&(night(c)||(Number.isFinite(c.m.snow)&&c.m.snow<=thinCoverCm))

export function snowCannonAnchors(course){
  const snow=drawnGround(course)
  // art/people.py fan mouth, after the Blender -> Three +Z conversion:
  // local (0,1.715,.76) just outside the lip. Match scenery.js crowd(): Y
  // local yaw, unmodified ground origin at (x,heightAt(x,d),-d).
  return crowdSpots(course).spots.filter(p=>p.kind==='cannon').map(({x,d,ry},i)=>{
    const fx=Math.sin(ry),fz=Math.cos(ry),ground=snow(x,-d)
    const muzzle={x:x+.76*fx,y:ground+1.715,z:-d+.76*fz}
    const axis={x:fx*cosTilt,y:tilt,z:fz*cosTilt}
    // Steer only the free end of the visual arc toward local terrain. The
    // jet always leaves the exact muzzle along the authored barrel axis.
    const end=course.heightAt(muzzle.x+axis.x*reach,-(muzzle.z+axis.z*reach))
    const fall=end+.63-muzzle.y-axis.y*reach
    return {x,d,muzzle,axis,fall,phase:((course.seed*53+(i+1)*37)%197)/197}
  })
}

const vertex=`
  #include <fog_pars_vertex>
  uniform vec3 cannonMuzzle[2];
  uniform vec3 cannonAxis[2];
  uniform vec3 cannonArc[2];
  uniform float clock;
  uniform float heightPx;
  attribute vec4 particle;
  varying float strength;
  varying float grain;
  varying float jet;
  void main(){
    int i=int(position.x);
    jet=position.y;
    vec3 axis=cannonAxis[i];
    vec3 arc=cannonArc[i];
    float age=fract(clock*mix(mix(.46,.67,particle.z),mix(1.10,1.37,particle.z),jet)+particle.x+arc.y);
    float dist=age*(1.72-.72*age)*mix(14.+4.*particle.w,4.4+2.0*particle.w,jet);
    float angle=6.2831853*particle.y+age*mix(.4,2.3,particle.w);
    // Some grains spend their entire lifetime in the short, continuous
    // nozzle core. The others leave it quickly and fan into distant mist.
    float radius=mix(.047+1.94*age*age,.027+.51*age*age,jet)*mix(.46,1.38,particle.z);
    vec3 across=normalize(vec3(axis.z,0.,-axis.x));
    vec3 up=cross(axis,across);
    vec3 p=cannonMuzzle[i]+axis*dist+(across*cos(angle)+up*sin(angle))*radius;
    float u=dist/18.;
    p.y+=arc.x*u*u;
    p+=across*(.50*sin(5.7*age+arc.y*6.283)+.29*sin(8.4*age+clock*.32))*age*age*mix(1.,.17,jet);
    vec4 mvPosition=viewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mvPosition;
    float size=mix(mix(.3,3.1,age),mix(.22,1.1,age),jet)*mix(.76,1.20,particle.w);
    gl_PointSize=clamp(size*projectionMatrix[1][1]*heightPx*.5/max(1.,-mvPosition.z),1.,180.);
    strength=arc.z*smoothstep(.002,mix(.035,.013,jet),age)*(1.-smoothstep(mix(.64,.57,jet),1.,age))*mix(.67,1.,particle.z);
    grain=particle.w;
    #include <fog_vertex>
  }
`
const fragment=`
  #include <fog_pars_fragment>
  uniform float moon;
  varying float strength;
  varying float grain;
  varying float jet;
  void main(){
    vec2 p=gl_PointCoord*2.-1.;
    float r2=dot(p,p);
    if(r2>=1.)discard;
    float alpha=strength*exp(-2.65*r2)*(1.-smoothstep(.31,1.,r2))*mix(mix(.05,.11,grain),mix(.12,.22,grain),jet);
    vec3 tint=mix(vec3(.85,.92,.98),vec3(.64,.83,1.),moon);
    gl_FragColor=vec4(tint,alpha);
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
const frac=x=>x-Math.floor(x)
const fade=distance=>{
  const p=Math.max(0,Math.min(1,(cannonRange-distance)/20))
  return p*p*(3-2*p)
}
class SnowCannons{
  constructor(scene,course){
    this.scene=scene
    this.anchors=snowCannonAnchors(course)
    this.active=0
    this.points=null
  }
  addPoints(){
    const n=capacity*particlesPerCannon,positions=new Float32Array(n*3),seed=new Float32Array(n*4)
    for(let i=0;i<n;i++){
      positions[i*3]=Math.floor(i/particlesPerCannon)
      positions[i*3+1]=i%particlesPerCannon<224?1:0
      seed.set([frac((i+.5)*.61803398875),frac((i+.93)*.754877666),frac((i+.27)*.569840291),frac((i+.164)*.414213562)],i*4)
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(positions,3))
    g.setAttribute('particle',new T.BufferAttribute(seed,4))
    g.setDrawRange(0,0)
    const pair=()=>[new T.Vector3(),new T.Vector3()]
    this.uniforms={
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      cannonMuzzle:{value:pair()},cannonAxis:{value:pair()},cannonArc:{value:pair()},
      clock:{value:0},heightPx:{value:1},moon:{value:0}
    }
    const mat=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms:this.uniforms,fog:true,
      transparent:true,depthWrite:false,depthTest:true})
    const points=this.points=new T.Points(g,mat)
    points.name='Snow cannon plumes'
    // Their world origins live in shader uniforms, not in the static
    // slot attribute. Limit the draw by the camera distance instead.
    points.frustumCulled=false
    points.renderOrder=3
    this.scene.add(points)
  }
  hide(){
    this.active=0
    if(this.points?.visible){
      this.points.visible=false
      this.points.geometry.setDrawRange(0,0)
    }
  }
  setSlot(i,a,d2){
    const u=this.uniforms
    u.cannonMuzzle.value[i].set(a.muzzle.x,a.muzzle.y,a.muzzle.z)
    u.cannonAxis.value[i].set(a.axis.x,a.axis.y,a.axis.z)
    u.cannonArc.value[i].set(a.fall,a.phase,fade(Math.sqrt(d2)))
  }
  update(pos,time,height,night){
    let first=null,second=null,near=range2,next=range2
    for(const a of this.anchors){
      const x=pos.x-a.muzzle.x,y=pos.y-a.muzzle.y,z=pos.z-a.muzzle.z
      const d2=x*x+y*y+z*z
      if(d2<near){second=first;next=near;first=a;near=d2}
      else if(d2<next){second=a;next=d2}
    }
    if(!first){this.hide();return}
    if(!this.points)this.addPoints()
    this.active=second?2:1
    this.setSlot(0,first,near)
    if(second)this.setSlot(1,second,next)
    this.uniforms.clock.value=time
    this.uniforms.heightPx.value=height
    this.uniforms.moon.value=night?1:0
    this.points.geometry.setDrawRange(0,this.active*particlesPerCannon)
    this.points.visible=true
  }
  dispose(){
    this.points?.removeFromParent()
    this.points?.geometry.dispose()
    this.points?.material.dispose()
    this.points=null
    this.active=0
  }
}

// Hook from World.present, after the shot's camera has been framed.
// null time = frozen frame: retain the last positions without advancing the clock.
export function updateSnowCannons(world,time){
  const c=world.c
  if(world.rung>2||world.snowFX===false||!makingSnow(c)){
    world.snowCannons?.hide()
    return
  }
  if(!Number.isFinite(time))return
  const fx=world.snowCannons??=new SnowCannons(world.scene,c)
  fx.update(world.camera.position,time,world.renderer.domElement.height,night(c))
}
