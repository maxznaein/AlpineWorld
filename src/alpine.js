import {addShelves} from './outcrop-shelves.js'
import {fractureGLSL,cliffBreaks,dryScreen} from './fracture-outcrop.js'
import {craterRings,craterCorners,craterHeights} from './crater-mesh.js'
import * as T from 'three'
import {PI,vec,put,group,canvasTexture,Parts,disposeTree} from './mesh.js'
import {clamp, mix, smooth, random, towSheave, isNewMountain} from './trails.js'
import {faceWeather,faceAir} from './far-face-life.js'
import {lights,liveDayLight,skyHour} from './day.js'
import {daylightAtlas} from './cloud-art.js'
import {cloudLightGLSL,livingRangeGLSL,cloudTransmissionAt} from './living-light.js'
import {dragLine} from './chairlift.js'
import {liftPlan,lineX} from './lift-plan.js'
import {padSeams} from './gondola.js'
import {band} from './offpiste.js'
import {PowderShade,powderShadeShader,bankRockShader} from './snow-shade.js'
import {crustShader,scuffed} from './snow-crust.js'
import {bankSnowShader,bankGrainShader} from './offpiste-surface-fx.js'
import {read} from './save.js'

const rad=PI/180
const fieldsByScene=new WeakMap() // one active terrain per rendered World
export const rearTerrainSections=scene=>fieldsByScene.get(scene)?.rearSections
// On a clear day a far hillside keeps some of its own light and shade: flat blue, it stood paler than the ranges behind it.
// A storm's fog is given below nought (storm-front.js): the air is not clear in its lulls either.
const clearAir=f=>`${f}*=1.-.34*${f}*${f}*step(0.,fogDensity)*(1.-smoothstep(.0055,.0095,fogDensity));`
// Height fog for every lit material: air thickens below the eye (the valley
// downhill) and thins above it (ridges and tree tops stand out), so depth
// reads at a glance. Only the exponential fog the mountains use; free.
{
  const C=T.ShaderChunk,fall=.006
  // The phone's shadow filter: three.js's 17 whole steps showed as stripes near the eye. A window that slides
  // with the point, 16 reads, has soft edges at the same reach.
  const own=C.shadowmap_pars_fragment,from=own.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'),to=own.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )',from)
  if(from<0||to<0)throw new Error('The shadow filter of three.js has moved')
  C.shadowmap_pars_fragment=own.slice(0,from)+`#if defined( SHADOWMAP_TYPE_PCF )
      vec2 dot_=shadowCoord.xy*shadowMapSize-.5,part=fract(dot_),base=(floor(dot_)+.5)/shadowMapSize,unit=1./shadowMapSize;
      vec4 across=vec4(1.-part.x,1.,1.,part.x),down=vec4(1.-part.y,1.,1.,part.y);
      shadow=0.;
      for(int j=0;j<4;j++){
        float y=base.y+float(j-1)*unit.y;
        shadow+=down[j]*dot(across,vec4(texture2DCompare(shadowMap,vec2(base.x-unit.x,y),shadowCoord.z),texture2DCompare(shadowMap,vec2(base.x,y),shadowCoord.z),
          texture2DCompare(shadowMap,vec2(base.x+unit.x,y),shadowCoord.z),texture2DCompare(shadowMap,vec2(base.x+2.*unit.x,y),shadowCoord.z)));
      }
      shadow/=9.;
    `+own.slice(to)
  C.fog_pars_vertex=C.fog_pars_vertex.replace('varying float vFogDepth;','varying float vFogDepth;\n\tvarying vec3 vFogView;')
  C.fog_vertex=C.fog_vertex.replace('vFogDepth = - mvPosition.z;','vFogDepth = - mvPosition.z;\n\tvFogView = mvPosition.xyz;')
  C.fog_pars_fragment=C.fog_pars_fragment.replace('varying float vFogDepth;','varying float vFogDepth;\n\tvarying vec3 vFogView;')
  C.fog_fragment=C.fog_fragment.replace('float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
    // The view-space offset turned back to world axes: its y is the point's height over the eye.
    `float fogThin = clamp( exp( - ( vec4( vFogView, 0.0 ) * viewMatrix ).y * ${fall} ), .55, 1.45 );\n\t\tfloat fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogThin * vFogDepth * vFogDepth );
		${clearAir('fogFactor')}`)
}
// The light tables live with the day model, which blends them by the hour.
export const lightSets=lights
const asset=name=>window.ALPINE_ASSETS?.[name]||'./assets/'+name
const loader=new T.TextureLoader()
export const textures={}
export function getTexture(name,sRGB=true,repeat=false){
  if(!textures[name]){
    textures[name]=loader.loadAsync(asset(name)).then(t=>{
      t.userData.shared=true
      if(sRGB)t.colorSpace=T.SRGBColorSpace
      if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping
      t.anisotropy=repeat?4:1
      return t
    }).catch(e=>{delete textures[name];throw e})
  }
  return textures[name]
}
// A photographed cliff (Poly Haven marble_cliff_03, CC0; art/rock-scan.py). r: its light and dark,
// .5 leaves a colour as it is; g and b: the lean of its surface. Laid over the rock from High up.
export const rockScan={value:null}
// Snow square on to the sun was more light than a screen can show, and lay there as a blank white sheet: ease off below white.
export const easeGlare='float glare=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));if(glare>.8)outgoingLight*=(1.-.2*exp((.8-glare)/.2))/glare;\n'
export const rockScanShader=`uniform sampler2D rockScan;
  // Seen from the side it faces, at two sizes, so no pattern repeats down a mountain.
  vec3 scanned(vec3 p,vec3 dx,vec3 dy,vec3 face,float size){
    float w=smoothstep(.38,.62,abs(face.x)/(abs(face.x)+abs(face.z)+1e-4));
    vec3 t=mix(textureGrad(rockScan,p.xy*size,dx.xy*size,dy.xy*size).rgb,textureGrad(rockScan,p.zy*size,dx.zy*size,dy.zy*size).rgb,w);
    return vec3(t.r*2.,t.gb-.5);
  }
  // Across a whole hillside: the beds dip and wander, or the photograph's long cracks lie at one height on every hill.
  vec3 bedded(vec3 p,vec3 dx,vec3 dy,vec3 face){
    const vec2 dip=vec2(.34,-.23);
    p.y+=dot(p.xz,dip)+8.*sin(dot(p.xz,vec2(.023,.014)))+5.*sin(p.y*.031+p.x*.017);
    dx.y+=dot(dx.xz,dip);dy.y+=dot(dy.xz,dip);
    vec3 a=scanned(p,dx,dy,face,.031);
    a.r=mix(1.,a.r,.72);
    #ifdef NEAR_PEAKS
      a.r*=mix(1.,scanned(p.yxz*vec3(-1.,1.,1.)+41.,dx.yxz,dy.yxz,face.yxz,.0117).r,.5);
    #endif
    return a;
  }
`
const spruceFor=m=>m.id==='ildervale'?'ildervale-grove.webp':'spruce.webp'
// The far land all round: a mountain's own, or the picture of the resort it shares its rock with (art/skyline.py).
const skylineFor=m=>(m.skyline||m.id)+'.webp'
export async function loadSceneAssets(m){
  const [range,spruce,noise,sastrugi,boughs,cutSnow,scan,needles,log,crater]=await Promise.all([getTexture(skylineFor(m)),getTexture(spruceFor(m)),getTexture('frost.webp',false,true),getTexture('sastrugi.webp',false,true),getTexture('boughs.webp'),getTexture('cut-snow.webp',false,true),getTexture('rock-scan.webp',false,true),getTexture('needles.webp'),getTexture('fallen-log.webp'),m.id==='karnvoss'?getTexture('crater.webp',false):null])
  rockScan.value=scan
  return {range,spruce,noise,sastrugi,boughs,cutSnow,needles,log,crater}
}
export function clearOldRanges(m){
  for(const id of Object.keys(textures))if(![skylineFor(m),spruceFor(m),'frost.webp','sastrugi.webp','boughs.webp','cut-snow.webp','rock-scan.webp','needles.webp','fallen-log.webp',m.id==='karnvoss'&&'crater.webp'].includes(id)){
    textures[id].then(v=>v.dispose()).catch(()=>{})
    delete textures[id]
  }
}
// At the ends of a clear day the sun only reaches the top of the run and
// the high peaks. Everything below a jagged line lies in the blue shade of
// the range. One set of numbers per course is shared by the snow, the trees,
// the far range and the sun itself, so they all agree where the line is.
export const sunGLSL=`
uniform vec4 sunEdge;
float sunReach(vec3 p){
  float skyline=5.*sin(p.z*.021+p.x*.013)+3.*sin(p.z*.057-p.x*.031+1.7)+1.6*sin(p.x*.11+p.z*.083);
  return smoothstep(-sunEdge.z,sunEdge.z,p.y-sunEdge.x-sunEdge.y*p.x+skyline);
}
`
const shades=new WeakMap()
export function sunShade(c){
  let s=shades.get(c)
  if(s)return s
  const m=c.m,day=c.day,hour=skyHour(c),w=m.weather,set=m.light||lightSets[w]
  // Share of the run, from the top, still in the sun. Sunrise and sunset
  // mountains keep more of it than first chair and last lift do.
  const clear=w!==3&&w!==5&&!(day&&day.cloud>.5)
  const reach=!clear?9:hour!=null?[.34,9,9,9,.16][hour]:w===4?.46:w===2?.38:9
  const low=reach<1?1:clear&&hour===3?.35:0
  const line=reach<1?c.middle(reach*c.length):-9000,slant=set[8]<0?-.22:.22,soft=3.2
  const {sin}=Math
  const sunEdge={value:new T.Vector4(line,slant,soft,low)}
  s={low,reach,clear,haze:day?day.cloud:w<2?.6:1,uniforms:{sunEdge,sunGain:{value:1},cloudLight:{value:new T.Vector4()},
      liveRange:{value:new T.Vector4()},liveCrown:{value:new T.Vector4(0,220,-1700,400)}},
    at:(x,y,z)=>{const e=sunEdge.value;return smooth(-e.z,e.z,y-e.x-e.y*x+5*sin(z*.021+x*.013)+3*sin(z*.057-x*.031+1.7)+1.6*sin(x*.11+z*.083))}}
  shades.set(c,s)
  return s
}
// Where the sun stands for a course, as the sky draws it and the lights use it.
export function sunVector(c){
  const set=c.m.light||lightSets[c.m.weather]
  return vec(Math.sin(set[8]*rad),Math.tan(set[9]*rad),-Math.cos(set[8]*rad)).normalize()
}
// The light that casts the shadows: out of the same quarter as that sun, never so low that they run off the piste.
export const shadowRay=set=>vec(38.6*Math.sin(set[8]*rad),set[9]<11.5?12:set[9]>24?26:17,-38.6*Math.cos(set[8]*rad))
// Appearance only: (relief, long spurs, crest hardness, skew), exposed
// minerals, dip & joint scale, light / air on distant rock, and the tint
// and dusting of the existing conifers. Nothing reads these for physics.
const look=(stone,joints,sun,air,forest)=>({stone,joints,sun,air,forest})
export const resortCharacter={
  vento:look(['#555350','#b8a890'],[.45,.20,.92,.08],'#ffdbad','#9cb8d3',[1.04,1.08,.90,-.28]),
  arolla:look(['#4c5158','#aaa099'],[.65,.68,1.06,.17],'#fbdab5','#9bb2d2',[.95,1.05,.96,.20]),
  kestrel:look(['#625446','#bca38a'],[.31,.79,.76,.07],'#f7bc83','#a1afc7',[1.08,1.07,.88,-.28]),
  asahi:look(['#393c47','#88858a'],[.72,.12,.84,.28],'#e5e9f1','#acbac9',[.88,1.00,1.12,.54]),
  lumiere:look(['#57504a','#b3a08f'],[.63,.58,1.22,.12],'#f5aa87','#b2aecb',[1.15,1.07,.84,-.14]),
  boreal:look(['#283745','#7e98ac'],[.47,.96,1.16,.22],'#a4c5e5','#344b71',[.85,1.03,1.17,.16]),
  tasman:look(['#424e50','#a8afb0'],[.77,1.09,1.29,.15],'#fcd7c1','#9fb8cd',[.91,1.10,1.03,.04]),
  cairn:look(['#665655','#a39388'],[.27,.25,.69,.26],'#f4e2cd','#b2b9c6',[1.08,1.04,.96,-.37]),
  condor:look(['#624537','#c08b68'],[.52,.63,.99,.11],'#ffd0a9','#b7b4c9',[1.09,.97,.86,-.60]),
  vambril:look(['#424454','#a1a9b7'],[.91,.83,1.38,.19],'#e5edff','#95a9cc',[.91,1.03,1.09,.29]),
  thimbrake:look(['#3d4d49','#879e95'],[.22,.43,.87,.31],'#f1e4bb','#96afba',[.88,1.13,.92,-.12]),
  ildervale:look(['#3b4c57','#a3aca8'],[.63,.74,.95,.13],'#fbedd5','#94b9c2',[.96,1.05,1.03,.51]),
  sereclast:look(['#5d463c','#a5846f'],[.20,.36,1.23,.09],'#ffd59f','#afadc2',[1.10,.96,.86,-.56]),
  purliven:look(['#675463','#bca0a1'],[.57,.34,.72,.37],'#f9c1ad','#b9acd0',[1.06,.98,1.04,.22]),
  isvel:look(['#3b5a70','#abc7d1'],[.76,.67,1.31,.11],'#d7f1ff','#92c1de',[.82,1.12,1.09,.19]),
  karnvoss:look(['#29242c','#746065'],[.39,.27,1.10,.22],'#f7af78','#aa8996',[1.04,1.02,.84,-.41])
}
// Distant visual retention only. These do not feed the piste, local
// rock, snowfall simulator, or scene fog. The windy maritime hills and
// the dry Andes keep visibly more exposed rock.
const winterCap={ildervale:.90,sereclast:.39,vento:.72,arolla:.80,kestrel:.73,asahi:.80,lumiere:.74,boreal:.77,
  tasman:.55,cairn:.49,condor:.55,vambril:.75,thimbrake:.79,purliven:.66,isvel:.83,karnvoss:.52}
