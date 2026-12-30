import {addShelves} from './outcrop-shelves.js'
import {fractureGLSL,cliffBreaks,dryScreen} from './fracture-outcrop.js'
import {brokenFlank,emberBeds} from './ember-rim.js'
import * as T from 'three'
import {PI,vec,put,group,canvasTexture,Parts,disposeTree} from './mesh.js'
import {clamp, mix, smooth, random, towSheave, isNewMountain} from './trails.js'
import {releaseLine,faceWeather,faceAir,faceSnow} from './far-face-life.js'
import {lights,liveDayLight} from './day.js'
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
// Height fog for every lit material: air thickens below the eye (the valley
// downhill) and thins above it (ridges and tree tops stand out), so depth
// reads at a glance. Only the exponential fog the mountains use; free.
{
  const C=T.ShaderChunk,fall=.006
  C.fog_pars_vertex=C.fog_pars_vertex.replace('varying float vFogDepth;','varying float vFogDepth;\n\tvarying vec3 vFogView;')
  C.fog_vertex=C.fog_vertex.replace('vFogDepth = - mvPosition.z;','vFogDepth = - mvPosition.z;\n\tvFogView = mvPosition.xyz;')
  C.fog_pars_fragment=C.fog_pars_fragment.replace('varying float vFogDepth;','varying float vFogDepth;\n\tvarying vec3 vFogView;')
  C.fog_fragment=C.fog_fragment.replace('float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
    // The view-space offset turned back to world axes: its y is the point's height over the eye.
    `float fogThin = clamp( exp( - ( vec4( vFogView, 0.0 ) * viewMatrix ).y * ${fall} ), .55, 1.45 );\n\t\tfloat fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogThin * vFogDepth * vFogDepth );`)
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
`
const spruceFor=m=>m.id==='ildervale'?'ildervale-grove.webp':'spruce.webp'
// The far land all round: a mountain's own, or the picture of the resort it shares its rock with (art/skyline.py).
const skylineFor=m=>(m.skyline||m.id)+'.webp'
export async function loadSceneAssets(m){
  const [range,spruce,noise,sastrugi,boughs,cutSnow,scan,needles,log]=await Promise.all([getTexture(skylineFor(m)),getTexture(spruceFor(m)),getTexture('frost.webp',false,true),getTexture('sastrugi.webp',false,true),getTexture('boughs.webp'),getTexture('cut-snow.webp',false,true),getTexture('rock-scan.webp',false,true),getTexture('needles.webp'),getTexture('fallen-log.webp')])
  rockScan.value=scan
  return {range,spruce,noise,sastrugi,boughs,cutSnow,needles,log}
}
export function clearOldRanges(m){
  for(const id of Object.keys(textures))if(![skylineFor(m),spruceFor(m),'frost.webp','sastrugi.webp','boughs.webp','cut-snow.webp','rock-scan.webp','needles.webp','fallen-log.webp'].includes(id)){
    textures[id].then(v=>v.dispose()).catch(()=>{})
    delete textures[id]
  }
}
// Low-quality winter grading uses the same two reads as the original
// sky: original alpha from rangeMap and winter colour instead of the old
// limestone-grain read. It is a replacement, not a postprocess.
const phoneTexWidth=256
function phoneHash(x,y,seed){
  let h=Math.imul(x+997,374761393)^Math.imul(y+823,668265263)^seed
  h=Math.imul(h^(h>>>13),1274126177)
  return ((h^(h>>>16))>>>0)*2.3283064365386963e-10
}
function phoneNoise(x,y,seed){
  const k=Math.floor(x),j=Math.floor(y),a=x-k,b=y-j
  const u=a*a*(3-2*a),v=b*b*(3-2*b)
  const p=phoneHash(k,j,seed),q=phoneHash(k,j+1,seed)
  return mix(p+(phoneHash(k+1,j,seed)-p)*u,q+(phoneHash(k+1,j+1,seed)-q)*u,v)
}
function paintPhonePanorama(w,h,c){
  const m=c.m,winter=winterCap[m.id]??.70,open=m.open??.15
  const forest=clamp((m.forest-.32)/.96)*clamp(1-open*.70)
  const basin=distantBasin[m.id]??0,seed=Math.imul(97,m.seed??1)^4093
  // Pack cover, cleft shade, in-scattered light, and conifers. Keep all
  // original full-resolution colour and alpha in the range texture, so
  // there is no expensive full-size image decode or Canvas readback here.
  const bytes=new Uint8Array(w*h*4)
  const cap=.40+.41*(winter-.52),snowDepth=.76+.55*(winter-.57)
  const crowns=new Float32Array(w)
  if(forest>.01)for(let x=0;x<w;x++)crowns[x]=phoneHash(x>>1,419,seed)
  for(let y=0;y<h;y++){
    const alt=((.5-(y+.5)/h)*1.413716-.043)/1.14
    const hold=smooth(-.11,.066,alt)
    const woods=smooth(-.162,-.095,alt)*(1-smooth(-.063,.047,alt))*forest
    const floor=1-smooth(-.163,-.043,alt)
    const haze=(1-smooth(-.20,.082,alt))*(.12+.36*floor+.23*basin)
    const displaced=(h-1-y)*w
    for(let x=0;x<w;x++){
      const j=(displaced+x)*4
      if(alt<-.207){
        bytes[j+1]=125;bytes[j+2]=Math.round(haze*255);continue
      }
      const u=x/w
      const mass=phoneNoise(u*28+alt*12+3,alt*11-u*10.2+19,seed)
      const slab=phoneNoise(u*56+alt*19+2.4*mass+4,alt*30-u*27+40,seed^983)
      const cut=phoneNoise(u*91-alt*27+4.1*slab+7,alt*39+u*22+41,seed^3943)
      const chute=1-smooth(.041,.198,Math.abs(slab-.46+.29*(cut-.50)))
      const crag=1-smooth(.027,.123,Math.abs(cut-.39+.22*(mass-.50)))
      const bed=alt*48.+u*30.+1.91*mass+.73*slab
      const lip=(1-smooth(.072,.21,Math.abs(bed-Math.floor(bed)-.54)))*smooth(.51,.84,slab)
      const snow=hold*snowDepth*(1-smooth(cap-.173,cap+.246,.56*slab+.32*mass+.12*cut-.24*chute))
      const mineral=clamp(.66+.43*slab-.37*crag*chute+.16*lip)
      const crownTop=-.026+.037*(mass-.50)+.035*(crowns[x]-.50)
      const canopy=woods*smooth(.29,.76,mass)*(1-smooth(crownTop-.019,crownTop+.009,alt))*(.57+.43*cut)
      bytes[j]=Math.round(snow*255);bytes[j+1]=Math.round(mineral*255)
      bytes[j+2]=Math.round(haze*255);bytes[j+3]=Math.round(canopy*255)
    }
  }
  return bytes
}
export function bakePhonePanorama(map,c){
  const im=map?.image,iw=im?.naturalWidth??im?.width,ih=im?.naturalHeight??im?.height
  if(!iw||!ih)return null
  const w=Math.min(phoneTexWidth,iw),h=Math.min(phoneTexWidth,Math.max(1,Math.round(ih*w/iw)))
  const tint=new T.DataTexture(paintPhonePanorama(w,h,c),w,h,T.RGBAFormat)
  tint.name='Baked phone winter grading'
  tint.magFilter=T.LinearFilter;tint.minFilter=T.LinearMipmapLinearFilter
  tint.generateMipmaps=true;tint.needsUpdate=true
  return tint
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
  const m=c.m,day=c.day,w=m.weather,set=m.light||lightSets[w]
  // Share of the run, from the top, still in the sun. Sunrise and sunset
  // mountains keep more of it than first chair and last lift do.
  const clear=w!==3&&w!==5&&!(day&&day.cloud>.5)
  const reach=!clear?9:day?[.34,9,9,9,.16][day.day.hour]:w===4?.46:w===2?.38:9
  const low=reach<1?1:day&&clear&&day.day.hour===3?.35:0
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
// Appearance only: (relief, long spurs, crest hardness, skew), exposed
// minerals, dip & joint scale, light / air on distant rock, and the tint
// and dusting of the existing conifers. Nothing reads these for physics.
const look=(range,stone,joints,sun,air,forest)=>({range,stone,joints,sun,air,forest})
export const resortCharacter={
  vento:look([286,7,1.56,.28],['#555350','#b8a890'],[.45,.20,.92,.08],'#ffdbad','#9cb8d3',[1.04,1.08,.90,-.28]),
  arolla:look([335,5,2.66,.86],['#4c5158','#aaa099'],[.65,.68,1.06,.17],'#fbdab5','#9bb2d2',[.95,1.05,.96,.20]),
  kestrel:look([294,6,1.26,1.23],['#625446','#bca38a'],[.31,.79,.76,.07],'#f7bc83','#a1afc7',[1.08,1.07,.88,-.28]),
  asahi:look([241,4,.83,.48],['#393c47','#88858a'],[.72,.12,.84,.28],'#e5e9f1','#acbac9',[.88,1.00,1.12,.54]),
  lumiere:look([320,9,3.18,.69],['#57504a','#b3a08f'],[.63,.58,1.22,.12],'#f5aa87','#b2aecb',[1.15,1.07,.84,-.14]),
  boreal:look([258,5,1.91,.92],['#283745','#7e98ac'],[.47,.96,1.16,.22],'#a4c5e5','#344b71',[.85,1.03,1.17,.16]),
  tasman:look([328,8,2.48,1.48],['#424e50','#a8afb0'],[.77,1.09,1.29,.15],'#fcd7c1','#9fb8cd',[.91,1.10,1.03,.04]),
  cairn:look([209,4,.91,.34],['#665655','#a39388'],[.27,.25,.69,.26],'#f4e2cd','#b2b9c6',[1.08,1.04,.96,-.37]),
  condor:look([303,6,1.88,.80],['#624537','#c08b68'],[.52,.63,.99,.11],'#ffd0a9','#b7b4c9',[1.09,.97,.86,-.60]),
  vambril:look([321,7,2.66,.62],['#424454','#a1a9b7'],[.91,.83,1.38,.19],'#e5edff','#95a9cc',[.91,1.03,1.09,.29]),
  thimbrake:look([227,5,1.16,1.14],['#3d4d49','#879e95'],[.22,.43,.87,.31],'#f1e4bb','#96afba',[.88,1.13,.92,-.12]),
  ildervale:look([184,4,2.28,.37],['#3b4c57','#a3aca8'],[.63,.74,.95,.13],'#fbedd5','#94b9c2',[.96,1.05,1.03,.51]),
  sereclast:look([277,7,2.23,.66],['#713b2e','#d48a53'],[.20,.36,1.23,.09],'#ffd59f','#afadc2',[1.10,.96,.86,-.56]),
  purliven:look([259,4,.78,.56],['#675463','#bca0a1'],[.57,.34,.72,.37],'#f9c1ad','#b9acd0',[1.06,.98,1.04,.22]),
  isvel:look([319,8,1.75,.71],['#17456a','#70b7cc'],[.76,.67,1.31,.11],'#d7f1ff','#92c1de',[.82,1.12,1.09,.19]),
  karnvoss:look([298,6,2.28,.46],['#29242c','#746065'],[.39,.27,1.10,.22],'#f7af78','#aa8996',[1.04,1.02,.84,-.41])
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
  const hour=preset===3&&!night?4:(c.day?.day?.hour??[1,2,4,2,0,4][w]??2)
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
  const w=c.m.weather,night=w===5&&!storm,forecast=forecastLook(c),hour=c.day?.day?.hour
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
  float lit=smoothstep(-.014,.014,alt-farSun.x+.085*(lum-.5)+.016*sin(az*17.)+.011*sin(az*41.+1.3));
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
// Geological striations at their projected scale, shared by the two
// world rings and the colour-only photographic backdrop. A fault moves
// several beds together; the dip is not a set of screen-horizontal lines.
const distantStone=`
vec4 distantBeds(vec2 p,vec4 strata,vec2 warps,float pixel){
  float x=p.x,y=p.y;
  float tilt=.13+.48*strata.x;
  float fault=winterNoise(vec2(x*.44+y*.069,y*.16)+vec2(6.2,1.37));
  float bend=(warps.x-.5)*1.66+(fault-.5)*2.37;
  float layer=y+tilt*x+bend;
  float fold=winterNoise(vec2(x*.49+2.36,layer*.20+strata.y));
  float beds=fract(layer+.4*(fold-.5));
  float coarse=fract(.42*layer+.86*(warps.y-.5)+.31);
  float broken=.29+.71*smoothstep(.27,.70,fold+.35*(warps.y-.50));
  float ledge=(1.-smoothstep(.037,.109+pixel,abs(beds-.58)))*broken;
  float undercut=(1.-smoothstep(.061,.196+pixel,abs(beds-.37)))*broken;
  float shelf=smoothstep(.19,.37,coarse)*(1.-smoothstep(.50,.76,coarse));
  float split=x*(.67+.24*strata.z)+.17*y+.84*(warps.y-.5)+.71*(fault-.5);
  float fracture=(1.-smoothstep(.049,.192+pixel,abs(fract(split)-.49)))
    *(.23+.77*smoothstep(.26,.71,fault));
  float gully=(1.-smoothstep(.043,.24+pixel,abs(warps.x-.49+.17*(fold-.5))))*smoothstep(.36,.65,warps.y);
  float cleft=max(max(fracture,.69*gully),.67*undercut);
  float resolvable=1.-smoothstep(.23,.77,pixel);
  return vec4(shelf,cleft,ledge,fracture)*resolvable;
}
float fadingRockFoot(float alt,float az){
  // Break the lip of the low haze along the valley; no uniform pink sheet.
  float edge=alt+.017*(winterNoise(vec2(az*8.3,.32))-.50);
  return 1.-smoothstep(-.16,.086,edge);
}
float snowyShoulders(float az,float alt){
  // Keep the Needle itself and the white shoulder outlines unmodified.
  float left=smoothstep(-.44,-.28,az)*(1.-smoothstep(-.134,-.049,az));
  float right=smoothstep(.169,.265,az)*(1.-smoothstep(.43,.58,az));
  return max(left,right)*smoothstep(-.124,-.069,alt)*(1.-smoothstep(.056,.112,alt));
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
  float shell=.75+.49*ragged;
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
      slope+=overlap*fade*.0074;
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
class CrestProfile{
  constructor(ranges,rangeMap,turn){
    const photo=pictureCrests(rangeMap),at=i=>{
      const u=.5+turn.x*(((i+.5)/crestBins-.5)*2*PI+turn.y)/3.769911
      return clamp(Math.round(((1-Math.abs(1-(u%2+2)%2)-.5)*3.769911/2/PI+.5)*crestBins-.5),0,crestBins-1)
    }
    this.picture=photo&&photo.map((_,i)=>photo[at(i)])
    this.samples=new Float32Array(crestBins)
    this.ranges=ranges
    this.rows=ranges.children.map(mesh=>({
      array:mesh.geometry.attributes.position.array,
      width:288,start:3,end:8
    }))
    this.eye=new T.Vector3()
    this.at=new T.Vector3(Infinity,0,0)
    this.bytes=new Uint8Array(crestBins*4)
    this.texture=new T.DataTexture(this.bytes,crestBins,1,T.RGBAFormat)
    this.texture.wrapS=T.RepeatWrapping
    this.texture.minFilter=this.texture.magFilter=T.LinearFilter
  }
  place(camera){
    const eye=this.eye.setFromMatrixPosition(camera.matrixWorld)
    eye.y-=this.ranges.position.y
    // Quantisation is <1px at the lowest range distance; no refresh for
    // rotation, elapsed time, or a fixed-view capture.
    if(eye.distanceToSquared(this.at)<.85)return
    this.at.copy(eye)
    const h=this.samples
    if(this.picture)h.set(this.picture)
    else h.fill(-1.57)
    for(const {array,width,start,end} of this.rows){
      for(let j=start;j<end;j++){
        const begin=j*width*3
        let previous,oldHeight
        for(let i=0;i<=width;i++){
          const k=begin+(i%width)*3
          const x=array[k]-eye.x,y=array[k+1]-eye.y,z=eye.z-array[k+2]
          const angle=(Math.atan2(x,z)/(2*PI)+.5)*crestBins-.5
          const height=Math.atan2(y,Math.hypot(x,z))
          if(i){
            const step=((angle-previous+1.5*crestBins)%crestBins)-.5*crestBins
            const next=previous+step
            for(let u=Math.ceil(Math.min(previous,next));u<=Math.floor(Math.max(previous,next));u++){
              const id=(u+crestBins)%crestBins
              h[id]=Math.max(h[id],mix(oldHeight,height,(u-previous)/(step||1)))
            }
          }
          previous=angle;oldHeight=height
        }
      }
    }
    for(let i=0;i<crestBins;i++){
      const alt=h[i],l=h[(i-5+crestBins)%crestBins],r=h[(i+5)%crestBins]
      // Exposed brows and shoulders emit, not the whole ridge as a band.
      const salient=smooth(.001,.034,alt-Math.min(l,r))
      const encoded=Math.round(clamp((alt+.48)/1.22)*65535)
      const k=i*4
      this.bytes[k]=encoded>>8
      this.bytes[k+1]=encoded&255
      this.bytes[k+2]=Math.round(255*salient)
      this.bytes[k+3]=255
    }
    this.texture.needsUpdate=true
  }
}
function farAirFrame(c,profile){
  const m=c.m,wind=c.wind,kind=c.day?.sky.id||'clear'
  const forecast=forecastLook(c),night=m.weather===5,storm=m.weather===3||forecast===2
  const dawn=c.day?c.day.day.hour===0:m.weather===4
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
    wetSunSlope:{value:vec(0,0,-3200)},wetCourseAir:{value:fog.color.clone().convertLinearToSRGB()}}
}
const wetWeatherBackdrop=`
uniform vec4 wetBackdropStyle,wetBackdropHeights;
uniform vec3 wetSunSlope,wetCourseAir;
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
float breakOnSlope(vec3 p,vec3 n,vec3 sun){
  // One actual ridge lobe faces the moving break. Fade at its edges,
  // and don't paint another copy across the outer mountain band.
  vec3 scale=vec3(284.,122.,382.);
  float shape=length((p-wetSunSlope)/scale);
  float reliefPool=1.-smoothstep(.23,1.09,shape);
  float facing=.39+.61*smoothstep(-.25,.67,dot(n,sun));
  return wetOpening()*reliefPool*facing*(1.-wetBackdropStyle.w);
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
#ifdef PHONE_WINTER
uniform sampler2D phoneWinterMap;
uniform vec3 phoneSnowTint,phoneHazeTint;
#endif
uniform float barrierFace,authoredRange;
uniform vec2 rangeTurn;
#ifdef FULL_AIR
uniform float panoramaWinter,rockFootFog,snowDomeRelief;
uniform vec3 panoramaStoneLow,panoramaStoneHigh;
uniform vec4 panoramaStrata;
${distantWinterNoise}
${distantStone}
#endif
uniform sampler2D grain;
uniform vec3 topCol,horizon,sunCol,sunDir,valleyCol,glowCol,shadeCol;
uniform vec4 farSun,liveRange;
${cloudLightGLSL}
uniform float clock,weather,cirrus,sunSeen,aurora,decorDetail;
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
  #ifdef PHONE_WINTER
    vec4 winter=texture2D(phoneWinterMap,clamp(uv,.001,.999));
    vec3 native=sRGBTransferOETF(hills).rgb;
    float nativeLuma=dot(native,vec3(.3,.55,.15));
    // Preserve lithology already present in the original sample, including
    // its finest bright ridges. The compact field grades it, not blurs it.
    vec3 shale=mix(native,vec3(nativeLuma*.97),.32)*vec3(.94,.981,1.041)*(.80+.28*winter.g);
    vec3 snow=phoneSnowTint*(.49+.56*nativeLuma+.116*winter.g);
    hills.rgb=mix(mix(shale,snow,winter.r*(.89+.11*nativeLuma))
      *(1.-winter.a*.49),phoneHazeTint,winter.b);
    // The new polar renders already contain snow/ice/stone by real
    // surface slope. Do not overwrite their near-horizontal ribs.
    if(authoredRange>.0)
      hills.rgb=mix(hills.rgb,native,authoredRange*.89*smoothstep(-.055,.045,alt));
  #else
    hills.rgb=sRGBTransferOETF(hills).rgb;
  #endif
  #ifdef FULL_AIR
    vec4 valleyHills=hills;
  #endif
  // Bare rock on the far range is bedded limestone, tan where the baked
  // light is grey. Low sun then lights the range from the top down: cream
  // on the faces it reaches, blue shade below a line that follows the relief.
  float lum=dot(hills.rgb,vec3(.3,.55,.15));
  #ifndef PHONE_WINTER
  float rock=(1.-smoothstep(.2,.52,lum))*smoothstep(.02,.09,alt)*farSun.z;
  vec3 stoneGrain=texture2D(grain,vec2(az*1.9+alt*2.6,alt*9.-az*3.1)).rgb;
  float beds=.82+.36*stoneGrain.g;
  // Work on the existing exposed-limestone contribution only. Keep the
  // original photographic silhouette, snow, atmosphere, and lighting.
  #ifdef FULL_AIR
    if(hills.a>.85&&lum<.55&&alt>.011){
      // The oldest (photographic) skyline reads through the two actual
      // depth bands. Keep the silhouette; break up its repetitive bedding
      // and let its planes recede into the same air as the two ridges.
      float plane=texture2D(grain,vec2(3.04*az+2.31*alt,8.51*alt-1.72*az)).g;
      float cleft=(1.-smoothstep(.035,.13,abs(stoneGrain.r-.42+.24*(plane-.5))))*smoothstep(.35,.66,stoneGrain.b);
      vec2 along=normalize(vec2(rangeTurn.x*sunDir.x,sunDir.y+.13))*.0033;
      vec4 side=texture2D(rangeMap,clamp(uv+along,.001,.999));
      float relief=clamp((dot(sRGBTransferOETF(side).rgb,vec3(.3,.55,.15))-lum)*1.56,-.20,.20);
      beds*=.81+.35*plane-.25*cleft+relief*smoothstep(.7,.985,side.a);
    }
  #else
  if(decorDetail>.5 && hills.a>.98 && lum<.36 && alt>.025 && weather<4.5){
    float bare=(1.-smoothstep(.21,.36,lum))*smoothstep(.025,.075,alt);
    // Sedimentary shelves dip one way across a spur and break at gullies.
    // The broad planes still read when the thinner ledges are subpixel.
    float spur=sin(az*11.4+.7)+.33*sin(az*24.8);
    float dip=alt*40.+spur*.85+stoneGrain.r*.42;
    float line=abs(fract(dip)-.5);
    float fw=min(.18,max(.025,fwidth(dip)));
    float bedding=1.-smoothstep(.055,.055+fw,line);
    float lip=1.-smoothstep(.04,.04+fw,abs(fract(dip-.12)-.5));
    float planes=stoneGrain.b*.12+.085*sin(az*31.+alt*12.+spur)-.06;
    float relief=planes-.25*bedding+.12*lip;
    if(decorDetail>1.5){
      float joint=abs(fract(az*48.+alt*13.+stoneGrain.r*.47)-.5);
      relief-=.17*(1.-smoothstep(.035,.12,joint))*smoothstep(.33,.62,stoneGrain.b);
    }
    beds*=1.+bare*relief;
  }
  #endif
  hills.rgb=mix(hills.rgb,(lum*1.3+.17)*beds*mix(vec3(1.14,1.06,.95),vec3(1.,1.,1.03),farSun.y),rock);
  #endif
  // Rows of avalanche barriers step up one snow face above the valley.
  vec2 face=vec2(raz-.52,alt-.075);
  float rows=step(.62,fract(face.y*138.+face.x*31.))*step(.24,fract(face.x*47.+floor(face.y*138.+face.x*31.)*.37));
  #ifdef FULL_AIR
    // These are the older Vento snow-face markings, not airborne
    // infrastructure to stamp on each independently authored skyline.
    rows*=barrierFace*smoothstep(.88,.995,hills.a);
  #elif defined(PHONE_WINTER)
    rows*=barrierFace;
  #endif
  hills.rgb*=1.-.3*rows*smoothstep(.5,.62,lum)*(1.-smoothstep(.07,.1,abs(face.x)))*(1.-smoothstep(.022,.03,abs(face.y)));
  float lit=smoothstep(-.014,.014,alt-farSun.x+.085*(lum-.5)+.016*sin(az*17.)+.011*sin(az*41.+1.3));
  #if defined(FULL_AIR) && !defined(DISTANCE_FOG)
    vec2 aim=vec2(az,alt);
    float rockPixel=59.*max(length(dFdx(aim)),length(dFdy(aim)));
    // Restore winter to the existing panorama without rebuilding its
    // silhouette. The actual baked face colour anchors the ledges and
    // relief; low-frequency channels cut through the steep proxy faces.
    if(hills.a>.055&&alt>-.078){
      float roll=winterNoise(vec2(az*6.3+2.8,alt*5.7+.78));
      float rib=winterNoise(vec2(az*24.+alt*7.0+(roll-.5)*1.9,alt*11.5-az*1.7));
      float cut=winterNoise(vec2(az*45.+(rib-.5)*1.94+alt*7.9,alt*25.3+6.8));
      float chute=1.-smoothstep(.045,.213,abs(rib-.42+.25*(cut-.5)));
      float baked=smoothstep(.28,.72,lum);
      // Snow lies where the picture has it; the noise only frays its edge (as the
      // main term it drew dark stripes down every far peak).
      float slab=.15*rib+.75*(1.-baked)+.13*cut-.09*chute;
      float edge=.435+.48*(panoramaWinter-.57);
      float deposit=(1.-smoothstep(edge-.08,edge+.13,slab))*smoothstep(-.078,.020,alt);
      // The photo has no surface normals. Sample its baked face contrast,
      // then project broken, dipping beds onto its existing exposed fields.
      vec4 stone=distantBeds(vec2((az+.18*alt)*43.,alt*64.),panoramaStrata,
        vec2(rib,cut),rockPixel);
      float transition=4.*deposit*(1.-deposit);
      deposit=clamp(deposit+.18*transition*(.46-cut-.30*stone.y+.47*stone.z),0.,1.);
      vec2 glance=normalize(vec2(rangeTurn.x*sunDir.x,sunDir.y+.13))*.0057;
      vec4 other=texture2D(rangeMap,clamp(uv+glance,.001,.999));
      float slope=clamp(2.75*(lum-dot(sRGBTransferOETF(other).rgb,vec3(.3,.55,.15))),-.23,.21)
        *smoothstep(.64,.995,other.a);
      float faceLight=.86+.17*baked+.145*(roll-.5)+.11*(cut-.5)+slope;
      vec3 ice=mix(vec3(.715,.821,.922),vec3(.9,.93,.963),.43+.37*baked);
      ice*=faceLight*(1.-.075*chute);
      ice=mix(ice,vec3(.277,.42,.588)*faceLight,skyPhase.z*.93);
      float plane=smoothstep(.14,.85,.55*baked+.28*stone.x+.17*roll);
      vec3 minerals=mix(panoramaStoneLow,panoramaStoneHigh,plane);
      // Use the photographed light, not a replacement tint over the snow.
      // Cool recesses, lit bed edges and tiny retained white lips read at
      // piste distance without increasing the macroscale winter mask.
      float depthLight=clamp(.83+.36*baked+.31*stone.x-.45*stone.y+.85*slope,.47,1.22);
      vec3 rockFace=minerals*depthLight;
      rockFace=mix(rockFace,rockFace*vec3(.83,.91,1.055),.53+.31*stone.y);
      rockFace=mix(rockFace,ice*.93,stone.z*.57*(.63+.37*transition));
      float exposed=smoothstep(.54,.96,hills.a)*smoothstep(-.054,.015,alt)
        *(.92-.42*skyPhase.z);
      vec3 shale=mix(hills.rgb,rockFace,exposed*.5*(1.-.5*deposit));
      hills.rgb=mix(shale,ice,deposit*.97);
      // Keep authored crevasses and crater sediments, including their
      // baked surface shadow. The older angular snow mask paints bright
      // columns even across a real steep face and is for the old atlas.
      if(authoredRange>.0)
        hills.rgb=mix(hills.rgb,valleyHills.rgb,authoredRange*smoothstep(-.065,.05,alt));
      if(snowDomeRelief>.5){
        float keep=snowyShoulders(raz,alt)*smoothstep(.21,.79,lum)*smoothstep(.68,.98,hills.a);
        // Unequal relief: gullies fan progressively out of the two roofs
        // and split as they descend, instead of lining up as painted stripes.
        float turn=mix(-1.,1.,smoothstep(-.07,.16,raz));
        float bank=raz*36.+turn*(11.*alt+22.*alt*alt)+.91*(roll-.5);
        vec2 f=vec2(bank+.88*(cut-.5),alt*11.+.67*raz);
        float spine=winterNoise(f);
        float spurs=winterNoise(f*vec2(1.89,1.47)+vec2(5.17,2.37));
        float gully=(1.-smoothstep(.086,.255,abs(spine-.43+.24*(spurs-.5))))*(.34+.66*roll);
        float faceSide=winterNoise(f+vec2(.32,.055))-spine;
        float slant=clamp(dot(vec2(-.79,.61),glance)*155.,-.85,.85);
        vec3 carved=hills.rgb*(1.+faceSide*slant*.71-.27*gully+.14*spurs);
        carved*=mix(vec3(1.),vec3(.77,.895,1.035),gully*.41);
        hills.rgb=mix(hills.rgb,carved,keep);
      }
    }
  #endif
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
  #endif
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
  color=mix(color,valleyCol,mist);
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
const distantVS=`
attribute float cover;
varying vec3 ridgeP,ridgeN;
varying float ridgeCover;
void main(){
  ridgeP=position;
  ridgeN=normal;
  ridgeCover=cover;
  vec4 viewPoint=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*viewPoint;
  // Compress just the *depth* of these kilometre-scale ranges into the
  // last few values of the depth buffer. The perspective and parallax use
  // the real points, and a nearer face still occludes a more distant face.
  float depth=.999995+.0000047*(1.-exp(-length(viewPoint.xyz)*.00047));
  gl_Position.z=gl_Position.w*depth;
}`
const distantFS=`
${rockScanShader}uniform sampler2D grain,horizonMap;
uniform vec2 rangeTurn;
uniform vec3 darkBed,paleBed,air,keyLight,sunDir;
uniform vec4 strata;
uniform vec3 depthBand;
${livingRangeGLSL}
uniform float ridgeLight,rangeWinter,rockFootFog,snowDomeRelief;
#ifdef CARVED_RANGES
uniform float rangeRidgeMid;
#endif
uniform vec3 basinColour;
uniform vec4 ridgeAir,ridgePhase;
uniform vec3 airGlow,airColour;
uniform vec2 nightDayStyle;
${premiumFarWeather}
${faceSnow}
varying vec3 ridgeP,ridgeN;
varying float ridgeCover;
#ifdef ALPINE_PRESET
${forecastAir}
#else
#define ALPINE_PRESET 0
#endif
#ifdef DISTANCE_FOG
${stormDistances}
#endif
#if defined(DISTANCE_FOG) || ALPINE_PRESET == 1
${wetWeatherBackdrop}
#endif
${distantWinterNoise}
${distantStone}
#ifdef CARVED_RANGES
${geologicalRelief}
#endif
#if defined(FINISH_APRON_ROCK) && !defined(DISTANCE_FOG)
uniform vec3 finishApronCenter;
${finishStoneChart}
#endif
// Surface-gradient normal: resolves lee sides and high relief from the
// fixed world slope. The grid, ridge positions and exact silhouette stay.
vec3 winterNormal(vec3 n,vec3 p,float relief){
  vec3 px=dFdx(p),py=dFdy(p);
  vec3 ax=cross(py,n),ay=cross(n,px);
  float area=dot(px,ax);
  if(abs(area)<.001)return n;
  vec3 grad=(ax*dFdx(relief)+ay*dFdy(relief))*sign(area);
  float limit=abs(area)*.81;
  grad*=min(1.,limit/max(.001,length(grad)));
  return normalize(abs(area)*n-grad);
}
#if ALPINE_PRESET == 2
${alpineStormDeck}
#endif
#ifndef DISTANCE_FOG
${farValleyLand}
${summitCloudAir}
#endif
#ifdef CARVED_RANGES
// Render-scale erosion: interrupted tributaries nested in unequal
// chute widths. Angular beds affect exposed wall faces, not every
// patch of white snow. World-chart derivatives filter the thin edges.
vec3 valleyCut(vec2 p,vec2 footprint,vec4 joints){
  vec2 g=vec2(p.x+.30*p.y,p.y*.57);
  float widthID=floor(g.x);
  float width=winterHash(vec2(widthID,5.5+5.*joints.y));
  float bend=.31*(winterNoise(vec2(g.x*.42,g.y*.88+joints.x))-.50);
  float channel=fract(g.x+bend)-(.22+.58*width);
  float aa=clamp(.67*footprint.x,.009,.16);
  float trough=1.-smoothstep(.041+.033*width,.187+.102*width+aa,abs(channel));
  float gorge=1.-smoothstep(.014,.049+.059*width+aa,abs(channel));
  float head=winterNoise(vec2(widthID*.89+.4,p.y*.72+2.87));
  float fork=channel+sign(.49-width)*(.19+.14*head);
  float split=(1.-smoothstep(.010,.081+aa,abs(fork)))*smoothstep(.47,.73,head);
  float oldRock=smoothstep(.27,.77,winterNoise(p*vec2(.64,.72)+vec2(7.9,1.7)));
  return vec3(trough*(.39+.61*head),max(gorge*.79,split*.57),oldRock);
}
vec3 rockFaces(vec2 p,float px){
  // A small set of angular fracture planes, not blurred dark blotches
  // or small cobble cells. Different throws split oblique buttresses;
  // pixel filtering buries the thinnest faults as the range recedes.
  vec2 cell=floor(p-.5),f=p-cell-.5;
  vec2 first=vec2(0.),second=vec2(0.),owner=cell;
  float d0=9.,d1=9.;
  for(int y=0;y<2;++y)for(int x=0;x<2;++x){
    vec2 step2=vec2(float(x),float(y)),tag=cell+step2;
    vec2 scatter=vec2(winterHash(tag+vec2(.39,8.43)),winterHash(tag+vec2(6.73,.26)));
    vec2 r=step2+.44*(scatter-.5)-f;
    float d=dot(r,r);
    if(d<d0){second=first;first=r;d1=d0;d0=d;owner=tag;}
    else if(d<d1){second=r;d1=d;}
  }
  float tilt=winterHash(owner+vec2(8.118,5.14));
  float age=winterHash(owner+vec2(2.644,3.82));
  float fracWidth=length(second-first);
  float dist=.5*max(0.,d1-d0)/max(.23,fracWidth);
  float aa=clamp(px*.57,.010,.16);
  float fault=(1.-smoothstep(.014+aa*.31,.081+aa,dist))*smoothstep(.26,.71,age);
  vec2 normal=normalize(vec2(.41+.47*tilt,.61-1.49*tilt));
  float cap=smoothstep(-aa*.7,aa*.8+.082,dot(-first,normal)-.26*(age-.5));
  float resolvable=1.-smoothstep(.13,.47,px);
  return vec3(mix(.53,.30+.33*age+.29*cap,resolvable),fault*resolvable,cap);
}
vec4 valleyBeds(vec2 p,float roc,float px){
  // Bed boundaries survive only inside short fault blocks. The spacing
  // and dip change across the joint, and broad weathered patches bury
  // most layers instead of drawing a regular pattern over the summit.
  float cloud=winterNoise(p*vec2(.83,.61)+vec2(2.39,5.61));
  float seamUV=p.x*.46+p.y*.26+.28*(cloud-.5);
  float slabID=floor(seamUV);
  float key=winterHash(vec2(slabID,4.29));
  float slipSeed=winterHash(vec2(13.14,slabID+.37));
  float distanceToJoint=min(fract(seamUV),1.-fract(seamUV));
  float joint=1.-smoothstep(.023,.109+px,distanceToJoint);
  float dip=mix(-.59,.67,key);
  float phase=p.y*mix(.72,1.28,slipSeed)+dip*p.x*.39+1.31*slipSeed;
  float strataID=floor(phase);
  float seam=winterHash(vec2(slabID+2.1,strataID-.83));
  float pos=fract(phase)-(.21+.58*seam);
  float opening=smoothstep(.42,.74,.48*roc+.52*cloud);
  float intact=smoothstep(.071,.21,distanceToJoint);
  float exposed=intact*opening*smoothstep(.17,.58,seam);
  float shelf=smoothstep(-.23,.067,pos)*(1.-smoothstep(.12,.37,pos))
    *(.49+.51*key);
  float gap=1.-smoothstep(.015,.090+px,abs(pos));
  float lip=1.-smoothstep(.023,.103+px,abs(pos-.119));
  float fade=1.-smoothstep(.130,.46,px);
  return vec4(shelf*exposed,gap*exposed,lip*exposed,
    joint*smoothstep(.37,.80,cloud)*mix(.32,.85,slipSeed))*fade;
}
#endif
void main(){
  vec3 n=normalize(ridgeN);
  if(n.y<0.)n=-n;
  vec3 ray=ridgeP-cameraPosition;
  float travel=length(ray);
  float elevation=ray.y/max(1.,travel);
  float density=mix(.000126,.000335,ridgeAir.z)*mix(1.,.64,smoothstep(-.02,.20,elevation));
  float opticalDepth=1.-exp(-travel*density);
  float distanceHaze=clamp(mix(depthBand.x+travel*.000074,opticalDepth,.57)
    +.19*(1.-smoothstep(.27,.91,ridgeCover)),0.,.89);
  // Follow the face uphill, not the horizontal texture rows. Broad
  // channels split into smaller gullies, with broken spurs on their lips.
  float strike=dot(ridgeP.xz,vec2(.86,.51))+.21*ridgeP.y;
  float flank=dot(ridgeP.xz,vec2(-.48,.78));
  vec2 broad=vec2(.00471*strike,.0031*flank+.00286*ridgeP.y);
  float mass=winterNoise(broad),shelf=winterNoise(broad*1.53+vec2(6.14,.751));
  vec2 chute=vec2(.0143*strike+.78*(mass-.5),
    .0028*flank+.00517*ridgeP.y+.48*(shelf-.5));
  float rib=winterNoise(chute),chip=winterNoise(chute*vec2(2.31,2.7)+vec2(4.7,6.13));
  float channel=1.-smoothstep(.046,.211,abs(rib-.43+.23*(chip-.5)));
  float buttress=smoothstep(.24,.78,rib+.26*(shelf-.5));
  float ledge=smoothstep(.28,.82,.71*shelf+.29*mass);
  float height=49.*(rib-.49)+20.*(mass-.5)+8.*(chip-.5)-26.*channel;
  vec3 rel=winterNormal(n,ridgeP,height);
  float shade=smoothstep(-.24,.72,dot(rel,sunDir));
  float inward=.86+.28*buttress-.25*channel;
  float granite=smoothstep(.18,.78,.48*shelf+.26*mass+.26*chip);
  vec3 bed=mix(darkBed,paleBed,granite)*inward;
  bed*=mix(vec3(.66,.76,.92),keyLight*1.24,shade)*mix(.89,1.13,buttress);
  // Snow occupies gullies, ledges, and broad roofs; steep faces or
  // raised ribs shed it. Broad features, not image-pixel-scale speckle.
  float incline=mix(n.y,max(0.,rel.y),.65);
  float hold=incline+.28*channel+.128*ledge-.15*buttress
    +.15*(shelf-.50)+.08*(chip-.50)+.57*(rangeWinter-.63);
  float retained=smoothstep(.33,.565,hold);
  vec3 snowShade=mix(vec3(.657,.783,.928),vec3(.936,.959,.985),shade);
  snowShade*=mix(vec3(1.),keyLight*1.11,shade*.40);
  snowShade*=.93+.14*ledge-.12*channel;
  #ifndef DISTANCE_FOG
    float uphill=dot(ridgeP.xz,vec2(-.48,.78))*.0063+ridgeP.y*.037;
    vec2 faceBeds=vec2(strike*.023+(.47-strata.y)*flank*.0084,uphill);
    float projectedFootprint=max(length(dFdx(faceBeds)),length(dFdy(faceBeds)));
    vec4 stone=distantBeds(faceBeds,strata,vec2(rib,chip),projectedFootprint);
    float rim=4.*retained*(1.-retained);
    retained=clamp(retained+.16*rim*(.44-chip-.28*stone.y+.44*stone.z),0.,1.);
    float desaturate=smoothstep(850.,4700.,travel);
    float tone=dot(bed,vec3(.31,.53,.16));
    bed=mix(bed,tone*vec3(.91,.98,1.09),.22+.36*desaturate);
    bed*=.96+.34*stone.x-.39*stone.y+.11*stone.w*shade;
    bed=mix(bed,snowShade,stone.z*(.25+.20*rim));
    if(snowDomeRelief>.5){
      vec3 shoulderRay=normalize(ray);
      float keep=snowyShoulders(atan(shoulderRay.x,-shoulderRay.z),asin(shoulderRay.y));
      snowShade*=mix(vec3(1.),vec3(.82,.91,1.03)*(.99+.21*stone.x-.25*channel),keep);
    }
  #endif
  #ifdef CARVED_RANGES
    // The old far relief covered entire domed surfaces in smooth bands.
    // Keep the mountain's bed palette, but let actual tilted planes and
    // the drainage hollows decide what is exposed and what holds snow.
    float crossfall=dot(ridgeP.xz,vec2(-.39,.919));
    float alongFall=dot(ridgeP.xz,vec2(.919,.39));
    vec2 gorgeUV=vec2(alongFall*.0127+crossfall*(.0018+.0032*strata.y),
      ridgeP.y*.0129+crossfall*.00271);
    vec2 footprint=max(abs(dFdx(gorgeUV)),abs(dFdy(gorgeUV)));
    vec3 erosion=valleyCut(gorgeUV,footprint,strata);
    vec2 quarry=vec2((alongFall-.17*crossfall)*.016,
      (ridgeP.y-crossfall*(.063+.113*strata.x))*.016+alongFall*(.0055+.0068*strata.y));
    float quarryAA=max(length(dFdx(quarry)),length(dFdy(quarry)));
    vec4 blocks=valleyBeds(quarry,erosion.z,quarryAA);
    float fine=winterNoise(gorgeUV*vec2(4.28,5.91)+vec2(9.31,2.77));
    float mantle=winterNoise(gorgeUV*vec2(.74,.46)+vec2(.14,7.31));
    float breakout=smoothstep(.27,.68,.62*mantle+.38*erosion.z);
    float resolvable=1.-smoothstep(.074,.26,max(footprint.x,footprint.y));
    vec2 faultUV=vec2(alongFall*.018+ridgeP.y*.0061,
      (ridgeP.y-crossfall*(.053+.097*strata.x))*.020-alongFall*.0042)*1.78;
    float faultAA=max(length(dFdx(faultUV)),length(dFdy(faultUV)));
    vec3 plane=rockFaces(faultUV,faultAA);
    // Weathered snow and the chute floor bury the rest of a fault.
    // Only parts of the face turn dark; a whole angular cell never
    // becomes a separate tile across a snowfield.
    float edgeExposed=smoothstep(.27,.64,1.-n.y)*(.18+.82*breakout)
      *(1.-.74*erosion.x);
    plane.x=mix(.52,plane.x,.52+.16*edgeExposed);
    plane.y*=.23+.77*edgeExposed;
    float fractures=blocks.y*.37+blocks.w*.62+.77*plane.y;
    float cleft=clamp(.36*erosion.y*breakout+.53*fractures,0.,1.);
    float ledged=blocks.z*(.35+.65*erosion.z);
    float eroded=(.024+.047*erosion.z)*smoothstep(.08,.85,ridgeCover);
    // Keep the curvature broad. The cutouts are weathered pockets in
    // the face instead of columns or bands of bright artificial relief.
    float depth=12.4*(erosion.z-.5)-10.5*erosion.x*(.24+.76*breakout)+3.7*blocks.x-3.6*cleft;
    rel=normalize(mix(n,winterNormal(n,ridgeP,depth),.52));
    float direct=smoothstep(-.16,.88,dot(rel,sunDir));
    float sheer=1.-max(0.,.82*n.y+.18*rel.y);
    float broadened=smoothstep(.15,.55,erosion.x)*breakout;
    float drift=smoothstep(.30,.75,.25*plane.x+.44*mantle+.13*erosion.z+.18*fine);
    float shelter=.072*broadened+.082*ledged+eroded+.237*(drift-.43);
    float retainedSlope=1.-sheer+shelter-.10*cleft+.25*(rangeWinter-.65);
    retained=smoothstep(.34,.68,retainedSlope+.083*(fine-.5)*resolvable);
    vec3 incisionStone=mix(darkBed,paleBed,.17+.51*plane.x+.23*erosion.z+.09*blocks.x);
    float grey=dot(incisionStone,vec3(.29,.53,.18));
    // No golden grazing edge from multiplying the already warm upper
    // snow by the light. Sun still lights the broad faces, not a single
    // sharp triangle, with sunset handled by the real normal below.
    incisionStone=mix(incisionStone,grey*vec3(.875,.966,1.09),.43);
    bed=incisionStone*(.65+.36*direct+.12*ledged-.42*cleft
      +.29*(plane.x-.5)+.19*(fine-.5)*resolvable);
    snowShade=mix(vec3(.655,.747,.862),vec3(.88,.919,.968),direct);
    snowShade*=.899+.072*erosion.z+.081*broadened-.071*cleft*edgeExposed
      +.047*(plane.x-.5)+.12*(fine-.5)*resolvable;
  #endif
  #if defined(FINISH_APRON_ROCK) && !defined(DISTANCE_FOG)
    // The pale parallel folds beside the Vento towers are in the old
    // world-distance ring. Only re-dress that existing side face. Its
    // normals, transparency, silhouette and time/weather are untouched.
    vec3 sideRay=normalize(ridgeP-finishApronCenter);
    float sideAz=atan(sideRay.x,-sideRay.z),sideAlt=asin(sideRay.y);
    float finishSide=smoothstep(1.065,1.163,sideAz)*(1.-smoothstep(1.43,1.559,sideAz))
      *smoothstep(.026,.088,sideAlt)*(1.-smoothstep(.237,.318,sideAlt));
    if(finishSide>.001){
      vec2 chart=vec2(dot(ridgeP.xz,vec2(.17,.96))*.109,(ridgeP.y-.093*ridgeP.z)*.129);
      float px=.155*max(length(dFdx(chart)),length(dFdy(chart)));
      // Fissures lose their throw across adjacent rock and under snow. An
      // unbroken joint running to the skyline would read as another stripe.
      vec2 fault=vec2(18.*(mass-.5)+6.*(chip-.5),12.*(shelf-.5)+8.*(channel-.5));
      vec4 cliff=finishStone(chart+fault,px);
      float breaks=smoothstep(.26,.72,winterNoise(chart*vec2(.184,.258)+vec2(5.91,1.24)));
      float joint=cliff.y*(.29+.71*breaks);
      float tone=clamp(cliff.x+.17*(chip-.5)+.16*(mass-.5)+.10*(breaks-.5),0.,1.);
      vec3 mineral=mix(darkBed*.89,paleBed*.88,smoothstep(.23,.76,tone));
      mineral*=.81+.27*tone+.23*cliff.z-.44*joint;
      mineral=mix(mineral,vec3(.91,.96,1.02)*dot(mineral,vec3(.3,.56,.14)),.49);
      float ledgeExposure=smoothstep(.31,.64,n.y)*(.59+.41*ledge);
      float pockets=(.18+.33*ledgeExposure+.24*cliff.z+.23*channel)*(.89+.22*cliff.x);
      float crust=(1.-smoothstep(.22,.62,joint))*smoothstep(.38,.76,chip+.17*channel);
      float rest=clamp(pockets+.20*crust,.14,.81);
      vec3 chalk=mix(vec3(.690,.765,.858),vec3(.904,.928,.959),.45+.40*shade);
      chalk*=.92+.17*cliff.x+.09*cliff.z-.12*joint;
      bed=mix(bed,mineral,finishSide);
      snowShade=mix(snowShade,chalk,finishSide);
      retained=mix(retained,rest,finishSide);
    }
  #endif
  #ifdef CARVED_RANGES
    // The same photographed cliff as beside the piste, at the size of a mountain face; snow keeps to its cracks.
    vec3 peakDx=dFdx(ridgeP),peakDy=dFdy(ridgeP);
    vec2 backwards=vec2(ridgeP.x,ridgeP.z+rangeRidgeMid);
    float upperWall=smoothstep(.37,.79,backwards.y/max(1.,length(backwards)));
    vec3 oldStone=bed;
    float oldDrift=retained;
    if(upperWall<.999){
      float peakNear=scanned(ridgeP,peakDx,peakDy,n,.0061).r;
      float peakWide=scanned(ridgeP+170.,peakDx,peakDy,n,.0017).r;
      oldStone=bed*mix(1.,peakNear,.75)*mix(1.,peakWide,.6);
      oldDrift=clamp(retained+1.5*retained*(1.-retained)*(.95-peakNear),0.,1.);
    }
    if(upperWall>.001){
      float chip=outcropGrain(ridgeP,peakDx,peakDy,n,.0217);
      float bulk=outcropField(ridgeP,n,.0057);
      float joints=outcropField(ridgeP+vec3(173.,313.,91.),n,.0127);
      float seam=(1.-smoothstep(.029,.118,abs(joints-.47+.39*(bulk-.49))))*smoothstep(.21,.63,bulk);
      float resolved=1.-smoothstep(4.3,16.,max(length(peakDx),length(peakDy)));
      float faceCut=smoothstep(.15,.77,.63*bulk+.37*chip);
      vec3 friable=bed*(.86+.29*faceCut-.29*seam+.26*(chip-.5)*resolved);
      float cleftSnow=smoothstep(.32,.70,.64*bulk+.36*joints)*(.33+.67*n.y);
      float protectedSnow=clamp(retained+.33*retained*(1.-retained)*(cleftSnow-.48),0.,1.);
      oldStone=mix(oldStone,friable,upperWall);
      oldDrift=mix(oldDrift,protectedSnow,upperWall);
    }
    bed=oldStone;retained=oldDrift;
  #endif
  vec3 face=mix(bed,snowShade,retained);
  face*=mix(vec3(1.),vec3(.53,.65,.84),crossingShade(ridgeP,sunDir));
  face*=mix(.92,1.,smoothstep(.27,.64,ridgeCover))*ridgeLight;
  face=mix(face,face*vec3(.81,.91,1.06),ridgePhase.z*.78);
  #ifndef DISTANCE_FOG
    if(nightDayStyle.x>.5){
      float light=smoothstep(-.13,.67,dot(rel,sunDir));
      float edge=smoothstep(.28,.87,ridgeCover);
      vec3 shadow=face*vec3(.64,.78,.99);
      vec3 silver=face*vec3(.91,1.09,1.33)+vec3(.014,.028,.049)*mix(.38,1.,retained);
      face=mix(shadow,silver,light*(.59+.41*edge));
    }else if(nightDayStyle.y>.001){
      // Genuine world normals distinguish the sunset-facing wall from
      // the blue lee slope, independent of where the rider is looking.
      float faceHigh=smoothstep(.27,.78,ridgeCover);
      vec3 cool=face*vec3(.63,.79,1.02);
      #ifdef CARVED_RANGES
        float litWest=smoothstep(-.098,.89,dot(normalize(mix(n,rel,.19)),sunDir));
        vec3 warm=face*vec3(1.17,1.04,.87)+vec3(.058,.030,.012)*faceHigh;
      #else
        float litWest=smoothstep(-.081,.75,dot(rel,sunDir));
        vec3 warm=face*vec3(1.27,1.035,.77)+vec3(.131,.051,.015)*faceHigh;
      #endif
      face=mix(face,mix(cool,warm,litWest),nightDayStyle.y*(.57+.43*faceHigh));
    }
  #endif
  vec3 footFace=face;
  float twilight=ridgePhase.x*ridgeAir.w;
  float crease=smoothstep(.34,.63,shade)*smoothstep(.50,.90,ridgeCover);
  #ifdef CARVED_RANGES
    // A low sun spreads its warmth across a facing ridge. Sparse
    // relief and thin roof triangles cannot form an isolated lamp rim.
    crease=smoothstep(.15,.77,dot(n,sunDir))*smoothstep(.29,.73,ridgeCover);
    face*=mix(vec3(1.),mix(vec3(.83,.91,1.05),vec3(1.105,1.047,.94),crease),twilight*.63);
    face+=airGlow*crease*twilight*.035;
  #else
    face*=mix(vec3(1.),mix(vec3(.78,.88,1.06),vec3(1.22,1.06,.86),crease),twilight*.72);
    face+=airGlow*crease*twilight*.14;
  #endif
  float shoulder=smoothstep(-.065,.12,elevation);
  vec3 valleyAir=mix(airColour,airGlow,twilight*(1.-shoulder)*.17);
  #ifndef DISTANCE_FOG
    if(nightDayStyle.x>.5)
      valleyAir=mix(valleyAir,vec3(.080,.147,.265),.33+.19*(1.-shoulder));
    else if(nightDayStyle.y>.001)
      valleyAir=mix(valleyAir,valleyAir*vec3(.63,.82,1.15),nightDayStyle.y*(1.-shoulder)*.57);
  #endif
  #ifdef CARVED_RANGES
    vec2 compass=vec2(ridgeP.x,ridgeP.z+rangeRidgeMid);
    float lee=smoothstep(.24,.89,compass.y/max(1.,length(compass)));
    float crown=smoothstep(.24,.76,ridgeCover);
    float middleBand=smoothstep(.78,.86,depthBand.y);
    float gap=smoothstep(1220.,3650.,travel);
    vec3 highAir=mix(valleyAir,airColour*vec3(.96,1.015,1.068),gap*.63);
    valleyAir=mix(valleyAir,highAir,lee*crown);
    distanceHaze=mix(distanceHaze,clamp(distanceHaze+mix(.062,-.114,middleBand)*crown,0.,.94),lee);
  #endif
  vec3 color=mix(face,valleyAir,distanceHaze);
  // Distant wash is muted rather than glowing like a sheet of nearby snow.
  float day=smoothstep(.39,.84,ridgeLight);
  color*=mix(.89,(.75+.12*shoulder+.10*ridgeCover),day);
  // Dissolve the base into the old valley instead of putting a painted
  // rectangle across it. The steep upper ridges remain individually lit.
  float veil=pow(smoothstep(.13,.91,ridgeCover),1.24)*smoothstep(-.16,.082,elevation)
    *mix(.37,1.,shoulder);
  float footVeil=veil;
  // Where the old horizon has only sky, keep the foreground land mass
  // optically continuous. Otherwise a strip of brightly lit sky can show
  // *through* a foothill and make its crest appear to float.
  float az=atan(ray.x,-ray.z),alt=asin(clamp(elevation,-1.,1.));
  // The same part of the range the sky draws here.
  vec2 classic=vec2(1.-abs(1.-mod(.5+rangeTurn.x*(az+rangeTurn.y)/3.769911,2.)),.5+(alt*1.14+.043)/1.413716);
  float behind=texture2D(horizonMap,clamp(classic,.001,.999)).a*.44+
    texture2D(horizonMap,clamp(classic+vec2(.0,.034),.001,.999)).a*.31+
    texture2D(horizonMap,clamp(classic-vec2(.0,.034),.001,.999)).a*.25;
  #ifdef CARVED_RANGES
    // A rear-facing ray is outside the photograph. The left and right
    // clamped atlas texels are unrelated; using them across atan's
    // uphill wrap put a vertical glass-like step through the mountains.
    behind*=1.-smoothstep(.394,.50,abs(az)/3.769911);
  #endif
  float clearGap=1.-smoothstep(.18,.91,behind);
  float grounded=smoothstep(.14,.60,ridgeCover)*smoothstep(-.083,.051,elevation);
  veil=max(veil,grounded*clearGap*(.69+.17*twilight));
  // A shallow relief layer crossing an already solid postcard peak
  // must not paint a detached blue rim across it. Feather the nearer
  // profile at the overlap only; retain stand-alone silhouettes, the
  // distinct far ring and the original underlying valley fade.
  float panoOverlap=smoothstep(.34,.88,behind);
  float nearBand=smoothstep(.78,.85,depthBand.y);
  veil*=1.-panoOverlap*(.25+.68*nearBand)*smoothstep(-.075,-.022,alt);
  if(alt<-.071){
    float visual=smoothstep(-.121,-.071,alt);
    float legacyHaze=clamp(depthBand.x+travel*.000074+.21*(1.-smoothstep(.27,.91,ridgeCover)),0.,.89);
    vec3 original=mix(footFace,air,legacyHaze)*mix(.91,(.54+.19*shoulder+.12*ridgeCover),day);
    color=mix(original,color,visual);veil=mix(footVeil,veil,visual);
  }
  #ifndef DISTANCE_FOG
    // Paint the real lower faces with the air in front of them, rather
    // than merely turning them transparent over a different old range.
    // Keep the outer contour mask; decay gradually as it meets the basin.
    float basin=1.-smoothstep(.17,.65,ridgeCover);
    float valleyDepth=(1.-smoothstep(-.135,.045,elevation))*.27;
    float settle=clamp(basin*.92+valleyDepth,0.,.97);
    vec3 footAir=mix(basinColour,airColour,
      mix(.23,.39,smoothstep(900.,3600.,travel)));
    footAir=mix(footAir,air*vec3(.65,.76,1.0),ridgePhase.z*.71);
    color=mix(color,footAir,settle);
    float groundedFoot=smoothstep(.045,.29,ridgeCover)
      *(1.-smoothstep(.54,.79,ridgeCover));
    // Do not re-introduce an overlay where the old opaque panorama
    // already provides a complete foot behind this layer.
    veil=max(veil,groundedFoot*.65*(1.-.90*smoothstep(.38,.96,panoOverlap)));
    // On the two exposed valley approaches match the same soft foot used
    // by the pano, rather than leaving a separately coloured mesh sheet.
    float valleyPool=rockFootFog*fadingRockFoot(alt,az);
    color=mix(color,footAir,valleyPool*(.77-.39*smoothstep(.28,.88,ridgeCover)));
    veil*=1.-valleyPool*(.83-.42*smoothstep(.28,.88,ridgeCover));
  #endif
  #ifdef CARVED_RANGES
    // The back of the range is terrain too, not a translucent mountain
    // cutout pasted on the sky. Keep the basin overlap, use optical
    // rock color and depth for the upper, solid part of its faces.
    vec2 radial=vec2(ridgeP.x,ridgeP.z+rangeRidgeMid);
    float downBack=smoothstep(.43,.87,radial.y/max(1.,length(radial)));
    float backRoof=smoothstep(.39,.81,ridgeCover)*smoothstep(-.106,.037,elevation);
    veil=mix(veil,max(veil,.963*backRoof/depthBand.y),downBack);
  #endif
  if(veil<.009)discard;
  #ifndef DISTANCE_FOG
    // A material on the existing lower slopes. Anchor it in world space
    // so wooded patches do not wander with the skier or the clouds.
    float lowAngle=smoothstep(-.163,-.103,alt)*(1.-smoothstep(.022,.103,alt));
    float under=1.-smoothstep(farValley.z-38.,farValley.z+59.,ridgeP.y);
    float ledges=smoothstep(.063,.235,ridgeCover)*(1.-smoothstep(.43,.65,ridgeCover));
    float rooted=lowAngle*under*ledges*(.36+.64*smoothstep(.22,.74,n.y));
    #ifdef CARVED_RANGES
      float treeHeight=farValley.z-18.+44.*winterNoise(ridgeP.xz*.0021);
      float timberLine=(1.-smoothstep(treeHeight,treeHeight+44.,ridgeP.y))
        *smoothstep(.072,.27,ridgeCover)*(1.-smoothstep(.45,.68,ridgeCover));
      rooted=max(rooted,timberLine*(.51+.49*smoothstep(.23,.65,n.y))
        *smoothstep(-.14,-.06,alt)*(1.-smoothstep(.060,.173,alt)));
    #endif
    float flats=lowAngle*under*(1.-smoothstep(.24,.51,ridgeCover));
    vec2 map=vec2(dot(ridgeP.xz,vec2(.72,.42))*.0039+.00085*ridgeP.y,
      dot(ridgeP.xz,vec2(-.43,.75))*.0037+.00151*ridgeP.y);
    float through=(1.-.35*distanceHaze)*(1.-.24*ridgeAir.z);
    vec2 stamps=vec2(dot(ridgeP.xz,vec2(.151,.025)),.151*ridgeP.y+.046*ridgeP.z);
    color=valleyLand(color,map,stamps,rooted,flats,through,ridgePhase.z);
  #endif
  #if ALPINE_PRESET == 1
    if(wetBackdropStyle.x<.5){
    float under=1.-smoothstep(alpineInversion-24.,alpineInversion+66.,ridgeP.y);
    float profile=inversionCoverage(alt,inversionEdge());
    float farEnough=smoothstep(510.,1480.,travel);
    float blanket=max(under*.61,profile)*farEnough*smoothstep(-.31,-.155,alt);
    vec3 mist=mix(vec3(.735,.806,.873),vec3(.83,.86,.882),smoothstep(970.,3300.,travel));
    mist=mix(mist,vec3(.291,.381,.52),alpinePolar*.86);
    color=mix(color,mist,blanket*.90);
    }
  #elif ALPINE_PRESET == 3
    float crest=smoothstep(.026,.221,elevation)*smoothstep(.32,.81,ridgeCover);
    float facing=smoothstep(.10,.69,dot(n,sunDir));
    float turn=1.-smoothstep(.31,1.36,length(normalize(ray)-sunDir));
    float reach=crest*(.30+.70*facing)*(.48+.52*turn)*(1.-alpinePolar);
    vec3 warmed=color*vec3(1.20,1.045,.72)+vec3(.16,.038,.004);
    color=mix(color,warmed,reach*.94);
  #endif
  float valleyCloud=valleyRibbon(az,alt);
  if(valleyCloud>.001)color=mix(color,mix(airColour,vec3(.88,.915,.94),.44),valleyCloud);
  #if defined(DISTANCE_FOG) || ALPINE_PRESET == 1
    if(wetBackdropStyle.x>.5){
      float clearing=0.;
      if(depthBand.y>.83)clearing=breakOnSlope(ridgeP,rel,sunDir);
      vec3 pointed=mix(color,color*vec3(1.17,1.02,.79)+vec3(.213,.124,.040),clearing*.89);
      vec3 aim=normalize(ray);
      vec4 inCloud=wetLayers(aim,travel);
      vec3 wetColor=wetBackdropShade(pointed,aim,travel,1.,inCloud);
      #ifdef DISTANCE_FOG
        // Keep the old obscured range foot under the soft cloud volume.
        // This retains land mass without a boundary of dark photo/rings.
        float slope=smoothstep(-.11,.25,elevation);
        vec3 wash=mix(stormFog*vec3(.944,.955,.965),stormFog,
          .24+.43*smoothstep(1050.,3350.,travel)+.23*slope);
        wash=mix(wash,airColour,.07+.08*slope);
        vec3 lower=mix(wash,color,stormTransmission(ray));
        float blend=mix(.39,1.,smoothstep(-.155,.073,alt));
        wetColor=mix(lower,wetColor,blend);
      #endif
      float leeward=(1.-.90*inCloud.x)*(1.-.94*inCloud.y);
      color=wetColor+vec3(.139,.089,.035)*clearing*leeward;
    }
  #endif
  color=livingRangeLight(color,ridgeP);
  color=farFaceLife(color,ridgeP,ridgeCover,n,sunDir,cameraPosition);
  #ifdef DISTANCE_FOG
    if(wetBackdropStyle.x<.5){
    // At true range distances storm air transmits very little surface
    // detail. Keep layer separation in the scattered light, never by
    // retaining the contrast of further-away rock through the mist.
    float spread=smoothstep(1050.,3350.,travel);
    float slope=smoothstep(-.11,.25,elevation);
    vec3 lowAir=stormFog*vec3(.944,.955,.965);
    vec3 wash=mix(lowAir,stormFog,.24+.43*spread+.23*slope);
    wash=mix(wash,airColour,.07+.08*slope);
    color=mix(wash,color,stormTransmission(ray));
    }
  #endif
  #if ALPINE_PRESET == 2
    if(wetBackdropStyle.x<.5)color=behindStormDeck(color,az,alt);
  #endif
  #if defined(DISTANCE_FOG) || ALPINE_PRESET == 1
    color=saturatedValleyAir(color,normalize(ray));
  #endif
  #ifndef DISTANCE_FOG
    #if ALPINE_PRESET != 1
      float basinFoot=1.-smoothstep(.17,.69,ridgeCover);
      color=mix(color,basinAir,basinSight(normalize(ray))*(.21+.51*basinFoot));
    #endif
    color=summitCloudWash(color,normalize(ray),travel);
  #endif
  gl_FragColor=vec4(color,veil*depthBand.y);
}`
function distantGeometry(c,layer,profile,landmark,carve){
  const [relief,spurs,crest,tilt]=profile.range,n=288,rows=11
  const p=[],cover=[],idx=[]
  const floorY=c.middle(0),length=c.length
  const seed=c.m.seed*37+(layer?730:252)
  const turn=facing(c)
  const wave=(u,steps,id)=>{
    u=turn.x*(u+turn.y/2/PI)
    const k=Math.floor(u*steps),v=u*steps-k
    const hash=i=>hashR(seed+id+((i%steps+steps)%steps)*27)
    return mix(hash(k),hash(k+1),v*v*(3-2*v))
  }
  // Each band is a real wide ring around the course, not something fixed
  // to the camera. Spurs, saddles, exposed faces and the backslope carry
  // distinct world-space positions. The second band sits well behind it.
  const rx=(layer?2060:1070)+.075*length,rz=(layer?1710:890)+.56*length
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++){
    const az0=i/n,row=j/(rows-1)
    const sector=(az0-.5)/.213
    // A monotone map with a matching slope at each shoulder edge.
    // Nearly twice as many existing columns across the rear heads.
    const a=carve&&Math.abs(sector)<1?az0-.094*sector*(1-sector*sector)**2:az0
    const phase=a*PI*2
    const focus=carve?smooth(.49,.99,-Math.cos(phase)):0
    const t=row-.23*focus*(row-.50)*(1-4*(row-.50)**2)
    const bulk=wave(a,spurs,12),crestAt=.44+.18*(wave(a,9,31)-.5)
    const err=wave(a,29,96)-.5
    const r=.883+t*.244+.08*(bulk-.5)+.03*err
    const sideWarp=tilt*.102*(t-.39)*Math.sin(phase*3.0+1.74)
    const rearward=carve?smooth(.50,.99,-Math.cos(phase)):0
    const reach=1+(layer?.075:-.145)*rearward
    const x=reach*rx*r*Math.sin(phase+sideWarp),d=length*.53+reach*rz*r*Math.cos(phase+sideWarp)
    const localY=c.middle(clamp(d,0,length))
    const y0=mix(localY,floorY,.47)-102-(layer?48:0)
    const left=smooth(.0,crestAt,t),right=1-smooth(crestAt,1,t)
    const face=t<crestAt?Math.pow(left,.60+.31*tilt):Math.pow(right,.70)
    const peaks=Math.pow(.16+.84*wave(a+.014*(t-.5),spurs*2,22),crest)
    const couloir=1-smooth(.036,.112,Math.abs(wave(a+.022*t,spurs*6,147)-.44))
    const mass=.31+.22*bulk+.52*peaks+.17*(wave(a,spurs*6,51)-.5)-.12*couloir
    const crag=face*(12+28*wave(a+.045*t,spurs*9,132))+
      (wave(a+t*.061,spurs*13,144)-.49)*33*face*face
    // A real shallow saddle, rather than a view-dependent cutout, keeps
    // the older signature pinnacles visible above these shoulders.
    const bearing=Math.atan2(x,d-Math.min(204,.17*length))
    const apart=landmark?Math.abs(turn.x*(bearing+turn.y)-landmark[0]):0
    const saddle=landmark?1-landmark[2]*(1-smooth(.019,landmark[1],apart)):1
    let y=y0+face*(relief*(layer?2.18:1.51)*mass+crag)*saddle
    if(carve){
      // Render-only incised gullies break the rounded crowns of the
      // original two rings. Counts, azimuth, radius and all the original
      // landmark clearance stay fixed. Wet optics retain the old mesh.
      const rib=wave(a+t*.012,spurs*5,201),minor=wave(a-.011*t,spurs*9,249)
      const fork=wave(a+t*.028,spurs*3,285)
      const cut=1-smooth(.065,.244,Math.abs(rib-.44+.12*(minor-.5)))
      const divide=smooth(.27,.81,fork)
      const fall=face*(.37+.63*face)
      const tuck=(.49+.51*bulk)*(layer?.91:1)
      y+=fall*saddle*tuck*(46*(divide-.37)-76*cut+27*(minor-.46))
      // M21: take ice-cut saddles out of the old uphill bowls, along
      // the same mountain coordinates regardless of the viewing angle.
      // M19's forward profiles, the basin foot and atlas anchors stay.
      const rear=smooth(.38,.90,-Math.cos(phase+sideWarp))
      if(rear>.001){
        const trough=(u,count,id)=>{
          const p=u*count,k=Math.floor(p),v=p-k
          const h=hashR(seed+id+((k%count+count)%count)*91)
          const seam=.24+.51*h
          return 1-smooth(.026,.143+.083*h,Math.abs(v-seam))
        }
        const g=trough(a+.019*t,spurs*5+4,117)
        const spurCut=trough(a-.012*t,spurs*9+3,307)
        const drainage=.39+.61*wave(a+.032*t,spurs*4+1,422)
        y-=rear*saddle*face*(.52+.48*face)*relief
          *(g*(.18+.32*drainage)+.105*spurCut*drainage)
        // Lengthen the lee buttress where there is a real rock face,
        // and cut its drainage clear into the upper ridge. Two distinct
        // depths, not copies of the same cloud/silhouette.
        const head=smooth(.39,.76,wave(a+.015*t,spurs*2+1,536))
        const gash=1-smooth(.047,.19,Math.abs(wave(a-.019*t,spurs*5+2,591)-.49))
        const climb=face*rear*saddle*smooth(.08,.51,t)*(1-smooth(.67,.96,t))
        const shoulder=hashR(seed+425)>.52?-.028:.036
        const central=1-smooth(.035,.31,Math.abs(a-.50-shoulder))
        const massHeight=(layer?205:156)+.045*length
        y+=climb*(head*(64+massHeight*central)-gash*(layer?90:71))
        const mainWall=central*(.54+.46*head)*(1-.73*gash)
        y+=climb*mainWall*((layer?83:105)+.034*length)
        // An irregular skyline above the couloirs. Carry big cuts from the
        // summit into a few side gullies; cut a crooked bench on the face.
        // The two ranges use different erosion seeds and contours.
        const cornice=wave(a+.009*t,spurs*7+13,782)
        const rockfall=wave(a-.024*t,spurs*11+3,863)
        const divide=trough(a+.031*t+.006*(rockfall-.5),spurs*5+8,932)
        const nick=trough(a-.011*t,spurs*12+7,1107)
        const ribs=wave(a+.021*t,spurs*4+11,1297)
        const roof=smooth(.23,.55,t)*(1-smooth(.66,.91,t))
        const lee=rear*saddle*face
        const slice=(.59+.41*cornice)*roof*divide
        y+=lee*relief*(roof*.18*(ribs-.41)-(.26*slice+.107*nick*roof+.069*rockfall*divide))
      }
      if(!layer&&c.m.id==='boreal'&&c.route===0){
        // The polar forward bowl above North Star is on this existing
        // nearer ring, not the photographed peak or the aurora.
        const bearing=Math.atan2(Math.sin(phase+sideWarp),Math.cos(phase+sideWarp))
        const fold=1-smooth(.012,.052,Math.abs(bearing-.142-.046*(t-.42)))
        const snip=1-smooth(.014,.037,Math.abs(bearing-.209+.031*(t-.42)))
        y-=face*face*relief*(.19*fold+.086*snip)
      }
    }
    p.push(x,y,-d)
    cover.push(Math.pow(face,.65))
    if(j>0){
      const q=(i+1)%n,row=j*n,prev=row-n
      idx.push(prev+i,row+q,row+i,prev+i,prev+q,row+q)
    }
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('cover',new T.Float32BufferAttribute(cover,1))
  g.computeVertexNormals()
  return g
}
function distantRanges(root,c,assets,storm,forecast,farAir,nightArt,wetBackdrop,cloud){
  const style=resortCharacter[c.m.id],grouped=group(root)
  const tone=(id)=>new T.Color(id).convertLinearToSRGB()
  const weather=c.m.weather
  const profile=airFrame(c)
  const mist=tone((c.m.light||lightSets[weather])[2])
  const air=tone(style.air).lerp(mist,weather===3?.68:weather===5?.67:.37)
  const keyLight=tone(style.sun).lerp(tone((c.m.light||lightSets[weather])[5]),.43)
  const carve=wetBackdrop.wetBackdropStyle.value.x===0
  const apron=finishApron(c)
  const apronCenter=apron>0?vec(c.center(apron),c.middle(apron)+1.8,-apron):null
  const landmark={ildervale:[-.06,.31,.66],sereclast:[.0,.39,.52],vambril:[.001,.217,.49],thimbrake:[.076,.23,.39],purliven:[-.064,.27,.42],isvel:[-.018,.235,.64],karnvoss:[.037,.239,.63]}[c.m.id]
  for(const layer of [1,0]){
    // Draw above the skydome but before transparent netting and effects.
    const material=new T.ShaderMaterial({vertexShader:distantVS,fragmentShader:distantFS,defines:{...(storm?{DISTANCE_FOG:1}:{}),...(apronCenter?{FINISH_APRON_ROCK:1}:{}),...(carve?{CARVED_RANGES:1}:{}),...forecast.defines},depthWrite:true,depthTest:true,side:T.FrontSide,
      blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
      // Source-over preserves the opaque background in the framebuffer;
      // partial crest coverage is not transparency of the rendered world.
      blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
      uniforms:{
        ...storm,...forecast.uniforms,...farAir,...wetBackdrop,...cloud,...sunShade(c).uniforms,nightDayStyle:nightArt.nightDayStyle,grain:{value:assets.noise},horizonMap:{value:assets.range},rangeTurn:{value:facing(c)},darkBed:{value:tone(style.stone[0])},paleBed:{value:tone(style.stone[1])},
        air:{value:air},keyLight:{value:keyLight},sunDir:{value:forecast.sun},
        ...(apronCenter?{finishApronCenter:{value:apronCenter}}:{}),
        ...(carve?{rockScan,rangeRidgeMid:{value:.53*c.length}}:{}),
        basinColour:{value:mist},rangeWinter:{value:winterCap[c.m.id]??.70},
        rockFootFog:{value:distantBasin[c.m.id]??0},snowDomeRelief:{value:c.m.id==='thimbrake'?1:0},
        ridgeAir:{value:profile.look},ridgePhase:{value:profile.phase},airGlow:{value:profile.warm},
        airColour:{value:air.clone().lerp(profile.haze,.44)},farValley:{value:farValleyFrame(c)},
        ridgeLight:{value:weather===5?.39:weather===3?.84:weather===2||weather===4?.87:.94},
        strata:{value:new T.Vector4(...style.joints)},depthBand:{value:new T.Vector3(
          (layer?.47:.27)+(weather===3?.13:0),layer?.77:.86,clamp(c.m.snow/62)+(weather===3?.20:0))}
      }})
    const ridge=new T.Mesh(distantGeometry(c,layer,style,landmark,carve),material)
    Object.assign(material.uniforms,layer?{faceHead:{value:new T.Vector4(0,0,0,0)},faceFoot:{value:new T.Vector4()}}:releaseLine(ridge.geometry))
    ridge.frustumCulled=false;ridge.renderOrder=layer?91:92
    ridge.name=layer?'Far ridge relief':'Outer ridge relief'
    if(!layer&&wetBackdrop.wetBackdropStyle.value.x>.5){
      // Select a point on the existing nearer range's forward roof,
      // preserving a physically attached pool of light as the eye moves.
      const positions=ridge.geometry.attributes.position
      const across=forecast.sun.x<0?22:266
      wetBackdrop.wetSunSlope.value.fromBufferAttribute(positions,4*288+across)
    }
    grouped.add(ridge)
  }
  return grouped
}
// The Ember Bowl is a real, distant topographic crown. Neither physics
// nor any occupied terrain can query this mesh. The old postcard is
// retired only at this bearing in the new premium fair-weather path.
function calderaFrame(c){
  const span=c.length
  // Keep the broken lip beyond the finish on the longer traverses as well.
  return vec(78,c.middle(span)-116,-Math.max(span*.71+1370,span+675))
}
const calderaVS=`
attribute vec3 lavaChart;
varying vec3 lavaP,lavaN,lavaZone;
void main(){
  lavaP=position;lavaN=normal;lavaZone=lavaChart;
  vec4 vp=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*vp;
  gl_Position.z=gl_Position.w*(.999995+.0000047*(1.-exp(-length(vp.xyz)*.00047)));
}`
const calderaFS=`
uniform sampler2D grain;
uniform vec3 sunDir,calderaSun;
uniform float calderaNight;
varying vec3 lavaP,lavaN,lavaZone;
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
  float seen=1.-smoothstep(.78,1.025,lavaZone.x);
  if(seen<.004)discard;
  vec3 n=normalize(lavaN);
  if(n.y<0.)n=-n;
  float light=smoothstep(-.33,.79,dot(n,sunDir));
  vec3 px=dFdx(lavaP),py=dFdy(lavaP);
  float plate=outcropGrain(lavaP,px,py,n,.029);
  float granules=outcropGrain(lavaP+vec3(83.,217.,51.),px,py,n,.096);
  float ribs=outcropField(lavaP,n,.0096);
  float scoria=outcropField(lavaP+vec3(-32.,551.,653.),n,.0307);
  float resolveRock=1.-smoothstep(.24,1.21,.045*max(length(px),length(py)));
  // The same two mapped grains bend illumination on the short rock
  // faces; no extra lookup, thin bright stripe or negative-lit edge.
  float relief=5.8*(plate-.49)+2.1*(granules-.50)+2.6*(scoria-.49);
  vec3 alongX=cross(py,n),alongY=cross(n,px);
  float area=dot(px,alongX);
  vec3 grade=(alongX*dFdx(relief)+alongY*dFdy(relief))*sign(area);
  grade*=min(1.,abs(area)*.52/max(.001,length(grade)));
  vec3 litNormal=abs(area)>.001?normalize(abs(area)*n-grade):n;
  light=mix(light,smoothstep(-.36,.78,dot(litNormal,sunDir)),.68*resolveRock);
  // Bent cooling joints extend down the face on individual ribs. They
  // peter out in scree and never form closed contour lines around snow.
  vec3 local=lavaP-calderaCentre;
  float across=(atan(local.x,-local.z)*.159154943+.5)*43.
    +local.y*.00167+.63*(ribs-.5);
  float bedId=mod(floor(across),43.);
  float split=winterHash(vec2(bedId+1.23,4.41));
  float aa=min(.16,.024+fwidth(across)*.52);
  float joint=1.-smoothstep(.025,.066+aa,abs(fract(across)-(.24+.48*split)));
  float stop=smoothstep(.38,.79,.61*scoria+.39*ribs)*smoothstep(.25,.76,split);
  float seam=joint*stop*resolveRock;
  float chips=.29*ribs+.26*scoria+.36*plate+.09*granules;
  float rib=lavaZone.y;
  // Snow depends mainly on slope and shelter. Finer scoria only mottles
  // the margin; geology shows through the ribs, not drawn around them.
  float floorFrost=.038*smoothstep(.36,.77,scoria)*smoothstep(.26,.67,n.y);
  float hold=.50*n.y+.245*(1.-rib)+.133*ribs+.155*scoria+.069*plate-.107*lavaZone.z+floorFrost;
  float snow=smoothstep(.592,.786,hold);
  vec3 ash=mix(vec3(.142,.138,.141),vec3(.455,.402,.363),smoothstep(.16,.76,chips));
  ash*=.84+.33*light+.53*(plate-.49)*resolveRock+.40*(granules-.50)*resolveRock-.29*seam;
  vec3 chalk=mix(vec3(.594,.658,.741),vec3(.916,.908,.876),light);
  chalk*=.89+.20*scoria+.19*(plate-.49)*resolveRock+.10*(granules-.50)*resolveRock;
  ${emberBeds}
  vec3 rock=mix(ash,chalk,snow);
  rock*=mix(vec3(.92,.950,.99),calderaSun,light*.54);
  rock=mix(rock,rock*vec3(.44,.59,.81),max(calderaNight,.13*liveRange.y)*.72);
  rock=livingRangeLight(rock,lavaP);
  float dustAir=(1.-exp(-travel*.000109))*(.45+.69*smoothstep(.68,1.03,lavaZone.x));
  vec3 color=mix(rock,basinAir,dustAir);
  color=summitCloudWash(color,aim,travel);
  color=fumarole(color,aim,travel);
  gl_FragColor=vec4(color,seen);
}`
function buildCaldera(c,assets,sky,cloud){
  const centre=calderaFrame(c),positions=[],chart=[],index=[],segments=92
  // A cut-through near rim shows the bowl and the irregular opposite
  // crown even from below. Thick cooled lava ribs descend out of it.
  const radii=[.012,.117,.224,.292,.346,.394,.446,.523,.624,.740,.858,.953,1.035]
  const seed=c.m.seed
  const sample=(a,n,id)=>{
    const p=a*n,k=Math.floor(p),f=p-k
    const h=i=>hashR(seed+id+63*((i%n+n)%n))
    return mix(h(k),h(k+1),f*f*(3-2*f))
  }
  for(let j=0;j<radii.length;j++)for(let i=0;i<segments;i++){
    const r=radii[j],u=i/segments,a=u*2*PI
    const front=smooth(.27,.97,-Math.cos(a+.22))
    const breach=1-smooth(.145,.92,Math.abs(Math.atan2(Math.sin(a-3.06),Math.cos(a-3.06))))
    const curve=a+.17*r*Math.sin(3*a+1.1)+.066*r*Math.sin(8*a-.28)
    const shoulders=sample(u+r*.018,12,817)
    const strength=sample(u-.022*r,25,803)
    const dark=smooth(.24,.79,.56*strength+.29*sample(u+r*.066,37,397)+.15*shoulders)
    const rim=.404+.050*(shoulders-.50)+.021*Math.sin(5*a+1.71)
    const drift=47*Math.sin(a+.96)-31*Math.sin(2*a-.94)
    const crown=31*(sample(u+.037*r,47,114)-.51)
    const lip=1001-129*front-149*breach+92*(shoulders-.50)+drift+crown
    const inner=354+(lip-354)*smooth(.125,rim,r)
    const ribs=92*dark*smooth(.43,.60,r)*(1-smooth(.775,1.033,r))
    const apron=(1-smooth(rim,1.045,r))
    const outer=lip*Math.pow(apron,.89)+ribs
    let high=mix(inner,outer,smooth(rim-.028,rim+.052,r))
    const scarp=sample(u+.027*r,33,245),wash=sample(u-.014*r,62,655)
    high+=(35*(scarp-.5)+28*(wash-.46))*smooth(.21,.40,r)*(1-smooth(.80,1.033,r))
    high+=brokenFlank(curve,r,scarp);
    const reach=1+.090*shoulders+.043*Math.sin(a*3+.4)
    positions.push(centre.x+(1445+44*smooth(.55,1.03,r))*reach*r*Math.sin(curve),centre.y+high,
      centre.z-988*reach*r*Math.cos(curve))
    chart.push(r,dark,r<rim?.88:.05)
    if(j){
      const b=(j-1)*segments+i,next=(i+1)%segments,k=j*segments+i
      index.push(b,b-i+next,k,k,b-i+next,k-i+next)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('lavaChart',new T.Float32BufferAttribute(chart,3));geo.setIndex(index);geo.computeVertexNormals()
  const material=new T.ShaderMaterial({
    vertexShader:calderaVS,fragmentShader:calderaFS,side:T.DoubleSide,
    depthWrite:true,depthTest:true,
    blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    uniforms:{...cloud,...sky.shade.uniforms,rockScan,grain:{value:assets.noise},calderaCentre:{value:centre},
      calderaVent:{value:new T.Vector3().fromBufferAttribute(geo.attributes.position,7*segments+Math.round(.449*segments))},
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
  const lamps=night?.87:day&&day.day.hour===4?.38:m.weather===2?.45:m.weather===4?.22:0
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
    const profile=airFrame(course),stone=resortCharacter[m.id]??resortCharacter.vento
    const farAir=this.farAir=farAirFrame(course,profile)
    const nightArt=this.nightArt=nightArtFrame(course,storm)
    const wetArt=this.wetArt=wetBackdropFrame(course,storm,scene.fog)
    this.material=new T.ShaderMaterial({
      vertexShader:skyVS, fragmentShader:skyFS,
      defines:{...(storm?{DISTANCE_FOG:1}:{}),...(course.open?{OPEN_LAND:1}:{}),...(storm&&m.id==='cairn'?{CAIRN_UPHILL_AIR:1}:{}),...forecast.defines},
      depthWrite:false,depthTest:true,side:T.BackSide,
      uniforms:{...storm,...forecast.uniforms,...farAir,...nightArt,...wetArt,...shade.uniforms,farCrests:{value:null},rangeMap:{value:assets.range},phoneWinterMap:{value:null},
        phoneSnowTint:{value:vec(w===5?.33:.947,w===5?.465:.973,w===5?.635:1.00)},
        phoneHazeTint:{value:vec(w===5?.197:.609,w===5?.286:.720,w===5?.437:.832)},barrierFace:{value:m.id==='vento'?1:0},authoredRange:{value:m.skyline?1:isNewMountain(course.mountain)?.93:0},rangeTurn:{value:facing(course)},panoramaWinter:{value:winterCap[m.id]??.70},decorDetail:{value:0},grain:{value:assets.noise},topCol:linearColor(top),horizon:linearColor(lower),
        sunCol:linearColor(glow),sunDir:{value:sunDir},clock:forecast.uniforms.alpineCloudClock??{value:0},weather:{value:w},aurora:{value:m.dark?0:1},
        skyAir:{value:profile.look},skyPhase:{value:profile.phase},skyHaze:{value:profile.haze},
        skyWarm:{value:profile.warm},cloudWind:{value:profile.drift},farValley:{value:farValleyFrame(course)},
        ...daylightCloudFrame(course),dayCloudDensity:{value:null},
        panoramaStoneLow:linearColor(stone.stone[0]),panoramaStoneHigh:linearColor(stone.stone[1]),
        panoramaStrata:{value:new T.Vector4(...stone.joints)},rockFootFog:{value:distantBasin[m.id]??0},snowDomeRelief:{value:m.id==='thimbrake'?1:0},
        // Bluebird means it: only a trace of cirrus. The valley fills with the shade colour, not the sky's.
        cirrus:{value:mix(.1,1,clamp(shade.haze*1.6))},valleyCol:{value:new T.Color(low?mist:lower).convertLinearToSRGB().multiply(new T.Color(mix(1,.94,low),mix(1,.95,low),mix(1,.98,low)))},
        // Height on the far range of the sun line, how strongly it is drawn, and how tan the rock is.
        farSun:{value:new T.Vector4(mix(-.05,.02,clamp((.46-shade.reach)/.3)),low,shade.clear?.7:.25,0)},sunSeen:{value:1},
        glowCol:{value:new T.Color(light).convertLinearToSRGB().lerp(new T.Color(1,1,1),.3).multiplyScalar(1.2)},shadeCol:{value:new T.Color(ambient).convertLinearToSRGB().multiply(new T.Color(.7,.7,.68))}}
    })
    const sky=new T.Mesh(new T.SphereGeometry(10,44,26),this.material)
    // The same actual camera that renders the scene provides parallax,
    // including lift cameras. No camera/rider state is changed.
    sky.onBeforeRender=(_renderer,_scene,camera)=>{
      if(this.ranges?.visible)this.crestProfile?.place(camera)
    }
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
    this.delta=vec(az<0?-33:33,alt<11.5?12:alt>24?26:17,-20)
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
    this.material.uniforms.decorDetail.value=clamp(tier|0,0,2)
    if(!!this.material.defines.FULL_AIR!==(tier>0)){
      if(tier>0)this.material.defines.FULL_AIR=1
      else delete this.material.defines.FULL_AIR
      this.material.needsUpdate=true
    }
    if(tier<=0&&!this.triedPhoneWinter){
      this.triedPhoneWinter=true
      this.phoneWinter=bakePhonePanorama(this.assets.range,this.course)
      this.material.uniforms.phoneWinterMap.value=this.phoneWinter
    }
    const phone=tier<=0&&!!this.phoneWinter
    if(phone!==!!this.material.defines.PHONE_WINTER){
      if(phone)this.material.defines.PHONE_WINTER=1
      else delete this.material.defines.PHONE_WINTER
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
      this.ranges??=distantRanges(this.root,this.course,this.assets,this.storm,this.forecast,this.farAir,this.nightArt,this.wetArt,this.grandCloud)
      if(!this.fittedCrown){
        let best=-Infinity
        // Pick the highest fitted crown in the forward outlook, not a
        // screen-space hotspot. It stays there when you turn or take a lift.
        const downhill=this.course.length*.5
        for(const ridge of this.ranges.children){
          const p=ridge.geometry.attributes.position
          for(let i=0;i<p.count;i++){
            const x=p.getX(i),z=p.getZ(i),y=p.getY(i)
            if(z>=-downhill||Math.abs(x)>-.62*z||y<=best)continue
            best=y;this.shade.uniforms.liveCrown.value.set(x,y,z,390)
          }
        }
        this.fittedCrown=true
      }
      if(this.nightArt.nightDayStyle.value.x>.5&&!this.nightArt.nightField.value)
        this.nightArt.nightField.value=nightAtlas()
      if(this.farAir.farAirDynamics.value.x>.005&&!this.crestProfile){
        this.crestProfile=new CrestProfile(this.ranges,this.assets.range,facing(this.course))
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
    if(this.ranges)this.ranges.visible=tier>0
    // Medium and High share the snow level, not the scenery setting.
    const field=fieldsByScene.get(this.scene)
    field?.setNearPeaks(tier>0)
    field?.setPhoneSpire(phone)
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
    // The far ridges stand round the height of the start: on a long way down they would end up overhead, so they come along. In a snowstorm nobody sees them.
    if(this.ranges&&(this.course.look||this.course.open))this.ranges.position.y=r.y-this.course.middle(0)-(this.storm?900:0)
    if(this.ranges?.visible){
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
  dispose(){this.nightArt.nightField.value?.dispose();this.crestProfile?.texture.dispose();this.phoneWinter?.dispose();this.sun.shadow.dispose();disposeTree(this.root)}
}
// Two tones of bedrock for each range, dark bed and light bed (linear).
// Vento is pale dolomite, Lumière rusty granite, Boreal and Asahi dark.
export const rocks={ildervale:['#3d4d57','#a6afac'],sereclast:['#6e3829','#d58852'],vento:['#6e5a43','#c9b190'],arolla:['#544c45','#a39582'],kestrel:['#5c5143','#b3a288'],asahi:['#3a3837','#77706a'],lumiere:['#554e47','#b3a290'],
  boreal:['#343a44','#77818e'],tasman:['#4b4c4d','#989a98'],cairn:['#5d4c48','#a8928a'],condor:['#6a4636','#b98a68'],
  vambril:['#454854','#9ca3b2'],thimbrake:['#394745','#83948a'],purliven:['#675565','#bd9a94'],
  isvel:['#194c6d','#73bcd0'],karnvoss:['#2b262c','#806762']}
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
    shader.uniforms.cordK={value:day?clamp(1.3-1.15*day.traffic,.12,1.3):1}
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
    if(style)shader.uniforms.rockScan=rockScan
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
    const phoneSpire=mat.defines.PHONE_SPIRE
    const phoneAttribute=phoneSpire?'attribute float phoneMineral; varying float vPhoneMineral;\n':''
    shader.vertexShader=phoneAttribute+'attribute vec4 cond; varying vec3 vCoord; varying vec4 vCond; varying vec2 vTrail;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
       #include <begin_vertex>
       vCoord=position;
       vTrail=uv;
       vCond=cond;
       ${phoneSpire?'vPhoneMineral=phoneMineral;':''}
    `)
    shader.fragmentShader=(rockDetail?fractureGLSL:'')+`
      varying vec3 vCoord; varying vec4 vCond; varying vec2 vTrail;
      ${phoneSpire?'varying float vPhoneMineral;':''}
      uniform sampler2D snowNoise, smallDrifts;
      uniform float nightLights, fall, groomed, wear, cordK, wetLook, sunGain, bare, litter;
      uniform vec2 blow;
      uniform vec3 bedDark, bedLight;
      uniform vec4 bedJoints, upperRock;
      uniform vec4 finishBed;
      ${rockApron?'uniform vec4 rockApron, apronBounds;':''}
      ${finishStoneChart}
      ${style?nearMassifUniforms+windBankPieces:''}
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
      float ice=smoothstep(.34,.66,vCond.x+.34*(detail.r-.5)+.2*(macrograin.b-.5));
      float soft=smoothstep(.2,.8,vCond.y+.3*(detail.b-.5));
      float crust=vCond.z;
      // Wet spring snow: grey, coarse and glazed with meltwater.
      float wet=wetLook*smoothstep(.12,.7,vCond.w+.25*(macrograin.r-.5));
      ${bankSnowShader}
      float fresh=clamp(max(powder,(1.-groomed)*(1.-towLane))+fall*.51+.21*(detail.g-.42)+soft*.62,.0,1.);
      float crags=smoothstep(.205,.39,slope+(detail.r-.5)*.28+(macrograin.g-.5)*.17)*smoothstep(2.3,8.,border)*(1.-towLane);
      float stripe=vTrail.x+.16*sin(vCoord.z*.037)+.031*(detail.g-.5);
      float footprint=fwidth(stripe);
      float cordFreq=stripe*143.+.52*surface.r;
      float grooves=(1.-smoothstep(.010,.042,footprint))*(1.-fresh*.86)*(1.-ice)*(1.-.7*crust);
      float cord=(sin(cordFreq)*.044+sin(2.*cordFreq)*.011)*grooves*cordK;
      #if SNOW_DETAIL > 0
        // Further off the corduroy still reads, as fine streaks down the fall line.
        // The fine grooves are lost a few metres out; these carry the pattern on.
        float bands=(1.-smoothstep(.022,.075,footprint))*smoothstep(.004,.016,footprint)*(1.-smoothstep(.3,.85,fresh))*(1.-ice)*(1.-.7*crust)*min(1.,cordK);
        float bandPhase=stripe*35.75+.5*detail.g;
        float bandCord=sin(bandPhase)*.03*bands;
      #endif
      float marks=pow(abs(cos(stripe*.927)),164.);
      #if SNOW_DETAIL > 0
        float seam=pow(abs(cos(stripe*.927+.068)),124.);
      #else
        float seam=0.;
      #endif
      #if SNOW_DETAIL > 0
        float grooming=(cord-.117*marks+.058*seam+.023*step(.50,fract(stripe*.14753)))*(1.-fresh)+bandCord;
      #else
        float grooming=(cord-.117*marks+.058*seam+.023*step(.50,fract(stripe*.14753)))*(1.-fresh);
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
          carveTilt+=g*sign(u);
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
        if(cutK>.004)scuffs=cutSurface(at,vTrail.x,macrograin,detail)*cutK;
        // A ski that crosses corduroy rubs the ribs out.
        float rubbed=1.-min(.8,5.*abs(scuffs.b));
        grooming*=rubbed;
      #endif
      float granules=(surface.r-.5)*.108+(surface.g-.5)*.071+(surface.b-.5)*.18;
      float frost=(detail.g-.5)*(.085+.096*fresh)+(macrograin.r-.5)*(.067+.133*fresh);
      float relief=(hollows.b-.5)*(.102+.225*fresh)+(bumps.b-.5)*(.061+.112*fresh);
      // Scoured wind ribs run obliquely across exposed powder.
      // Sastrugi lie across the wind: a long ramp on the windward side and
      // a sharp shadowed drop in the lee. Off the piste and on wind crust.
      float windPhase=dot(at,blow*3.9+vec2(-blow.y,blow.x)*.9)+macrograin.g*8.+detail.r*1.2;
      float open=smoothstep(1.,4.,border)*smoothstep(.1,.55,hollows.b);
      float windMask=max(open,crust)*(1.-crags)*(1.-smoothstep(.25,.7,length(fwidth(at))))*(1.-smoothstep(.1,.26,slope));
      ${mat.defines.NEAR_PEAKS?`
      // Leave the original piste/track shader alone. Away from it, tame
      // the old uniform ripple beneath the patchy exposed-bank wind.
      float bankFeather=smoothstep(1.18,3.6,border)*(1.-smoothstep(21.,32.,border))*(1.-towLane);
      windMask*=1.-.94*bankFeather;
      `:''}
      float rib=fract(windPhase/6.2832);
      float drop=smoothstep(.76,.82,rib)*(1.-smoothstep(.9,.97,rib));
      float crest=.3*smoothstep(0.,.8,rib)*(1.-smoothstep(.8,.92,rib))-.15-drop*.9;
      float ribSlope=(1.-smoothstep(.76,.82,rib))*.7-drop*2.4;
      // The groomer leaves a low windrow where corduroy meets untouched snow.
      float windrow=exp(-pow((border+.55+.35*(detail.b-.5))/.42,2.))*groomed*(1.-crags);
      // Sugar scraped off an ice patch collects in a coarse bright rim below it.
      float sugar=smoothstep(.1,.3,vCond.x+.3*(detail.b-.5))*(1.-ice);
      float value=.874+grooming*(1.-ice)*(1.-.6*carveFade)+granules*(1.-.6*ice)+frost+relief*(1.+.5*soft)+old*(1.-ice)
        +windMask*crest*(.06+.05*crust)+windrow*.045-carveGroove*.038+carveLip*.026+sugar*(.026+.11*(surface.b-.5));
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
      snow.rg*=1.-.074*smoothstep(.52,.93,1.-hollows.b);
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
      `:''}
      bool exposedRock=crags>.001${mat.defines.NEAR_PEAKS?'||(border>3.&&border<39.&&towLane<.999)':''};
      if(exposedRock){
        ${phoneSpire?`if(border>=34.){
          // CPU-baked tone from the original outer vertices plus the same
          // grain already read for snow. Nothing extra sampled here.
          float stone=clamp(vPhoneMineral+.42*(detail.r-.5)+.29*(surface.b-.5),0.,1.);
          float split=smoothstep(.48,.77,surface.g+.31*(detail.g-.5));
          rock=mix(bedDark*.61,bedLight,stone)*vec3(.87,.972,1.08)*(1.-.31*split);
          rockMask=crags*(.57+.40*stone);
        }else`:''}{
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
        `:plainLowerRock}
        }
      }
      // Dead grass and weed stalks stand through thin snow on steep banks.
      #if SNOW_DETAIL > 0
      ${style?'':`
        vec2 clump=at*2.6;
        float clumpAA=fwidth(clump.x);
        float bank=smoothstep(.02,.08,slope)*(1.-crags)*smoothstep(2.2,6.5,border)*(1.-towLane);
        float patchy=bank*min(1.,bare*1.7)*smoothstep(.42,.58,macrograin.r*.55+detail.b*.45+.12*bare);
        if(patchy>.001&&clumpAA<.26){
          vec2 tuftId=floor(clump);
          float th=cellHash(tuftId);
          float tuft=step(1.-.42*patchy,fract(th*13.7))*(1.-smoothstep(.04,.14+.26*fract(th*5.1),length(fract(clump)-.5-(vec2(th,fract(th*7.3))-.5)*.6)+.4*(surface.r-.5)))*(1.-smoothstep(.06,.26,clumpAA));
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
        vec3 scanNear=scanned(vCoord,bankDx,bankDy,scanFace,.14),scanFar=scanned(vCoord+17.,bankDx,bankDy,scanFace,.031);
        // The photograph leads, in the mountain's own two tones; the drawn beds stay as its large shades.
        // From far off the near size would only read as rows of bricks: the wide one takes over.
        float scanReach=1.-smoothstep(.03,.12,max(length(bankDx),length(bankDy)));
        vec3 photo=mix(bedDark*.55,bedLight*1.12,smoothstep(.15,1.75,mix(scanFar.r,scanNear.r,scanReach)));
        rock=mix(rock*mix(1.,scanNear.r,.8*scanReach),photo,.62)*mix(1.,scanFar.r,.65);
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
      vec2 wrinkle=(hollows.rg-.50)*(.084+.47*fresh)+(bumps.rg-.50)*(.099+.25*fresh);
      #if SNOW_DETAIL > 0
        wrinkle.x+=(cos(cordFreq)*grooves*.062*cordK+cos(bandPhase)*bands*.085)*rubbed;
      #else
        wrinkle.x+=cos(cordFreq)*grooves*.062*cordK;
      #endif
      wrinkle+=blow*.15*windMask*ribSlope;
      wrinkle+=crags*.42*(surface.rg-.5);
      ${mat.defines.NEAR_PEAKS?'if(sideBankWeight>0.)wrinkle-=crags*.42*(surface.rg-.5)*sideBankWeight;':''}
      wrinkle.x+=sign(vTrail.x)*windrow*.32*((border+.55)<0.?1.:-1.);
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
      #if NUM_DIR_LIGHTS > 1
        vec3 skyFill=saturate(dot(normal,directionalLights[1].direction))*directionalLights[1].color*BRDF_Lambert(diffuseColor.rgb);
        #if SNOW_DETAIL > 0
          // The plume stands between the sun and the snow behind it.
          reflectedLight.directDiffuse=skyFill+max(reflectedLight.directDiffuse-skyFill,0.)*sunGain*sunny*mix(vec3(1.),vec3(1.6,1.72,1.48),sunEdge.w)*(vec3(1.)-vec3(.62,.5,.36)*airborne.g);
        #else
          reflectedLight.directDiffuse=skyFill+max(reflectedLight.directDiffuse-skyFill,0.)*sunGain*sunny*mix(vec3(1.),vec3(1.6,1.72,1.48),sunEdge.w);
        #endif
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
      outgoingLight+=ice*(1.-crags)*vec3(.05,.085,.14)*pow(fresnel,3.)*2.2;
      ${mat.defines.NEAR_PEAKS?bankPowderSparkles:''}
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
const plainLowerRock=`
        float rockPlane=.51*detail.g+.31*macrograin.b+.18*surface.r;
        float rockCleft=1.-smoothstep(.036,.132,abs(.64*detail.r+.36*surface.g-.45));
        rockCleft*=smoothstep(.29,.65,macrograin.g);
        vec3 core=mix(bedDark*.85,bedLight*.92,smoothstep(.22,.78,rockPlane));
        rock=core*(.80+.23*macrograin.r+.22*surface.r-.29*rockCleft);
        float trapped=(1.-smoothstep(.31,.60,slope))
          *smoothstep(.48,.79,.60*macrograin.b+.40*surface.g);
        rockMask=crags*(.77+.20*rockPlane)*(1.-.57*trapped);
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
    case 'castle':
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
    case 'cleft':
      rim=Math.max(rock(-12,width*.89,13,width*.53,rise,.59),rock(9,width*1.08,9,width*.34,rise*.92,-.38),.44*spur);break
    case 'crooked':
      rim=Math.max(.29*one,.28*two,rock(4,width*.99,6+3*hash(2),width*.33,rise*1.04,-1.22));break
    case 'seracs':
      rim=Math.max(rock(-16,width*.69,7+3*hash(3),width*.45,rise*.84,-.62),
        rock(-2,width*1.17,11,width*.44,rise*1.03,.14),
        rock(18,width*.97,6+4*hash(12),width*.35,rise*.92,-.69),.53*two);break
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
  for(const k of leftAxis)add(k-w)
  for(let i=0;i<=2*sides;i++)add(w*(i/sides-1))
  for(const k of rightAxis)add(k+w)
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
      const s=course.surface(x,d,snow0,c,w)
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
      this.sections.push({g,d})
      yield d
    }
  }
  setPhoneSpire(enabled){
    if(enabled===!!this.material.defines.PHONE_SPIRE)return
    if(enabled){
      this.material.defines.PHONE_SPIRE=1
      const seed=Math.imul(this.course.m.seed??1,33)
      for(const {g} of this.sections){
        const geo=g.children[0].geometry
        if(geo.attributes.phoneMineral)continue
        const {position:p,uv,normal}=geo.attributes,end=p.count
        const color=new Uint8Array(end),rows=chunkRows(this.course)+1,cols=end/rows
        const p3=p.array,n3=normal.array,st=uv.array
        // Only the handful of outermost columns on each side can show
        // the bake. Skip all inside vertices rather than visiting the
        // whole ski surface on a slow processor.
        for(let row=0;row<rows;row++)for(let side=0;side<2;side++){
          const start=row*cols,i0=start+side*(cols-1)
          for(let i=i0;i>=start&&i<start+cols;i+=1-2*side){
            const rim=Math.abs(st[2*i])-st[2*i+1]
            if(rim<29)break
            const z=-p3[3*i+2],y=p3[3*i+1],span=z*.077+(rim-29)*.153+117*side
            const slab=phoneNoise(span+64,y*.12+170,seed)
            const chip=phoneNoise(span*1.77+9,y*.35+350,seed^47)
            const cleft=1-smooth(.065,.197,Math.abs(slab-.44+.23*(chip-.5)))
            color[i]=Math.round(clamp(.33+.57*slab+.18*chip-.34*cleft+.13*n3[3*i+1])*255)
          }
        }
        geo.setAttribute('phoneMineral',new T.Uint8BufferAttribute(color,1,true))
      }
    }else delete this.material.defines.PHONE_SPIRE
    this.material.needsUpdate=true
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
      if(q.ridge)q.ridge.visible=enabled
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
    q.ridge=put(q.g,buildRidge(q,this.course,this.safeRidge),this.material)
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
      if(q.g.visible&&this.nearPeaks&&!q.ridge)this.ensureRidge(q)
    }
  }
  dispose(){if(fieldsByScene.get(this.scene)===this)fieldsByScene.delete(this.scene);this.scene.userData.drawHooks?.delete(this.rearHook);this.powderShade?.dispose();this.powderShade=null;this.bankPowder?.dispose();this.bankPowder=null;disposeTree(this.root)}
}
