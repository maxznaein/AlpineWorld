// Distant scenery only. The course and run clock select a single quiet valley crossing.
import * as T from 'three'
import {Parts,disposeTree} from './mesh.js'
import {random,clamp} from './trails.js'

const section=260,period=137,kinds=['paraglider','helicopter','aircraft']
export function flightPlan(course,band,window){
  const pick=random(course.seed+Math.imul(band+1,7817)+Math.imul(window+1,31013))
  if(pick()<.22)return null
  const kind=kinds[Math.floor(pick()*3)],distance=band*section+section+(kind==='aircraft'?194:95)
  const sample=clamp(distance,0,course.length),heading=(kind==='paraglider'?.74:kind==='helicopter'?.23:.53)+(pick()<.5?Math.PI:0)
  return {kind,heading,start:6+pick()*93,duration:kind==='paraglider'?29:kind==='helicopter'?18:22,
    x:course.center(sample)+(pick()-.5)*96,y:course.middle(sample)+(kind==='aircraft'?175:kind==='helicopter'?100:89),z:-distance}
}
function panel(p,color,a,b,c,d){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...d],3))
  g.setIndex([0,1,2,0,2,3]);p.add(g,color)
}
const vertices=p=>p.parts.reduce((n,g)=>n+g.attributes.position.count,0)
function paraglider(p){
  // A sectioned ram-air wing, with curling tips and a darker underside lip.
  const rim=(i,edge)=>{
    const t=i/7,arch=2.6-2.55*t*t,sweep=-1.15*t*t
    const [x,y]=[[1.05,.04],[.48,.41],[-1.32,-.12],[.94,-.19]][edge]
    return [sweep+x*(1-.58*t*t),arch+y,5.5*t]
  }
  for(let i=-7;i<7;i++){
    const top=Math.abs(i+.5)>5?'#124e60':i===1||i===2?'#f8cd72':i%2?'#f57c38':'#ea6336'
    for(let e=0;e<3;e++)panel(p,e===2?'#ba552e':top,rim(i,e),rim(i+1,e),rim(i+1,e+1),rim(i,e+1))
  }
  for(const side of [-1,1])for(const rib of [3,6])p.bar('#60584b',.035,[.04,-2.7,.24*side],rim(rib*side,0),.028,3)
  p.oval('#253747',-.16,-3.2,0,.61,.44,.27,0,0,-.35,8)
  p.oval('#edc686',.16,-2.67,0,.20,.23,.20,0,0,0,8)
}
function helicopter(p){
  p.oval('#e8663b',.28,-.08,0,2.12,.88,.86,0,0,.04,12)
  p.oval('#365569',1.13,.15,0,1.18,.68,.83,0,0,.04,12)
  p.oval('#cf5634',-.68,.70,0,1.18,.31,.54,0,0,0,8)
  p.bar('#e47839',.47,[-1.22,.1,0],[-5.45,.55,0],.13,6)
  panel(p,'#f2cb78',[-4.95,.44,0],[-5.64,1.5,0],[-5.32,1.63,0],[-4.55,.56,0])
  panel(p,'#d9b68a',[-4.25,.53,-.93],[-4.67,.53,-.93],[-4.77,.53,.93],[-4.3,.53,.93])
  for(const s of [-1,1]){
    p.bar('#424d52',.071,[-1.14,-.52,.47*s],[-.86,-1.18,.78*s],.071,5)
    p.bar('#424d52',.071,[1.05,-.46,.46*s],[.91,-1.18,.78*s],.071,5)
    p.line('#54606a',.085,[-1.78,-1.18,.79*s],[1.52,-1.18,.79*s],[1.88,-1.02,.79*s])
  }
  p.bar('#4c5756',.09,[0,.7,0],[0,1.34,0],.09,6)
  const start=vertices(p)
  for(let blade=0;blade<4;blade++){
    const point=(x,z)=>{const a=blade*Math.PI/2;return [x*Math.cos(a)-z*Math.sin(a),1.35,x*Math.sin(a)+z*Math.cos(a)]}
    panel(p,'#47555c',point(.15,-.075),point(4.95,-.22),point(5.12,.045),point(.15,.09))
  }
  return start
}
function aircraft(p){
  p.oval('#e7e9e2',0,0,0,3.2,.34,.34,0,0,0,10)
  for(const s of [-1,1]){
    panel(p,'#c6d6de',[.72,0,.2*s],[-.76,.15,3.7*s],[-1.17,.14,3.65*s],[-.55,0,.2*s])
    panel(p,'#b2c4cc',[-1.87,.08,.12*s],[-2.72,.19,1.43*s],[-2.99,.15,1.39*s],[-2.6,.08,.12*s])
  }
  panel(p,'#c8d7dc',[-1.85,.14,0],[-2.66,1.28,0],[-2.95,1.27,0],[-2.68,.12,0])
  const start=vertices(p)
  // Two narrow threads bloom into a translucent trace and vanish at the far end.
  for(const s of [-1,1]){
    const at=(i,side)=>{
      const u=i/8
      return [-3-69*u,.03+1.5*u*u,s*(1.1+.95*u)+(.13+1.07*u)*side+.45*u*Math.sin(8*u)]
    }
    for(let i=0;i<8;i++)panel(p,'#edf1ec',at(i,-1),at(i+1,-1),at(i+1,1),at(i,1))
  }
  return start
}
export function flightMesh(kind){
  const p=new Parts(),moving=kind==='helicopter'?helicopter(p):kind==='aircraft'?aircraft(p):(paraglider(p),-1),g=p.geo()
  // These cross above the basin: its dense ground fog turns distant fabric as white as snow.
  const m=new T.MeshBasicMaterial({vertexColors:true,fog:false,side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true})
  if(kind==='aircraft'){
    const c=g.attributes.color,pos=g.attributes.position,rgba=new Float32Array(c.count*4)
    for(let i=0;i<c.count;i++){
      const u=clamp((-pos.getX(i)-3)/69)
      rgba.set([c.getX(i),c.getY(i),c.getZ(i),i<moving?1:.60*(1-u)*(1-.20*Math.sin(u*21))],i*4)
    }
    g.setAttribute('color',new T.BufferAttribute(rgba,4))
  }else if(kind==='helicopter'){
    const mask=new Float32Array(g.attributes.position.count);mask.fill(1,moving)
    g.setAttribute('rotor',new T.BufferAttribute(mask,1));const angle=m.userData.angle={value:0}
    m.onBeforeCompile=s=>{
      s.uniforms.rotorAngle=angle
      s.vertexShader='attribute float rotor; uniform float rotorAngle;\n'+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nif (rotor > .5) transformed.xz=mat2(cos(rotorAngle),sin(rotorAngle),-sin(rotorAngle),cos(rotorAngle))*transformed.xz;')
    }
  }
  const mesh=new T.InstancedMesh(g,m,1);mesh.name='Distant '+kind
  return mesh
}
const view=new T.Frustum(),pv=new T.Matrix4(),bound=new T.Sphere()
class SkyTraffic{
  constructor(parent){
    this.root=new T.Group();this.root.name='Far valley traffic';parent.add(this.root)
    this.models=new Map()
  }
  hide(){if(this.shown)this.shown.visible=false;this.shown=null}
  dispose(){disposeTree(this.root);this.models.clear()}
  update(w,r,t){
    const band=Math.max(0,Math.floor(r.d/section)),win=Math.floor(t/period)
    if(this.band!==band||this.win!==win){
      this.band=band;this.win=win;this.sounded=false;this.plan=flightPlan(w.c,band,win)
    }
    const plan=this.plan,age=t-win*period-(plan?.start??Infinity)
    if(!plan||age<0||age>=plan.duration)return this.hide()
    const f=age/plan.duration,edge=r.d-band*section,speed=plan.kind==='paraglider'?3.3:plan.kind==='helicopter'?10:14
    const u=(f-.5)*plan.duration*speed,fade=Math.min(1,age/2,(plan.duration-age)/2,clamp(edge/20),clamp((section-edge)/20))
    if(fade<=.01)return this.hide()
    const pos=bound.center.set(plan.x+u*Math.cos(plan.heading),plan.y+(plan.kind==='paraglider'?-f*5:0),plan.z-u*Math.sin(plan.heading))
    bound.radius=plan.kind==='aircraft'?76:8
    // An out-of-view crossing builds no model, animates no rotor and makes no sound.
    w.camera.updateWorldMatrix(true,false)
    view.setFromProjectionMatrix(pv.multiplyMatrices(w.camera.projectionMatrix,w.camera.matrixWorldInverse))
    if(!view.intersectsSphere(bound))return this.hide()
    let mesh=this.models.get(plan.kind)
    if(!mesh){mesh=flightMesh(plan.kind);this.models.set(plan.kind,mesh);this.root.add(mesh)}
    if(mesh!==this.shown){this.hide();mesh.visible=true;this.shown=mesh}
    mesh.position.copy(pos);mesh.rotation.y=plan.heading
    mesh.rotation.x=plan.kind==='paraglider'?.07*Math.sin(age*.37):0;mesh.material.opacity=.80*fade
    if(plan.kind==='helicopter'){
      mesh.material.userData.angle.value=age*16
      if(!this.sounded&&fade>.7){
        this.sounded=true
        for(let i=0;i<4;i++)w.localAmbience.tone?.(66-i,.22,.006,i*.14)
      }
    }
  }
}
const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')

export function updateSky(w,r,freeze){
  const c=w.c
  if(!w.localAmbience||!r||!c?.m||!w.scenery?.root||w.calm||reduced?.matches||w.rung>1||w.birds?.raptorVisible||c.m.dark||c.m.weather===5||c.m.type==='snow'||c.day?.sky?.visual==='alpine-storm')return w.skyTraffic?.hide()
  if(freeze)return // keep the current view for a paused photograph
  const t=w.mode==='ride'?r.time:w.time
  if(!(t>0))return w.skyTraffic?.hide()
  ;(w.skyTraffic??=new SkyTraffic(w.scenery.root)).update(w,r,t)
}
