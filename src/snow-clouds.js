// Draws the snow that snow-flow.js throws. The mist is a soft, lit, billowing
// cloud whose outline keeps changing; the grains are hard flecks with a short
// streak; the clods are small solid lumps that hide what is behind them.
import * as T from 'three'
import {limits,MIST,GRAIN,CLOD} from './snow-flow.js'
import {clamp,smooth} from './trails.js'

const mistVS=`
uniform vec3 sunlight;
uniform float focal,cap;
attribute vec4 centre,shape,flight;
varying vec2 vUV;
varying vec4 life;
varying vec3 sun;
varying float forward;
void main(){
  vec4 eye=modelViewMatrix*vec4(centre.xyz,1.);
  vec3 travel=mat3(modelViewMatrix)*flight.xyz;
  vec2 speed=travel.xy-travel.z*eye.xy/min(-.1,eye.z);
  float m=length(speed);
  vec2 along=m>.01?speed/m:vec2(1.,0.);
  // However near, one puff never covers more than its share of the picture.
  vec2 offset=position.xy*min(centre.w,cap*max(.25,-eye.z)/focal);
  float stretch=clamp(m*.048,0.,.61)*(1.-shape.z);
  offset+=along*dot(offset,along)*stretch;
  eye.xy+=offset;
  vUV=position.xy*2.;
  life=shape;
  // Thin out and vanish before reaching the lens.
  life.y*=smoothstep(.78,2.65,-eye.z);
  sun=mat3(viewMatrix)*sunlight;
  forward=pow(max(0.,dot(normalize(centre.xyz-cameraPosition),sunlight)),5.);
  gl_Position=projectionMatrix*eye;
}`

// SNOW_MIST 2 is the whole cloud: four reads of the noise. 1 leaves out the
// finest flecks and the second self-shadow read, for half the cost a pixel.
const mistFS=`
uniform sampler2D grain;
uniform vec3 tint;
uniform float sunK;
varying vec2 vUV;
varying vec4 life;
varying vec3 sun;
varying float forward;
void main(){
  vec2 q=vUV;
  float r2=dot(q,q);
  if(r2>1.||life.y<.003)discard;
  float age=life.z;
  float phase=life.x;
  vec2 centre=vec2(fract(phase*3.114),fract(phase*2.718));
  // The large lobe rolls over the tail. Smaller eddies stretch apart as
  // it dilutes. The detail moves with the puff, so it never flickers.
  float angle=phase*6.283+age*(1.41-.6*r2)*sign(phase);
  vec2 turn=vec2(cos(angle),sin(angle));
  vec2 curl=mat2(turn.x,turn.y,-turn.y,turn.x)*q;
  vec2 p=centre+curl*vec2(.111,.128)+age*vec2(.034,-.026);
  vec3 billow=texture2D(grain,p).rgb;
  vec2 warp=(billow.rg-.5)*.091;
  vec3 trail=texture2D(grain,p*2.31+warp+vec2(.0,age*.062)).rgb;
  #if SNOW_MIST > 1
    vec3 fleck=texture2D(grain,p*6.13+.77*warp+age*.099).rgb;
    vec2 shift=vec2(.014,.009)*sun.xy;
    float fold=clamp((billow.r-texture2D(grain,p+shift+warp*.11).r)*2.56,-.79,.86);
  #else
    vec3 fleck=trail.brg;
    float fold=clamp((billow.r-billow.b)*1.3,-.79,.86);
  #endif
  float detail=dot(billow,vec3(.34,.19,.11))+.25*trail.r+.11*fleck.g;
  float breakup=.67*trail.b+.33*fleck.g;
  float h=1.-r2+2.07*(detail-.53)+.5*(trail.g-.47)+.36*(breakup-.49);
  float rim=smoothstep(.02,.56,h)*(1.-smoothstep(.56,1.,h));
  float profile=smoothstep(-.03,.77,h)*(1.-smoothstep(.58,1.,r2));
  float density=profile*clamp(.79+2.39*(detail-.50)+.88*(fleck.r-.5),.0,1.55);
  density*=.71+.45*smoothstep(.24,.69,breakup);
  // Light scattered many times inside, blue sky in the lower eddies and a
  // warm fringe when looking toward the sun. Flat light under cloud or at
  // night (sunK) takes the modelling away.
  vec3 normal=normalize(vec3(q+.88*(billow.rg-.5)+.43*(trail.gr-.5),max(.17,h)));
  float key=.46+sunK*(.49*dot(normal,sun)+fold*.36)+.22*q.y+.8*(detail-.47);
  float rimLight=clamp(.59+.38*q.y+dot(sun.xy,q)*.26,0.,1.);
  float shade=life.w;
  vec3 lit=mix(vec3(.52,.64,.83),vec3(1.17,1.19,1.22),smoothstep(-.3,.8,key));
  lit*=mix(vec3(.74,.82,.91),vec3(1.),smoothstep(-.49,.38,.78*q.y+.79*age));
  lit+=vec3(.19,.174,.143)*rimLight*rim*sunK;
  lit+=forward*vec3(.37,.30,.18)*(.13+.87*rimLight)*sunK*(1.-shade);
  lit*=1.+.46*(fleck.g-.5)+.37*(breakup-.5);
  lit*=tint*mix(vec3(1.),vec3(.44,.595,.808),shade);
  gl_FragColor=vec4(lit,min(.86,life.y*density));
  #include <colorspace_fragment>
}`