const distantBasin={kestrel:.90,tasman:1}
// Atmospheric *looks* for the existing clocks and weather. These don't
// supply scene fog, snow light, weather, wind or any simulation parameter.
const airSkies={
  clear:[.26,.29,.21,.96,'#accce9'],
  cloud:[.77,.70,.48,.37,'#b5c3cf'],
  snow:[.94,.86,.71,.16,'#bccad6'],
  thaw:[.49,.50,.43,.77,'#cfcbc3'],
  frost:[.17,.20,.13,.99,'#a6c7ec']
}
const airHours=[
  [.83,.75,'#f8bd99'],  // first chair: pale amber and rose
  [.28,.47,'#fbdfb8'],
  [.045,.23,'#f5eee1'],
  [.47,.64,'#f6c79c'],
  [.96,.89,'#ef9b7f']  // last lift: shorter, warmer glow above the valley
]
// Which way a piste faces (piste-looks.js): its mountain's range turned round it, or in its mirror image.
const facing=c=>new T.Vector2(c.look?.side??1,c.look?.turn??0)
const forecastLook=c=>({'valley-fog':1,'alpine-storm':2,'peak-glow':3}[c.day?.sky.visual]??0)
// Use the real light and fog for the piste. The following inputs are only
// for the backdrop shaders; the new skies do not steer or darken a run.
function forecastBackdrop(c){
  const preset=forecastLook(c)
  if(!preset)return {defines:{},uniforms:{},sun:sunVector(c)}
  const sun=sunVector(c)
  if(preset===3&&c.m.weather!==5){
    // Optically lower the sun only in the sky and far-rock programmes.
    const az=Math.atan2(sun.x,-sun.z),alt=6.8*rad
    sun.set(Math.sin(az)*Math.cos(alt),Math.sin(alt),-Math.cos(az)*Math.cos(alt))
  }
  const ground=c.middle(0),depth=ground-c.middle(c.length)
  const ceiling=ground-clamp(.22*depth,34,101)
  return {defines:{ALPINE_PRESET:preset},uniforms:{
    alpineInversion:{value:ceiling},
    alpineWind:{value:new T.Vector2(c.wind?.dx??.65,-(c.wind?.dz??.35))},
    alpinePolar:{value:c.m.weather===5?1:0},
    ...(preset===2?{alpineCloudClock:{value:0}}:{}),
  },sun}
}
function airFrame(c){
  const w=c.m.weather,night=w===5,preset=forecastLook(c)
  const sky=c.day?.sky.id||({1:'frost',3:'snow'}[w]||'clear')
  const hour=preset===3&&!night?4:(skyHour(c)??[1,2,4,2,0,4][w]??2)
  const [cloud,deck,mist,sun,hazeColor]=airSkies[sky]||airSkies.clear
  const [low,glow,warmth]=airHours[hour]
  const palette=h=>new T.Color(h).convertLinearToSRGB()
  const haze=night?palette('#263951').lerp(palette(hazeColor),.04+.08*mist):palette(hazeColor)
  const warm=palette(night?'#c0cde0':warmth)
  const direction=new T.Vector2(c.wind?.dx??.65,-(c.wind?.dz??.35))
  return {look:new T.Vector4(cloud,deck,mist,sun),phase:new T.Vector4(night?0:low,night?0:glow,night?1:0,sky==='snow'?1:0),
    haze,warm,drift:direction}
}
// Cumulus, cirrus, range bank, and horizon moisture. These are cloud
// regimes, not changes to the existing weather codes or the day's light.
const dayCloudLooks={
  ildervale:[.16,.28,.16,.53],sereclast:[.06,.36,.035,.16],
  vento:[.80,.25,.10,.38],arolla:[.035,.12,.04,.24],kestrel:[.70,.34,.16,.55],
  asahi:[.48,.53,.34,.73],lumiere:[.12,.85,.12,.48],boreal:[0,0,0,.28],
  tasman:[.16,.35,.85,.85],cairn:[.73,.22,.30,.82],condor:[.04,.32,.04,.19],
  vambril:[.35,.30,.65,.71],thimbrake:[.37,.27,.73,.76],purliven:[.22,.70,.41,.57],
  isvel:[.06,.66,.12,.32],karnvoss:[.14,.28,.62,.57]
}
function daylightCloudFrame(c){
  const native=c.m.weather===1?'frost':'clear'
  const kind=c.day?.sky.id??native
  let [puffs,sheets,bank,moist]=dayCloudLooks[c.m.id]??dayCloudLooks.vento
  if(kind==='frost'){puffs*=.26;sheets*=.55;bank*=.44;moist*=.50}
  if(kind==='thaw'){
    puffs=.63*puffs+.16;sheets*=.69;bank=Math.min(.91,bank*.70+.32);moist=Math.min(.94,moist+.19)
  }
  const phase=c.m.seed*.227+({clear:0,thaw:2.21,frost:4.37}[kind]??0)
  return {dayCloudLook:{value:new T.Vector4(puffs,sheets,bank,moist)},
    dayCloudSeed:{value:new T.Vector2(.5+.5*Math.sin(phase),.5+.5*Math.cos(phase*1.731))}}
}
const daylightClouds=`
uniform sampler2D dayCloudDensity;
uniform vec4 dayCloudLook;
uniform vec2 dayCloudSeed;
float airHash(float n){return fract(sin(n*41.275+dayCloudSeed.x*19.43)*4378.531);}
void airLobe(vec2 p,vec2 center,vec2 radius,inout float body,inout vec2 plane){
  vec2 at=(p-center)/radius;
  // A chord through a softly condensed shell. The feather starts outside
  // the nominal ellipse; overlapping domes stay optically connected.
  float shell=1.-dot(at,at);
  if(shell<=-.12)return;
  float depth=sqrt(max(0.,shell+.12))*smoothstep(-.12,.17,shell);
  float blend=smoothstep(-.18,.21,depth-body)*smoothstep(.0,.33,depth);
  plane=mix(plane,at,blend);
  // Smooth the small gaps where neighbouring domes grow together.
  body=max(body,depth)+.18*min(body,depth)*(1.-min(.90,abs(body-depth)));
}
vec4 daylightPuffs(float which,float az,float alt,float sep){
  const float arc=.5235987756;
  float cell=mod(which,12.);
  float p=airHash(cell+1.3),q=airHash(cell+8.1),r=airHash(cell+17.6);
  float keep=smoothstep(.79-.73*dayCloudLook.x,1.01-.73*dayCloudLook.x,p);
  if(keep<.012||dayCloudLook.x<.16)return vec4(0.);
  float bearing=which*arc+.247*(q-.5);
  float across=az-bearing;
  float floorY=.188+.103*r+.050*(1.-dayCloudLook.w);
  if(across<-.39||across>.39||alt<floorY-.018||alt>floorY+.291)return vec4(0.);
  vec2 loop=vec2(sin(az),1.-cos(az));
  vec2 nest=vec2(loop.x*1.87+.76*loop.y,alt*6.23-.23*loop.x)+dayCloudSeed+vec2(.36,.67);
  vec3 fluff=texture2D(dayCloudDensity,nest*.38).rgb;
  vec3 ice=texture2D(dayCloudDensity,nest*.69+vec2(.453,.153)).rgb;
  // Displace the broad shell, not a contour defined by fine texture.
  vec2 pos=vec2(across,alt-floorY)+(fluff.rg-.5)*vec2(.079,.050)+(ice.gb-.5)*vec2(.018,.013);
  float scale=.55+.61*q;
  float height=.62+.51*airHash(cell+6.21);
  float body=0.;
  vec2 plane=vec2(0.);
  airLobe(pos,vec2(-.112,.043+.020*p)*vec2(scale,height),vec2(.129,.057)*vec2(scale,height),body,plane);
  airLobe(pos,vec2(-.061,.074+.045*p)*vec2(scale,height),vec2(.118,.085)*vec2(scale,height),body,plane);
  airLobe(pos,vec2(.046,.094+.011*q)*vec2(scale,height),vec2(.128,.071)*vec2(scale,height),body,plane);
  airLobe(pos,vec2(.125,.046+.021*r)*vec2(scale,height),vec2(.104,.063)*vec2(scale,height),body,plane);
  airLobe(pos,vec2(.040,.035)*vec2(scale,height),vec2(.174,.049)*vec2(scale,height),body,plane);
  // A few small domes swell above the shelf. Their irregular lobes read
  // as cumulus rather than a uniform, lens-shaped white slab.
  float swell=airHash(cell+19.2);
  airLobe(pos,vec2(-.086+.159*swell,.114+.037*swell)*vec2(scale,height),
    vec2(.072+.022*p,.059+.027*swell)*vec2(scale,height),body,plane);
  // A much smaller developing puff breaks up a few shoulders. The
  // orientation and size are independent of the taller central lobes.
  if(p>.35){
    float side=step(.50,r)*2.-1.;
    airLobe(pos,vec2(side*(.227+.036*r),.028+.023*p)*vec2(scale,height),
      vec2(.049+.037*q,.026+.020*q)*vec2(scale,height),body,plane);
  }
  // Condensation gives a naturally level shelf, not a cut-off strip.
  float condensation=smoothstep(-.021,.035,alt-floorY+.013*(fluff.g-.5));
  float column=body*condensation*(.80+.24*fluff.r+.16*ice.r);
  float alpha=(1.-exp(-1.92*column))*smoothstep(.019,.345,column)*keep;
  float top=smoothstep(.004,.135*height,alt-floorY);
  vec2 sideways=vec2(cos(az),sin(az));
  float front=sqrt(max(.0,1.-min(1.,dot(plane,plane))));
  vec3 normal=normalize(vec3(plane.x,.96*plane.y,front+.06));
  float daySide=dot(normal,vec3(dot(sunDir.xz,sideways),sunDir.y,-dot(sunDir.xz,vec2(sin(az),-cos(az)))));
  // Opaque paths are thicker and more shaded. The rim is visible only
  // from the lit side and smooth fading sides, never a hard white outline.
  float depth=smoothstep(.25,1.24,column);
  float bright=smoothstep(-.30,.78,.43*top+.72*daySide-.44*depth+.13*(fluff.b-.5));
  float silver=smoothstep(.05,.22,column)*(1.-smoothstep(.25,.62,column))
    *exp(-2.9*sep)*smoothstep(-.17,.68,daySide);
  vec3 base=mix(vec3(.522,.604,.718),skyHaze,.26+.22*(1.-top));
  base*=.91+.12*fluff.b;
  vec3 crown=mix(vec3(.965,.975,.99),skyWarm,.33*skyPhase.x*(.42+.58*exp(-2.4*sep)));
  vec3 color=mix(base,crown,bright);
  color=mix(color,vec3(.993,.979,.937),silver*.41);
  return vec4(color,alpha);
}
vec3 daylightSky(vec3 d,float az,float alt,float sep,vec3 underlying,inout float coverSky){
  float reveal=smoothstep(.016,.154,alt);
  if(reveal<.001)return underlying;
  float deck=dayCloudLook.z,wet=dayCloudLook.w;
  float high=max(.0,d.y);
  // Warm light and suspended moisture remain near the horizon. No color
  // from this programme feeds the terrain, the physical fog, or the sun.
  float up=1.-exp(-2.96*high);
  float glow=skyPhase.x*skyAir.w*exp(-6.1*max(0.,alt-.023));
  float forward=.35+.65*exp(-1.68*sep);
  vec3 airy=mix(horizon,skyHaze,.32+.24*wet);
  vec3 blue=mix(airy,topCol,up);
  blue=mix(blue,skyWarm,min(.74,glow*forward*.91));
  vec2 compass=vec2(sin(az),1.-cos(az));
  vec2 drift=farAirWind.xy*farAirClock*.00163+cameraPosition.xz*.000031;
  float cover=0.;
  if(dayCloudLook.y>.033&&alt>.175){
    // Discontinuous ice filaments high above the lower cloud. Their
    // axes vary by resort and the two scales don't share a repeat.
    vec2 roof=d.xz/(.55+high);
    float turn=.49+3.33*dayCloudSeed.y;
    vec2 layer=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*roof;
    vec2 q=layer*vec2(.84,1.29)+dayCloudSeed+drift*.47;
    vec3 feathers=texture2D(dayCloudDensity,q*.83+vec2(.42,.29)).rgb;
    vec3 strand=texture2D(dayCloudDensity,q*vec2(.99,1.75)+.12*feathers.rg).rgb;
    float islands=smoothstep(.29,.75,.73*feathers.r+.27*feathers.g);
    float ribbon=smoothstep(.24,.78,.69*strand.r+.31*strand.g);
    float cirrus=islands*(.34+.66*ribbon)*dayCloudLook.y*smoothstep(.175,.385,alt)*.57;
    vec3 lit=mix(vec3(.739,.821,.909),vec3(.968,.972,.951),
      .26+.39*exp(-2.8*sep)+.32*smoothstep(.19,.71,strand.b));
    blue=mix(blue,lit,cirrus);
    cover=cirrus*.61;
  }
  if(deck>.10&&alt<.52){
    // A low broken bank over the range; the denser, level foot stays
    // cooler than the cloud tops. Angular coordinates wrap the compass.
    vec2 q=vec2(compass.x*1.09+compass.y*.51,compass.y*.47-compass.x*.26+alt*.92)+dayCloudSeed+drift;
    vec3 banks=texture2D(dayCloudDensity,q*.72).rgb;
    vec2 side=normalize(sunDir.xz+vec2(.001));
    vec3 litSide=texture2D(dayCloudDensity,q*.72+side*.036).rgb;
    float rim=.255+.158*(banks.r-.45)+.039*(banks.b-.46)+.065*deck;
    float foot=smoothstep(.028,.172,alt);
    float envelope=foot*(1.-smoothstep(rim-.039,rim+.107,alt));
    float cloud=smoothstep(.25,.77,banks.g*.40+banks.r*.60);
    float opacity=deck*(1.-exp(-1.9*envelope*(.32+.68*cloud)));
    float direct=smoothstep(-.20,.83,.57*smoothstep(.095,.292,alt)+.81*(banks.r-litSide.r)-.19*opacity);
    vec3 dark=mix(vec3(.548,.642,.742),skyHaze,.21);
    vec3 top=mix(vec3(.873,.912,.945),skyWarm,.29*skyPhase.x*forward);
    blue=mix(blue,mix(dark,top,direct),opacity);
    cover=1.-(1.-cover)*(1.-opacity*.83);
  }
  if(dayCloudLook.x>.16&&alt>.184&&alt<.65){
    const float arc=.5235987756;
    float flow=dot(drift,vec2(cos(az),sin(az)));
    float adv=az-clamp(flow,-.72,.72);
    float slot=floor(adv/arc+.5);
    float side=adv>slot*arc?1.:-1.;
    vec4 farPuff=daylightPuffs(slot+side,adv,alt,sep);
    vec4 puff=daylightPuffs(slot,adv,alt,sep);
    blue=mix(blue,farPuff.rgb,farPuff.a);
    blue=mix(blue,puff.rgb,puff.a);
    cover=1.-(1.-cover)*(1.-farPuff.a)*(1.-puff.a);
  }
  // Direct solar transmission drops more quickly than the blue sky
  // contribution; otherwise the little disc appears painted on the
  // face of a thick cloud. The warm edge light above stays independent.
  float solar=clamp(cover+.42*smoothstep(.24,.65,cover),0.,.998);
  coverSky=mix(coverSky,solar,reveal);
  return mix(underlying,blue,reveal);
}
`
// Bright stars use J2000 coordinates and visual magnitudes from the
// Astronomical Almanac bright-star table, p.93 (WA State Library archive):
// https://library.dbca.wa.gov.au/static/Journals/080575/080575-2008.pdf#page=95
// The dim backdrop is generated art, not a date-specific ephemeris.
const brightSky=[
  [101.287,-16.716,-1.47,.15],[95.987,-52.696,-.72,.45],[219.901,-60.836,-.27,.64],
  [213.915,19.183,-.04,.90],[279.235,38.784,.03,.11],[79.172,45.998,.08,.70],
  [78.635,-8.202,.15,.10],[114.825,5.225,.34,.50],[24.428,-57.237,.45,.16],
  [88.793,7.407,.50,1],[210.956,-60.373,.60,.12],[186.650,-63.099,.75,.12],
  [297.696,8.868,.77,.21],[68.980,16.509,.85,.90],[201.298,-11.161,.98,.16],
  [247.352,-26.432,1.09,.99],[116.329,28.026,1.15,.82],[344.413,-29.622,1.16,.19],
  [310.358,45.280,1.25,.16],[191.930,-59.689,1.30,.15],[152.093,11.967,1.35,.16],
  [104.656,-28.972,1.51,.15],[113.650,31.888,1.59,.26],[263.402,-37.104,1.62,.17],
  [187.792,-57.113,1.63,.91],[81.283,6.350,1.64,.14],[81.573,28.608,1.68,.18],
  [138.300,-69.717,1.68,.20],[84.053,-1.202,1.70,.15]
]
// North Galactic Pole, ESA Gaia astrometry documentation, chapter 3.1:
// https://gea.esac.esa.int/archive/documentation/GDR1/Data_processing/chap_cu3ast/sec_cu3ast_intro.html
const eqPoint=(ra,dec)=>vec(Math.cos(dec)*Math.cos(ra),Math.sin(dec),Math.cos(dec)*Math.sin(ra))
const galacticPole=eqPoint(192.85948*rad,27.12825*rad)
const starW=2048,starH=1024
let starPixels
function nightAtlas(){
  if(!starPixels){
    const w=starW,h=starH,points=new Uint8Array(w*h*2),rng=random(736389)
    const put=(ra,dec,light,radius,amber)=>{
      const u=(ra/(2*PI)+.5)*w-.5,v=(dec/PI+.5)*h-.5
      const cos=Math.max(.18,Math.cos(dec)),rx=Math.ceil(radius*2/cos),ry=Math.ceil(radius*2)
      for(let y=Math.max(0,Math.floor(v)-ry);y<=Math.min(h-1,Math.ceil(v)+ry);y++)
        for(let x=Math.floor(u)-rx;x<=Math.ceil(u)+rx;x++){
          const z=(x-u)*cos,dy=y-v,d=(z*z+dy*dy)/(radius*radius)
          if(d>4.1)continue
          const i=2*(y*w+((x%w+w)%w)),value=Math.round(255*light*Math.exp(-d*1.57))
          if(value>points[i]){
            points[i]=value;points[i+1]=Math.round(value*amber)
          }
        }
    }
    for(let i=0;i<7650;i++){
      const ra=(rng()-.5)*2*PI,dec=Math.asin(2*rng()-1)
      const latitude=Math.abs(eqPoint(ra,dec).dot(galacticPole))
      const band=Math.exp(-158*latitude*latitude)
      const visible=.42+.58*band
      if(rng()>visible)continue
      const rich=rng(),warm=rng()*.64
      put(ra,dec,(.085+.33*rich**2.7)*(1+.17*band),.41+.46*rich**1.9,warm)
    }
    for(const [ra,dec,mag,warm] of brightSky){
      const power=1/(1+.35*Math.pow(10,.40*mag))
      put(ra*rad,dec*rad,.48+.46*power,.68+.55*power,warm)
    }
    starPixels=points
  }
  const texture=new T.DataTexture(starPixels,starW,starH,T.RGFormat)
  texture.name='J2000 night field'
  texture.wrapS=T.RepeatWrapping
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}
function nightArtFrame(c,storm){
  const w=c.m.weather,night=w===5&&!storm,forecast=forecastLook(c),hour=skyHour(c)
  const dusk=storm||w===5?0:forecast===3?.94:hour===4?1:hour===3?.54:hour==null&&w===2?.86:0
  const lat=({boreal:69,tasman:-44,condor:-33,asahi:36,cairn:57,vambril:46}[c.m.id]??46)*rad
  // Set a fixed sidereal orientation for each fictional resort. There is
  // no location/date lookup, and the star pattern does not follow the skier.
  const spin=(c.m.id==='boreal'?124:c.m.id==='tasman'?90:c.m.id==='condor'?98:c.m.id==='vento'?168:174+c.m.seed%37)*rad
  const ez=vec(-Math.sin(spin),0,Math.cos(spin)),up=eqPoint(spin,lat)
  const north=vec(-Math.sin(lat)*Math.cos(spin),Math.cos(lat),-Math.sin(lat)*Math.sin(spin))
  const toStars=new T.Matrix3().set(ez.x,up.x,-north.x,ez.y,up.y,-north.y,ez.z,up.z,-north.z)
  const l=c.length,x=c.center(l),bottom=c.middle(l)
  const lamp=(side,y,d)=>vec(x+side,bottom+y,-d)
  return {nightDayStyle:{value:new T.Vector2(Number(night),dusk)},celestialFrame:{value:toStars},
    nightField:{value:null},lampVillage:{value:lamp(-96,22,l+590)},
    lampHamlet:{value:lamp(234,54,l+365)},lampHutA:{value:lamp(-318,96,l+128)},
    lampHutB:{value:lamp(317,101,l+305)}}
}
const nightSkyArt=`
uniform vec2 nightDayStyle;
uniform mat3 celestialFrame;
uniform sampler2D nightField;
uniform vec3 lampVillage,lampHamlet,lampHutA,lampHutB;
vec3 stellarSky(vec3 ray,float height,float moonGap,float through){
  vec3 dir=normalize(celestialFrame*ray);
  float ra=atan(dir.z,dir.x);
  float dec=asin(clamp(dir.y,-1.,1.));
  vec2 field=texture2D(nightField,vec2(ra/6.2831853+.5,dec/3.14159265+.5)).rg;
  float warm=field.y/max(.008,field.x);
  vec3 starlight=mix(vec3(.66,.80,1.),vec3(1.,.82,.65),warm);
  float clear=smoothstep(.005,.188,height)*smoothstep(.016,.44,moonGap)*through;
  vec3 galacticPole=vec3(-.86766615,.45598378,-.19807637);
  float latitude=dot(dir,galacticPole);
  // A broad dusty lane and smaller dark splits along the real Galactic
  // equator. Light is faint and diffuse: the main stars remain points.
  vec2 filaments=vec2(dir.x*.77+dir.z*.33+dir.y*.78,dir.y*.69-dir.x*.33+dir.z*.61);
  vec3 dust=texture2D(grain,filaments*vec2(1.35,1.76)+.248).rgb;
  float rag=texture2D(grain,filaments*vec2(3.31,4.12)+.467).b;
  float plane=latitude+.032*(dust.r-.5)+.016*(rag-.5);
  float halo=exp(-57.*plane*plane),lane=exp(-1050.*(plane+.016)*(plane+.016));
  float band=halo*(.35+.65*dust.g)*(1.-.57*lane*smoothstep(.36,.76,rag));
  vec3 galactic=mix(vec3(.037,.048,.079),vec3(.106,.099,.107),dust.b)*band*.73;
  return (starlight*field.x*.93+galactic)*clear;
}
vec3 oppositeGlow(vec3 color,vec3 dir,float alt,float fogged,float strength){
  vec2 sunAcross=sunDir.xz/max(.02,length(sunDir.xz));
  vec2 lookAcross=dir.xz/max(.02,length(dir.xz));
  float away=smoothstep(.12,.86,-dot(lookAcross,sunAcross));
  float middle=.223+.083*sunDir.y;
  float p=(alt-middle)/.122;
  float rose=exp(-1.23*p*p)*smoothstep(.055,.113,alt)*(1.-smoothstep(.275,.493,alt));
  float blue=exp(-26.*(alt+.007)*(alt+.007))*(1.-smoothstep(.04,.154,alt));
  vec3 earthShadow=vec3(.252,.338,.505);
  vec3 belt=vec3(.810,.490,.587);
  color=mix(color,earthShadow,blue*away*strength*.30);
  return mix(color,belt,rose*away*strength*(1.-.40*fogged)*.54);
}
// Paint little windows on the existing distant land. Planes have real
// world anchors and parallax; the depth-tested terrain still occludes
// them. These values are never fed back into the lights or weather.
vec2 lampPlane(vec3 ray,vec3 point,out float travel){
  vec3 to=point-cameraPosition;
  travel=length(to);
  if(travel<660.||dot(ray,to)<travel*.961)return vec2(999.);
  vec2 right=normalize(vec2(-to.z,to.x));
  vec3 normal=normalize(to);
  vec3 across=vec3(right.x,0.,right.y);
  vec3 upwards=normalize(cross(normal,across));
  if(upwards.y<0.)upwards=-upwards;
  float reach=travel/max(.10,dot(ray,normal));
  vec3 p=ray*reach-to;
  return vec2(dot(p,across),dot(p,upwards));
}
float glowHamlet(vec3 ray,vec3 point,float size,float shift){
  float travel;
  vec2 p=lampPlane(ray,point,travel);
  float land=1.-smoothstep(.45,1.,length(p/vec2(size,size*.282)));
  if(land<.004)return 0.;
  vec2 beads=p/vec2(12.64,8.85);
  vec2 cell=floor(beads);
  float seed=starHash(cell+vec2(55.41+shift,69.67));
  float site=smoothstep(.42,.76,seed);
  vec2 n=vec2(fract(seed*15.84),fract(seed*23.61));
  vec2 led=(fract(beads)-(.18+.64*n))*vec2(12.64,8.85);
  float distance2=dot(led,led);
  float flash=exp(-distance2/(1.44+.88*n.y))+.21*exp(-distance2/5.75);
  float air=1.-smoothstep(960.,3650.,travel);
  return land*site*flash*(.32+.43*site)*air;
}
float glowHut(vec3 ray,vec3 point){
  float travel;
  vec2 p=lampPlane(ray,point,travel);
  if(abs(p.x)>9.||abs(p.y)>5.)return 0.;
  vec2 unitAbs=abs(vec2(abs(p.x)-1.45,p.y+.22));
  float panes=(1.-smoothstep(.60,1.20,unitAbs.x))*(1.-smoothstep(.48,1.05,unitAbs.y));
  float cloud=exp(-dot(p,p)*.085)*.19;
  return (panes*.65+cloud)*(1.-smoothstep(960.,3150.,travel));
}
vec3 valleyWindows(vec3 d,float alt,float land){
  if(alt<-.254||alt>.036||land<.53)return vec3(0.);
  float footing=smoothstep(-.253,-.190,alt)*(1.-smoothstep(-.014,.028,alt));
  float village=glowHamlet(d,lampVillage,85.,.17);
  float hamlet=glowHamlet(d,lampHamlet,56.,19.8);
  float huts=glowHut(d,lampHutA)+glowHut(d,lampHutB);
  return vec3(1.,.56,.218)*(village+hamlet*.77+huts*.70)
    *footing*smoothstep(.54,.87,land)*.86;
}
`
const richerSky=`
uniform vec4 skyAir,skyPhase;
uniform vec3 skyHaze,skyWarm;
uniform vec2 cloudWind;
float cloudField(vec2 q) {
  vec3 body=texture2D(grain,q).rgb;
  vec3 fringe=texture2D(grain,q*2.21+vec2(.131,.307)).rgb;
  return .57*body.r+.31*fringe.g+.12*body.b;
}
float starHash(vec2 p){
  p=fract(p*vec2(.1031,.1030));
  p+=dot(p,p.yx+33.33);
  return fract((p.x+p.y)*p.x);
}
#ifndef DISTANCE_FOG
${nightSkyArt}
#endif
float faintStars(vec2 p){
  vec2 cell=floor(p),f=fract(p);
  float r=starHash(cell+3.21);
  vec2 at=vec2(.18)+.64*vec2(starHash(cell+1.6),starHash(cell+6.7));
  float radius=.44+.73*pow(starHash(cell+14.3),2.);
  vec2 dx=dFdx(p),dy=dFdy(p);
  vec2 pixel=max(vec2(.005),sqrt(dx*dx+dy*dy));
  float star=1.-smoothstep(radius*.25,radius+.57,length((f-at)/pixel));
  return step(.948,r)*star*mix(.14,.68,pow(starHash(cell+20.1),3.0));
}
vec3 alpineAir(vec3 d,float az,float alt,float sep,out float obscured){
  float night=skyPhase.z;
  float height=max(.0,d.y);
  float up=1.-exp(-3.25*height);
  float around=.45+.55*pow(max(.0,dot(normalize(vec3(d.x,.07,d.z)),
    normalize(vec3(sunDir.x,.07,sunDir.z)))),2.25);
  float warm=skyPhase.x*skyAir.w*around*exp(-5.6*max(0.,alt-.018));
  vec3 edge=mix(horizon,skyHaze,.22+.33*skyAir.z);
  vec3 sky=mix(edge,topCol,up);
  sky=mix(sky,skyWarm,min(.77,warm*.92));
  vec2 base=d.xz/(.24+height);
  vec2 advect=cloudWind*(clock*.00125)+cameraPosition.xz*.000042;
  vec2 bank=base*vec2(.42,.31)+advect+vec2(.177,.512);
  vec2 highMap=base*vec2(.34,1.04)+advect*.54+vec2(.659,.203);
  float lower=cloudField(bank);
  float highs=cloudField(highMap);
  float threshold=.664-.338*skyAir.x;
  float mass=smoothstep(threshold-.05,threshold+.13,lower);
  float wisps=smoothstep(.545-.087*skyAir.x,.729,highs);
  float foot=smoothstep(-.087,.105,alt);
  float bound=mass*skyAir.y*foot;
  float vapour=wisps*(.39+.13*(1.-skyAir.y))*smoothstep(.028,.24,alt);
  if(night>.5){
    vec3 darkCloud=mix(vec3(.042,.066,.109),vec3(.151,.202,.272),lower*.65);
    float shelf=foot*smoothstep(.38,.71,lower);
    sky=mix(sky,darkCloud,bound*.82+vapour*.19);
    float pin=faintStars(vec2((az/6.283185+.5)*157.,alt*101.));
    float nook=smoothstep(.013,.20,sep)*smoothstep(-.023,.22,alt);
    #ifndef DISTANCE_FOG
    if(nightDayStyle.x>.5)sky+=stellarSky(d,alt,sep,1.-bound*.93-vapour*.54);
    else
    #endif
    sky+=vec3(.84,.92,1.)*pin*nook*(1.-bound*.95-vapour*.44);
    if(aurora>.5){
      float tilt=.063*sin(az*5.6+clock*.044)+.035*sin(az*12.1-clock*.011);
      float bend=texture2D(grain,vec2(az*.33+clock*.0016,.271)).b;
      float curtain=alt-.177-tilt-.096*(bend-.5);
      float rays=texture2D(grain,vec2(az*2.32+clock*.0016,.027+alt*.019)).g;
      float rising=smoothstep(-.039,.027,curtain);
      float ribbon=exp(-abs(curtain)*22.)*(.31+.53*rays)*rising;
      float wisp=exp(-max(.0,curtain)*7.2)*rising*smoothstep(.19,.80,rays);
      float clearAir=(1.-.68*shelf*skyAir.x)*(1.-smoothstep(2.5,3.09,abs(az)));
      sky+=(vec3(.052,.52,.36)*ribbon+vec3(.152,.112,.28)*wisp*.5)*clearAir;
    }
    obscured=bound*.89+vapour*.45;
  }else{
    vec2 towards=normalize(sunDir.xz+vec2(.001))*vec2(.065,.043);
    float shoulder=texture2D(grain,bank+towards).r;
    float billow=clamp(.42+1.34*(lower-shoulder)+.48*(lower-.47),0.,1.);
    vec3 under=mix(vec3(.55,.64,.75),skyHaze,.3+.22*skyAir.z);
    under*=mix(1.,.84,skyPhase.w*bound);
    vec3 cap=mix(vec3(.90,.936,.971),skyWarm,min(.75,warm*.72));
    vec3 cloud=mix(under,cap,billow);
    cloud=mix(cloud,skyHaze,.16*skyAir.z);
    sky=mix(sky,cap,vapour*(.91-.42*bound));
    sky=mix(sky,cloud,bound);
    // A snowy deck is almost continuous, with only soft light diffusing
    // through. A merely cloudy day retains breaks and a higher ceiling.
    sky=mix(sky,mix(skyHaze,under,billow*.51),.32*skyPhase.w*foot);
    obscured=clamp(bound*.94+vapour*.38+skyPhase.w*.33,.0,.96);
  }
  return sky;
}
vec3 sunAndMoon(vec3 dir,float sep,float through){
  if(skyPhase.z>.5){
    vec3 right=normalize(cross(vec3(.0,1.,.0),sunDir));
    vec3 vertical=normalize(cross(sunDir,right));
    vec2 p=vec2(dot(dir,right),dot(dir,vertical))/.0083;
    float r=length(p);
    float aa=clamp(fwidth(r)*.65,.011,.21);
    float disk=(1.-smoothstep(1.-aa,1.+aa,r))*step(.99,dot(dir,sunDir));
    float frontal=sqrt(max(.0,1.-dot(p,p)));
    float phase=smoothstep(-.075,.079,dot(vec3(p,frontal),normalize(vec3(-.63,.16,.87))));
    float surface=disk>.001?texture2D(grain,p*.048+vec2(.634,.47)).r:.5;
    float limb=.75+.25*frontal;
    return vec3(.66,.76,.87)*through*(.041*exp(-24.*sep)+.063*exp(-90.*sep)
      +disk*phase*limb*(.91+.2*surface));
  }
  float alpha=clamp(fwidth(sep)*.71,.0006,.003);
  float disc=1.-smoothstep(.0055-alpha,.0055+alpha,sep);
  float halo=.21*exp(-14.*sep)+.27*exp(-49.*sep)+.19*exp(-147.*sep);
  vec3 tone=mix(sunCol,skyWarm,.66*skyPhase.x);
  return tone*(halo*through*(.46+.54*sunSeen)+disc*through*through*sunSeen*.99);
}
// Below the horizon the dimmest gates often sit against the far valley
// rather than against renderable ground. Preserve the calibrated valley
// sky for steep downward rays and blend nearer the skyline. Wet weather
// can haze the separate land texture without changing the valley sky,
// course fog, lamp exposure, or marker art.
vec3 legacyValley(vec4 hills,float lum,vec2 uv,vec3 direction,float az,float alt,float sep){
  vec3 sky=horizon;
  if(weather>4.5){
    float f=fbm(vec2(az*.19-clock*.002,.07));
    float u=alt-.10-.056*sin(az*6.+clock*.04)-.16*f;
    float streak=texture2D(grain,vec2(az*1.31+clock*.003,alt*.082)).r;
    float seam=1.-smoothstep(2.5,3.05,abs(az));
    float light=exp(-abs(u)*13.)*(.22+streak*.7)*seam;
    sky+=vec3(.043,.65,.36)*light*smoothstep(-.05,.04,u)*aurora;
    sky+=vec3(.23,.05,.34)*exp(-abs(u-.13)*11.)*streak*seam*aurora;
    sky+=stars(vec2(az,alt)*135.)*.78;
  }
  float lit=farLit(direction,alt,az,lum);
  hills.rgb=mix(hills.rgb,hills.rgb*mix(shadeCol,glowCol,lit),farSun.y);
  if(liveRange.w>.001){
    float rim=smoothstep(.085,.32,alt)*exp(-4.6*abs(az-.12));
    vec3 warm=vec3(1.16,1.038,.92),cool=vec3(.72,.80,.91);
    hills.rgb*=mix(vec3(1.),mix(cool,warm,clamp(lit*(1.-liveRange.y)+rim*liveRange.y,0.,1.)),liveRange.x);
  }
  #ifdef OPEN_LAND
    // The open mountains stand in front of the land in the picture: its stone is as cold as theirs, and miles of air soften it.
    float farDay=smoothstep(.08,.5,dot(horizon,vec3(.3,.56,.14)));
    float farGrey=dot(hills.rgb,vec3(.3,.56,.14));
    hills.rgb=mix(hills.rgb,mix(vec3(.17,.20,.25),vec3(.80,.86,.94),smoothstep(.04,.86,farGrey))*farDay,.85*farDay);
    hills.rgb=mix(hills.rgb,horizon,.16+.22*(1.-smoothstep(-.05,.16,alt)));
  #endif
  float visible=hills.a*(1.-smoothstep(.394,.50,abs(az)/3.769911))*(1.-smoothstep(.93,.996,uv.y));
  #ifdef DISTANCE_FOG
    if(visible>.001)hills.rgb=stormPanorama(hills.rgb,direction,sky,true);
  #endif
  #ifndef DISTANCE_FOG
    // This branch is the old steep downward valley transition; attenuate
    // the same low photographic colour here, not just on its upper half.
    visible*=1.-rockFootFog*fadingRockFoot(alt,az)*.83;
  #endif
  vec3 color=mix(sky,hills.rgb,visible);
  vec2 delta=vec2(az-atan(sunDir.x,-sunDir.z),alt-asin(sunDir.y));
  float rays=pow(abs(cos(atan(delta.y,delta.x)*7.)),24.);
  float halo=.028/(.076+sep)+.25*exp(-13.*sep)+.43*exp(-48.*sep);
  float shine=(1.-smoothstep(.012,.020,sep))+rays*exp(-24.*sep)*.53;
  float power=weather==5.?.23:weather==3.?.38:1.;
  color+=sunCol*halo*power*(.91-.65*visible)*(.3+.7*sunSeen);
  color+=shine*sunCol*(1.-visible*.93)*(weather==3.?.18:1.)*sunSeen;
  float valley=1.-smoothstep(-.30,.15,alt);
  float haze=min(.9,valley*(.32+.55*fbm(vec2(az*.65+clock*.0004,alt*2.90)))*(1.+1.1*farSun.y));
  return mix(color,valleyCol,haze);
}
`
// Forecast labels, not just palette IDs: Boreal keeps its polar lighting
// even when the chosen weather really is Overcast or Snowing. The three
// native snow palettes also use storm air when no forecast is selected.
function distanceFog(course,fog){
  const weather=course.day?.sky.id
  const storm=weather?weather==='cloud'||weather==='snow':course.m.weather===3
  if(!storm)return null
  return {stormDensity:{value:fog.density},stormFog:{value:fog.color.clone().convertLinearToSRGB()}}
}
const stormDistances=`
uniform float stormDensity;
uniform vec3 stormFog;
float stormTransmission(vec3 ray){
  // The course uses display-space FogExp2 with this same height correction.
  // Compute view depth in metres, not clip-space depth (artificially
  // compressed for the rings) or the 10 m sky dome's radius.
  float depth=max(0.,-(viewMatrix*vec4(ray,0.)).z)*stormDensity;
  float thin=clamp(exp(-ray.y*.006),.55,1.45);
  return exp(-depth*depth*thin);
}
`
// Stable distant relief at hundreds-of-metres scale. Snow texture noise
// was meant for 1 m snow and aliases in a derivative normal at kilometres.
const distantWinterNoise=`
float winterHash(vec2 p){
  p=fract(p*vec2(.1031,.1173));
  p+=dot(p,p.yx+19.17);
  return fract((p.x+p.y)*p.x);
}
float winterNoise(vec2 p){
  vec2 k=floor(p),t=fract(p);
  t=t*t*(3.-2.*t);
  return mix(mix(winterHash(k),winterHash(k+vec2(1.,0.)),t.x),
    mix(winterHash(k+vec2(0.,1.)),winterHash(k+1.),t.x),t.y);
}
`
const distantStone=`
float fadingRockFoot(float alt,float az){
  // Break the lip of the low haze along the valley; no uniform pink sheet.
  float edge=alt+.017*(winterNoise(vec2(az*8.3,.32))-.50);
  return 1.-smoothstep(-.16,.086,edge);
}
`
const forecastAir=`
uniform float alpineInversion,alpinePolar;
uniform vec2 alpineWind;
float inversionEdge(){
  // A deck is lower relative to the eye high on a run; from the valley
  // it rises towards the local horizon. Existing terrain still occludes it.
  return clamp((alpineInversion-cameraPosition.y)/990.+.023,-.166,.092);
}
float inversionCoverage(float alt,float crest){
  return (1.-smoothstep(crest-.071,crest+.024,alt))*smoothstep(-.30,-.156,alt);
}
`
// One optical layer for every far surface behind the storm. Sampling by
// the same view ray makes a cloud passing across the skyline continuous
// from the open sky to the photograph and both real depth bands.
const alpineStormDeck=`
uniform float alpineCloudClock;
vec4 stormDeck(float az,float alt){
  if(alt<-.13)return vec4(0.);
  vec2 adv=alpineWind*(alpineCloudClock*.014)+cameraPosition.xz*.000073;
  // Use a circular compass, not raw azimuth as plane coordinates. Both
  // textures and the cover modulation meet smoothly straight uphill.
  vec2 loop=vec2(sin(az),1.-cos(az));
  vec2 base=vec2(.79*loop.x+.21*loop.y+.28*alt,
    2.38*alt-.123*loop.x+.35*loop.y)+adv+vec2(.241,.53);
  vec3 billow=texture2D(grain,base).rgb;
  float fibres=texture2D(grain,base*vec2(2.07,1.69)+vec2(.19,.37)).g;
  float body=.67*billow.r+.33*billow.g;
  float front=smoothstep(.24,.73,body*.81+fibres*.19);
  // Broken cloud base: a wide soft edge and thinner patches through which
  // the snowy upper faces can still be seen. No ridge tint or separate lid.
  float baseHeight=.039+.133*(body-.49)+.051*(fibres-.50)+.021*sin(az*4.+.35);
  float density=.73+.267*smoothstep(.21,.83,front);
  float veil=smoothstep(baseHeight-.068,baseHeight+.116,alt)*density;
  vec3 slate=mix(vec3(.35,.421,.506),vec3(.607,.662,.724),front);
  vec3 polar=mix(vec3(.088,.133,.199),vec3(.265,.337,.425),front);
  return vec4(mix(slate,polar,alpinePolar),veil);
}
vec3 behindStormDeck(vec3 scene,float az,float alt){
  vec4 deck=stormDeck(az,alt);
  return mix(scene,deck.rgb,deck.a);
}
`
// A depth-mapped hint of ecology, using the current grain as a stand and
// canopy pattern. No trees are spawned and no silhouette or land alpha
// changes. Keep dry/open mountains free of a painted conifer belt.
function farValleyFrame(c){
  const m=c.m,open=m.open??.15
  const forest=clamp((m.forest-.32)/.96)*clamp(1-open*.70)
  return new T.Vector4(forest,.0127*m.seed,c.middle(c.length*.57)+48,.29+.44*open)
}
// Premium landscape optics. Use the same air along rays to the sky,
// mountains and inhabited basin; none of these paths draw on the piste.
function summitCloudFrame(c,air,clock,wet){
  const m=c.m,high=smooth(1810,2870,m.summit??2400),seed=m.seed??1
  const polar=m.weather===5,fresh=c.day?.sky.visual
  const power=m.weather===3||polar||wet||fresh==='valley-fog'||fresh==='alpine-storm'?0:(.11+.66*high)
  const level=c.middle(c.length*.48)-11-21*(1-high)
  const centre=c.length*.80+385
  const fog=new T.Color((m.light||lightSets[m.weather])[2]).convertLinearToSRGB()
  const gray=.30*fog.r+.53*fog.g+.17*fog.b
  const basinAir=fog.clone().lerp(new T.Color(gray*.969,gray*1.005,gray*1.064),polar?.31:.63)
  const colour=air.haze.clone().lerp(new T.Color(.81,.856,.914),.64)
  return {summitCloud:{value:new T.Vector4(level,32+31*high,power,.00141*seed)},
    summitCloudCenter:{value:new T.Vector3((hashR(seed+117)-.5)*236,level,-centre)},
    summitCloudTint:{value:colour},summitCloudTime:clock,basinAir:{value:basinAir}}
}
const summitCloudAir=`
uniform vec4 summitCloud;
uniform vec3 summitCloudCenter,summitCloudTint,basinAir;
uniform float summitCloudTime;
// Cheap continuous 3D dust, evaluated at actual cloud surfaces rather
// than scaling a repeated horizon texture by the view elevation.
float cloudHash(vec3 v){
  v=fract(v*vec3(.1031,.1193,.0973));v+=dot(v,v.yzx+31.32);
  return fract((v.x+v.y)*v.z);
}
float cloudNoise(vec3 p){
  vec3 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
  vec2 u=vec2(mix(cloudHash(a),cloudHash(a+vec3(1,0,0)),b.x),
    mix(cloudHash(a+vec3(0,1,0)),cloudHash(a+vec3(1,1,0)),b.x));
  a.z+=1.;
  vec2 v=vec2(mix(cloudHash(a),cloudHash(a+vec3(1,0,0)),b.x),
    mix(cloudHash(a+vec3(0,1,0)),cloudHash(a+vec3(1,1,0)),b.x));
  return mix(mix(u.x,u.y,b.y),mix(v.x,v.y,b.y),b.z);
}
vec2 summitCloudPath(vec3 ray,float travel,vec3 centre,vec3 radius){
  vec3 source=(cameraPosition-centre)/radius;
  vec3 speed=ray/radius;
  float scale=dot(speed,speed);
  float mid=-dot(source,speed)/scale;
  vec3 closest=source+mid*speed;
  float edge=dot(closest,closest);
  if(edge>1.35||mid<380.||mid>travel+max(radius.x,radius.z)*1.15)return vec2(0.);
  // Bulges and cut-outs share a 3-D domain and have different scales.
  vec3 detail=(cameraPosition+mid*ray)*.0104+vec3(summitCloud.w*7.);
  float ragged=.69*cloudNoise(detail)+.31*cloudNoise(detail*2.67+vec3(1.3,7.2,4.7));
  float shell=.24+1.11*ragged;
  if(edge>=shell)return vec2(0.);
  float halfPath=sqrt((shell-edge)/scale);
  float arrive=max(425.,mid-halfPath),leave=min(travel,mid+halfPath);
  vec3 front=source+(arrive+halfPath*.19)*speed;
  vec3 normal=normalize(front/radius);
  float lit=smoothstep(-.34,.66,dot(normal,sunDir)+.30*front.y+.18*(ragged-.50));
  float column=max(0.,leave-arrive)*smoothstep(0.,.53,shell-edge);
  return vec2(column,column*(.17+.76*lit+.07*ragged));
}
vec3 summitCloudWash(vec3 surface,vec3 ray,float travel){
  if(summitCloud.z<.004||travel<425.||ray.y>.12)return surface;
  float width=summitCloud.y;
  float aboveBank=smoothstep(summitCloud.x-width*.63,summitCloud.x+width*.63,cameraPosition.y);
  if(aboveBank<.003)return surface;
  vec3 c=summitCloudCenter+vec3(1.6,0.,-.94)*summitCloudTime;
  float bend=sin(summitCloud.w*11.);
  vec2 paths=summitCloudPath(ray,travel,c+vec3(-161.,-10.,115.),vec3(241.,width*.89,296.));
  paths+=summitCloudPath(ray,travel,c+vec3(107.,15.,-71.),vec3(281.,width*.81,367.));
  paths+=summitCloudPath(ray,travel,c+vec3(358.+65.*bend,23.,-369.),vec3(202.,width*.72,243.));
  paths+=summitCloudPath(ray,travel,c+vec3(-411.+58.*bend,6.,-218.),vec3(187.,width*.67,230.));
  // A lifted middle crown and a smaller lee fragment break the top
  // of the bank instead of repeating the same flat lens along it.
  paths+=.73*summitCloudPath(ray,travel,c+vec3(9.,42.,31.),vec3(148.,width*.83,177.));
  paths+=.58*summitCloudPath(ray,travel,c+vec3(-243.,31.,-72.),vec3(116.,width*.72,151.));
  if(paths.x<=0.)return surface;
  float light=paths.y/paths.x;
  float film=(1.-exp(-paths.x*.0048))*summitCloud.z*aboveBank;
  vec3 underside=basinAir*vec3(.76,.822,.926);
  vec3 rim=summitCloudTint*vec3(1.06,1.035,1.);
  return mix(surface,mix(underside,rim,light),film);
}
float basinSight(vec3 ray){
  return smoothstep(.11,.69,-ray.z)*(1.-smoothstep(-.177,.019,ray.y));
}
`
const calderaAir=`
uniform vec3 calderaCentre,calderaVent;
vec3 fumarole(vec3 surface,vec3 ray,float travel){
  // A small cool vent inside the breach, not a particle emitter. Let
  // the real faces stop the rays before the steam if they are in front.
  float centreDepth=dot(calderaCentre-cameraPosition,ray);
  if(centreDepth<.1||centreDepth>travel+750.)return surface;
  float drift=summitCloudTime*.041;
  float slope=0.;
  for(int i=0;i<3;i++){
    float step=float(i),age=fract(drift+step*.311);
    vec3 centre=calderaVent+vec3(-98.*age,7.+227.*age,14.*age);
    centre.x+=sin(4.3*age+step*1.78)*(10.+13.*age);
    vec3 radius=vec3(7.+61.*age,24.+44.*age,9.+48.*age);
    vec3 o=(cameraPosition-centre)/radius,r=ray/radius;
    float scale=dot(r,r),mid=-dot(o,r)/scale;
    float edge=dot(o+mid*r,o+mid*r);
    if(edge<1.15&&mid>0.){
      vec3 coord=(cameraPosition+ray*mid)*.026+step;
      float crust=.76+.39*cloudNoise(coord);
      float s=sqrt(max(0.,crust-edge)/scale);
      float overlap=max(0.,min(travel,mid+s)-max(0.,mid-s));
      float fade=smoothstep(.004,.162,age)*(1.-smoothstep(.58,1.,age));
      // Thin toward its edge: a puff, not a bubble.
      slope+=overlap*fade*.0120*smoothstep(0.,.75,crust-edge);
    }
  }
  return mix(surface,mix(basinAir,summitCloudTint,.58),(1.-exp(-slope))*.68);
}
`
const farValleyLand=`
uniform vec4 farValley;
vec3 groveHash(vec2 point){
  vec3 k=fract(vec3(point.xyx)*vec3(.1031,.1030,.0973));
  k+=dot(k,k.yxz+33.33);
  return fract((k.xxy+k.yzz)*k.zyx);
}
float crownAt(vec2 point,vec2 cell){
  vec3 k=groveHash(cell);
  vec2 v=point-cell-vec2(.13+.74*k.x,.08+.75*k.y);
  float height=.44+.63*fract(k.x+.83*k.z);
  float up=clamp(v.y/height,0.,1.);
  float taper=(.39-.36*up)*mix(.70,1.,1.-smoothstep(.43,.92,fract(up*3.5+.39*k.z)));
  float foot=smoothstep(-.064,.080,v.y)*(1.-smoothstep(height-.028,height+.09,v.y));
  return (1.-smoothstep(taper*.52,taper+.086,abs(v.x)))*foot*smoothstep(.12,.39,k.z);
}
float crownMarks(vec2 p){
  // Check the adjacent cells as well: height, position and density
  // vary independently, so the crowns overlap instead of lining up in
  // horizontal rows. These are markings in the rock shader, not meshes.
  vec2 cell=floor(p);
  float side=step(.5,fract(p.x))*2.-1.;
  float crown=max(crownAt(p,cell),crownAt(p,cell+vec2(side,0.)));
  return max(crown,max(crownAt(p,cell-vec2(0.,1.)),crownAt(p,cell+vec2(side,-1.))));
}
vec3 valleyLand(vec3 ground,vec2 map,vec2 stamps,float woods,float flats,float haze,float night){
  if(flats<.003&&woods*farValley.x<.004)return ground;
  // Broad sheltered ground, not a stripe or a marked road. Return it
  // gradually to the original haze outside the lowest apparent floor.
  if(flats>.003){
    float plain=texture2D(grain,map*.28+vec2(.31+farValley.y,.827)).r;
    float breadth=smoothstep(.26,.74,plain);
    vec3 floorTone=ground*mix(vec3(.82,.897,.949),vec3(.97,.988,1.),breadth);
    ground=mix(ground,floorTone,flats*(.32+.29*farValley.w)*haze*(1.-.33*night));
  }
  if(woods*farValley.x>.004){
    vec3 stands=texture2D(grain,map+vec2(farValley.y,.37)).rgb;
    // Patchy stands and small, staggered crown clusters instead of a
    // solid stripe. Larger openings break up the top of the forest.
    float stand=smoothstep(.25,.66,stands.r*.70+.30*stands.g);
    float edge=.48+.66*(stands.r-.50);
    vec3 crowns=texture2D(grain,map*vec2(4.9,6.8)+vec2(.44,.627+farValley.y)).rgb;
    float canopy=smoothstep(edge-.105,edge+.116,.73*crowns.r+.27*crowns.g);
    float needles=crownMarks(stamps+vec2(farValley.y,0.)+(stands.rg-.5)*vec2(3.68,2.87));
    float dark=woods*farValley.x*stand*(.13+.19*canopy+.89*needles)*haze;
    // Keep the local sunlight and gray-blue distance in the canopy.
    vec3 timber=ground*mix(vec3(.48,.62,.69),vec3(.515,.624,.73),night);
    ground=mix(ground,timber,min(.83,dark*.91));
  }
  return ground;
}
`
// Premium backdrop weather only. A tiny angular profile of the *existing*
// meshes is a lookup, not extra geometry: the sky can put wind-driven ice
// above their true view-dependent skyline without drawing it over the piste.
const crestBins=512
const panoramicCrests=new WeakMap()
function pictureCrests(map){
  if(!map?.image||typeof document==='undefined')return null
  if(panoramicCrests.has(map))return panoramicCrests.get(map)
  let heights=null
  try{
    const canvas=document.createElement('canvas'),w=512,h=320
    canvas.width=w;canvas.height=h
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(map.image,0,0,w,h)
    const data=ctx.getImageData(0,0,w,h).data
    const columns=new Float32Array(w)
    columns.fill(-1.57)
    for(let x=0;x<w;x++)for(let y=0;y<h;y++){
      if(data[(y*w+x)*4+3]<155)continue
      // Invert the same photographic UV used by skyFS.
      columns[x]=((.5-(y+.5)/h)*1.413716-.043)/1.14
      break
    }
    heights=new Float32Array(crestBins)
    heights.fill(-1.57)
    for(let i=0;i<crestBins;i++){
      const az=((i+.5)/crestBins-.5)*2*PI
      const x=(.5+az/3.769911)*w-.5
      if(x<0||x>=w-1)continue
      const left=Math.floor(x)
      // Interpolate genuine continuous alpha fronts, not empty columns.
      const a=columns[left],b=columns[left+1]
      heights[i]=Math.min(a,b)>-1.4?mix(a,b,x-left):Math.max(a,b)
    }
  }catch{/* A denied image read must not block the real range or game. */}
  panoramicCrests.set(map,heights)
  return heights
}
// Where the crests of the picture stand, for the snow the wind takes off them.
class CrestProfile{
  constructor(rangeMap,turn){
    const photo=pictureCrests(rangeMap),bytes=new Uint8Array(crestBins*4)
    const h=Float32Array.from({length:crestBins},(_,i)=>{
      const u=.5+turn.x*(((i+.5)/crestBins-.5)*2*PI+turn.y)/3.769911
      return photo?photo[clamp(Math.round(((1-Math.abs(1-(u%2+2)%2)-.5)*3.769911/2/PI+.5)*crestBins-.5),0,crestBins-1)]:-1.57
    })
    for(let i=0;i<crestBins;i++){
      const alt=h[i],l=h[(i-5+crestBins)%crestBins],r=h[(i+5)%crestBins]
      // Exposed brows and shoulders emit, not the whole ridge as a band.
      const salient=smooth(.001,.034,alt-Math.min(l,r))
      const encoded=Math.round(clamp((alt+.48)/1.22)*65535)
      bytes.set([encoded>>8,encoded&255,Math.round(255*salient),255],i*4)
    }
    this.texture=new T.DataTexture(bytes,crestBins,1,T.RGBAFormat)
    this.texture.wrapS=T.RepeatWrapping
    this.texture.minFilter=this.texture.magFilter=T.LinearFilter
    this.texture.needsUpdate=true
  }
}
function farAirFrame(c,profile){
  const m=c.m,wind=c.wind,kind=c.day?.sky.id||'clear'
  const forecast=forecastLook(c),night=m.weather===5,storm=m.weather===3||forecast===2
  const hour=skyHour(c),dawn=hour!=null?hour===0:m.weather===4
  const mean=wind?.mean??0,gust=wind?.amp??0
  const loose=clamp((m.snow-7)/24)*(.47+.53*clamp((3-m.temp)/13))
  const spindrift=night?0:smooth(4.8,8.2,mean+gust*.40)*loose*(storm?.49:1)
  const shadows=night||storm?0:(kind==='cloud'?.11:kind==='thaw'?.25:kind==='frost'?.105:.27)
    *(.48+.52*profile.look.w)
  const clouds=night||storm||forecast===1?0:kind==='thaw'?.31:dawn?.25:kind==='cloud'?.21:0
  const valley=c.middle(c.length*.58)+92
  return {faceWeather:{value:new T.Vector4(-1,0,0,0)},farAirDynamics:{value:new T.Vector4(spindrift,shadows,clouds,valley)},
    farAirWind:{value:new T.Vector3(wind?.dx??1,wind?.dz??0,mean)},
    farAirClock:{value:0}}
}
const premiumFarWeather=`
${faceAir}
uniform vec4 farAirDynamics;
uniform vec3 farAirWind;
uniform float farAirClock;
float crossingShade(vec3 p,vec3 sun){
  if(farAirDynamics.y<.001)return 0.;
  // One slow sheet of passing shade in world space, not parked on a screen
  // or fed to the terrain lights. Both distant relief bands share it.
  float cloudY=farAirDynamics.w+510.;
  vec2 cloudPoint=p.xz+sun.xz*(cloudY-p.y)/max(.26,sun.y);
  vec2 q=cloudPoint*.00099-farAirWind.xy*farAirClock*(.0011+.00048*farAirWind.z)+vec2(.53,.312);
  vec3 soft=texture2D(grain,q).rgb;
  float body=smoothstep(.34,.67,.63*soft.r+.24*soft.g+.13*soft.b);
  return body*farAirDynamics.y;
}
float valleyRibbon(float az,float alt){
  float strength=max(farAirDynamics.z,faceWeather.y*.62);
  if(strength<.001||alt<-.255||alt>.091)return 0.;
  vec2 turn=vec2(sin(az),1.-cos(az));
  vec2 drift=farAirWind.xy*farAirClock*.0022;
  vec2 coord=vec2(turn.x*.96+turn.y*.37,turn.y*.38-turn.x*.095)+vec2(.68,.528)+drift;
  vec3 body=texture2D(grain,coord).rgb;
  float base=clamp((farAirDynamics.w-cameraPosition.y)*.00070-.075,-.198,.018);
  float center=base+.018*(body.b-.5)+.009*sin(az*6.+.38);
  float across=abs(alt-center);
  if(across>.041)return 0.;
  float fleecy=texture2D(grain,coord*2.87+vec2(.26,alt*6.4)).g;
  float patches=smoothstep(.30,.69,.79*body.r+.21*fleecy);
  float sheet=(1.-smoothstep(.007,.034,across+.008*(fleecy-.5)));
  return strength*patches*sheet*(.52+.48*smoothstep(.30,.70,body.g));
}
`
// M16 is an optical backdrop only. Existing weather labels select a
// regime without feeding these values into piste fog, snow or lights.
function wetBackdropFrame(c,storm,fog){
  const preset=forecastLook(c),kind=c.day?.sky.id
  const mode=preset===2?3:preset===1?4:storm?(kind==='cloud'?1:2):0
  const [depth,opening]=[[0,0],[.43,.74],[.67,.65],[.87,.43],[.48,.68]][mode]
  const valley=c.middle(c.length*.51)+49,crest=c.middle(0)+118
  return {wetBackdropStyle:{value:new T.Vector4(mode,depth,opening,Number(c.m.weather===5))},
    wetBackdropHeights:{value:new T.Vector4(valley,crest,.0131*c.m.seed,.43+mode*.054)},
    wetCourseAir:{value:fog.color.clone().convertLinearToSRGB()}}
}
const wetWeatherBackdrop=`
uniform vec4 wetBackdropStyle,wetBackdropHeights;
uniform vec3 wetCourseAir;
vec3 saturatedValleyAir(vec3 color,vec3 ray){
  // Clear air still shows all the range layers. Below the low storm
  // deck, fully scattered light is the SAME colour as the existing
  // FogExp2 backing on the course, not a separately painted basin.
  if(wetBackdropStyle.x<1.5)return color;
  float progress=1.-smoothstep(-.033,.046,ray.y);
  return mix(color,wetCourseAir,progress);
}
float wetOpening(){
  // Long, uneven gaps between showers, not a flashing lightning effect.
  float t=farAirClock;
  float pulse=.51+.34*cos(.059*t+.69)+.14*cos(.104*t+1.73);
  return wetBackdropStyle.z*smoothstep(.27,.76,pulse);
}
float cloudPath(vec3 ray,float distance,float level,float width){
  // The derivative of this smooth cumulative profile is a soft slab.
  // Integrate only to the surface: separate ranges share air but not
  // identical optical distance. The near-horizontal limit has no jump.
  float first=min(180.,distance);
  float a=cameraPosition.y+first*ray.y-level;
  float b=cameraPosition.y+distance*ray.y-level;
  if(abs(ray.y)<.004){
    float x=.50*(a+b)/width;
    return (distance-first)*max(0.,1.-x*x);
  }
  float integral=abs(smoothstep(-width,width,a)-smoothstep(-width,width,b));
  return integral*(1.3333333*width)/abs(ray.y);
}
vec4 wetLayers(vec3 ray,float distance){
  float kind=wetBackdropStyle.x,sev=wetBackdropStyle.y;
  float down=wetBackdropHeights.x,upper=wetBackdropHeights.y;
  // Sample a coherent compass of cloud from the same world location
  // for the dome and both bands, including rays grazing the horizon.
  float towardFloor=ray.y*sign(down-cameraPosition.y);
  float towardTop=ray.y*sign(upper-cameraPosition.y);
  float floorAt=clamp(abs(down-cameraPosition.y)/max(.032,towardFloor),430.,2540.);
  float topAt=clamp(abs(upper-cameraPosition.y)/max(.032,towardTop),520.,3750.);
  float floorProbe=mix(1740.,floorAt,smoothstep(.018,.123,towardFloor));
  float topProbe=mix(2210.,topAt,smoothstep(.022,.132,towardTop));
  float wind=3.5+.64*farAirWind.z;
  vec2 drift=farAirWind.xy*farAirClock*wind;
  vec2 valleyPoint=cameraPosition.xz+ray.xz*floorProbe-drift*.77;
  vec2 crestPoint=cameraPosition.xz+ray.xz*topProbe-drift;
  vec2 q=valleyPoint*.00127+vec2(.61+wetBackdropHeights.z,.062);
  vec2 h=crestPoint*.00116+vec2(.411,.728+wetBackdropHeights.z);
  vec3 pool=texture2D(grain,q).rgb;
  vec3 shawl=texture2D(grain,h).rgb;
  vec3 fray=texture2D(grain,h*2.21+vec2(.23,.179)).rgb;
  float cover=smoothstep(.28,.66,.61*shawl.r+.26*shawl.g+.13*fray.g);
  float bank=smoothstep(.245,.695,.55*pool.r+.24*pool.g+.21*pool.b);
  float lowerLip=down+(pool.b-.5)*45.+18.*(pool.r-.5);
  float upperLip=upper+(shawl.b-.5)*68.+34.*(fray.r-.5);
  float lowWidth=24.+51.*bank+(kind==4.?31.:0.);
  float lidWidth=37.+66.*cover+29.*sev;
  float valley=cloudPath(ray,distance,lowerLip,lowWidth);
  float crest=cloudPath(ray,distance,upperLip,lidWidth);
  float lowFog=1.-exp(-valley*(.00063+.00148*sev+.00126*float(kind==4.))*(.26+.74*bank));
  float breach=1.-.35*wetOpening()*(1.-cover);
  float peakFog=1.-exp(-crest*(.00051+.00152*sev)*(.23+.77*cover)*breach);
  // A viewer beneath the saturated cloud sees the lower face only
  // as this sightline lifts towards the deck. Rays from the mountain
  // crests themselves continue to see slow overhead cloud cover.
  float under=max(0.,upper-cameraPosition.y-62.);
  float rising=smoothstep(-.092,.082,ray.y-min(.108,under*.00104));
  peakFog*=mix(.20,1.,rising);
  return vec4(lowFog,peakFog,bank,cover);
}
vec3 wetBackdropShade(vec3 before,vec3 ray,float distance,float land,vec4 layer){
  float dark=wetBackdropStyle.w,sev=wetBackdropStyle.y,kind=wetBackdropStyle.x;
  float value=dot(before,vec3(.26,.57,.17));
  vec3 washed=mix(before,vec3(value)*vec3(.95,1.,1.048),(.38+.48*sev)*(1.-dark*.37));
  float height=max(0.,ray.y);
  vec3 valleyAir=mix(vec3(.619,.668,.715),vec3(.716,.750,.777),.30+.31*layer.z);
  vec3 upperAir=mix(vec3(.431,.476,.527),vec3(.682,.715,.745),.24+.56*layer.w);
  valleyAir=mix(valleyAir,vec3(.252,.325,.446),dark*.83);
  upperAir=mix(upperAir,vec3(.145,.208,.301),dark*.88);
  float rain=1.-exp(-max(0.,distance-240.)*(.00017+.00058*sev)
    *mix(1.09,.58,smoothstep(-.065,.31,ray.y)));
  float highSun=1.-.47*smoothstep(.065,.19,height)*float(kind==4.);
  washed=mix(washed,mix(valleyAir,upperAir,.13+.31*smoothstep(.022,.42,height)),rain*land*highSun*.83);
  float floorWash=(1.-smoothstep(-.143,.087,ray.y))*(.12+.29*sev);
  washed=mix(washed,valleyAir,floorWash*(.64+.23*layer.z));
  washed=mix(washed,upperAir,layer.y*(kind==4.?.28:.85));
  return mix(washed,valleyAir,layer.x*(.71+.19*sev));
}
vec3 wetBackdrop(vec3 before,vec3 ray,float distance,float land){
  return wetBackdropShade(before,ray,distance,land,wetLayers(ray,distance));
}
`
const crestSpindrift=`
uniform sampler2D farCrests;
float blownCrest(float along,float alt,float rise){
  vec3 profile=texture2D(farCrests,vec2(along,.5)).rgb;
  float crest=(profile.r*65280.+profile.g*255.)/65535.*1.22-.48;
  float plume=alt-crest-rise;
  // A diffuse lentil through many metres of air, not a ridge-height
  // cutoff that traces every sharp corner of the crest profile.
  float spread=max(.047,.054+rise*.16);
  float depth=plume/spread;
  return (.33+.67*profile.b)*exp(-depth*depth)*smoothstep(-.061,.027,plume);
}
float leewardSnow(float az,float alt){
  float wind=farAirDynamics.x;
  if(wind<.005||alt<-.124||alt>.755)return 0.;
  float side=dot(farAirWind.xy,vec2(cos(az),sin(az)));
  float blow=smoothstep(.14,.90,abs(side));
  if(blow<.003)return 0.;
  float source=az-sign(side)*(.026+.047*blow);
  float along=source/6.2831853+.5;
  // Average across the shoulder, so adjacent narrow teeth do not produce
  // separate parallel strokes. Only the broad cloud texture is advected.
  vec2 turn=vec2(sin(source),1.-cos(source));
  vec2 flow=vec2(turn.x*.66+turn.y*.37,alt*.74+turn.y*.35)
    +vec2(.21-farAirClock*(.013+.0015*farAirWind.z)*sign(side),.537);
  vec3 frost=texture2D(grain,flow).rgb;
  float billow=smoothstep(.34,.71,.59*frost.r+.28*frost.g+.13*frost.b);
  float rise=.01+.018*blow+.019*(frost.b-.5);
  float mist=.46*blownCrest(along,alt,rise)+.31*blownCrest(along-.0089,alt,rise+.010)
    +.23*blownCrest(along+.0082,alt,rise+.012);
  return .28*wind*blow*billow*mist*crestPulse(source,farAirClock);
}
`

