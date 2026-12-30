import {treeCards} from './tree-cards.js'
import {spruceProfileGLSL,spruceJointGLSL} from './spruce-growth.js'
import * as T from 'three'
import {vec,group,put,disposeTree,TAU} from './mesh.js'
import {random,clamp,mix,smooth} from './trails.js'
import {FOOT} from './tree-foot-mesh.js'
import {lightSets,sunGLSL,sunShade,sunVector,resortCharacter,bindForestWell} from './alpine.js'
import {windGLSL,shelter} from './wind.js'
import {cable,dragLine} from './chairlift.js'
import {keepClear,kept} from './folk.js'
import {contact} from './solids.js'
import {siteOf,inSite} from './shore-sites.js'
import {drawnGround} from './homestead.js'
import {gondolaClear} from './gondola.js'
import {cloudLightGLSL} from './living-light.js'
import {boughArt,cardArt,crownForm,habit,leaderHeight} from './tree-forms.js'
const {abs,min,max,sin,cos,round,floor,atan2,exp,pow,hypot}=Math

// A conifer is a damped cantilever. Its natural sway frequency falls with
// height (about 1.2 Hz at 5 m, 0.6 Hz at 10 m and 0.35 Hz at 20 m) and the
// push on the crown grows with the square of the wind speed. Branches are
// lighter and move two to four times faster than the trunk.
const swayGLSL=windGLSL+`
vec2 treeBend(vec2 root,float h,float k,float open){
  float sp=windAt(root)*mix(${shelter.toFixed(3)},1.,open);
  float f=6.2832*(.095+5.1/max(h,2.5));
  float phase=root.x*.37+root.y*.21;
  float push=sp*sp*.00042*h;
  float along=push*(1.+.55*sin(f*windTime+phase)+.18*sin(f*2.31*windTime+phase*1.7));
  float across=push*.26*sin(f*.93*windTime+phase+1.3);
  return (windDir*along+vec2(-windDir.y,windDir.x)*across)*k*k;
}`
// Bend a material in world space. Billboards carry their tree in `bend`;
// instanced crowns and trunks read it from the instance matrix.
function sway(material,uniforms,instanced,canopy='',shadow=false,silver=false){
  const volume=canopy==='crown'||canopy==='trunk'
  const colourCanopy=canopy==='crown'||canopy==='grove'
  material.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    // Firs below the sun line are near-black against the lit range, their
    // snow loads blue. A crown that stands up into the sun is gold from the top.
    const richer=colourCanopy?'varying float vGrove;\n':''
    if(!shadow)s.fragmentShader=(colourCanopy?'uniform vec4 forestCharacter;uniform vec2 snowSun;varying float vLit;\n':'')+richer+'uniform vec3 treeShade,treeSun;uniform float deepen,needleDetail;uniform vec4 liveRange;varying float vSun,vCloud;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      #ifdef USE_MAP
        // Use the painted needles' existing luminance, not another texture.
        // Only distinctly green texels qualify: loaded snow, ice-blue tips
        // and bare winter branches keep their original colour and coverage.
        if(needleDetail>0.${silver&&canopy==='grove'?'&&vMapUv.x<.75':''}){
          vec3 atlas=sampledDiffuseColor.rgb;
          float green=min(atlas.g-atlas.r,atlas.g-atlas.b);
          float needles=smoothstep(.008,.032,green);
          float depth=mix(.60,1.10,smoothstep(.023,.23,atlas.g));
          vec3 pine=vec3(depth*.92,depth*1.10,depth*.89);
          diffuseColor.rgb*=mix(vec3(1.),pine,needles*needleDetail);
          ${colourCanopy?`float coolNeedles=(1.-smoothstep(.064,.245,dot(atlas,vec3(.26,.56,.18))))
            *smoothstep(.013,.069,max(atlas.g,atlas.b)-atlas.r);
          vec3 stand=mix(vec3(.75,.85,.83),vec3(1.12,1.08,.93),vGrove);
          diffuseColor.rgb*=mix(vec3(1.),stand*forestCharacter.rgb,max(needles,coolNeedles));`:''}
        }
 ${colourCanopy?`
        // Snow takes the light of its side of the tree: warm in the sun, blue
        // away from it. Needles only darken.
        float lying=smoothstep(.16,.42,min(sampledDiffuseColor.r,sampledDiffuseColor.g));
        ${canopy==='crown'?`
          if(vTreeSurface>.5){
            float arc=clamp((fract(vMapUv.x*4.)-.076)/.848,0.,1.);
            float along=clamp((vMapUv.y-.038)/.42,0.,1.);
            float roof=smoothstep(.06,.92,arc);
            float arch=sin(3.141593*along);
            // Contact darkens the loaded needles under the middle. The
            // exposed shoulders keep soft light and fine broken ice grains.
            float contact=(1.-smoothstep(.03,.65,arc))*arch;
            vec2 pos=vec2(along,arc)+vec2(vGrove,.23*vGrove);
            float rime=sin(53.*pos.x+29.*pos.y+1.4*sin(38.*pos.y-16.*pos.x))
              *sin(41.*pos.y-37.*pos.x+1.8*sin(19.*pos.x+23.*pos.y));
            float grain=1.+.047*rime*(1.-smoothstep(.035,.13,max(fwidth(along),fwidth(arc))));
            diffuseColor.rgb*=mix(vec3(.69,.77,.87),vec3(1.06,1.045,1.02),roof)
              *(.85+.15*arch)*(1.-.42*contact)*grain;
          }else if(!gl_FrontFacing&&vMapUv.y<.5){
            // Show actual painted needles on the underside rather than a
            // floor/step random screen of green speckles replacing them.
            diffuseColor.rgb*=mix(vec3(.60,.65,.65),vec3(.43,.53,.64),lying);
            lying*=.24;
          }
        `:''}
        float side=mix(.5,vLit,snowSun.x);
        diffuseColor.rgb*=mix(vec3(mix(.72,1.18,side)),mix(vec3(.60,.73,.90),vec3(1.16,1.12,1.04),side),lying)${canopy==='grove'?silver?'*mix(vec3(.97,1.04,.90),vec3(1.),step(.75,vMapUv.x))':'*vec3(.97,1.04,.90)':''};`:''}
      #endif
      ${canopy==='trunk'?`{
        // Interpolate the radial vector, not its angle: atan's seam then
        // goes through a periodic lattice and cannot weave a stripe around
        // the back. Long split plates meander as the bark grows upwards.
        vec2 radial=length(vBark.xy)>.001?normalize(vBark.xy):vec2(1.,0.);
        float height=vBark.z,wrap=atan(radial.y,radial.x)*5.09295818;
        float bow=barkGrain(vec2(wrap*.125,height*.49),4.);
        float run=wrap+1.74*(bow-.5);
        vec2 grain=vec2(run,height*.45+.46*bow);
        float body=barkGrain(grain,32.);
        float flake=barkGrain(vec2(run*2.+.79*body,height*1.47),64.);
        float crack=abs(body-.46+.22*(flake-.5));
        float footprint=max(fwidth(grain.y),min(.8,length(fwidth(radial))*5.1));
        float detail=1.-smoothstep(.42,1.10,footprint);
        float fissure=(1.-smoothstep(.020,.085+.11*footprint,crack))*detail;
        float grainEdge=smoothstep(.46,.72,body)*(.4+.60*flake);
        vec3 rib=mix(vec3(.052,.035,.023),vec3(.143,.103,.065),.29+.71*body);
        diffuseColor.rgb=rib*(.78+.40*grainEdge-.59*fissure);
        float frost=smoothstep(.85,1.28,vBark.w+.37*(flake-.28)+.43*(body-.41));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.49,.52,.55),frost*.46)*clamp(vColor.g/.065,.35,1.);
        // The snow packed round the foot is in the same mesh, and far lighter than any bark.
        // It takes the evening's blue once, below, as the ground does: not the boughs' share on top.
        diffuseColor.rgb=mix(diffuseColor.rgb,vColor.rgb*mix(vec3(.92,.96,1.02)*dot(treeShade,vec3(.3,.6,.1))/treeShade,vec3(1.),vSun),smoothstep(.17,.26,vColor.g));
      }`:''}
      diffuseColor.rgb*=mix(1.,smoothstep(.0,.3,dot(diffuseColor.rgb,vec3(.34))),deepen*(1.-vSun))*mix(treeShade,treeSun,vSun);
      diffuseColor.rgb*=vCloud*mix(vec3(1.),mix(vec3(.70,.79,.93),vec3(1.12,1.05,.94),vSun),liveRange.x);`)
    if(canopy==='crown')s.fragmentShader=`varying float vTreeSurface;${shadow?'':`varying vec3 vCap;
      float capHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float capGrain(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 e=vec2(0.,1.);
        return mix(mix(mix(capHash(i),capHash(i+e.yxx),f.x),mix(capHash(i+e.xyx),capHash(i+e.yyx),f.x),f.y),
          mix(mix(capHash(i+e.xxy),capHash(i+e.yxy),f.x),mix(capHash(i+e.xyy),capHash(i+1.),f.x),f.y),f.z);}`}
      `+s.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
        vec4 sampledDiffuseColor=vTreeSurface>.5?vec4(.91,.96,1.,1.):texture2D(map,vMapUv);
        ${shadow?'':`if(vTreeSurface>.5){
          // The snow on a bough lies in clumps along its twigs: the rim crumbles, and needles stick out between them.
          vec4 spray=texture2D(map,vMapUv);
          float heap=capGrain(vCap*2.6),lump=capGrain(vCap*8.),crumb=capGrain(vCap*31.);
          float across=abs(2.*clamp((fract(vMapUv.x*4.)-.076)/.848,0.,1.)-1.),tip=sin(3.141593*clamp((vMapUv.y-.038)/.42,0.,1.));
          float rim=smoothstep(.4,.6,min(across*1.25,tip)+.95*(lump-.5)+.7*(crumb-.5));
          float lies=smoothstep(.5,.62,.5*heap+.36*lump+.22*crumb+.3*(spray.a-.6)-.05);
          vec3 heaped=sampledDiffuseColor.rgb*(.38+.3*heap+.36*lump+.22*crumb);
          sampledDiffuseColor=vec4(mix(spray.rgb,heaped,lies),rim*max(lies,spray.a));
        }`}
        diffuseColor*=sampledDiffuseColor;
      #endif
    `)
    if(canopy==='grove')s.fragmentShader='uniform sampler2D bareMap;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      // Larches and snags keep their old picture, the last column of its atlas.
      vec4 sampledDiffuseColor=vMapUv.x<.75?texture2D(map,vec2(vMapUv.x*4./3.,vMapUv.y)):texture2D(bareMap,vMapUv);
      diffuseColor*=sampledDiffuseColor;`)
    // Bare twigs are finer than a pixel: they cover as much of it as they fill, not all or nothing.
    if(canopy==='grove'&&!shadow)s.fragmentShader=s.fragmentShader.replace('#include <alphatest_fragment>',`
      float twigs=smoothstep(.03,.62,diffuseColor.a);
      if(vMapUv.x>.75)diffuseColor.a=1.;
      #include <alphatest_fragment>
      if(vMapUv.x>.75){diffuseColor.a=twigs;if(twigs<.02)discard;}`)
    if(canopy==='trunk'&&!shadow)s.fragmentShader=`varying vec4 vBark;
      float barkHash(vec2 p,float period){p.x=mod(p.x,period);return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float barkGrain(vec2 p,float period){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(barkHash(i,period),barkHash(i+vec2(1.,0.),period),f.x),mix(barkHash(i+vec2(0.,1.),period),barkHash(i+1.,period),f.x),f.y);}
      `+s.fragmentShader
    if(canopy){
      // A near tree is a crown, and only a card further on or behind the
      // skier. The two trade coverage, in the shadow as well, so neither
      // appears from one frame to the next.
      s.fragmentShader='varying float vTreeCoverage;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',`
        #include <alphatest_fragment>
        ${shadow?`if(vTreeCoverage<1.){
          // Shadow maps have no multisampling. Keep tiny threshold
          // variation in the depth pass only, where the PCF filters it.
          vec2 cell=mod(floor(gl_FragCoord.xy),4.);
          float pattern=mod(2.*cell.x+3.*cell.y,4.)*4.+mod(cell.x+2.*cell.y,4.);
          if(vTreeCoverage<(pattern+.5)/16.)discard;
        }`:`if(vTreeCoverage<1.){
          diffuseColor.a*=vTreeCoverage;
          if(diffuseColor.a<.005)discard;
        }`}
        `)
    }
    const plain=!canopy&&!shadow&&!!material.map
    s.vertexShader=swayGLSL+(canopy?spruceProfileGLSL:'')+(canopy?`uniform float foliageRider,foliageReach;
