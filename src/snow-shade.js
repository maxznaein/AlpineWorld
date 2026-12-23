// Project powder onto a small, world-aligned patch of the existing piste.
// Each tuft receives a broad contact shadow and a displaced sun shadow.
// There is no geometry to cut through a roller, and no second scene pass.
import * as T from 'three'

const resolution=160
const metres=8.8
const scale=resolution/metres
const {min,max,floor,ceil}=Math

export class PowderShade{
  constructor(sun,grade){
    this.data=new Uint8Array(resolution*resolution*4)
    this.texture=new T.DataTexture(this.data,resolution,resolution,T.RGBAFormat)
    this.texture.magFilter=this.texture.minFilter=T.LinearFilter
    this.texture.needsUpdate=true
    this.uv=new T.Vector4(0,0,1/metres,0)
    const rise=max(.34,sun.y-grade*sun.z)
    this.dx=-sun.x/rise
    this.dd=sun.z/rise
    this.active=false
  }
  clear(){
    this.active=false
    this.uv.w=0
  }
  begin(r){
    this.clear()
    this.data.fill(0)
    // Quantise the grid origin so the filter footprint never swims.
    this.x=floor(r.x*scale)-resolution/2
    this.d=floor((r.d-1.8)*scale)-resolution/2
    this.uv.set(-this.x/resolution,-this.d/resolution,1/metres,0)
  }
  cast(p,width,opacity){
    if(opacity<.016)return
    const h=max(.01,p.y-p.ground)
    const radius=.083+width*.59
    this.splat(p.x,-p.z,radius+h*.33,opacity*127/(1+4*h),0)
    this.splat(p.x+h*this.dx,-p.z+h*this.dd,radius+.18*h,opacity*151/(1+.71*h),1)
  }
  splat(x,d,radius,value,channel){
    const u=x*scale-this.x-.5,v=d*scale-this.d-.5,r=radius*scale
    if(u+r<0||v+r<0||u-r>=resolution||v-r>=resolution)return
    const right=min(resolution-1,floor(u+r)),bottom=min(resolution-1,floor(v+r))
    const left=max(0,ceil(u-r)),top=max(0,ceil(v-r))
    const inv=1/(r*r),a=this.data
    this.active=true
    for(let j=top;j<=bottom;j++){
      const t=1-(v-j)*(v-j)*inv
      for(let i=left;i<=right;i++){
        const w=t-(u-i)*(u-i)*inv
        if(w<=0)continue
        const k=(j*resolution+i)*4+channel
        a[k]+=min(255-a[k],value*w*w*(1-a[k]/255)+.5)
      }
    }
  }
  finish(){
    if(this.active){
      this.texture.needsUpdate=true
      this.uv.w=1
    }
  }
  dispose(){this.texture.dispose()}
}

export const powderShadeShader=`
uniform vec4 powderRect;
uniform sampler2D powderShadow;
vec4 sprayShade(vec2 at){
  vec2 uv=at*powderRect.z+powderRect.xy;
  float r=max(abs(uv.x-.5),abs(uv.y-.5));
  if(powderRect.w<.5||r>.497)return vec4(0.);
  return texture2D(powderShadow,uv)*(1.-smoothstep(.4,.497,r));
}
float pressedHeight(vec4 sampleValue){
  return dot(sampleValue.ba,vec2(.122,-.026));
}
vec2 driftGradient(vec2 at){
  const float metre=${metres/resolution};
  vec2 dx=vec2(metre,0.);
  float x=pressedHeight(sprayShade(at+dx))-pressedHeight(sprayShade(at-dx));
  float d=pressedHeight(sprayShade(at-dx.yx))-pressedHeight(sprayShade(at+dx.yx));
  return vec2(x,d)*(.5/metre);
}`

// Reuse the surface samples that the snow shader already read. Bank exposure
// follows the *interpolated* slope, rather than the hard edge of each triangle.
// We only replace a rock mix, not the snow it blends into, and leave the outer
// near-peak geology on its own program.
export const bankRockShader=`
  if(border<39.){
    float normalSlope=1.-abs((vec4(normalize(vNormal),0.)*viewMatrix).y);
    float ribs=dot(vCoord.xz,vec2(.053+.105*bedJoints.x,-.11-.26*bedJoints.y))
      -(.46+.81*bedJoints.w)*vCoord.y
      +detail.g*2.7+macrograin.b*3.;
    float bedding=.5+.5*sin(ribs);
    float breakUp=.14*(detail.r-.5)+.096*(hollows.b-.5)+.043*(surface.g-.5);
    float exposure=normalSlope+breakUp+.091*(bedding-.5);
    float bankBlend=smoothstep(3.0,8.4,border)*(1.-towLane)
      *(1.-smoothstep(26.,39.,border));
    float stoneMix=smoothstep(.205-bankAA,.365+bankAA,exposure);
    float exposedCore=smoothstep(.30,.44,exposure+.10*(detail.g-.5));
    float powderTuck=smoothstep(.32,.72,.48*hollows.r+.33*surface.b+.19*(1.-bedding));
    float seam=1.-smoothstep(.03,.20+bankAA,abs(bedding-.17));
    vec3 weathered=mix(bedDark*.71,bedLight*.77,smoothstep(.28,.76,.55*detail.g+.34*macrograin.r+.11*bedding))
      *(.80+.27*surface.r-.29*seam);
    float apron=stoneMix*mix(.78+.13*bedding,.98,exposedCore)
      *(1.-.62*powderTuck*(1.-.74*exposedCore));
    // Feather the apron, but keep texture in its interior: staggered joints
    // and a lighter broken lip cross the weathered stone, not the same bands
    // over and over. Nothing extra is read for snow or low-style settings.
    if(apron>.18&&bankBlend>.06){
      float cutU=dot(vCoord.xz,vec2(.22+.44*bedJoints.x,.14+.32*bedJoints.y))*bedJoints.z;
      float cutV=vCoord.y+(.12+.22*bedJoints.x)*vCoord.x-(.08+.20*bedJoints.y)*vCoord.z;
      vec3 face=texture2D(snowNoise,vec2(cutU*.24-.063*cutV,cutV*.145+cutU*.058)).rgb;
      vec3 chip=texture2D(snowNoise,vec2(cutU*.51+.1*cutV,cutV*.48-cutU*.097)).rgb;
      float jointField=face.r+.18*(chip.g-.5)+.20*(detail.g-.5);
      float joint=(1.-smoothstep(.017,.098+bankAA,abs(jointField-.43)))*smoothstep(.32,.61,face.g);
      float lip=(1.-smoothstep(.028,.11+bankAA,abs(jointField-.55)))*smoothstep(.35,.63,face.b);
      float flaked=smoothstep(.36,.62,.58*face.b+.30*chip.r+.12*detail.b);
      float sheltered=smoothstep(.36,.59,.58*face.g+.42*chip.b);
      float exposed=smoothstep(.18,.59,apron)*smoothstep(.06,.31,bankBlend);
      float stone=clamp(apron+.29*flaked+.24*joint-.11*sheltered,0.,.98);
      weathered*=mix(1.,(.55+.49*flaked+.20*lip)*(1.-.59*joint)*(1.-.26*sheltered),exposed);
      apron=mix(apron,stone,exposed);
    }
    rockMask=mix(rockMask,apron,bankBlend);
    rock=mix(rock,weathered,bankBlend);
  }`
