// The ski clothes as High and Ultra draw them near the camera: a jacket and trousers whose folds were worked out as hanging
// cloth in two poses, standing and riding (art/outfit). Each point leans from the first shape to the second as the joints
// near it bend, and so do the baked folds; colours, dust and the weave are added in the shader.
import * as T from 'three'
import {unzlibSync} from 'fflate'
import {OUTFIT} from './outfit-mesh.js'
import {girth} from './looks.js'
import {grips,handBones} from './hands.js'

const THIGH=.444,UPPER=.325,{acos,min,max}=Math
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const at=Object.fromEntries(OUTFIT.bones.map((b,i)=>[b,i]))
const rest=OUTFIT.rest.map(m=>new T.Matrix4().set(m[0],m[3],m[6],m[9],m[1],m[4],m[7],m[10],m[2],m[5],m[8],m[11],0,0,0,1))
const unbind=rest.map(m=>m.clone().invert())
const tie=Object.fromEntries(Object.entries(OUTFIT.tie).map(([k,q])=>[k,new T.Quaternion(...q)]))

// ---- pictures and meshes, shared by every rider and never disposed
const pictures=Object.fromEntries(['a','b','shade','mark'].map(k=>[k,{value:null}]))
let waiting=null,sent=0
// Asks for the pictures; done when each has come or failed.
export const loadOutfit=()=>waiting??=Promise.all(Object.entries(pictures).map(([k,p])=>new Promise(done=>{
  const name=`outfit-${k}.webp`
  new T.TextureLoader().load(window.ALPINE_ASSETS?.[name]||'./assets/'+name,t=>{t.anisotropy=8;t.userData.shared=true;p.value=t;done()},undefined,done)
})))
// True once every picture is on the graphics card; one is sent a call.
export function outfitReady(renderer){
  if(typeof document==='undefined')return false
  const all=Object.entries(pictures)
  loadOutfit()
  if(sent===all.length)return true
  if(all[sent][1].value)renderer.initTexture(all[sent++][1].value)
  return false
}
const levels={}
function level(kind){
  if(levels[kind])return levels[kind]
  const L=OUTFIT[kind],n=L.points,raw=unzlibSync(Uint8Array.from(atob(L.data),c=>c.charCodeAt(0)));let from=0
  // Numbers lie column by column, some as the step from the one before.
  const read=(Type,size,count=n,steps=false)=>{
    const a=new Type(raw.slice(from,from+=count*size*Type.BYTES_PER_ELEMENT).buffer),out=new Type(count*size)
    for(let k=0;k<size;k++)for(let i=0,last=0;i<count;i++)out[i*size+k]=last=(steps?last:0)+a[k*count+i]
    return out
  }
  const metres=a=>Float32Array.from(a,x=>x*OUTFIT.step)
  const position=metres(read(Int16Array,3,n,true)),lean=metres(read(Int16Array,3,n,true)),uv=read(Uint16Array,2,n,true),index=read(Uint16Array,1,L.corners,true)
  const normal=read(Int8Array,3),paint=read(Uint8Array,1),skinIndex=read(Uint8Array,4),skinWeight=read(Uint8Array,4)
  // Below the belt the draped jacket stood a hand's width off the seat, like a skirt: drawn in, by the cord of a hem.
  const coat=new Set(['coat','bare'].flatMap(k=>[...index.subarray(L.ranges[k][0],L.ranges[k][0]+L.ranges[k][1])]))
  for(const i of coat){
    const k=min(1,max(0,(.02-position[3*i+1])/.16)),z=position[3*i+2]>0?1-.27*k:1
    for(const a of [position,lean]){a[3*i]*=1-.05*k;a[3*i+2]*=z}
    // and cut nearly level, without the long round tail.
    if(position[3*i+1]<-.12)position[3*i+1]=-.12+.45*(position[3*i+1]+.12)
  }
  return levels[kind]={ranges:L.ranges,position,lean,index,attributes:{
    normal:new T.BufferAttribute(normal,3,true),sheet:new T.BufferAttribute(uv,2,true),paint:new T.BufferAttribute(paint,1),
    skinIndex:new T.BufferAttribute(skinIndex,4),skinWeight:new T.BufferAttribute(skinWeight,4,true)}}
}
const shapes={}
// The clothes in one body shape, made of the named pieces.
export function outfitGeometry(kind,build,pieces){
  const key=[kind,build,...pieces].join()
  if(shapes[key])return shapes[key]
  const L=level(kind),g=shapes[key]=new T.BufferGeometry(),body=shapes[kind+build]??=girth({...L,skinIndex:L.attributes.skinIndex.array,skinWeight:L.attributes.skinWeight.array},OUTFIT.bones,rest,build)
  for(const k in body)g.setAttribute(k,body[k])
  for(const k in L.attributes)g.setAttribute(k,L.attributes[k])
  const own=pieces.map(p=>L.ranges[p]).filter(Boolean),index=new Uint16Array(own.reduce((n,r)=>n+r[1],0));let n=0
  for(const [start,count] of own){index.set(L.index.subarray(start,start+count),n);n+=count}
  g.setIndex(new T.BufferAttribute(index,1))
  g.userData.shared=true
  return g
}