const skyVS=`
varying vec3 vRay;
void main(){
  vRay=position;
  gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.0);
  gl_Position.z=gl_Position.w;
}`
const skyFS=`
uniform sampler2D rangeMap;
uniform vec3 phoneSnowTint;
uniform vec2 rangeTurn;
#ifdef FULL_AIR
uniform float rockFootFog;
${distantWinterNoise}
${distantStone}
#endif
uniform sampler2D grain;
uniform vec3 topCol,horizon,sunCol,sunDir,valleyCol,glowCol,shadeCol;
uniform vec4 farSun,liveRange;
// How much of the far range the low sun reaches. A wall that stands before the sun shows its shaded side.
float farLit(vec3 way,float alt,float az,float lum){
  return smoothstep(-.014,.014,alt-farSun.x+.085*(lum-.5)+.016*sin(az*17.)+.011*sin(az*41.+1.3))
    *(1.-.85*farSun.y*smoothstep(.35,.97,dot(normalize(way.xz),normalize(sunDir.xz+vec2(1e-4)))));
}
${cloudLightGLSL}
uniform float clock,weather,cirrus,sunSeen,aurora;
#ifndef FULL_AIR
uniform vec4 skyPhase;uniform vec3 skyWarm;
#endif
#ifdef FULL_AIR
${premiumFarWeather}
${crestSpindrift}
#endif
varying vec3 vRay;
#ifdef ALPINE_PRESET
${forecastAir}
#else
#define ALPINE_PRESET 0
#endif
#if defined(FULL_AIR) && (defined(DISTANCE_FOG) || ALPINE_PRESET == 1)
${wetWeatherBackdrop}
#endif
#ifdef DISTANCE_FOG
${stormDistances}
vec3 stormPanorama(vec3 surface,vec3 ray,vec3 sky,bool paintedLower){
  #ifdef FULL_AIR
    if(wetBackdropStyle.x>.5&&!paintedLower)return wetBackdrop(surface,ray,4150./max(.55,length(ray.xz)),1.);
  #endif
  // The texture only has color and silhouette. Its source marcher
  // (art/sky.cpp) never hits anything closer than 850 m horizontally.
  // Treat that as its conservative path, not the sky dome's depth.
  vec3 bakedRay=ray*(850./max(.05,length(ray.xz)));
  // Upper fog also catches skylight; vary the in-scattered light gently
  // with the actual cloudy sky rather than painting one flat RGB cutout.
  float skyReach=smoothstep(.018,.31,ray.y);
  vec3 skylight=mix(horizon,sky,.54+.28*skyReach);
  vec3 wash=mix(stormFog,skylight,.055+.25*skyReach);
  return mix(wash,surface,stormTransmission(bakedRay));
}
#endif
const float PI=3.14159265359;
float fbm(vec2 x){
 vec3 a=texture2D(grain,x).rgb;
 vec3 b=texture2D(grain,x*2.7+0.22).rgb;
 return a.r*.62+b.g*.26+b.r*.12;
}
float stars(vec2 p){
  vec2 k=floor(p);
  vec2 shift=texture2D(grain,(k+.5)/512.).gb;
  return step(.967,shift.y)*(1.-smoothstep(.006,.119,length(fract(p)-.13-.70*shift)));
}
#ifdef FULL_AIR
${richerSky}
  #ifndef DISTANCE_FOG
${farValleyLand}
${summitCloudAir}
    #ifdef EMBER_RELIEF
${calderaAir}
    #endif
    #if ALPINE_PRESET == 0
${daylightClouds}
    #endif
  #endif
  #if ALPINE_PRESET == 2
${alpineStormDeck}
  #endif
#endif
#if ALPINE_PRESET > 0
vec3 forecastSky(vec3 sky,float az,float alt,float sep,inout float cloud){
  #if ALPINE_PRESET == 1
    float above=smoothstep(-.025,.23,alt);
    float halo=exp(-6.4*sep)*above*(1.-alpinePolar);
    vec3 clean=mix(vec3(.60,.75,.91),vec3(.27,.48,.74),smoothstep(-.035,.42,alt));
    sky=mix(sky,clean,.31*above*(1.-alpinePolar));
    return sky+vec3(.24,.16,.073)*halo;
  #elif ALPINE_PRESET == 2
    #ifdef FULL_AIR
      // The overlying storm goes on after the sky and mountains are composed.
      return sky;
    #else
    // Retain the established inexpensive sky for Medium and Eco.
    // A broad sideways-moving cloud base, not more particles in front of
    // the course. It reuses the same grain and the true prevailing bearing.
    vec2 advect=alpineWind*(clock*.0125)+cameraPosition.xz*.000071;
    vec2 shear=vec2(.89*az+alt*.22,1.68*alt-.13*az)+advect+vec2(.241,.53);
    float body=fbm(shear);
    float ribs=texture2D(grain,shear*vec2(2.12,1.69)+vec2(.19,.37)).g;
    float front=smoothstep(.22,.68,body*.76+ribs*.24);
    // Clear of the fogged summits, or they stand out pale against dark cloud.
    float lid=smoothstep(.27,.74,alt+.10*(front-.48));
    float lift=smoothstep(.02,.27,alt);
    vec3 slate=mix(vec3(.37,.43,.51),vec3(.63,.69,.76),front);
    vec3 silver=mix(vec3(.67,.73,.79),slate,.38+.43*lift);
    silver=mix(silver,vec3(.12,.18,.25),alpinePolar*.69);
    cloud=max(cloud,lid*(.82+.13*front));
    return mix(sky,silver,lid*(.70+.18*front));
    #endif
  #else
    float afterglow=smoothstep(-.07,-.006,alt)*(1.-smoothstep(.15,.55,alt));
    float sunset=exp(-2.1*sep);
    vec3 rose=mix(vec3(.61,.48,.63),vec3(1.0,.62,.38),.28+.64*sunset);
    rose=mix(rose,vec3(.34,.32,.52),alpinePolar);
    return mix(sky,rose,afterglow*(.55+.19*sunset)*(1.-.45*alpinePolar));
  #endif
}
#endif
void main(){
  vec3 d=normalize(vRay);
  float az=atan(d.x,-d.z);
  float alt=asin(clamp(d.y,-1.,1.));
  // Round the photographed range from where this piste looks at it; past its ends it comes back mirrored.
  float raz=rangeTurn.x*(az+rangeTurn.y);
  vec2 uv=vec2(1.-abs(1.-mod(.5+raz/3.769911,2.)),.5+(alt*1.14+.043)/1.413716);
  float t=smoothstep(-.055,.60,alt);
  float sep=length(d-sunDir);
  // The noise is wrapped round the compass and meets itself straight uphill, so the cloud thins out there.
  float seam=1.-smoothstep(2.5,3.05,abs(az));
  float cloud=0.;
  #ifdef FULL_AIR
    vec3 sky=alpineAir(d,az,alt,sep,cloud);
  #else
    vec3 sky=mix(horizon,topCol,pow(t,.55));
    // First chair and last lift: the glow over the range that the full air has.
    float evening=smoothstep(.45,.95,skyPhase.x)*(1.-skyPhase.z);
    sky=mix(sky*(1.-.3*evening),skyWarm,evening*.85*(1.-smoothstep(-.02,.34,alt))*(.62+.38*exp(-1.2*sep)));
  if(weather<4.5){
    // High cirrus above a lower bank of spindrift.
    vec2 cp=vec2(az*.44+clock*.0007,alt*1.82);
    float wisps=fbm(cp+vec2(.0,.18*az-.22*alt));
    float cum=fbm(cp*vec2(.83,.47)+.87+wisps*.083);
    cloud=smoothstep(.54,.78,wisps)*.41+smoothstep(.50,.78,cum)*.40;
    if(weather==3.)cloud+=.32;
    cloud*=smoothstep(-.04,.19,alt)*(1.-smoothstep(.5,1.1,alt))*cirrus*seam;
    sky=mix(sky,vec3(.99,.987,.98),cloud);
  }else{
    float f=fbm(vec2(az*.19-clock*.002,.07));
    float u=alt-.10-.056*sin(az*6.+clock*.04)-.16*f;
    float streak=texture2D(grain,vec2(az*1.31+clock*.003,alt*.082)).r;
    float light=exp(-abs(u)*13.)*(.22+streak*.7)*seam;
    sky+=vec3(.043,.65,.36)*light*smoothstep(-.05,.04,u)*aurora;
    sky+=vec3(.23,.05,.34)*exp(-abs(u-.13)*11.)*streak*seam*aurora;
    sky+=stars(vec2(az,alt)*135.)*.78;
  }
  #endif
  #if ALPINE_PRESET > 0
    sky=forecastSky(sky,az,alt,sep,cloud);
  #endif
  #if defined(FULL_AIR) && (defined(DISTANCE_FOG) || ALPINE_PRESET == 1)
    if(wetBackdropStyle.x>.5){
      // The original angular sky map clamps its vertical sampling at
      // the horizon. Never project those same pixels down into wet air.
      // The smooth fill leaves the shared volumetric layers responsible
      // for all low cloud detail, not the old high-cloud underpainting.
      vec3 diffuse=mix(horizon,skyHaze,.61);
      diffuse=mix(diffuse,topCol,.36*smoothstep(.02,.36,alt));
      sky=mix(diffuse,sky,smoothstep(.125,.292,alt));
      sky=wetBackdrop(sky,d,5350.,0.);
    }
  #endif
  vec4 hills=texture2D(rangeMap,clamp(uv,.001,.999));
  #ifdef EMBER_RELIEF
    // Remove the flattened old caldera, leaving its more distant
    // surroundings and the original phone image intact.
    float emberGap=(1.-smoothstep(.46,.86,abs(az-.036)))*smoothstep(-.23,-.066,alt);
    hills.a*=1.-emberGap;
  #endif
  hills.rgb=sRGBTransferOETF(hills).rgb;
  #ifdef FULL_AIR
    vec4 valleyHills=hills;
  #else
    hills.rgb*=phoneSnowTint;
  #endif
  // Low sun lights the range from the top down: cream on the faces it reaches,
  // blue shade below a line that follows the relief.
  float lum=dot(hills.rgb,vec3(.3,.55,.15));
  float lit=farLit(d,alt,az,lum);
  #ifdef FULL_AIR
    float sparseLight=skyPhase.x*skyAir.w*(1.-.31*cloud);
    float crest=lit*smoothstep(.024,.175,alt);
    vec3 rockLight=mix(vec3(.74,.87,1.09),vec3(1.14,1.014,.86),crest);
    hills.rgb*=mix(vec3(1.),rockLight,sparseLight*.82);
    hills.rgb=mix(hills.rgb,hills.rgb*vec3(.70,.82,1.02),skyPhase.z*.55);
    float depth=clamp(.12+.37*skyAir.z+.11*(1.-smoothstep(-.045,.15,alt)),.0,.75);
    hills.rgb=mix(hills.rgb,skyHaze,depth);
  #else
  hills.rgb=mix(hills.rgb,hills.rgb*mix(shadeCol,glowCol,lit),farSun.y);
  hills.rgb=mix(hills.rgb,horizon,.08+.2*farSun.y);
  hills.rgb=mix(hills.rgb,skyWarm*hills.rgb*1.15,.5*evening);
  #endif
  // Thirty kilometres of air: rock pales far more than snow, and the lower slopes more than the summits.
  #ifdef FULL_AIR
    vec3 farAir=skyHaze;
  #else
    vec3 farAir=horizon;
  #endif
  hills.rgb=mix(hills.rgb,farAir,(1.-smoothstep(.12,.85,dot(hills.rgb,vec3(.3,.55,.15))))*mix(.5,.3,smoothstep(.02,.2,alt)));
  // The land below the summits lies in blue air: its own colour is the first thing to go. Red plains read as sunset cloud.
  hills.rgb=mix(hills.rgb,dot(hills.rgb,vec3(.3,.55,.15))*vec3(.88,.98,1.13),.8*(1.-smoothstep(-.03,.10,alt)));
  if(liveRange.w>.001){
    float rim=smoothstep(.085,.32,alt)*exp(-4.6*abs(az-.12));
    vec3 warm=vec3(1.16,1.038,.92),cool=vec3(.72,.80,.91);
    hills.rgb*=mix(vec3(1.),mix(cool,warm,clamp(lit*(1.-liveRange.y)+rim*liveRange.y,0.,1.)),liveRange.x);
  }
  #ifdef FULL_AIR
    // The authored horizon has no real world surface. Project its shadow
    // onto the same approximate range plane rather than shadowing the sky.
    hills.rgb*=mix(1.,cloudTransmission(cameraPosition.xz+d.xz*1860.),.49);
  #endif
  #ifdef OPEN_LAND
    // The open mountains stand in front of the land in the picture: its stone is as cold as theirs, and miles of air soften it.
    float farDay=smoothstep(.08,.5,dot(horizon,vec3(.3,.56,.14)));
    float farGrey=dot(hills.rgb,vec3(.3,.56,.14));
    hills.rgb=mix(hills.rgb,mix(vec3(.17,.20,.25),vec3(.80,.86,.94),smoothstep(.04,.86,farGrey))*farDay,.85*farDay);
    hills.rgb=mix(hills.rgb,horizon,.16+.22*(1.-smoothstep(-.05,.16,alt)));
  #endif
  float visible=hills.a*(1.-smoothstep(.394,.50,abs(az)/3.769911))*(1.-smoothstep(.93,.996,uv.y));
  #if defined(FULL_AIR) && !defined(DISTANCE_FOG)
    float pool=rockFootFog*fadingRockFoot(alt,az);
    hills.rgb=mix(hills.rgb,mix(valleyCol,skyHaze,.27),pool*.74);
    visible*=1.-pool*.75;
  #endif
  #if ALPINE_PRESET == 3
    // Glancing warm light follows high, exposed faces; lower valley
    // colours and the entire piste retain their own existing palette.
    float litSummit=smoothstep(.016,.193,alt);
    float facing=.38+.62*smoothstep(.23,.67,lum);
    float reach=litSummit*facing*(.46+.54*exp(-1.86*sep))*(1.-alpinePolar);
    vec3 warmed=hills.rgb*vec3(1.29,1.03,.76)+vec3(.17,.047,.013);
    hills.rgb=mix(hills.rgb,warmed,reach*.84);
  #endif
  #if defined(FULL_AIR) && !defined(DISTANCE_FOG)
    // The existing panorama supplies the very distant land. Keep the
    // painted background in its own map, away from transparent sky holes.
    float land=smoothstep(.77,.995,hills.a);
    if(land>.003&&alt>-.148&&alt<.054){
      vec2 map=vec2(1.83*sin(az)+.47*(1.-cos(az))+.97*alt,
        alt*7.65-.44*sin(az)+.196*(1.-cos(az)));
      float lower=smoothstep(-.148,-.077,alt)*land;
      float woods=lower*(1.-smoothstep(-.030,.054,alt))*(.46+.54*(1.-smoothstep(.51,.77,lum)));
      float flats=lower*(1.-smoothstep(-.078,-.020,alt))*.67;
      hills.rgb=valleyLand(hills.rgb,map,vec2(az*101.,alt*152.),woods,flats,
        .72-.22*skyAir.z,skyPhase.z);
    }
  #endif
  #if defined(FULL_AIR) && !defined(DISTANCE_FOG)
    if(visible>.015&&(nightDayStyle.x>.5||nightDayStyle.y>.001)){
      // Derive a facing hint from the photographed ridge at the stock
      // bearing of the actual moon or sunset. Its opacity stays unchanged.
      vec2 rayToLight=normalize(vec2(rangeTurn.x*(sunDir.x*cos(az)+sunDir.z*sin(az)),.25+sunDir.y))*.0067;
      vec4 litNeighbour=texture2D(rangeMap,clamp(uv+rayToLight,.001,.999));
      float neighbour=dot(sRGBTransferOETF(litNeighbour).rgb,vec3(.30,.55,.15));
      float faceHint=clamp((lum-neighbour)*2.6,-.25,.25)*smoothstep(.60,.98,litNeighbour.a);
      float crest=smoothstep(-.071,.176,alt);
      float facing=smoothstep(.25,.77,lum+faceHint-.11);
      if(nightDayStyle.x>.5){
        float beam=crest*(.23+.77*facing)*(.55+.45*exp(-1.45*sep));
        vec3 baseMoon=hills.rgb*mix(vec3(.26,.38,.57),vec3(.59,.72,.94),beam);
        vec3 silver=vec3(.068,.082,.107)*beam*smoothstep(.38,.75,lum);
        hills.rgb=mix(hills.rgb,baseMoon+silver,.44+.47*crest);
      }else{
        float light=nightDayStyle.y*skyAir.w*crest*(.19+.81*facing);
        float basin=nightDayStyle.y*(1.-smoothstep(-.101,.104,alt))*(1.-.51*facing);
        vec3 sunset=hills.rgb*vec3(1.18,1.014,.812)+vec3(.137,.055,.018);
        hills.rgb=mix(hills.rgb,sunset,light*.78);
        hills.rgb=mix(hills.rgb,hills.rgb*vec3(.66,.817,1.04),basin*.56);
      }
    }
  #endif
  #ifdef FULL_AIR
    if(visible>.015){
      // Approximate depth for the old photographic range. The two actual
      // bands use their true world positions and the same shade field.
      float crossing=crossingShade(cameraPosition+d*4250.,sunDir);
      hills.rgb*=mix(vec3(1.),vec3(.57,.68,.84),crossing);
    }
  #endif
  #ifdef DISTANCE_FOG
    if(visible>.001)hills.rgb=stormPanorama(hills.rgb,d,sky,false);
  #elif defined(FULL_AIR) && ALPINE_PRESET == 1
    if(visible>.001&&wetBackdropStyle.x>.5)
      hills.rgb=wetBackdrop(hills.rgb,d,4150./max(.55,length(d.xz)),1.);
  #endif
  vec3 skyVisible=sky;
  float brightCover=cloud;
  #if defined(FULL_AIR) && !defined(DISTANCE_FOG) && ALPINE_PRESET == 0
    // Keep the original cloud term above for the photographed mountain's
    // fixed lighting, and restrict the new sky to the uncovered ray.
    if(skyPhase.z<.5&&visible<.998)skyVisible=daylightSky(d,az,alt,sep,sky,brightCover);
  #endif
  #if defined(FULL_AIR) && !defined(DISTANCE_FOG)
    if(nightDayStyle.y>.003)
      skyVisible=oppositeGlow(skyVisible,d,alt,brightCover,nightDayStyle.y);
  #endif
  vec3 color=mix(skyVisible,hills.rgb,visible);
  float cut=1.-visible*.93;
  #ifdef FULL_AIR
    color+=sunAndMoon(d,sep,cut*(1.-brightCover));
    float floorAir=1.-smoothstep(-.23,.08,alt);
    float mist=floorAir*(.21+.44*skyAir.z+.14*skyPhase.x)
      *(.76+.24*fbm(vec2(az*.49+clock*.00024,alt*2.3)));
    color=mix(color,mix(skyHaze,valleyCol,.46),mist);
    #if defined(DISTANCE_FOG) || ALPINE_PRESET == 1
      if(wetBackdropStyle.x>.5&&alt<.061){
        // The original distant photo has no usable lower surface beyond
        // its terrain cut. Bridge that edge with in-scattered basin air,
        // rather than lifting the palette of a clamped image row.
        vec3 lower=legacyValley(valleyHills,lum,uv,d,az,alt,sep);
        float lip=smoothstep(-.157,.061,alt);
        color=mix(lower,color,mix(.20,1.,lip));
      }else if(wetBackdropStyle.x<.5&&alt<-.071)
    #else
      if(alt<-.071)
    #endif
      color=mix(legacyValley(valleyHills,lum,uv,d,az,alt,sep),color,smoothstep(-.121,-.071,alt));
  #else
  vec2 delta=vec2(az-atan(sunDir.x,-sunDir.z),alt-asin(sunDir.y));
  float rays=pow(abs(cos(atan(delta.y,delta.x)*7.)),24.);
  float halo=.028/(.076+sep)+.25*exp(-13.*sep)+.43*exp(-48.*sep);
  float shine=(1.-smoothstep(.012,.020,sep))+rays*exp(-24.*sep)*.53;
  float power=weather==5.?.23:weather==3.?.38:1.;
  // From the shade the sun itself is behind the ridge and only its glow is left.
  color+=sunCol*halo*power*(.91-.65*visible)*(.3+.7*sunSeen);
  color+=shine*sunCol*cut*(weather==3.?.18:1.)*sunSeen;
  float valley=1.-smoothstep(-.30,.15,alt);
  // Past full strength the air overshot its own colour, and a sunset valley went bright blue.
  float mist=min(.9,valley*(.32+.55*fbm(vec2(az*.65+clock*.0004,alt*2.90)))*(1.+1.1*farSun.y));
  // The newer pictures have hills and woods of their own down there.
  color=mix(color,valleyCol,mist*.6);
  #endif
  #ifdef FULL_AIR
    #ifndef DISTANCE_FOG
      if(nightDayStyle.x>.5)color+=valleyWindows(d,alt,hills.a);
      else if(nightDayStyle.y>.001){
        float basin=(1.-smoothstep(-.173,.035,alt))*smoothstep(-.301,-.205,alt)*nightDayStyle.y;
        color=mix(color,color*vec3(.67,.83,1.055),basin*.31);
      }
    #endif
    #if defined(DISTANCE_FOG) || ALPINE_PRESET == 1
      if(wetBackdropStyle.x>.5){
        // Looking below the deck, the long slant path resolves into
        // scattered valley light, not a vertical extrusion of the cloud
        // sample above it. This is dome/photo only; the two real range
        // surfaces continue to use their individual optical distance.
        float towardValley=1.-smoothstep(-.043,.151,alt);
        float pale=1.-smoothstep(-.218,.166,alt);
        vec3 pooled=mix(vec3(.690,.733,.779),vec3(.756,.797,.842),pale);
        pooled=mix(pooled,vec3(.257,.327,.443),wetBackdropStyle.w*.84);
        color=mix(color,pooled,.97*pow(towardValley,.77));
      }
    #endif
    float valleyCloud=valleyRibbon(az,alt);
    if(valleyCloud>.001)color=mix(color,mix(skyHaze,vec3(.88,.915,.94),.44),valleyCloud);
    float blownIce=leewardSnow(az,alt);
    #if defined(DISTANCE_FOG) || ALPINE_PRESET == 1
      if(wetBackdropStyle.x>.5)blownIce*=1.52;
    #endif
    if(blownIce>.001){
      vec3 litIce=mix(vec3(.733,.820,.897),vec3(.975,.987,.995),.41+.49*sunDir.y);
      color=mix(color,litIce,1.14*blownIce*(1.-smoothstep(.065,.52,visible)));
    }
  #endif
  #if ALPINE_PRESET == 1
    #ifdef FULL_AIR
    if(wetBackdropStyle.x<.5){
    #endif
    // Long, thin, slowly sliding plumes keep the top edge of the fog bank
    // soft. Safe steep sightlines under it receive no backdrop overlay.
    float ripple=fbm(vec2(az*.98+clock*.0011,.47+alt*.19));
    float fogLip=inversionEdge()+.048*(ripple-.50)+.012*sin(az*10.3+clock*.066);
    float pool=inversionCoverage(alt,fogLip);
    float lip=exp(-27.*abs(alt-fogLip))*pool;
    vec3 bank=mix(vec3(.694,.774,.849),vec3(.90,.903,.898),.20+.38*lip+.22*ripple);
    bank=mix(bank,vec3(.26,.36,.53),alpinePolar*.85);
    color=mix(color,bank,pool*(.79+.19*ripple));
    #ifdef FULL_AIR
    }
    #endif
  #elif ALPINE_PRESET == 2 && defined(FULL_AIR)
    if(wetBackdropStyle.x<.5){
    // Broken bands of driven spindrift above the distant ridge, not an
    // overlay on the marked course or a new physical wind/snow emitter.
    vec2 adv=alpineWind*(clock*.027)+cameraPosition.xz*.000063;
    vec2 wisp=vec2(.88*az+.71*alt,4.9*alt-.20*az)+adv+vec2(.27,.63);
    float streak=texture2D(grain,wisp*vec2(.75,1.86)).b;
    float driftMass=smoothstep(.41,.76,fbm(wisp*.53+.103));
    float sweep=smoothstep(-.031,.043,alt)*(1.-smoothstep(.148,.242,alt));
    vec3 driven=mix(vec3(.72,.79,.86),vec3(.31,.40,.53),alpinePolar);
    color=mix(color,driven,.31*sweep*driftMass*smoothstep(.42,.76,streak));
    color=behindStormDeck(color,az,alt);
    }
  #endif
  #if defined(FULL_AIR) && defined(DISTANCE_FOG)
    if(wetBackdropStyle.x>.5&&alt<-.087){
      // Keep the established soft foreground backing around the lowest
      // marked piste sightlines. The atmospheric layers still own higher
      // rays; an under-horizon feather makes this a dome colour only.
      float downward=1.-smoothstep(-.115,-.087,alt);
      vec3 established=legacyValley(valleyHills,lum,uv,d,az,alt,sep);
      color=mix(color,established,downward);
    }
  #endif
  #if defined(FULL_AIR) && (defined(DISTANCE_FOG) || ALPINE_PRESET == 1)
    color=saturatedValleyAir(color,d);
  #endif
  #if defined(OPEN_LAND) && defined(DISTANCE_FOG)
    // Miles of falling snow hide the far land, and the sky by it, in the same white as the near slopes fade to.
    color=mix(color,stormFog,1.-smoothstep(.10,.62,d.y));
  #elif defined(DISTANCE_FOG)
    // Cloud and falling snow are one light: no dark lid with an edge over a bright bank of fog.
    color=mix(color,stormFog,.8*(1.-smoothstep(.12,.9,d.y)));
  #endif
  #ifdef CAIRN_UPHILL_AIR
    // When looking back into Cairn's cloud, the dome and fully veiled
    // side walls should approach the same scattered light. Keep the
    // cloud's structure above and leave the ordinary downhill sky alone.
    float backAtCloud=smoothstep(-.025,.63,d.z)*smoothstep(-.085,.052,d.y);
    float footOfDeck=1.-smoothstep(.51,.83,d.y);
    color=mix(color,stormFog,backAtCloud*footOfDeck*.86);
  #endif
  #if defined(FULL_AIR) && !defined(DISTANCE_FOG)
    // The transparent photograph can stand in front of or behind the
    // cloud depending on its real angle. Open sky has the longest ray.
    #if ALPINE_PRESET != 1
      color=mix(color,basinAir,basinSight(d)*.66);
    #endif
    color=summitCloudWash(color,d,mix(5100.,2840.,visible));
    #ifdef EMBER_RELIEF
      color=fumarole(color,d,5100.);
    #endif
  #endif
  gl_FragColor=vec4(color,1.);
}`
// The lower chairlift apron in Vento is a real place along Strada del
// Bosco, distinct from the end of the green route. Anchor its side-range
// repair to the mountain, not a chapter, actor or camera pose.
function finishApron(c){
  return c.m.id==='vento'&&c.route===4?liftPlan(c).to:-1
}
// M13. Steep finish geology on the two existing terrain surfaces. Long
// discontinuous joints, flat fracture planes and local shelves rather
// than marbling or a repeated height stripe. No new textures or meshes.
const finishStoneChart=`
float finishCellHash(vec2 key){
  key=fract(key*vec2(.1031,.1193));
  key+=dot(key,key.yx+19.19);
  return fract((key.x+key.y)*key.x);
}
vec4 finishStone(vec2 chart,float px){
  vec2 planeUV=vec2(chart.x*.147+.028*chart.y,chart.y*.088+.019*chart.x);
  vec2 cell=floor(planeUV-.5),f=planeUV-(cell+.5);
  vec2 p0=vec2(0.),p1=vec2(0.),tag=cell;
  float d0=9.,d1=9.;
  // Centers are bounded to their cells. Neighboring planes meet along a
  // bisector; the darker underside exists only inside its eroded seam.
  for(int j=0;j<2;++j)for(int i=0;i<2;++i){
    vec2 v=vec2(float(i),float(j)),key=cell+v;
    vec2 origin=v+.31*(vec2(finishCellHash(key+3.61),finishCellHash(key+6.43))-.5);
    vec2 delta=origin-f;
    float q=dot(delta,delta);
    if(q<d0){d1=d0;p1=p0;d0=q;p0=delta;tag=key;}
    else if(q<d1){d1=q;p1=delta;}
  }
  vec2 span=p1-p0;
  float denom=max(.25,length(span));
  float seam=.5*max(0.,d1-d0)/denom;
  float aa=clamp(.53*px,.012,.119);
  float fade=1.-smoothstep(.121,.35,px);
  float shade=finishCellHash(tag+8.14),lean=finishCellHash(tag+12.9);
  vec2 face=normalize(vec2(.53+lean*.53,.34-.79*shade));
  float bevel=smoothstep(-aa,aa,dot(-p0,face)-.16*(lean-.50));
  // The face and its edge differ; whole blocks don't jump from cream
  // to gray. The variable throw gives nonaligned breaks.
  float plane=.45+.27*(bevel-.42)+.22*(shade-.50);
  float open=1.-smoothstep(.021+aa*.28,.093+aa,seam);
  float under=smoothstep(-.21,.57,span.y/denom);
  float vertical=smoothstep(.30,.83,abs(span.x)/denom);
  float fault=open*(.65+.35*vertical)*smoothstep(.26,.79,shade+.33*lean);
  float ledge=(1.-smoothstep(.035,.094+aa,abs(seam-.108)))*under
    *smoothstep(.46,.79,lean);
  return vec4(plane,max(fault,.71*open*under),ledge,vertical)*vec4(1.,fade,fade,1.);
}
`
// World projections follow the wall normal instead of hauling a flat
// picture sideways through a steep face. Explicit derivatives preserve
// texture filtering on both sides of the saddle and at a longer lens.
const geologicalRelief=`
vec3 outcropWeights(vec3 n){
  vec3 axis=pow(abs(n),vec3(3.));
  return axis/max(.001,axis.x+axis.y+axis.z);
}
float outcropGrain(vec3 p,vec3 dx,vec3 dy,vec3 n,float scale){
  vec3 a=outcropWeights(n);
  vec3 q=p*scale,x=dx*scale,y=dy*scale;
  float yz=textureGrad(rockScan,q.zy+vec2(.57,.16),x.zy,y.zy).r;
  float xz=textureGrad(rockScan,q.xz+vec2(.29,.80),x.xz,y.xz).r;
  float xy=textureGrad(rockScan,q.xy+vec2(.87,.43),x.xy,y.xy).r;
  return dot(a,vec3(yz,xz,xy));
}
float outcropField(vec3 p,vec3 n,float scale){
  vec3 a=outcropWeights(n);
  vec3 q=scale*p;
  vec3 streams=vec3(winterNoise(q.zy+vec2(2.92,6.12)),
    winterNoise(q.xz+vec2(8.34,3.21)),winterNoise(q.xy+vec2(5.43,1.84)));
  return dot(a,streams);
}
`
// The Ember Bowl is a real, distant topographic crown. Neither physics
// nor any occupied terrain can query this mesh. The old postcard is
// retired only at this bearing in the new premium fair-weather path.
function calderaFrame(c){
  const span=c.length
  // Keep the broken lip beyond the finish on the longer traverses as well.
  // and far enough off that the whole of it, rim and all, stands under the sky.
  return vec(190,c.middle(span)-190,-(span+3300))
}
const calderaVS=`
varying vec3 lavaP;
void main(){
  lavaP=position;
  vec4 vp=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*vp;
  gl_Position.z=gl_Position.w*(.999995+.0000047*(1.-exp(-length(vp.xyz)*.00047)));
}`
const calderaFS=`
uniform sampler2D grain,crater;
uniform vec3 sunDir,calderaSun;
uniform float calderaNight;
varying vec3 lavaP;
${livingRangeGLSL}
${summitCloudAir}
${calderaAir}
${distantWinterNoise}
${rockScanShader}
${geologicalRelief}
void main(){
  vec3 ray=lavaP-cameraPosition;
  float travel=length(ray);
  vec3 aim=ray/travel;
  vec3 local=lavaP-calderaCentre;
  float seen=smoothstep(6.,120.,local.y);
  if(seen<.004)discard;
  // From above, 3 m to a dot (art/crater.py): the lean of the ground, and rock up to .4 or snow from .6.
  vec3 baked=texture2D(crater,vec2(local.x/3600.+.5,.5-local.z/2400.)).rgb;
  vec3 n=vec3(baked.rg*2.-1.,0.).xzy;
  n.y=sqrt(max(.02,1.-dot(n.xz,n.xz)));n=normalize(n);
  vec3 px=dFdx(lavaP),py=dFdy(lavaP);
  float plate=outcropGrain(lavaP,px,py,n,.021)-.5;
  float light=smoothstep(-.12,.86,dot(n,sunDir));
  // The rock's own grain frays the edge of the snow, finer than the picture can.
  float fray=plate+.6*(outcropGrain(lavaP.zyx,px.zyx,py.zyx,n.zyx,.0093)-.5);
  // No two flanks hold the same snow: one is plastered white, the next blown bare, and hard bands of lava cross the ribs.
  vec3 broad=texture2D(grain,local.xz*.00061+.17).rgb,bent=texture2D(grain,local.xz*.0017+.6).rgb;
  float course=(local.y+90.*(bent.r-.5)+.11*local.x)*.0105,band=smoothstep(.62,.78,abs(fract(course)-.5)*2.)*smoothstep(.42,.62,bent.g);
  float snow=smoothstep(.43,.60,baked.b+1.25*fray+1.5*(broad.r-.5)-.42*band);
  // Wind-blown snow lies in every crack of the bare ribs: grey and broken from afar, never black stripes.
  snow=max(snow,.46+.50*smoothstep(-.18,.20,fray+.35*(n.y-.72)));
  vec3 ash=mix(vec3(.135,.125,.130),vec3(.55,.47,.43),clamp(baked.b*2.5+.45*plate,0.,1.))*(.50+.72*light);
  vec3 chalk=mix(vec3(.60,.645,.72),vec3(.955,.94,.905),light)*(.62+.38*smoothstep(.6,1.,baked.b)+.10*plate);
  vec3 rock=mix(ash,chalk,snow);
  rock*=mix(vec3(.92,.950,.99),calderaSun,light*.54);
  rock=mix(rock,rock*vec3(.44,.59,.81),max(calderaNight,.13*liveRange.y)*.72);
  rock=livingRangeLight(rock,lavaP);
  float dustAir=(1.-exp(-travel*.00015))*(.45+.69*(1.-smoothstep(20.,330.,local.y)));
  vec3 color=mix(rock,basinAir,dustAir);
  color=fumarole(color,aim,travel);
  gl_FragColor=vec4(color,seen);
}`
function buildCaldera(c,assets,sky,cloud){
  const centre=calderaFrame(c),positions=[],index=[],n=craterCorners
  const raw=atob(craterHeights),height=k=>raw.charCodeAt(2*k)+256*raw.charCodeAt(2*k+1)
  craterRings.forEach((r,j)=>{for(let i=0;i<n;i++){
    const a=i/n*2*PI,k=j*n+i
    positions.push(centre.x+1750*r*Math.sin(a),centre.y+height(k),centre.z+1170*r*Math.cos(a))
    if(j){const b=k-n,next=j*n+(i+1)%n;index.push(b,k,b-k+next,k,next,b-k+next)}
  }})
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setIndex(index)
  const material=new T.ShaderMaterial({
    vertexShader:calderaVS,fragmentShader:calderaFS,side:T.DoubleSide,
    depthWrite:true,depthTest:true,
    blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    uniforms:{...cloud,...sky.shade.uniforms,rockScan,crater:{value:assets.crater},grain:{value:assets.noise},calderaCentre:{value:centre},
      // Steam from the near flank.
      calderaVent:{value:new T.Vector3().fromBufferAttribute(geo.attributes.position,(craterRings.findIndex(r=>r>=.44)+1)*n+Math.round(.051*n))},
      sunDir:{value:sky.forecast.sun},calderaSun:sky.volcanicTint,calderaNight:{value:c.m.weather===5?1:0}}
  })
  const mesh=new T.Mesh(geo,material)
  mesh.name='Ember Bowl — volcanic relief';mesh.frustumCulled=false;mesh.renderOrder=92.5
  return mesh
}
// Distant geography, never a course surface. The basin continues past the
// original finish and is viewed through the real foreground depth buffer.
// One interleaved indexed mesh: ground, roads, roofs and window groups.
const grandBasinDepth=`
  // Keep the basin in a private rear-depth slice: beyond opaque
  // gameplay scenery but in front of the two kilometre range bands.
  // Their optical intersection then blends by coverage, not z fighting.
  float grandDepth=.999982+.000012*(1.-exp(-length(viewPoint.xyz)*.00040));
  float trim=basinMark.x>3.5?.00000031:basinMark.x>.5?.00000017:0.;
  grandDepth-=trim;
  gl_Position.z=gl_Position.w*grandDepth;
`
const grandBasinVS=`
attribute vec3 basinMark;
varying vec3 basinPoint,basinNormal,plot;
void main(){
  basinPoint=position;
  basinNormal=normal;
  plot=basinMark;
  vec4 viewPoint=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*viewPoint;
  ${grandBasinDepth}
}`
const grandBasinFS=`
uniform sampler2D grain;
uniform vec4 basinPlan;
uniform vec2 valleyTurn, basinApproach;
uniform vec3 basinHaze,basinDay,basinShadow,basinMist,sunDir;
varying vec3 basinPoint,basinNormal,plot;
${summitCloudAir}
${livingRangeGLSL}
void main(){
  vec3 view=basinPoint-cameraPosition;
  float distanceToEye=length(view);
  float along=-basinPoint.z-basinPlan.x;
  float side=abs(basinPoint.x);
  float fadeIn=smoothstep(105.,355.,along);
  // The outer edge meets the same air as the sky and the real ranges.
  // Fade its landmarks well before the last transparent terrain strip.
  float fadeOut=(1.-smoothstep(934.,2090.,along))*(1.-smoothstep(431.,1020.,side));
  // Its near edge is lost in the haze that lies on the end of the piste, not in the sky behind.
  float cover=fadeOut*smoothstep(223.,338.,distanceToEye);
  // Seen from above a steep new chute, the near valley floor otherwise
  // floats across the conspicuous fog gap between two real slopes. Fade
  // the whole terrain and its roads, river and houses together instead
  // of leaving any separate small pieces suspended at its front edge.
  float valleyAngle=(cameraPosition.y-basinApproach.x)/max(230.,basinPlan.x+121.+cameraPosition.z);
  float separation=basinApproach.y*smoothstep(.107,.154,valleyAngle);
  cover*=1.-.982*separation;
  if(cover<.006)discard;
  vec3 n=normalize(basinNormal);
  if(plot.x<.5)n*=sign(n.y);
  float shade=smoothstep(-.25,.80,dot(n,sunDir));
  float mine=plot.y;
  vec3 cold=basinShadow;
  vec3 light=mix(cold,basinDay,shade);
  vec3 local=light;
  if(plot.x<.5){
    vec2 area=basinPoint.xz*.0022;
    vec3 wild=texture2D(grain,area+vec2(basinPlan.y,.218)).rgb;
    vec2 details=basinPoint.xz*.0107;
    vec3 floorGrain=texture2D(grain,details+vec2(.313,basinPlan.y)).rgb;
    float snow=smoothstep(.25,.70,wild.r*.63+floorGrain.g*.37+.23*basinPlan.z);
    float reach=basinPoint.x-valleyTurn.x*(45.+113.*sin(along*.00247+valleyTurn.y)+.104*along);
    vec2 grid=vec2((reach+.14*along)/161.,(.94*along-.11*reach)/184.);
    grid+=vec2(.22*(wild.r-.50),.21*(wild.g-.50));
    vec2 holding=floor(grid),uv=fract(grid);
    float parcels=cloudHash(vec3(holding,basinPlan.y));
    float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
    float cultivated=smoothstep(.035,.11,edge)*(1.-smoothstep(315.,494.,abs(reach)))
      *smoothstep(170.,390.,along)*smoothstep(.25,.56,parcels);
    float woodland=smoothstep(.36,.67,.73*wild.g+.27*floorGrain.b)
      *smoothstep(70.,321.,abs(reach))*(.31+.69*basinPlan.w);
    woodland*=1.-.68*cultivated;
    vec3 floorSnow=light*mix(vec3(.66,.77,.828),vec3(.91,.96,1.),snow);
    // Winter: the fields lie white, told apart by a shade and by the hedges between them.
    float hedge=(1.-smoothstep(.012,.04,edge))*step(.4,floorGrain.r+.2*(wild.b-.5));
    vec3 farm=light*mix(vec3(.80,.86,.92),vec3(.95,.97,1.),parcels)*(.93+.12*floorGrain.g);
    vec3 timber=light*mix(vec3(.13,.19,.20),vec3(.34,.42,.44),floorGrain.r);
    local=mix(mix(floorSnow,farm,cultivated*(.74-.22*basinPlan.z)),timber,max(woodland*.9,.5*hedge*smoothstep(170.,390.,along)*(1.-smoothstep(315.,494.,abs(reach)))));
    // Seen almost level, woods hide the clearings behind them. Drawn flat, the gaps were ripples on a lake.
    float level=1.-smoothstep(.13,.29,-view.y/distanceToEye);
    vec3 far=light*mix(vec3(.30,.39,.42),vec3(.62,.72,.79),.10*wild.r+.18*basinPlan.z);
    local=mix(local,far,.88*level*(1.-.6*cultivated));
  }else if(plot.x<1.5){
    // The crossing and fork take the pale gravel palette; water follows
    // the separate broad meander, with snow refracting at its edges.
    if(mine>.81){
      local=light*vec3(.17,.27,.33)+basinAir*.055;
    }else if(mine>.65){
      local=light*vec3(.86,.92,.97);
    }else{
      local=light*mix(vec3(.72,.76,.80),vec3(.56,.60,.65),mine);
    }
  }else if(plot.x<2.5){
    vec3 plaster=mix(vec3(.73,.64,.56),vec3(.81,.84,.81),mine);
    local=light*plaster*(.74+.27*shade);
  }else if(plot.x<3.5){
    vec3 tiles=mix(vec3(.49,.61,.68),vec3(.73,.59,.52),mine);
    float dust=smoothstep(.18,.83,plot.z)*(.54+.46*basinPlan.z);
    local=light*mix(tiles,vec3(.95,.97,1.),dust)*(.71+.27*shade);
  }else{
    // Small windows are shaded by day. After dusk they emit their own
    // colour; they do not cast light on the course or under the cloud.
    vec3 glass=light*vec3(.36,.46,.55);
    vec3 glow=mix(vec3(.99,.67,.30),vec3(1.,.86,.54),mine);
    local=mix(glass,glow,plot.z);
  }
  local=livingRangeLight(local,basinPoint);
  float extinction=(1.-exp(-distanceToEye*(.000198+.00013*basinPlan.w)))*.81;
  vec3 air=mix(basinAir,basinMist,.16*fadeOut);
  local=mix(local,air,max(max(extinction,(1.-fadeOut)*.97),separation*.80));
  local=mix(basinHaze,summitCloudWash(local,view/distanceToEye,distanceToEye),fadeIn);
  gl_FragColor=vec4(local,cover*.96);
}`
function grandBasin(c,assets,sky,cloud){
  const m=c.m,seed=m.seed??1,end=c.length,foot=c.middle(end+23)
  const snow=winterCap[m.id]??.72
  const wet=sky.wetArt.wetBackdropStyle.value.x
  const day=c.day,night=m.weather===5
  const hour=skyHour(c),lamps=night?.87:hour===4?.38:hour!=null&&!day?0:m.weather===2?.45:m.weather===4?.22:0
  const palette=m.light||lightSets[m.weather],srgb=v=>new T.Color(v).convertLinearToSRGB()
  const mist=srgb(palette[2]).lerp(new T.Color(night?.16:.64,night?.24:.72,night?.39:.82),.39)
  const lit=night?new T.Color(.155,.245,.375):srgb(palette[5]).lerp(new T.Color(.80,.87,.95),.74)
  const shade=night?new T.Color(.092,.152,.253):new T.Color(.47,.60,.742).lerp(mist,.30)
  const rng=random(seed*1987+79),spin=rng()*PI*2,turn=rng()>.45?1:-1
  const rim=(x,d)=>{
    const q=(x-axis(d))/430
    return foot-34-.035*d+Math.min(94,25*q*q)
      +3*Math.sin(x*.008+d*.0049+spin)+3.5*Math.cos(d*.00621-x*.0064)
      +13*Math.sin(x*.003-d*.0016)
  }
  const axis=d=>turn*(45+113*Math.sin(d*.00247+spin)+.104*d)
  const road=d=>axis(d)-turn*(32+21*Math.sin(d*.0043+spin))
  const lead=520+69*rng(),offset=turn*(.22+rng()*.11)
  const byway=d=>road(d)-offset*(d-lead)-turn*26*Math.sin((d-lead)*.0039)
  const brook=d=>axis(d)+turn*(111+37*Math.sin(d*.0048+.72*spin)+11*Math.cos(d*.0073))
  const p=[],index=[],mark=[]
  const vertex=(x,s,y,a,b,k)=>{
    const at=p.length/3
    p.push(x,y,-end-s);mark.push(a,b,k)
    return at
  }
  const quad=(a,b,d,e)=>index.push(a,b,d,a,d,e)
  const tile=(pts,kind,k1,k2)=>quad(...pts.map(([x,d,y])=>vertex(x,d,y,kind,k1,k2)))
  // Deliberately broad irregular slopes rather than a narrow rectangular base.
  const nn=32,mm=30
  // The first row hangs 300 m down from the near edge: haze, where the sky showed through under the valley.
  for(let j=-1;j<=mm;j++)for(let i=0;i<=nn;i++){
    const d=93+2037*Math.max(j,0)/mm
    const x=(i/nn*2-1)*(1035+84*Math.sin(d*.0016+spin))
    vertex(x,d,rim(x,d)-(j<0?300:0),0,.5,0)
    if(i&&j>=0){
      const v=(j+1)*(nn+1)+i
      quad(v-1,v,v-nn-1,v-nn-2)
    }
  }
  function line(at,start,end,width,bias,color){
    const count=Math.ceil((end-start)/24)
    for(let i=0;i<count;i++){
      const a=mix(start,end,i/count),b=mix(start,end,(i+1)/count),x=at(a),z=at(b)
      const reach=width*(.93+.07*Math.sin(i*.32+.4))
      const point=(x,d)=>[x,d,rim(x,d)+bias]
      tile([point(x-reach,a),point(z-reach,b),point(z+reach,b),point(x+reach,a)],1,color,0)
    }
  }
  line(brook,125,1980,17,.86,.72)
  line(brook,125,1980,6.5,1.05,.88)
  line(road,150,1745,4.4,1.08,.35)
  line(byway,lead+4,lead+527,3,1.12,.46)
  function plots(track,center,count,range){
    let prev=-99
    for(let i=0;i<count;i++){
      const d=center+range*(i/(count-1)-.5)+15*(rng()-.5)
      const side=rng()>.47?1:-1
      const depth=10+8*rng(),span=9+8*rng()
      const x=track(d)+side*(18+46*Math.pow(rng(),1.44))
      if(Math.abs(x-brook(d))<24||Math.abs(d-prev)<10)continue
      prev=d
      const rise=5.1+4.5*rng(),slope=2.1+3.2*rng()
      const toe=rim(x,d)-1.08,tint=rng(),snowLoad=.74+.25*rng()
      const orient=(rng()-.5)*.84+Math.atan2(track(d+12)-track(d-12),24)
      const cs=Math.cos(orient),sn=Math.sin(orient)
      const a=(u,v,y)=>[x+cs*u+sn*v,d+cs*v-sn*u,toe+y]
      const t=span*.5,l=depth*.5
      for(const offset of [-1,1]){
        const u=offset*t,v=offset*l
        tile([a(u,-l,0),a(u,l,0),a(u,l,rise),a(u,-l,rise)],2,tint,0)
        tile([a(-t,v,0),a(t,v,0),a(t,v,rise),a(-t,v,rise)],2,tint,0)
        tile([a(offset*(t+.40),-l-.48,rise),a(offset*(t+.40),l+.48,rise),
          a(0,l+.48,rise+slope),a(0,-l-.48,rise+slope)],3,tint,snowLoad)
        const tag= a(0,v,rise+slope)
        index.push(...([a(-t,v,rise),a(t,v,rise),tag].map(([x,d,y])=>vertex(x,d,y,2,tint,0))))
        if(offset===-1||rng()>.40){
          const w=1.31+rng()*.54,base=rise*.42
          for(const j of [-1,1]){
            const center=j*t*.5,f=v+offset*.22
            tile([a(center-w,f,base),a(center+w,f,base),a(center+w,f,base+1.82),a(center-w,f,base+1.82)],4,rng(),
              lamps*(.51+.49*rng()))
          }
        }
      }
    }
  }
  plots(road,lead+57,18,277)
  plots(byway,lead+243,13,242)
  plots(road,lead+669,8,205)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('basinMark',new T.Float32BufferAttribute(mark,3))
  g.setIndex(index)
  g.computeVertexNormals()
  const mat=new T.ShaderMaterial({
    vertexShader:grandBasinVS,fragmentShader:grandBasinFS,
    side:T.DoubleSide,depthTest:true,depthWrite:true,
    blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    uniforms:{...cloud,...sky.shade.uniforms,grain:{value:assets.noise},sunDir:{value:sky.forecast.sun},
      basinPlan:{value:new T.Vector4(end,seed*.00763,snow,wet>.5?.35:clamp(m.forest/.98))},
      valleyTurn:{value:new T.Vector2(turn,spin)},
      basinApproach:{value:new T.Vector2(foot,isNewMountain(c.mountain)&&c.route>=7&&c.grade>=.153?1:0)},
      basinDay:{value:lit},basinShadow:{value:shade},basinMist:{value:mist},basinHaze:{value:srgb(sky.scene.fog.color)}}
  })
  const basin=new T.Mesh(g,mat)
  basin.frustumCulled=false
  basin.renderOrder=93
  basin.name='Distant valley, roads and hamlets'
  return basin
}
export class Atmosphere{
  constructor(scene,course,assets,quality){
    this.root=group(scene)
    const m=course.m,w=m.weather
    const [top,lower,mist,ambient,bounce,light,density,glow,az,alt,ai,di,trees]=m.light||lightSets[w]
    const shade=this.shade=sunShade(course),low=shade.low
    this.forestColor=new T.Color(trees)
    this.scene=scene
    this.course=course;this.assets=assets
    scene.background=new T.Color(mist)
    scene.fog=new T.FogExp2(mist,density)
    const storm=this.storm=distanceFog(course,scene.fog)
    this.night=w===5
    const linearColor=c=>({value:new T.Color(c).convertLinearToSRGB()})
    const forecast=this.forecast=forecastBackdrop(course)
    const sunDir=forecast.sun
    const profile=airFrame(course)
    const farAir=this.farAir=farAirFrame(course,profile)
    const nightArt=this.nightArt=nightArtFrame(course,storm)
    const wetArt=this.wetArt=wetBackdropFrame(course,storm,scene.fog)
    this.material=new T.ShaderMaterial({
      vertexShader:skyVS, fragmentShader:skyFS,
      defines:{...(storm?{DISTANCE_FOG:1}:{}),...(course.open?{OPEN_LAND:1}:{}),...(storm&&m.id==='cairn'?{CAIRN_UPHILL_AIR:1}:{}),...forecast.defines},
      depthWrite:false,depthTest:true,side:T.BackSide,
      uniforms:{...storm,...forecast.uniforms,...farAir,...nightArt,...wetArt,...shade.uniforms,farCrests:{value:null},rangeMap:{value:assets.range},
        phoneSnowTint:{value:vec(w===5?.33:.947,w===5?.465:.973,w===5?.635:1.00)},
        rangeTurn:{value:facing(course)},grain:{value:assets.noise},topCol:linearColor(top),horizon:linearColor(lower),
        sunCol:linearColor(glow),sunDir:{value:sunDir},clock:forecast.uniforms.alpineCloudClock??{value:0},weather:{value:w},aurora:{value:m.dark?0:1},
        skyAir:{value:profile.look},skyPhase:{value:profile.phase},skyHaze:{value:profile.haze},
        skyWarm:{value:profile.warm},cloudWind:{value:profile.drift},farValley:{value:farValleyFrame(course)},
        ...daylightCloudFrame(course),dayCloudDensity:{value:null},
        rockFootFog:{value:distantBasin[m.id]??0},
        // Bluebird means it: only a trace of cirrus. The valley fills with the shade colour, not the sky's.
        cirrus:{value:mix(.1,1,clamp(shade.haze*1.6))},valleyCol:{value:new T.Color(low?mist:lower).convertLinearToSRGB().multiply(new T.Color(mix(1,.94,low),mix(1,.95,low),mix(1,.98,low)))},
        // Height on the far range of the sun line, how strongly it is drawn, and how tan the rock is.
        farSun:{value:new T.Vector4(mix(-.05,.02,clamp((.46-shade.reach)/.3)),low,shade.clear?.7:.25,0)},sunSeen:{value:1},
        glowCol:{value:new T.Color(light).convertLinearToSRGB().lerp(new T.Color(1,1,1),.3).multiplyScalar(1.2)},shadeCol:{value:new T.Color(ambient).convertLinearToSRGB().multiply(new T.Color(.7,.7,.68))}}
    })
    const sky=new T.Mesh(new T.SphereGeometry(10,44,26),this.material)
    sky.frustumCulled=false
    sky.renderOrder=90
    this.root.add(sky)
    const fill=new T.HemisphereLight(ambient,bounce,ai)
    const sun=new T.DirectionalLight(light,di)
    // Skylight from behind keeps relief in the snow where the sun is gone.
    const reflected=new T.DirectionalLight(w===5?0x98bdf7:low?0xbcd4ff:0xeaf4ff,w===5?.92:.65+.3*low)
    reflected.position.set(-.64,.37,1)
    this.sun=sun
    this.power=di
    this.root.add(fill,sun,sun.target,reflected)
    this.delta=shadowRay(m.light||lightSets[w])
    this.dayFill=fill;this.dayBounce=reflected
    this.volcanicTint={value:new T.Color(light).convertLinearToSRGB()}
    this.dayBase={edge:shade.uniforms.sunEdge.value.clone(),delta:this.delta.clone(),direction:sunDir.clone(),
      far:this.material.uniforms.farSun.value.clone(),tints:['topCol','horizon','sunCol','valleyCol','glowCol','shadeCol']
        .map(k=>[k,this.material.uniforms[k].value.clone()]),power:di,fill:ai,bounce:reflected.intensity}
    sun.castShadow=true
    const shadow=sun.shadow
    shadow.mapSize.setScalar(quality==='ultra'?3072:quality==='high'?2048:1024)
    shadow.normalBias=.013
    shadow.bias=-.00018
    shadow.radius=shade.clear?1.35:1.8
    shadow.intensity=w===3?.36:shade.clear?.93:.86
    shadow.camera.near=.4
    shadow.camera.far=101
    this.view=0
  }
  setDecorDetail(tier){
    if(!!this.material.defines.FULL_AIR!==(tier>0)){
      if(tier>0)this.material.defines.FULL_AIR=1
      else delete this.material.defines.FULL_AIR
      this.material.needsUpdate=true
    }
    if(tier>0&&!this.night&&!this.storm&&!this.forecast.defines.ALPINE_PRESET)
      this.material.uniforms.dayCloudDensity.value=daylightAtlas()
    if(tier>0&&!this.grandCloud){
      this.grandCloud=summitCloudFrame(this.course,airFrame(this.course),
        this.farAir.farAirClock,!!this.storm||this.wetArt.wetBackdropStyle.value.x>.5)
      Object.assign(this.material.uniforms,this.grandCloud)
    }
    if(tier>0&&resortCharacter[this.course.m.id]){
      if(this.nightArt.nightDayStyle.value.x>.5&&!this.nightArt.nightField.value)
        this.nightArt.nightField.value=nightAtlas()
      if(this.farAir.farAirDynamics.value.x>.005&&!this.crestProfile){
        this.crestProfile=new CrestProfile(this.assets.range,facing(this.course))
        this.material.uniforms.farCrests.value=this.crestProfile.texture
      }
    }
    if(tier>0&&!this.storm&&this.wetArt.wetBackdropStyle.value.x<.5&&!this.grandValley){
      this.grandValley=grandBasin(this.course,this.assets,this,this.grandCloud)
      this.root.add(this.grandValley)
    }
    const ember=tier>0&&this.course.m.id==='karnvoss'&&!!this.grandValley
    if(ember!==!!this.material.defines.EMBER_RELIEF){
      if(ember){
        this.caldera??=buildCaldera(this.course,this.assets,this,this.grandCloud)
        if(!this.caldera.parent)this.root.add(this.caldera)
        if(!this.fittedEmberCrown){
          const positions=this.caldera.geometry.attributes.position
          let highest=-Infinity
          for(let i=0;i<positions.count;i++)if(positions.getY(i)>highest){
            highest=positions.getY(i)
            this.shade.uniforms.liveCrown.value.set(positions.getX(i),highest,positions.getZ(i),310)
          }
          this.fittedEmberCrown=true
        }
        this.material.uniforms.calderaCentre=this.caldera.material.uniforms.calderaCentre
        this.material.uniforms.calderaVent=this.caldera.material.uniforms.calderaVent
        this.material.defines.EMBER_RELIEF=1
      }else delete this.material.defines.EMBER_RELIEF
      this.material.needsUpdate=true
    }
    if(this.caldera)this.caldera.visible=ember
    if(this.grandValley)this.grandValley.visible=tier>0
    // Medium and High share the snow level, not the scenery setting.
    const field=fieldsByScene.get(this.scene)
    field?.setNearPeaks(tier>0)
  }
  livingLight(seconds,calm=false,premium=false,fromHour){
    const b=this.dayBase,c=this.course,m=c.m,u=this.material.uniforms,edge=this.shade.uniforms.sunEdge.value
    if(seconds==null){
      if(this.daySample==null)return
      this.daySample=null;this.dayPrevious=null;this.dayDrift=null
      edge.copy(b.edge);this.delta.copy(b.delta);u.sunDir.value.copy(b.direction);u.farSun.value.copy(b.far)
      for(const [id,tint] of b.tints)u[id].value.copy(tint)
      const base=m.light||lightSets[m.weather]
      this.volcanicTint.value.set(base[5]).convertLinearToSRGB()
      this.power=b.power;this.sun.color.set(base[5]);this.dayFill.intensity=b.fill;this.dayBounce.intensity=b.bounce
      this.dayFill.color.set(base[3]);this.dayFill.groundColor.set(base[4])
      u.cloudLight.value.set(0,0,0,0);u.liveRange.value.set(0,0,0,0)
      return
    }
    // Colour conversion and the shade line need four updates per second,
    // not one for every frame; the cloud field slides every frame.
    const sample=Math.floor(seconds*4)
    if(sample!==this.daySample||fromHour!==this.dayStartHour){
      this.daySample=sample;this.dayStartHour=fromHour
      const l=this.dayLight=liveDayLight(m,c.day,seconds,fromHour),set=l.set
      const sunLift=Math.max(l.morning*.68,l.late)
      const boundary=mix(c.middle(c.length)-46,c.middle(.025*c.length)+14*l.last,sunLift)
      const approach=smooth(0,48,seconds)
      // A -9000 sentinel means no shade. Start its ramp just below the
      // lowest piece of course, not kilometres underground.
      edge.set(approach<.001?b.edge.x:mix(Math.max(b.edge.x,c.middle(c.length)-165),boundary,approach),
        mix(b.edge.y,set[8]<0?-.17:.17,approach),mix(b.edge.z,11,approach),mix(b.edge.w,sunLift,approach))
      if(!l.air)edge.copy(b.edge)
      this.power=set[11]*(1-.16*l.last)
      this.volcanicTint.value.set(set[5]).convertLinearToSRGB()
      this.sun.color.set(set[5]);this.dayFill.intensity=set[10]*(1-.11*l.last)
      this.dayFill.color.set(set[3]);this.dayFill.groundColor.set(set[4])
      this.dayBounce.intensity=mix(b.bounce,.61,l.late)
      const a=set[8]*rad,h=set[9]*rad
      if(l.air>.001){
        u.sunDir.value.set(Math.sin(a),Math.tan(h),-Math.cos(a)).normalize()
        this.dayDirection??=vec()
        this.dayDirection.copy(u.sunDir.value).multiplyScalar(44)
        this.delta.copy(b.delta).lerp(this.dayDirection,approach)
        u.topCol.value.set(set[0]).convertLinearToSRGB()
        this.dayTint??=new T.Color()
        this.dayTint.set(set[1]).convertLinearToSRGB()
        u.horizon.value.copy(b.tints[1][1]).lerp(this.dayTint,.56*approach)
        u.sunCol.value.set(set[7]).convertLinearToSRGB()
        u.valleyCol.value.copy(b.tints[3][1]).multiplyScalar(1-.15*l.late)
        u.farSun.value.set(mix(b.far.x,.07,l.late),Math.max(b.far.y*(1-approach),sunLift*.62),b.far.z,0)
      }
      u.liveRange.value.set(l.late,l.last,boundary,l.air)
    }
    // Reduced Motion holds the current cloud position, not the whole day.
    this.dayDrift??=calm?0:seconds
    if(!calm&&this.dayPrevious!=null)this.dayDrift=Math.max(0,this.dayDrift+seconds-this.dayPrevious)
    this.dayPrevious=seconds
    const coast=this.dayDrift,wind=c.wind,seed=c.m.seed??1
    u.cloudLight.value.set(seed*51+coast*wind.dx*3.15,seed*37-coast*wind.dz*3.15,
      premium?this.dayLight.shadow:0,0)
  }
  update(t,r,ride){
    this.material.uniforms.clock.value=t
    if(this.material.defines.FULL_AIR&&resortCharacter[this.course.m.id]){
      const when=this.farAirSample??-Infinity
      if(t<when||t-when>=.40){
        // Reading the existing key also observes the same-window Settings
        // switch. Storage failures or headless rendering stay harmless.
        this.farAirCalm=!!read('settings',{})?.calm||
          !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
        this.farAirSample=t
      }
      if(!this.farAirCalm&&this.farAirPrevious!=null)
        this.farAir.farAirClock.value+=Math.max(0,t-this.farAirPrevious)
      this.farAirPrevious=t
      faceWeather(this.farAir.faceWeather.value,this.course,this.farAir.farAirClock.value,this.daySample==null?null:this.dayLight,this.farAirCalm)
      // The older wet sky noise and Alpine CloudClock share this value.
      // Hold every premium backdrop layer together under Reduced Motion;
      // clear weather and cheaper settings keep the original full clock.
      if(this.wetArt.wetBackdropStyle.value.x>.5)
        this.material.uniforms.clock.value=this.farAir.farAirClock.value
    }else this.farAirPrevious=null
    const view=ride?27:13
    const s=this.sun
    if(this.view!==view){
      this.view=view
      Object.assign(s.shadow.camera,{left:-view,right:view,top: view,bottom:-view})
      s.shadow.camera.updateProjectionMatrix()
    }
    const f=ride?9:2.6
    s.target.position.set(r.x,r.y-f*.20,-r.d-f)
    s.position.copy(s.target.position).add(this.delta)
    // The sun has the strength it has where the rider stands. The snow undoes
    // this and works out its own shade for every fragment.
    const k=Math.max(.05,this.shade.at(r.x,r.y,-r.d))
    const exposure=k*cloudTransmissionAt(this.shade.uniforms.cloudLight.value,r.x,-r.d)
    s.intensity=this.power*exposure
    this.material.uniforms.sunSeen.value=k
    this.shade.uniforms.sunGain.value=1/exposure
  }
  dispose(){this.nightArt.nightField.value?.dispose();this.crestProfile?.texture.dispose();this.sun.shadow.dispose();disposeTree(this.root)}
}
// Two tones of bedrock for each range, dark bed and light bed (linear).
// Vento is pale dolomite, Lumière rusty granite, Boreal and Asahi dark.
export const rocks={ildervale:['#3d4d57','#a6afac'],sereclast:['#5d463c','#a5846f'],vento:['#6e5a43','#c9b190'],arolla:['#544c45','#a39582'],kestrel:['#5c5143','#b3a288'],asahi:['#3a3837','#77706a'],lumiere:['#554e47','#b3a290'],
  boreal:['#343a44','#77818e'],tasman:['#4b4c4d','#989a98'],cairn:['#5d4c48','#a8928a'],condor:['#6a4636','#b98a68'],
  vambril:['#454854','#9ca3b2'],thimbrake:['#394745','#83948a'],purliven:['#675565','#bd9a94'],
  isvel:['#485a69','#a9b7bf'],karnvoss:['#2b262c','#806762']}