const clodVS=`
uniform vec3 sunlight,tint;
uniform float sunK;
attribute vec4 centre,shape;
varying vec3 lit;
void main(){
  float seed=shape.x,age=shape.z;
  vec3 p=position;
  // Shared corners are moved together, so the lump stays closed.
  float bump=fract(sin(dot(p,vec3(3.,17.,7.))+32.*seed)*957.113);
  p*=vec3(.85+seed*.54,.655+.29*bump,1.)*(.87+.37*bump);
  float a=seed*16.+age*(11.5+7.*seed);
  float b=seed*31.-age*(7.+15.*seed);
  mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));
  mat2 s=mat2(cos(b),sin(b),-sin(b),cos(b));
  vec3 n=normal;
  p.xy=r*p.xy;n.xy=r*n.xy;
  p.xz=s*p.xz;n.xz=s*n.xz;
  float key=dot(n,sunlight)*.61*sunK+.31+.32*n.y;
  lit=tint*mix(vec3(.316,.43,.639),vec3(1.19,1.21,1.25),smoothstep(-.33,.76,key));
  lit*=mix(vec3(1.),vec3(.52,.66,.83),shape.w);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(centre.xyz+p*centre.w,1.);
}`
const clodFS=`
varying vec3 lit;
void main(){
  gl_FragColor=vec4(lit,1.);
  #include <colorspace_fragment>
}`

const grainVS=`
attribute vec3 custom;
attribute vec4 motion;
uniform float focal,cap,sunK;
uniform vec3 sunlight,observer;
varying vec3 sprite;
varying vec4 streak;
varying float sun;
void main(){
 vec4 pt=modelViewMatrix*vec4(position,1.);
 float scale=focal/max(.25,-pt.z);
 float size=custom.x*scale;
 vec3 travel=mat3(modelViewMatrix)*(motion.xyz-observer);
 vec2 v=(travel.xy-travel.z*pt.xy/min(-.1,pt.z))*vec2(1.,-1.);
 float speed=length(v);
 vec2 axis=speed>.001?v/speed:vec2(1.,0.);
 // The shutter is short enough that a fleck streaks only a little.
 float smear=min(2.18*size,speed*.00213*scale);
 gl_PointSize=clamp(size+smear,1.08,cap);
 streak=vec4(axis,(size+smear)/max(.001,size),motion.w);
 sprite=vec3(custom.y*smoothstep(.55,1.74,-pt.z),custom.z,custom.x);
 sun=sunK*pow(max(0.,dot(normalize(position-cameraPosition),sunlight)),4.);
 gl_Position=projectionMatrix*pt;
}`
const grainFS=`
varying vec3 sprite;
varying vec4 streak;
varying float sun;
uniform vec3 tint;
void main(){
 vec2 uv=gl_PointCoord*2.-1.;
 float seed=sprite.y;
 vec2 p=vec2(dot(uv,streak.xy),dot(uv,vec2(-streak.y,streak.x))*streak.z);
 float d=dot(p,p)+.28*abs(p.x*p.y)*sin(23.*seed);
 if(d>1.||sprite.x<.002)discard;
 float rim=smoothstep(.32,.95,d);
 float a=1.-smoothstep(.16,1.,d);
 float glint=pow(max(0.,1.-abs(seed-.84)*8.),3.);
 // Ice and snow scatter most of the light: even the shaded side of a fleck
 // is pale, never a grey speck.
 vec3 lit=tint*(.64+.6*seed+sun*.34+.15*p.x-.2*rim+glint*.62);
 lit*=mix(vec3(1.),vec3(.50,.638,.806),streak.w);
 gl_FragColor=vec4(lit,clamp(a*sprite.x,0.,.97));
 #include <colorspace_fragment>
}`

