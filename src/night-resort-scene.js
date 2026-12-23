// After-hours presentation only. Reuse the mountain's own sky, cabin windows and
// groomer mesh. No spotlights/shadow maps, second simulation, or changes to snow.
import * as T from 'three'
import {Parts,disposeTree} from './mesh.js'
import {people,fixed} from './people.js'
import {gondolaClear} from './gondola.js'
const {abs,cos,sin,PI,hypot}=Math
const osCalm=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
const near=(o,x,d,r)=>abs(o.d-d)<r&&hypot(o.x-x,o.d-d)<r
const border=(c,x,d)=>c.border?c.border(x,d):abs(x-c.center(d))-c.half(d)
const point=(h,u,v)=>[h.x+h.scale*(u*cos(h.yaw)+v*sin(h.yaw)),-h.d+h.scale*(v*cos(h.yaw)-u*sin(h.yaw))]
const local=(w)=>!!w.localAmbience&&!w.cut&&!w.vrView&&!w.renderer?.xr?.isPresenting&&w.rung<=1&&
  (w.mode==='ride'||w.mode==='lift')&&(w.c?.m?.dark||w.c?.m?.weather===5)&&w.scenery?.ground
// Find one short, clear, low-gradient service pass on the far shoulder. Inspect
// scenery's original plan, including trees that are too far away to collide with.
export function nightLane(w){
  const c=w.c,ground=w.scenery.ground,qs=w.scenery.sections||[],fs=w.scenery.forest?.sections||[]
  const trees=fs.flatMap(q=>q.trees||[]),rocks=qs.flatMap(q=>q.plan?.rocks||[]),homes=qs.flatMap(q=>q.homes||[])
  const people=w.lift?.chairs?.crowd?.plan?.list||[],towers=w.lift?.chairs?.track?.nodes||[]
  if(c.open)return null // a different lift/ground layout; do not guess a service lane
  const liftClear=(x,d)=>{
    if(c.lift&&gondolaClear(c,x,d,4,4.8))return false
    if(c.tow&&d>c.tow.d0-10&&d<c.tow.d1+10&&abs(x-c.tow.at(d))<9)return false
    for(let i=0;i<towers.length;i++){
      const a=towers[i];if((i===0||i===towers.length-1)&&hypot(a.x-x,-a.z-d)<22)return false
      if(i){const b=towers[i-1],dx=a.x-b.x,dd=b.z-a.z,u=Math.max(0,Math.min(1,((x-b.x)*dx+(d+b.z)*dd)/(dx*dx+dd*dd||1)))
        if(hypot(x-b.x-u*dx,d+b.z-u*dd)<8)return false}
    }
    return true
  }
  for(const d of [63,56,84,77,125,180,231,260,365,378,c.length-130,c.length-65]){
    if(d<20||d+22>c.length)continue
    const obstacles=[...trees.filter(o=>abs(o.d-d)<36).map(o=>[o,.25*o.h*(o.width||1)]),...rocks.filter(o=>abs(o.d-d)<36).map(o=>[o,1.9*o.r]),
      ...homes.filter(o=>abs(o.d-d)<36).map(o=>[o,5.5*(o.scale||1)]),...people.filter(o=>abs(o.d-d)<36).map(o=>[o,2]),
      ...(c.solids||[]).filter(o=>abs(o.d-d)<36).map(o=>[o,o.R]),...towers.filter(o=>abs(-o.z-d)<36).map(o=>[{x:o.x,d:-o.z},2])]
    for(const gap of [13,18,23,28,33,38,43,48])for(const side of [1,-1]){
      const x=c.center(d)+side*(c.half(d)+gap),slope=(c.center(d+8)-c.center(d-8))/16,n=hypot(1,slope),dx=slope/n,dd=1/n
      let ok=true
      for(let k=-9;k<=9&&ok;k+=1.5){
        const a=x+dx*k,b=d+dd*k
        ok=border(c,a,b)>9&&liftClear(a,b)&&!obstacles.some(([o,r])=>near(o,a,b,r+3.6))&&
          hypot(ground(a+.5,-b)-ground(a-.5,-b),ground(a,-b+.5)-ground(a,-b-.5))<.47
      }
      if(ok)return {x,d,dx,dd}
    }
  }
  return null
}
// Existing hand-built chalet glass supplies the interior; the new lamp and
// warm bands below the three real side windows place that light in the scene.
function lantern(h,g,c){
  const root=new T.Group(),side=Math.sign(c.center(h.d)-h.x)||1,b=new Parts()
  root.position.set(h.x,h.y,-h.d);root.rotation.y=h.yaw;root.scale.setScalar(h.scale)
  const mast=h.kind==='pylon',mount=mast?.37:3.09,level=mast?Math.min(5.35,h.clear-1.2):3.15
  b.block('#293442',mount*side,level,0,.25,.13,.54).block('#182433',(mount+.23)*side,level+.02,0,.32,.28,.62,0,0,0,-side*.46)
  b.block('#fff3cf',(mount+.38)*side,level-.035,0,.086,.15,.55,0,0,0,-side*.46)
  const fixture=new T.Mesh(b.geo(),new T.MeshBasicMaterial({vertexColors:true}));root.add(fixture)
  const pos=[],colors=[],idx=[],tint=new T.Color()
  function patch(u,v,ru,rv,col,strength,window){
    const nx=9,nz=8,base=pos.length/3;tint.set(col)
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
      const a=2*i/nx-1,b=2*j/nz-1,xx=u+ru*a,zz=v+rv*b
      const [x,z]=point(h,xx,zz),edge=border(c,x,-z)
      pos.push(xx,(g(x,z)-h.y+.047)/h.scale,zz)
      let k=window?Math.max(0,1-Math.pow(abs(a),3))*Math.max(0,1-Math.pow(abs(b),5))*(abs(b)<.12?.35:1):Math.max(0,1-a*a-b*b)**1.8
      k*=strength*Math.max(0,Math.min(1,(edge-.9)/1.6));colors.push(tint.r*k,tint.g*k,tint.b*k)
      if(i<nx&&j<nz){const t=base+j*(nx+1)+i;idx.push(t,t+nx+1,t+1,t+1,t+nx+1,t+nx+2)}
    }
  }
  if(mast)patch(5.5*side,0,6.6,8.0,'#dce9ff',.65,false)
  else patch(8.2*side,0,5.1,4.0,'#f6e6c5',.72,false)
  if(!mast)for(const z of [-1.42,1.42])patch(5.22*side,z,1.53,.44,'#ffc780',.66,true)
  const geo=new T.BufferGeometry().setIndex(idx);geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const spill=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));root.add(spill)
  return root
}
function machine(){
  const {p,c,i}=people.groomer,cols=fixed.map(h=>new T.Color(h)),rgb=new Float32Array(p.length)
  // Dim work paint and dark tracks; keep the existing bank of cream headlamps bright.
  for(let v=0;v<c.length;v++){cols[c[v]].toArray(rgb,v*3);if(c[v]!==15)for(let j=0;j<3;j++)rgb[v*3+j]*=.72}
  const g=new T.BufferGeometry().setIndex(Array.from(i));g.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from(p,k=>k*.001),3));g.setAttribute('color',new T.BufferAttribute(rgb,3));g.computeVertexNormals()
  const body=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,emissive:0x172032,emissiveIntensity:.28}))
  body.material.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance += .72 * vColor.rgb * smoothstep(.77,.91,vColor.g);')}
  // Two overlapping dipped beams illuminate the groomer's service strip, never
  // the marked run. The faint beam falls towards drawn snow; do not paste a hard white strip across corrugations.
  const pos=new Float32Array(2*5*9*3),color=new Float32Array(pos.length),idx=[],vtx=[]
  for(const s of [-1,1])for(let j=0;j<9;j++)for(let k=0;k<5;k++){
    const t=j/8,v=k/2-1,at=vtx.length,l=s*.82+v*(.35+1.55*t),fore=1.62+t*7.0
    vtx.push([l,fore,.10+2.46*(1-t)**2]);const gain=.19*(1-abs(v)**1.5)*Math.sin(PI*t)**.75*(1-t)**.6
    color.set([gain,gain*.88,gain*.62],at*3)
    if(k<4&&j<8)idx.push(at,at+5,at+1,at+1,at+5,at+6)
  }
  const gg=new T.BufferGeometry().setIndex(idx);gg.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));gg.setAttribute('color',new T.BufferAttribute(color,3))
  const light=new T.Mesh(gg,new T.MeshBasicMaterial({vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));light.frustumCulled=false
  return {body,light,vtx,baseColor:color.slice()}
}
export function nightShiftPose(lane,t){
  // Slow out-and-back pass; reversing down its own strip, blade stays pointed uphill.
  const dist=7.5*sin(t*.15),x=lane.x+lane.dx*dist,d=lane.d+lane.dd*dist
  return {x,d,yaw:Math.atan2(-lane.dx,lane.dd)}
}
export function clearNightResort(w){if(w.nightResort){disposeTree(w.nightResort.group);w.nightResort.group.removeFromParent();w.nightResort=null}}
export function updateNightResort(w,r,freeze){
  if(!local(w)){clearNightResort(w);return}
  if(w.nightResort?.course!==w.c)clearNightResort(w)
  let n=w.nightResort
  if(!n){
    const group=new T.Group();group.name='Resort after dark';w.scene.add(group)
    const huts=(w.scenery.sections||[]).flatMap(q=>q.homes||[]).filter(h=>h.kind==='chalet').slice(0,6)
    const nodes=w.lift?.chairs?.track?.nodes||[]
    for(let j=1;j<nodes.length-1&&huts.length<12;j+=2){
      const {x,y,z}=nodes[j],d=-z,f=w.scenery.ground(x,z)
      if(y-f>4&&border(w.c,x,d)>2)huts.push({kind:'pylon',x,y:f,d,scale:1,yaw:0,clear:y-f})
    }
    n=w.nightResort={course:w.c,group,huts:huts.map(h=>({h,mesh:null})),lane:nightLane(w)}
  }
  const cam=w.camera.position
  let first=null,second=null
  for(const a of n.huts){
    if(a.mesh)a.mesh.visible=false
    a.dist=(a.h.x-cam.x)**2+(a.h.d+cam.z)**2
    if(a.dist>120**2)continue
    if(!first||a.dist<first.dist){second=first;first=a}else if(!second||a.dist<second.dist)second=a
  }
  for(const a of [first,second])if(a){
    if(!a.mesh)n.group.add(a.mesh=lantern(a.h,w.scenery.ground,w.c))
    a.mesh.visible=true
  }
  if(!n.lane)return
  const l=n.lane,visible=hypot(l.x-cam.x,l.d+cam.z)<145&&(!r||hypot(l.x-r.x,l.d-r.d)>12)
  if(!visible){if(n.cat)n.cat.body.visible=n.cat.light.visible=false;return}
  if(!n.cat){n.cat=machine();n.group.add(n.cat.body,n.cat.light)}
  const {body,light,vtx,baseColor}=n.cat;body.visible=light.visible=true
  const calm=w.calm||osCalm?.matches
  // Update distant detail at 10 Hz; no simulation time or stored state is touched.
  const tick=calm?0:freeze?(n.tick??0):Math.floor(w.time*10)
  if(tick===n.tick)return
  n.tick=tick
  const {x,d,yaw}=nightShiftPose(l,tick/10),z=-d,ground=w.scenery.ground,s=sin(yaw),c=cos(yaw),height=(u,v)=>ground(x+u*c+v*s,z-u*s+v*c)
  body.position.set(x,height(0,0)+.035,z)
  body.rotation.set(-Math.atan((height(0,2)-height(0,-2))/4),yaw,Math.atan((height(1,0)-height(-1,0))/2),'YXZ')
  const a=light.geometry.attributes.position,tint=light.geometry.attributes.color
  for(let i=0;i<vtx.length;i++){const [u,v,h]=vtx[i],X=x+u*c+v*s,Z=z-u*s+v*c;a.setXYZ(i,X,ground(X,Z)+h,Z)
    const edge=Math.max(0,Math.min(1,border(w.c,X,-Z)-1.2));tint.setXYZ(i,baseColor[i*3]*edge,baseColor[i*3+1]*edge,baseColor[i*3+2]*edge)}
  a.needsUpdate=tint.needsUpdate=true
}

