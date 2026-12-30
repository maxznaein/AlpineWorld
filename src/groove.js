// What an edge leaves in the snow: a cut, steep on the side the edge bites,
// a floor that climbs away from it, and crumbs thrown up along both lips.
// It is drawn as what that relief does to the light on the snow already
// there: the picture under it is made darker or brighter, never painted
// over. So a track has the colour, the grain and the shadows of its piste.
//
// Each corner of the ribbon brings
//   cut  metres across from the middle of the cut, half its width, how deep
//        it is, metres along the track
//   way  the side it is deepest on (-1..1, right +), how loose the snow is,
//        how much sun reaches it, how wide the lips are
//   lie  yaw, pitch and bank of the snow it is in, along the way of travel
import * as T from 'three'
import {lightSets,sunShade} from './alpine.js'

const vertexShader=`
attribute vec4 cut,way;
attribute vec3 lie;
uniform vec3 toSun;
varying vec4 vCut,vWay;
varying vec3 vEye,vSun;
#include <shadowmap_pars_vertex>
void main(){
  vCut=cut;vWay=way;
  vec3 s=sin(lie),c=cos(lie);
  // Across, up and along the track, the way three.js turns the rider's figure.
  vec3 across=vec3(c.z*c.x-s.z*s.y*s.x,s.z*c.y,c.z*s.x+s.z*s.y*c.x);
  vec3 along=vec3(c.y*s.x,s.y,-c.y*c.x),up=cross(across,along);
  mat3 frame=mat3(across,up,along);
  vec4 world=modelMatrix*vec4(position,1.);
  vEye=(cameraPosition-world.xyz)*frame;
  vSun=toSun*frame;
  #if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
    vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*(world+vec4(0.,.02,0.,0.));
  #endif
  gl_Position=projectionMatrix*viewMatrix*world;
}`
const fragmentShader=`
uniform sampler2D grain;
uniform vec3 direct,sky;
uniform float hard,haze;
varying vec4 vCut,vWay;
varying vec3 vEye,vSun;
#include <common>
#include <packing>
#include <shadowmap_pars_fragment>
float lipL,lipR;
// Height of the snow at x metres across. The sharpest thing in it is never finer than a pixel.
float relief(float x,float px){
  float w=vCut.y,deep=vCut.z,side=vWay.x,m=vWay.w;
  // A ski run flat presses rounded sides; only a set edge cuts a wall.
  float steep=mix(1.,.18,abs(side))*deep+px,gentle=1.1*deep+px;
  float left=mix(gentle,steep,.5-.5*side),right=mix(gentle,steep,.5+.5*side);
  float in_=smoothstep(-w-left,-w+left*.6,x)*(1.-smoothstep(w-right*.6,w+right,x));
  float climb=.5+.5*side*clamp(x/w,-1.,1.);
  float floor_=-deep*mix(1.,.22+.78*climb,abs(side));
  float a=(x+w+.42*m)/(.30*m+px),b=(x-w-.42*m)/(.30*m+px);
  return in_*floor_+(1.-in_)*(lipL*exp(-a*a)+lipR*exp(-b*b));
}
void main(){
  float x=vCut.x,w=vCut.y,deep=vCut.z,s=vCut.w,side=vWay.x,loose=vWay.y,m=vWay.w;
  vec3 eye=normalize(vEye),sun=normalize(vSun);
  float px=max(.0015,.5*fwidth(x));
  // Near the eye the crumbs are lumps; further off only their mean is left.
  float near=1.-smoothstep(.004,.022,px);
  vec3 coarse=texture2D(grain,vec2(x*.9+.31,s*.9)).rgb;
  float broken=mix(.35,1.,smoothstep(.30,.62,coarse.r));
  // The outside of the turn gets what the edge ploughs out of the inside.
  // A ski's width of base run flat throws next to nothing up: no two ruled rails of crumbs.
  float flat_=(1.-smoothstep(.1,.6,abs(side)))*(1.-smoothstep(.09,.25,w));
  float thrown=(deep*(.30+.55*loose)+.055*smoothstep(.06,.55,w)*(.35+.65*loose))*(1.-.8*flat_);
  lipL=thrown*mix(.45,1.5,.5-.5*side)*broken*step(.001,m);
  lipR=thrown*mix(.45,1.5,.5+.5*side)*broken*step(.001,m);
  #ifdef FINE
    // Look down into the cut: the far wall shows, the near one hides.
    float slant=eye.x/max(.24,eye.y),sunk=0.;
    for(int i=0;i<3;i++)sunk=mix(sunk,clamp(-relief(x-sunk*slant,px),-.05,.09),.7);
    x-=sunk*slant;
    // A wall seen almost edge on is squeezed into a pixel or two: blur it as much, or it glitters.
    px=clamp(.75*fwidth(x),px,.04);
  #endif
  float e=max(.003,px);
  float h=relief(x,px),slope=(relief(x+e,px)-relief(x-e,px))/(2.*e)*(1.-.6*flat_);
  float lx=sun.x,ly=max(.06,sun.y);
  // Crumbs on the lips and scrapes along the floor, as slopes toward the sun.
  float inside=1.-smoothstep(w-.004-px,w+.004+px,abs(x)),onLip=(1.-inside)*exp(-pow((abs(x)-w-.42*m)/(.5*m+.001),2.))*(1.-.85*flat_);
  vec2 to=sun.xz*.006,p=vec2(x,s);
  float rough=0.;
  if(near>.01){
    vec2 lump=vec2(2.3,2.3),scrape=vec2(5.3,.11);
    float a=texture2D(grain,p*lump).g,b=texture2D(grain,(p+to)*lump).g;
    rough=(b-a)*onLip*(4.+6.*loose);
    #ifdef FINE
      float c=texture2D(grain,p*scrape).b,d=texture2D(grain,(p+to)*scrape).b;
      rough+=(d-c)*inside*1.1*smoothstep(.03,.12,w);
      float k=texture2D(grain,p*7.1).r,l=texture2D(grain,(p+to*.4)*7.1).r;
      rough+=(l-k)*onLip*(1.5+3.*loose);
    #endif
    rough*=near;
  }
  float face=clamp((ly-slope*lx-rough)/sqrt(1.+slope*slope),0.,1.);
  // The lip on the sun's side throws its shadow into the cut, the other one over the snow beyond.
  float toward=sign(lx),climbs=ly/max(.05,abs(lx)),crest=w+.42*m,q=x*toward;
  // It comes along the sun's way, from the stretch of lip the light had to cross, and softens as it goes.
  float gap=max(0.,crest-q),soft=.004+px+.03*gap;
  // Large lumps stand out of the small ones there: no two of its teeth are alike.
  float from=s+clamp(gap*sun.z/max(.12,abs(lx)),-.6,.6),teeth=mix(texture2D(grain,vec2(.31+toward*w+x*.7,from*1.9),.5).r,texture2D(grain,vec2(.7+toward*w,from*.17)).g,.6);
  float over=mix(.8,1.04,smoothstep(.3,.66,teeth))/broken;
  float sunward=(lx>0.?lipR:lipL)*over,lee=(lx>0.?lipL:lipR)*over;
  float shade=smoothstep(-soft,soft,sunward-h-(crest-q)*climbs)*step(q,crest);
  shade=max(shade,smoothstep(-soft,soft,lee-h-(-crest-q)*climbs)*step(q,-crest));
  shade*=hard*(1.-.6*flat_);
  // Down in the cut the snow sees less sky, and gets some of the light the other wall throws back.
  float open=1.-.34*clamp(-h/(w+.7*deep),0.,1.)*(1.-.4*smoothstep(.05,.3,w));
  float lit=vWay.z;
  #if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
    // Where something else keeps the sun out already, only the sky shapes it.
    DirectionalLightShadow d=directionalLightShadows[0];
    lit*=getShadow(directionalShadowMap[0],d.shadowMapSize,d.shadowIntensity,d.shadowBias,d.shadowRadius,vDirectionalShadowCoord[0]);
  #endif
  vec3 sunny=direct*lit,was=sky+sunny*ly,now=sky*open+sunny*face*(1.-shade);
  now+=.1*sunny*ly*(shade+(1.-open));
  vec3 k=now/was;
  // A wall that faces the light shines, but not like paint: at night nothing else would hold it back.
  k-=.55*max(vec3(0.),k-1.);
  // Between its edges a base presses the crumbs flat and polishes them: a band the width of the ski, not two rails.
  k*=1.-inside*smoothstep(.02,.045,w)*(.02+.15*smoothstep(.3,.7,coarse.r)+.12*(coarse.g-.5))*(.55+.45*smoothstep(.0,.05,w-abs(x)))*vec3(1.25,.85,.5);
  // Shade on this snow leans to violet, as every other shadow on it does.
  k*=mix(vec3(1.),vec3(1.,.88,1.),clamp(1.-k.g,0.,1.));
  // The canvas holds display values: a share of the light there is its root here.
  k=pow(max(k,.02),vec3(.4545));
  float edge=1.-smoothstep(w+m+.02,w+m+.075,abs(vCut.x));
  float seen=edge*exp(-haze*haze*dot(vEye,vEye)*2.);
  // Only what changes the snow counts as groove (see the stencil below).
  if(seen<.02||vCut.z<.001||(abs(vCut.x)>w&&abs(k.g-1.)*seen<.02))discard;
  gl_FragColor=vec4(.5*mix(vec3(1.),k,seen),1.);
}`