// What the snow shader spends at each level of detail. Lite reads three
// textures, draws fewer old carves and leaves out glitter, litter, grass,
// buried tracks, the day's scuffs and the plume's shade. Standard reads
// eight: two more of grain, two of the carved-snow map and one of the
// plume's shade map near the rider. Full reads that map four times more to
// round the little banks. Colours, ice, corduroy and the rider's own tracks
// are the same at every level.
export const snowDetail=level=>({SNOW_DETAIL:level,SNOW_CARVES:[3,5,7][level]})
const detailLevel=level=>level>=2?2:level>=1||level==null?1:0
const noShade=new T.Vector4(0,0,0,0)
// Premium forest binds a local relief map to the same already-drawn
// SnowField. Its data comes from the existing rooted trees only.
export function bindForestWell(scene,texture,rect){
  const plume=fieldsByScene.get(scene)?.plume
  if(!plume?.treeWellMap)return
  plume.treeWellMap.value=texture
  plume.treeWellRect.value=rect??noShade
}
function snowMaterial(assets,c,plume){
  const mat=new T.MeshLambertMaterial({color:0xfdfefc,vertexColors:false})
  mat.defines=snowDetail(1)
  const m=c.m
  mat.onBeforeCompile=shader=>{
    shader.uniforms.snowNoise={value:assets.noise}
    shader.uniforms.smallDrifts={value:assets.sastrugi}
    // Above lite only: the carved-snow map and the plume's shade map. The
    // holders are the field's own, so a change of level swaps what they hold.
    shader.uniforms.cutSnow={value:assets.cutSnow}
    shader.uniforms.scuff={value:scuffed(c)}
    Object.assign(shader.uniforms,plume)
    shader.uniforms.nightLights={value:m.weather===5?1:0}
    // The day's wear on the piste. With no day chosen these are neutral.
    const day=c.day
    shader.uniforms.cordK={value:day?clamp(1.3-1.15*day.traffic,.55,1.3):1}
    shader.uniforms.wetLook={value:day?1:0}
    shader.uniforms.fall={value:clamp(m.snow/61)}
    shader.uniforms.groomed={value:c.look?.by?c.look.cord:c.wild?.22:c.mode==='bumps'?.34:c.mode==='free'?.7:c.mode==='glade'?.4:c.mode==='park'||c.mode==='cross'?.72:1}
    // How many people have been down since the groomer: a race lane is
    // closed to the public, a free-ride afternoon is tracked from edge to edge.
    shader.uniforms.wear={value:(c.look?.by?c.look.wear:c.wild?.3:c.moguls?0:c.mode==='free'?1:c.mode==='park'?.7:c.mode==='glade'?.45:c.mode==='cross'?.4:.22)*(day?day.fresh?.25:.35+1.1*day.traffic:1)}
    // Downwind direction on the snow plane, so the ribs lie across the
    // same wind that bends the trees.
    shader.uniforms.blow={value:new T.Vector2(c.wind.dx,-c.wind.dz)}
    Object.assign(shader.uniforms,sunShade(c).uniforms)
    const style=mat.defines.NEAR_PEAKS?resortCharacter[m.id]:null
    shader.uniforms.rockScan=rockScan
    const [bedDark,bedLight]=c.look?.stone||style?.stone||rocks[m.id]||rocks.vento
    shader.uniforms.bedDark={value:new T.Color(bedDark)}
    shader.uniforms.bedLight={value:new T.Color(bedLight)}
    shader.uniforms.bedJoints={value:new T.Vector4(...(style?.joints||resortCharacter.vento.joints))}
    // Strada's lower lift apron is a second real play location, not a
    // story-camera mask. It is well above the long green run's finish.
    const loading=finishApron(c)
    shader.uniforms.finishBed={value:new T.Vector4(c.length,winterCap[m.id]??.70,.01*(m.seed??1),loading)}
    if(style){
      const profile=airFrame(c)
      shader.uniforms.peakLowSun={value:profile.phase.x*profile.look.w}
      shader.uniforms.peakSunRay={value:sunVector(c)}
      shader.uniforms.peakMassif={value:new T.Vector2(ridgeTypes[m.id]?.[2]??30,winterCap[m.id]??.70)}
      const wall=m.id==='tasman'?c.lift:null
      shader.uniforms.hardWallFrame={value:wall?new T.Vector4(wall.M.x,wall.M.d,wall.ox,wall.od):new T.Vector4(0,0,0,0)}
      shader.uniforms.hardWallHeight={value:wall?wall.pads[1].y:0}
      // Use maxima of the live free-ski bound on overlapping bands across
      // the cut, not a hardcoded reachable width. The extra .14 m covers
      // an extremum between half-metre probes (ease <= .22 m per metre).
      const beyond=wall?[-40,-24,-8,8].map((lo,i)=>{
        const hi=[-24,-8,8,25][i]
        let free=3.45
        for(let d=lo-1.25;d<=hi+1.25;d+=.5)free=Math.max(free,band(c,wall.M.d+d,-1))
        return Math.max(4.25,free+.14)
      }):[0,0,0,0]
      shader.uniforms.hardWallBounds={value:new T.Vector4(...beyond)}
    }
    const rockApron=style&&(m.id==='ildervale'||m.id==='thimbrake')?c.lift:null
    if(rockApron){
      shader.uniforms.rockApron={value:new T.Vector4(rockApron.T.x,rockApron.T.d,rockApron.ox,rockApron.od)}
      // Overlap the reach bounds on the transitions. Leave the whole
      // existing live free-ski corridor, not just the marked piste.
      const limits=[[-24,-5],[-7,12],[10,29],[27,66]].map(([lo,hi])=>{
        let clear=4.65
        for(let d=lo;d<=hi;d+=.5)clear=Math.max(clear,band(c,rockApron.T.d+d,-1))
        return clear+.20
      })
      shader.uniforms.apronBounds={value:new T.Vector4(...limits)}
    }
    // Just the Vento upper pad's existing exposed backbank, in the actual
    // terminal frame shared by every run rather than a painted screen patch.
    const station=m.id==='vento'?c.lift:null
    shader.uniforms.upperRock={value:station?new T.Vector4(station.T.x,station.T.d,station.ox,station.od):new T.Vector4(0,0,0,-1)}
    // Thin cover lets dead grass through on the banks; a deep winter buries it.
    shader.uniforms.bare={value:clamp(1.25-m.snow/26)*(m.weather===5?.5:1)}
    shader.uniforms.litter={value:clamp(m.forest*1.2)}
    // The drag lift's track: where it starts, its slope across, and its two ends.
    const tow=dragLine(c)
    shader.uniforms.tow={value:tow?new T.Vector4(tow.at(tow.d0)+.9,(tow.at(tow.d1)-tow.at(tow.d0))/(tow.d1-tow.d0),tow.d0,tow.d1):new T.Vector4(0,0,9000,-9000)}
    // The flat shoulder is actual rendered terrain at Asahi and Tasman,
    // not the photographic range. Keep this correction on that material.
    const valleyShelf=m.id==='asahi'||m.id==='tasman'
    if(valleyShelf)shader.uniforms.valleyShelf={value:new T.Vector3(
      m.weather===3?.49:m.weather===5?.53:1,
      c.middle(c.length*(m.id==='asahi'?.28:.35))+26,
      .017*m.seed)}
    const rockDetail=!!style&&dryScreen()
    shader.vertexShader='attribute vec4 cond; varying vec3 vCoord; varying vec4 vCond; varying vec2 vTrail;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
       #include <begin_vertex>
       vCoord=position;
       vTrail=uv;
       vCond=cond;
    `)
    shader.fragmentShader=(rockDetail?fractureGLSL:'')+`
      varying vec3 vCoord; varying vec4 vCond; varying vec2 vTrail;
      uniform sampler2D snowNoise, smallDrifts;
      uniform float nightLights, fall, groomed, wear, cordK, wetLook, sunGain, bare, litter;
      uniform vec2 blow;
      uniform vec3 bedDark, bedLight;
      uniform vec4 bedJoints, upperRock;
      uniform vec4 finishBed;
      ${rockApron?'uniform vec4 rockApron, apronBounds;':''}
      ${finishStoneChart}
      ${style?nearMassifUniforms+windBankPieces:''}
      ${mat.defines.NEAR_PEAKS?'':rockScanShader}
      uniform vec4 tow;
      ${valleyShelf?'uniform vec3 valleyShelf;':''}
      ${mat.defines.NEAR_PEAKS?rockScanShader+projectedBankSamples+bankPowderUniforms+'uniform sampler2D treeWellMap; uniform vec4 treeWellRect;':''}
      // Wrapped before hashing, so cells a kilometre down the run keep their precision.
      float cellHash(vec2 p){p=mod(p,vec2(1021.,509.));return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      #if SNOW_DETAIL > 0
      ${crustShader}
      ${powderShadeShader}
      #endif
    `+sunGLSL+cloudLightGLSL+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 at=vec2(vCoord.x,-vCoord.z);
      vec2 st=at+vCoord.y*vec2(.23,-.39);
      vec3 detail=texture2D(snowNoise,st*.083).rgb;
      vec3 surface=texture2D(snowNoise,st*.491).rgb;
      vec3 hollows=texture2D(smallDrifts,st*vec2(.065,.054)).rgb;
      #if SNOW_DETAIL > 0
        vec3 macrograin=texture2D(snowNoise,st*.017).rgb;
        vec3 bumps=texture2D(smallDrifts,st*vec2(.257,.284)+.378).rgb;
      #else
        // Lite: the slow variation rides on the drift map and the small bumps are left flat.
        vec3 macrograin=hollows.gbr;
        vec3 bumps=vec3(.5);
      #endif
      float slope=1.-abs(normalize(cross(dFdx(vCoord),dFdy(vCoord))).y);
      // Far off, where facets are finer than a pixel, their leans only make dots: take the smooth ground's.
      slope=mix(slope,1.-abs((vec4(normalize(vNormal),0.)*viewMatrix).y),smoothstep(.10,.38,max(length(dFdx(vCoord)),length(dFdy(vCoord)))));
      float border=abs(vTrail.x)-vTrail.y;
      ${style?`// The sheltered rib above the real Suncrest gondola approach.
      vec2 cirquePoint=vec2(vCoord.x+98.,at.y-550.);
      float cirqueWeight=${c.m.id==='vento'&&c.route===0?'(1.-smoothstep(.56,1.,length(cirquePoint/vec2(20.,26.))))*smoothstep(68.,76.,border)':'0.'};
      `:''}
      float powder=smoothstep(-2.76,.46,border+2.7*(macrograin.g-.5));
      // The tow track is packed by every rider who has gone up it.
      float towX=vCoord.x-tow.x-tow.y*(at.y-tow.z);
      float towLane=(1.-smoothstep(1.7,3.1,abs(towX)+.5*(detail.g-.5)))*step(tow.z-6.,at.y)*step(at.y,tow.w+6.);
      powder*=1.-towLane;
      // The same scraped ice, pushed-up soft snow and wind crust that the
      // rider feels. A noisy edge keeps the patches from reading as decals.
      float ice=smoothstep(.24,.76,vCond.x+4.*vCond.x*(1.-vCond.x)*(.9*(detail.r-.5)+.6*(hollows.g-.5)+.4*(surface.b-.5)));
      float soft=smoothstep(.2,.8,vCond.y+.3*(detail.b-.5));
      float crust=vCond.z;
      // Wet spring snow: grey, coarse and glazed with meltwater.
      float wet=wetLook*smoothstep(.12,.7,vCond.w+.25*(macrograin.r-.5));
      ${bankSnowShader}
      float fresh=clamp(max(powder,(1.-groomed)*(1.-towLane))+fall*.51+.21*(detail.g-.42)+soft*.62,.0,1.);
      float crags=smoothstep(.205,.39,slope+(detail.r-.5)*.28+(macrograin.g-.5)*.17)*smoothstep(2.3,8.,border)*(1.-towLane);
      float stripe=vTrail.x+.16*sin(vCoord.z*.037)+.031*(detail.g-.5);
      float footprint=fwidth(stripe);
      // The groomer's work shows on any piste, unless it is really snowing, churned up or was never groomed.
      float combed=(1.-powder)*(1.-.35*soft)*(1.-.9*smoothstep(.45,.95,fall))*smoothstep(.29,.44,groomed);
      float cordFreq=stripe*143.+.52*surface.r;
      float grooves=(1.-smoothstep(.008,.019,footprint))*combed*(1.-ice)*(1.-.7*crust);
      float cord=(sin(cordFreq)*.066+sin(2.*cordFreq)*.016)*grooves*cordK;
      #if SNOW_DETAIL > 0
        // Further off the corduroy still reads, as fine streaks down the fall line.
        // The fine grooves are lost a few metres out; these carry the pattern on.
        float bands=(1.-smoothstep(.028,.11,footprint))*smoothstep(.004,.016,footprint)*combed*(1.-ice)*(1.-.7*crust)*min(1.,cordK);
        float bandPhase=stripe*35.75+.5*detail.g;
        float bandCord=sin(bandPhase)*.030*bands;
      #endif
      float marks=pow(abs(cos(stripe*.927)),164.);
      #if SNOW_DETAIL > 0
        float seam=pow(abs(cos(stripe*.927+.068)),124.);
      #else
        float seam=0.;
      #endif
      #if SNOW_DETAIL > 0
        float grooming=cord+(.023*step(.50,fract(stripe*.14753))-.07*marks+.035*seam)*combed+bandCord;
      #else
        float grooming=cord+(.023*step(.50,fract(stripe*.14753))-.07*marks+.035*seam)*combed;
      #endif
      // Older lines from previous skiers, irregularly buried by spindrift.
      float old=0.;
      #if SNOW_DETAIL > 0
        float trace1=abs(sin(.319*(vTrail.x+sin(at.y*.107+vTrail.x*.068)*3.91+.08*detail.r)))*3.14;
        float trace2=abs(sin(.438*(vTrail.x-3.21*cos(at.y*.087)-5.86+.054*detail.g)))*2.28;
        float depth=abs(trace1-.187);
        float old1=(smoothstep(.0,.105,depth)-1.)+.35*(1.-smoothstep(.035,.088,abs(depth-.117)));
        float old2=1.-smoothstep(.026,.162,trace2);
        old=old1*(.052+.132*fresh)*smoothstep(.29,.62,macrograin.r)-old2*.116*smoothstep(.40,.62,detail.r);
        old*=(1.-smoothstep(.038,.207,footprint))*(1.-powder)*smoothstep(3.,21.,at.y);
      #endif
      // A skied piste: crossing S-shaped carves, each a thin pressed groove
      // with a shadowed wall and a bright lip. Edges leave nothing on ice,
      // and the lines fade out before they can shimmer in the distance.
      float carveGroove=0.,carveLip=0.,carveTilt=0.;
      float carveAA=fwidth(vTrail.x)+fwidth(at.y)*.35;
      float carveFade=wear*(1.-smoothstep(.06,.16,carveAA))*(1.-powder*.8)*(1.-ice)*(.45+.55*smoothstep(.25,.6,macrograin.b));
      if(carveFade>.001){
        for(int k=0;k<SNOW_CARVES;k++){
          float fk=float(k);
          float period=3.4+fk*.83;
          float wave=(1.8+1.9*fract(fk*.618))*sin(at.y*(.3+.031*fk)+fk*2.1)+.4*sin(at.y*(.11+.02*fk)+fk*1.7);
          float slant=(fk-3.)*.012*at.y;
          float lane=(vTrail.x-wave-slant)/period+fk*.37;
          float u=fract(lane)-.5;
          float dist=abs(u)*period;
          float keep=step(.3,fract(sin(floor(lane)*91.7+fk*13.1)*4375.85));
          // Each line fades in and out along its length and is wider in soft snow.
          float fleck=k%3==0?detail.r:k%3==1?detail.g:macrograin.r;
          keep*=smoothstep(.36,.54,fleck);
          float w=(.05+.03*fract(fk*.41))*(1.+1.7*fresh);
          float g=(1.-smoothstep(w*.35,w+carveAA*1.5,dist))*keep;
          float rim=(1.-smoothstep(w,w*2.6+carveAA,abs(dist-w*1.6)))*keep;
          carveGroove=max(carveGroove,g);
          carveLip=max(carveLip,rim*(1.-g));
          carveTilt+=g*clamp(1.6*u*period/(w+carveAA),-1.,1.);
        }
      }
      carveGroove*=carveFade;carveLip*=carveFade;carveTilt*=carveFade;
      #if SNOW_DETAIL > 0
        // Near the rider the plume paints a small map: its two shadows, the
        // snow it piles into banks and the snow it presses flat.
        vec4 airborne=sprayShade(at);
        float pressed=airborne.a*.68,piled=airborne.b;
        // Between the clean carves a worn piste is scuffed all over. Ice,
        // fresh corduroy, new snow and the powder beside the piste are not,
        // and the cuts are gone before they can shimmer in the distance.
        float groundAA=length(fwidth(at));
        float cutK=scuff*(1.-smoothstep(.035,.186,groundAA))*(1.-powder)*(1.-ice)*(1.-.5*crust)*(1.-towLane)*(1.-.83*pressed)
          *mix(.5,1.1,smoothstep(.26,.76,detail.r*.33+.67*macrograin.g));
        vec3 scuffs=vec3(0.);
        if(cutK>.004)scuffs=cutSurface(at,vTrail.x,macrograin,detail)*cutK*.6;
        // A ski that crosses corduroy rubs the ribs out.
        float rubbed=1.-min(.7,3.*abs(scuffs.b));
        grooming*=rubbed;
      #endif
      // Sharpest by your feet: the grain stands up there and is gone before it could shimmer.
      vec2 crumbTilt=vec2(0.);
      float granules=mix(.5,1.,powder)*((surface.r-.5)*.108+(surface.g-.5)*.071+(surface.b-.5)*.18);
      #if SNOW_DETAIL > 0
        float closeBy=(1.-smoothstep(.010,.055,groundAA))*(1.-crags)*(1.-.75*ice)*(1.-.6*pressed);
        if(closeBy>.01){
          vec3 crumbs=texture2D(snowNoise,st*2.3+.37).rgb-.5;
          crumbTilt=crumbs.rg*closeBy;
          granules+=closeBy*(.34*crumbs.b+.20*crumbs.g);
        }
      #endif
      // On the piste the snow is one even tone; the big soft patches belong beside it.
      float even=mix(.35,1.,powder);
      float frost=even*(detail.g-.5)*(.085+.096*fresh)+even*(macrograin.r-.5)*(.067+.133*fresh);
      float relief=even*(hollows.b-.5)*(.102+.225*fresh)+even*(bumps.b-.5)*(.061+.112*fresh);
      // Scoured wind ribs run obliquely across exposed powder.
      // Sastrugi lie across the wind: a long ramp on the windward side and
      // a sharp shadowed drop in the lee. Off the piste and on wind crust.
      // Lite's macrograin turns four times as fast: bent as far by it, the ribs curl up like marble.
      float windPhase=dot(at,blow*3.9+vec2(-blow.y,blow.x)*.9)+macrograin.g*(SNOW_DETAIL>0?8.:3.)+detail.r*1.2;
      float open=smoothstep(1.,4.,border)*smoothstep(.1,.55,hollows.b);
      // The groomer planes them off a piste every night.
      float windMask=max(open,crust*(1.-.9*groomed))*(1.-crags)*(1.-smoothstep(.25,.7,length(fwidth(at))))*(1.-smoothstep(.1,.26,slope));
      ${mat.defines.NEAR_PEAKS?`
      // Leave the original piste/track shader alone. Away from it, tame
      // the old uniform ripple beneath the patchy exposed-bank wind.
      float bankFeather=smoothstep(1.18,3.6,border)*(1.-smoothstep(21.,32.,border))*(1.-towLane);
      windMask*=1.-.94*bankFeather;
      `:''}
      #if SNOW_DETAIL == 0
        // In patches, and low ones: from end to end they look ruled.
        windMask*=.6*smoothstep(.42,.68,.6*hollows.r+.4*detail.b);
      #endif
      float rib=fract(windPhase/6.2832);
      float drop=smoothstep(.76,.82,rib)*(1.-smoothstep(.9,.97,rib));
      float crest=.3*smoothstep(0.,.8,rib)*(1.-smoothstep(.8,.92,rib))-.15-drop*.9;
      float ribSlope=(1.-smoothstep(.76,.82,rib))*.7-drop*2.4;
      // The groomer leaves a low windrow where corduroy meets untouched snow.
      float ridge=border+.55+1.5*(detail.b-.5)+.9*(macrograin.r-.5);
      float windrow=exp(-pow(ridge/.42,2.))*(.35+1.1*smoothstep(.36,.62,surface.g))*groomed*(1.-crags);
      // Sugar scraped off an ice patch collects in a coarse bright rim below it.
      float sugar=smoothstep(.1,.3,vCond.x+.3*(detail.b-.5))*(1.-ice);
      float value=.874+grooming*(1.-ice)*(1.-.6*carveFade)+granules*(1.-.6*ice)+frost+relief*(1.+.5*soft)+old*(1.-ice)
        +windMask*crest*(.06+.05*crust)+windrow*(.05+.62*(surface.b-.5)-.20*smoothstep(.02,.5,ridge))-carveGroove*.038+carveLip*.026+sugar*(.026+.11*(surface.b-.5));
      // Long shallow ruts where skis have run up under the cable.
      float towAA=fwidth(towX);
      if(towLane>.001){
        float rut=sin(towX*11.+1.3*sin(at.y*.21)+detail.r*2.4);
        value+=towLane*(.03*rut-.05*smoothstep(.55,.95,rut*sin(towX*4.3+.7)))*(1.-smoothstep(.02,.2,towAA));
      }
      // Scraped ice is grey-blue and streaked where edges have skated over it.
      float scrape=.5+.5*sin(vTrail.x*6.1+at.y*.41+detail.g*9.);
      value=mix(value,.69+.07*scrape+.06*(surface.g-.5),ice);
      value+=.022*soft-.018*crust;
      // Water between the grains swallows light, and old dirt comes up.
      value*=1.-wet*(.085+.07*(macrograin.g-.35)+.05*(surface.r-.5));
      value*=1.-.133*smoothstep(.0,.35,powder)*(1.-smoothstep(.45,1.,powder));
      #if SNOW_DETAIL > 0
        // A little bank is brightest on top and stands in its own soft shade.
        float skirt=smoothstep(0.,.3,piled)*(1.-smoothstep(.3,.8,piled));
        value+=scuffs.b*.3-.03*smoothstep(.11,.34,-scuffs.b)+piled*(.13+.2*(surface.r-.5))-.07*skirt-.13*pressed;
      #endif
      vec3 snow=mix(mix(vec3(.952,.983,1.),vec3(.955,.955,.93),wet*.7),vec3(.82,.93,1.02),ice)*value;
      ${bankGrainShader}
      snow.rg*=1.-.074*even*smoothstep(.52,.93,1.-hollows.b);
      #if SNOW_DETAIL > 0
        snow.rg*=1.-.1*max(0.,-scuffs.b)-.07*skirt;
        snow*=mix(vec3(1.),vec3(.86,.94,1.),pressed);
      #endif
      // Tilted beds: the rock steps down in bands, and snow lies on every ledge.
      // Only worked out where rock shows, which is a small part of the picture.
      vec3 rock=vec3(0.);
      float rockMask=0.;
      ${mat.defines.NEAR_PEAKS?`
      float bankAA=clamp(length(fwidth(at))*.022,.014,.048);
      vec3 bankDx=dFdx(vCoord),bankDy=dFdy(vCoord);
      vec3 bankBump=vec3(0.),scanBump=vec3(0.);
      float sideBankWeight=0.;
      `:`
      vec3 wallDx=-dFdx(vViewPosition)*mat3(viewMatrix),wallDy=-dFdy(vViewPosition)*mat3(viewMatrix);
      `}
      bool exposedRock=${mat.defines.NEAR_PEAKS?'crags>.001||(border>3.&&border<39.&&towLane<.999)':'slope>.1&&border>2.3'};
      if(exposedRock){
        ${mat.defines.NEAR_PEAKS?`
        float bed=vCoord.y*2.6+vCoord.x*.83-vCoord.z*.36+detail.g*3.4+macrograin.b*5.;
        float stratum=sin(bed);
        vec3 gneiss=mix(bedDark,bedLight,smoothstep(.3,.74,detail.r+.2*stratum));
        // Broken rock: fine noise chips the edge so snow packs ledges and cracks.
        float cleft=smoothstep(.38,.62,surface.g+.35*(bumps.r-.5)+.5*(crags-.5));
        float ledge=smoothstep(.5,.86,sin(bed*2.+1.1)+.5*(surface.b-.5)+.9*(macrograin.g-.5));
        rockMask=crags*mix(.55,1.,cleft)*(1.-.9*ledge);
        rock=gneiss*(.8+.7*(surface.r-.45)+.14*stratum)*mix(.66,1.08,cleft);
        ${bankRockShader}
        ${projectedBankRock}
        ${nearFaceRock}
        ${nearMassifRock}
        ${ventoPadRock}
        `:plainRock}
      }
      // Dead grass and weed stalks stand through thin snow on steep banks.
      #if SNOW_DETAIL > 0
      ${style?'':`
        vec2 clump=at*2.6;
        float clumpAA=fwidth(clump.x);
        float bank=smoothstep(.02,.08,slope)*(1.-crags)*smoothstep(2.2,6.5,border)*(1.-towLane);
        float patchy=bank*min(1.,bare*1.7)*smoothstep(.42,.58,macrograin.r*.55+detail.b*.45+.12*bare);
        if(patchy>.001&&clumpAA<.26){
          // Off the grid and in groups: one to a square stood in rows of dots.
          clump+=vec2(5.*macrograin.r+1.4*detail.b,4.*detail.r-2.*macrograin.r);
          patchy*=smoothstep(.40,.62,detail.r*.6+surface.b*.4);
          vec2 tuftId=floor(clump);
          float th=cellHash(tuftId);
          float tuft=step(1.-.5*patchy,fract(th*13.7))*(1.-smoothstep(.04,.14+.26*fract(th*5.1),length(fract(clump)-.5-(vec2(th,fract(th*7.3))-.5)*.6)+.4*(surface.r-.5)))*(1.-smoothstep(.06,.26,clumpAA));
          snow=mix(snow,vec3(.17,.14,.075)*(.45+1.2*surface.g),tuft*.8);
        }
      `}
        // Twigs shed by the firs lie on the snow near the forest, thick under
        // the trees, few on the groomed piste and half buried when it snows.
        float twigs=pineScatter(at,litter*(.04+.96*smoothstep(-3.5,1.5,border)+.4*towLane)*(1.-smoothstep(22.,34.,border))*(1.-.6*fall),groundAA);
        snow=mix(snow,vec3(.11,.092,.06),.85*twigs*(1.-pressed));
      #endif
      // Finish lithology changes the exposed rock before combining it
      // with the existing snow material and its independent ground cover.
      if(exposedRock){
        ${finishStoneRock}
        ${style?`
        vec3 scanFace=cross(bankDx,bankDy);
        vec3 scanNear=scanned(vCoord,bankDx,bankDy,scanFace,.14),scanFar=bedded(vCoord+17.,bankDx,bankDy,scanFace);
        // The photograph leads, in the mountain's own two tones; the drawn beds stay as its large shades.
        // From far off the near size would only read as rows of bricks: the wide one takes over.
        float scanReach=1.-smoothstep(.03,.12,max(length(bankDx),length(bankDy)));
        vec3 photo=mix(bedDark*.55,bedLight*1.12,smoothstep(.15,1.75,mix(scanFar.r,scanNear.r,scanReach)));
        rock=mix(rock*mix(1.,scanNear.r,.8*scanReach),photo,.62)*mix(1.,scanFar.r,.65);
        // Snow, not shadow, fills the wide cracks and what is not steep.
        rockMask*=1.-.8*(1.-smoothstep(.42,.88,scanFar.r+.35*(surface.g-.5)))*(1.-.75*smoothstep(.5,.9,slope));
        // Stone breaks out of snow with an edge, along its own cracks: it does not fade into it.
        rockMask=mix(rockMask,smoothstep(.27,.57,rockMask+.32*(mix(scanFar.r,scanNear.r,scanReach)-1.)),.85);
        scanBump=1.6*(vec3(0.,scanNear.z,0.)+(abs(scanFace.x)>abs(scanFace.z)?vec3(0.,0.,scanNear.y):vec3(scanNear.y,0.,0.)))*rockMask;
        ${rockApron?topApronRock:''}
        `:''}
      }
      ${style?windBankSurface:''}
      ${rockDetail?cliffBreaks:''}
      diffuseColor.rgb=mix(snow,rock,rockMask);
      ${mat.defines.NEAR_PEAKS?`
      float rootWell=0.;
      if(border>2.14&&towLane<.075&&rockMask<.721&&treeWellRect.z>0.){
        vec2 forestUV=(at-treeWellRect.xy)*treeWellRect.zw;
        if(all(greaterThan(forestUV,vec2(.006)))&&all(lessThan(forestUV,vec2(.994)))){
          rootWell=(texture2D(treeWellMap,forestUV).r-128./255.)*2.;
          vec2 wellMargin=min(forestUV,vec2(1.)-forestUV)/treeWellRect.zw;
          float atlasEdge=smoothstep(.8,4.2,min(wellMargin.x,wellMargin.y));
          rootWell*=atlasEdge*smoothstep(2.14,2.71,border)*(1.-smoothstep(.18,.65,rockMask));
          snow*=1.+min(0.,rootWell)*.40+max(0.,rootWell)*.15;
          diffuseColor.rgb=mix(snow,rock,rockMask);
        }
      }`:''}
      ${mat.defines.NEAR_PEAKS?bankPowderSurface:''}
      float fresnel=1.-clamp(dot(normalize(vViewPosition),normalize(vNormal)),0.,1.);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 wrinkle=mix(.4,1.,powder)*(hollows.rg-.50)*(.084+.47*fresh)+mix(.25,1.,powder)*(bumps.rg-.50)*(.099+.25*fresh);
      #if SNOW_DETAIL > 0
        wrinkle.x+=(cos(cordFreq)*grooves*.08*cordK+cos(bandPhase)*bands*.07)*rubbed;
      #else
        wrinkle.x+=cos(cordFreq)*grooves*.08*cordK;
      #endif
      wrinkle+=blow*.15*windMask*ribSlope;
      wrinkle+=crumbTilt*.5;
      wrinkle+=crags*.42*(surface.rg-.5);
      ${mat.defines.NEAR_PEAKS?'':'wrinkle*=1.-crags;'}
      ${mat.defines.NEAR_PEAKS?'if(sideBankWeight>0.)wrinkle-=crags*.42*(surface.rg-.5)*sideBankWeight;':''}
      wrinkle.x+=sign(vTrail.x)*windrow*.95*clamp(-3.*ridge,-1.,1.);
      wrinkle+=windrow*2.6*(surface.rg-.5);
      wrinkle.x+=carveTilt*.26*(1.-crags);
      #if SNOW_DETAIL > 0
        wrinkle=wrinkle*(1.-.58*pressed)+scuffs.rg*.9;
        // Thrown snow lies rough. Full detail reads the map four times more
        // for the slope of the little banks; standard shades them by brightness alone.
        wrinkle+=piled*(surface.rg-.5)*.5;
        #if SNOW_DETAIL > 1
          if(piled+airborne.a>.008)wrinkle+=clamp(driftGradient(at),-1.5,1.5)*.8;
        #endif
      #endif
      wrinkle*=(1.-.82*ice)*(1.+.5*wet);
      ${mat.defines.NEAR_PEAKS?`
      // Convert the screen derivatives back to the existing world X/d
      // chart. Geometry and the shadow caster are never displaced.
      vec2 powderX=dFdx(at),powderY=dFdy(at);
      vec2 powderRise=vec2(dFdx(bankRise),dFdy(bankRise));
      if(powderBank>.001){
        float det=powderX.x*powderY.y-powderX.y*powderY.x;
        if(abs(det)>.000004){
          vec2 grade=vec2(powderY.y*powderRise.x-powderX.y*powderRise.y,
            powderX.x*powderRise.y-powderY.x*powderRise.x)/det;
          wrinkle+=clamp(grade,vec2(-.24),vec2(.24))*.74;
        }
      }
      vec2 rootSlope=vec2(dFdx(rootWell),-dFdy(rootWell));
      if(border>2.14&&towLane<.075)wrinkle+=clamp(rootSlope,vec2(-.18),vec2(.18))*.47;
      `:''}
      normal=normalize(normal+mat3(viewMatrix)*vec3(-wrinkle.x,0.,-wrinkle.y));
      ${mat.defines.NEAR_PEAKS?'if(sideBankWeight>0.)normal=normalize(normal+mat3(viewMatrix)*bankBump);normal=normalize(normal+mat3(viewMatrix)*scanBump);':''}
    `).replace('#include <aomap_fragment>',`
      #include <aomap_fragment>
      // Below the sun line only skylight is left. The line is worked out
      // here for every fragment, so it lies across the piste as an edge.
      float sunny=sunEdge.x>-8000.?sunReach(vCoord):1.;
      // Only sunlight, never snow albedo, groomer marks or texture UVs.
      sunny*=cloudTransmission(vCoord.xz);
      // Floodlights drown the moon, and its shadow must not leave the snow under them looking dirty.
      vec3 moon=mix(vec3(1.),vec3(1.02,.74,.58),nightLights);
      #if NUM_DIR_LIGHTS > 1
        vec3 skyFill=saturate(dot(normal,directionalLights[1].direction))*directionalLights[1].color*BRDF_Lambert(diffuseColor.rgb);
        #if SNOW_DETAIL > 0
          // The plume stands between the sun and the snow behind it.
          reflectedLight.directDiffuse=skyFill+max(reflectedLight.directDiffuse-skyFill,0.)*moon*sunGain*sunny*mix(vec3(1.),vec3(1.6,1.72,1.48),sunEdge.w)*(vec3(1.)-vec3(.62,.5,.36)*airborne.g);
        #else
          reflectedLight.directDiffuse=skyFill+max(reflectedLight.directDiffuse-skyFill,0.)*moon*sunGain*sunny*mix(vec3(1.),vec3(1.6,1.72,1.48),sunEdge.w);
        #endif
      #endif
      #if NUM_DIR_LIGHTS > 1
        // In the shade the sky is still brighter toward the sun: that is what shows ribs, crumbs and tracks there.
        float lean=clamp(1.+1.6*dot(normal-nonPerturbedNormal,directionalLights[0].direction)*(1.-sunny),.76,1.24);
        reflectedLight.directDiffuse*=lean;reflectedLight.indirectDiffuse*=lean;
      #endif
      // An eye that has settled on sunlit snow sees less of the skylight in it.
      reflectedLight.indirectDiffuse*=1.-.45*sunEdge.w*sunny;
    `).replace('#include <opaque_fragment>',`
      // Crystal facets only flash where a direct light reaches the surface.
      // Single crystals: each small cell flashes only over a narrow range
      // of view angles, so the glitter runs ahead of the rider. Fresh cold
      // snow glitters most. Ice has its own mirror further down.
      #if SNOW_DETAIL > 0
        float glintDist=length(vViewPosition);
        if(glintDist<34.){
          float highlight=pow(smoothstep(.643,.973,surface.b),4.);
          vec3 toEye=normalize(cameraPosition-vCoord);
          vec2 cell=floor(at*22.);
          float seed=fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5);
          float facet=fract(seed*17.3+dot(toEye,vec3(9.7,13.1,7.3))*(1.5+seed*3.));
          float close=1.-smoothstep(9.,34.,glintDist);
          // Full detail: more crystals catch the light, and brighter.
          #if SNOW_DETAIL > 1
            const vec2 glint=vec2(.9,3.);
          #else
            const vec2 glint=vec2(.94,2.2);
          #endif
          float sparkle=step(glint.x,seed)*smoothstep(.9,1.,1.-abs(facet-.5)*2.)*close*(1.-crags)*(1.-ice)*(.5+highlight)*(.7+.6*fresh+.8*piled)*(1.-.85*wet);
          vec2 fleck=fract(at*22.)-.5;
          float grain=1.-smoothstep(.012,.21,dot(fleck,fleck));
          outgoingLight+=vec3(.84,.95,1.)*(grain*sparkle*glint.y*1.75)*reflectedLight.directDiffuse;
        }
      #endif
      #if NUM_DIR_LIGHTS > 0
        // Towards a low sun, lit snow at a grazing angle throws back a sheen.
        float forward=max(0.,dot(normalize(vViewPosition),-directionalLights[0].direction));
        outgoingLight+=reflectedLight.directDiffuse*pow(forward,5.)*pow(fresnel,3.)*.55*(1.-crags);
      #endif
      // Light that has travelled through the snowpack leaves hollows,
      // grooves and shade blue. Direct sun warms what it reaches.
      float day=(1.-crags)*(1.-nightLights);
      outgoingLight+=reflectedLight.indirectDiffuse*vec3(-.05,-.01,.06)*(smoothstep(.45,.15,hollows.b)+carveGroove)*day;
      outgoingLight+=(reflectedLight.indirectDiffuse*vec3(-.07,-.015,.09)*(1.+.3*sunEdge.w)+reflectedLight.directDiffuse*vec3(.025,.01,-.03))*day;
      outgoingLight+=vec3(.042,.053,.078)*pow(fresnel,2.)*(1.-crags);
      // A low sun is a weaker one: at full strength the lit snow lost its tracks and rolls to a flat cream.
      outgoingLight-=reflectedLight.directDiffuse*vec3(.31,.33,.29)*sunEdge.w;
      // Ice is the one snow surface that mirrors the sun and the sky.
      #if NUM_DIR_LIGHTS > 0
        float glaze=max(ice,wet*.3)*(1.-crags);
        if(glaze>.001){
          vec3 halfway=normalize(directionalLights[0].direction+normalize(vViewPosition));
          float shine=pow(max(dot(normal,halfway),0.),56.)+.16*pow(max(dot(normal,halfway),0.),7.);
          float polished=pow(max(dot(normal,halfway),0.),164.)*ice;
          outgoingLight+=glaze*(shine*.83+polished*.65)*vec3(.84,.94,1.)*reflectedLight.directDiffuse;
        }
      #endif
      // It gives back the sky there is: in the evening a dull shine, not a lamp.
      outgoingLight+=ice*(1.-crags)*reflectedLight.indirectDiffuse*vec3(.12,.18,.24)*pow(fresnel,3.);
      ${mat.defines.NEAR_PEAKS?bankPowderSparkles:''}
      // Shaded snow still reads as white: no more than a pale blue.
      float dyed=smoothstep(.22,.75,1.-outgoingLight.r/max(outgoingLight.b,.001))*day*(1.-.2*ice);
      outgoingLight=mix(outgoingLight,dot(outgoingLight,vec3(.3,.5,.2))*vec3(1.04,1.12,1.34),.55*dyed);
      if(nightLights>0.){
        float along=abs(fract((at.y+16.)/45.+.5)-.5)*45.;
        float across=abs(abs(vTrail.x)-vTrail.y*.41);
        float flood=exp(-.007*along*along-.008*across*across);
        outgoingLight+=nightLights*vec3(.453,.534,.609)*flood*(1.-smoothstep(11.,27.,abs(vTrail.x)))*value;
      }
      #if SNOW_DETAIL > 0
        // Under the plume itself the snow is shaded from the whole sky.
        outgoingLight*=vec3(1.)-vec3(.4,.31,.16)*airborne.r;
      #endif
      ${easeGlare}#include <opaque_fragment>
    `)
    if(mat.defines.NEAR_PEAKS){
      shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',
        '#include <shadowmap_pars_fragment>\n'+softBankShadow)
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',softBankLight)
    }
    const dryRim=style&&m.weather!==3&&forecastLook(c)!==1
    if(valleyShelf){
      const mixFog='gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );'
      const haze=dryRim?valleyShelfFog.replace(mixFog,ridgeBodyHaze('fogFactor=adjustedFog;')+mixFog):valleyShelfFog
      shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',
        T.ShaderChunk.fog_fragment.replace(mixFog,haze))
    }else if(dryRim){
      // Keep the engine's fog include intact on every ordinary field.
      // Only the extra mountains can reuse its FogExp2 result and blend
      // from the same unattenuated terrain color.
      shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
        #if defined(USE_FOG) && defined(FOG_EXP2)
          vec3 ridgeUnfogged=gl_FragColor.rgb;
        #endif
        #include <fog_fragment>
        ${ridgeBodyHaze('gl_FragColor.rgb=mix(ridgeUnfogged,fogColor,adjustedFog);')}
      `)
    }
  }
  return mat
}
// Filter the existing hardware shadow map on the bank receiver only.
// Four rotated bilinear taps are the same 16 depth compares as ordinary
// PCFSoft when the bank is fully blended; the feather overlaps both kernels.
// Props, the piste, casters, shadow bounds and the renderer stay unchanged.
const softBankShadow=`
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF_SOFT) && NUM_DIR_LIGHT_SHADOWS > 0
float bankBilinear(sampler2D map,vec2 pixel,vec2 size,float depth){
  vec2 unit=1./size, f=fract(pixel),uv=(floor(pixel)+.5)*unit;
  float a=texture2DCompare(map,uv,depth),b=texture2DCompare(map,uv+vec2(unit.x,0.),depth);
  float c=texture2DCompare(map,uv+vec2(0.,unit.y),depth),d=texture2DCompare(map,uv+unit,depth);
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
}
float bankReceiverShadow(sampler2D map,vec2 size,float intensity,float bias,float radius,vec4 coord,float paint){
  if(paint<.004)return getShadow(map,size,intensity,bias,radius,coord);
  vec3 pos=coord.xyz/coord.w;
  if(any(lessThan(pos.xy,vec2(.003)))||any(greaterThan(pos.xy,vec2(.997)))||pos.z+bias>1.)
    return getShadow(map,size,intensity,bias,radius,coord);
  vec2 pixel=pos.xy*size-.5;
  float reach=1.25+1.45*paint;
  vec2 a=vec2(.83,.46)*reach,b=vec2(-.46,.83)*reach;
  float depth=pos.z+bias;
  float toned=.25*(bankBilinear(map,pixel+a,size,depth)+bankBilinear(map,pixel-a,size,depth)
    +bankBilinear(map,pixel+b,size,depth)+bankBilinear(map,pixel-b,size,depth));
  float shadow=mix(1.,toned,intensity);
  if(paint>.996)return shadow;
  return mix(getShadow(map,size,intensity,bias,radius,coord),shadow,paint);
}
#endif
`
const softBankLight=T.ShaderChunk.lights_fragment_begin.replace(
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;',
  `#if defined(SHADOWMAP_TYPE_PCF_SOFT)
    {
      float bankReceiver=bankFeather*smoothstep(.008,.072,slope)*(1.-smoothstep(59.,103.,length(vViewPosition)));
      directLight.color *= ( directLight.visible && receiveShadow ) ? bankReceiverShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ], bankReceiver ) : 1.0;
    }
  #else
    directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
  #endif`)
