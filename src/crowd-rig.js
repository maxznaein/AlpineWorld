// Shared bind poses. Each vertex stores its anatomical region, side and dye slot.
// One motion vector per person drives both the visible pass and its shadow.
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {body} from './crowd-body.js'
import {ride,dressed,carry,habit,pastime,idle,goggled,trait} from './crowd-people.js'
import {pose,skinned,at,WIDTH,SIZES,SPINE,CHEST,HEAD,THIGH,PELVIS,HEM,SKI,POLE,TOOL} from './crowd-pose.js'
import {CROWD_HERO} from './crowd-hero.js'
// JOB U (people, 21 Dec): the nearest skiers on the slopes wear the hero's outfit (the fitted person, a light copy posed by
// rider.js and tagged like the figures below: Tools/bake_crowd_hero.mjs). JUDGING ONLY (Hunyuan outfit): false brings back the
// block figure.
export const CROWD_HERO_ON=false   // crowd worker 16:10: off. the owner rejected the fitted person (lead 16:08) and it is Hunyuan-made
function heroFigure(){
  const raw=(s,Type)=>{const b=Uint8Array.from(atob(s),c=>c.charCodeAt(0));return new Type(b.buffer,0,b.byteLength/Type.BYTES_PER_ELEMENT)}
  const h=CROWD_HERO,g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(Float32Array.from(raw(h.position,Int16Array),x=>x/1000),3))
  g.setAttribute('normal',new T.BufferAttribute(raw(h.normal,Int8Array),3,true))
  g.setAttribute('color',new T.BufferAttribute(Float32Array.from(raw(h.color,Uint8Array),x=>x/255),3))
  g.setAttribute('joint',new T.BufferAttribute(Float32Array.from(raw(h.joint,Int8Array)),3))
  g.setIndex(new T.BufferAttribute(raw(h.index,Uint16Array),1))
  return g
}
// One person standing still, skinned here rather than in the shader: for places that draw them as a plain mesh.
export function figure(kind,fine=false){
  if(CROWD_HERO_ON&&kind===0&&fine)return heroFigure()
  const g=body(kind,fine?1:0),{position:p,normal:n,joint,skin}=g.attributes,row=pose(new Float32Array(4*WIDTH),0,kind),v=new T.Vector3(),u=new T.Vector3()
  // The cabins and stations pin a nose, lips and eyes on the far skier and the seated one: bring the face to them.
  const k=8*HEAD+4,pinned=!fine&&(kind===0||kind===3),up=pinned?(kind?1.005:1.445)-row[k+1]:0,on=pinned?.17-row[k+2]:0
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);u.fromBufferAttribute(n,i)
    skinned(row,0,joint.getX(i),skin.getX(i),skin.getY(i),skin.getZ(i),v,u)
    v.z+=on;if(joint.getX(i)===2)v.y+=up*skin.getZ(i)
    p.setXYZ(i,v.x,v.y,v.z);n.setXYZ(i,u.x,u.y,u.z)
  }
  return emptied(g).deleteAttribute('skin')
}
// A baked body without what could be in its hands, but for zone `keep`; whoever measures it finds nothing hidden either.
function emptied(g,keep=0,only=z=>z<8||z===keep){
  const {joint}=g.attributes,to=new Map(),ix=Array.from(g.index.array).filter((_,i,a)=>{const j=a[i-i%3];return only(joint.getX(j),joint.getZ(j))}).map(i=>to.get(i)??(to.set(i,to.size),to.size-1))
  for(const [k,a] of Object.entries(g.attributes)){
    const v=new Float32Array(to.size*a.itemSize)
    for(const [i,j] of to)for(let m=0;m<a.itemSize;m++)v[j*a.itemSize+m]=a.array[i*a.itemSize+m]
    g.setAttribute(k,new T.BufferAttribute(v,a.itemSize))
  }
  return g.setIndex(ix)
}
// One of the lift's people with a shovel at rest, dressed and baked: for a scene that draws its attendant into a plain mesh (boardview.js).
export const attendant=(palette,look)=>baked(palette,look,2,{...still,tool:1},10)
export function baked(palette,look,kind,act,keep=0,fine=1){
  const {size,steady}=dressed(look,false,0,palette.map(c=>new T.Color(c))),row=pose(new Float32Array(4*WIDTH),0,kind,0,0,0,0,0,0,size,0,0,act),high=kind===3?1:size.height
  row.set(steady,SIZES)
  // Seated, the legs are behind the side of the cabin: the light ones do, without the skis.
  const leg=z=>z===3||z===4
  const g=kind===3?mergeGeometries([emptied(body(3,1),0,z=>z<8&&!leg(z)||act.read&&z===8),emptied(body(3,0),0,(z,dye)=>leg(z)&&dye!==4)]):emptied(body(kind,fine),keep),{position:p,normal:n,color:c,joint,skin,cut}=g.attributes,v=new T.Vector3(),u=new T.Vector3()
  for(let i=0;i<p.count;i++){
    const zone=joint.getX(i),dye=joint.getZ(i),off=zone===7&&steady[15]%2<1||zone===2&&(dye===6&&steady[15]<1.5||dye===8&&steady[14]<.5)
    skinned(row,0,zone,skin.getX(i),skin.getY(i),skin.getZ(i),v.fromBufferAttribute(p,i),u.fromBufferAttribute(n,i))
    if(off)v.set(0,kind===3?.6:1,0)
    p.setXYZ(i,v.x*high,v.y*high,v.z*high);n.setXYZ(i,u.x,u.y,u.z)
    // The yoke of a jacket in its second colour.
    const second=kind===3&&dye===1&&steady[12]<2.5&&cut.getZ(i)>(zone===1?.68:1.5),k=second?52:12+4*dye
    if(dye)c.setXYZ(i,steady[k],steady[k+1],steady[k+2])
  }
  for(const k of ['joint','cut','skin'])g.deleteAttribute(k)
  return g
}