// ---- the rider's bones, and those between trunk and limb that turn half as far
const right=vec(),up=vec(),thigh=vec(),side=vec(),q=new T.Quaternion(),turn=new T.Matrix4(),mirror=new T.Matrix4(),one=vec(1,1,1)
const HAND=17 // bones of a glove, named hand to thumb2 in the mesh
const share=(a,b,limit)=>max(-.25,min(1.5,(acos(max(-1,min(1,a.dot(b))))-limit[0])/(limit[1]-limit[0])))
class Frame extends T.Skeleton {
  constructor(rider){
    const helper=()=>{const b=new T.Bone();b.up=vec();return b},bones=OUTFIT.bones.map(b=>b==='body'?rider.body:b==='head'?rider.head:b==='brow'?rider.lens:null)
    for(const [k,s] of [[0,'L'],[1,'R']]){
      const p=rider.parts[k];['shin','knee','thigh'].forEach((b,i)=>bones[at[b+s]]=p.leg[i]);['fore','elbow','upper'].forEach((b,i)=>bones[at[b+s]]=p.arm[i])
    }
    super(bones.map(b=>b||helper()),unbind)
    this.rider=rider
    this.flexion=new Float32Array(OUTFIT.bones.length)
    this.hands=[0,1].map(()=>({grip:null,place:Array.from({length:HAND},()=>new T.Matrix4())}))
  }
  update(){
    const {rider,bones,flexion:f}=this,parent=rider.spinGroup.matrixWorld,body=rider.body,B=OUTFIT.bend
    const trunk=up.set(0,1,0).applyQuaternion(body.quaternion),pelvis=bones[at.pelvis]
    right.set(1,0,0).applyQuaternion(body.quaternion);thigh.set(0,0,0);pelvis.position.set(0,0,0)
    let sum=0
    for(const s of ['L','R']){
      const leg=bones[at['thigh'+s]],shin=bones[at['shin'+s]],arm=bones[at['upper'+s]],fore=bones[at['fore'+s]],hip=bones[at['hip'+s]],shoulder=bones[at['shoulder'+s]]
      const l=leg.up.set(0,1,0).applyQuaternion(leg.quaternion),a=arm.up.set(0,1,0).applyQuaternion(arm.quaternion)
      hip.position.copy(leg.position).addScaledVector(l,THIGH);shoulder.position.copy(arm.position).addScaledVector(a,UPPER)
      thigh.add(l);pelvis.position.addScaledVector(hip.position,.5)
      const hips=share(l,trunk,B.hip),knee=share(l,side.set(0,1,0).applyQuaternion(shin.quaternion),B.knee),arms=share(a,trunk,B.shoulder),elbow=share(a,side.set(0,1,0).applyQuaternion(fore.quaternion),B.elbow)
      f[at['hip'+s]]=hips;f[at['thigh'+s]]=(hips+knee)/2;f[at['knee'+s]]=f[at['shin'+s]]=knee
      f[at['shoulder'+s]]=arms;f[at['upper'+s]]=(arms+elbow)/2;f[at['elbow'+s]]=f[at['fore'+s]]=elbow
      sum+=hips;f[at.body]=(s==='L'?0:f[at.body])+(hips+arms)/4
    }
    f[at.pelvis]=sum/2
    const v=side.copy(trunk).multiplyScalar(.75).addScaledVector(thigh.normalize(),.25).normalize(),w=thigh.crossVectors(right,v).normalize()
    pelvis.quaternion.setFromRotationMatrix(turn.makeBasis(right.crossVectors(v,w),v,w))
    for(const s of ['L','R'])for(const [joint,from,limb] of [['hip',pelvis,'thigh'],['shoulder',body,'upper']]){
      const b=bones[at[joint+s]]
      b.quaternion.copy(from.quaternion).slerp(q.copy(bones[at[limb+s]].quaternion).multiply(tie[joint+s]),.5)
    }
    for(const b of [pelvis,...['hipL','hipR','shoulderL','shoulderR'].map(n=>bones[at[n]])])b.matrixWorld.multiplyMatrices(parent,turn.compose(b.position,b.quaternion,one))
    this.hands.forEach((hand,k)=>{
      const held=rider.held[k],grip=held||(rider.board?grips.rest:grips.pole),f=held?-1:1,s=k?1:-1,from=at[k?'handR':'handL']
      if(hand.grip!==grip)handBones(hand.grip=grip,hand.place)
      // On its pole a hand is turned round; the left one is a mirror image.
      turn.copy(rider.parts[k].glove.matrixWorld).multiply(mirror.makeScale(s*f,1,f))
      for(let j=0;j<HAND;j++)bones[from+j].matrixWorld.multiplyMatrices(turn,hand.place[j])
    })
    super.update()
  }
}

