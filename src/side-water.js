// Four surveyed winter watercourses. All vertices lie beyond the furthest legal
// off-piste line. No cuts into the snow, collision objects or random game state.
import * as T from 'three'
import {deepest} from './offpiste.js'
import {underLift} from './scenery.js'
import {gondolaClear} from './gondola.js'
const {abs,sin,cos,max,min,hypot,PI}=Math,clamp=t=>max(0,min(1,t))
const sites={
 'Loch Path':['lake',1618,1,53,9,4],
 'Ladder Burn':['fall',148,1,20,3,4],
 Burnside:['stream',1294,1,45,3.5,12],
 'Braided River':['stream',1834,-1,53,3.5,12]
}
// Keep the surveyed clearing honest if a route, planting, machine or building
// changes in a future game. Never move an object to make room for the water.
export function shoreSite(w){
 const c=w.c,a=sites[c.name];if(!a||c.open||c.mode!=='free')return null
 const [kind,d,s,gap,rx,rd]=a,x=c.center(d)+s*(c.half(d)+gap),pad=max(rx,rd)
 if(underLift(c,x,d,pad)||gondolaClear(c,x,d,5,pad))return null
 for(let t=-rd;t<=rd;t+=.5)if(abs(x-c.center(d+t))-rx-c.half(d+t)<=deepest+1)return null
 const hit=(o,r)=>hypot(max(0,abs(o.x-x)-rx),max(0,abs(o.d-d)-rd))<r+.8
 if(c.solids?.some(o=>hit(o,o.R))||c.trees?.some(o=>hit(o,o.r||.7))||
    w.lift?.chairs?.crowd?.plan?.list?.some(o=>hit(o,1.4)))return null
 for(const q of w.scenery.sections){const a=q.plan;if(!a||a.d>d+rd+30||a.d+120<d-rd)continue
   if(a.rocks.some(o=>hit(o,o.r*1.8))||a.chalets.some(o=>hit(o,(o.landmark?8:5.3)*o.scale))||a.beside?.some(o=>hit(o,4*(o.size||1))))return null}
 for(const q of w.scenery.forest.sections)if(q.trees?.some(o=>abs(o.d-d)<rd+15&&hit(o,o.h*.23*(o.width||1))))return null
 return {kind,x,d,s,rx,rd}
}
// One local-space indexed mesh per location. stream/lake, snow rim, dark
// flowing water, fluted curtain, schist ledge all share one material and draw.
export function shoreGeometry(site,ground){
 const {kind,x,d,s,rx,rd}=site,g=(u,v)=>ground(x+u,-d-v),Y=g(0,0),p=[],a=[],ind=[]
 function put(u,h,v,type,edge){p.push(u,h-Y,-v);a.push(type,edge);return p.length/3-1}
 function grid(rows,cols,fn){const b=p.length/3;for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++)fn(i/cols,j/rows)
   for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){const k=b+j*(cols+1)+i;ind.push(k,k+1,k+cols+1,k+1,k+cols+2,k+cols+1)}}
 if(kind==='lake'){
   const rings=[0,.22,.46,.63,.77,.86,.94,1],rad=t=>.9+.05*sin(3*t+1)+.025*cos(5*t-1)+.025*sin(9*t)
   let level=Y;for(let k=0;k<44;k++)for(const r of [.45,.73,.9]){const t=k*PI/22;level=max(level,g(rx*r*rad(t)*cos(t),rd*r*rad(t)*sin(t)))}
   level+=.055
   grid(rings.length-1,48,(i,j)=>{const t=i*2*PI,r=rings[Math.round(j*(rings.length-1))],u=rx*r*rad(t)*cos(t),v=rd*r*rad(t)*sin(t)
     const bank=clamp((r-.82)/.18),drift=.14+.10*cos(t-.9),y=level+(g(u,v)-.10-level)*bank*bank+drift*sin(PI*bank)
     put(u,y,v,0,r)})
 }else if(kind==='stream'){
   grid(52,10,(i,j)=>{const t=j*2-1,k=i*2-1,fade=Math.pow(max(0,1-t*t),.68),meander=.84*sin(5.6*t+.4)+.54*sin(8.5*t)
     const u=meander+(1.34+.26*cos(9*t)+.2*t)*k*fade,v=t*rd,bank=abs(k)
     const h=.074+.03*sin(j*9)+.22*max(0,1-abs(bank-.8)/.2)*fade
     put(u,g(u,v)+h*min(1,4*fade)-(bank**12)*.12,v,1,bank)})
 }else{
   // A hanging watercourse over a rock sill on a real 4.8 m cross slope.
   // Leave open slots between ice lobes: the narrow film moves BEHIND them.
   const smooth=t=>{t=clamp(t);return t*t*(3-2*t)}
   // The sill/surround sinks through the actual hillside on every edge. Sheet
   // and ice are distinct surfaces: no fabricated rectangular backdrop.
   const bed=(v,t)=>{
     const band=clamp(1-(abs(v)/3.15)**2),run=sin(PI*t),lip=.45+.05*sin(v*1.3)+.03*cos(3.1*v)
     const u=s*(2.8-5.55*t+.25*run*sin(1.4*v+3.3*t))
     const edge=band*smooth(t/.13)*smooth((1-t)/.18)
     const crest=(.93+.12*sin(4*v))*(1-smooth((t-lip)/.12)),bump=.21+.085*sin(v*4+t*9)+.06*cos(v*7-t*4)
     return [u,g(u,v)-.12+edge*(bump+crest*run)]
   }
   grid(26,28,(i,t)=>{const v=(i*2-1)*3.15,[u,h]=bed(v,t);put(u,h,v,4,t)})
   grid(28,10,(i,t)=>{const width=(.91+.24*sin(6.2*t))*(.30+.70*sin(PI*t)**.47),v=(i*2-1)*width+.14*sin(t*9),[u,h]=bed(v,t)
     put(u,h+.035+.015*sin(i*7),v,2,t)})
   for(let k=0;k<19;k++){
     if(k===8||k===10)continue
     const v0=(k-9)*.183+.075*sin(k*8.17),head=.19+.12*(.5+.5*sin(k*2.81)),toe=.60+.34*(.5+.5*cos(k*1.33)),width=.13+.12*(.5+.5*sin(6.7*k))
     grid(7,7,(i,j)=>{const th=i*2*PI,t=head+(toe-head)*j,r=width*(.84+.12*sin(j*8+k))*(1-.24*j-.68*j**6)
       const v=v0+.12*sin(t*8+k)*sin(PI*j)+r*sin(th),[u,h]=bed(v,t),lip=.14+.22*sin(PI*j)
       put(u-s*r*.55*cos(th),h+lip*(.5+.5*cos(th))+.012,v,3,j)})}

 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('waterTag',new T.Float32BufferAttribute(a,2));geo.setIndex(ind);geo.computeVertexNormals();geo.computeBoundingSphere();return geo
}
function material(time){
 const m=new T.MeshPhongMaterial({color:0xffffff,specular:0x81919a,shininess:67,side:T.DoubleSide})
 m.onBeforeCompile=sh=>{sh.uniforms.rillClock=time
   sh.vertexShader='attribute vec2 waterTag; varying vec2 wt; varying vec3 wp;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n wt=waterTag;wp=position;')
   sh.fragmentShader=`uniform float rillClock; varying vec2 wt; varying vec3 wp;
     float iceHash(vec2 p){return fract(sin(dot(p,vec2(53.9,27.1)))*3815.29);}
     float shoreNoise(vec2 p){vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);return mix(mix(iceHash(a),iceHash(a+vec2(1,0)),b.x),mix(iceHash(a+vec2(0,1)),iceHash(a+1.),b.x),b.y);}
     `+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
     vec2 q=wp.xz; float rim=wt.y, n=sin(q.x*1.9+1.4*sin(q.y*2.1))*sin(q.y*.94-q.x*.72);
     vec3 albedo; float coat=0.;
     if(wt.x<1.5){
       float lake=1.-step(.5,wt.x), f=abs(dot(normalize(vViewPosition),normalize(vNormal))),grazing=pow(1.-f,2.3);
       vec3 ice=mix(vec3(.06,.16,.19),vec3(.012,.036,.047),lake);
       albedo=ice+vec3(.10,.14,.17)*grazing+vec3(.009,.015,.018)*n;
       // Three branching stress fractures, feathered to pixel size, not a repeating tile.
       float trunk=q.y-.24*q.x-.43*sin(.69*q.x)-.17*sin(2.8*q.x);
       float f1=abs(trunk),f2=abs(q.x+2.1*q.y+1.8+.40*sin(2.3*q.y))+max(0.,-trunk)*.9;
       float f3=abs(q.x-1.35*q.y-2.4+.20*sin(2.7*q.y))+max(0.,trunk)*.9;
       float h=min(f1,min(f2,f3)),line=1.-smoothstep(.004,.025+min(.065,fwidth(h)),h);
       albedo+=vec3(.25,.36,.40)*line*(.48+.39*lake);
       float grain=shoreNoise(q*vec2(1.2,4.5))-.5, grit=shoreNoise(q*15.)-.5;
       float shift=rim+.10*n+.09*grain+.045*grit+.03*sin(q.x*1.6+q.y);
       coat=smoothstep(.765,.845,shift);float floe=shoreNoise(q*vec2(.38,1.4))+.11*grain;
       coat=max(coat,.71*smoothstep(.73,.85,floe+.09*rim));albedo+=grain*.025+.014*grit;
       // Tiny sealed air inclusions catch the light irregularly below the surface.
       vec2 cell=q*4.8,at=floor(cell),bubble=fract(cell)-vec2(.23+.52*iceHash(at),.23+.52*iceHash(at+8.));
       albedo+=.12*step(.82,iceHash(at+3.))*(1.-smoothstep(.04,.09,length(bubble)));
     }else if(wt.x<2.5){float ripple=shoreNoise(vec2(wp.z*6.,wp.y*2.+rillClock*1.7))*.70+.30*shoreNoise(vec2(wp.z*19.,wp.y*3.8+rillClock*2.5));albedo=mix(vec3(.026,.067,.083),vec3(.26,.40,.43),smoothstep(.38,.88,ripple));
     }else if(wt.x<3.5){float flute=.5+.5*sin(wp.z*31.+1.4*sin(wp.y*1.9));albedo=mix(vec3(.13,.32,.37),vec3(.64,.79,.83),flute*.48+wt.y*.23+.16);coat=(1.-smoothstep(.03,.19,wt.y))*.75;
     }else{float grit=shoreNoise(wp.zy*vec2(2.,4.)),layer=shoreNoise(vec2(wp.z*.8,wp.y*5.+.8*grit)),cut=(1.-smoothstep(.05,.28,layer));albedo=mix(vec3(.067,.074,.08),vec3(.19,.18,.16),grit+.36*layer)-cut*.025;coat=smoothstep(.71,.9,grit+.30*layer)*.68+(1.-smoothstep(.02,.24,wt.y))*.6;}
     diffuseColor.rgb=mix(max(albedo,vec3(.001)),vec3(.80,.87,.93),coat);
   `)}
 return m
}
export function clearShore(w){const mesh=w.shoreWater?.mesh;if(mesh){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose()}w.shoreWater=null}
export function updateShore(w,freeze){
 if(w.rung>1||!w.localAmbience||w.cut||w.vrView||w.renderer?.xr?.isPresenting||w.c?.open||!sites[w.c?.name]){if(w.shoreWater)clearShore(w);return}
 const h=w.shoreWater??=( {site:shoreSite(w),clock:{value:0},heard:-100} ),s=h.site;if(!s)return
 const eye=w.camera.position,dist=hypot(eye.x-s.x,eye.z+s.d),show=dist<145
 if(!show){if(h.mesh)h.mesh.visible=false;return}
 if(!h.mesh){const g=w.scenery.ground;h.mesh=new T.Mesh(shoreGeometry(s,g),material(h.clock));h.mesh.position.set(s.x,g(s.x,-s.d),-s.d);h.mesh.receiveShadow=true;w.scene.add(h.mesh)}
 h.mesh.visible=true
 if(s.kind!=='fall'||freeze||w.calm)return
 h.clock.value=w.time
 const snd=w.localAmbience,ear=hypot(dist,eye.y-h.mesh.position.y);if(ear<26&&snd.enabled&&snd.volume!==0&&snd.grit&&snd.ctx?.state==='running'&&w.time>h.heard+1.3){
   const gain=.026*(1-ear/26)**2;if(gain>.0005)snd.burst('bandpass',1350+180*sin(w.time*2),.6,gain,.72);h.heard=w.time
 }
}