// fall = a skier or boarder who has been knocked over (folk.js sprawl), one row for each person in a batch:
//   x  arms thrown out, 0..1 (the balance grab)
//   y  sit, 0..1: the hips come down behind the boots and the legs fold
//      under them at hip and knee, the boots and skis left where they are
//   z  lean, rad: everything above the hips pitched about them, + forward
//      (toward the ski tips; a boarder's toes)
//   w  bend, rad: and tipped about them sideways, + the same way a roll of
//      the whole figure goes (so -roll sits the body up off its side)
// Lying on a side is the whole figure rolled over by its matrix. The figure has bones now: person() poses them from it
// (crowd-pose.js sprawled()), so position, normal and shadow lie as the body lies and no shader reads the row itself.
// All zero is the figure as it was.
const texel=k=>'bone('+(SIZES/4+k)+')'
const motionGLSL=`
attribute vec3 joint;
attribute vec3 cut;
attribute vec3 skin;
uniform highp sampler2D bones;
vec4 bone(int i){return texelFetch(bones,ivec2(i,gl_InstanceID),0);}
// Their own colours, by dye slot; the glove is the one plain part that has one too.
vec3 cloth(vec3 base){
  int dye=int(joint.z+.5);
  if(dye>0)return bone(${SIZES/4+3}+dye).rgb;
  return int(joint.x+.5)==5?${texel(12)}.rgb:base;
}
vec3 spin(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
// Read once for the whole vertex.
vec4 build,wears;
// The same as drape() in crowd-pose.js: the skirt of the jacket lies over a thigh that would come through it.
void drape(int thigh,float side,vec3 rest,float leg,float girth,inout vec3 p,inout vec3 n){
  vec4 q=bone(thigh);
  vec3 v=spin(vec4(-q.xyz,q.w),p-bone(thigh+1).xyz);
  float R=.108*(1.-smoothstep(.3*leg,.53*leg,v.y))*girth;
  vec2 hang=vec2(side*max(0.,side*rest.x-.092),rest.z);
  hang/=length(hang)+1e-6;
  float past=v.x*hang.y-v.z*hang.x;
  if(abs(past)>=R)return;
  float push=min(.12,sqrt(R*R-past*past)-dot(v.xz,hang));
  if(push<=0.)return;
  v.xz+=hang*push;
  p+=spin(q,vec3(hang.x*push,0.,hang.y*push));
  n=normalize(mix(n,spin(q,vec3(v.x/R,0.,v.z/R)),min(1.,push*25.)));
}
// The same as skinned() in crowd-pose.js: a vertex follows two bones, position and normal alike.
vec3 animatePerson(vec3 p,inout vec3 n){
  int zone=int(joint.x+.5),a=2*int(skin.x+.5),b=2*int(skin.y+.5);
  vec3 rest=p;
  #ifdef FACE
    vFace=vec4(0.);vHair=vec3(0.);
  #endif
  vec4 size=${texel(0)},girth=${texel(1)};
  build=${texel(2)};wears=${texel(3)};
  #ifdef EVENING
    // The lamp of a head torch; layer() turns its glow to the eye.
    if(zone==99){vec4 q=bone(${2*HEAD});n=spin(q,vec3(0.,-.2,1.));return spin(q,vec3(0.,.17,.165)*size.w)+bone(${2*HEAD+1}).xyz;}
  #endif
  // A pack on some adults only; long hair on some; the buff up over the chin or in a pocket.
  if(zone==7&&mod(wears.w,2.)<.5||zone>=8&&int(.5-build.z)!=zone-7)return vec3(0.);
  if(zone==2){
    int dye=int(joint.z+.5);
    // Goggles pushed up: turned back about the ears and let out over the helmet.
    if((dye==7||dye==0&&cut.z<-.5)&&wears.z<0.){
      vec2 v=vec2(p.y-.1,p.z)*1.18;
      p=vec3(p.x*1.2,.1+v.x*.62+v.y*.785,v.y*.62-v.x*.785);
      n.yz=vec2(n.y*.62+n.z*.785,n.z*.62-n.y*.785);
    }
    if(dye==6&&wears.w<1.5)return vec3(0.);
    #ifdef FINE
      // The jaw goes down with the mouth, and a little back.
      if(dye==5&&rest.z>0.)p.yz-=vec2(.036,.008)*fract(build.w)*smoothstep(.012,.001,rest.y)*smoothstep(-.09,-.03,rest.y);
    #endif
    p*=size.w;
    // The lining of the helmet shows only then.
    if(dye==0&&abs(cut.z)<.5&&wears.z>=0.)return vec3(0.);
    if(dye==8){if(wears.z<.5)return vec3(0.);p.y-=.14*(1.-wears.z);}
  }
  else if(zone==1||zone==7){
    #ifdef EVENING
      // Collars up.
      if(skin.x==${SPINE}.&&int(joint.z+.5)==1){float up=smoothstep(.5,.56,p.y);p.y+=.045*up;p.xz*=1.+.32*up;}
    #endif
    p*=vec3(girth.z,size.z,girth.w);
    if(zone==1||rest.z>-.1){
      // Belly, bust, waist and hips under the coat, and the straps of the pack with them.
      float front=smoothstep(-.02,.1,p.z);
      p.z+=front*(build.y*exp(-pow((p.y-.1)/.13,2.))+.02*build.x*exp(-pow((p.y-.33)/.075,2.)-pow((abs(p.x)-.07)/.07,2.)));
      p.x*=1.+build.x*(.075*exp(-pow((p.y+.04)/.1,2.))-.07*exp(-pow((p.y-.19)/.08,2.)))+build.y*exp(-pow((p.y-.08)/.13,2.));
    }
  }
  else if(zone==4)p*=vec3(girth.x,size.x,girth.x);
  #ifdef FACE
    // Nobody else's face: nose, jaw, chin and brow of their own, and a beard that stands off the skin.
    if(zone==2&&int(joint.z+.5)==5&&rest.z>0.){
      vec4 kin=vec4(${texel(4)}.a,${texel(5)}.a,${texel(7)}.a,${texel(10)}.a);
      float x=abs(rest.x),y=rest.y,chin=${texel(11)}.a,bare=(1.-clamp(2.*wears.z-1.,0.,1.))*smoothstep(0.,.045,rest.z),wide=.0128+.0042*kin.y,g=exp(-x*x/(wide*wide)),along=smoothstep(.026,.044,y)*(1.-smoothstep(.06,.1,y));
      vFace=vec4(${texel(8)}.a,${texel(9)}.a,${texel(12)}.a,kin.w);vHair=${texel(9)}.rgb;
      float out_=(.0055*kin.x+.002*kin.y)*along;
      p.z+=out_*g;n.x+=sign(rest.x)*out_*g*2.*x/(wide*wide);n=normalize(n);
      // A hooked nose or a turned-up one.
      p.y-=.005*(kin.x-kin.y)*g*along*smoothstep(.09,.105,rest.z);
      p.x*=1.+bare*.21*kin.z*smoothstep(.055,-.03,y)+.07*kin.y*exp(-pow((y-.05)/.02,2.));
      p.z+=bare*.007*chin*exp(-pow((y+.012)/.016,2.))*exp(-pow(x/.026,2.))+.008*kin.w*exp(-pow((y-.1)/.011,2.));
      // A long face or a short one, by the chin.
      p.y-=bare*.014*chin*smoothstep(.04,-.03,y);
      if(vFace.z>3.5&&bare>0.){float full=smoothstep(.03,.0,y-.3*max(0.,x-.03))*smoothstep(-.075,-.04,y);p.xz*=1.+.10*full*bare;p.y-=.012*full*smoothstep(.01,-.03,y);}
    }
  #endif
  #ifdef CLOTH
    // Cloth in the wind and in the air of their own speed. Boarders take it from the side.
    vAir=vec3(max(0.,build.z),${texel(6)}.a,${texel(13)}.a);vBend=0.;
    float wind=vAir.x;
    int dye=int(joint.z+.5);
    if(wind>0.&&(zone==1||zone==2||zone==4||zone==5&&dye==1)){
      float c=vAir.y,loose=0.,far=0.,beat=0.;
      if(dye==6){loose=1.-smoothstep(-.17,.02,rest.y);far=.055;beat=.03;}
      else if(zone==4){loose=smoothstep(.36,.2,rest.y)*(1.-.75*exp(-pow(rest.y/.08,2.)));far=.007;beat=.006;}
      else if(zone==5){loose=smoothstep(.26,.12,rest.y)*smoothstep(-.235,-.15,rest.y)*(1.-.6*exp(-pow(rest.y/.07,2.)));far=.006;beat=.006;}
      else if(dye==1&&skin.x==${CHEST}.&&skin.y==${CHEST}.){loose=1.-smoothstep(.38,.54,rest.y);far=.02;beat=.016;}
      else if(dye==1){loose=1.-smoothstep(-.15,.03,rest.y);far=.012;beat=.013;}
      #if ROLE == 1
        vec2 blow=vec2(.95,-.32);
      #else
        vec2 blow=vec2(0.,-1.);
      #endif
      float wave=sin(c*6.+rest.y*22.+rest.x*13.)+.5*sin(c*9.7-rest.y*31.+rest.z*17.);
      // The windward side is pressed on, the lee side stands off.
      p.xz+=blow*wind*loose*(far+beat*wave)*(dye!=6?.35+.65*smoothstep(-.08,.08,dot(rest.xz,blow)):1.);
      if(zone<4){
        p.y+=wind*loose*(.45*far+.4*beat*wave);
        p.x+=wind*loose*.4*beat*sin(c*4.3+rest.y*15.);
      }
    }
    // Not a tube: slack cloth bulges between the folds, differently on everybody.
    if(zone==4||zone==5&&dye==1){
      float q=${texel(13)}.r*40.+joint.y*1.7,slack=zone==4?smoothstep(.4,.25,rest.y):smoothstep(.24,.1,rest.y)*smoothstep(-.24,-.19,rest.y);
      p.xz*=1.+slack*(.05*sin(rest.y*46.+rest.x*24.+q)+.035*sin(rest.y*29.-rest.z*31.+2.*q));
    }
    // The skirt of the jacket swings after the hips; long hair too.
    if(zone==1&&dye==1&&skin.x==${PELVIS}.||dye==6){
      float s=vAir.z,low=dye==6?1.-smoothstep(-.17,.02,rest.y):smoothstep(.06,-.16,rest.y);
      #if ROLE == 1
        p.xz+=vec2(.32,.95)*.034*s*low;
      #else
        p.x+=.034*s*low;
      #endif
    }
  #endif
  else if(zone==5&&skin.x!=skin.y)p*=vec3(girth.y,size.y,girth.y);
  vec4 qa=bone(a),qb=bone(b);
  #ifdef CLOTH
    // How far the elbow, the knee or the waist is bent, 0..1, from the bones that meet there.
    if(zone==4||zone==5||zone==1){
      float d=dot(qa,qb);
      if(zone==1){float w=dot(bone(${2*PELVIS}),bone(${2*CHEST})),h=dot(bone(${2*PELVIS}),bone(${2*HEM}));vBend=min(1.,7.*(1.-w*w)+2.5*(1.-h*h));}
      else vBend=min(1.,5.5*(1.-d*d));
    }
  #endif
  n=mix(spin(qa,n),spin(qb,n),skin.z);
  p=mix(spin(qa,p)+bone(a+1).xyz,spin(qb,p)+bone(b+1).xyz,skin.z);
  // Not from afar, where nobody can see it.
  #ifdef FINE
  if(zone==1&&a==${2*PELVIS}&&b!=a){
    drape(${2*at(THIGH,-1)},-1.,rest,size.x,girth.x,p,n);
    drape(${2*at(THIGH,1)},1.,rest,size.x,girth.x,p,n);
  }
  #endif
  return p;
}`
// Seams, panels and trim drawn per pixel from `cut`, so a far figure of a few hundred triangles still wears a
// jacket with a yoke and a zip. Lines fade out once they are thinner than a pixel.
const wearVertex=`flat varying vec4 vWear;
#ifdef FACE
flat varying vec4 vFace;
flat varying vec3 vHair;
#else
#define vFace vec4(0.)
#define vHair vec3(0.)
#endif
flat varying vec3 vPad;
#ifdef EVENING
flat varying float vTorch;
#endif
flat varying vec3 vTag;
varying vec3 vCut;
#ifdef FINE
varying vec3 vRest;
#endif
#ifdef CLOTH
// Wind, the cloth's clock and the swing of the skirt.
flat varying vec3 vAir;
varying float vBend;
#endif
`
const wearGLSL=wearVertex+`
float seam(float d,float w){float a=fwidth(d)+1e-5;return clamp((w-abs(d))/a+.5,0.,1.)*clamp(2.*w/a,0.,1.);}
float past(float d){return clamp(d/(fwidth(d)+1e-5)+.5,0.,1.);}
#ifdef FINE
float foldHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float foldNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(foldHash(i),foldHash(i+vec2(1,0)),f.x),mix(foldHash(i+vec2(0,1)),foldHash(i+vec2(1,1)),f.x),f.y);}
#endif
#ifdef FINE
#ifdef CLOTH
float ridge(float x){float s=sin(x);return 1.08-sqrt(s*s+.012);}
// Cloth that answers to the pose: rings of folds on the inside of a bent elbow or knee and across a bent waist, pulled
// smooth on the outside, and ripples that run down the lee side in the wind.
float worked(float h,float a,float b,int zone){
  float y=vRest.y,si=vCut.y,co=vCut.x,c=vAir.y;
  h*=zone==1?1.5-.8*smoothstep(.42,.5,y):1.5;
  if(zone==1){
    float at=exp(-pow((y-.09)/.075,2.))*vBend*smoothstep(-.5,.5,si);
    h+=.011*at*ridge(y*62.+2.6*a+1.2*co);
    // Pulled from the armpits down to the zip, and slack above the hem.
    h+=.008*smoothstep(.2,.8,abs(co))*smoothstep(.12,.3,y)*smoothstep(.5,.42,y)*ridge(y*34.+abs(co)*9.+3.*a)+.006*smoothstep(.03,-.06,y)*ridge(co*11.+4.*a);
  }else{
    float in_=zone==4?-si:si,at=exp(-pow(y/.1,2.))*vBend,fan=y/(.42+.3*(1.-in_));
    h=mix(h,.35*h,at*smoothstep(.1,-.7,in_));
    h+=.013*at*smoothstep(-.5,.5,in_)*ridge(fan*46.+1.8*a);
    // From the hip across the thigh, more so with the knee up.
    if(zone==4)h+=(.004+.007*vBend)*smoothstep(.06,.2,y)*smoothstep(-.6,.4,si)*ridge(y*36.-3.2*co*vTag.y+3.*a);
    // Trousers stack up on the boot, sleeves behind the cuff.
    h+=.007*smoothstep(-.14,zone==4?-.3:-.2,y)*ridge(y*70.+3.*b+co);
  }
  #if ROLE == 1
    float lee=smoothstep(-.4,.6,co);
  #else
    float lee=smoothstep(.45,-.5,si);
  #endif
  return h+.006*vAir.x*(.25+.75*lee)*(sin(y*44.+c*13.+5.*a)+.6*sin(y*71.+c*17.+7.*b));
}
#endif
#ifdef CLOTH
// What is sewn on: stitches, zips with their teeth, pockets with flaps, tabs at the cuffs, patches, knitting and boot shells.
// Changes the colour and returns how far it stands off the cloth.
float sewn(float d,float y){return .8*seam(d,.0013)*step(.35,fract(y*150.))*smoothstep(.0035,.0012,fwidth(y));}
float within(float d,float w){return clamp((w-abs(d))/(fwidth(d)+1e-5)+.5,0.,1.);}
float made(inout vec3 c){
  int zone=int(vTag.x+.5),dye=int(vTag.z+.5);
  float co=vCut.x,si=vCut.y,v=vCut.z,side=vTag.y,out_=co*side,h=0.,y=vRest.y;
  vec2 at=vec2(vRest.x+.7*vRest.z,y);
  float px=length(fwidth(at))+1e-5,fine=1.-smoothstep(.0006,.0022,px);
  float own=foldHash(vWear.rg*7.3+vWear.w);
  vec3 thread=mix(c*1.5+.03,c*.45,step(.35,dot(c,vec3(.33))));
  if(dye==1||dye==2)c*=1.+.16*fine*(foldHash(floor(at*1100.))-.5)+.05*(foldNoise(at*60.)-.5);
  if(zone==1&&dye==1){
    float x=vRest.x,ax=abs(x),front=step(.02,vRest.z);
    // The zip: tape, teeth, and the flap of cloth along it.
    float tape=within(x,.0085)*front;
    c=mix(c,vec3(.035),tape);
    c=mix(c,vec3(.42,.44,.47),tape*within(x,.0034)*step(.45,fract(y*170.))*fine);
    h-=.002*tape;h+=.0022*within(x-.019,.012)*front;
    c=mix(c,thread,front*sewn(x-.029,y));
    // Pockets on the slant with a welt and a puller, one on the chest with a flap.
    float slant=ax-.098-.17*(y-.075),hand=front*within(y-.075,.062);
    h+=.0026*hand*within(slant-.011,.0085);c=mix(c,c*.35,hand*seam(slant,.0022));
    c=mix(c,thread,hand*sewn(slant-.017,y));
    c=mix(c,vec3(.5,.52,.55),front*within(slant-.003,.0022)*within(y-.128,.011));
    float flap=front*within(x-.088,.043)*within(y-.318,.017);
    h+=.0035*flap;c=mix(c,c*.4,front*within(x-.088,.043)*seam(y-.301,.0022));
    c=mix(c,thread,flap*sewn(y-.306,x));
    // Seams at the sides and across the shoulders, a double row along the hem, a loop at the collar.
    float seams=max(seam(si,.018)*step(y,.4),seam(y-.4-.05*ax,.0018)*step(vRest.z,.02));
    c=mix(c,c*.5,seams);h-=.002*seams;
    c=mix(c,thread,max(sewn(v-.1,co*1.2),sewn(v-.085,co*1.2)));
    c=mix(c,thread,sewn(y-.527,x+vRest.z));
  }else if(zone==5&&dye==1){
    // A tab that closes the cuff, on the outside of the wrist, and the seam under the arm.
    float tab=within(y+.196,.013)*smoothstep(-.35,-.3,out_)*step(-.15,si);
    c=mix(c,mix(c*.55,vWear.rgb,.25),tab);h+=.003*tab;
    c=mix(c,c*.35,tab*seam(out_+.28,.03));
    c=mix(c,thread,sewn(y+.172,co*.09));
    float under=seam(si+.25,.02)*step(out_,0.);
    c=mix(c,c*.5,under);h-=.002*under;
  }else if(dye==2&&zone==4){
    // The seam down the side with a vent zip in it, a pocket on the thigh for some, panels at the knee, a tough hem.
    float outer=step(.1,out_),down=seam(si+.05,.025)*outer,vent=within(y-.29,.09);
    c=mix(c,mix(c*.5,vec3(.03),vent),down);h-=.002*down;
    c=mix(c,vec3(.42,.44,.47),outer*vent*within(si+.05,.028)*step(.45,fract(y*170.))*fine);
    if(own<.6){
      float w=si-.42,box=outer*within(w,.36)*within(y-.17,.066);
      h+=.004*box;c=mix(c,c*.45,box*max(seam(abs(w)-.35,.02),max(seam(y-.107,.0025),seam(y-.205,.0025))));
      h+=.003*box*step(.205,y);
      c=mix(c,thread,box*sewn(y-.212,si*.09));
    }
    float knee=step(.1,si)*max(seam(y-.085+.03*co*co,.0018),seam(y+.095-.03*co*co,.0018));
    c=mix(c,c*.5,knee);h-=.002*knee;
    c=mix(c,thread,step(.1,si)*max(sewn(y-.093+.03*co*co,co*.09),sewn(y+.103-.03*co*co,co*.09)));
    float tough=past(-.25-out_)*past(.055-abs(y+.295));
    c=mix(c,vec3(.028,.03,.034),tough);h+=.0015*tough;
    c=mix(c,thread,sewn(y+.318,co*.09));
  }else if(zone==5&&dye==0&&v>-.5){
    // Gloves: a strap at the wrist, a panel over the knuckles, seams between.
    float strap=within(v-.77,.075);
    c=mix(c,c*.5+.02,strap);h+=.0025*strap;
    c=mix(c,c*2.2+.05,strap*within(out_-.55,.22));
    c=mix(c,c*.5,max(seam(v-.66,.012),step(.21,v)*step(v,.6)*seam(si-.1,.05)*step(0.,out_)));
    c*=1.+.14*fine*(foldHash(floor(at*700.))-.5);
    h+=.0012*foldNoise(at*110.);
  }else if(zone==3&&dye==0&&v>-.5){
    // Boots: black for some, others with a shell in white, grey or a colour under a dark cuff.
    vec3 shell=own<.4?c*1.6:own<.6?vec3(.52,.54,.56):own<.8?vec3(.12,.13,.15):vWear.rgb*.8;
    c=mix(c,shell,v<1.?past(v-.2):past(.32-(v-1.)));
    c=mix(c,vec3(.012),max(seam(v-.2,.02),seam(v-1.32,.02)));
  }else if(dye==8&&zone==2){
    c*=.86+.2*fine*step(.5,fract(at.x*230.+.5*step(.5,fract(y*150.))))+.14*(1.-fine)*.5;
    h+=.0025*foldNoise(at*vec2(16.,60.));
  }else if(zone==7&&dye==8&&v>-.5){
    // The pack: a front pocket with its zip, webbing down both sides.
    float back=step(si,-.1),rim=max(abs(co)-.5,abs(v-.36)*1.9-.5);
    c=mix(c,vec3(.03),back*seam(rim,.022));
    h+=.006*back*past(-rim);
    c=mix(c,vec3(.45,.47,.5),back*within(co-.42,.03)*within(v-.6,.05));
    c=mix(c,vec3(.03),seam(abs(co)-.74,.045)*back);
    c*=1.+.12*fine*(foldHash(floor(at*800.))-.5);
  }
  return h;
}
#endif
// Height of the cloth, in metres, where it creases: sharp folds that gather at the elbows, knees, waist and hems.
float creases(){
  int zone=int(vTag.x+.5);
  vec2 q=vec2(vRest.x+.61*vRest.z,vRest.y-.24*vRest.z)+vWear.x*7.+vTag.y;
  float a=foldNoise(q*vec2(5.,8.)),b=foldNoise(q*vec2(9.,24.)+2.6*a),y=vRest.y;
  float gather=zone==1?.55+.75*exp(-pow((y-.1)/.1,2.)):.4+exp(-pow(y/.09,2.))+.8*(1.-smoothstep(zone==4?-.27:-.16,zone==4?-.2:-.1,y));
  float h=.0085*gather*(1.-abs(2.*b-1.))+.006*a;
  #ifdef CLOTH
    h=worked(h,a,b,zone);
  #endif
  // Padded jackets are quilted in rows.
  if(vPad.x>.5&&int(vTag.z+.5)==1){
    float row=abs(sin(vCut.z*(zone==1?25.:14.)));
    h=.35*h+.011*sqrt(row);
    #ifdef CLOTH
      // Puckered along the stitches, plump between them.
      h+=.0045*(1.-smoothstep(.0,.6,row))*foldNoise(vec2(q.x*75.,floor(vCut.z*(zone==1?25.:14.)/3.14159+.5)*9.))+.002*sqrt(row);
    #endif
  }
  return h;
}
// The normal of a surface raised by h.
vec3 raised(vec3 n,float h,vec3 at){
  vec3 sx=dFdx(at),sy=dFdy(at),r1=cross(sy,n),r2=cross(n,sx);
  float det=dot(sx,r1);
  return normalize(abs(det)*n-sign(det)*(dFdx(h)*r1+dFdy(h)*r2));
}
#endif
// What a shiny surface sees round it on a mountain: snow below, a dark line of peaks, a pale horizon and blue sky.
vec3 around(vec3 r){
  float y=dot(r,(viewMatrix*vec4(0.,1.,0.,0.)).xyz),x=dot(r,(viewMatrix*vec4(1.,0.,0.,0.)).xyz),peak=.1+.07*sin(x*7.)+.05*sin(x*17.+1.);
  vec3 c=y<peak?mix(vec3(.30,.36,.46),vec3(.78,.84,.92),smoothstep(peak-.03,peak-.35,y)):mix(vec3(.80,.88,.97),vec3(.16,.36,.72),smoothstep(peak,.9,y));
  return c;
}
vec3 garment(vec3 c){
  int zone=int(vTag.x+.5),dye=int(vTag.z+.5),style=int(vWear.w+.5);
  float co=vCut.x,si=vCut.y,v=vCut.z,side=vTag.y;
  if(v<-.5)return c;
  if(zone==9){
    // The map: woods, a white hill and the runs down it.
    c=mix(vec3(.80,.86,.90),vec3(.30,.48,.32),step(.55,abs(co-.5)*2.+.25*sin(si*17.)));
    c=mix(c,vec3(.04,.16,.5),seam(co-.42-.12*sin(si*5.),.014));
    c=mix(c,vec3(.55,.03,.03),seam(co-.58-.08*sin(si*7.+1.),.014));
    return mix(c,vec3(.03,.07,.16),past(si-.88));
  }
  vec3 dark=c*.3,acc=vWear.rgb;
  if(dye==1&&zone==1){
    if(style==1)c=mix(mix(c,acc,past(v-.72)),dark,seam(v-.72,.011));
    else if(style==2)c=mix(mix(c,acc,past(.36-v)),dark,seam(v-.36,.011));
    else if(style==3)c=mix(c,acc,past(abs(co)-.8));
    else if(style==4)c=mix(c,acc,max(seam(v-.3,.045),seam(v-.52,.045)));
    float fore=step(0.,si);
    #ifndef CLOTH
    // Zip, chest pocket and hand pockets on the slant (made() sews them on the finer cloth).
    c=mix(c,dark,seam(co,.05)*fore);
    c=mix(c,dark,seam(v-.62,.011)*step(.2,co)*step(co,.62)*fore);
    c=mix(c,dark,seam(abs(co)-.52-.9*(v-.3),.022)*step(.23,v)*step(v,.4)*fore);
    #endif
    // Shade under the arms and the hem.
    c*=1.-.28*smoothstep(.75,1.,abs(co))*smoothstep(.45,.62,v)*(1.-smoothstep(.72,.84,v));
    c=mix(c,c*.7,past(.07-v));
    c=mix(c,style==0?dark:acc,past(v-.93));
  }else if(dye==1&&zone==5){
    if(style==1)c=mix(c,acc,past(v-1.5));
    else if(style==2)c=mix(c,acc,past(1.-v));
    else if(style==3)c=mix(c,acc,past(co*side-.7));
    else if(style==4)c=mix(c,acc,seam(v-.85,.09));
    c=mix(c,dark,past(.14-v));
  }else if(dye==2){
    if(style==3)c=mix(c,acc,past(co*side-.82)*step(.01,abs(co)));
    c=mix(c,c*.5,past(.3-v));
    #ifndef CLOTH
    c=mix(c,c*.6,seam(v-1.22,.008)*step(.1,si));
    #endif
    c*=1.-.35*smoothstep(1.45,1.75,v)-.18*smoothstep(.3,.9,-co*side)*smoothstep(.9,1.4,v);
  }else if(dye==3){
    c=mix(c,vec3(.03,.035,.04),seam(v-.21,.09)*step(si,.45));
    c=mix(c,acc,seam(v-.21,.022)*step(si,.45));
    c=mix(c,c*.55,past(.06-v));
    c=mix(c,c*.3,seam(abs(co)-.3,.07)*step(.2,si)*step(.6,v)*step(v,.86));
  }else if(dye==7){
    c*=mix(.5,.9,v);
  }else if(dye==4){
    #if ROLE == 1
      c=mix(c,acc,max(past(.22-v),past(v-.78)));
      c=mix(c,vec3(.9),seam(co,.16)*step(.22,v)*step(v,.78));
    #else
      c=mix(c,vec3(.9),seam(co,.3)*past(v-.66));
      c=mix(c,acc,past(v-.9));
      c=mix(c,vec3(.05),past(v-.4)*past(.62-v));
    #endif
  }else if(dye==8){
    c=mix(c,c*.55,past(v-.72));
    c=mix(c,c*.3,seam(co,.07)*step(si,0.)*step(v,.72));
  }
  return c;
}`
// The finest figures stand in for the first (nearest) of the near ones, where the picture is High or Ultra: those have soft
// shadows (governor.js), which is all a mesh can see of the setting.
// ADDED: on Ultra, people who only join in (folk.js draw) may take it to this many, where that saves opening another batch.
const FINEST=4
export const ADDED=10
// On the chairs all who are near are the finest, in place of the batch of the next ones: as many draws as before.
const SEATED=15
// Above 0 while the rider sits in a cabin among live people (cabin-passengers.js): one draw, which the crowd outside saves (folk.js).
export const company={now:0}
let rich=false
export function batch(parent,kind,fine,capacity,palette,evening){
  const mesh=layer(parent,kind,fine?1:0,capacity,palette,evening)
  if(fine){
    mesh.userData.crowd.finest=layer(parent,kind,2,kind===3?SEATED:ADDED,palette,evening)
    const {plain,cloth}=mesh.userData.crowd
    // From the next picture on. Made anew when it comes in: the setting may have changed the shadows since it was last used.
    mesh.onBeforeRender=r=>{rich=r.shadowMap.enabled&&r.shadowMap.type===T.PCFSoftShadowMap;const m=rich&&cloth?cloth:plain;if(mesh.material!==m){mesh.material=m;m.needsUpdate=true}}
  }
  return mesh
}
// The glow of a head torch is four corners more (zone 99) in the same draw: light is added to the picture, people cover it (premultiplied).
function lit(g){
  const q=new T.BufferGeometry().setIndex([0,1,2,2,1,3])
  for(const [k,a] of Object.entries(g.attributes))q.setAttribute(k,new T.BufferAttribute(a.array.slice(0,4*a.itemSize),a.itemSize,a.normalized))
  for(let i=0;i<4;i++){q.attributes.joint.setXYZ(i,99,0,0);q.attributes.cut.setXYZ(i,i%2*2-1,(i>>1)*2-1,0)}
  return mergeGeometries([g,q])
}
function layer(parent,kind,level,capacity,palette,evening){
  let g=body(kind,level)
  if(evening)g=lit(g)
  const fine=level>0,whole=g.index.count
  // Nobody can tell from a shadow how fine a body is: the next coarser one, kept after the drawn one, casts it.
  if(fine){
    const light=body(kind,level-1)
    g=mergeGeometries([g,light]);light.dispose()
    g.setDrawRange(0,whole)
  }
  const bones=new T.DataTexture(new Float32Array(4*WIDTH*capacity),WIDTH,capacity,T.RGBAFormat,T.FloatType)
  // (Set here, on every layer: lit() and the merging above would not carry it over.)
  g.setAttribute('fall',new T.InstancedBufferAttribute(new Float32Array(capacity*4),4))
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  // The near ones have a second set of clothes for High and Ultra, that move; Medium does not pay for them.
  const cloth=level===1&&kind<3?mat.clone():null,moving=m=>m===cloth||level===2&&m===mat
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  // (Sixteen dyes are asked for by number, crowd-people.js dressed(): a shorter palette goes round again.)
  const tones=Array.from({length:Math.max(16,palette.length)},(_,i)=>new T.Color(palette[i%palette.length]))
  for(const m of cloth?[mat,cloth,depth]:[mat,depth]){
    if(evening&&m!==depth)Object.assign(m,{transparent:true,alphaToCoverage:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor})
    m.defines={...m.defines,ROLE:kind,...(fine&&m!==depth?{FINE:1}:{}),...(moving(m)?{CLOTH:1}:{}),...(level===2&&m===mat?{FACE:1}:{}),...(evening&&m!==depth?{EVENING:1}:{})}
    m.onBeforeCompile=(s,r)=>{
      s.uniforms.bones={value:bones}
      const move='vec3 objectNormal=normal;vec3 posed=animatePerson(position,objectNormal);'+(m!==depth?'vWear=vec4('+texel(13)+'.rgb,wears.x);vPad=vec3(wears.y,build.w,max(0.,-wears.z));\n#ifdef EVENING\nvTorch=bone('+(2*HEAD+1)+').w;\n#endif\n':'')
      s.vertexShader=motionGLSL+'\n'+(m!==depth?s.vertexShader.replace('#include <beginnormal_vertex>',move):s.vertexShader)
        .replace('#include <begin_vertex>',(m!==depth?'':move)+'vec3 transformed=posed;')
      if(m!==depth){
        s.vertexShader=wearVertex+s.vertexShader.replace('#include <color_vertex>','#include <color_vertex>\n vColor.rgb=cloth(vColor.rgb);vTag=joint;vCut=cut;\n#ifdef FINE\nvRest=position;\n#endif')
          .replace('#include <project_vertex>',`#include <project_vertex>
#ifdef EVENING
 if(joint.x>98.5){
  // Brightest for whoever it looks at, and from afar never less than a few pixels.
  float away=length(mvPosition.xyz),to=max(0.,dot(normalize(transformedNormal),-mvPosition.xyz/away));
  mvPosition.xy+=cut.xy*length(instanceMatrix[0].xyz)*max(.17,.006*away)*vTorch;
  vTorch*=.3+1.2*to*to;
  gl_Position=projectionMatrix*mvPosition;
 }
#endif`)
        s.fragmentShader=wearGLSL+'\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>',`
#ifdef EVENING
 if(vTag.x>98.5){
  // It takes no more samples of a pixel than it is bright, or it would hide whatever is drawn later behind it. With one sample there is none.
  float k=max(0.,1.-length(vCut.xy)),light=min(1.,k*k*vTorch),share=ceil(4.*light)/4.;if(light<.01${r.getContextAttributes().antialias?'':'||true'})discard;
  // The second colour, about what is behind, makes up for the steps in what is covered.
  gl_FragColor=vec4((vec3(1.,.96,.85)*light+vec3(.3,.4,.6)*(share*share-light))/share,share);return;
 }
#endif
#include <clipping_planes_fragment>`).replace('#include <color_fragment>',`#include <color_fragment>
 diffuseColor.rgb=garment(diffuseColor.rgb);
 int part=int(vTag.z+.5);
#ifdef FINE
 // Less light reaches the bottom of a crease.
 float fold=part==1||part==2?creases():0.;
#ifdef CLOTH
 float sewnOn=made(diffuseColor.rgb);
#endif
#ifdef CLOTH
 if(part==1||part==2)diffuseColor.rgb*=mix(.58,1.12,smoothstep(-.003,.014,fold));
#else
 if(part==1||part==2)diffuseColor.rgb*=mix(.72,1.08,smoothstep(0.,.011,fold));
#endif
 // Strands.
 if(part==6)diffuseColor.rgb*=.6+.8*foldNoise(vec2(atan(vCut.y,vCut.x)*11.,vRest.y*16.));
 if(part==5&&int(vTag.x+.5)==2){
  #ifdef FACE
   // Some smile, some do not.
   float mood=foldHash(vec2(vFace.w*31.,vFace.x*17.)),bow=mix(-3.,15.,mood);
  #else
   const float mood=0.,bow=-4.;
  #endif
  #ifdef CLOTH
   // Skin is never one colour: blotches, pores, freckles on some fair faces, redder on the tip of the nose and by the ears.
   vec2 on=vRest.xy*vec2(1.,1.)+vRest.z*.6;
   float fair=smoothstep(.25,.6,diffuseColor.r),near_=1.-smoothstep(.0006,.0018,fwidth(vRest.y));
   diffuseColor.rgb*=mix(vec3(.93,.88,.86),vec3(1.05,1.06,1.06),foldNoise(on*85.+vWear.xy*9.));
   diffuseColor.rgb*=1.+.10*near_*(foldNoise(on*900.)-.5);
   diffuseColor.rgb*=1.-near_*fair*step(.55,foldHash(vWear.gb*5.))*vec3(.16,.26,.30)*smoothstep(.70,.82,foldNoise(on*330.))*exp(-pow((vRest.y-.05)/.022,2.));
   float warm=.55*exp(-(pow(vRest.x/.016,2.)+pow((vRest.y-.046)/.013,2.)))*step(.09,vRest.z)+.5*smoothstep(.06,.074,abs(vRest.x))*smoothstep(.0,.05,vRest.y);
   diffuseColor.rgb*=mix(vec3(1.),vec3(1.06,.82,.77),warm);
  #endif
  // Cold cheeks and nose, lips, the shade under the chin.
  float x=abs(vRest.x),y=vRest.y,front=step(.04,vRest.z);
  // An open mouth: dark between the lips, the upper teeth at its edge; below it the lower lip has gone down with the jaw.
  float says=2.*fract(vPad.y),line=.0125+bow*x*x,gap=.0105*smoothstep(.02,.4,says)*max(0.,1.-pow(x/(.0195-.004*says),2.)),under=line-y,beard=floor(vPad.y);
  y+=under>0.?min(under,gap):0.;
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.12,.70,.64),front*(.75*exp(-(pow((x-.042)/.022,2.)+pow((y-.045)/.022,2.)))+.6*exp(-(pow(x/.014,2.)+pow((y-.046)/.016,2.)))));
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.72,.40,.38),front*smoothstep(.007-.0022*mood,.003-.001*mood,abs(y-.013-bow*x*x))*smoothstep(.026+.004*mood,.018+.004*mood,x));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.045,.03),(vFace.z>1.5?0.:beard)*.72*smoothstep(.045,.02,y+.35*max(0.,.03-x))*(.75+.5*foldHash(floor(vRest.xy*700.)))*smoothstep(-.05,-.02,y));
  #ifdef FACE
  if(vFace.z>1.5){
   // Moustache, goatee, full beard, in the colour of their hair, thinner at the edges.
   float rough=foldHash(floor(vec2(vRest.x*900.,y*260.+x*200.))),lip=smoothstep(.0045,.0075,abs(y-.013-bow*x*x)+.6*max(0.,x-.02));
   float hair=smoothstep(.034,.026,x)*smoothstep(.014,.018,y+.18*x)*smoothstep(.036,.029,y+.25*x);
   if(vFace.z>2.5)hair=max(hair,smoothstep(.028,.02,x)*smoothstep(.011,.006,y));
   if(vFace.z>3.5)hair=max(hair,smoothstep(.03,.018,y-.42*max(0.,x-.026)));
   diffuseColor.rgb=mix(diffuseColor.rgb,vHair*(.75+.6*rough),front*lip*clamp(hair*(1.25-.4*rough),0.,.94)*smoothstep(-.07,-.045,y));
  }
  // The years: folds from nose to mouth, and at the corners of the eyes.
  float fold1=x-.021-.33*(.042-y),years=vFace.x*front;
  diffuseColor.rgb*=1.-years*(.42*exp(-pow(fold1/.0022,2.))*smoothstep(.004,.012,y)*smoothstep(.046,.036,y)+.16*exp(-pow((y+.001-2.*x*x)/.0025,2.))*step(x,.02));
  #endif
  if(gap>0.)diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.045,.012,.012),vec3(.50,.46,.40),smoothstep(.0032,.0022,under)*smoothstep(.3,.6,says)),front*smoothstep(0.,.0008,under)*smoothstep(gap,gap-.0010,under));
  diffuseColor.rgb*=1.-.45*smoothstep(-.015,-.05,y);
  // Eyes and brows, for those whose goggles are up.
  if(vPad.z>0.){
  vec2 e=vec2(x-.031,y-.081);
  float px=fwidth(y)+1e-5,lids=.0062*(1.-pow(e.x/.0150,2.)),open=clamp((lids-abs(e.y))/px+.5,0.,1.)*front,iris=length(e-vec2(sign(vRest.x)*vFace.y,.0008));
  diffuseColor.rgb*=1.-.30*front*exp(-(pow(e.x/.019,2.)+pow((e.y-.004)/.012,2.)));
  vec3 eye=mix(vec3(.62,.60,.58),mix(vec3(.10,.05,.025),vec3(.12,.22,.30),step(.6,vPad.z)*step(.45,vColor.r)),clamp((.0064-iris)/px+.5,0.,1.));
  eye=mix(eye,vec3(.008),clamp((.0029-iris)/px+.5,0.,1.));
  diffuseColor.rgb=mix(diffuseColor.rgb,eye*smoothstep(1.,.2,e.y/.0062),open);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.018,.012),front*.85*clamp((.0013-abs(e.y-lids))/px+.5,0.,1.)*step(abs(e.x),.0150));
  #ifdef FACE
  diffuseColor.rgb*=1.-years*(.30*exp(-pow((y-.0715+3.*e.x*e.x)/.0022,2.))*step(abs(e.x),.016)+.25*smoothstep(.0016,.0006,abs(abs(e.y)-.45*(x-.046)))*smoothstep(.047,.05,x)*smoothstep(.062,.056,x));
  #endif
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb*vec3(.22,.18,.16),vHair*.45,smoothstep(.6,.8,vFace.x)*.7),front*.8*smoothstep(.0042+.0016*vFace.w,.0018+.001*vFace.w,abs(y-.1005+.0035*vFace.w+(9.+7.*vFace.w)*(x-.036)*(x-.036)))*smoothstep(.052,.044,x)*smoothstep(.012,.018,x));
  }
 }
#endif`).replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
#ifdef CLOTH
 if(part!=5&&part!=7&&part!=3&&part!=4)normal=raised(normal,fold+sewnOn,-vViewPosition);
#elif defined(FINE)
 if(part==1||part==2)normal=raised(normal,fold,-vViewPosition);
#endif`).replace('#include <opaque_fragment>',`
#ifdef CLOTH
 // Light goes a little way into skin: the edge of a shadow on it is soft and red, and nothing shines.
 #if NUM_DIR_LIGHTS > 0
 if(part==5&&int(vTag.x+.5)==2){
  float s=dot(normal,directionalLights[0].direction);
  outgoingLight+=diffuseColor.rgb*directionalLights[0].color*vec3(.07,.02,.01)*smoothstep(-.45,.05,s)*(1.-smoothstep(.05,.6,s));
 }
 #endif
#endif
 // Lenses mirror the valley, helmets, boots and skis are lacquered.
 float gloss=part==7?1.:part==3?.55:part==4?.4:int(vTag.x+.5)==3?.3:0.;
 if(gloss>0.){
  vec3 V=normalize(vViewPosition),R=reflect(-V,normal);
  float lit=dot(reflectedLight.indirectDiffuse,vec3(.333))/max(.004,dot(diffuseColor.rgb,vec3(.333))),rim=.04+.96*pow(1.-max(0.,dot(V,normal)),5.);
  vec3 seen=around(R)*min(1.3,1.5*lit);
  if(part==7)outgoingLight=mix(outgoingLight*.35,seen*(diffuseColor.rgb*1.7+.1),.86)+seen*rim*.5;
  else outgoingLight+=seen*rim*gloss*.9;
  #if NUM_DIR_LIGHTS > 0
   float sun=smoothstep(.05,.4,dot(reflectedLight.directDiffuse,vec3(.333))/max(.004,dot(diffuseColor.rgb,vec3(.333))));
   outgoingLight+=directionalLights[0].color*sun*gloss*.35*pow(max(0.,dot(R,directionalLights[0].direction)),part==7?180.:60.);
  #endif
 }
#ifdef EVENING
 // The lamp on the front of the helmet and its strap.
 if(part==3&&vTorch>0.){
  float high=vCut.z-.68;
  outgoingLight=mix(outgoingLight*(1.-.8*seam(high,.05)),vec3(2.2,2.1,1.9),seam(high,.1)*seam(vCut.x,.2)*step(0.,vCut.y));
 }
#endif
#include <opaque_fragment>`)
      }
    }
    m.customProgramCacheKey=()=>'crowdV22'+kind+(m!==depth?'color'+(level===2?'face':m===cloth?'cloth':fine?'fine':'')+(evening?'evening':''):'depth')
  }
  let gone=false
  for(const m of cloth?[mat,cloth]:[mat])m.addEventListener('dispose',()=>{if(gone)return;gone=true;bones.dispose();(m===mat?cloth:mat)?.dispose()})
  const mesh=new T.InstancedMesh(g,mat,capacity)
  mesh.userData.crowd={kind,bones,tones,plain:mat,cloth};mesh.userData.next=0
  if(fine){
    mesh.onBeforeShadow=()=>g.setDrawRange(whole,Infinity)
    mesh.onAfterShadow=()=>g.setDrawRange(0,whole)
  }
  mesh.count=0;mesh.frustumCulled=false;mesh.customDepthMaterial=depth
  if(evening)mesh.renderOrder=-1 // after the sky, before snow in the air and the pools of light
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.castShadow=fine
  parent.add(mesh)
  return mesh
}
// `turn` is which turn of their track they are in and how far (vary()).
// `act` holds what folk.js place() has them do besides: glance, the angle they turn to look; point that way; film that way; sit on the snow; brush it off; stamp, read, wave, shuffle;
// tool, 1 a shovel or 2 a broom, and work, how busy they are with it;
// drink and sip, a mug; seat, how high what they sit on is; cam, a camera; tow, a rope; bed, where on the snow their thing stands [x, y, z, pitch]; `foot` 1 is on foot with the skis on the shoulder (0 on skis), apart, left and right how far they are out of them.
// `down` is how far over they are (0 up, 1 flat) and `lie` the angle they lie at (folk.js place()).
// `fall` is [arms, sit, lean, bend] for someone knocked over (see above): as `act.fall` (folk.js draw), or given in the
// place of `down`, which is then 0; left out, the figure stands as it always did.
export function person(m,matrix,look,phase,speed,edge,child,down=0,lie=0,turn=0,talk=null,act=null){
  const given=Array.isArray(down)?down:Array.isArray(act?.fall)?act.fall:null,fall=given&&(given[0]||given[1]||given[2]||given[3])?given:null
  if(typeof down!=='number')down=lie=0
  const finest=m.userData.crowd.finest,shared=m.parent?.userData,near=!!finest // from afar nobody sees how a pole goes in
  if(finest&&rich&&m.userData.crowd.kind===3){if(finest.userData.next<SEATED)m=finest}
  else if(finest&&rich&&(shared.finest|0)<(act?.room&&!m.count?ADDED:FINEST)){shared.finest=(shared.finest|0)+1;m=finest}
  const i=m===finest?m.userData.next++:m.count++
  m.setMatrixAt(i,matrix)
  if(fall)m.geometry.attributes.fall.setXYZW(i,fall[0],fall[1],fall[2],fall[3])
  else m.geometry.attributes.fall.setXYZW(i,0,0,0,0)
  const {bones,tones}=m.userData.crowd,bare=act?.bare?1:0,deck=!bare&&act?.p===1&&!m.userData.crowd.kind?1:0,kind=bare?2:deck||m.userData.crowd.kind,data=bones.image.data,row=4*WIDTH*i,sort=1+near+2*rich+4*bare+8*deck
  // Posed once for two pictures far off: folk.js clears `rowed` when it is time again. Never someone going down.
  if(act?.rowed===sort&&!fall){
    data.set(act.row,row)
    if(kind!==3)for(let k=0;k<11;k++)m.instanceMatrix.array[16*i+k]*=act.high
    return
  }
  // People on the chairs share one array, so there is nothing to remember them by; they do not turn either.
  const s=kind===3?still:carry(look,phase,down?0:edge),{size,steady,face}=dressed(look,child,s.same,tones)
  // Shorter or taller than the figure stands: about the feet, but never off the seat of a chair.
  if(kind!==3)for(let k=0;k<11;k++)m.instanceMatrix.array[16*i+k]*=size.height
  if(near&&kind<2)habit(s,size.seed,turn)
  // Knocked over: pose() reads it from what the crowd remembers of them. Set every time, so it is cleared too.
  if(kind<3)s.sprawl=fall
  // In company (crowd-talk.js): who has the word, round to the other with the head first and the shoulders after it, and hands free for it.
  const by=act?.with||0,says=act?.call>.1?act.call*(.35+.2*Math.sin(13*act.clock)):act?.mouth||0
  if(kind<3)pastime(s,size.seed,phase,speed,kind,by?(talk??0)*(1-by)+act.word*by:talk)
  else ride(s,size.seed,phase,act)
  if(act&&kind<3){
    s.point=act.point||0;s.film=act.film||0;s.sit=act.sit||0;s.brush=act.brush||0
    s.stamp=act.stamp||0;s.read=act.read||0;s.pocket=act.pocket||0;s.prop=act.prop||0;s.wave=act.wave||0;s.shuffle=act.shuffle||0;s.crouch=act.crouch||0;s.clock=act.clock||0
    s.carry=act.foot||0;s.apart=act.apart||0;s.left=act.left||0;s.right=act.right||0;s.easy=act.easy||0;s.tilt=act.tilt||0;s.tool=act.tool||0;s.work=act.work||0
    s.drink=act.drink||0;s.sip=act.sip||0;s.seat=act.seat||0;s.cam=act.cam||0;s.tow=act.tow||0;s.bed=act.bed||null;s.hold=act.hold||0;s.duck=act.duck||0;s.strap=act.strap||0;s.clap=act.clap||0;s.bell=act.bell||0;s.cheer=act.cheer||0;s.woe=act.woe||0;s.drill=act.drill||0;s.haul=act.haul||0;s.fuss=act.fuss||0;s.how=act.how;s.bowl=act.bowl||0;s.tray=act.tray||0;s.bask=act.bask||0;s.toast=act.toast||0;s.to=act.toward||0;s.kneel=act.kneel||0;s.thumb=act.thumb||0;s.fright=act.fright||0
    s.back=act.back||0;s.from=act.from||0;s.nerve=act.nerve||0;s.guard=act.guard||0;s.whistle=act.whistle||0;s.call=act.call||0
    const w=Math.min(1,Math.max(s.point,s.film,s.sit,s.brush,s.read,s.wave,s.apart,s.carry,s.tool,s.drink,s.seat,s.cam,s.tow,s.work,s.clap,s.bell,s.cheer,s.woe,s.thumb,s.pocket,s.drill,s.haul,s.fuss,s.bowl,s.bask,s.tray,s.guard,s.whistle,s.call,s.back)+(act.glance?1:0))
    if(w){s.goggles*=1-w;s.gloves*=1-w;s.look=(act.glance||0)/1.07}
    else if(speed>.34)s.look=0
    // The rider going by draws a look, on the pictures where a face can be made out.
    if(rich&&near&&act.notice&&!w)s.look+=(Math.max(-1.3,Math.min(1.3,act.eyes))/1.07*(speed>.34?.6:.85)-s.look)*act.notice
    s.twist=s.nod=s.laugh=0
    if(by)conversing(s,act,by,kind)
    // One who comes up fast, goes by close, lies in the snow or stops to ask: round to them, on every picture (folk.js mind()).
    // Right round over the shoulder if need be, and then the shoulders come with it; on a board the head starts from half way (crowd-pose.js).
    if(act.mind)round(s,act.eyes2,act.nod||0,act.mind,kind)
  }
  if(by&&kind===3)conversing(s,act,by,kind)
  // How they ski is kept above the shown-parts bits (folk.js PLOUGH, TUCK).
  const foot=kind===0&&s.carry
  pose(data,row,foot===1?2:kind,phase,foot?0:speed,edge,look[3]>>4,Math.min(down,.999),lie,size,s.rate,s.late,s)
  if(foot&&foot<1){
    // On foot, or between the two: the skis go from the shoulder down to the snow.
    pose(walking,0,2,phase,speed,0,0,0,0,size,0,0,{...s,carry:1})
    between(data,row,walking,foot)
  }
  // Somebody on foot in the skiers' batch (folk.js draw): skis and poles far down under the snow.
  if(bare||deck||act?.prop===11)for(const s of [-1,1])data[row+8*at(SKI,s)+5]=data[row+8*at(POLE,s)+5]=-9
  if(act?.haul)for(const s of [-1,1])data[row+8*at(POLE,s)+5]=-9
  // A boarder in the skiers' batch: the board that others carry there, flat under the boots.
  if(deck)data[row+8*TOOL+5]=.016
  if(act?.torch)data[row+8*HEAD+7]=1
  data.set(steady,row+SIZES)
  // In place of the buff: goggles pushed up on the helmet, and what the eyes are like.
  // Cloth moves on High and Ultra only (`rich`), by their speed and clock; the clock starts again where every wave does.
  // Those on foot and at a stop have a breeze that comes and goes. The skirt swings a little behind the hips.
  const moves=rich&&near,own=kind<2&&!foot?speed:.12*speed
  // What they hold (crowd-body.js): 1 a phone, 2 a map, 3 on what is never put away: shovel, broom, mug, camera, snowman, sledge, rescue sledge, wax bench, snowboard, cowbell, a thumb.
  const held=deck?11:act?.prop>2?act.prop:s.fuss>.3&&s.how==='snack'?15:s.film>.3||s.fuss>.3&&/radio|selfie/.test(s.how)?1:s.read>.3?s.prop:0
  data[row+SIZES+10]=held?-held:moves&&!down?own+(1-own)*(.13+.07*Math.sin(.3*phase)):0
  data[row+SIZES+55]=moves?Math.max(-1,Math.min(1,kind<2?.6*s.rate:.55*speed*Math.sin(phase)))*(1-Math.min(1,down)):0
  data[row+SIZES+27]=phase%(20*Math.PI)
  // The mouth goes with the beard: 0 or 1, and half of how far it is open. A buff slides down off the chin of whoever is in company.
  data[row+SIZES+11]+=.49*says
  // So does that of whoever eats or drinks.
  const free=Math.max(by,s.drink,s.bowl,/snack|cream/.test(s.how)?s.fuss:0)
  if(free&&data[row+SIZES+14]>.5)data[row+SIZES+14]=free<.98?1-.49*free:0
  if(m===finest){
    const at=row+SIZES
    data[at+19]=face[0];data[at+23]=face[1];data[at+31]=face[2];data[at+43]=face[4];data[at+47]=face[3];data[at+35]=face[5];data[at+51]=face[6]
    // The eyes go further round than the head.
    data[at+39]=.0052*Math.max(-1,Math.min(1,((act?.eyes||0)-s.look*1.07)*1.6))*(act?.notice||0)
  }
  if(kind>1&&goggled(look,size.seed))data[row+SIZES+14]=-.01-.99*trait(size.seed,56)
  if(act&&kind<3){(act.row??=new Float32Array(4*WIDTH)).set(data.subarray(row,row+4*WIDTH));act.rowed=fall?0:sort;act.high=size.height}
}
const walking=new Float32Array(4*WIDTH)
// Head and shoulders toward something, w of the way; `down` is how far the head goes down to it.
function round(s,to,down,w,kind){
  to=Math.max(-1.9,Math.min(1.9,to))
  s.look+=((to+(kind===1?.83:0))/.85-s.look)*w;s.twist+=(.43*to-.22*s.look-s.twist)*w;s.nod+=(down-s.nod)*w;s.goggles*=1-w;s.gloves*=1-w
}
function conversing(s,act,w,kind){
  const {laugh=0,nods=0,away=0,phone=0}=act
  round(s,act.toward-(kind===1?1.25:0),act.lower+.17*nods*Math.max(0,Math.sin(5.4*s.clock)),.9*w*(1-Math.max(away,phone)),kind)
  s.talk=w*Math.max(0,act.word);s.listen=w*Math.max(0,-act.word)
  for(const k of ['read','film','point','pocket','stamp','fuss'])s[k]*=1-w
  s.laugh=laugh;s.look-=.6*away*Math.sign(act.toward)
  if(phone){s.read=phone;s.prop=1}
  s.shift+=.5*s.talk*Math.sin(1.3*s.clock)
}
// Bones part of the way to another pose, w 0..1.
function between(out,o,to,w){
  for(let k=0;k<SIZES;k+=8){
    let dot=0,n=0
    for(let j=0;j<4;j++)dot+=out[o+k+j]*to[k+j]
    for(let j=0;j<8;j++){const v=j<4&&dot<0?-to[k+j]:to[k+j];out[o+k+j]+=(v-out[o+k+j])*w;if(j<4)n+=out[o+k+j]**2}
    n=Math.sqrt(n);for(let j=0;j<4;j++)out[o+k+j]/=n
  }
}
const still={same:0,rate:0,late:0,...idle()}
export function flush(meshes){
  for(const m of meshes){
    const {finest}=m.userData.crowd
    if(finest){
      // Filled since the last flush: upload. The count starts again with the next person.
      finest.castShadow=m.castShadow
      finest.count=finest.userData.next|0
      finest.userData.next=0
      m.parent.userData.finest=0
      upload(finest)
    }
    upload(m)
  }
}
const upload=m=>{if(m.count)m.instanceMatrix.needsUpdate=m.userData.crowd.bones.needsUpdate=true}
