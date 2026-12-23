import * as T from 'three'
import {hairGeometry,hairMaterial} from './real-hair.js'
import {Springs,OPEN,WIDE,SMILE,PUCKER,UP,INNER,KNIT,CHEEK,SHUT,LOWER,LX,LY,AGAPE} from './story-acting.js'

// The people of the story on High and Ultra. Everybody shares one mesh, made by art/heads from CC0 shapes: heads.bin holds its few
// thousand points for each person, the table that refines them, and the face movements. Here they become geometry and materials.
const {min,max,abs}=Math,clamp=(v,a=0,b=1)=>min(b,max(a,v))
const asset=name=>window.ALPINE_ASSETS?.[name]||'./assets/'+name
export function unpack(buffer){
  const n=new DataView(buffer).getUint32(0,true),h=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,n))),kind={i2:Int16Array,u2:Uint16Array,u1:Uint8Array,i1:Int8Array}
  for(const [k,t,shape,at] of h.arrays)h[k]=new kind[t](buffer,4+n+at,shape.reduce((a,b)=>a*b))
  h.points=h.count.length;h.coarse=h.mean.length/3
  return h
}
// Coarse points into fine ones, turned round: the figures of the game look along -z.
export function refine(h,at){
  const {count,cols,weights,points}=h,out=new Float32Array(points*3),k=h.unit/8192;let j=0
  for(let i=0;i<points;i++){
    let x=0,y=0,z=0
    for(let n=count[i];n--;j++){const c=cols[j]*3,w=weights[j];x+=at[c]*w;y+=at[c+1]*w;z+=at[c+2]*w}
    out[3*i]=-x*k;out[3*i+1]=y*k;out[3*i+2]=-z*k
  }
  return out
}
function normals(h,p){
  const {index,twin,skin}=h,n=new Float32Array(p.length)
  for(let i=0;i<index.length;i+=3){
    const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3,ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2]
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx
    n[a]+=x;n[a+1]+=y;n[a+2]+=z;n[b]+=x;n[b+1]+=y;n[b+2]+=z;n[c]+=x;n[c+1]+=y;n[c+2]+=z
  }
  // The two sides of a cut in the picture are one point of the skin.
  twin.forEach((s,i)=>{for(let k=0;k<3;k++)n[3*s+k]=n[3*(skin+i)+k]+=n[3*s+k]})
  for(let i=0;i<n.length;i+=3){const l=Math.hypot(n[i],n[i+1],n[i+2])||1;n[i]/=l;n[i+1]/=l;n[i+2]/=l}
  return n
}
// How every movement shifts and turns every point, as one stack of small pictures: two layers a movement.
const ACROSS=256
function movesTexture(h){
  const rows=Math.ceil(h.points/ACROSS),layer=ACROSS*rows*4,n=h.moves.length/h.mean.length,data=new Int16Array(layer*n*2),p0=refine(h,h.mean),n0=normals(h,p0)
  for(let m=0;m<n;m++){
    const p=refine(h,h.mean.map((v,i)=>v+h.moves[m*h.mean.length+i])),q=normals(h,p)
    for(let i=0;i<h.points;i++)for(let k=0;k<3;k++){data[2*m*layer+4*i+k]=(p[3*i+k]-p0[3*i+k])/h.unit;data[(2*m+1)*layer+4*i+k]=(q[3*i+k]-n0[3*i+k])*1e4}
  }
  const t=new T.DataArrayTexture(data,ACROSS,rows,n*2);t.format=T.RGBAIntegerFormat;t.type=T.ShortType;t.internalFormat='RGBA16I';t.needsUpdate=true
  return t
}
let pack=null,waiting=null,retryAt=0
export const headsReady=()=>!!pack
export function loadHeads(){
  // Some local editions omit the optional face pack. Do not fetch its pictures
  // or repeat a definitive miss whenever Ultra reloads a mountain.
  if(performance.now()<retryAt)return
  return waiting??=fetch(asset('heads.bin')).then(async r=>{
    if(r.status===404||r.status===410)return
    if(!r.ok)throw Error('Head pack unavailable')
    const [bytes]=await Promise.all([
      new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(),
      ...['eye.webp','lash.webp','strands.webp','relief.webp',...skins.flatMap(k=>[`head-${k}.webp`,`lines-${k}.webp`])].map(k=>picture(k).loaded)])
    const h=unpack(bytes);h.move=movesTexture(h);pack=h
  }).catch(()=>{waiting=null;retryAt=performance.now()+30_000}) // transient failures can recover on subsequent loads
}
const pictures=new Map
function picture(name){
  let t=pictures.get(name)
  if(!t){
    const loaded=new Promise((ok,no)=>{t=new T.TextureLoader().load(asset(name),ok,undefined,no)})
    t.loaded=loaded.catch(e=>{if(pictures.get(name)===t)pictures.delete(name);t.dispose();throw e})
    t.anisotropy=8;t.userData.shared=true
    if(/^(head|eye)/.test(name))t.colorSpace=T.SRGBColorSpace
    pictures.set(name,t)
  }
  return t
}
const skins=['mum','dad','lena','hannes','ilaria','margit','davide','gerard','marta','pip','morag','kenji','dana','corinne','gamper','kid','boy','girl']
const M=15,[JAW,GRIN,PURSE,SPREAD,LIPUP,LIPDOWN,PRESS,FROWN,BROWIN,BROWUP,BROWKNIT,SQUINT,CLOSE,LOOKDOWN,LOOKUP]=[...Array(M).keys()]
// One person: their points between two shapes (children grow), and the eyes.
export function shapeOf(h,name,other=name,t=0){
  const a=h.names.indexOf(name),b=h.names.indexOf(other),n=h.mean.length,at=new Float32Array(n),e=new Float32Array(8)
  for(let i=0;i<n;i++)at[i]=h.mean[i]+h.shapes[a*n+i]*(1-t)+h.shapes[b*n+i]*t
  for(let i=0;i<8;i++)e[i]=(h.eyes[a*8+i]*(1-t)+h.eyes[b*8+i]*t)*h.unit
  return {at,eyes:[0,4].map(k=>new T.Vector4(-e[k],e[k+1],-e[k+2],e[k+3]))}
}
// The foot of the neck, and hair that lies on the shoulders, stay where the body is while the head turns.
const neck=`
uniform vec4 uNeck;
vec3 turned(vec3 v,vec4 q){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec4 neckTurn(float y){return normalize(mix(vec4(0.,0.,0.,1.),uNeck,1.-smoothstep(-.150,-.070,y)));}
`
const move=neck+`
uniform highp isampler2DArray uMoves;uniform float uMove[${M}];uniform vec4 uEye[2];uniform vec2 uGaze;
void act(int id,inout vec3 p,inout vec3 n){
  ivec2 at=ivec2(id%${ACROSS},id/${ACROSS});
  for(int i=0;i<${M};i++)if(uMove[i]!=0.){p+=uMove[i]*1e-5*vec3(texelFetch(uMoves,ivec3(at,2*i),0).xyz);n+=uMove[i]*1e-4*vec3(texelFetch(uMoves,ivec3(at,2*i+1),0).xyz);}
}
// The ball the lids slide on, with the bulge of the cornea where the eye looks.
vec3 look(int k){float y=uGaze.x*.42+(k==0?.022:-.022),x=uGaze.y*.38;return vec3(-sin(y)*cos(x),sin(x),-cos(y)*cos(x));}
float ballAt(vec3 d,int k){return uEye[k].w+.0011*smoothstep(.900,.985,dot(d,look(k)));}
void offBall(inout vec3 p,float gap){
  int k=p.x<0.?0:1;vec3 d=p-uEye[k].xyz;float l=length(d);
  if(l<uEye[k].w*1.35&&d.z<0.){d/=l;p=uEye[k].xyz+d*max(l,ballAt(d,k)+gap);}
}
`
const vertexHead=gap=>s=>s.replace('#include <common>','#include <common>\n'+move+'attribute vec4 zone;attribute float shade;varying vec4 vZone;varying vec3 vRest,vMiddle;varying float vShade;')
  .replace('#include <beginnormal_vertex>',`vec3 moved=position,objectNormal=normal;act(gl_VertexID,moved,objectNormal);objectNormal=normalize(objectNormal);${gap}
vZone=zone;vShade=shade;vRest=position;vec4 neck=neckTurn(position.y);objectNormal=turned(objectNormal,neck);vMiddle=normalMatrix*turned(position-vec3(0.,clamp(position.y,-.2,.04),.01),neck);`)
  .replace('#include <begin_vertex>','vec3 transformed=turned(moved,neck);')
