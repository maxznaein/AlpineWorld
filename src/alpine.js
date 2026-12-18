import * as T from 'three'
import {PI,vec,put,group,canvasTexture,Parts,disposeTree} from './mesh.js'
import {clamp, mix, smooth, random, towSheave} from './trails.js'
import {lights} from './day.js'
import {dragLine} from './chairlift.js'
import {padSeams} from './gondola.js'
import {PowderShade,powderShadeShader} from './snow-shade.js'
import {crustShader,scuffed} from './snow-crust.js'

const rad=PI/180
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
export async function loadSceneAssets(m){
  const [range,spruce,noise,sastrugi,boughs,cutSnow]=await Promise.all([getTexture(m.id+'.webp'),getTexture('spruce.webp'),getTexture('frost.webp',false,true),getTexture('sastrugi.webp',false,true),getTexture('boughs.webp'),getTexture('cut-snow.webp',false,true)])
  return {range,spruce,noise,sastrugi,boughs,cutSnow}
}
export function clearOldRanges(m){
  for(const id of Object.keys(textures))if(![m.id+'.webp','spruce.webp','frost.webp','sastrugi.webp','boughs.webp','cut-snow.webp'].includes(id)){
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
  const m=c.m,day=c.day,w=m.weather,set=m.light||lightSets[w]
  // Share of the run, from the top, still in the sun. Sunrise and sunset
  // mountains keep more of it than first chair and last lift do.
  const clear=w!==3&&w!==5&&!(day&&day.cloud>.5)
  const reach=!clear?9:day?[.34,9,9,9,.16][day.day.hour]:w===4?.46:w===2?.38:9
  const low=reach<1?1:day&&clear&&day.day.hour===3?.35:0
  const line=reach<1?c.middle(reach*c.length):-9000,slant=set[8]<0?-.22:.22,soft=3.2
  const {sin}=Math
  s={low,reach,clear,haze:day?day.cloud:w<2?.6:1,uniforms:{sunEdge:{value:new T.Vector4(line,slant,soft,low)},sunGain:{value:1}},
    at:(x,y,z)=>smooth(-soft,soft,y-line-slant*x+5*sin(z*.021+x*.013)+3*sin(z*.057-x*.031+1.7)+1.6*sin(x*.11+z*.083))}
  shades.set(c,s)
  return s
}
// Where the sun stands for a course, as the sky draws it and the lights use it.
export function sunVector(c){
  const set=c.m.light||lightSets[c.m.weather]
  return vec(Math.sin(set[8]*rad),Math.tan(set[9]*rad),-Math.cos(set[8]*rad)).normalize()
}
const skyVS=`
varying vec3 vRay;
void main(){
  vRay=position;
  gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.0);
  gl_Position.z=gl_Position.w;
}`
const skyFS=`
uniform sampler2D rangeMap;
uniform sampler2D grain;
uniform vec3 topCol,horizon,sunCol,sunDir,valleyCol,glowCol,shadeCol;
uniform vec4 farSun;
uniform float clock,weather,cirrus,sunSeen,aurora;
varying vec3 vRay;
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
void main(){
  vec3 d=normalize(vRay);
  float az=atan(d.x,-d.z);
  float alt=asin(clamp(d.y,-1.,1.));
  vec2 uv=vec2(.5+az/3.769911,.5+(alt*1.14+.043)/1.413716);
  float t=smoothstep(-.055,.60,alt);
  float sep=length(d-sunDir);
  // The noise is wrapped round the compass and meets itself straight uphill, so the cloud thins out there.
  float seam=1.-smoothstep(2.5,3.05,abs(az));
  vec3 sky=mix(horizon,topCol,pow(t,.55));
  float cloud=0.;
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
  vec4 hills=texture2D(rangeMap,clamp(uv,.001,.999));
  hills.rgb=sRGBTransferOETF(hills).rgb;
  // Bare rock on the far range is bedded limestone, tan where the baked
  // light is grey. Low sun then lights the range from the top down: cream
  // on the faces it reaches, blue shade below a line that follows the relief.
  float lum=dot(hills.rgb,vec3(.3,.55,.15));
  float rock=(1.-smoothstep(.2,.52,lum))*smoothstep(.02,.09,alt)*farSun.z;
  float beds=.82+.36*texture2D(grain,vec2(az*1.9+alt*2.6,alt*9.-az*3.1)).g;
  hills.rgb=mix(hills.rgb,(lum*1.3+.17)*beds*mix(vec3(1.14,1.06,.95),vec3(1.,1.,1.03),farSun.y),rock);
  // Rows of avalanche barriers step up one snow face above the valley.
  vec2 face=vec2(az-.52,alt-.075);
  float rows=step(.62,fract(face.y*138.+face.x*31.))*step(.24,fract(face.x*47.+floor(face.y*138.+face.x*31.)*.37));
  hills.rgb*=1.-.3*rows*smoothstep(.5,.62,lum)*(1.-smoothstep(.07,.1,abs(face.x)))*(1.-smoothstep(.022,.03,abs(face.y)));
  float lit=smoothstep(-.014,.014,alt-farSun.x+.085*(lum-.5)+.016*sin(az*17.)+.011*sin(az*41.+1.3));
  hills.rgb=mix(hills.rgb,hills.rgb*mix(shadeCol,glowCol,lit),farSun.y);
  float visible=hills.a*(1.-smoothstep(.394,.50,abs(uv.x-.5)))*(1.-smoothstep(.93,.996,uv.y));
  vec3 color=mix(sky,hills.rgb,visible);
  float cut=1.-visible*.93;
  vec2 delta=vec2(az-atan(sunDir.x,-sunDir.z),alt-asin(sunDir.y));
  float rays=pow(abs(cos(atan(delta.y,delta.x)*7.)),24.);
  float halo=.028/(.076+sep)+.25*exp(-13.*sep)+.43*exp(-48.*sep);
  float shine=(1.-smoothstep(.012,.020,sep))+rays*exp(-24.*sep)*.53;
  float power=weather==5.?.23:weather==3.?.38:1.;
  // From the shade the sun itself is behind the ridge and only its glow is left.
  color+=sunCol*halo*power*(.91-.65*visible)*(.3+.7*sunSeen);
  color+=shine*sunCol*cut*(weather==3.?.18:1.)*sunSeen;
  float valley=1.-smoothstep(-.30,.15,alt);
  float mist=valley*(.32+.55*fbm(vec2(az*.65+clock*.0004,alt*2.90)))*(1.+1.1*farSun.y);
  color=mix(color,valleyCol,mist);
  gl_FragColor=vec4(color,1.);
}`
export class Atmosphere{
  constructor(scene,course,assets,quality){
    this.root=group(scene)
    const m=course.m,w=m.weather
    const [top,lower,mist,ambient,bounce,light,density,glow,az,alt,ai,di,trees]=m.light||lightSets[w]
    const shade=this.shade=sunShade(course),low=shade.low
    this.forestColor=new T.Color(trees)
    this.scene=scene
    scene.background=new T.Color(mist)
    scene.fog=new T.FogExp2(mist,density)
    this.night=w===5
    const linearColor=c=>({value:new T.Color(c).convertLinearToSRGB()})
    const sunDir=sunVector(course)
    this.material=new T.ShaderMaterial({
      vertexShader:skyVS, fragmentShader:skyFS,
      depthWrite:false,depthTest:true,side:T.BackSide,
      uniforms:{rangeMap:{value:assets.range},grain:{value:assets.noise},topCol:linearColor(top),horizon:linearColor(lower),
        sunCol:linearColor(glow),sunDir:{value:sunDir},clock:{value:0},weather:{value:w},aurora:{value:m.dark?0:1},
        // Bluebird means it: only a trace of cirrus. The valley fills with the shade colour, not the sky's.
        cirrus:{value:mix(.1,1,clamp(shade.haze*1.6))},valleyCol:{value:new T.Color(low?mist:lower).convertLinearToSRGB().multiply(new T.Color(mix(1,.7,low),mix(1,.78,low),mix(1,.94,low)))},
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
    this.delta=vec(az<0?-33:33,alt<11.5?12:alt>24?26:17,-20)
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
  update(t,r,ride){
    this.material.uniforms.clock.value=t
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
    s.intensity=this.power*k
    this.material.uniforms.sunSeen.value=k
    this.shade.uniforms.sunGain.value=1/k
  }
  dispose(){this.sun.shadow.dispose();disposeTree(this.root)}
}
// Two tones of bedrock for each range, dark bed and light bed (linear).
// Vento is pale dolomite, Lumière rusty granite, Boreal and Asahi dark.
export const rocks={vento:['#6e5a43','#c9b190'],arolla:['#544c45','#a39582'],kestrel:['#5c5143','#b3a288'],asahi:['#3a3837','#77706a'],lumiere:['#6b4f3a','#c29f7c'],
  boreal:['#343a44','#77818e'],tasman:['#4b4c4d','#989a98'],cairn:['#5d4c48','#a8928a'],condor:['#6a4636','#b98a68']}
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
    shader.uniforms.groomed={value:c.wild?.22:c.mode==='bumps'?.34:c.mode==='free'?.7:c.mode==='glade'?.4:c.mode==='park'||c.mode==='cross'?.72:1}
    // How many people have been down since the groomer: a race lane is
    // closed to the public, a free-ride afternoon is tracked from edge to edge.
    shader.uniforms.wear={value:(c.wild?.3:c.moguls?0:c.mode==='free'?1:c.mode==='park'?.7:c.mode==='glade'?.45:c.mode==='cross'?.4:.22)*(day?day.fresh?.25:.35+1.1*day.traffic:1)}
    // Downwind direction on the snow plane, so the ribs lie across the
    // same wind that bends the trees.
    shader.uniforms.blow={value:new T.Vector2(c.wind.dx,-c.wind.dz)}
    Object.assign(shader.uniforms,sunShade(c).uniforms)
    const [bedDark,bedLight]=rocks[m.id]||rocks.vento
    shader.uniforms.bedDark={value:new T.Color(bedDark)}
    shader.uniforms.bedLight={value:new T.Color(bedLight)}
    // Thin cover lets dead grass through on the banks; a deep winter buries it.
    shader.uniforms.bare={value:clamp(1.25-m.snow/26)*(m.weather===5?.5:1)}
    shader.uniforms.litter={value:clamp(m.forest*1.2)}
    // The drag lift's track: where it starts, its slope across, and its two ends.
    const tow=dragLine(c)
    shader.uniforms.tow={value:tow?new T.Vector4(tow.at(tow.d0)+.9,(tow.at(tow.d1)-tow.at(tow.d0))/(tow.d1-tow.d0),tow.d0,tow.d1):new T.Vector4(0,0,9000,-9000)}
    shader.vertexShader='attribute vec4 cond; varying vec3 vCoord; varying vec4 vCond; varying vec2 vTrail;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
       #include <begin_vertex>
       vCoord=position;
       vTrail=uv;
       vCond=cond;
    `)
    shader.fragmentShader=`
      varying vec3 vCoord; varying vec4 vCond; varying vec2 vTrail;
      uniform sampler2D snowNoise, smallDrifts;
      uniform float nightLights, fall, groomed, wear, cordK, wetLook, sunGain, bare, litter;
      uniform vec2 blow;
      uniform vec3 bedDark, bedLight;
      uniform vec4 tow;
      // Wrapped before hashing, so cells a kilometre down the run keep their precision.
      float cellHash(vec2 p){p=mod(p,vec2(1021.,509.));return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      #if SNOW_DETAIL > 0
      ${crustShader}
      ${powderShadeShader}
      #endif
    `+sunGLSL+shader.fragmentShader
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
      snow.rg*=1.-.074*smoothstep(.52,.93,1.-hollows.b);
      #if SNOW_DETAIL > 0
        snow.rg*=1.-.1*max(0.,-scuffs.b)-.07*skirt;
        snow*=mix(vec3(1.),vec3(.86,.94,1.),pressed);
      #endif
      // Tilted beds: the rock steps down in bands, and snow lies on every ledge.
      // Only worked out where rock shows, which is a small part of the picture.
      vec3 rock=vec3(0.);
      float rockMask=0.;
      if(crags>.001){
        float bed=vCoord.y*2.6+vCoord.x*.83-vCoord.z*.36+detail.g*3.4+macrograin.b*5.;
        float stratum=sin(bed);
        vec3 gneiss=mix(bedDark,bedLight,smoothstep(.3,.74,detail.r+.2*stratum));
        // Broken rock: fine noise chips the edge so snow packs ledges and cracks.
        float cleft=smoothstep(.38,.62,surface.g+.35*(bumps.r-.5)+.5*(crags-.5));
        float ledge=smoothstep(.5,.86,sin(bed*2.+1.1)+.5*(surface.b-.5)+.9*(macrograin.g-.5));
        rockMask=crags*mix(.55,1.,cleft)*(1.-.9*ledge);
        rock=gneiss*(.8+.7*(surface.r-.45)+.14*stratum)*mix(.66,1.08,cleft);
      }
      // Dead grass and weed stalks stand through thin snow on steep banks.
      #if SNOW_DETAIL > 0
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
        // Twigs shed by the firs lie on the snow near the forest, thick under
        // the trees, few on the groomed piste and half buried when it snows.
        float twigs=pineScatter(at,litter*(.04+.96*smoothstep(-3.5,1.5,border)+.4*towLane)*(1.-smoothstep(22.,34.,border))*(1.-.6*fall),groundAA);
        snow=mix(snow,vec3(.11,.092,.06),.85*twigs*(1.-pressed));
      #endif
      diffuseColor.rgb=mix(snow,rock,rockMask);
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
      normal=normalize(normal+mat3(viewMatrix)*vec3(-wrinkle.x,0.,-wrinkle.y));
    `).replace('#include <aomap_fragment>',`
      #include <aomap_fragment>
      // Below the sun line only skylight is left. The line is worked out
      // here for every fragment, so it lies across the piste as an edge.
      float sunny=sunEdge.x>-8000.?sunReach(vCoord):1.;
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
      #include <opaque_fragment>
    `)
  }
  return mat
}
// Off the piste the columns are metres apart. Where the tow track (trails.js
// towTrack) and the gondola's pads and tower feet (gondola.js) are laid into
// the snow, extra columns follow them so the snow is drawn as it is ridden and built on.
export function seams(course){
  const tow=course.tow,out=course.lift?padSeams(course.lift):[]
  // The tow lane is level from 2.6 m (6 m at the huts) outside the sheave line to 1.5 m inside it, then eases into the bank.
  if(tow)out.push({from:tow.d0-21,to:tow.d1+23,x:d=>tow.at(d)+towSheave,ks:[-11,-9.5,-8,-6.5,-5,-4,-3,-2,-1,0,1,2,3,4.1]})
  return out
}
// A chunk's rows all have the same columns: a seam's are added to every row
// of a chunk it crosses, and outside its own rows (`from`..`to`) they rest
// on the straight line between the columns either side, so the next chunk
// meets the row without a gap.
export function snowRow(course,d,near,c=course.center(d),w=course.half(d),floor=course.middle(d)){
  const sides=course.moguls?44:22
  const row=[...axis.filter(k=>k<0).map(k=>k-w),...Array.from({length:2*sides+1},(_,i)=>w*(i/sides-1)),...axis.filter(k=>k>0).map(k=>k+w)].map(o=>[o,course.heightAt(c+o,d,c,floor,w)])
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
export const chunkRows=course=>course.moguls?218:102
export const chunkSeams=(all,d0)=>all.filter(s=>s.to>=d0&&s.from<=d0+90)
function snowChunk(parent,course,d0,material,all=seams(course)){
  const rows=chunkRows(course),near=chunkSeams(all,d0)
  const pos=[],uv=[],idx=[],cond=[],snow0={}
  for(let j=0;j<=rows;j++){
    const d=d0+j*(90/rows),c=course.center(d),w=course.half(d)
    const row=snowRow(course,d,near,c,w)
    const cols=row.length
    for(let i=0;i<cols;i++){
      const [offset,y]=row[i],x=c+offset
      pos.push(x,y,-d)
      uv.push(offset,w)
      const s=course.surface(x,d,snow0)
      cond.push(s.ice,s.soft,s.crust,s.wet||0)
      if(j>0&&i>0){
        const k=j*cols+i
        idx.push(k-cols-1,k-cols,k-1,k-cols,k,k-1)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('cond',new T.Float32BufferAttribute(cond,4))
  g.computeVertexNormals()
  const snow=put(parent,g,material)
  snow.castShadow=false
  return snow
}
export class SnowField{
  constructor(scene,course,assets){
    this.root=group(scene)
    // The plume's shade map (snow-shade.js). The spray paints it every frame
    // through `powderShade`, which is null at lite: nothing to paint, upload or read.
    this.light=[sunVector(course),course.grade]
    this.plume={powderRect:{value:noShade},powderShadow:{value:null}}
    this.material=snowMaterial(assets,course,this.plume)
    this.maps=[assets.noise,assets.sastrugi,assets.cutSnow]
    this.detail=1
    this.shade()
    this.filter()
    this.sections=[]
    const all=seams(course)
    for(let d=-28;d<course.length+290;d+=90){
      const g=group(this.root)
      snowChunk(g,course,d,this.material,all)
      this.sections.push({g,d})
    }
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
  update(d){for(const q of this.sections)q.g.visible=q.d<d+284&&q.d+90>d-16}
  dispose(){this.powderShade?.dispose();this.powderShade=null;disposeTree(this.root)}
}
