// What the lamps do after dark, on High and Ultra: the light that falls out of
// windows and stations onto the snow, a glow round the lamps, smoke from the
// chimneys. All of it on one mountain is painted in one draw; nothing here is
// a light. Light is added to the picture, smoke covers it (premultiplied).
import * as T from 'three'
import {clamp,random} from './trails.js'
import {gondolaLine,gauge,hang} from './gondola.js'
import {cable,operatorHut,dragLine} from './chairlift.js'
import {drawnGround,flues,lamps} from './homestead.js'
const {abs,cos,sin,min,max}=Math
// How far a floodlight's beam leans over the piste for each metre down.
const POOL=0,GLOW=1,SMOKE=2,BEAM=3,LEAN=.62
const vertexShader=`attribute vec4 lit;
uniform float time;uniform vec2 drift;
varying vec4 vLit;varying vec2 vAt;varying float vAge;
void main(){
  vLit=lit;vAt=uv;vAge=0.;vec3 p=position;
  float size=lit.y;
  if(lit.x>1.5&&lit.x<2.5){
    vAge=fract(time*.045+lit.z);
    p+=vec3(drift.x*vAge*vAge*7.+.35*sin(vAge*9.+lit.z*40.)*vAge,vAge*5.5,drift.y*vAge*vAge*7.+.35*cos(vAge*8.+lit.z*30.)*vAge);
    size=.34+1.9*vAge;
  }
  vec4 m=modelViewMatrix*vec4(p,1.);
  // A beam turns its breadth to the eye, whichever way that looks at it.
  if(lit.x>2.5){vec3 side=cross((modelViewMatrix*vec4(-lit.z*${LEAN},-1.,0.,0.)).xyz,m.xyz);m.xyz+=side/max(length(side),.001)*uv.x*size;vAge=time;}
  else if(lit.x>.5)m.xy+=uv*size;
  float away=length(m.xyz);
  vLit.w*=1.-smoothstep(140.,310.,away);
  // Nearer to the eye along its own ray: the snow banked against a wall takes the light too.
  m.xyz*=1.-min(.5,(lit.x>1.5?0.:.55)/away);
  gl_Position=projectionMatrix*m;
}`
const fragmentShader=`uniform vec3 smoke;uniform float bright;
varying vec4 vLit;varying vec2 vAt;varying float vAge;
void main(){
  vec3 warm=vec3(1.,.57,.20);
  if(vLit.x<1.5&&vLit.z>1.5)warm=vec3(.70,.85,1.); // floodlights: white, as alpine.js lights the piste
  if(vLit.x>2.5){
    // Fine snow in the air shows the light on its way down.
    float x=vAt.x*vAt.x,t=vAt.y,k=(1.-x)*(1.-x)*(1.-t)*(1.-t)/(1.+2.4*t)*smoothstep(0.,.03,t);
    k*=.82+.18*sin(vAt.x*5.+t*13.-vAge*1.3)*sin(vAt.x*3.-t*21.+vAge*.9);
    gl_FragColor=vec4(vec3(.62,.78,1.)*k*vLit.w*bright,0.);return;
  }
  if(vLit.x>1.5){
    float r=length(vAt),a=smoothstep(1.,.15,r)*smoothstep(0.,.08,vAge)*(1.-vAge)*(1.-vAge)*.62*vLit.w;
    gl_FragColor=vec4((smoke+warm*.22*exp(-vAge*9.))*a,a);return;
  }
  float k;
  if(vLit.x>.5){float r=length(vAt);k=max(0.,1.-r);k=k*k*(.5+1.4*k*k);}
  // A pool under a lamp is round; one before a window is wide, split by the glazing bar, and thins out.
  else if(vLit.z>.5){float r=min(1.,length(vAt));k=(1.-r*r);k*=k*.8;}
  else{float x=abs(vAt.x),y=vAt.y;k=smoothstep(1.,.45,x)*(1.-.3*smoothstep(.16,.02,x)*(1.-y))*smoothstep(0.,.10,y)*(1.-y)*(1.-y)*1.25;}
  gl_FragColor=vec4(warm*k*vLit.w*bright,0.);
}`
// The brushes, on snow or a floor at `ground`, and the one mesh they fill. `away`: how far x,z is from snow that must stay as it is.
function painter(c,ground,away){
  const pos=[],uv=[],lit=[],idx=[],rng=random(c.seed+977)
  const sheet=(nu,nv,at,kind,power,size=0,seed=0)=>{
    const o=pos.length/3
    for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){
      const [x,y,z,u,v,near=1]=at(i/nu,j/nv);pos.push(x,y,z);uv.push(u,v)
      const off=kind===POOL?away(x,z):1
      lit.push(kind,size.call?size(j/nv):size,seed,power*off*near)
      if(i<nu&&j<nv){const a=o+i*(nv+1)+j;idx.push(a,a+1,a+nv+1,a+1,a+nv+2,a+nv+1)}
    }
  }
  const card=(x,y,z,kind,power,size,seed=0)=>sheet(1,1,(i,j)=>[x,y,z,i*2-1,j*2-1],kind,power,size,seed)
  const chimney=(x,y,z,power=1)=>{const s=rng();for(let k=0;k<16;k++)card(x,y,z,SMOKE,power*(.7+.3*rng()),0,s+k/16)}
  // Round, under a lamp; and out of a window at (u,v) of `at`, going the way (nu,nv).
  const round=(x,z,r,power)=>sheet(6,6,(i,j)=>{const a=i*2-1,b=j*2-1;return [x+a*r,ground(x+a*r,z+b*r)+.03,z+b*r,a,b]},POOL,power,0,1)
  // `y` is the height it falls from: snow far below gets little of it.
  const window=(at,u,v,nu,nv,wide,long,power,y)=>sheet(2,4,(i,j)=>{
    const a=(i*2-1)*(wide/2+j*long*.22),[x,z]=at(u+nu*j*long-nv*a,v+nv*j*long+nu*a)
    const g=ground(x,z);return [x,g+.03,z,i*2-1,j,clamp(1.35-(y-g)/5,0,1)]
  },POOL,power)
  // What the crew's hut (operatorForm, `k` as big) spills, at x,z on a floor at y, turned by `s`: 1 or -1.
  const hut=(x,y,z,s,k=1)=>{
    for(const [nu,nv] of [[1,0],[-1,0],[0,1],[0,-1]])window((u,v)=>[x+u,z+v],nu*k,nv*k,nu,nv,1.8*k,3.2*k,.42,y+1.6)
    chimney(x+s*.6*k,y+3.1*k,z+s*.6*k,.6)
  }
  // Two floodlights under a chairlift station's housing, its rope at y.
  const housing=(x,y,z)=>{
    round(x,z,6.5,.42)
    for(const e of [-1,1])card(x+e*1.3,y+.12,z+e*2.4,GLOW,.55,1.3)
  }
  const mesh=()=>{
    const g=new T.BufferGeometry().setIndex(idx)
    for(const [name,a,n] of [['position',pos,3],['uv',uv,2],['lit',lit,4]])g.setAttribute(name,new T.Float32BufferAttribute(a,n))
    const night=c.m.weather===5,wind=c.wind??{dx:0,dz:0}
    const m=new T.Mesh(g,new T.ShaderMaterial({vertexShader,fragmentShader,transparent:true,premultipliedAlpha:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{time:{value:0},drift:{value:new T.Vector2(clamp(wind.dx||0,-1,1),clamp(wind.dz||0,-1,1))},bright:{value:night?1:.7},smoke:{value:new T.Color(night?'#56647e':'#a9a3ad').convertLinearToSRGB()}}}))
    m.frustumCulled=false
    return m
  }
  return {pos,idx,sheet,card,chimney,round,window,hut,housing,mesh}
}
// For the small station a boarding is shown at (boardview.js), or null while the lamps are out. It stands on the run-out, clear of the skied piste.
export function stageLight(c,ground,draw,away=()=>1){
  if(lamps(c)<.9)return null
  const p=painter(c,ground,away);draw(p);return p.mesh()
}
// Open village: the existing batched smoke material also works in daylight.
// No artificial lift lighting and no pools on the open mountain's pistes.
function paintVillage(c,p,h,day=false){
  const k=h.scale,co=cos(h.yaw),si=sin(h.yaw),at=(u,v)=>[h.x+k*(u*co+v*si),-h.d+k*(v*co-u*si)]
  if(h.flue){const [u,y,v]=h.flue,[x,z]=at(u,v);p.chimney(x,h.y+k*y,z,day?.62:.79)}
  if(h.window){
    const [u,y,v]=h.window,[x,z]=at(u,v)
    if(h.tag==='lamp'){p.round(x,z,4.2,.56);p.card(x,h.y+y,z,GLOW,.72,.86)}
    else p.window(at,u,v,0,1,1.45,3.9,.55,h.y+k*y)
  }
}
export function villageEvening(c,homes){
  const p=painter(c,drawnGround(c),(x,z)=>clamp((c.border(x,-z)-1)/2,0,1))
  for(const h of homes)paintVillage(c,p,h,true)
  return p.mesh()
}
// `homes`: what scenery.js notes of every hut, {kind,x,y,d,scale,yaw}; `floods`: the floodlights along the piste, {x,d,s};
// `lifts`: the courses whose lifts stand here, one each on the open mountain (open-lifts.js).
export function evening(c,homes,floods,lifts=[c]){
  // The piste keeps the snow it has.
  const off=c.open?(x,d)=>c.nearest(x,d).own:(x,d)=>abs(x-c.center(d))-c.half(d)
  const p=painter(c,drawnGround(c),(x,z)=>clamp(off(x,-z)/.8,0,1)),{pos,idx,sheet,card,chimney,round,window}=p,ground=drawnGround(c)
  for(const h of homes){
    const co=cos(h.yaw),si=sin(h.yaw),k=h.scale,at=(u,v)=>[h.x+k*(u*co+v*si),-h.d+k*(v*co-u*si)],high=y=>h.y+k*y
    if(h.kind==='chalet'){
      for(const s of [-1,1]){
        for(const j of [-1,0,1]){
          window(at,s*3.15,j*1.42,s,0,1.1,4.2,.62,high(2.1))
          if(j||s<0)window(at,j*1.86,s*3.45,0,s,1.4,4.4,.6,high(2.2))
        }
        for(const j of [-1,1]){const [x,z]=at(j*1.86,s*2.45);card(x,high(2.2),z,GLOW,.16,1.7)}
      }
      const [lx,lz]=at(.76,2.62);card(lx,high(2.62),lz,GLOW,.5,.8)
      const [x,z]=at(-1.8,-1);chimney(x,high(6.4),z)
    }else if(h.kind==='village')paintVillage(c,p,h)
    else if(h.kind==='kiosk')window(at,0,1.05,0,1,1.7,3.4,.55,high(1.6))
    else if(h.door!=null&&h.base){
      window(at,h.door,h.base[3],0,1,1.8,4.2,.5,high(1.6))
      const flue=flues[h.kind]
      if(flue){const [u,y,v]=flue,[x,z]=at(u,v);chimney(x,high(y),z,.8)}
    }
  }
  for(const {x,d,s} of floods){
    card(x-s*1.68,c.heightAt(x,d)+7.72,.35-d,GLOW,1,2.4,2)
    const top=c.heightAt(x,d)+7.7,fall=7.6;sheet(2,8,(i,j)=>[x-s*(1.68+LEAN*fall*j),top-fall*j,.35-d,i*2-1,j],BEAM,1,j=>.5+2.7*j,s)
    // From the piste's edge outward: a round pool would run in over it between its corners.
    const r=7;sheet(5,8,(i,j)=>{const v=j*2-1,D=d+v*r,X=c.center(D)+s*(c.half(D)+.01+i*r);return [X,ground(X,-D)+.03,-D,i,v]},POOL,.4,0,2)
  }
  for(const c of lifts){
    // The chairlift's end stations: two floodlights under each housing, and the operator's hut.
    if(c.chair!==null){
      const track=cable(c),low=track.nodes.at(-1)
      for(const n of [track.nodes[0],low])p.housing(n.x,n.y,n.z)
      const hut=operatorHut(c,low);p.hut(hut.x,hut.y,-hut.d,track.side>0?1:-1)
    }
    // The button's or T-bar's two ends: the crew's hut and the lamp on the mast.
    const drag=dragLine(c)
    if(drag)for(const d of [drag.d0,drag.d1]){
      const x=drag.at(d),y=c.heightAt(x,d)
      p.hut(x-2.6,y+.02,-d,1,1.1);round(x,-d,4.5,.4);card(x+.42,y+4.62,-d,GLOW,.5,.9)
    }
    // The gondola's: light spills over the edge of the deck, and the strips at the way in glow.
    if(c.lift===null)continue
    const line=gondolaLine(c)
    for(const st of line.stations){
      const place=(u,l)=>{const p=line.at(st.s+st.dir*u,l);return [p.x,-p.d]},edge=gauge/2+3.2
      for(const s of [-1,1])window(place,6.5,s*edge,0,s,16,5,.24,st.y+1.2)
      window(place,-5.2,0,-1,0,10,4,.26,st.y+1.2)
      for(const s of [-1,1])for(const u of [2,8,15]){const [x,z]=place(u,s*(gauge/2+1.6));card(x,st.y+hang+1.4,z,GLOW,.34,1.6)}
      for(const u of [1.35,4.65]){const [x,z]=place(u,edge+.15);card(x,st.y+1.75,z,GLOW,.4,.75)}
    }
  }
  // In order down the hill, so that only the stretch near the rider is drawn (`reach`).
  const tris=[];for(let i=0;i<idx.length;i+=3)tris.push([-pos[idx[i]*3+2],idx[i],idx[i+1],idx[i+2]])
  tris.sort((a,b)=>a[0]-b[0])
  const m=p.mesh(),g=m.geometry.setIndex(tris.flatMap(t=>t.slice(1)))
  m.userData.reach=(d,up=50)=>{
    let a=0,b=tris.length
    while(a<b&&tris[a][0]<d-up)a++
    while(b>a&&tris[b-1][0]>d+320)b--
    g.setDrawRange(a*3,(b-a)*3)
  }
  return m
}