// What every part of the head shares: soft light from above and below as a faint reflection, shut out where the skin folds.
const common=`
float occ;
vec3 skyIn(vec3 N,vec3 V){vec3 R=reflect(-V,N);
#if NUM_HEMI_LIGHTS>0
  return getHemisphereLightIrradiance(hemisphereLights[0],R)*RECIPROCAL_PI;
#else
  return vec3(.3);
#endif
}
`
// Light on skin: red goes further in than blue, so the shape is softest in red and the pores show in blue; two shines, one broad and one oily.
const skinLight=`
uniform sampler2D uLines,uStrands,uRelief;uniform float uPore;uniform vec3 uTone,uBrow;uniform vec4 uScalp;uniform float uBald,uMove[${M}];
vec3 softN,bigN;float thin,oil,dry,under;
void skinDirect(const in IncidentLight l,const in vec3 gp,const in vec3 N,const in vec3 V,const in vec3 cc,const in PhysicalMaterial m,inout ReflectedLight r){
  vec3 L=l.direction,wrap=vec3(.24,.11,.08);float s=dot(softN,L),d=dot(N,L);
  vec3 nl=vec3(mix(d,s,.85),mix(d,s,.5),mix(d,s,.3)),lit=max(vec3(0.),(nl+wrap)/((1.+wrap)*(1.+wrap)*.94));
  // Light that comes from behind the head only reaches round its outline, never the folds in front.
  lit*=mix(smoothstep(-.35,.1,dot(bigN,L)),1.,saturate(d*4.))*dry*under;
  r.directDiffuse+=lit*l.color*BRDF_Lambert(m.diffuseColor);
  r.directDiffuse+=thin*l.color*vec3(.55,.10,.045)*(.35*max(0.,-s)+.65*pow(max(0.,dot(-V,L)),4.))*RECIPROCAL_PI;
  float nd=saturate(d),nv=saturate(dot(N,V));vec3 H=normalize(L+V);float nh=saturate(dot(N,H)),vh=saturate(dot(V,H)),a=.36*.36,b=.62*.62;vec3 F=F_Schlick(vec3(.028),1.,vh);
  r.directSpecular+=l.color*min(vec3(.16),nd*F*oil*(.45*V_GGX_SmithCorrelated(a,nd,nv)*D_GGX(a,nh)+.55*V_GGX_SmithCorrelated(b,nd,nv)*D_GGX(b,nh)));
}
#undef RE_Direct
#define RE_Direct skinDirect
// Short hairs drawn on the skin, out of the same picture the locks have: how much of a point they cover, and how light they are.
vec2 stubble(vec2 p){vec2 at=vec2((fract(p.x)*.94+4.03)/16.,fract(p.y)),x=dFdx(p)*vec2(.94/16.,1.),y=dFdy(p)*vec2(.94/16.,1.);return vec2(textureGrad(uStrands,at,x,y).g,textureGrad(uStrands,at+vec2(.5,0.),x,y).g);}
float height(vec2 at){return texture2D(uLines,at).r*.00102+texture2D(uRelief,at).r*uPore;}
vec3 raised(vec3 P,vec3 N,float dx,float dy){vec3 X=dFdx(P),Y=dFdy(P),A=cross(Y,N),B=cross(N,X);float k=dot(X,A);return normalize(abs(k)*N-sign(k)*(dx*A+dy*B));}
`
const after='#include <lights_physical_pars_fragment>'
function skinMaterial(u,map){
  const m=new T.MeshStandardMaterial({map,roughness:.5,shadowSide:T.FrontSide})
  m.onBeforeCompile=q=>{
    Object.assign(q.uniforms,u);q.vertexShader=vertexHead('offBall(moved,.0005);')(q.vertexShader)
    q.fragmentShader=q.fragmentShader.replace(after,after+'\nvarying vec4 vZone;varying vec3 vRest,vMiddle;varying float vShade;\n'+common+skinLight)
      .replace('#include <map_fragment>',`
  float inMouth=step(vMapUv.x+vMapUv.y,1e-4),lining=step(.97,vMapUv.y)*step(vMapUv.x,.03),wet=max(inMouth,lining),
    gape=clamp((uMove[0]+uMove[4]+uMove[5])*3.5,0.,1.),deep=smoothstep(.040,.076,-vRest.z)*mix(.25,1.,gape);   // closed lips let no light in
  diffuseColor.rgb=mix(texture2D(map,vMapUv).rgb*uTone,mix(vec3(.24,.045,.04),vZone.rgb*mix(vec3(1.),vec3(.98,.84,.66)*mix(.62,1.,smoothstep(-.058,-.052,vRest.y))*smoothstep(-.036,-.012,-abs(vRest.x)),step(.5,vZone.w)),inMouth)*mix(.10,1.,deep*deep),wet);
  diffuseColor.rgb*=1.-min(.4,uPore*2600.)*max(0.,.47-texture2D(uRelief,vMapUv).r)*2.*vec3(.6,1.,1.1);
  diffuseColor.rgb=mix(diffuseColor.rgb,uBrow,(1.-texture2D(uLines,vMapUv).a)*(1.-wet));
  // The hair's own colour at its roots, so nothing shines through between the locks.
  float line=vZone.w-uBald*smoothstep(-.040,.040,-vRest.z)*(.28+.35*smoothstep(.005,.035,abs(vRest.x)));
  vec2 fur=mix(vec2(atan(vRest.x,vRest.z)*.085,vRest.y),vRest.xz,step(.080,vRest.y))*vec2(110.,62.),tuft=max(stubble(fur),stubble(fur+vec2(.5,.37)));
  float roots=smoothstep(.02,.5,smoothstep(-.05,.22,line)*1.6-(1.-tuft.x)*.5)*uScalp.a*(1.-wet);
  diffuseColor.rgb=mix(diffuseColor.rgb,uScalp.rgb*mix(.62,1.25,tuft.y),roots);`)
      .replace('#include <normal_fragment_maps>',`
  softN=normal;bigN=normalize(vMiddle);dry=1.-wet*(1.-deep*deep);under=mix(mix(.42,1.,vShade),.80,roots)*(1.-.55*smoothstep(.0,.25,line)*(1.-roots)*(1.-wet));occ=mix(mix(vZone.x*mix(1.,vShade,.6),.72,roots),mix(.2,1.,deep),wet);thin=vZone.y*(1.-wet);oil=mix(mix(.35,1.,smoothstep(-.120,-.075,vRest.y))*mix(.45,1.,smoothstep(.0,.03,-vRest.z)),1.6*gape,wet)*(1.-.9*roots)*mix(smoothstep(.15,.65,vZone.x*vShade),1.,wet);
  vec2 ex=dFdx(vMapUv),ey=dFdy(vMapUv);float h0=height(vMapUv);
  normal=normalize(mix(raised(-vViewPosition,normal,height(vMapUv+ex)-h0,height(vMapUv+ey)-h0),normal,wet));`)
      .replace('#include <aomap_fragment>',`
  reflectedLight.indirectDiffuse*=pow(vec3(occ),vec3(.85,.97,1.03));
  reflectedLight.indirectSpecular=skyIn(normal,geometryViewDir)*F_Schlick(vec3(.028),.55,max(.28,dot(normal,geometryViewDir)))*occ*.55*oil;`)
  }
  m.customProgramCacheKey=()=>'real-skin'
  return m
}
// An eye: a ball seen through the clear lens in front of it. The iris lies under the lens, so it shifts with the view.
function eyeGeometry(){
  const p=[],ix=[],A=40,R=16
  for(const side of [0,1])for(let i=0;i<=R;i++)for(let j=0;j<=A;j++){
    const t=1.45*(i/R)**.8,a=j/A*2*Math.PI,k=side*(R+1)*(A+1)+i*(A+1)+j
    p.push(Math.sin(t)*Math.cos(a)+4*side,Math.sin(t)*Math.sin(a),-Math.cos(t))
    if(i&&j)ix.push(k,k-1,k-A-1,k-1,k-A-2,k-A-1)
  }
  const g=new T.BufferGeometry().setIndex(ix).setAttribute('position',new T.Float32BufferAttribute(p,3)).setAttribute('normal',new T.Float32BufferAttribute(p,3))
  g.boundingSphere=new T.Sphere(new T.Vector3(0,0,-.06),.06)
  return g
}
function eyeMaterial(u){
  const m=new T.MeshStandardMaterial({roughness:.3})
  m.onBeforeCompile=q=>{
    Object.assign(q.uniforms,u)
    q.vertexShader=q.vertexShader.replace('#include <common>','#include <common>\n'+move+'varying vec3 vBall,vSee;varying mat3 vFrame;')
      .replace('#include <beginnormal_vertex>',`int side=position.x>2.?1:0;vec3 dir=position-vec3(4.*float(side),0.,0.),g=look(side),gx=normalize(vec3(-g.z,0.,g.x));mat3 turn=mat3(gx,cross(gx,g),-g);
vec3 out3=turn*dir;float far=ballAt(out3,side);vec3 objectNormal=out3;vBall=dir*far;vFrame=normalMatrix*turn;
vSee=((inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz-uEye[side].xyz-out3*far)*turn;`)
      .replace('#include <begin_vertex>','vec3 transformed=uEye[side].xyz+out3*far;')
    q.fragmentShader=q.fragmentShader.replace(after,after+`
varying vec3 vBall,vSee;varying mat3 vFrame;uniform sampler2D uEyeMap;uniform vec3 uIris,uRing;uniform float uPupil,uShut;uniform vec4 uEye[2];
`+common+`
vec3 axis,rim;float lens;
void eyeDirect(const in IncidentLight l,const in vec3 gp,const in vec3 N,const in vec3 V,const in vec3 cc,const in PhysicalMaterial m,inout ReflectedLight r){
  // The white is soft like skin; the lens gathers the light on the far side of the iris.
  float d=dot(N,l.direction),white=max(0.,(d+.35)/1.8),in2=max(0.,dot(axis,l.direction)*.75+.25)*(1.+.9*dot(rim,-l.direction));
  r.directDiffuse+=mix(white,in2,lens)*occ*l.color*BRDF_Lambert(m.diffuseColor);
  float nd=saturate(d);vec3 H=normalize(l.direction+V);r.directSpecular+=min(vec3(2.5),nd*l.color*F_Schlick(vec3(.03),1.,saturate(dot(V,H)))*V_GGX_SmithCorrelated(.03,nd,saturate(dot(N,V)))*D_GGX(.03,saturate(dot(N,H))));
}
#undef RE_Direct
#define RE_Direct eyeDirect
`).replace('#include <map_fragment>',`
  // Millimetres in the ball's own frame; w goes out toward what is looked at.
  vec3 at=vec3(vBall.xy,-vBall.z)*1000.,see=normalize(vec3(vSee.xy,-vSee.z));float R=uEye[0].w*1000.,off=length(at.xy);lens=1.-smoothstep(5.35,6.15,off);
  vec3 hill=normalize(at-vec3(0.,0.,R-7.5)),into=refract(-see,hill,1./1.336);
  vec2 hit=at.xy+into.xy*max(0.,at.z-R+1.8)/max(.2,-into.z);float r=length(hit),way=R*acos(clamp(at.z/length(at),-1.,1.));
  float rr=r<uPupil?r/uPupil*1.65:1.65+min(1.,(r-uPupil)/(5.9-uPupil))*4.2;
  vec3 iris=texture2D(uEyeMap,.5+.5*hit/max(r,.01)*rr/9.6).rgb,ball=texture2D(uEyeMap,.5+.5*at.xy/max(off,.01)*(way<6.2?way:6.2+(way-6.2)*.45)/9.6).rgb;
  iris=mix(uIris,uRing,smoothstep(2.3,4.3,rr+.5*(iris.g-.2)))*(.08+iris.g*3.7)*(1.-.62*smoothstep(4.5,5.9,rr))*smoothstep(uPupil-.15,uPupil+.25,r);
  ball=.86*pow(ball,vec3(.8,.86,.9))*mix(vec3(1.),vec3(.93,.70,.64),smoothstep(6.5,13.,way));
  diffuseColor.rgb=mix(ball,iris,lens);`)
      .replace('#include <normal_fragment_maps>',`
  axis=normalize(vFrame*vec3(0.,0.,-1.));rim=vFrame*vec3(hit/5.9,0.);
  vec3 nb=mix(at/R,hill,1.-smoothstep(5.4,6.6,off));normal=normalize(vFrame*vec3(nb.xy,-nb.z));occ=1.-.6*smoothstep(-2.,6.,vBall.y*1000.+uShut*5.);`)
      .replace('#include <aomap_fragment>',`
  // A tear film shows the sky, the ground and something bright over there: without it an eye looks dead.
  float nv=saturate(dot(normal,geometryViewDir)),F=.025+.975*pow(1.-nv,5.);vec3 R2=reflect(-geometryViewDir,normal);
  reflectedLight.indirectDiffuse*=occ;
  reflectedLight.indirectSpecular=skyIn(normal,geometryViewDir)*F*occ*(1.+11.*smoothstep(.962,.982,dot(R2,normalize(vec3(-.40,.50,.77))))*step(off,7.5));`)
  }
  m.customProgramCacheKey=()=>'real-eye'
  return m
}
// Lashes, and the shadow the lids throw on the ball, blended over everything behind them.
function lashMaterial(u){
  const m=new T.MeshBasicMaterial({color:'#000',transparent:true,depthWrite:false,side:T.DoubleSide})
  m.onBeforeCompile=q=>{
    Object.assign(q.uniforms,u)
    q.vertexShader=q.vertexShader.replace('#include <common>','#include <common>\n'+move+'attribute vec4 zone;varying vec4 vZone;varying vec2 vAt;')
      .replace('#include <begin_vertex>',`vec3 transformed=position,n0=normal;act(gl_VertexID,transformed,n0);vZone=zone;vAt=uv;
if(zone.w>.5)transformed.y-=zone.y;offBall(transformed,zone.w>.5?.00022:.0009);transformed=turned(transformed,neckTurn(position.y));`)
    q.fragmentShader=q.fragmentShader.replace('#include <common>','#include <common>\nvarying vec4 vZone;varying vec2 vAt;uniform sampler2D uLashMap;uniform vec4 uLash;')
      .replace('#include <map_fragment>',`
  if(vZone.w>.5)diffuseColor=vec4(.030,.012,.009,vZone.z);
  else diffuseColor=vec4(uLash.rgb,min(1.,texture2D(uLashMap,vec2(vAt.x,1.-(vAt.y+uLash.w)*.5)).g*1.25));`)
  }
  m.customProgramCacheKey=()=>'real-lash'
  return m
}
export class RealFace extends Springs{
  constructor(mesh,u){super();this.mesh=mesh;this.u=u}
  // The mood and the sound, as the movements this head knows.
  show(){
    const x=this.x,w=this.u.uMove.value,shut=clamp(x[SHUT]),glad=max(0,x[SMILE]),open=max(0,x[OPEN]),down=max(0,-x[LY])
    w[JAW]=.46*open+.16*x[AGAPE];w[GRIN]=.10+.58*glad;w[FROWN]=.8*max(0,-x[SMILE]);w[PURSE]=.85*max(0,x[PUCKER]);w[SPREAD]=.45*max(0,x[WIDE])
    w[LIPUP]=.36*open+.12*max(0,x[WIDE])*open;w[LIPDOWN]=.12*open;w[PRESS]=.35*max(0,-x[WIDE])
    w[BROWIN]=.16+.8*x[INNER];w[BROWUP]=.10+.75*x[UP];w[BROWKNIT]=.8*x[KNIT];w[SQUINT]=.35*x[CHEEK]+.35*x[LOWER]*(1-shut)
    w[CLOSE]=shut;w[LOOKDOWN]=.75*down*(1-shut);w[LOOKUP]=(.46+.35*max(0,x[LY])+.25*x[AGAPE])*(1-shut)
    this.u.uShut.value=max(shut,down)
    this.u.uGaze.value.set(x[LX],x[LY])
  }
}
// A hairdo made for a grown head, on a child's: how the hairy part of the skull shrinks and shifts along each way,
// and then, in 16 x 9 directions round it, how much further out this skull still is.
export function fitted(h,from,to){
  const m=new T.Matrix4,e=m.elements
  for(let k=0;k<3;k++){
    let n=0,a=0,b=0,aa=0,ab=0;for(let i=0;i<h.skin;i++)if(h.zone[4*i+3]>500){const x=from[3*i+k],y=to[3*i+k];n++;a+=x;b+=y;aa+=x*x;ab+=x*y}
    const s=(ab-a*b/n)/(aa-a*a/n);e[5*k]=s;e[12+k]=(b-s*a)/n
  }
  const out=new Float32Array(144),n=new Float32Array(144),p=new T.Vector3,at=p=>{const l=Math.hypot(p.x,p.y-.03,p.z);return {l,u:(Math.atan2(p.x,p.z)/Math.PI/2+.5)*16,v:Math.acos(clamp((p.y-.03)/(l||1),-1,1))/Math.PI*8}}
  for(let i=0;i<h.skin;i++)if(to[3*i+1]>-.02){
    const a=at(p.fromArray(from,3*i).applyMatrix4(m)),b=at(p.fromArray(to,3*i)),k=Math.round(a.v)*16+Math.round(a.u)%16
    out[k]+=b.l-a.l;n[k]++
  }
  return p=>{
    p.applyMatrix4(m);const {l,u,v}=at(p),i=u|0,j=min(7,v|0),d=(a,b)=>{const k=b*16+(a&15);return n[k]?out[k]/n[k]:0},x=u-i,y=v-j
    const far=(d(i,j)*(1-x)+d(i+1,j)*x)*(1-y)+(d(i,j+1)*(1-x)+d(i+1,j+1)*x)*y
    p.y-=.03;p.multiplyScalar(1+far/(l||1));p.y+=.03
  }
}
// Iris inside and outside, and the lashes' colour with which set of them (0 full, 1 sparse).
const iris={brown:['#6b3d1c','#4a2a14'],dark:['#3d2212','#2a170d'],hazel:['#84603a','#5c5c42'],green:['#8a8054','#666a4c'],blue:['#9a9890','#6c7473'],grey:['#8f887c','#686862']}
const people={mum:['hazel',0],dad:['blue',1],lena:['blue',0,'#2a1a10'],hannes:['grey',1],ilaria:['dark',0],margit:['blue',1],davide:['dark',1],gerard:['green',1],marta:['dark',0],pip:['green',1,'#5a3018'],morag:['grey',0,'#3a2012'],kenji:['dark',1],dana:['brown',0],corinne:['brown',0],
  gamper:['blue',1],boy:['brown',1],girl:['green',0]}