// Read the mineral structure from the terrain samples already in hand.
// A periodic height mask bared and buried the whole wall at once, giving
// cheap tiers alternating black and white bands. Let snow settle by slope
// instead: light dust on quiet shelves, relatively continuous steep rock.
// On a phone: the photographed cliff alone. Whatever is looked up by place on the map is drawn out into streaks down a wall.
const plainRock=`
        vec3 wall=cross(wallDx,wallDy);
        float pixel=max(length(wallDx),length(wallDy)),reach=1.-smoothstep(.03,.12,pixel);
        float wide=bedded(vCoord+17.,wallDx,wallDy,wall).r,fine=reach>0.?mix(1.,scanned(vCoord,wallDx,wallDy,wall,.14).r,reach):1.;
        // The valley's walls face across it: read along them and up, in flat beds. One read, no blend.
        vec3 hold=texture2D(snowNoise,vec2(vCoord.z+.4*vCoord.x,vCoord.y)*vec2(.020,.062)).rgb;
        rockMask=smoothstep(.2,.4,slope+.5*(hold.r-.5)+.3*(hold.b-.5)+.26*(wide-1.)+.22*(fine-1.))*smoothstep(2.3,8.,border)*(1.-towLane);
        rock=mix(bedDark*.55,bedLight*1.12,smoothstep(.15,1.75,mix(wide,fine,.9*reach)+.9*(hold.g-.5)))*mix(1.,wide,.45)*mix(1.,fine,.6);
        crags=rockMask;
`
const finishStoneRock=`
        float arrival=at.y-finishBed.x;
        float zone=smoothstep(-245.,-175.,arrival)*(1.-smoothstep(93.,178.,arrival));
        float loading=at.y-finishBed.w;
        if(finishBed.w>0.)zone=max(zone,smoothstep(-193.,-123.,loading)
          *(1.-smoothstep(118.,187.,loading)));
        // Stay beyond the widest 12 m free-roam band. Leave flat run-out
        // snow, the tow, the line and every feature transform as they were.
        float finishCut=zone*smoothstep(16.,30.,border)*smoothstep(.215,.47,slope)*(1.-towLane);
        if(finishCut>.002){
          vec3 fN=(vec4(normalize(vNormal),0.)*viewMatrix).xyz;
          float up=max(0.,fN.y);
          vec2 axis=abs(fN.x)>abs(fN.z)?vec2(-.22,.976):vec2(.978,.209);
          float across=dot(vCoord.xz,axis)+finishBed.z*2.13;
          float bedding=vCoord.y-dot(vCoord.xz,vec2(.045+.08*bedJoints.x,-.056-.07*bedJoints.y));
          vec2 chart=vec2(across,bedding);
          float facetPixel=max(length(dFdx(chart)),length(dFdy(chart)))*.153;
          vec4 fracture=finishStone(chart,facetPixel);
          float mineral=fracture.x+.27*(detail.r-.5)+.12*(surface.r-.5);
          float grit=smoothstep(.43,.71,surface.g+.20*(detail.b-.5));
          vec3 limestone=mix(bedDark*.89,bedLight*.93,smoothstep(.29,.77,mineral));
          limestone*=.77+.31*mineral+.17*fracture.z-.58*fracture.y-.13*grit;
          // Bring out gray calcite on exposed rock. Unlike the older
          // marbling, a split has an explicit dark side and a ledge.
          const vec3 calcite=vec3(.91,.966,1.02);
          limestone=mix(limestone,calcite*dot(limestone,vec3(.30,.55,.15)),.31);
          float sheltered=smoothstep(.37,.74,up)*(.76+.24*macrograin.g);
          float pocket=fracture.z*sheltered;
          float crust=smoothstep(.37,.72,hollows.g+.22*(detail.g-.5))*sheltered;
          float cover=crags*smoothstep(.17,.61,slope+.16*fracture.y
            -.24*(finishBed.y-.65))*(1.-.52*pocket-.43*crust);
          rockMask=mix(rockMask,cover,finishCut);
          rock=mix(rock,limestone,finishCut);
        }
`
// Near the actual upper pad only, replace the stretched vertical scan
// with short fracture planes. It shades the existing outside rock face,
// not the level platform, snow lane, lift geometry or recorded terrain.
const topApronRock=`
        vec2 apronDelta=at-rockApron.xy;
        float apronAlong=dot(apronDelta,rockApron.zw),apronCross=dot(apronDelta,vec2(rockApron.w,-rockApron.z));
        float apronSide=abs(apronCross),apronDepth=at.y-rockApron.y;
        float limit=mix(apronBounds.x,apronBounds.y,smoothstep(-7.,-5.,apronDepth));
        limit=mix(limit,apronBounds.z,smoothstep(10.,12.,apronDepth));
        limit=mix(limit,apronBounds.w,smoothstep(27.,29.,apronDepth));
        float apronZone=smoothstep(-18.,-6.,apronAlong)*(1.-smoothstep(29.,58.,apronAlong))
          *smoothstep(5.25,6.67,apronSide)*(1.-smoothstep(12.,18.,apronSide))
          *smoothstep(limit,limit+1.35,border)*step(vTrail.x,-.01)*(1.-towLane);
        if(apronZone>.001){
          vec3 faceN=(vec4(normalize(vNormal),0.)*viewMatrix).xyz;
          float up=max(.0,faceN.y);
          float bank=apronZone*smoothstep(.17,.47,max(slope,.76*(1.-up)))*smoothstep(.06,.44,crags);
          if(bank>.001){
            vec2 projected=vec2(.89*apronAlong+.23*apronCross,
              vCoord.y-.11*apronAlong+.095*apronCross);
            float pixel=max(length(bankDx),length(bankDy))*.159;
            vec4 blocks=finishStone(projected+vec2(13.2,.87),pixel);
            float grain=.47*surface.g+.33*detail.r+.20*macrograin.b;
            float tone=smoothstep(.18,.82,blocks.x+.28*(grain-.46));
            vec3 fractured=mix(bedDark*.76,bedLight*.93,tone);
            fractured*=.83+.25*tone+.17*blocks.z-.39*blocks.y;
            float snowShelf=smoothstep(.26,.69,up)*smoothstep(.33,.71,hollows.g+.25*blocks.z);
            float cover=crags*(.79+.19*tone)*(1.-.49*snowShelf);
            rock=mix(rock,fractured,bank);
            rockMask=mix(rockMask,cover,bank);
            scanBump*=1.-bank*.98;
            bankBump*=1.-bank*.73;
          }
        }
`
// M15: a double scale of loose chips fits inside quieter snow, rather than
// turning one constant-size grass tuft in each cell into a field of spots.
// The chart never sees camera/world-time and reuses the snow/rock reads.
const windBankPieces=`
vec3 bankChipRandom(vec2 id){
  vec3 h=fract(vec3(id.xyx)*vec3(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.xxy+h.yzz)*h.zyx);
}
vec4 bankChip(vec2 p,float pitch,float detailAA,float chance,float salt){
  vec2 grid=p/pitch,id=floor(grid);
  vec3 rnd=bankChipRandom(id+vec2(19.1+salt,13.7-salt));
  if(rnd.z>chance)return vec4(0.);
  vec2 delta=(fract(grid)-.5-.43*(rnd.xy-.5))*pitch;
  // A slipped fragment has straight sides, an oblique fracture and a
  // distinct lit crown. Randomize the cut and size, not only its tone.
  vec2 axis=normalize(vec2(.23+.70*rnd.y,1.95*(rnd.x-.5)));
  vec2 q=vec2(dot(delta,axis),dot(delta,vec2(-axis.y,axis.x)));
  q.y*=.87+.57*rnd.z;
  q.x+=q.y*(rnd.x-.52)*.38;
  float radius=pitch*(.066+.153*rnd.y*rnd.y);
  float poly=max(abs(q.x+.078*radius),abs(q.y)*(1.14+.13*rnd.x));
  // Two differently thrown joints snip opposing corners. The broad
  // crown, dark side and bevel aren't uniform straight-edged stamps.
  poly=max(poly,abs(.78*q.x+.92*q.y+.19*(rnd.y-.3)*radius));
  poly=max(poly,abs(.71*q.x-.94*q.y-.27*(rnd.x-.49)*radius)*(.89+.28*rnd.z));
  float aa=min(.081*pitch,max(.005,detailAA*.53));
  float core=1.-smoothstep(radius-aa,radius+aa,poly);
  float lip=1.-smoothstep(radius+.037*pitch,radius+.104*pitch+aa,poly);
  float crown=smoothstep(-aa*.73,aa*.82+.24*radius,q.y+.61*q.x+(rnd.x-.5)*radius);
  float bevel=smoothstep(.38,.88,poly/max(radius,.004));
  float sun=clamp(.14+.74*crown+.26*bevel-.36*bevel*crown,0.,1.);
  return vec4(core,max(0.,lip-core),sun,rnd.x);
}
`
const windBankSurface=`
      // Existing ground only. Keep the groomed surface, tow rut, finish
      // structures and the near seam untouched. Low rungs don't compile
      // any of this or the replacement litter/grass rule.
      float bankReach=smoothstep(.68,3.2,border)*(1.-smoothstep(43.,54.,border))*(1.-towLane);
      float rangeAA=length(fwidth(at));
      if(bankReach>.002){
        float rockNearby=smoothstep(.11,.64,rockMask);
        float steep=smoothstep(.087,.35,slope);
        float scoured=smoothstep(.46,.73,.65*macrograin.r+.35*hollows.b);
        // Nearby fragments favor wind-scoured spurs and aprons. A rough
        // sparse patch field leaves intervening open snow on purpose.
        vec2 zoneUV=at*.145+vec2(.58*(macrograin.g-.5),.39*(macrograin.b-.5));
        vec2 cell=floor(zoneUV),unit=fract(zoneUV)-.50;
        vec3 cluster=bankChipRandom(cell+vec2(91.73,8.14));
        vec2 leeOffset=.15*(cluster.xy-.50);
        float scatter=(1.-smoothstep(.19,.43,length(unit-leeOffset)))
          *smoothstep(.22,.72,cluster.z)*smoothstep(.16,.42,steep+.55*scoured+.32*rockNearby);
        float toe=4.*rockMask*(1.-rockMask);
        float needles=smoothstep(.44,.71,.49*surface.g+.34*detail.r+.17*macrograin.g);
        // The snowline is broken by exposed granular stone and buried
        // shelves, not a blur between one brown and one white paint.
        float seam=toe*smoothstep(.11,.44,slope)*(1.-.66*rockNearby);
        float rockGrain=.58*surface.r+.22*detail.g+.20*macrograin.b;
        vec3 oldBed=rock;
        vec3 calcite=mix(bedDark*.92,bedLight*.91,smoothstep(.21,.76,rockGrain));
        calcite*=.89+.29*rockGrain+.16*smoothstep(.42,.73,needles);
        rock=mix(oldBed,calcite,bankReach*seam*(.34+.38*needles));
        float crustLip=smoothstep(.41,.64,.48*hollows.g+.32*surface.b+.2*detail.b);
        rockMask*=1.-bankReach*seam*crustLip*(.21+.28*(1.-steep));
        // At 200 m keep the readable bank exposure and snow rim, not
        // subpixel dark dots or sparkle. LOD is the real projected size.
        float chipsFade=1.-smoothstep(.18,.53,rangeAA);
        if(scatter*chipsFade>.018&&rockMask<.88){
          float windClear=clamp(.33+.67*bare-.34*fall,.17,1.);
          float chipChance=scatter*windClear*(.38+.62*scoured);
          vec4 big=bankChip(at,1.43,rangeAA,chipChance*.68,4.1);
          vec4 small=bankChip(at,.79,rangeAA,chipChance*.96,32.8);
          float smallFade=1.-smoothstep(.085,.29,rangeAA);
          vec4 chip=big.x>.03?big:small*vec4(smallFade,smallFade,1.,1.);
          vec3 stone=mix(bedDark*.89,bedLight*.98,.28+.27*chip.w+.37*chip.z);
          stone*=.91+.32*rockGrain-.13*needles;
          float embed=(1.-chip.x)*.41+.07+.22*crustLip*chip.z;
          stone=mix(stone,snow,embed);
          float snowSpace=bankReach*chipsFade*(1.-rockMask);
          snow*=1.-chip.y*snowSpace*.17;
          snow=mix(snow,stone,.88*chip.x*snowSpace);
          // A few dry stems in the same lee as the stones. Their fine
          // tips disappear earlier than the stones rather than dotting
          // an entire far slope with brown circles.
          #if SNOW_DETAIL > 0
          if(rangeAA<.096&&chipChance>.08&&bare>.11){
            vec2 stemCell=floor(at/.92);
            vec3 rr=bankChipRandom(stemCell+vec2(48.2,72.7));
            if(rr.z<chipChance*.34){
              vec2 g=(fract(at/.92)-.24-.52*rr.xy)*.92;
              float reach=.065+.069*rr.y;
              float aa=max(.002,.42*rangeAA);
              float straw=max(needle(g,vec2(.0),vec2(-.052,reach),.0075,aa),
                needle(g,vec2(.004,-.008),vec2(.028,reach*.72),.006,aa));
              float tufts=straw*(1.-smoothstep(.035,.096,rangeAA))*bare*bankReach;
              vec3 dryStraw=vec3(.39,.298,.175)*(.70+.51*needles);
              snow=mix(snow,dryStraw,tufts*.83*(1.-rockMask));
              rock=mix(rock,dryStraw,tufts*.46*seam);
            }
          }
          #endif
        }
      }
`
// M22. Quiet, broken wind ribs over the existing off-piste snow and a
// local field of sheltered lee deposits. The old piste program is kept
// even where the ground has been groomed close to the new relief.
const bankPowderUniforms=`
uniform sampler2D bankPowderAtlas;
uniform vec4 bankPowderRect,bankPowderStyle;
`
const bankPowderSurface=`
  float powderBank=0.,bankRise=0.;
  float bankPixel=length(fwidth(at));
  if(bankPowderStyle.x>.5&&border>1.18&&towLane<.10&&rockMask<.78){
    float dry=(1.-.70*wet)*(1.-.66*ice);
    float fade=1.-smoothstep(.23,.72,bankPixel);
    powderBank=smoothstep(1.18,2.85,border)*(1.-smoothstep(21.,31.,border))
      *(1.-smoothstep(.32,.53,slope))*(1.-smoothstep(.10,.78,rockMask))
      *(1.-smoothstep(.005,.10,towLane))*fade*dry;
    if(powderBank>.001){
      vec2 air=normalize(blow+vec2(.00001,.00002));
      float u=dot(at,air),v=dot(at,vec2(-air.y,air.x));
      // Leeward shelter, flat pockets and old tracks interrupt the wind.
      // Use aperiodic phase and spacing with the existing snow samples;
      // no minimum exposure, hence plenty of unmarked clean powder.
      vec3 bankFace=(vec4(normalize(vNormal),0.)*viewMatrix).xyz;
      float windward=dot(normalize(vec2(bankFace.x,-bankFace.z)+vec2(.0001)),air);
      float scoured=.55*hollows.g+.30*macrograin.b+.15*detail.r+.17*crust;
      // Open mountain snow uses this name in its sheltered-meadow mask.
      float breakInRibs=smoothstep(.414,.735,scoured);
      float facing=smoothstep(-.74,.60,windward+.13*crust);
      float exposure=breakInRibs*facing*smoothstep(.22,.53,.71*hollows.r+.29*macrograin.g);
      float warp=3.46*(macrograin.r-.5)+2.61*(hollows.r-.5)+.72*(detail.g-.5);
      float driftPhase=2.41*u+.37*v+1.86*sin(.58*v+.11*u+warp)+warp*1.89;
      float riffle=.65*sin(driftPhase)+.35*sin(3.57*u-.51*v+.84*sin(v*.52)+1.37*warp);
      float drift=smoothstep(-.89,.71,riffle)*1.46-.71;
      float sastrugi=drift*exposure*bankPowderStyle.z;
      float lees=0.;
      if(bankPowderRect.z>0.&&bankPowderStyle.y>.001){
        vec2 uv=(at-bankPowderRect.xy)*bankPowderRect.zw;
        if(all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)))){
          vec2 margin=min(uv,vec2(1.)-uv)/bankPowderRect.zw;
          lees=texture2D(bankPowderAtlas,uv).r
            *smoothstep(.55,4.25,min(margin.x,margin.y))*bankPowderStyle.y;
        }
      }
      bankRise=(sastrugi*.044+lees*.180)*powderBank;
      // Small differences are enough to show wind crust. Keep the soft,
      // irregular lee pillows in the existing tree/rock deposit atlas.
      float hollow=clamp(-sastrugi,0.,1.);
      float ear=max(.0,sastrugi);
      snow*=1.+powderBank*(.035*ear+.055*lees-.056*hollow);
      snow.rg*=1.-powderBank*hollow*.029;
      diffuseColor.rgb=mix(snow,rock,rockMask);
    }
  }
`
const bankPowderSparkles=`
 #if NUM_DIR_LIGHTS > 0 && SNOW_DETAIL > 0
   // Isolate the actual shadow-tested direct sun from the broad sky fill.
   // Sparkles are locked to crystal sites, with a small view-angle response.
   if(powderBank>.001&&bankPowderStyle.w>.01&&bankPixel<.105&&nightLights<.5){
     vec3 sunOnSnow=reflectedLight.directDiffuse;
     #if NUM_DIR_LIGHTS > 1
       sunOnSnow=max(vec3(0.),sunOnSnow-skyFill);
     #endif
     if(dot(sunOnSnow,vec3(.26,.55,.19))>.029){
       vec2 grid=at*13.7;
       vec2 site=floor(grid);
       float a=cellHash(site+vec2(19.7,1.3));
       if(a>.935){
         float b=cellHash(site+vec2(-5.3,47.2));
         vec2 crystal=fract(grid)-vec2(.30+.39*a,.29+.40*b);
         float p=1.-smoothstep(.024,.18,dot(crystal,crystal));
         vec3 facet=normalize(normal+vec3((a-.97)*3.3,(b-.5)*.80,(fract(a*71.7)-.5)*.47));
         vec3 halfRay=normalize(directionalLights[0].direction+normalize(vViewPosition));
         float angle=pow(max(.0,dot(facet,halfRay)),8.);
         float size=1.-smoothstep(.032,.105,bankPixel);
         float dist=1.-smoothstep(9.5,32.,length(vViewPosition));
         float gleam=p*angle*size*dist*powderBank*bankPowderStyle.w*(1.-.78*wet);
         outgoingLight+=vec3(.91,.977,1.)*sunOnSnow*gleam*1.05;
       }
     }
   }
 #endif
`
// M12: a stopped-out silhouette can be the actual terrain behind the
// spruce: the outer ridge at high detail, the end of SnowField at low.
// A slant/haze mask reveals the real planes without flattening course fog
// elsewhere. Existing bed, snow, light, and grain are used; no new reads.
const valleyShelfFog=`
#ifdef FOG_EXP2
  float shelfEdge=34.,shelfFull=55.,shelfNear=145.,shelfDepth=245.;
  #if SNOW_DETAIL == 0
    // The Lite stream ends a chunk earlier. Its remaining distant
    // shoulder is lower and farther inboard than the premium ridge.
    // Ease towards it only beyond the view's well-separated far wing.
    float liteFoot=smoothstep(183.,264.,vFogDepth);
    shelfEdge=mix(shelfEdge,16.5,liteFoot);
    shelfFull=mix(shelfFull,37.,liteFoot);
    // A wide, high transverse flank (not the inboard wedge) can be
    // much farther sideways while appearing closer in view depth.
    float broadFlank=smoothstep(39.,54.,border);
    shelfNear=mix(shelfNear,131.,broadFlank);
    shelfDepth=mix(shelfDepth,192.,broadFlank);
  #endif
  if(vFogDepth>shelfNear&&border>shelfEdge&&towLane<.95){
    float distanceBand=smoothstep(shelfNear,shelfDepth,vFogDepth)*(1.-smoothstep(421.,525.,vFogDepth));
    float offPiste=smoothstep(shelfEdge,shelfFull,border)*(1.-towLane);
    vec3 worldN=(vec4(normalize(vNormal),0.)*viewMatrix).xyz;
    float upFace=abs(worldN.y);
    float surfaceView=abs(dot(normalize(vNormal),normalize(vViewPosition)));
    // Blend back towards the original air on grazing points and deep in
    // the valley. Broad facets still take more light than the gullies.
    float viewAcross=.38+.62*smoothstep(.075,.53,surfaceView);
    float grade=distanceBand*offPiste*viewAcross*valleyShelf.x;
    if(grade>.002){
      float mass=.63*hollows.g+.37*macrograin.b;
      float chute=(1.-smoothstep(.064,.213,abs(mass-.44+.28*(detail.g-.5))))
        *smoothstep(.21,.59,1.-upFace);
      float bank=smoothstep(.24,.77,mass-.21*(surface.g-.50));
      vec3 ledge=gl_FragColor.rgb*(.83+.26*bank-.18*chute);
      float snowRests=smoothstep(.36,.82,upFace)*smoothstep(.31,.63,.48*hollows.r+.52*macrograin.r);
      ledge=mix(ledge,gl_FragColor.rgb*vec3(1.04,1.047,1.056),snowRests*.59);
      // Snow-dusted canopies only on the sheltered bulk of the hillside.
      // Tiny irregular tree-shaped patches lean up with world height and
      // remain in the same spots as the camera or the weather moves.
      float below=1.-smoothstep(valleyShelf.y-22.,valleyShelf.y+30.,vCoord.y);
      float rooted=smoothstep(.38,.73,upFace)*below*litter*(1.-smoothstep(.38,.80,rockMask));
      if(rooted>.025){
        vec2 grove=vec2(dot(vCoord.xz,vec2(.177,.235)),vCoord.y*.287-.052*vCoord.z);
        grove+=vec2(valleyShelf.z,1.8)+(hollows.rg-.5)*vec2(1.6,.88);
        vec2 cell=floor(grove);
        float seed=cellHash(cell+vec2(29.,-11.));
        vec2 local=fract(grove)-vec2(.19+.60*fract(13.77*seed),.09+.26*fract(7.61*seed));
        float tall=.41+.38*fract(seed*19.03);
        float tip=clamp(local.y/tall,0.,1.);
        float needle=(.157-.109*tip)*(.86+.14*cos(tip*17.1));
        float crown=(1.-smoothstep(needle*.64,needle+.093,abs(local.x)))
          *smoothstep(-.06,.08,local.y)*(1.-smoothstep(tall-.10,tall+.040,local.y));
        float stand=smoothstep(.28,.67,.71*mass+.29*detail.b);
        float fir=(.87*crown+.11*(1.-tip))*rooted*stand*smoothstep(.27,.68,seed);
        vec3 timber=ledge*mix(vec3(.64,.73,.78),vec3(.89,.94,.97),tip*.64+.26*hollows.b);
        ledge=mix(ledge,timber,min(.79,fir));
      }
      gl_FragColor.rgb=mix(gl_FragColor.rgb,ledge,grade*.87);
      float softenedAir=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth*fogThin*.198);
      fogFactor=mix(fogFactor,softenedAir,grade*.86);
    }
  }
#endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
`
// Render-only shoulder air, beyond the original last snow column.
const ridgeBodyHaze=apply=>`
#if defined(USE_FOG) && defined(FOG_EXP2)
  if(border>58.5&&towLane<.950){
    float body=smoothstep(58.5,69.,border)*smoothstep(62.,135.,vFogDepth)*(1.-towLane);
    float distanceAlongRay=length(vFogView);
    float exposedFog=distanceAlongRay*fogDensity;
    float apparent=1.-exp(-exposedFog*exposedFog*(.55-.194*cirqueWeight));
    ${clearAir('apparent')}
    float adjustedFog=mix(fogFactor,apparent,(.75+.102*cirqueWeight)*body);
    ${apply}
  }
#endif
`
// M6: project the bank stone from the side. Both charts use world height
// and a common bedding plane; the horizontal compositing axis follows the
// slope, so neither a bank beside the piste nor its turning end smears.
const projectedBankSamples=`
void bankSideSamples(vec2 place,vec2 du,vec2 dv,out vec3 broad,out vec3 grain){
  const mat2 coarseUV=mat2(.127,-.037,.049,.159);
  const mat2 fineUV=mat2(.358,.057,-.091,.485);
  // The gradients are calculated before the rock exposure condition.
  // Use them even in the dominant-axis branches for stable mip filtering.
  broad=textureGrad(snowNoise,coarseUV*place,coarseUV*du,coarseUV*dv).rgb;
  grain=textureGrad(snowNoise,fineUV*place+vec2(.43,.19),fineUV*du,fineUV*dv).rgb;
}
`
const projectedBankRock=`
  if(border>4.25&&border<39.&&rockMask>.036&&towLane<.95){
    vec3 bankNormal=(vec4(normalize(vNormal),0.)*viewMatrix).xyz;
    float wall=1.-abs(bankNormal.y);
    float side=smoothstep(.202,.432,wall)
      *smoothstep(4.25,8.6,border)*(1.-smoothstep(25.,39.,border))*(1.-towLane)
      *smoothstep(.036,.38,rockMask);
    if(side>.002){
      vec2 dip=vec2(.051+.081*bedJoints.x,-.031-.077*bedJoints.y);
      vec3 plane=vec3(-dip.x,1.,-dip.y);
      float y=dot(vCoord,plane),dyx=dot(bankDx,plane),dyy=dot(bankDy,plane);
      float axis=abs(bankNormal.x)/(abs(bankNormal.x)+abs(bankNormal.z)+.0001);
      float alongX=smoothstep(.28,.72,axis);
      vec3 seamField=vec3(0.),chips=vec3(0.),a,b;
      if(alongX>0.){
        bankSideSamples(vec2(vCoord.z,y),vec2(bankDx.z,dyx),vec2(bankDy.z,dyy),a,b);
        seamField+=a*alongX;chips+=b*alongX;
      }
      if(alongX<1.){
        bankSideSamples(vec2(vCoord.x+17.3,y),vec2(bankDx.x,dyx),vec2(bankDy.x,dyy),a,b);
        seamField+=a*(1.-alongX);chips+=b*(1.-alongX);
      }
      // The strata break and shift with the side texture. Keep seams and
      // fine chips quiet where a viewing ray covers too much of the face.
      float pixel=max(length(bankDx),length(bankDy));
      float aa=clamp(.027+pixel*.072,.027,.119);
      float seam=seamField.r+.25*(chips.g-.5)+.13*(seamField.b-.5)-.438;
      float joint=(1.-smoothstep(.018,.076+aa,abs(seam)))
        *smoothstep(.26,.65,seamField.g)*(1.-smoothstep(1.0,3.0,pixel));
      float lip=(1.-smoothstep(.012,.110+aa,abs(seam-.108)))*smoothstep(.35,.65,chips.r);
      float strata=fract(y*(.365+.096*bedJoints.z)+.58*(seamField.g-.5)+.29*(chips.r-.5));
      float shelf=(1.-smoothstep(.024,.112+aa,abs(strata-.24)))
        *smoothstep(.33,.71,.71*seamField.b+.29*chips.g);
      float sheltered=smoothstep(.385,.67,.55*seamField.g+.45*chips.b);
      float dust=shelf*(.46+.54*sheltered)*(1.-smoothstep(.57,.92,wall)*.49);
      float broken=smoothstep(.27,.72,.44*seamField.b+.36*chips.r+.20*chips.g);
      vec3 mineral=mix(bedDark*.81,bedLight*.86,smoothstep(.26,.78,.62*seamField.g+.38*chips.r));
      mineral*=.77+.26*broken+.14*lip-.42*joint+.07*strata;
      // These ledges reveal the original snow already being drawn,
      // rather than painting a white decal or changing its lighting.
      float exposed=clamp(rockMask+.25*(broken-.47)+.105*joint-.63*dust-.09*sheltered,0.,.985);
      rockMask=mix(rockMask,exposed,side);
      rock=mix(rock,mineral,side);
      sideBankWeight=side*smoothstep(.09,.48,rockMask);
      vec3 across=normalize(vec3(bankNormal.z,0.,-bankNormal.x));
      vec3 upward=normalize(cross(bankNormal,across));
      bankBump=sideBankWeight*(across*(.245*(chips.r-.5)+.15*(lip-joint))
        +upward*(.215*(chips.g-.5)+.13*(shelf-.25)));
    }
  }
`
// Premium distant shoulders share the unmodified terrain mesh, light rig,
// and selected geology with the far ranges. This is only an albedo/relief
// pass on the existing rock and its snow borders, never a second draw.
const nearMassifUniforms=`
uniform vec3 peakSunRay;
uniform vec2 peakMassif;
uniform float peakLowSun;
${distantWinterNoise}
uniform vec4 hardWallFrame;
uniform float hardWallHeight;
uniform vec4 hardWallBounds;
// Orthogonal mineral charts share the same slanting bed plane but
// drainage runs almost vertically. No tiled cells or enclosed outlines.
vec4 cliffRockChart(vec2 chart,vec2 dx,vec2 dy,float atlasOffset){
  const mat2 massUV=mat2(.023,.006,-.004,.035);
  const mat2 splitUV=mat2(.119,-.009,-.019,.027);
  const mat2 grainUV=mat2(.38,.074,-.088,.52);
  vec2 seed=vec2(atlasOffset*.173,atlasOffset*.071);
  vec3 mass=textureGrad(snowNoise,massUV*chart+seed,massUV*dx,massUV*dy).rgb;
  vec2 splitAt=splitUV*chart+(mass.rg-.5)*vec2(.092,.074)+seed.yx;
  vec3 fault=textureGrad(snowNoise,splitAt,splitUV*dx,splitUV*dy).rgb;
  vec3 grain=textureGrad(snowNoise,grainUV*chart+seed.yx,grainUV*dx,grainUV*dy).rgb;
  // The width of individual beds varies by layer and their dip bends
  // broadly, without turning a crossing fissure into a patchwork outline.
  float pitch=.245+.12*bedJoints.w;
  float bed=chart.y*pitch+1.23*(mass.r-.5)+.33*(mass.g-.5)+.17*(fault.b-.5);
  float px=max(length(dx),length(dy));
  float bedAA=min(.152,.014+px*pitch*.47);
  float stratum=floor(bed),inside=fract(bed);
  float strata=winterHash(vec2(stratum+17.8,atlasOffset+5.7));
  float seamAt=.22+.39*strata;
  float across=inside-seamAt;
  float breakage=smoothstep(.29,.73,.58*mass.g+.30*fault.b+.12*grain.g);
  float stable=1.-smoothstep(.33,1.15,px);
  float bedding=(1.-smoothstep(.024+bedAA*.19,.088+bedAA,abs(across)))
    *breakage*(.53+.47*stable);
  // Light catches a ledge on one side only. Bed joints can stop at a
  // rib or feather into the next slab instead of tracing a whole cell.
  float edge=(1.-smoothstep(.029,.137+bedAA,abs(across-.121)))
    *smoothstep(.18,.68,.69*mass.b+.31*fault.g)*(.55+.45*stable);
  float seam=fault.r+.17*(mass.g-.5)-.48;
  float seamAA=min(.12,.013+max(length(splitUV*dx),length(splitUV*dy))*.53);
  float draw=smoothstep(.30,.67,.61*fault.g+.23*mass.b+.16*fault.b);
  float vertical=(1.-smoothstep(.017+seamAA*.22,.072+seamAA,abs(seam)))*draw;
  float open=max(.86*bedding,vertical*.91);
  // A wet mineral stain follows a longer, broader vertical line than
  // the open crack and stops on a drier shoulder. It is never wet snow.
  float track=(1.-smoothstep(.029,.143+seamAA,abs(seam-.026)))
    *smoothstep(.42,.75,.60*fault.b+.40*mass.g);
  float pore=.18*(grain.r-.50)*(1.-smoothstep(.16,.64,px));
  float mineral=clamp(.22+.38*mass.b+.21*mass.g+.18*(strata-.5)
    +.14*smoothstep(-.15,.27,across)+pore,0.,1.);
  return vec4(mineral,open,edge,track);
}
`
// On the outer skyline only, rock splits down the face rather than drawing
// one level stripe after another. The snow mix *input*, lighting, and all
// playable snow remain the original program. Not compiled on Medium/Eco.
const nearFaceRock=`
  if(border>26.){
    float k=smoothstep(26.,39.,border);
    float u=dot(vCoord.xz,vec2(.09+.23*bedJoints.x,.16+.27*bedJoints.y))*bedJoints.z
      +(.030+.081*bedJoints.w)*vCoord.y
      +.9*(macrograin.r-.5)+.19*(detail.b-.5);
    float cell=floor(u),course=vCoord.y*(.081+.12*bedJoints.w)+dot(vCoord.xz,vec2(.007,-.012));
    float strata=floor(course),seamT=smoothstep(.14,.86,fract(course));
    float joint=.17+.65*mix(cellHash(vec2(cell,strata)),cellHash(vec2(cell,strata+1.)),seamT);
    float delta=fract(u)-joint,dd=abs(delta),aa=min(.10,max(.013,fwidth(u)));
    float split=(1.-smoothstep(.009,.022+aa,dd))*smoothstep(.22,.59,macrograin.b*.72+detail.r*.28);
    float rim=(1.-smoothstep(.024,.088+aa,abs(delta-.074)))*.24;
    float lip=smoothstep(-.27,-.065,delta)*(1.-smoothstep(-.065,.02,delta));
    vec2 faceUV=vec2(dot(vCoord.xz,vec2(.067,.093))-.013*vCoord.y,
      vCoord.y*.018+.009*vCoord.z+.019*macrograin.g);
    vec3 relief=texture2D(snowNoise,faceUV*.22).rgb;
    float plane=.45*macrograin.g+.21*detail.b+.34*relief.g;
    float pocket=1.-smoothstep(.017,.075,abs(relief.r-.46+.19*(macrograin.b-.5)));
    vec3 stone=mix(bedDark*.78,bedLight,smoothstep(.29,.78,plane)*.79+.045)
      *(.59+.59*smoothstep(.25,.72,detail.g))*(1.-.65*split+rim)*(1.-.48*pocket);
    stone*=mix(vec3(1.),vec3(.45,.54,.66),lip*(.35+.65*smoothstep(.29,.64,relief.g)));
    // Gentle shelves and sheltered channels retain the game's snow;
    // a vertical face shows a connected rock mass, not snowy brickwork.
    vec3 faceUp=(vec4(normalize(vNormal),0.)*viewMatrix).xyz;
    float faceSlope=1.-abs(faceUp.y);
    // Alpenglow belongs to exposed mineral on the remote buttresses.
    // This does not grade, relight or shadow the original skiing snow.
    float sunlit=sunReach(vCoord)*smoothstep(.03,.50,dot(faceUp,peakSunRay));
    stone*=mix(vec3(1.),mix(vec3(.80,.92,1.07),vec3(1.23,1.06,.88),sunlit),peakLowSun*.79);
    float exposure=mix(slope,faceSlope,.68)+.17*(macrograin.r-.5)+.08*(relief.b-.5);
    float shelf=smoothstep(.18,.47,exposure);
    rockMask=mix(rockMask,min(crags,smoothstep(.14,.39,exposure))*mix(.34,.99,shelf)*(.92+.08*detail.g),k);
    rock=mix(rock,stone,k);
  }`
