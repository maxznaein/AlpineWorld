import * as T from 'three'
import {vec,group,put,disposeTree,TAU} from './mesh.js'
import {random,clamp,mix,smooth} from './trails.js'
import {lightSets} from './alpine.js'
import {dragLine} from './chairlift.js'
const {abs,min,max,sin,cos,round,floor,atan2,exp,pow,hypot}=Math

// Each bough carries two views rendered from the same needle structure.
// The outstretched branch, dropped tips and top crust follow a radial
// skeleton with irregular whorls, holes and a different tilt at every tip.
function crown(type){
  const rand=random(951+type*4231)
  const pos=[],uv=[],col=[],idx=[]
  const load=[1.48,.56,2.24,.94][type]
  const shape=[1,.91,1.09,.86][type]
  const start=[.132,.193,.102,.247][type]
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
        return vec(px,py+length*(v-.623)*.671,pz)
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
function stem(){
  const g=new T.CylinderGeometry(.0021,.0124,.99,8,7,false).translate(0,.49,0)
  const attr=g.attributes.position
  const color=[]
  for(let i=0;i<attr.count;i++){
    const a=Math.atan2(attr.getZ(i),attr.getX(i))
    const band=1+.28*sin(a*2.79+attr.getY(i)*6.78)+.15*cos(i*1.271)
    color.push(.103*band,.073*band,.059*band)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(color,3))
  return g
}
function scatter(c,d0){
  const density=c.m.forest*(c.tuning.trees/100)
  const rng=random(Math.floor(c.seed*620+d0*53))
  const result=[],drag=dragLine(c)
  function tree(d,dx,h,tx,glow,near){
    // Keep a break in the forest for the moving cable and its carriers.
    if(d>44&&d<396&&dx>c.half(d)+.5&&dx<c.half(d)+13.4)return
    if(drag&&d>drag.d0-5&&d<drag.d1+5&&Math.abs(c.center(d)+dx-drag.at(d))<5.5)return
    const x=c.center(d)+dx
    const y=c.heightAt(x,d)-max(h*.044,.17)
    // A high centre of gravity allows slender trees to bend slightly.
    const rot=atan2(dx,29)*.93+(rng()-.5)*.48
    const width=(.9+rng()*.38)*(tx===5?.95:1)
    const sway=h*(rng()-.5)*.047
    const facing=rng()<.52?-1:1
    result.push({x,y,d,h,width,rot,sway,facing,near,tx,glow})
  }
  for(const side of [-1,1]){
    if(d0<0&&density>.25){
      for(const [d,offset,h,tx] of [[8,1.9,13.5,1],[13,3,11.2,0],[16.8,2.5,6.3,4],[23,6,9.4,3],[29,2,5.1,6],[42,4,10,2],[49,1.8,5.5,7]]){
        const distance=d+(side<0?6:0)
        tree(distance,side*(c.half(distance)+offset),h,tx,1.08,true)
      }
    }
    for(let row=0;row<7;row++){
      const count=round((row===0?18:row<5?27:21)*density)
      for(let j=0;j<count;j++){
        const d=d0+rng()*90
        if(d<2||d>c.length+193||d<30&&row<1)continue
        const clear=sin(c.seed+d*.032+side*2.7)+cos(c.seed*.31+d*.074+row*.774)
        if(d>65&&clear>1.17&&row<4)continue
        if(d>c.length-53&&d<c.length+46&&row<=1)continue
        const lateral=2.03+row*5+rng()*(row?10:6)
        const offset=(c.half(d)+lateral)*side
        const size=(row?4.65:3.58)+rng()*(row?10.91:8.67)
        const r=rng(),loaded=c.m.snow>23||c.m.weather===3
        let tx=floor(8*r)
        if(loaded&&rng()>.49)tx=r>.43?6:4
        const intensity=.68+rng()*.55
        tree(d,offset,size,tx,intensity,lateral<10.55)
        if(row<=1&&rng()>.45)tree(d+1.2,offset+side*(.65+rng()),size*(.23+.24*rng()),4,intensity*.96,false)
      }
    }
  }
  return result
}
function treeLine(parent,items,material){
  const pos=[],uv=[],color=[],idx=[]
  const plane=(t,rot,width,extra)=>{
    const {x,y,d,h,tx,sway,facing,glow}=t,z=-d
    const ax=width*cos(rot)*facing,dz=sin(rot)*width*facing
    const u=.25*(tx%4),v=tx<4?.5:0,i=pos.length/3
    pos.push(x-ax,y,z-dz,x+ax,y,z+dz,x+ax+sway,y+h,z+dz,x-ax+sway,y+h,z-dz)
    uv.push(u+.0007,v+.001,u+.2493,v+.001,u+.2493,v+.499,u+.0007,v+.499)
    idx.push(i,i+1,i+2,i,i+2,i+3)
    const ambient=.56+.14*sin(x)
    const bright=glow*(extra?.74:1)
    for(const f of [ambient,ambient,1,1])color.push(f*bright,f*bright*(.965+.035*f),bright*(.59+.41*f))
  }
  for(const tree of items){
    const width=.25*tree.h*tree.width
    plane(tree,tree.rot,width,false)
    // Every tree gets a crossed card so none turns into an edge-on sliver when seen from the side or the lift.
    plane(tree,tree.rot+1.38,width*.89,true)
  }
  if(!pos.length)return
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(color,3))
  const m=put(parent,g,material)
  m.renderOrder=4
}
export class Forest{
  constructor(parent,c,assets){
    this.root=group(parent)
    this.sections=[]
    this.count=0
    const color=lightSets[c.m.weather][12]
    const tree=new T.MeshBasicMaterial({map:assets.spruce,color,alphaTest:.31,side:T.DoubleSide,vertexColors:true})
    const branches=new T.MeshBasicMaterial({map:assets.boughs,color,alphaTest:.38,side:T.DoubleSide,vertexColors:true})
    const bark=new T.MeshLambertMaterial({vertexColors:true})
    const breeze=this.breeze={value:0}
    branches.onBeforeCompile=s=>{
      s.uniforms.breeze=breeze
      s.vertexShader='uniform float breeze;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float n=instanceMatrix[3].x*.72+instanceMatrix[3].z*.13;
        transformed.x+=position.y*position.y*.0038*(sin(breeze*.85+n)+.42*sin(breeze*1.52+n*.37));
        transformed.y+=length(position.xz)*.012*sin(breeze*2.+n+position.y*16.);
      `)
    }
    const withInstances=(g,m,limit)=>{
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
    const pivot=new T.Object3D()
    for(let d=-28;d<c.length+229;d+=90){
      const g=group(this.root)
      const extra=group(g)
      const trees=scatter(c,d)
      treeLine(g,trees.filter(t=>t.near||t.h>.01&&abs(t.x-c.center(t.d))<41),tree)
      treeLine(extra,trees.filter(t=>!t.near&&abs(t.x-c.center(t.d))>=41),tree)
      this.count+=trees.length
      const near=[]
      for(const t of trees)if(t.near){
        pivot.position.set(t.x,t.y,-t.d)
        pivot.scale.set(t.h*t.width,t.h,t.h*t.width)
        pivot.rotation.y=t.d*.39
        pivot.updateMatrix()
        near.push({d:t.d,x:t.x,h:t.h,matrix:pivot.matrix.clone(),shape:[0,3,1,0,2,1,2,3][t.tx]})
      }
      this.sections.push({g,d,near,extra,trees})
    }
    this.lastD=-Infinity
  }
  update(t,d,quality){
    this.breeze.value=t
    if(abs(d-this.lastD)<1&&quality===this.quality)return
    this.quality=quality;this.lastD=d
    const ultra=quality==='ultra',eco=quality==='eco'
    const detail=eco?0:ultra?82:46
    this.stem.count=0
    for(const o of this.boughs)o.count=0
    for(const sec of this.sections){
      const offset=sec.d-d
      sec.g.visible=offset<(eco?167:ultra?290:241)&&offset>-112
      sec.extra.visible=ultra
      if(!sec.g.visible||eco)continue
      for(const tree of sec.near){
        if(tree.d-d>detail||tree.d-d< -9)continue
        const o=this.boughs[tree.shape]
        if(o.count>=o.instanceMatrix.count||this.stem.count>=this.stem.instanceMatrix.count)continue
        o.setMatrixAt(o.count++,tree.matrix)
        this.stem.setMatrixAt(this.stem.count++,tree.matrix)
      }
    }
    for(const o of [this.stem,...this.boughs]){
      o.visible=o.count>0
      if(o.visible)o.instanceMatrix.needsUpdate=true
    }
  }
  dispose(){disposeTree(this.root)}
}