function batch(root,uniforms,kind){
  const mist=kind===MIST
  const source=mist?new T.PlaneGeometry():new T.IcosahedronGeometry(.5,0)
  const geometry=new T.InstancedBufferGeometry()
  geometry.setIndex(source.index)
  geometry.setAttribute('position',source.attributes.position)
  if(!mist)geometry.setAttribute('normal',source.attributes.normal)
  const size=mist?12:8
  const buffer=new T.InstancedInterleavedBuffer(new Float32Array(limits[kind]*size),size)
  buffer.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('centre',new T.InterleavedBufferAttribute(buffer,4,0))
  geometry.setAttribute('shape',new T.InterleavedBufferAttribute(buffer,4,4))
  if(mist)geometry.setAttribute('flight',new T.InterleavedBufferAttribute(buffer,4,8))
  geometry.instanceCount=0
  const material=new T.ShaderMaterial({uniforms,defines:mist?{SNOW_MIST:2}:{},
    vertexShader:mist?mistVS:clodVS,fragmentShader:mist?mistFS:clodFS,
    transparent:mist,depthWrite:!mist})
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=mist?12:1
  mesh.visible=false
  root.add(mesh)
  return {mesh,buffer,material}
}
function points(root,uniforms){
  const geometry=new T.BufferGeometry()
  const buffer=new T.InterleavedBuffer(new Float32Array(limits[GRAIN]*10),10)
  buffer.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',new T.InterleavedBufferAttribute(buffer,3,0))
  geometry.setAttribute('custom',new T.InterleavedBufferAttribute(buffer,3,3))
  geometry.setAttribute('motion',new T.InterleavedBufferAttribute(buffer,4,6))
  geometry.setDrawRange(0,0)
  const material=new T.ShaderMaterial({uniforms,vertexShader:grainVS,fragmentShader:grainFS,depthWrite:false,transparent:true})
  const mesh=new T.Points(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=13
  mesh.visible=false
  root.add(mesh)
  return {mesh,buffer,material}
}
function upload(batch,count){
  batch.mesh.visible=count>0
  if(batch.mesh.isPoints)batch.mesh.geometry.setDrawRange(0,count)
  else batch.mesh.geometry.instanceCount=count
  if(!count)return
  batch.buffer.clearUpdateRanges()
  batch.buffer.addUpdateRange(0,count*batch.buffer.stride)
  batch.buffer.needsUpdate=true
}

export class SnowClouds{
  // `sunlight` points at the sun; `sunK` is how much of the light is direct.
  constructor(root,{tint='#f7fdff',noise=null,sunlight=new T.Vector3(.6,.6,-.5),sunK=1}={}){
    const uniforms=this.uniforms={tint:{value:new T.Color(tint)},grain:{value:noise},focal:{value:700},cap:{value:240},
      sunlight:{value:sunlight.clone().normalize()},sunK:{value:sunK},observer:{value:new T.Vector3()}}
    this.mist=batch(root,uniforms,MIST)
    this.clods=batch(root,uniforms,CLOD)
    this.grains=points(root,uniforms)
    this.front=new T.Vector3()
    this.visible=[]
    this.casts=64
  }
  // The cheaper cloud for standard detail, the whole one for full.
  setFull(full){
    const m=this.mist.material,want=full?2:1
    if(m.defines.SNOW_MIST!==want){m.defines.SNOW_MIST=want;m.needsUpdate=true}
    this.casts=full?64:32
  }
  clear(){
    upload(this.mist,0)
    upload(this.clods,0)
    upload(this.grains,0)
    this.visible.length=0
  }
  // `shadow` is the PowderShade of the snow field, or nothing.
  draw(flow,cam,shadow){
    const dir=cam.getWorldDirection(this.front),eye=cam.position
    const pool=flow.pools[MIST],view=this.visible
    let count=0,dense=0
    for(let i=0;i<pool.count;i++){
      const p=pool.items[i]
      if(p.age<=0){p.opacity=0;continue}
      const life=clamp(p.age/p.ttl)
      p.width=p.size*(.55+life*(2.16+1.12*p.loose))
      // Above the boot the jet takes in much more air. The foot of a
      // braking plume stays dense while the top thins quickly.
      const dilute=1-.61*smooth(.36,1.29,p.y-p.ground)
      p.opacity=2*dilute*p.alpha*smooth(0,.039,p.age)*(1-smooth(.19,1,life))/(1+life*2.3)
      if(p.opacity>.05)dense++
    }
    // The shade map is filled in on the processor, and a wide, thin puff
    // is its dearest and faintest mark. Only the dense ones are cast, and
    // when the air is full a steady share of them stands for the rest.
    const thin=shadow?Math.max(1,dense/this.casts):0
    for(let i=0;i<pool.count;i++){
      const p=pool.items[i]
      if(p.age<=0)continue
      // A plume behind the helmet still casts its shadow on the run.
      if(thin&&p.opacity>.05&&p.seed*thin<1)shadow.cast(p,Math.min(p.width,1.1),Math.min(1,p.opacity*thin))
      const dist=(p.x-eye.x)*dir.x+(p.y-eye.y)*dir.y+(p.z-eye.z)*dir.z
      if(dist<=.58||dist>=64)continue
      p.sortDepth=dist
      view[count++]=p
    }
    view.length=count
    view.sort((a,b)=>b.sortDepth-a.sortDepth)
    let data=this.mist.buffer.array,k=0
    for(const p of view){
      data[k++]=p.x;data[k++]=p.y;data[k++]=p.z;data[k++]=p.width
      data[k++]=p.side*(.01+p.seed);data[k++]=p.opacity
      data[k++]=clamp(p.age/p.ttl);data[k++]=p.cover
      data[k++]=p.vx;data[k++]=p.vy;data[k++]=p.vz;data[k++]=0
    }
    upload(this.mist,count)
    const chips=flow.pools[CLOD]
    data=this.clods.buffer.array
    k=0
    for(let i=0;i<chips.count;i++){
      const p=chips.items[i]
      const size=p.size*(1-smooth(.64,1,p.age/p.ttl))*smooth(0,.026,p.age)
      data[k++]=p.x;data[k++]=p.y;data[k++]=p.z;data[k++]=size
      data[k++]=p.seed;data[k++]=p.alpha;data[k++]=p.age;data[k++]=p.cover
    }
    upload(this.clods,chips.count)
    const grains=flow.pools[GRAIN]
    data=this.grains.buffer.array
    k=0
    for(let i=0;i<grains.count;i++){
      const v=grains.items[i]
      data[k++]=v.x;data[k++]=v.y;data[k++]=v.z
      data[k++]=v.size
      data[k++]=v.alpha*smooth(0,v.bow?.007:.019,v.age)*(1-smooth(.57,1,v.age/v.ttl))
      data[k++]=v.seed
      data[k++]=v.vx;data[k++]=v.vy;data[k++]=v.vz;data[k++]=v.cover
    }
    upload(this.grains,grains.count)
  }
}