// ---- the cloth
const bendCode=`attribute vec3 lean;
uniform float flexion[${OUTFIT.bones.length}];
varying float vFlex;
`,bendUse=`vFlex=dot(skinWeight,vec4(flexion[int(skinIndex.x)],flexion[int(skinIndex.y)],flexion[int(skinIndex.z)],flexion[int(skinIndex.w)]));
vec3 transformed=position+lean*vFlex;`
const bent=code=>bendCode+code.replace('#include <begin_vertex>',bendUse)
// What the numbers in the mesh stand for: the cloth's colour, its second colour and how smooth it is.
const paints=c=>[
  [c.jacket,c.pants,.58],[c.pants,mixed(c.pants,'#05070a',.35),.62],[c.pack,mixed(c.pack,'#070a10',.55),.66],['#0d1117',c.deck,.70],[c.helmet,'#0b0d11',.34],
  ['#10141b','#1c2027',.42],['#12161d',c.deck,.66],[mixed(c.pants,'#10151d',.65),mixed(c.pants,'#c8d4de',.55),.9],[c.skin,c.skin,.52],['#0c0e12','#0c0e12',.95],['#1a212b',mixed(c.jacket,'#1a212b',.35),.72]]
const mixed=(a,b,t)=>new T.Color(a).lerp(new T.Color(b),t)
const PAINTS=11,SKIN=8
function cloth(c,flexion,fabric){
  const m=new T.MeshStandardMaterial({roughness:.6,metalness:0,side:T.DoubleSide}),list=paints(c)
  const u=m.userData.u={foldA:pictures.a,foldB:pictures.b,shadeMap:pictures.shade,markMap:pictures.mark,fabricMap:fabric,flexion:{value:flexion},
    base:{value:list.map(p=>new T.Color(p[0]))},second:{value:list.map(p=>new T.Color(p[1]))},gloss:{value:list.map(p=>p[2])},snow:{value:.42}}
  m.onBeforeCompile=source=>{
    Object.assign(source.uniforms,u)
    source.vertexShader=`attribute vec2 sheet;attribute float paint;
varying vec2 vSheet;flat varying int vPaint;varying mat3 vWorn;
`+bent(source.vertexShader).replace('#include <defaultnormal_vertex>','#include <defaultnormal_vertex>\nvSheet=sheet;vPaint=int(paint);vWorn=normalMatrix*mat3(skinMatrix);')
    source.fragmentShader=`uniform sampler2D foldA,foldB,shadeMap,markMap,fabricMap;
uniform vec3 base[${PAINTS}],second[${PAINTS}];uniform float gloss[${PAINTS}],snow;
varying vec2 vSheet;flat varying int vPaint;varying mat3 vWorn;varying float vFlex;
float speck(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(12.9,78.2)),dot(i+vec2(1,0),vec2(12.9,78.2)),dot(i+vec2(0,1),vec2(12.9,78.2)),dot(i+1.,vec2(12.9,78.2))))*43758.5);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
float inked(float m){float w=max(fwidth(m)*.7,.04);return smoothstep(.5-w,.5+w,m);}
`+source.fragmentShader.replace('#include <map_fragment>',`
      vec3 mark=texture2D(markMap,vSheet).rgb,shade=texture2D(shadeMap,vSheet).rgb;
      float trim=inked(mark.g),print=inked(mark.b),open=mix(shade.r,shade.g,clamp(vFlex,0.,1.));
      vec3 dye=mix(base[vPaint],second[vPaint],inked(mark.r));
      dye=mix(mix(dye,vec3(.012,.014,.018),trim),vec3(.80,.86,.84),print);
      bool flesh=vPaint==${SKIN};
      if(flesh)dye*=mix(vec3(1.),vec3(1.04,.70,.64),shade.b*.75);
      vec2 grains=vSheet*900.;float grain=mix(speck(grains)*.6+speck(grains*2.3)*.4,.5,smoothstep(.4,1.4,length(fwidth(grains))));
      // More than a dry day's: packed on in patches, as a fall leaves it.
      float lain=min(snow,.42)+max(0.,snow-.42)*(.3+1.6*speck(vSheet*16.));
      float dust=flesh?0.:smoothstep(1.,1.30,shade.b+lain+(grain-.5)*.55)*.85;
      dye=mix(dye*mix(.62,1.,open),vec3(.82,.88,.95),dust);
      if(!gl_FrontFacing)dye*=.35;
      diffuseColor.rgb=dye;
    `).replace('#include <normal_fragment_maps>',`
      normal=normalize(vWorn*mix(texture2D(foldA,vSheet).xyz*2.-1.,texture2D(foldB,vSheet).xyz*2.-1.,vFlex))*faceDirection;
      // The weave, only where a thread is wider than a pixel.
      vec2 wu=vSheet*52.;vec3 thread=texture2D(fabricMap,wu).xyz*2.-1.;
      float near=(1.-smoothstep(.02,.11,length(fwidth(wu))))*(1.-dust);
      if(near>0.){
        vec3 dpx=dFdx(-vViewPosition),dpy=dFdy(-vViewPosition),r1=cross(dpy,normal),r2=cross(normal,dpx);
        vec2 dux=dFdx(wu),duy=dFdy(wu);
        vec3 tu=r1*dux.x+r2*duy.x,tv=r1*dux.y+r2*duy.y;
        float sc=faceDirection*inversesqrt(max(max(dot(tu,tu),dot(tv,tv)),1e-24));
        normal=normalize(normal+(tu*thread.x+tv*thread.y)*sc*near*1.1);
      }
    `).replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(mix(gloss[vPaint],.42,trim),.95,dust);')
      .replace('#include <aomap_fragment>',`
      reflectedLight.indirectDiffuse*=open;reflectedLight.indirectSpecular*=open;
    `).replace('#include <opaque_fragment>',`
      outgoingLight+=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.)*(diffuseColor.rgb*.25+vec3(.023,.03,.041))*open;
      #include <opaque_fragment>
    `)
  }
  return m
}
// Which mesh is drawn: low on Ultra, lite on High (world.js detail()).
export const outfitKind={now:'lite'}
// The pieces a rider has on: no pack, a scene's bare face under the helmet, or no helmet either.
export const worn=r=>[...r.colors.pack==='#ffffff'?['bare']:['coat','pack','harness'],'sleeves','trousers','gloveL','gloveR','hood',...r.bare?[]:['helmet','goggles','pads'],...r.face?[]:['face','buff']]
// The mesh a rider wears.
export function wear(rider,kind,fabric){
  const frame=new Frame(rider),mesh=new T.SkinnedMesh(outfitGeometry(kind,rider.look.build|0,worn(rider)),cloth(rider.colors,frame.flexion,fabric))
  mesh.castShadow=mesh.receiveShadow=true
  mesh.frustumCulled=false
  rider.spinGroup.add(mesh)
  mesh.bind(frame,new T.Matrix4())
  const depth=mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  depth.onBeforeCompile=source=>{source.uniforms.flexion={value:frame.flexion};source.vertexShader=bent(source.vertexShader)}
  return mesh
}
