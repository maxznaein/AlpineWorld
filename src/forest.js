import * as T from 'three'
import {vec,group,put,disposeTree,TAU} from './mesh.js'
import {random,clamp,mix,smooth} from './trails.js'
import {lightSets,sunGLSL,sunShade} from './alpine.js'
import {windGLSL,shelter} from './wind.js'
import {cable,dragLine} from './chairlift.js'
import {keepClear,kept} from './folk.js'
import {contact} from './solids.js'
import {gondolaClear} from './gondola.js'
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
function sway(material,uniforms,instanced){
  material.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    // Firs below the sun line are near-black against the lit range, their
    // snow loads blue. A crown that stands up into the sun is gold from the top.
    s.fragmentShader='uniform vec3 treeShade,treeSun;uniform float deepen;varying float vSun;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      diffuseColor.rgb*=mix(1.,smoothstep(.0,.3,dot(diffuseColor.rgb,vec3(.34))),deepen*(1.-vSun))*mix(treeShade,treeSun,vSun);`)
    s.vertexShader=swayGLSL+sunGLSL+'varying float vSun;\n'+(instanced?'attribute float open;\n':'attribute vec4 bend;\n')+s.vertexShader.replace('#include <project_vertex>',instanced?`
      vec4 mvPosition=instanceMatrix*vec4(transformed,1.);
      {
        vec2 root=instanceMatrix[3].xz;
        float h=length(instanceMatrix[1].xyz);
        float reach=length(position.xz)*h;
        float sp=windAt(root)*mix(${shelter.toFixed(3)},1.,open);
        float g=gustAt(root);
        float f=6.2832*(.095+5.1/max(h,2.5));
        float n=root.x*.72+root.y*.13+position.x*41.+position.z*23.;
        mvPosition.xz+=treeBend(root,h,position.y,open);
        mvPosition.xz+=windDir*reach*sp*(.0042+.0052*g)*(.62+.38*sin(f*2.6*windTime+n));
        mvPosition.y+=reach*(.011+.0047*sp+.026*g)*sin(f*3.1*windTime+n+position.y*16.);
      }
      vSun=sunReach(mvPosition.xyz);
      mvPosition=modelViewMatrix*mvPosition;
      gl_Position=projectionMatrix*mvPosition;`:`
      vec4 mvPosition=vec4(transformed,1.);
      mvPosition.xz+=treeBend(bend.xy,bend.z,step(.5,fract(uv.y*2.)),bend.w);
      vSun=sunReach(mvPosition.xyz);
      mvPosition=modelViewMatrix*mvPosition;
      gl_Position=projectionMatrix*mvPosition;`)
  }
  return material
}
const hash=(a,b)=>{const v=sin(a*12.9898+b*78.233)*43758.5453;return v-floor(v)}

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
  const share=(larches[c.m.id]??.06)*(row?1:.5)*(1+e)
  if(q<share)return LARCH
  if(q>1-(.025+.09*e)*(row?1:.25))return SNAG
  return (c.m.snow>23||c.m.weather===3?laden:dusted)[floor(8*r)]
}
function scatter(c,d0,line,keep){
  const density=c.m.forest*(c.tuning.trees/100)
  const rng=random(Math.floor(c.seed*620+d0*53))
  const result=[],drag=dragLine(c),nodes=line?.nodes,side=line?.side,top=nodes?-nodes[0].z:0,foot=nodes?-nodes.at(-1).z:0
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
      sway+=c.wind.dx*h*.085*e
      lean=c.wind.dz*h*.085*e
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
    const y=c.heightAt(x,d)-max(h*.044,.17)
    // Bare trees stay cards up close: they have no boughs to grow.
    result.push({x,y,d,h,width,rot,sway,lean,facing,near:near&&h>2.6&&!bare(tx),tx,glow,e})
  }
  for(const side of [-1,1]){
    if(d0<0&&density>.25){
      for(const [d,offset,h,tx] of [[8,1.9,13.5,1],[13,3,11.2,0],[16.8,2.5,6.3,4],[23,6,9.4,0],[29,2,5.1,6],[42,4,10,2],[49,1.8,5.5,1]]){
        const distance=d+(side<0?6:0)
        tree(distance,side*(c.half(distance)+offset),h,tx,1.08,true,true)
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
        const tx=species(c,rng(),rng(),row,c.exposure(d)),young=c.m.snow>23||c.m.weather===3?4:5
        const intensity=(.68+rng()*.55)*(tx===SNAG?.86:1)
        tree(d,offset,size*(tx===LARCH?1.08:1),tx,intensity,lateral<10.55)
        if(row<=1&&rng()>.45)tree(d+1.2,offset+side*(.65+rng()),size*(.23+.24*rng()),young,intensity*.96,false)
      }
    }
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
export function plantings(c,keep=keepClear(c)){
  const line=cable(c),out=[]
  for(let d=-28;d<c.length+229;d+=90)out.push(...scatter(c,d,line,keep))
  return out
}
function treeLine(parent,items,material){
  const pos=[],uv=[],color=[],idx=[],bend=[]
  const plane=(t,rot,width,extra)=>{
    const {x,y,d,h,tx,sway,lean,facing,glow}=t,z=-d
    const ax=width*cos(rot)*facing,dz=sin(rot)*width*facing
    const u=.25*(tx%4),v=tx<4?.5:0,i=pos.length/3
    pos.push(x-ax,y,z-dz,x+ax,y,z+dz,x+ax+sway,y+h,z+dz+lean,x-ax+sway,y+h,z-dz+lean)
    for(let k=0;k<4;k++)bend.push(x,z,h,t.e)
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
  g.setAttribute('bend',new T.Float32BufferAttribute(bend,4))
  const m=put(parent,g,material)
  m.renderOrder=4
}
export class Forest{
  constructor(parent,c,assets,keep=keepClear(c)){
    this.root=group(parent)
    this.sections=[]
    this.count=0
    const color=(c.m.light||lightSets[c.m.weather])[12]
    const wind=this.wind=c.wind.uniforms(),shade=sunShade(c),low=shade.low
    Object.assign(wind,{sunEdge:shade.uniforms.sunEdge,deepen:{value:.85*low},
      treeShade:{value:new T.Color().setRGB(mix(1,.4,low),mix(1,.5,low),mix(1,.78,low))},treeSun:{value:new T.Color().setRGB(1+.16*low,1,1-.2*low)}})
    const tree=sway(new T.MeshBasicMaterial({map:assets.spruce,color,alphaTest:.31,side:T.DoubleSide,vertexColors:true}),wind,false)
    const branches=sway(new T.MeshBasicMaterial({map:assets.boughs,color,alphaTest:.38,side:T.DoubleSide,vertexColors:true}),wind,true)
    const bark=sway(new T.MeshLambertMaterial({vertexColors:true}),wind,true)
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
    const pivot=new T.Object3D()
    const line=cable(c)
    this.snowy=c.m.snow>23||c.m.weather===3
    for(let d=-28;d<c.length+229;d+=90){
      const g=group(this.root)
      const extra=group(g)
      const trees=scatter(c,d,line,keep)
      treeLine(g,trees.filter(t=>t.near||t.h>.01&&abs(t.x-c.center(t.d))<41),tree)
      treeLine(extra,trees.filter(t=>!t.near&&abs(t.x-c.center(t.d))>=41),tree)
      this.count+=trees.length
      const near=[]
      for(const t of trees)if(t.near){
        pivot.position.set(t.x,t.y,-t.d)
        pivot.scale.set(t.h*t.width,t.h,t.h*t.width)
        pivot.rotation.y=t.d*.39
        pivot.updateMatrix()
        near.push({d:t.d,x:t.x,y:t.y,h:t.h,e:t.e,loaded:t.tx===4||t.tx===6,matrix:pivot.matrix.clone(),shape:[0,3,1,0,2,1,2,3][t.tx]})
      }
      this.sections.push({g,d,near,extra,trees})
    }
    this.lastD=-Infinity
    this.grow=new T.Matrix4()
    this.scale=vec()
  }
  update(t,d,quality){
    this.wind.windTime.value=t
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
        // Full branches grow out of the flat tree over the last few metres
        // of approach, so a crown never appears from one frame to the next.
        const k=smooth(detail,detail-11,tree.d-d)
        const matrix=k<1?this.grow.copy(tree.matrix).scale(this.scale.set(k,.82+.18*k,k)):tree.matrix
        o.geometry.attributes.open.setX(o.count,tree.e)
        o.setMatrixAt(o.count++,matrix)
        this.stem.geometry.attributes.open.setX(this.stem.count,tree.e)
        this.stem.setMatrixAt(this.stem.count++,matrix)
      }
    }
    for(const o of [this.stem,...this.boughs]){
      o.visible=o.count>0
      if(o.visible)o.instanceMatrix.needsUpdate=o.geometry.attributes.open.needsUpdate=true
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
  dispose(){disposeTree(this.root)}
}