// `light` points at the sun, `noise` is the grain of the snow. FINE (Ultra) looks down into the cut and has finer crumbs.
export function grooveMaterial(c,{light,noise=null}={}){
  const set=c.m.light||lightSets[c.m.weather],colour=(hex,k)=>new T.Color(hex).multiplyScalar(k),low=sunShade(c).low
  // A low sun weighs more on the piste than its light says (alpine.js), so its shade is deeper here as well.
  const direct=colour(set[5],set[11]).multiply(new T.Color(1+.6*low,1+.72*low,1+.48*low))
  return new T.ShaderMaterial({
    lights:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.lights),grain:{value:noise},toSun:{value:(light?light.clone():new T.Vector3(.6,.5,-.6)).normalize()},
      direct:{value:direct},sky:{value:colour(set[3],set[10])},hard:{value:c.m.weather===3?.4:.92},haze:{value:set[6]}},
    vertexShader,fragmentShader,transparent:true,depthWrite:false,side:T.DoubleSide,
    // A new cut takes the place of the older one it crosses: the first to reach a pixel is the only one.
    stencilWrite:true,stencilRef:1,stencilFunc:T.NotEqualStencilFunc,stencilZPass:T.ReplaceStencilOp,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4,
    // Twice the product of the two: a half leaves the picture as it is.
    blending:T.CustomBlending,blendSrc:T.DstColorFactor,blendDst:T.SrcColorFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor
  })
}