const nearMassifRock=`
  float massif=smoothstep(40.,51.,border);
  vec3 faceUp=(vec4(normalize(vNormal),0.)*viewMatrix).xyz;
  float upright=max(faceUp.y,0.);
  // The exposed cuts flanking the actual lower Tasman pad. Tall rock to
  // the outside can sit just higher than the deck and still flank its wall.
  // Neither the flatter pad, rope center, nor the ride corridor is shaded.
  float lowerCut=0.;
  if(hardWallFrame.w>0.&&border>4.25){
    vec2 delta=at-hardWallFrame.xy,along=hardWallFrame.zw;
    float u=-dot(delta,along),l=dot(delta,vec2(along.y,-along.x));
    float flange=abs(l),below=hardWallHeight-vCoord.y;
    float down=at.y-hardWallFrame.y;
    float safe=mix(hardWallBounds.x,hardWallBounds.y,smoothstep(-25.,-23.,down));
    safe=mix(safe,hardWallBounds.z,smoothstep(-9.,-7.,down));
    safe=mix(safe,hardWallBounds.w,smoothstep(7.,9.,down));
    float exposedFoot=smoothstep(.50,1.42,below)*(1.-smoothstep(10.8,20.,below));
    // The outer side is a natural bank. Keep its rock even just above the
    // pad level, only outside the actual platform and ski-access lane.
    float outerFace=(1.-smoothstep(4.3,8.5,-below))*smoothstep(5.75,8.6,-l)
      *smoothstep(11.,17.,border);
    lowerCut=smoothstep(-22.,-13.,u)*(1.-smoothstep(26.,37.,u))
      *smoothstep(3.57,6.27,flange)*(1.-smoothstep(13.8,22.,flange))
      *max(exposedFoot,outerFace)*smoothstep(.17,.46,mix(1.-upright,slope,.72))
      *smoothstep(safe,safe+.45,border)*(1.-towLane);
  }
  float hardWall=max(massif,lowerCut);
  if(hardWall>.001){
    // Side charts are selected by the actual face. The height tilt is
    // varied by geology, so blocks do not line up across a whole peak.
    vec3 dip=vec3(-.044-.12*bedJoints.x,1.,.03+.13*bedJoints.y);
    float y=dot(vCoord,dip);
    float dYx=dot(bankDx,dip),dYy=dot(bankDy,dip);
    float sides=abs(faceUp.x)/(abs(faceUp.x)+abs(faceUp.z)+.0001);
    float useEast=smoothstep(.35,.65,sides);
    float sunlit=sunReach(vCoord)*smoothstep(.03,.69,dot(faceUp,peakSunRay));
    float starlight=nightLights*.35;
    vec4 stone=vec4(0.);
    if(useEast<1.)stone+=(1.-useEast)*cliffRockChart(vec2(vCoord.x,y),
      vec2(bankDx.x,dYx),vec2(bankDy.x,dYy),.28);
    if(useEast>0.)stone+=useEast*cliffRockChart(vec2(vCoord.z,y),
      vec2(bankDx.z,dYx),vec2(bankDy.z,dYy),8.81);
    float sheer=1.-mix(upright,1.-slope,.34);
    float beds=smoothstep(.17,.85,stone.x);
    vec3 rockBed=mix(bedDark*.78,bedLight*.98,.25+.59*beds);
    // Keep the resort's own minerals and available light. A fracture
    // wall is in shadow, its downhill ledge picks up the local light.
    float stain=stone.w*smoothstep(.31,.72,sheer)*(1.-.59*stone.z);
    rockBed*=max(.38,.76+.37*beds+.26*stone.z-.56*stone.y-.29*stain);
    rockBed*=mix(vec3(1.),vec3(.84,.90,.94),stain*.64);
    vec3 cool=dot(rockBed,vec3(.31,.53,.16))*vec3(.82,.966,1.134);
    rockBed=mix(rockBed,cool,.13+starlight);
    rockBed*=mix(vec3(1.),mix(vec3(.79,.91,1.08),vec3(1.24,1.085,.88),sunlit),peakLowSun*.78);
    // Only real roofs and low-angle shelves can retain the existing snow.
    // Don't leave any full-width white stripe on an almost vertical face.
    float bareFace=smoothstep(.15,.61,sheer+.14*(beds-.49)+.115*stone.y
      -.41*(peakMassif.y-.65));
    float shelfSnow=stone.z*smoothstep(.36,.75,upright)*(.42+.58*detail.b);
    float hollowSnow=stone.y*smoothstep(.57,.87,upright)*.29;
    float target=bareFace*(1.-.78*shelfSnow-hollowSnow);
    // The old foot treatment survives, now as loose angular fragments
    // in low pockets rather than continuous painted bands.
    float flank=(border-56.840625)/peakMassif.x;
    float apron=max((1.-smoothstep(.19,.78,flank))*.87,smoothstep(1.28,2.29,flank))
      *(1.-smoothstep(.33,.68,sheer))*smoothstep(.047,.23,sheer+.13*macrograin.b)
      *smoothstep(.37,.78,.58*macrograin.b+.42*detail.r);
    float debrisFades=1.-smoothstep(.47,1.17,length(bankDx)+length(bankDy));
    float largerShards=smoothstep(.52,.75,.61*detail.r+.39*debrisFades*surface.g);
    float smallerShards=smoothstep(.48,.74,.64*surface.r+.23*surface.b+.13*detail.b)*debrisFades;
    float gravel=max(largerShards,.74*smallerShards);
    vec3 scree=mix(mix(rockBed*.81,bedDark*.84,.19),bedLight*.89,gravel);
    rockBed=mix(rockBed,scree,apron*(.28+.25*beds)*massif);
    // The cut-up distant ridges have a few linked bare ribs and white
    // gullies, not a uniform white painted dome. This starts well
    // beyond the original snow mesh and reuses its existing charts.
    float outerRib=smoothstep(60.,68.,border);
    float stoneRib=smoothstep(.29,.68,sheer+.18*(beds-.5))
      *smoothstep(.24,.72,.53*macrograin.b+.34*beds+.13*detail.r);
    float driftHollow=smoothstep(.23,.70,.62*stone.y+.38*hollows.g)
      *smoothstep(.33,.82,upright);
    float reliefMask=max(target,apron*(.12+.29*gravel));
    reliefMask=max(reliefMask,.78*outerRib*stoneRib*(1.-.76*driftHollow));
    if(cirqueWeight>.001){
      float fallLine=.81*cirquePoint.x+.42*cirquePoint.y+.87*(macrograin.g-.51);
      float gully=1.-smoothstep(1.09,4.61,abs(fallLine-.9));
      float shadedFace=smoothstep(.14,.69,sheer+.19*beds+.15*surface.g);
      float fold=smoothstep(-1.7,.35,fallLine)*(1.-smoothstep(2.2,4.3,fallLine));
      float lowerSnow=smoothstep(.29,.71,upright)*(.31+.69*gully);
      float brightSide=smoothstep(-2.1,.98,fallLine)*smoothstep(.23,.66,detail.r);
      rockBed*=mix(1.,.82+.21*brightSide-.27*fold-.19*stone.y,cirqueWeight);
      float exposed=max(.28*shadedFace,.84*shadedFace*(1.-.58*lowerSnow)+.18*fold);
      reliefMask=max(reliefMask,exposed*cirqueWeight);
    }
    rockMask=mix(rockMask,reliefMask*(1.-towLane),massif);
    // Reclaim exposed vertical stone just below the deck; the flatter
    // apron and protected piste remain in the existing snow material.
    float stationStone=max(rockMask,.94-.56*shelfSnow-.47*hollowSnow);
    rockMask=mix(rockMask,stationStone,lowerCut);
    rockBed*=1.-lowerCut*.19;
    rock=mix(rock,rockBed,hardWall);
  }`