const pores={hannes:1.5,gerard:1.4,dad:1.2,davide:1.3,margit:1.1,kid:.25,gamper:.7,corinne:.6}
const bald={dad:.35,hannes:.95,gerard:.45,davide:.1,margit:.05}   // as in art/heads/hair.py
export const known=name=>pack.names.includes(name)
export function realHead(name,{other=name,t=0,who=name.replace(/\d$/,''),skin=who,tone='#ffffff',bright=false,style,hair='#3a2318',grown,cover}={}){
  const h=pack,{at,eyes}=shapeOf(h,name,other,t),p=refine(h,at),g=new T.BufferGeometry(),[eye,few,lash='#0a0605']=people[who]
  g.setAttribute('position',new T.BufferAttribute(p,3)).setAttribute('normal',new T.BufferAttribute(normals(h,p),3)).setAttribute('uv',new T.BufferAttribute(h.uv,2,true))
  g.setAttribute('zone',new T.BufferAttribute(h.zones??=Float32Array.from(h.zone,v=>v/1e4),4)).setIndex(new T.BufferAttribute(h.index,1))
  // What the hair keeps off the skin under and beside it.
  const shade=new Uint8Array(h.points).fill(255),row=h.hairs.findIndex(a=>a[0]===style)*h.skin;if(row>=0){shade.set(h.hairShade.subarray(row,row+h.skin));h.twin.forEach((s,i)=>shade[h.skin+i]=shade[s])}
  g.setAttribute('shade',new T.BufferAttribute(shade,1,true))
  const {skin:s,mouth,lash:l}=Object.fromEntries(h.groups.map(([k,...a])=>[k,a])),lashes=new T.BufferGeometry().copy(g)
  lashes.attributes=g.attributes;lashes.index=g.index;lashes.setDrawRange(...l);g.setDrawRange(0,mouth[0]+mouth[1])
  const shadeOf=new T.Color(tone),ring=iris[shadeOf.g<.4?'dark':eye]   // dark skin, dark eyes
  const pale=new T.Color(hair),tint=pale.clone().multiply(new T.Color(.78,.66,.62).lerp(new T.Color(1,.95,.92),Math.min(1,pale.g*3)))
  const u={uMoves:{value:h.move},uMove:{value:new Float32Array(M)},uNeck:{value:new T.Quaternion},uEye:{value:eyes},uGaze:{value:new T.Vector2},
    uLines:{value:picture(`lines-${skin}.webp`)},uTone:{value:shadeOf},uRelief:{value:picture('relief.webp')},uPore:{value:2e-4*(pores[skin]||.8)},uEyeMap:{value:picture('eye.webp')},uIris:{value:new T.Color(ring[0])},uRing:{value:new T.Color(ring[1])},uPupil:{value:bright?1.5:2.1},uShut:{value:0},
    uLashMap:{value:picture('lash.webp')},uLash:{value:new T.Vector4(...new T.Color(lash).toArray(),few)},
    uScalp:{value:new T.Vector4(...tint.toArray(),style?1-.45*Math.sqrt(tint.g):0)},uBrow:{value:new T.Color(hair).lerp(new T.Color('#2a140c'),.38)},uBald:{value:bald[style]||0}}
  const mesh=new T.Mesh(g,skinMaterial(u,picture(`head-${skin}.webp`))),eyeballs=new T.Mesh(eyeGeometry(),eyeMaterial(u)),hairs=new T.Mesh(lashes,lashMaterial(u))
  mesh.userData.real=true;mesh.castShadow=mesh.receiveShadow=eyeballs.receiveShadow=true;hairs.renderOrder=1
  mesh.add(eyeballs,hairs)
  // A long chin stays out of the collar.
  let chin=0;for(let i=0;i<h.skin;i++)if(abs(p[3*i])<.012&&p[3*i+2]<-.055&&p[3*i+1]>-.15)chin=min(chin,p[3*i+1])
  mesh.position.y=max(0,-.106-chin)
  Object.assign(u,{uStrands:{value:picture('strands.webp')},uHair:{value:new T.Color(hair)}})
  const locks=new T.Mesh(hairGeometry(h,[style,'face-'+who],p,grown&&fitted(h,refine(h,shapeOf(h,grown).at),p),cover),hairMaterial(u,common,move));locks.receiveShadow=true;mesh.add(locks)
  return new RealFace(mesh,u)
}