${uniforms.foliageView?`uniform vec3 foliageView;
// An open mountain is crossed in every direction: this far round the rider, and back to a card only behind the camera.
float nearTree(vec2 p){p-=vec2(foliageView.x,-foliageRider);
  return (1.-smoothstep(foliageReach-14.,foliageReach-1.,length(p)))*smoothstep(-15.5,-8.8,dot(p,foliageView.yz));
}`:`float nearTree(vec2 p){float ahead=-p.y-foliageRider;
  // Seat the entire overlap inside the CPU instance window. Neither
  // representation can pop when the last instance buffer refreshes.
  return (1.-smoothstep(foliageReach-14.,foliageReach-1.,ahead))*smoothstep(-15.5,-8.8,ahead);
}`}
`+(shadow?'':`uniform vec3 sunSide;
float litSide(vec3 v){return smoothstep(-.75,.8,dot(normalize(v.xz+.0001),sunSide.xz)+.25*length(v.xz));}
`):'')+(shadow?'':sunGLSL+cloudLightGLSL+'varying float vSun,vCloud;\n')+
      (canopy?'varying float vTreeCoverage;\n'+(shadow||canopy==='trunk'?'':'varying float vLit;\n')+(canopy==='trunk'&&!shadow?'varying vec4 vBark;\n':''):'')+
      (instanced?'attribute float open;\n':'attribute vec4 bend;\n'+(canopy?'attribute float crowned;\n':''))+s.vertexShader.replace('#include <project_vertex>',instanced?`
      ${volume?'vTreeCoverage=nearTree(instanceMatrix[3].xz);':''}
      ${shadow||!volume?'':canopy==='crown'?`vLit=litSide(mat3(instanceMatrix)*vec3(position.x,0.,position.z));`:`{
        vec2 disk=length(position.xz)>.00001?normalize(position.xz):vec2(1.,0.);
        vec3 round=normalize(mat3(instanceMatrix)*vec3(disk.x,0.,disk.y));
        vBark=vec4(disk,transformed.y*length(instanceMatrix[1].xyz)+instanceMatrix[3].x,-dot(round.xz,windDir));
      }`}
      vec4 mvPosition=instanceMatrix*vec4(transformed,1.);
      {
        vec2 root=instanceMatrix[3].xz;
        float h=length(instanceMatrix[1].xyz);
        float reach=length(position.xz)*h;
        float sp=windAt(root)*mix(${shelter.toFixed(3)},1.,open);
        float g=gustAt(root);
        float f=6.2832*(.095+5.1/max(h,2.5));
        float n=root.x*.72+root.y*.13+position.x*41.+position.z*23.;
        ${volume?`mvPosition.xz=root+spruceProfile(mvPosition.xz-root,h,position.y,open,windDir)+windDir*(.035*h*open*position.y);`:''}
        mvPosition.xz+=treeBend(root,h,position.y,open);
        mvPosition.xz+=windDir*reach*sp*(.0042+.0052*g)*(.62+.38*sin(f*2.6*windTime+n));
        mvPosition.y+=reach*(.011+.0047*sp+.026*g)*sin(f*3.1*windTime+n+position.y*16.);
      }
      ${shadow?'':'vSun=sunReach(mvPosition.xyz);vCloud=mix(1.,cloudTransmission(instanceMatrix[3].xz),.83);'}
      mvPosition=modelViewMatrix*mvPosition;${plain?'vNear=smoothstep(2.6,4.4,-mvPosition.z);':''}
      gl_Position=projectionMatrix*mvPosition;`:`
      vec4 mvPosition=vec4(transformed,1.);
      ${canopy?'vTreeCoverage=1.-crowned*nearTree(bend.xy);':''}${canopy&&!shadow?'vLit=.48+.3*clamp(dot(normalize(position.xz-bend.xy),sunSide.xz),-1.,1.);':''}
      ${canopy==='grove'?`if(uv.x<.75)mvPosition.xz=bend.xy+spruceProfile(mvPosition.xz-bend.xy,bend.z,step(.5,fract(uv.y*2.)),bend.w,windDir);`:''}
      mvPosition.xz+=treeBend(bend.xy,bend.z,step(.5,fract(uv.y*2.)),bend.w);
      ${shadow?'':'vSun=sunReach(mvPosition.xyz);vCloud=mix(1.,cloudTransmission(bend.xy),.83);'}
      mvPosition=modelViewMatrix*mvPosition;${plain?`vNear=smoothstep(2.6,4.4,-mvPosition.z);
      // Where a crown has grown round it, its flat picture steps back.
      if(foliageReach>0.&&bend.z>2.6&&uv.x<.75)vNear*=smoothstep(18.,24.,distance(bend.xy,cameraPosition.xz));`:''}
      gl_Position=projectionMatrix*mvPosition;`)
    // Without the soft fade of the full crowns, what is at the lens wears away to nothing.
    if(plain){
      s.vertexShader='varying float vNear;uniform float foliageReach;\n'+s.vertexShader
      s.fragmentShader='varying float vNear;\n'+s.fragmentShader.replace('#include <alphatest_fragment>','diffuseColor.a*=vNear;\n#include <alphatest_fragment>')
    }
    if(canopy==='crown'){
      s.vertexShader=(shadow?'':richer)+'uniform vec4 forestCharacter; attribute vec4 needleForm; attribute float twig,treeSurface; varying float vTreeSurface;'+(shadow?'':'varying vec3 vCap;')+'\n'+s.vertexShader
        .replace('#include <uv_vertex>',`
          #include <uv_vertex>
          // Change dusting on individual whorls, without shifting the UV
          // island or sampling the neighboring bough view.
          float tile=floor(vMapUv.x*4.);
          float joint=sin(twig+needleForm.w*6.+needleForm.y*3.7);
          float bias=needleForm.z+.46*joint+forestCharacter.w;
          float snowTile=clamp(tile+floor(.5+bias),0.,3.);
          vMapUv.x+=.25*(snowTile-tile);
          vTreeSurface=treeSurface;
          ${shadow?'':'vGrove=needleForm.w;'}
        `).replace('mvPosition=modelViewMatrix*mvPosition;',`${shadow?'':`vCap=mat3(instanceMatrix)*position;
      // Boughs between the lens and the rider thin out; their shadows stay.
      vTreeCoverage*=smoothstep(3.4,5.,-(viewMatrix*vec4(mvPosition.xyz,1.)).z);`}
      mvPosition=modelViewMatrix*mvPosition;`).replace('#include <begin_vertex>',`
          #include <begin_vertex>
          float lowBranch=1.-smoothstep(.32,.92,position.y);
          ${spruceJointGLSL}
          transformed.xz*=mix(1.+.20*needleForm.y,needleForm.x,lowBranch);
          transformed.y+=.15*needleForm.y*sin(position.y*3.14159265);
          transformed.y-=.082*max(0.,forestCharacter.w)*length(position.xz)*lowBranch;
        `)
    }else if(canopy==='trunk'){
      s.vertexShader='attribute float treeLeader;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        transformed.y*=treeLeader;
        float snapped=1.-step(.93,treeLeader);
        transformed.y+=snapped*.014*smoothstep(.90,.983,position.y)
          *dot(normalize(position.xz+.0001),vec2(.62,.78));
      `)
    }else if(canopy==='grove'&&!shadow){
      s.vertexShader=richer+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vGrove=.50+.26*sin(.072*bend.x+.035*bend.y)+.18*sin(.035*bend.x-.116*bend.y);
      `)
    }
  }
  if(canopy)material.customProgramCacheKey=()=>`foliage-${canopy}-${shadow?'depth':'surface'}${uniforms.foliageView?'-open':''}${silver?'-silver':''}`
  return material
}
// Edges by multisampling. The picture's own alpha stays whole, or the page
// behind the canvas would shine through every half-covered needle.
const soften=m=>Object.assign(m,{alphaToCoverage:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.ZeroFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor})
const hash=(a,b)=>{const v=sin(a*12.9898+b*78.233)*43758.5453;return v-floor(v)}

// Each bough carries two views rendered from the same needle structure.
// The outstretched branch, dropped tips and top crust follow a radial
// skeleton with irregular whorls, holes and a different tilt at every tip.
function crown(type){
  const rand=random(951+type*4231)
  const pos=[],uv=[],col=[],idx=[]
  const load=[1.48,.56,2.24,.94][type]
  const shape=[1,.91,1.09,.86][type]
  const start=[.080,.105,.066,.165][type]
  const leanX=(rand()-.5)*.031
  const leanZ=(rand()-.5)*.031
  const startAt=t=>vec(leanX*t*t,t,leanZ*t*t)
  const face=(a,b,c,d,tile,top,light,shade)=>{
    const i=pos.length/3
    const s=.25*tile,t=top?0:.5
    for(const v of [a,b,c,d])pos.push(v.x,v.y,v.z)
    uv.push(s+.002,t+.005,s+.248,t+.005,s+.248,t+.495,s+.002,t+.495)
    idx.push(i,i+1,i+2,i,i+2,i+3)
    for(const k of [shade,light,light,shade])col.push(k,k*.964+.026,k*.805+.185)
  }
  let theta=rand()*TAU
  for(let h=start;h<.98;h+=.03+rand()*.024){
    const count=round(4.8-h*1.18+rand()*1.42)
    const l=shape*(.256*pow(1-h,.754)+.006)*(.77+.37*rand())
    theta+=1.54+rand()*.93
    for(let j=0;j<count;j++){
      if(rand()<.066)continue
      const angle=theta+TAU*j/count+(rand()-.5)*.53
      const x=cos(angle),z=sin(angle)
      const length=l*(.78+.34*rand())
      const tilt=rand()*.33-.112+h*.184-.062*load*(1-h)
      const end=vec(x*length,length*tilt,z*length)
      const offset=startAt(h+(rand()-.5)*.041)
      const tile=clamp(round(load+(rand()-.5)*1.86),0,3)
      const intensity=(.82+rand()*.23)*(.93+.31*x-.116*z)
      const occlusion=.21+.47*h
      const point=(u,v,top)=>{
        const px=offset.x+u*end.x,py=offset.y+u*end.y,pz=offset.z+u*end.z
        if(top){
          const side=(.50-v)*.65*length
          return vec(px-side*z,py-length*.27*u+side*.19,pz+side*x)
        }
        return vec(px,py+length*((v-.69)*.671-.17*u),pz)
      }
      face(point(0,0),point(1,0),point(1,1),point(0,1),tile,false,intensity,intensity*occlusion)
      if(h<.88)face(point(0,0,true),point(1,0,true),point(1,1,true),point(0,1,true),tile,true,intensity*.91,intensity*occlusion)
    }
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(col,3))
  g.computeBoundingSphere()
  return g
}
const grove=(x,z)=>.50+.26*sin(.072*x+.035*z)+.18*sin(.035*x-.116*z)
export function dressCrown(t){
  const cluster=grove(t.x,-t.d),vary=hash(t.x+.19,t.d-.16),spindly=hash(t.d+4.3,t.x-.61)
  // Neighbors share some shelter and snow, but independent age and habit
  // keep adjacent trees from repeating the same crown.
  return [.91+.16*cluster+.07*vary-.084*t.e,
    .69*(spindly-.5)+.46*(cluster-.5),
    .78*(cluster-.5)+1.12*(hash(t.x-5,t.d+1)-.5)-.51*t.e,
    .83*cluster+.17*vary]
}
// The trunk, and at its foot the roots and packed snow of art/tree-foot.py: one mesh, so that they cost no draw of their own.
function stem(){
  const pole=new T.CylinderGeometry(.0021,.0124,.99,8,7,false).translate(0,.49,0).toNonIndexed(),g=new T.BufferGeometry()
  const read=(k,Kind)=>new Kind(Uint8Array.from(atob(FOOT[k]),q=>q.charCodeAt(0)).buffer),shade=read('shade',Uint8Array)
  // Trees stand .044 of their height deep (scatter below).
  const foot={position:Float32Array.from(read('position',Int16Array),(v,i)=>v*FOOT.step+(i%3===1?.044:0)),normal:Float32Array.from(read('normal',Int8Array),v=>v/127)}
  for(const k in foot){
    const a=pole.attributes[k].array,all=new Float32Array(a.length+foot[k].length);all.set(a);all.set(foot[k],a.length)
    g.setAttribute(k,new T.BufferAttribute(all,3))
  }
  const own=pole.attributes.position.count,snowFrom=own+FOOT.parts[1][0]
  const attr=g.attributes.position
  const color=[]
  for(let i=0;i<attr.count;i++){
    const a=Math.atan2(attr.getZ(i),attr.getX(i))
    const band=1+.28*sin(a*2.79+attr.getY(i)*6.78)+.15*cos(i*1.271)
    const dim=i<own?1:.35+.65*shade[i-own]/255
    if(i<snowFrom)color.push(.103*band*dim,.073*band*dim,.059*band*dim)
    else color.push(.86*dim,.9*dim,.97*dim)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(color,3))
  return g
}
// Atlas slots: 3 is a bare winter larch and 7 a dead snag; the rest are
// spruce from a light dusting (2, 5, 1) to fully laden (0, 4, 6). On a run
// that has not seen snow for days the firs have shed theirs and stand dark,
// as in a photo of a sunny piste. Larch is the tree-line tree of the Alps;
// none grow wild on the Norwegian coast or in the Andes here.
export const LARCH=3,SNAG=7
const larches={vento:.15,arolla:.2,kestrel:.09,asahi:.08,lumiere:.17,boreal:0,tasman:.03,cairn:.03,condor:0}
const laden=[0,4,6,1,4,6,0,2],dusted=[2,5,1,2,5,0,1,0]
export const bare=tx=>tx===LARCH||tx===SNAG
export function species(c,r,q,row,e){
  // The high-snow grove reuses the two existing bare-card slots, now its own
  // silver trunks and split birches. Existing resorts keep their stock art.
  if(c.m.id==='ildervale'&&q<.84-.30*e)return r<.60?LARCH:SNAG
  const own=c.look?.trees // (piste-looks.js)
  if(q<(own&&larches[c.m.id]!==0?own[0]:(larches[c.m.id]??.06)*(row?1:.5)*(1+e)))return LARCH
  if(q>1-(own?own[1]*(.6+.8*e):(.025+.09*e)*(row?1:.25)))return SNAG
  return ((own?own[2]:c.m.snow>23||c.m.weather===3)?laden:dusted)[floor(8*r)]
}
function scatter(c,d0,line,keep,ground=drawnGround(c)){
  const density=c.m.forest*(c.tuning.trees/100)
  const rng=random(Math.floor(c.seed*620+d0*53))
  const shore=siteOf(c),result=[],drag=dragLine(c),nodes=line?.nodes,side=line?.side,top=nodes?-nodes[0].z:0,foot=nodes?-nodes.at(-1).z:0
  // How far out from the piste edge the cable runs at d, from tower to tower.
  const out=d=>{
    let i=1
    while(i<nodes.length-1&&-nodes[i].z<d)i++
    const a=nodes[i-1],b=nodes[i],t=clamp((d+a.z)/(a.z-b.z))
    return side*(mix(a.x,b.x,t)-c.center(d))-c.half(d)
  }
  function tree(d,dx,h,tx,glow,near,planted=false){
    // Keep a break in the forest for the moving cable and its carriers, on
    // the lift's side of the run (lift-plan.js), from station to station.
    if(nodes&&d>top-8&&d<foot+8&&side*dx>c.half(d)+.5&&side*dx<c.half(d)+out(d)+6.7)return
    if(drag&&d>drag.d0-5&&d<drag.d1+5&&Math.abs(c.center(d)+dx-drag.at(d))<5.5)return
    const x=c.center(d)+dx
    // A high centre of gravity allows slender trees to bend slightly.
    const rot=atan2(dx,29)*.93+(rng()-.5)*.48
    let width=(.9+rng()*.38)*(tx===5?.95:1)
    let sway=h*(rng()-.5)*.047
    const facing=rng()<.52?-1:1
    // Toward the tree line the forest opens into scattered, stunted trees.
    // Years of prevailing wind leave them leaning and thin on the windward
    // side. The planted group by the summit station is sheltered.
    const e=planted?0:c.exposure(d)
    let lean=0
    if(e>0){
      if(hash(d,dx)<e*.66)return
      h*=1-.5*e*(.7+.6*hash(dx,d))
      width*=1-.16*e
      sway+=c.wind.dx*h*.035*e
      lean=c.wind.dz*h*.035*e
    }
    // The carriers hang from straight spans between towers, so on a tight
    // bend the cable cuts the corner. Measure each crown against the real
    // span and both chair tracks, not against the curved piste edge.
    if(nodes&&d>top-22&&d<foot+22){
      let i=1
      while(i<nodes.length-1&&-nodes[i].z<d)i++
      const a=nodes[i-1],b=nodes[i],t=clamp((d+a.z)/(a.z-b.z))
      if(abs(x-mix(a.x,b.x,t))<2.32+1.75+min(3.4,.27*h*width))return
    }
    // Nor in the bottom station, the drag queue or over anyone standing at the piste side, crown and all.
    if(kept(keep,x,d,min(3,.2*h*width)))return
    // Nor through a chalet, a cannon or a rock the scenery stands here (scenery.js clearOf).
    if(keep.solids?.some(o=>abs(o.d-d)<o.R+3&&contact(o,x,d,clamp(.2*h*width,.4,2.5))))return
    if(gondolaClear(c,x,d,h,min(3,.2*h*width)))return
    if(shore&&inSite(shore,x,d,h*.23*width))return
    const y0=ground(x,-d),y=y0-max(h*.044,.17)
    // Nor on a rock wall, where nothing holds a root.
    const steep=near?0:hypot(ground(x+1.5,-d)-y0,ground(x,-d-1.5)-y0)/1.5
    if(steep>1.2)return
    // Bare trees stay cards up close: they have no boughs to grow.
    result.push({x,y,d,h,width,rot,sway,lean,facing,near:near&&h>2.6&&!bare(tx),close:near&&h>2.6,steep,tx,glow,e})
  }
  for(const side of [-1,1]){
    if(d0<0&&density>.25){
      for(const [d,offset,h,tx] of [[8,1.9,13.5,1],[13,3,11.2,0],[16.8,2.5,6.3,4],[23,6,9.4,0],[29,2,5.1,6],[42,4,10,2],[49,1.8,5.5,1]]){
        const distance=d+(side<0?6:0)
        tree(distance,side*(c.half(distance)+offset),h,c.m.id==='ildervale'?(d%2<1?LARCH:SNAG):tx,1.08,true,true)
      }
    }
    for(let row=0;row<7;row++){
      const count=round((row===0?18:row<5?27:21)*density)
      for(let j=0;j<count;j++){
        let d=d0+rng()*90
        if(d<2||d>c.length+193||d<30&&row<1)continue
        const clear=sin(c.seed+d*.032+side*2.7)+cos(c.seed*.31+d*.074+row*.774)
        if(d>65&&clear>1.17&&row<4)continue
        if(d>c.length-53&&d<c.length+46&&row<=1)continue
        let lateral=2.03+row*5+rng()*(row?10:6)
        // Back from the piste they stand in groups with open snow between, round the first that took root.
        if(row>1){
          const a=floor(d/17),b=floor(lateral/13),to=(a+.2+.6*hash(a+side*3.1,b))*17,out=(b+.2+.6*hash(b+5.7,a*side))*13
          d=clamp(mix(d,to,.52),max(d0,2),d0+89.9);lateral=max(2.03+row*5,mix(lateral,out,.52))
        }
        const offset=(c.half(d)+lateral)*side
        const size=((row?4.65:3.58)+rng()*(row?10.91:8.67))*(c.look?.tall??1)
        const tx=species(c,rng(),rng(),row,c.exposure(d)),young=c.m.id==='ildervale'?LARCH:c.m.snow>23||c.m.weather===3?4:5
        const intensity=(.68+rng()*.55)*(tx===SNAG?.86:1)
        tree(d,offset,size*(tx===LARCH?1.08:1),tx,intensity,lateral<10.55)
        if(row<=1&&rng()>.45)tree(d+1.2,offset+side*(.65+rng()),size*(.23+.24*rng()),young,intensity*.96,false)
      }
    }
  }
  // One tree alone on a steep side reads as a pin stuck in it.
  const alone=result.filter(t=>t.steep>.62&&result.filter(o=>hypot(o.x-t.x,o.d-t.d)<8).length<3)
  for(const t of alone)result.splice(result.indexOf(t),1)
  // A brown tree inside a green one looked like a dead rag hung on it: where crowns meet, a spruce stands instead.
  if(c.m.id!=='ildervale'){
    const green=result.filter(t=>!bare(t.tx))
    for(const t of result)if(bare(t.tx)&&green.some(g=>hypot(g.x-t.x,g.d-t.d)<.17*(g.h+t.h))){t.tx=dusted[floor(8*hash(t.x,t.d))];t.near=t.close}
  }
  // Tree run: the firs that stand on the piste, exactly where the rider
  // can hit them. They are always drawn as full trees.
  for(const t of c.trees||[]){
    if(t.d<d0||t.d>=d0+90)continue
    const r=hash(t.x,t.d),loaded=c.m.snow>23||c.m.weather===3
    result.push({x:t.x,y:c.heightAt(t.x,t.d)-max(t.h*.044,.17),d:t.d,h:t.h,width:.82+.2*r,rot:(r-.5)*.9,sway:0,lean:0,
      facing:r<.5?-1:1,near:true,tx:loaded&&r>.5?(r>.75?6:4):[0,1,2,0,4,5,6,1][floor(8*r)],glow:.8+.3*hash(t.d,t.x),e:0,solid:true})
  }
  return result
}
// Every tree of the run as Forest plants it, without drawing (solids.js).
export function plantings(c,keep=keepClear(c),from=-28,to=c.length+229,ground){
  const line=cable(c),out=[]
  for(let d=from;d<to;d+=90)out.push(...scatter(c,d,line,keep,ground))
  return out
}
export function treeLine(parent,items,material,silver=false){
  const rows=treeCards(parent,items,material,silver,bare)
  let r;do{r=rows.next()}while(!r.done)
  return r.value
}
// One snap-aligned local height impression for all the visible trunks.
// Nothing stand-alone is drawn: the real snow material uses this signed
// depression/shallow rim and its lighting derivatives only off the piste.
const wellStep=.17,wellWidth=512,wellDepth=416,wellSnap=46
const wellMid=128
function wellArt(){
  const pixels=new Uint8Array(wellWidth*wellDepth)
  const t=new T.DataTexture(pixels,wellWidth,wellDepth,T.RedFormat)
  t.minFilter=t.magFilter=T.LinearFilter;t.generateMipmaps=false
  return {pixels,texture:t,rect:new T.Vector4(),row:Infinity,column:Infinity}
}
export function placeWells(art,forest,c,d){
  const row=floor(d/(wellStep*wellSnap)),column=floor(c.center(d)/(wellStep*wellSnap))
  if(row===art.row&&column===art.column)return
  art.row=row;art.column=column
  const left=(column*wellSnap-wellWidth*.50)*wellStep
  const start=(row*wellSnap-wellDepth*.45)*wellStep
  art.rect.set(left,start,1/(wellWidth*wellStep),1/(wellDepth*wellStep))
  art.pixels.fill(wellMid)
  for(const q of forest.sections){
    if(q.d+(q.size??90)<start-2||q.d>start+wellDepth*wellStep+2)continue
    for(const tree of q.trees){
      if(tree.solid||tree.h<1.85||bare(tree.tx))continue
      const plantedEdge=c.border?c.border(tree.x,tree.d):abs(tree.x-c.center(tree.d))-c.half(tree.d)
      if(plantedEdge<2.55)continue
      const x=(tree.x-left)/wellStep-.5,z=(tree.d-start)/wellStep-.5
      const radius=clamp(.275+.053*tree.h,.40,.98)
      if(x<5||x>=wellWidth-5||z<5||z>=wellDepth-5)continue
      const reach=radius*1.28/wellStep,a=hash(tree.x+7,tree.d-2)*TAU
      const ca=cos(a),sa=sin(a),size=.65+.35*hash(tree.d,tree.x)
      for(let i=max(0,floor(z-reach));i<=min(wellDepth-1,Math.ceil(z+reach));i++){
        for(let j=max(0,floor(x-reach));j<=min(wellWidth-1,Math.ceil(x+reach));j++){
          const X=(j-x)*wellStep/radius,Z=(i-z)*wellStep/radius
          const q=hypot(.90*(X*ca+Z*sa),1.19*(-X*sa+Z*ca))
          const nest=(1-smooth(.18,.86,q))*(.68+.27*size)
          const lip=(1-smooth(.08,.235,abs(q-.89)))*(.30+.23*X-.12*Z)
          const relief=clamp(round(wellMid+128*(lip-nest)),0,255),k=i*wellWidth+j
          const old=art.pixels[k]
          art.pixels[k]=old<wellMid?min(old,relief):relief<wellMid?relief:max(old,relief)
        }
      }
    }
  }
  art.texture.needsUpdate=true
  bindForestWell(forest.scene,art.texture,art.rect)
}
export class Forest{
  constructor(parent,c,assets,keep=keepClear(c)){
    this.course=c;this.scene=parent;this.needles=assets.needles;this.silver=c.m.id==='ildervale'
    while(this.scene&&!this.scene.isScene)this.scene=this.scene.parent
    this.root=group(parent)
    this.sections=[]
    this.count=0
    const color=(c.m.light||lightSets[c.m.weather])[12]
    const wind=this.wind=c.wind.uniforms(),shade=sunShade(c),low=shade.low
    Object.assign(wind,{sunEdge:shade.uniforms.sunEdge,cloudLight:shade.uniforms.cloudLight,liveRange:shade.uniforms.liveRange,deepen:{value:.4*low},needleDetail:{value:0},
      foliageRider:{value:0},foliageReach:{value:50},...(c.open&&{foliageView:{value:vec()}}),sunSide:{value:vec()},snowSun:{value:new T.Vector2(shade.clear?1:.25,0)},bareMap:{value:assets.spruce},forestCharacter:{value:new T.Vector4(...(resortCharacter[c.m.id]?.forest||[1,1,1,0]))},
      treeShade:{value:new T.Color().setRGB(mix(1,.66,low),mix(1,.78,low),mix(1,.96,low))},treeSun:{value:new T.Color().setRGB(1+.16*low,1,1-.2*low)}})
    const sun=sunVector(c);wind.sunSide.value.set(sun.x,0,sun.z).normalize()
    const tree=sway(new T.MeshBasicMaterial({map:assets.spruce,color,alphaTest:.31,side:T.DoubleSide,vertexColors:true}),wind,false)
    const branches=sway(new T.MeshBasicMaterial({map:assets.boughs,color,alphaTest:.38,side:T.DoubleSide,vertexColors:true}),wind,true)
    const bark=sway(new T.MeshLambertMaterial({vertexColors:true}),wind,true)
    this.cardMaterial=tree;this.boughMaterial=branches;this.barkMaterial=bark;this.cards=[]
    const withInstances=(g,m,limit)=>{
      g.setAttribute('open',new T.InstancedBufferAttribute(new Float32Array(limit),1))
      g.attributes.open.setUsage(T.DynamicDrawUsage)
      const mesh=new T.InstancedMesh(g,m,limit)
      mesh.receiveShadow=true
      mesh.castShadow=true
      mesh.frustumCulled=false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.renderOrder=3
      this.root.add(mesh)
      mesh.count=0
      return mesh
    }
    this.stem=withInstances(stem(),bark,312)
    this.boughs=Array.from({length:4},(_,i)=>withInstances(crown(i),branches,204))
    this.crowns=this.boughs.map(o=>o.geometry)
    const pivot=new T.Object3D()
    const line=c.open?null:cable(c)
    this.snowy=c.m.snow>23||c.m.weather===3
    // The open mountain plants its own (open-view.js).
    for(let d=-28;d<(c.open?-28:c.length+229);d+=90){
      const g=group(this.root)
      const extra=group(g)
      const trees=scatter(c,d,line,keep)
      for(const card of [
        treeLine(g,trees.filter(t=>t.near||t.h>.01&&abs(t.x-c.center(t.d))<41),tree,this.silver),
        treeLine(extra,trees.filter(t=>!t.near&&abs(t.x-c.center(t.d))>=41),tree,this.silver)
      ])if(card)this.cards.push(card)
      this.count+=trees.length
      const near=[]
      for(const t of trees)if(t.near){
        pivot.position.set(t.x,t.y,-t.d)
        pivot.scale.set(t.h*t.width,t.h,t.h*t.width)
        pivot.rotation.y=t.d*.39
        pivot.updateMatrix()
        near.push({d:t.d,x:t.x,y:t.y,h:t.h,e:t.e,loaded:t.tx===4||t.tx===6,matrix:pivot.matrix.clone(),shape:habit[t.tx]})
      }
      this.sections.push({g,d,near,extra,trees})
    }
    this.lastD=-Infinity
    this.grow=new T.Matrix4()
    this.scale=vec()
  }
  setDecorDetail(level){
    this.wind.needleDetail.value=level===2?.9:level===1?.65:0
    if(level&&!this.layered&&this.boughMaterial.map){
      this.well=wellArt()
      this.stem.geometry.setAttribute('treeLeader',new T.InstancedBufferAttribute(
        new Float32Array(this.stem.instanceMatrix.count).fill(1),1).setUsage(T.DynamicDrawUsage))
      this.groveMaterial=sway(this.cardMaterial.clone(),this.wind,false,'grove',false,this.silver)
      const needles=boughArt(this.needles?.image)
      this.groveMaterial.map=cardArt();soften(this.groveMaterial)
      this.layeredMaterial=sway(this.boughMaterial.clone(),this.wind,true,'crown')
      this.layeredMaterial.map=needles;this.layeredMaterial.alphaTest=.32
      soften(this.layeredMaterial)
      this.stem.material=this.stemDetail=sway(this.barkMaterial.clone(),this.wind,true,'trunk')
      soften(this.stemDetail)
      const depth={depthPacking:T.RGBADepthPacking}
      // The default shadow materials cast straight, undressed boughs
      // through the visibly swaying crowns. Mirror the foliage vertex path,
      // atlas/load selection and alpha cutout in the existing shadow pass.
      this.stem.customDepthMaterial=this.stemDepth=sway(new T.MeshDepthMaterial(depth),this.wind,true,'trunk',true)
      this.cardDepth=sway(new T.MeshDepthMaterial({...depth,map:this.groveMaterial.map,alphaTest:this.cardMaterial.alphaTest}),this.wind,false,'grove',true)
      this.crownDepth=sway(new T.MeshDepthMaterial({...depth,map:this.layeredMaterial.map,alphaTest:this.layeredMaterial.alphaTest}),this.wind,true,'crown',true)
      this.layered=this.boughs.map((o,i)=>{
        const g=crownForm(i),limit=o.instanceMatrix.count
        for(const [name,size] of [['open',1],['needleForm',4]]){
          g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(limit*size),size).setUsage(T.DynamicDrawUsage))
        }
        o.geometry=g
        o.material=this.layeredMaterial
        o.customDepthMaterial=this.crownDepth
        return g
      })
      for(const card of this.cards){
        const flags=card.userData.crowned,data=new Float32Array(flags.length*8)
        for(let k=0;k<flags.length;k++)if(flags[k])data.fill(1,k*8,k*8+8)
        card.geometry.setAttribute('crowned',new T.BufferAttribute(data,1))
        card.material=this.groveMaterial;card.customDepthMaterial=this.cardDepth}
      this.lastD=-Infinity
    }else if(!level&&this.layered){
      bindForestWell(this.scene,null)
      this.well?.texture.dispose();this.well=null
      this.stem.geometry.deleteAttribute('treeLeader')
      this.boughs.forEach((o,i)=>{o.geometry=this.crowns[i];o.material=this.boughMaterial;o.customDepthMaterial=undefined})
      this.stem.material=this.barkMaterial;this.stem.customDepthMaterial=undefined
      for(const card of this.cards){card.geometry.deleteAttribute('crowned');card.material=this.cardMaterial;card.customDepthMaterial=undefined}
      for(const m of [this.stemDetail,this.stemDepth,this.crownDepth,this.cardDepth])m.dispose()
      this.stemDetail=this.stemDepth=this.crownDepth=this.cardDepth=null
      for(const g of this.layered)g.dispose()
      this.layeredMaterial.dispose();this.groveMaterial.dispose()
      this.layered=null;this.layeredMaterial=null;this.groveMaterial=null
      this.lastD=-Infinity
    }
  }
  sectionVisible(sec,d,quality){
    const offset=sec.d-d
    return offset<(quality==='eco'?167:quality==='ultra'?400:330)&&offset>-112
  }
  update(t,d,quality){
    this.wind.windTime.value=t
    if(this.layered){
      this.wind.foliageRider.value=d
      placeWells(this.well,this,this.course,d)
    }
    if(abs(d-this.lastD)<1&&quality===this.quality)return
    this.quality=quality;this.lastD=d
    const ultra=quality==='ultra',eco=quality==='eco'
    const detail=eco?0:ultra?this.layered?50:82:46,behind=this.layered?-17:-9
    this.wind.foliageReach.value=detail
    this.stem.count=0
    for(const o of this.boughs)o.count=0
    for(const sec of this.sections){
      sec.g.visible=this.sectionVisible(sec,d,quality)
      sec.extra.visible=ultra
      if(!sec.g.visible||eco)continue
      for(const tree of sec.near){
        if(tree.d-d>detail||tree.d-d<behind)continue
        const o=this.boughs[tree.shape]
        if(o.count>=o.instanceMatrix.count||this.stem.count>=this.stem.instanceMatrix.count)continue
        // Full branches grow out of the flat tree over the last few metres
        // of approach, so a crown never appears from one frame to the next.
        const k=this.layered?1:smooth(detail,detail-11,tree.d-d)
        const matrix=k<1?this.grow.copy(tree.matrix).scale(this.scale.set(k,.82+.18*k,k)):tree.matrix
        o.geometry.attributes.open.setX(o.count,tree.e)
        if(this.layered)o.geometry.attributes.needleForm.setXYZW(o.count,...(tree.form??=dressCrown(tree)))
        o.setMatrixAt(o.count++,matrix)
        this.stem.geometry.attributes.open.setX(this.stem.count,tree.e)
        if(this.layered)this.stem.geometry.attributes.treeLeader.setX(this.stem.count,leaderHeight[tree.shape])
        this.stem.setMatrixAt(this.stem.count++,matrix)
      }
    }
    for(const o of [this.stem,...this.boughs]){
      o.visible=o.count>0
      if(o.visible){
        o.instanceMatrix.needsUpdate=o.geometry.attributes.open.needsUpdate=true
        if(o.geometry.attributes.needleForm)o.geometry.attributes.needleForm.needsUpdate=true
        if(o.geometry.attributes.treeLeader)o.geometry.attributes.treeLeader.needsUpdate=true
      }
    }
  }
  // Loaded branches unload in gusts. Checked a few times a second against
  // the same gust field that bends the trees, so the snow falls as they move.
  shed(t,d,wind,emit){
    const beat=floor(t/.4)
    if(beat===this.beat)return
    this.beat=beat
    for(const sec of this.sections){
      if(!sec.g.visible)continue
      for(const tree of sec.near){
        const ahead=tree.d-d
        if(ahead<-8||ahead>78)continue
        const g=wind.gust(t,tree.x,-tree.d)
        const chance=(tree.loaded?.055:.012)*g*g*(this.snowy?1.7:1)*mix(.55,1,tree.e)
        if(hash(tree.x+beat*.731,tree.d)<chance)emit(tree.x,tree.y+tree.h*(.4+.34*hash(beat,tree.x)),-tree.d,tree.h)
      }
    }
  }
  dispose(){this.setDecorDetail(0);disposeTree(this.root)}
}
