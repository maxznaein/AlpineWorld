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