const ventoPadRock=`
  if(upperRock.w>0.&&border>8.&&rockMask>.001){
    vec2 q=at-upperRock.xy;
    float al=dot(q,upperRock.zw),across=abs(dot(q,vec2(upperRock.w,-upperRock.z)));
    float pad=smoothstep(-25.,-13.,al)*(1.-smoothstep(13.,31.,al))
      *smoothstep(4.9,7.1,across)*(1.-smoothstep(16.,24.,across));
    if(pad>.001){
      float seam=vCoord.y*.50+.18*al-.065*across+.66*(detail.r-.5);
      vec3 vein=texture2D(snowNoise,vec2(across*.19+.025*al,vCoord.y*.073+al*.038)).rgb;
      float ledge=smoothstep(.25,.66,vein.r+.19*sin(seam));
      float fissure=(1.-smoothstep(.025,.12+bankAA,abs(vein.g-.49+.12*(surface.r-.5))))
        *smoothstep(.30,.67,vein.b);
      vec3 cut=mix(vec3(.122,.151,.185),vec3(.355,.373,.385),ledge)
        *(.75+.23*surface.g-.46*fissure);
      rock=mix(rock,cut,pad*.96);
    }
  }`

// New *outside* faces meet the last existing snow vertex (56.84 m past the
// piste). The original terrain, trees, colliders, and panorama stay in place.
// Length of rock groups, rise above the shoulder, spacing of ledges, dip.
const ridgeTypes={
  // Scale along the piste, relief, scale across the hillside, dip, silhouette.
  vento:[126,28,30,.22,'castle'],       // upright limestone towers on a common plinth
  arolla:[158,24,35,.60,'horn'],        // broad glacial shoulder below a solitary horn
  kestrel:[170,22,34,.96,'cuesta'],     // tilted, saw-ended limestone ramparts
  asahi:[114,14,33,.24,'dome'],         // snow-mantled volcanic ribs
  lumiere:[124,32,23,.50,'needles'],    // tight, high granite blades
  boreal:[171,19,26,.90,'fjord'],       // steep, incised transverse walls
  tasman:[152,26,26,1.11,'arete'],      // a long diagonal knife edge
  cairn:[188,11,39,.12,'tors'],         // squat crags above a rounded plateau
  condor:[134,24,28,.58,'buttress'],    // ochre stepped ribs (Altiplano pilot)
  vambril:[143,26,27,.70,'cleft'],      // two offset shale slabs and a deep notch
  thimbrake:[167,16,29,.67,'crooked'],  // one leaning tor above the low wooded saddle
  ildervale:[177,13,38,.41,'tors'],     // restrained crags leave the lone horn visible
  sereclast:[161,39,30,.34,'sails'],    // slotted sandstone towers above the outer scree
  purliven:[194,17,44,.26,'table'],     // wide caprock and a broken secondary ledge
  isvel:[136,26,29,.83,'seracs'],       // glacial ice prisms in stepped tiers
  karnvoss:[171,23,38,.49,'lava']       // bent ribs taper into cooled talus
}
const hashR=n=>{const f=Math.sin(n*127.1+311.7)*43758.5453;return f-Math.floor(f)}
function ridgeWave(x,seed){
  const i=Math.floor(x),a=x-i
  return mix(hashR(i+seed),hashR(i+1+seed),a*a*(3-2*a))
}
// Screen-space landmarks are not decals: a skewed spur has a front wall,
// a chipped crown, a deep cleft and an actual backslope when viewed uphill.
function ridgeForm(c,side,d,dist){
  const [spacing,rise,width,dip,shape]=ridgeTypes[c.m.id],seed=c.m.seed+side*117
  const n=(w,k)=>ridgeWave((d+.3*dist)/w,seed+k)
  const noise2=(w,k)=>{
    const y=dist/w,j=Math.floor(y),f=y-j
    return mix(ridgeWave(d/w,seed+k+j*79),ridgeWave(d/w,seed+k+(j+1)*79),f*f*(3-2*f))
  }
  // Interlocking buttresses have a breadth as well as a height: the
  // front wall, the oblique end wall and the chipped roof meet at a corner.
  const phase=185+(side>0?spacing*.47:0),cell=Math.floor((d-phase)/spacing+.5)
  const z=d-phase-cell*spacing
  const hash=i=>hashR(seed+cell*23+i)
  const rock=(cz,cr,wz,wr,h,lean)=>{
    const v=(dist-cr)/wr,u=(z-cz-(dist-cr)*lean)/wz
    const chipped=.36*(noise2(7,74)-.5)+.17*(noise2(3.7,106)-.5)
    const q=Math.max(Math.abs(u),Math.abs(v),.69*Math.abs(u+v),.63*Math.abs(u-v))+chipped
    const crown=1-smooth(.53,.97,q),foot=1-smooth(.35,1.88,q)
    const roof=1-.18*u+.10*v-.12*Math.abs(u+.45*v)+.09*(n(5.2,47)-.5)
    return h*(.39*foot+.61*crown*roof)
  }
  const t=dist/width
  const low=(7+4*n(46,5))*smooth(0,.44,t)*(1-.86*smooth(1.12,3.1,t))
  // One larger tilted tooth with two flanking shoulders, not cones on a
  // grid. A proper couloir splits neighboring faces to the talus below.
  const one=rock(-6+11*hash(6),width*(.68+.27*hash(3)),11+9*hash(2),width*(.36+.21*hash(15)),rise*(.88+.28*hash(17)),dip*.55)
  const two=rock(spacing*(.17+.10*hash(8)),width*(1.27+.23*hash(10)),14+8*hash(7),width*.65,rise*(.60+.29*hash(9)),-dip*.60)
  const spur=rock(-spacing*(.19+.11*hash(19)),width*(1.12+.22*hash(0)),13+10*hash(33),width*.55,rise*(.47+.27*hash(55)),dip*.85)
  const tooth=rock(-spacing*(.09+.023*hash(23)),width*(.98+.18*hash(17)),6.0+4*hash(50),width*.31,
    rise*(.76+.23*hash(12)),-dip*.47)
  // One connected broken crest: folded noise meets in sharp edges with gullies between them,
  // where separate towers stood on the hill like beehives.
  const fold=(w,k,skew)=>{
    const a=(d+skew*dist)/w,b=(dist-.4*skew*d)/w,j=Math.floor(b),f=b-j
    return 1-Math.abs(2*mix(ridgeWave(a,seed+k+j*79),ridgeWave(a,seed+k+(j+1)*79),f*f*(3-2*f))-1)
  }
  const crest=()=>{
    const big=fold(43,611,.45),mid=fold(19,733,-.7),fine=fold(9,857,.3)
    return rise*1.12*smooth(.1,1.05,t)*(1-smooth(1.3,2.9,t))*(.24+.58*big*big+.34*mid*big+.15*fine)
  }
  let rim=Math.max(one,two,spur,tooth)
  // Keep the existing resort's distant landmark visible. These are the
  // *side* ranges: a castle has neighbors, a tor has empty space around
  // it, and a tilted cuesta holds its crest over a much longer distance.
  switch(shape){
    case 'castle':case 'cleft':case 'seracs':
      rim=crest();break
    case 'horn':
      rim=Math.max(.43*two,.52*spur,rock(-3,width*.93,14+7*hash(2),width*.74,rise*1.07,.51))*(1-.13*Math.min(1,Math.abs(z/32)));break
    case 'cuesta':
      rim=Math.max(.43*spur,rock(-3,width*.88,spacing*.34,width*.38,rise*(.90+.10*hash(4)),1.25))*(.91-.20*Math.max(-1,Math.min(1,z/52)));break
    case 'dome':
      rim=.41*rim+.59*rise*Math.exp(-((z-width*.22)**2/(width*width*1.2)+(t-1.03)**2/.65));break
    case 'needles':
      rim=Math.max(tooth,rock(5,width*.96,6+4*hash(7),width*.25,rise*1.07,.46),
        rock(20,width*1.38,4+3*hash(1),width*.29,rise*.83,-.23),.34*spur);break
    case 'fjord':
      rim=Math.max(rock(1,width*.76,spacing*.33,width*.46,rise,.33),.44*two)
        *(1-.61*(1-smooth(.025,.19,Math.abs(z/spacing+.04))));break
    case 'arete':
      rim=Math.max(.47*spur,rock(0,width*.98,spacing*.29,width*.24,rise,1.85),.54*two);break
    case 'tors':
      rim=Math.max(.32*one,rock(6,width*1.11,14+9*hash(1),width*.39,rise*.74,.08),.36*spur);break
    case 'crooked':
      rim=Math.max(.29*one,.28*two,rock(4,width*.99,6+3*hash(2),width*.33,rise*1.04,-1.22));break
    case 'lava':
      rim=Math.max(rock(-9,width*.96,spacing*.23,width*.35,rise,.76),
        rock(20,width*1.26,spacing*.29,width*.34,rise*.74,1.44),.32*spur)
        *(.88+.12*n(53,29));break
    case 'sails':
      rim=Math.max(rock(-15,width*.88,7+4*hash(5),width*.27,rise*(.87+.18*hash(11)),-.34),
        rock(7,width*1.18,8+4*hash(28),width*.33,rise*(1.05+.17*hash(4)),.49),
        rock(23,width*1.48,6+3*hash(9),width*.31,rise*.74,-.61),.39*two,.35*spur);break
    case 'table':
      rim=Math.max(rock(0,width*.94,spacing*.31,width*.68,rise,.13),.72*two)
        *(.95+.08*n(57,19));break
  }
  const m=smooth(0,.34,t)*(1-smooth(1.8,3.1,t))
  const line=(z+dist*(.25+.27*hash(41))+4*(noise2(18,63)-.5))/(10.5+6*hash(72))
  const col=Math.floor(line),joint=.18+.63*hashR(seed+col*7+21)
  const fault=1-smooth(.025,.25,Math.abs((line-col)-joint))
  const ribs=(noise2(8.7,17)-.45)*6.4+(noise2(4.3,32)-.5)*3.6
  return low+(rim*(1.-.35*fault)+ribs-4.5*fault)*m-Math.max(0,t-1.65)*5.

}
// M21: cut into the render-only old crowns, not into playable terrain.
function ridgeIncisions(c,side,d,dist,form){
  const [spacing,rise,width,dip,shape]=ridgeTypes[c.m.id],t=dist/width
  if(t<.29||t>2.61)return 0
  const seed=c.m.seed+side*117
  const slant=.18+dip*.24
  const trench=(along,key)=>{
    const block=Math.floor(along),part=along-block
    const h=hashR(seed+block*33+key)
    const seam=.24+.50*h
    // Irregular widths and a slanting downhill slab on one side.
    const a=(part-seam)*(part<seam?1.07:.72+.33*h)
    return Math.max(0,1-Math.abs(a)/(.157+.097*h))
  }
  const offset=2.7*(ridgeWave((d+.29*dist)/21,seed+519)-.5)
  const buttress=trench((d+slant*dist+offset)/(17+.71*rise),212)
  const couloir=trench((dist+(.16+dip*.26)*d-offset)/(10+.22*width),383)
  const breakoff=trench((d-.36*dist)/(9.8+.19*rise),447)
  const height=smooth(2.5,Math.max(7.5,rise*.76),form)
  const shelf=smooth(.29,.77,t)*(1-smooth(1.71,2.61,t))
  const fracture=Math.max(.9*buttress,.76*couloir)+.24*breakoff*buttress
  const depth=rise*(.48+(shape==='dome'?.10:.0))*fracture
  const allCuts=Math.min(Math.max(0,form)*.61,depth)*(.23+.77*height)*shelf
  if(c.m.id!=='vento'||c.route!==0||side>0||d<532||d>569)return allCuts
  // One asymmetric notch in the actual lower crown seen at 300 m,
  // beyond the chair corridor. It is a world cut, not a camera mask.
  const slot=1-smooth(1.2,6.2,Math.abs(d-551.7+.34*(dist-26.)))
  const shoulderCut=slot*smooth(.53,.78,t)*(1-smooth(1.085,1.39,t))
  return Math.max(allCuts,Math.min(Math.max(0,form)*.71,rise*.36)*shoulderCut)
}
// Keep ridgelines outside the operating corridors, even on a switchback
// where the run curls towards the other side of a chairlift span.
function cableMargins(c){
  const chair=liftPlan(c),g=c.lift,lines=[[-69,87,51,-7,9]]
  if(g)lines.push([g.T.x,g.T.d,g.M.x,g.M.d,15])
  if(chair?.nodes)for(let i=1;i<chair.nodes.length;i++){
    const a=chair.nodes[i-1],b=chair.nodes[i]
    lines.push([a.x,a.d,b.x,b.d,12])
  }
  const tow=dragLine(c)
  return (x,d)=>{
    let k=1
    for(const [x0,z0,x1,z1,r] of lines){
      if(d<Math.min(z0,z1)-r-9||d>Math.max(z0,z1)+r+9)continue
      const dx=x1-x0,dz=z1-z0,t=clamp(((x-x0)*dx+(d-z0)*dz)/(dx*dx+dz*dz||1))
      k=Math.min(k,smooth(r,r+8,Math.hypot(x-x0-t*dx,d-z0-t*dz)))
    }
    if(tow&&d>tow.d0-15&&d<tow.d1+15)k=Math.min(k,smooth(12,21,Math.abs(x-tow.at(d))))
    return k
  }
}
function buildRidge(section,c,safe){
  const original=section.g.children[0].geometry,attrs=original.attributes
  const rows=chunkRows(c),cols=attrs.position.count/(rows+1)
  const pos=[],uv=[],cond=[],idx=[],ok=[],join=[],cuts=[]
  const steps=[.075,.16,.25,.35,.47,.59,.72,.85,.99,1.14,1.31,1.49,1.7,1.96,2.30,2.70,3.10]
  const stride=Math.max(1,Math.round(rows/48))
  for(const side of [-1,1]){
    const edge=Array.from({length:rows+1},(_,j)=>j*cols+(side<0?0:cols-1))
    const p=attrs.position,st=attrs.uv,v=attrs.cond,n=attrs.normal,shoulder=new Map()
    const outer=axis.at(-1) // same double-precision rim width at every chunk seam
    const riseAt=d=>{
      const center=c.center(d),w=c.half(d),floor=c.middle(d)
      return c.heightAt(center+side*(w+outer),d,center,floor,w)-floor
    }
    const put=(j,dist)=>{
      const a=edge[j],d=-p.getZ(a),x=p.getX(a)+side*dist,here=p.getY(a)
      const margin=safe(x,d),i=pos.length/3,fade=smooth(-28,22,d)*(1-smooth(c.length+110,c.length+290,d))
      // Two sides taper down at their outer foot; the seam over a carved
      // lift pad is kept empty rather than bridged with decorative rock.
      let y=here,cut=0
      if(dist>0){
        if(!shoulder.has(j))shoulder.set(j,c.middle(d)+(riseAt(d-38)+2*riseAt(d-19)+2*riseAt(d)+2*riseAt(d+19)+riseAt(d+38))/8)
        const t=dist/ridgeTypes[c.m.id][2]
        // The old short ice-edge spike only anchors the foot. Do not
        // extrude that same triangular outline across the entire new range.
        const form=ridgeForm(c,side,d,dist)
        y+=((shoulder.get(j)-here)*smooth(0,1.15,t)+form)*fade*margin
        cut=ridgeIncisions(c,side,d,dist,form)*fade*margin
      }
      if(cut>.0001)cuts.push([i,cut])
      pos.push(x,y,-d);uv.push(st.getX(a)+side*dist,st.getY(a))
      cond.push(v.getX(a),v.getY(a),v.getZ(a),v.getW(a))
      ok.push(margin>.001)
      if(!dist)join.push([i,n.getX(a),n.getY(a),n.getZ(a)])
      return i
    }
    const tri=(a,b,d)=>{if(ok[a]&&ok[b]&&ok[d]){if(side>0)idx.push(a,b,d);else idx.push(a,d,b)}}
    const J=[];for(let j=0;j<rows;j+=stride)J.push(j);J.push(rows)
    let previous=edge.map((_,j)=>put(j,0))
    steps.forEach((s,k)=>{
      const line=J.map(j=>put(j,s*ridgeTypes[c.m.id][2]))
      for(let i=0;i<J.length-1;i++){
        if(k===0){
          for(let j=J[i];j<J[i+1];j++)tri(previous[j],line[i],previous[j+1])
          tri(previous[J[i+1]],line[i],line[i+1])
        }else{
          tri(previous[i],line[i],previous[i+1]);tri(previous[i+1],line[i],line[i+1])
        }
      }
      previous=line
    })
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('cond',new T.Float32BufferAttribute(cond,4));g.setIndex(idx)
  // Use identical stock camera culling. No new draw as the rider turns,
  // and no new points outside the same cull volume. The unchanged seam
  // normals keep the first strip welded to the gameplay snow.
  g.computeBoundingSphere()
  const {center,radius}=g.boundingSphere,p=g.attributes.position
  for(const [i,cut] of cuts){
    const room=radius*radius-(p.getX(i)-center.x)**2-(p.getZ(i)-center.z)**2
    const bottom=center.y-Math.sqrt(Math.max(0,room))
    p.setY(i,Math.min(p.getY(i),Math.max(bottom+.001,p.getY(i)-cut)))
  }
  g.computeVertexNormals()
  for(const [i,nx,ny,nz] of join)g.attributes.normal.setXYZ(i,nx,ny,nz)
  if(dryScreen())addShelves(g,c,safe,rows)
  return g
}

// Off the piste the columns are metres apart. Where the tow track (trails.js
// towTrack) and the gondola's pads and tower feet (gondola.js) are laid into
// the snow, extra columns follow them so the snow is drawn as it is ridden and built on.
export function seams(course){
  const tow=course.tow,out=course.lift?padSeams(course.lift):[]
  // The tow lane is level from 2.6 m (6 m at the huts) outside the sheave line to 1.5 m inside it, then eases into the bank.
  // The beds of an ordinary run's two chairlift stations, and the cuttings up from them (lift-plan.js bedded()).
  for(const e of course.open||course.chair?[]:liftPlan(course).ends){
    const {wheel:p}=e,s=liftPlan(course).side
    out.push({from:Math.min(p.d-e.dir*(e.back+5),p.d+e.dir*40),to:Math.max(p.d-e.dir*(e.back+5),p.d+e.dir*40),x:d=>lineX(e,d),ks:[-4.5,-3.5,-2.5,-1.5,-.5,.5,1.5,2.5,3.5,5.4,6.5,7.5,9,10,...e.dir<0?[11.5,13,14,16,18,20,22,24,26]:[]].map(u=>s*u)})
  }
  if(tow)out.push({from:tow.d0-21,to:tow.d1+23,x:d=>tow.at(d)+towSheave,ks:[-11,-9.5,-8,-6.5,-5,-4,-3,-2,-1,0,1,2,3,4.1]})
  return out
}
// A chunk's rows all have the same columns: a seam's are added to every row
// of a chunk it crosses, and outside its own rows (`from`..`to`) they rest
// on the straight line between the columns either side, so the next chunk
// meets the row without a gap.
export function snowRow(course,d,near,c=course.center(d),w=course.half(d),floor=course.middle(d)){
  const sides=course.moguls?44:22
  const row=[]
  const add=o=>row.push([o,course.heightAt(c+o,d,c,floor,w)])
  // The last strip is 16 m wide: a rib that runs out over it would end in a perfect pyramid. Only the lie of the land goes that far.
  const rim=o=>{
    let y=2*course.heightAt(c+o,d,c,floor,w)
    for(const e of [-26,-13,13,26]){const q=d+e,f=course.middle(q),m=course.center(q),v=course.half(q);y+=(course.heightAt(m+o+Math.sign(o)*(v-w),q,m,f,v)-f+floor)*(e%26?1.5:.75)}
    row.push([o,y/6.5])
  }
  rim(leftAxis[0]-w)
  for(const k of leftAxis.slice(1))add(k-w)
  for(let i=0;i<=2*sides;i++)add(w*(i/sides-1))
  for(const k of rightAxis.slice(0,-1))add(k+w)
  rim(rightAxis.at(-1)+w)
  if(!near.length)return row
  const lo=row[0][0],hi=row.at(-1)[0],by=(a,b)=>a[0]-b[0],on=[],off=[]
  for(const s of near){
    const x=s.x(d)-c,live=d>=s.from&&d<=s.to
    for(const k of s.ks){const o=clamp(x+k,lo,hi);if(live)on.push([o,course.heightAt(c+o,d,c,floor,w)]);else off.push([o])}
  }
  const line=row.concat(on).sort(by)
  // The resting ones on the line as drawn, laid ones included.
  for(const p of off){let i=1;while(i<line.length-1&&line[i][0]<p[0])i++;const [a,ya]=line[i-1],[b,yb]=line[i];p[1]=b>a?ya+(yb-ya)*(p[0]-a)/(b-a):ya}
  return line.concat(off).sort(by)
}
const axis=[]
for(let i=1;i<9;i++)axis.push(-2.8*Math.pow(1.5,8-i)-9)
for(let j=-10;j<=10;j+=1)axis.push(j)
for(let i=1;i<=8;i++)axis.push(9+2.8*Math.pow(1.5,i-1))
const leftAxis=axis.filter(k=>k<0),rightAxis=axis.filter(k=>k>0)
// Rows with the same shape have exactly the same triangle order. Share only
// immutable CPU bytes; each BufferGeometry still owns its GPU attribute.
const gridShapes=new Map()
function gridIndex(rows,cols){
  const key=rows+':'+cols
  if(gridShapes.has(key))return gridShapes.get(key)
  const Index=(rows+1)*cols>=65536?Uint32Array:Uint16Array
  const indices=new Index(rows*(cols-1)*6)
  let n=0
  for(let j=1;j<=rows;j++)for(let i=1;i<cols;i++){
    const k=j*cols+i
    indices[n++]=k-cols-1;indices[n++]=k-cols;indices[n++]=k-1
    indices[n++]=k-cols;indices[n++]=k;indices[n++]=k-1
  }
  if(gridShapes.size>=6)gridShapes.delete(gridShapes.keys().next().value)
  gridShapes.set(key,indices);return indices
}
export const chunkRows=course=>course.moguls?218:102
export const chunkSeams=(all,d0)=>all.filter(s=>s.to>=d0&&s.from<=d0+90)
function* snowChunk(parent,course,d0,material,all,interleave){
  const rows=chunkRows(course),near=chunkSeams(all,d0)
  const cols=leftAxis.length+rightAxis.length+(course.moguls?89:45)+near.reduce((n,s)=>n+s.ks.length,0)
  const count=(rows+1)*cols,pos=new Float32Array(3*count),uv=new Float32Array(2*count),cond=new Float32Array(4*count),snow0={}
  let p=0,t=0,a=0
  for(let j=0;j<=rows;j++){
    const d=d0+j*(90/rows),c=course.center(d),w=course.half(d)
    const row=snowRow(course,d,near,c,w)
    for(let i=0;i<cols;i++){
      const [offset,y]=row[i],x=c+offset
      pos[p++]=x;pos[p++]=y;pos[p++]=-d
      uv[t++]=offset;uv[t++]=w
      const s=course.surface(x,d,snow0,c,w,true)
      cond[a++]=s.ice;cond[a++]=s.soft;cond[a++]=s.crust;cond[a++]=s.wet||0
    }
    if(interleave && (j&15)===15)yield d
  }
  const g=new T.BufferGeometry()
  g.setIndex(new T.BufferAttribute(gridIndex(rows,cols),1))
  g.setAttribute('position',new T.BufferAttribute(pos,3))
  g.setAttribute('uv',new T.BufferAttribute(uv,2))
  g.setAttribute('cond',new T.BufferAttribute(cond,4))
  g.computeVertexNormals()
  const snow=put(parent,g,material)
  snow.castShadow=false
  return snow
}
// A cheap cropped relief look-up on the actual near slope. Sorted
// collision props are the rendered rock/tree positions already derived
// by Scenery; read them, never plan, move or modify a scene object.
const bankPowderStep=.235,bankPowderWidth=320,bankPowderDepth=280,bankPowderSnap=33
class BankPowder{
  constructor(){
    this.data=new Uint8Array(bankPowderWidth*bankPowderDepth)
    this.texture=new T.DataTexture(this.data,bankPowderWidth,bankPowderDepth,T.RedFormat)
    this.texture.minFilter=this.texture.magFilter=T.LinearFilter
    this.texture.generateMipmaps=false
    this.rect=new T.Vector4()
  }
  place(c,d){
    const all=c.solids
    const column=Math.floor(c.center(d)/(bankPowderStep*bankPowderSnap)),row=Math.floor(d/(bankPowderStep*bankPowderSnap))
    if(this.all===all&&row===this.row&&column===this.column)return false
    this.all=all;this.row=row;this.column=column
    const x=(column*bankPowderSnap-bankPowderWidth*.50)*bankPowderStep
    const start=(row*bankPowderSnap-bankPowderDepth*.35)*bankPowderStep
    const end=start+bankPowderDepth*bankPowderStep
    this.rect.set(x,start,1/(bankPowderWidth*bankPowderStep),1/(bankPowderDepth*bankPowderStep))
    this.data.fill(0)
    let lo=0,hi=all.length
    while(lo<hi){
      const j=(lo+hi)>>1
      if(all[j].d<start-8)lo=j+1
      else hi=j
    }
    const a=c.wind.dx,b=-c.wind.dz,h=Math.hypot(a,b)||1,u=a/h,v=b/h
    for(let i=lo;i<all.length&&all[i].d<end+8;i++){
      const o=all[i],rock=o.kind==='rock'
      if((!rock&&o.kind!=='tree')||o.h<.29||o.R<.25)continue
      const edge=c.border?c.border(o.x,o.d):Math.abs(o.x-c.center(o.d))-c.half(o.d)
      if(edge<1.5||edge>29.)continue
      const ca=Math.cos(o.a),sa=Math.sin(o.a)
      const front=o.rr+Math.abs(u*ca+v*sa)*o.ex+Math.abs(u*sa-v*ca)*o.ez
      const shoulder=o.rr+Math.abs(-v*ca+u*sa)*o.ex+Math.abs(-v*sa-u*ca)*o.ez
      const head=clamp(front*.56,.18,2.45),length=clamp(.96+1.15*front+(rock?.32:.089)*o.h,1.25,4.8)
      const widest=clamp(.53+.39*shoulder+(rock?.12:.037)*o.h,.48,1.74)
      const wing=clamp(.38+.12*o.h,.50,.97)*(rock?.94:.80)
      const span=head+length+widest,iw=bankPowderWidth,ih=bankPowderDepth,metre=bankPowderStep
      const x0=Math.max(0,Math.floor((o.x-span-x)/metre)),x1=Math.min(iw-1,Math.ceil((o.x+span-x)/metre))
      const z0=Math.max(0,Math.floor((o.d-span-start)/metre)),z1=Math.min(ih-1,Math.ceil((o.d+span-start)/metre))
      const lean=.28*Math.sin(o.x*.188+o.d*.531)
      for(let iz=z0;iz<=z1;iz++){
        const Z=start+(iz+.5)*metre-o.d
        for(let ix=x0;ix<=x1;ix++){
          const X=x+(ix+.5)*metre-o.x
          const t=(u*X+v*Z-head)/length
          if(t<=0||t>=1)continue
          const signed=-v*X+u*Z-lean*t
          const width=widest*(.74+.45*Math.sin(t*Math.PI))
          const flank=1-smooth(.11,.99,Math.abs(signed)/width)
          const crest=smooth(0,.20,t)*(1-smooth(.34,1,t))
          const depth=Math.round(255*wing*crest*flank)
          const cell=iz*iw+ix
          if(depth>this.data[cell])this.data[cell]=depth
        }
      }
    }
    this.texture.needsUpdate=true
    return true
  }
  dispose(){this.texture.dispose()}
}
export class SnowField{
  constructor(scene,course,assets,defer=false){
    this.root=group(scene)
    this.scene=scene;this.course=course;fieldsByScene.set(scene,this)
    // The plume's shade map (snow-shade.js). The spray paints it every frame
    // through `powderShade`, which is null at lite: nothing to paint, upload or read.
    this.light=[sunVector(course),course.grade]
    this.plume={powderRect:{value:noShade},powderShadow:{value:null}}
    this.material=snowMaterial(assets,course,this.plume)
    this.maps=[assets.noise,assets.sastrugi,assets.cutSnow]
    this.detail=1
    this.rearSections=[]
    this.rearFrustum=new T.Frustum()
    this.rearMatrix=new T.Matrix4()
    this.rearHook=(renderer,scene,camera)=>this.retainRearTerrain(camera)
    this.shade()
    this.filter()
    this.sections=[]
    if(!defer)for(const section of this.buildSections()){ /* finish synchronous construction */ }
  }
  *buildSections(interleave=false){
    const course=this.course,all=seams(course)
    for(let d=-28;d<(course.open?-28:course.length+290);d+=90){
      const g=group(this.root)
      yield* snowChunk(g,course,d,this.material,all,interleave)
      const q={g,d};this.sections.push(q)
      yield d
      // Now, not while riding: each takes a phone a frame or two.
      if(this.ridges){this.ensureRidge(q);yield d}
    }
  }
  setNearPeaks(enabled){
    enabled=!!(enabled&&ridgeTypes[this.course.m.id])
    if(enabled===!!this.nearPeaks)return
    this.nearPeaks=enabled
    if(enabled){
      this.material.defines.NEAR_PEAKS=1
      this.plume.treeWellMap={value:null}
      this.plume.treeWellRect={value:noShade}
      this.plume.bankPowderAtlas={value:null}
      this.plume.bankPowderRect={value:noShade}
      // No wind ripples on banks that turn towards a low sun: they show as steps there.
      this.plume.bankPowderStyle={value:new T.Vector4(1,1,this.course.look?0:1,sunShade(this.course).clear?1:0)}
    }else{
      delete this.material.defines.NEAR_PEAKS
      delete this.plume.treeWellMap
      delete this.plume.treeWellRect
      delete this.plume.bankPowderAtlas
      delete this.plume.bankPowderRect
      delete this.plume.bankPowderStyle
      this.bankPowder?.dispose()
      this.bankPowder=null
    }
    this.material.needsUpdate=true
    if(enabled){
      this.safeRidge??=cableMargins(this.course)
      // Share the existing per-camera render hook (also used by lift
      // culling); only the visual High/Ultra terrain uses this callback.
      const {scene}=this
      if(scene.isScene){
        if(!scene.userData.drawHooks){
          const set=scene.userData.drawHooks=new Set(),before=scene.onBeforeRender
          scene.onBeforeRender=function(...args){before.apply(this,args);for(const draw of set)draw(...args)}
        }
        scene.userData.drawHooks.add(this.rearHook)
      }
    }else{
      this.scene.userData.drawHooks?.delete(this.rearHook)
      this.resetRearTerrain()
    }
    for(const q of this.sections){
      if(enabled&&q.d<(this.lastD??0)+400&&q.d+90>(this.lastD??0)-16)this.ensureRidge(q)
      if(q.ridge)q.ridge.visible=enabled||!!this.ridges
    }
  }
  // The same ridges in the plain snow and rock, for a phone: a few thousand triangles, and nothing dearer to shade.
  setRidges(on){
    this.ridges=!!(on&&ridgeTypes[this.course.m.id])
    for(const q of this.sections){
      if(this.ridges&&q.g.visible)this.ensureRidge(q)
      if(q.ridge)q.ridge.visible=this.ridges||!!this.nearPeaks
    }
  }
  resetRearTerrain(){
    for(const q of this.rearSections)q.g.visible=this.sectionVisible(q,this.lastD??0)
    this.rearSections.length=0
  }
  sectionVisible(q,d){
    return q.d<d+(this.detail?400:284)&&q.d+90>d-16
  }
  retainRearTerrain(camera){
    this.resetRearTerrain()
    if(this.lastD==null||camera.matrixWorld.elements[10]>=.54)return
    const d=this.lastD,eyeD=-camera.matrixWorld.elements[14]
    // Looking sideways or back from a lift or after a turn can reveal
    // nearby terrain behind the rider's 16 m stream edge. Keep only
    // backward, camera-visible sections within the near field; do not
    // extend the downhill course visibility or alter its fog.
    const frustum=this.rearFrustum.setFromProjectionMatrix(
      this.rearMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const q of this.sections){
      if(q.g.visible||q.d+90<=eyeD-158||q.d+90>d-16)continue
      const snow=q.g.children[0]
      if(!frustum.intersectsObject(snow)&&(!q.ridge||!frustum.intersectsObject(q.ridge)))continue
      q.g.visible=true
      if(!q.ridge)this.ensureRidge(q)
      this.rearSections.push(q)
    }
  }
  ensureRidge(q){
    if(q.ridge){q.ridge.visible=true;return}
    q.ridge=put(q.g,buildRidge(q,this.course,this.safeRidge??=cableMargins(this.course)),this.material)
    q.ridge.name='Near rock ridge'
    q.ridge.castShadow=false
  }
  // 0 lite, 1 standard, 2 full. A change recompiles the one snow program.
  setDetail(level){
    level=detailLevel(level)
    if(level===this.detail)return
    this.detail=level
    Object.assign(this.material.defines,snowDetail(level))
    this.material.needsUpdate=true
    this.shade()
    this.filter()
    // Lite never reads the carved-snow map, so its copy on the graphics card can go.
    if(!level)this.maps[2]?.dispose()
  }
  shade(){
    if(!this.detail===!this.powderShade)return
    this.powderShade?.dispose()
    const s=this.powderShade=this.detail?new PowderShade(...this.light):null
    this.plume.powderRect.value=s?s.uv:noShade
    this.plume.powderShadow.value=s?s.texture:null
  }
  // Anisotropic filtering keeps the grain sharp far down the piste and is
  // the dearest part of every texture read, so lite does without. The
  // carved-snow map fades out a few metres off, so below full it gets by on
  // half. The maps are shared between mountains, so each field sets them for itself.
  filter(){
    this.maps.forEach((map,i)=>{
      const want=this.detail?i===2&&this.detail<2?2:4:1
      if(map&&map.anisotropy!==want){map.anisotropy=want;map.needsUpdate=true}
    })
  }
  update(d){
    this.lastD=d
    if(this.nearPeaks&&this.course.solids?.length){
      const bank=this.bankPowder??=new BankPowder()
      if(bank.place(this.course,d)){
        this.plume.bankPowderAtlas.value=bank.texture
        this.plume.bankPowderRect.value=bank.rect
      }
    }
    if(this.rearSections.length)this.rearSections.length=0
    for(const q of this.sections){
      q.g.visible=this.sectionVisible(q,d)
      if(q.g.visible&&(this.nearPeaks||this.ridges)&&!q.ridge)this.ensureRidge(q)
    }
  }
  dispose(){if(fieldsByScene.get(this.scene)===this)fieldsByScene.delete(this.scene);this.scene.userData.drawHooks?.delete(this.rearHook);this.powderShade?.dispose();this.powderShade=null;this.bankPowder?.dispose();this.bankPowder=null;disposeTree(this.root)}
}
