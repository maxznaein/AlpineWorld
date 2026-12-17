// The dense foot of the spray is still joined to the edge: a lip of snow
// that rolls up along each rail and falls away behind. It is drawn as four
// short strips (both rails of both skis, or two for a board) in one mesh,
// on the same line the spray leaves from (edgeOrigin in snow-flow.js).
import * as T from 'three'
import {clamp,smooth} from './trails.js'
import {loading,edgeOrigin,gearOf} from './snow-flow.js'

const steps=28,rows=6,stride=8
const {sin,cos,min,PI}=Math
const vertexShader=`
attribute vec4 crest;
attribute float shade;
uniform vec3 sunlight;
uniform float sunK;
varying vec4 roll;
varying vec2 light;
varying vec3 world;
void main(){
  roll=crest;
  world=position;
  light=vec2(shade,sunK*pow(max(0.,dot(normalize(position-cameraPosition),sunlight)),4.));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const fragmentShader=`
uniform sampler2D grain;
uniform vec3 tint;
varying vec4 roll;
varying vec2 light;
varying vec3 world;
void main(){
  float s=roll.x;  // outward from the steel edge
  float k=roll.y;  // how hard the snow is being moved here
  vec2 p=world.xz*vec2(1.9,1.3)+world.y*.5+roll.z*.07;
  vec3 a=texture2D(grain,p).rgb;
  vec3 b=texture2D(grain,2.81*p+a.gb*.137).rgb;
  float lump=dot(a,vec3(.32,.28,.11))+.19*b.r+.10*b.g;
  float breakup=(lump-.5)*1.98+(b.b-.5)*.53+(a.b-.5)*.3;
  float softEdge=smoothstep(.0,.19,s)*(1.-smoothstep(.39,1.,s-.21*breakup))*(1.-smoothstep(.7,1.,s));
  float sheet=clamp(k+breakup*1.13+.03,0.,1.);
  float scatter=smoothstep(.12,.65,lump+breakup-s*.171);
  float opacity=sheet*softEdge*(.08+.5*scatter)*smoothstep(.0,.17,k);
  if(opacity<.007)discard;
  float key=.3+.84*roll.w+.78*breakup;
  vec3 snow=mix(vec3(.4,.55,.76),vec3(1.2,1.22,1.25),smoothstep(-.21,.99,key));
  snow+=vec3(.28,.26,.21)*light.y*roll.w;
  snow*=tint*mix(vec3(1.),vec3(.50,.64,.84),light.x);
  gl_FragColor=vec4(snow,opacity);
  #include <colorspace_fragment>
}`

export class SnowCurl{
  // `lighting` is the uniforms of the cloud, so the lip is lit as it is.
  constructor(root,lighting){
    const g=new T.BufferGeometry()
    const n=4*(steps+1)*rows
    const buffer=this.buffer=new T.InterleavedBuffer(new Float32Array(n*stride),stride)
    buffer.setUsage(T.DynamicDrawUsage)
    g.setAttribute('position',new T.InterleavedBufferAttribute(buffer,3,0))
    g.setAttribute('crest',new T.InterleavedBufferAttribute(buffer,4,3))
    g.setAttribute('shade',new T.InterleavedBufferAttribute(buffer,1,7))
    const indices=[]
    for(let i=0;i<4;i++)for(let j=0;j<steps;j++)for(let row=0;row<rows-1;row++){
      const a=(i*(steps+1)+j)*rows+row
      indices.push(a,a+1,a+rows,a+rows,a+1,a+rows+1)
    }
    g.setIndex(indices)
    const material=new T.ShaderMaterial({uniforms:lighting,vertexShader,fragmentShader,
      depthWrite:false,transparent:true,side:T.DoubleSide})
    material.forceSinglePass=true
    const mesh=this.mesh=new T.Mesh(g,material)
    mesh.frustumCulled=false
    mesh.renderOrder=9
    mesh.visible=false
    root.add(mesh)
    this.point={x:0,z:0}
    this.load={}
    this.strips=0
  }
  // `flow` knows where the rider is this frame, how loose the snow is and
  // where the ground lies.
  draw(flow,high=true){
    this.mesh.visible=false
    this.strips=0
    const r=flow.current
    if(!high||!flow.valid||!r.contact||r.speed<.65)return
    const a=loading(r,this.load)
    const depth=a.loose
    const speed=smooth(.65,10.5,r.speed)
    // Hardly anything curls off ice; on a firm piste a low lip; in deep
    // snow a wave to the ankle.
    const energy=speed*(.09+.62*depth+.18*a.cut+.28*a.slide+.21*clamp(r.land))*(1-.75*a.ice)
    if(energy<.04)return
    const board=r.board,reverse=r.switch?-1:1,inner=-2*gearOf(board).waist
    const axis=r.yaw+r.skid,ca=cos(axis),sa=sin(axis)
    const cover=flow.cover||0,data=this.buffer.array,p=this.point
    let k=0,strips=0
    for(let rail=0;rail<4;rail++){
      // Both rails of the left ski, then of the right. A board has the two.
      if(board&&rail%3)continue
      const side=rail<2?-1:1,outer=board||rail%3===0,face=outer?side:-side
      const power0=energy*(1+.51*face*a.dominant)*(outer?1:.48)
      if(power0<.031)continue
      const nx=face*ca,nz=face*sa
      const first=k
      for(let j=0;j<=steps;j++){
        const u=j/steps
        edgeOrigin(r,side,reverse*(2*u-1),p,outer?0:inner)
        const base=flow.surface(p.x,-p.z)
        if(!Number.isFinite(base)){k=first;break}
        // The cut opens at the shovel, fills underfoot and lets go aft.
        const power=power0*smooth(.016,.18,u)*(1-smooth(.77,1,u))
        const phase=p.x*8.68+p.z*11.47+flow.clock*5.6
        const surge=.88+.21*sin(phase)+.109*cos(phase*1.86)+.09*sin(p.x*37.6-p.z*42.1)
        const lift=(.048+.068*depth+.056*a.slide)*power*surge
        const span=(.037+.14*power)*(.83+.48*u)*surge
        for(let row=0;row<rows;row++){
          const s=row/(rows-1)
          const h=sin(s*PI)*(.81+.19*cos(8*s+phase))
          const reach=span*(s+.22*h)-.016
          const x=p.x+reach*nx,z=p.z+reach*nz
          data[k++]=x
          data[k++]=(row?flow.surface(x,-z):base)+lift*h-.011+.024*h
          data[k++]=z
          data[k++]=s
          data[k++]=min(1.25,power)
          data[k++]=flow.clock
          data[k++]=clamp(.17+.71*h+.14*nx)
          data[k++]=cover
        }
      }
      if(k>first)strips++
    }
    if(!strips)return
    this.strips=strips
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0,k)
    this.buffer.needsUpdate=true
    this.mesh.geometry.setDrawRange(0,strips*steps*(rows-1)*6)
    this.mesh.visible=true
  }
}
