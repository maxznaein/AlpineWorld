import * as T from 'three'
import {PI,vec,put,group,canvasTexture,Parts,disposeTree} from './mesh.js'
import {clamp, mix, smooth, random} from './trails.js'
import {lights} from './day.js'

const rad=PI/180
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
  const [range,spruce,noise,sastrugi,boughs]=await Promise.all([getTexture(m.id+'.webp'),getTexture('spruce.webp'),getTexture('frost.webp',false,true),getTexture('sastrugi.webp',false,true),getTexture('boughs.webp')])
  return {range,spruce,noise,sastrugi,boughs}
}
export function clearOldRanges(m){
  for(const id of Object.keys(textures))if(![m.id+'.webp','spruce.webp','frost.webp','sastrugi.webp','boughs.webp'].includes(id)){
    textures[id].then(v=>v.dispose()).catch(()=>{})
    delete textures[id]
  }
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
uniform vec3 topCol,horizon,sunCol,sunDir;
uniform float clock,weather;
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
  vec3 sky=mix(horizon,topCol,pow(t,.55));
  float cloud=0.;
  if(weather<4.5){
    // High cirrus above a lower bank of spindrift.
    vec2 cp=vec2(az*.44+clock*.0007,alt*1.82);
    float wisps=fbm(cp+vec2(.0,.18*az-.22*alt));
    float cum=fbm(cp*vec2(.83,.47)+.87+wisps*.083);
    cloud=smoothstep(.54,.78,wisps)*.41+smoothstep(.50,.78,cum)*.40;
    if(weather==3.)cloud+=.32;
    cloud*=smoothstep(-.04,.19,alt)*(1.-smoothstep(.5,1.1,alt));
    sky=mix(sky,vec3(.99,.987,.98),cloud);
  }else{
    float f=fbm(vec2(az*.19-clock*.002,.07));
    float u=alt-.10-.056*sin(az*6.+clock*.04)-.16*f;
    float streak=texture2D(grain,vec2(az*1.31+clock*.003,alt*.082)).r;
    float light=exp(-abs(u)*13.)*(.22+streak*.7);
    sky+=vec3(.043,.65,.36)*light*smoothstep(-.05,.04,u);
    sky+=vec3(.23,.05,.34)*exp(-abs(u-.13)*11.)*streak;
    sky+=stars(vec2(az,alt)*135.)*.78;
  }
  vec4 hills=texture2D(rangeMap,clamp(uv,.001,.999));
  hills.rgb=sRGBTransferOETF(hills).rgb;
  float visible=hills.a*(1.-smoothstep(.394,.50,abs(uv.x-.5)))*(1.-smoothstep(.93,.996,uv.y));
  vec3 color=mix(sky,hills.rgb,visible);
  float cut=1.-visible*.93;
  vec2 delta=vec2(az-atan(sunDir.x,-sunDir.z),alt-asin(sunDir.y));
  float rays=pow(abs(cos(atan(delta.y,delta.x)*7.)),24.);
  float halo=.028/(.076+sep)+.25*exp(-13.*sep)+.43*exp(-48.*sep);
  float shine=(1.-smoothstep(.012,.020,sep))+rays*exp(-24.*sep)*.53;
  float power=weather==5.?.23:weather==3.?.38:1.;
  color+=sunCol*halo*power*(.91-.65*visible);
  color+=shine*sunCol*cut*(weather==3.?.18:1.);
  float valley=1.-smoothstep(-.30,.15,alt);
  float mist=valley*(.32+.55*fbm(vec2(az*.65+clock*.0004,alt*2.90)));
  color=mix(color,horizon,mist);
  gl_FragColor=vec4(color,1.);
}`
export class Atmosphere{
  constructor(scene,course,assets,quality){
    this.root=group(scene)
    const m=course.m,w=m.weather
    const [top,lower,mist,ambient,bounce,light,density,glow,az,alt,ai,di,trees]=m.light||lightSets[w]
    this.forestColor=new T.Color(trees)
    this.scene=scene
    scene.background=new T.Color(mist)
    scene.fog=new T.FogExp2(mist,density)
    this.night=w===5
    const linearColor=c=>({value:new T.Color(c).convertLinearToSRGB()})
    const sunDir=vec(Math.sin(az*rad),Math.tan(alt*rad),-Math.cos(az*rad)).normalize()
    this.material=new T.ShaderMaterial({
      vertexShader:skyVS, fragmentShader:skyFS,
      depthWrite:false,depthTest:true,side:T.BackSide,
      uniforms:{rangeMap:{value:assets.range},grain:{value:assets.noise},topCol:linearColor(top),horizon:linearColor(lower),
        sunCol:linearColor(glow),sunDir:{value:sunDir},clock:{value:0},weather:{value:w}}
    })
    const sky=new T.Mesh(new T.SphereGeometry(10,44,26),this.material)
    sky.frustumCulled=false
    sky.renderOrder=90
    this.root.add(sky)
    const fill=new T.HemisphereLight(ambient,bounce,ai)
    const sun=new T.DirectionalLight(light,di)
    const reflected=new T.DirectionalLight(w===5?0x98bdf7:0xeaf4ff,w===5?.92:.65)
    reflected.position.set(-.64,.37,1)
    this.sun=sun
    this.root.add(fill,sun,sun.target,reflected)
    this.delta=vec(az<0?-33:33,alt<11.5?12:alt>24?26:17,-20)
    sun.castShadow=true
    const shadow=sun.shadow
    shadow.mapSize.setScalar(quality==='ultra'?3072:quality==='high'?2048:1024)
    shadow.normalBias=.013
    shadow.bias=-.00018
    shadow.radius=1.8
    shadow.intensity=w===3?.36:.86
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
  }
  dispose(){this.sun.shadow.dispose();disposeTree(this.root)}
}
function snowMaterial(assets,c){
  const mat=new T.MeshLambertMaterial({color:0xfdfefc,vertexColors:false})
  const m=c.m
  mat.onBeforeCompile=shader=>{
    shader.uniforms.snowNoise={value:assets.noise}
    shader.uniforms.smallDrifts={value:assets.sastrugi}
    shader.uniforms.nightLights={value:m.weather===5?1:0}
    // The day's wear on the piste. With no day chosen these are neutral.
    const day=c.day
    shader.uniforms.cordK={value:day?clamp(1.3-1.15*day.traffic,.12,1.3):1}
    shader.uniforms.wetLook={value:day?1:0}
    shader.uniforms.fall={value:clamp(m.snow/61)}
    shader.uniforms.groomed={value:c.wild?.22:c.mode==='bumps'?.34:c.mode==='free'?.29:c.mode==='glade'?.4:c.mode==='park'||c.mode==='cross'?.72:1}
    // How many people have been down since the groomer: a race lane is
    // closed to the public, a free-ride afternoon is tracked from edge to edge.
    shader.uniforms.wear={value:(c.wild?.3:c.moguls?0:c.mode==='free'?1:c.mode==='park'?.7:c.mode==='glade'?.45:c.mode==='cross'?.4:.22)*(day?day.fresh?.25:.35+1.1*day.traffic:1)}
    // Downwind direction on the snow plane, so the ribs lie across the
    // same wind that bends the trees.
    shader.uniforms.blow={value:new T.Vector2(c.wind.dx,-c.wind.dz)}
    shader.vertexShader='attribute vec4 cond; varying vec3 vCoord; varying vec4 vCond; varying vec2 vTrail;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
       #include <begin_vertex>
       vCoord=position;
       vTrail=uv;
       vCond=cond;
    `)
    shader.fragmentShader=`
      varying vec3 vCoord; varying vec4 vCond; varying vec2 vTrail;
      uniform sampler2D snowNoise, smallDrifts;
      uniform float nightLights, fall, groomed, wear, cordK, wetLook;
      uniform vec2 blow;
    `+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 at=vec2(vCoord.x,-vCoord.z);
      vec2 st=at+vCoord.y*vec2(.23,-.39);
      vec3 detail=texture2D(snowNoise,st*.083).rgb;
      vec3 surface=texture2D(snowNoise,st*.491).rgb;
      vec3 macrograin=texture2D(snowNoise,st*.017).rgb;
      vec3 hollows=texture2D(smallDrifts,st*vec2(.065,.054)).rgb;
      vec3 bumps=texture2D(smallDrifts,st*vec2(.257,.284)+.378).rgb;
      float slope=1.-abs(normalize(cross(dFdx(vCoord),dFdy(vCoord))).y);
      float border=abs(vTrail.x)-vTrail.y;
      float powder=smoothstep(-2.76,.46,border+2.7*(macrograin.g-.5));
      // The same scraped ice, pushed-up soft snow and wind crust that the
      // rider feels. A noisy edge keeps the patches from reading as decals.
      float ice=smoothstep(.34,.66,vCond.x+.34*(detail.r-.5)+.2*(macrograin.b-.5));
      float soft=smoothstep(.2,.8,vCond.y+.3*(detail.b-.5));
      float crust=vCond.z;
      // Wet spring snow: grey, coarse and glazed with meltwater.
      float wet=wetLook*smoothstep(.12,.7,vCond.w+.25*(macrograin.r-.5));
      float fresh=clamp(max(powder,1.-groomed)+fall*.51+.21*(detail.g-.42)+soft*.62,.0,1.);
      float crags=smoothstep(.205,.39,slope+(detail.r-.5)*.28+(macrograin.g-.5)*.17)*smoothstep(2.3,8.,border);
      float stripe=vTrail.x+.16*sin(vCoord.z*.037)+.031*(detail.g-.5);
      float footprint=fwidth(stripe);
      float cordFreq=stripe*143.+.52*surface.r;
      float grooves=(1.-smoothstep(.010,.042,footprint))*(1.-fresh*.86)*(1.-ice)*(1.-.7*crust);
      float cord=(sin(cordFreq)*.044+sin(2.*cordFreq)*.011)*grooves*cordK;
      float marks=pow(abs(cos(stripe*.927)),164.);
      float seam=pow(abs(cos(stripe*.927+.068)),124.);
      float grooming=(cord-.117*marks+.058*seam+.023*step(.50,fract(stripe*.14753)))*(1.-fresh);
      // Older lines from previous skiers, irregularly buried by spindrift.
      float trace1=abs(sin(.319*(vTrail.x+sin(at.y*.107+vTrail.x*.068)*3.91+.08*detail.r)))*3.14;
      float trace2=abs(sin(.438*(vTrail.x-3.21*cos(at.y*.087)-5.86+.054*detail.g)))*2.28;
      float depth=abs(trace1-.187);
      float old1=(smoothstep(.0,.105,depth)-1.)+.35*(1.-smoothstep(.035,.088,abs(depth-.117)));
      float old2=1.-smoothstep(.026,.162,trace2);
      float old=old1*(.052+.132*fresh)*smoothstep(.29,.62,macrograin.r)-old2*.116*smoothstep(.40,.62,detail.r);
      old*=(1.-smoothstep(.038,.207,footprint))*(1.-powder)*smoothstep(3.,21.,at.y);
      // A skied piste: crossing S-shaped carves, each a thin pressed groove
      // with a shadowed wall and a bright lip. Edges leave nothing on ice,
      // and the lines fade out before they can shimmer in the distance.
      float carveGroove=0.,carveLip=0.,carveTilt=0.;
      float carveAA=fwidth(vTrail.x)+fwidth(at.y)*.35;
      float carveFade=wear*(1.-smoothstep(.06,.16,carveAA))*(1.-powder*.8)*(1.-ice)*(.45+.55*smoothstep(.25,.6,macrograin.b));
      if(carveFade>.001){
        for(int k=0;k<7;k++){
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
      // Scraped ice is grey-blue and streaked where edges have skated over it.
      float scrape=.5+.5*sin(vTrail.x*6.1+at.y*.41+detail.g*9.);
      value=mix(value,.69+.07*scrape+.06*(surface.g-.5),ice);
      value+=.022*soft-.018*crust;
      // Water between the grains swallows light, and old dirt comes up.
      value*=1.-wet*(.085+.07*(macrograin.g-.35)+.05*(surface.r-.5));
      value*=1.-.133*smoothstep(.0,.35,powder)*(1.-smoothstep(.45,1.,powder));
      vec3 snow=mix(mix(vec3(.952,.983,1.),vec3(.955,.955,.93),wet*.7),vec3(.82,.93,1.02),ice)*value;
      snow.rg*=1.-.074*smoothstep(.52,.93,1.-hollows.b);
      float stratum=sin(vCoord.y*4.5+vCoord.x*.86+detail.g*4.1);
      vec3 gneiss=mix(vec3(.062,.086,.111),vec3(.256,.282,.308),smoothstep(.33,.77,detail.r+.16*stratum));
      // Broken rock: fine noise chips the edge so snow packs ledges and cracks.
      float cleft=smoothstep(.38,.62,surface.g+.35*(bumps.r-.5)+.5*(crags-.5));
      float rockMask=crags*mix(.55,1.,cleft);
      diffuseColor.rgb=mix(snow,gneiss*(.83+.73*(surface.r-.45)+.12*stratum)*mix(.72,1.08,cleft),rockMask);
      float fresnel=1.-clamp(dot(normalize(vViewPosition),normalize(vNormal)),0.,1.);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 wrinkle=(hollows.rg-.50)*(.084+.47*fresh)+(bumps.rg-.50)*(.099+.25*fresh);
      wrinkle.x+=cos(cordFreq)*grooves*.062*cordK;
      wrinkle+=blow*.15*windMask*ribSlope;
      wrinkle+=crags*.42*(surface.rg-.5);
      wrinkle.x+=sign(vTrail.x)*windrow*.32*((border+.55)<0.?1.:-1.);
      wrinkle.x+=carveTilt*.26*(1.-crags);
      wrinkle*=(1.-.82*ice)*(1.+.5*wet);
      normal=normalize(normal+mat3(viewMatrix)*vec3(-wrinkle.x,0.,-wrinkle.y));
    `).replace('#include <opaque_fragment>',`
      // Crystal facets only flash where a direct light reaches the surface.
      // Single crystals: each small cell flashes only over a narrow range
      // of view angles, so the glitter runs ahead of the rider. Fresh cold
      // snow glitters most. Ice has its own mirror further down.
      float highlight=pow(smoothstep(.643,.973,surface.b),4.);
      vec3 toEye=normalize(cameraPosition-vCoord);
      vec2 cell=floor(at*22.);
      float seed=fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5);
      float facet=fract(seed*17.3+dot(toEye,vec3(9.7,13.1,7.3))*(1.5+seed*3.));
      float close=1.-smoothstep(9.,34.,length(vViewPosition));
      float sparkle=step(.94,seed)*smoothstep(.9,1.,1.-abs(facet-.5)*2.)*close*(1.-crags)*(1.-ice)*(.5+highlight)*(.7+.6*fresh)*(1.-.85*wet);
      outgoingLight+=vec3(sparkle*2.2)*reflectedLight.directDiffuse;
      #if NUM_DIR_LIGHTS > 0
        // Towards a low sun, lit snow at a grazing angle throws back a sheen.
        float forward=max(0.,dot(normalize(vViewPosition),-directionalLights[0].direction));
        outgoingLight+=reflectedLight.directDiffuse*pow(forward,5.)*pow(fresnel,3.)*.55*(1.-crags);
      #endif
      // Light that has travelled through the snowpack leaves hollows,
      // grooves and shade blue. Direct sun warms what it reaches.
      float day=(1.-crags)*(1.-nightLights);
      outgoingLight+=reflectedLight.indirectDiffuse*vec3(-.05,-.01,.06)*(smoothstep(.45,.15,hollows.b)+carveGroove)*day;
      outgoingLight+=(reflectedLight.indirectDiffuse*vec3(-.07,-.015,.09)+reflectedLight.directDiffuse*vec3(.025,.01,-.03))*day;
      outgoingLight+=vec3(.042,.053,.078)*pow(fresnel,2.)*(1.-crags);
      // Ice is the one snow surface that mirrors the sun and the sky.
      #if NUM_DIR_LIGHTS > 0
        vec3 halfway=normalize(directionalLights[0].direction+normalize(vViewPosition));
        float shine=pow(max(dot(normal,halfway),0.),56.)+.16*pow(max(dot(normal,halfway),0.),7.);
        outgoingLight+=max(ice,wet*.3)*(1.-crags)*shine*.95*reflectedLight.directDiffuse;
      #endif
      outgoingLight+=ice*(1.-crags)*vec3(.05,.085,.14)*pow(fresnel,3.)*2.2;
      float along=abs(fract((at.y+16.)/45.+.5)-.5)*45.;
      float across=abs(abs(vTrail.x)-vTrail.y*.41);
      float flood=exp(-.007*along*along-.008*across*across);
      outgoingLight+=nightLights*vec3(.453,.534,.609)*flood*(1.-smoothstep(11.,27.,abs(vTrail.x)))*value;
      #include <opaque_fragment>
    `)
  }
  return mat
}
function snowChunk(parent,course,d0,material){
  const rows=course.moguls?218:102
  const sides=course.moguls?44:22
  const axis=[]
  for(let i=1;i<9;i++)axis.push(-2.8*Math.pow(1.5,8-i)-9)
  for(let j=-10;j<=10;j+=1)axis.push(j)
  for(let i=1;i<=8;i++)axis.push(9+2.8*Math.pow(1.5,i-1))
  const pos=[],uv=[],idx=[],cond=[],snow0={}
  for(let j=0;j<=rows;j++){
    const d=d0+j*(90/rows),c=course.center(d),w=course.half(d),floor=course.middle(d)
    const offsets=[...axis.filter(k=>k<0).map(k=>k-w),...Array.from({length:2*sides+1},(_,i)=>w*(i/sides-1)),...axis.filter(k=>k>0).map(k=>k+w)]
    const cols=offsets.length
    for(let i=0;i<cols;i++){
      const offset=offsets[i],x=c+offset,y=course.heightAt(x,d,c,floor,w)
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
    this.material=snowMaterial(assets,course)
    this.sections=[]
    for(let d=-28;d<course.length+290;d+=90){
      const g=group(this.root)
      snowChunk(g,course,d,this.material)
      this.sections.push({g,d})
    }
  }
  update(d){for(const q of this.sections)q.g.visible=q.d<d+284&&q.d+90>d-16}
  dispose(){disposeTree(this.root)}
}
