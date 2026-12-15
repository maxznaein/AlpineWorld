import {Chairlift} from './chairlift.js'
import * as T from 'three'
import {vec,group,Parts,put,canvasTexture,disposeTree,PI,TAU} from './mesh.js'
import {random,clamp,mix,smooth} from './trails.js'
import {Forest} from './forest.js'
const {abs,min,max,cos,sin}=Math
const posts='#ff451c',navy='#122336',wood='#6c4232',snow='#edf3ff',slate='#495967',iron='#253647',glass='#283c4e',lamp='#ffcf80'

function chalet(b,x,y,z,scale=1){
  const house=new Parts()
  house.block(wood,0,1.27,0,6,4.3,4.4)
   .block(slate,0,.09,0,6.24,1.7,4.66)
  for(let i=0;i<14;i++)house.block(i%2?'#59331f':'#703e24',0,1+i*.17,0,6.12,.145,4.51)
  for(const s of [-1,1]){
    for(let j=0;j<7;j++){
      house.block(wood,0,3.37+.19*j,0,6.15-6.06*j/7,.215,4.53)
    }
    house.block(navy,1.8*s,4.1,0,4.06,.23,5.9,0,0,0,-s*.41)
     .block(snow,1.8*s,4.34,0,4.25,.41,6.05,.16,0,0,-s*.41)
     .block(wood,s*3.05,1.86,0,.27,3.12,4.83)
    for(let j=-1;j<2;j++){
      house.block(iron,j*1.84,2.1,2.306*s,1.18,1.45,.13)
       .block(lamp,j*1.84,2.1,2.391*s,1.06,1.32,.055)
       .block(wood,j*1.84,2.1,2.43*s,.08,1.32,.055)
       .block(wood,j*1.84,2.24,2.43*s,1.1,.08,.055)
       .block(snow,j*1.84,1.45,2.43*s,1.22,.12,.21)
       .block(iron,3.2*s,2.07,j*1.29,.16,1.39,.8)
       .block('#ffd497',3.29*s,2.07,j*1.29,.09,1.17,.66)
    }
    house.block(wood,0,1.1,2.85*s,7,.31,1.16)
     .block(wood,0,1.75,3.35*s,7,.12,.12)
     .block(snow,0,1.87,3.35*s,7,.12,.12)
    for(let k=-7;k<8;k++)house.block(wood,k*.46,1.42,3.35*s,.08,.62,.08)
  }
  house.block(slate,-1.8,4.87,-1,.63,2.9,.58).block(snow,-1.8,6.30,-1,.77,.17,.70,.06)
  b.add(house.geo().scale(scale,scale,scale),null,x,y,z,0,.29)
}
function boulder(b,x,y,z,r,random){
  // One craggy mesh: jittered facets, cold strata, snow only where a face looks up.
  // Same rng calls as before so the shared placement sequence is unchanged.
  const shape=random(),axis=random()*PI,tone=random()
  const h=.53+.48*shape,w=.79+.38*tone,l=1.03+.51*(1-shape)
  const g=new T.DodecahedronGeometry(r,2),p=g.attributes.position
  const hash=(a,b,c)=>{const v=sin(a*127.1+b*311.7+c*74.7+x*.37+z*.71)*43758.5;return v-Math.floor(v)}
  for(let i=0;i<p.count;i++){
    const k=1+.16*(hash(Math.round(p.getX(i)*40),Math.round(p.getY(i)*40),Math.round(p.getZ(i)*40))-.5)
    p.setXYZ(i,p.getX(i)*k,p.getY(i)*k,p.getZ(i)*k)
  }
  g.scale(w,h,l).rotateX(.19*(shape-.5)).rotateY(axis)
  g.computeVertexNormals()
  const n=g.attributes.normal,col=new Float32Array(p.count*3),rock=new T.Color(tone<.32?'#6c737d':tone<.67?'#5a616b':'#4a5058'),white=new T.Color(snow),c=new T.Color()
  for(let f=0;f<p.count;f+=3){
    const ny=(n.getY(f)+n.getY(f+1)+n.getY(f+2))/3,fy=(p.getY(f)+p.getY(f+1)+p.getY(f+2))/3/(r*h)
    const band=.86+.28*hash(Math.round(fy*5),1,2)
    if(ny>.5+.25*hash(f,3,4)-.18*fy)c.copy(white).multiplyScalar(.96+.04*hash(f,5,6))
    else c.copy(rock).multiplyScalar(band)
    for(let j=0;j<3;j++)c.toArray(col,(f+j)*3)
  }
  g.setAttribute('color',new T.BufferAttribute(col,3))
  b.add(g,null,x,y,z)
  if(tone>.54){
    const chip=new T.IcosahedronGeometry(.5*r)
    chip.scale(1,.86,1.32).rotateY(axis+.75)
    b.add(chip,'#44505b',x-.52*r,y+.07*r,z+.87*r)
  }
}
function fencing(b,c,d0,rng){
  const lit=c.m.weather===5
  for(let i=0;i<5;i++){
    const d=d0+18*i+4
    if(d<8||d>c.length-15)continue
    for(const s of [-1,1]){
      const x=c.center(d)+s*(c.half(d)-.38),z=-d,y=c.heightAt(x,d)
      b.block(s<0?'#0374ce':posts,x,y+.64,z,.075,1.70,.074,0,0,0,-.072*s)
       .block(snow,x+.038*s,y+1.12,z,.078,.202,.078,0,0,0,-.072*s)
       .block(navy,x+.064*s,y+1.44,z,.083,.145,.081)
    }
  }
  if(lit){
    for(let d=d0+12;d<d0+90;d+=45){
      if(d<4)continue
      for(const s of [-1,1]){
        const x=c.center(d)+s*(c.half(d)+.54),z=-d,y=c.heightAt(x,d)
        b.block(iron,x,y+3.86,z,.19,8.61,.19)
         .block(iron,x-s*.81,8.04+y,z,2,.16,.16)
         .block(slate,x-s*1.68,7.83+y,z,1.35,.63,.41,0,.52*s)
         .block('#ffffff',x-s*1.68,7.75+y,z+.2,1.27,.54,.18,0,.52*s)
      }
    }
  }
  if(d0>0&&d0<c.length-80&&rng()<.69){
    const s=rng()>.42?1:-1
    let prev=null
    for(let i=0;i<11;i++){
      const d=d0+3.3*i,x=c.center(d)+s*(c.half(d)+.68),y=c.heightAt(x,d),z=-d
      b.block(posts,x,y+.71,z,.066,1.74,.072)
      if(prev)for(const h of [.23,.47,.78,1.14,1.35])b.bar('#ff5422',.029,[x,y+h,z],[prev.x,prev.y+h,prev.z])
      prev={x,y,z}
    }
  }
}
function gantry(b,c){
  const d=c.length,x=c.center(d),y=c.heightAt(x,d),z=-d
  const width=c.half(d)+1.2
  for(const s of [-1,1]){
    const xx=x+s*width
    b.block(iron,xx,y+2,z,.38,9,.38)
     .block(posts,xx,y+.72,z,.81,4.8,.8,.12)
     .block(snow,xx,y+5.67,z,.41,.47,.45)
    b.bar(slate,.048,[xx,y+5,z],[xx+s*4,y,z+6])
  }
  b.block(navy,x,y+5.94,z,width*2+.85,1.52,.53)
  b.block('#d9fe33',x,y+6.75,z,width*2+.85,.13,.61)
  for(let i=0;i<8;i++)for(const s of [-1,1])for(let j=0;j<3;j++){
    const k=x+(width-i*.51-.8)*s
    b.block((i+j)%2?snow:navy,k,y+5.49+.44*j,z+.28,.51,.44,.024)
  }
}
export class Scenery{
  constructor(parent,c,assets){
    this.root=group(parent)
    this.sections=[]
    const rng=random(c.seed)
    this.forest=new Forest(this.root,c,assets)
    const mat=new T.MeshLambertMaterial({vertexColors:true})
    for(let d=-28;d<c.length+230;d+=90){
      const g=group(this.root)
      const b=new Parts()
      fencing(b,c,d,rng)
      for(let i=0;i<12;i++){
        const u=d+rng()*90,s=(i%2?1:-1),x=c.center(u)+s*(c.half(u)+4.6+rng()*17)
        if(u<5)continue
        boulder(b,x,c.heightAt(x,u)-.39,-u,.67+rng()*2.4,rng)
      }
      if(d<=c.length&&d+90>c.length){
        gantry(b,c)
        for(let k=0;k<6;k++){
          const t=c.length+23+Math.floor(k/2)*16
          const xx=c.center(t)+(k%2?-1:1)*(c.half(t)+1)
          chalet(b,xx,c.heightAt(xx,t),-t)
        }
      }
      if(d<0||d>60&&d<c.length-100&&rng()<.38){
        const u=d<0?36:d+26
        const xx=c.center(u)+(d<0?-1:rng()<.5?1:-1)*(c.half(u)+1)
        chalet(b,xx,c.heightAt(xx,u)-.2,-u,d<0?1.03:.95)
      }
      if(b.parts.length)b.mesh(g,mat)
      this.sections.push({g,d})
    }
    this.flags=[]
    for(const red of [false,true]){
      const parts=new Parts(),col=red?'#f43316':'#0066e3'
      // Paired fabric panels face the approaching rider. Open space between
      // the two poles is also the interval scored by the simulation.
      parts.block(slate,0,1.03,0,.058,2.43,.058)
       .block(col,0,1.15,0,.098,2.22,.095)
       .block(col,.94,1.07,0,.061,2.37,.06)
       .block(snow,0,2.11,0,.101,.112,.105)
       .block(col,.47,1.532,0,.964,.78,.054)
       .block(snow,.47,1.23,.03,.914,.065,.008)
       .bar(snow,.036,[.23,1.427,.04],[.49,1.731,.04])
       .bar(snow,.036,[.48,1.731,.04],[.744,1.427,.04])
      const geo=parts.geo()
      for(const gate of c.gates.filter(q=>q.red===red)){
        const g=group(this.root)
        for(const s of [-1,1]){
          const x=gate.x+s*gate.half
          const pole=put(g,geo,mat,x,c.heightAt(x,gate.d)-.032,-gate.d)
          pole.scale.x=s
        }
        this.flags.push({g,gate})
      }
    }
    const banner=canvasTexture(1024,180,(ctx,w,h)=>{
      ctx.fillStyle='#f7fcff'
      ctx.textAlign='center'
      ctx.font='italic 900 147px sans-serif'
      ctx.fillText('FINISH',w/2,145)
    })
    this.finish=put(this.root,new T.PlaneGeometry(8.9,1.45),new T.MeshBasicMaterial({map:banner,transparent:true,depthWrite:false}),c.center(c.length),c.middle(c.length)+5.91,-c.length+.34)
    this.finish.castShadow=false
    this.length=c.length
  }
  update(d,flags=true,t=0,quality='high'){
    this.forest.update(t,d,quality)
    for(const q of this.sections)q.g.visible=q.d<d+245&&q.d+90>d-18
    for(const {g,gate} of this.flags)g.visible=flags&&gate.d>d-12&&gate.d<d+186
    this.finish.visible=d>this.length-208
  }
  dispose(){disposeTree(this.root)}
}
function gondola(){
  const red='#ef3617',b=new Parts()
  b.bar(iron,.041,[.12,-.05,0],[.12,-.76,0])
    .bar(iron,.05,[.12,-.76,0],[0,-1.19,0])
    .block(iron,0,0,0,.38,.18,.42)
    .block(slate,0,-1.27,0,1.87,.22,1.89,.14)
    .block(snow,0,-1.155,0,1.92,.122,1.93,.075)
    .block(red,0,-2.25,0,1.92,1.96,1.9,.36)
    .block(glass,0,-2.062,0,1.939,1.15,1.927,.168)
    .block(iron,0,-3.165,0,1.74,.18,1.71,.067)
    .block(snow,0,-2.69,0,1.953,.049,1.922,.015)
  for(const s of [-1,1]){
    b.block(iron,0,-2.073,s*.967,.061,1.203,.05)
     .block(red,s*.963,-2.077,0,.048,1.204,.07)
     .block('#62829f',0,-1.68,s*.959,1.52,.071,.02)
     .block('#66839b',s*.968,-1.68,0,.018,.071,1.54)
  }
  return b.geo()
}
export class Lift{
  constructor(parent,c){
    this.root=group(parent)
    this.chairs=new Chairlift(parent,c)
    this.groups=[]
    const mat=new T.MeshLambertMaterial({vertexColors:true}),b=new Parts()
    // A cable crossing the summit followed by a long chair line beside the piste.
    const start=vec(-69,c.middle(87)+21,-87),end=vec(51,20.25,7)
    const sample=t=>start.clone().lerp(end,t).add(vec(0,-5.41*sin(t*PI),0))
    const cross=vec(.618,0,-.786)
    for(const sign of [-1,1]){
      const path=[]
      for(let i=0;i<17;i++)path.push(sample(i/16).addScaledVector(cross,sign*2.76))
      b.line(iron,.038,...path)
    }
    for(const p of [start,end]){
      const bottom=c.heightAt(p.x,-p.z)
      b.bar(slate,.56,[p.x,bottom-3,p.z],p.toArray(),.275,9)
      b.bar(iron,.27,p.clone().addScaledVector(cross,-3.3).toArray(),p.clone().addScaledVector(cross,3.3).toArray())
    }
    b.mesh(this.root,mat)
    const geo=gondola()
    for(let i=0;i<8;i++){
      const m=put(this.root,geo,mat)
      m.rotation.y=.904
      this.groups.push({m,i})
    }
    this.sample=sample
    this.cross=cross
  }
  update(t,d){
    this.chairs.update(t,d)
    this.root.visible=d<100
    if(d>=100)return
    for(const {m,i} of this.groups){
      const side=i%2===0?1:-1
      const phase=(i*.125+.155+t*.022*side%1+1)%1
      m.position.copy(this.sample(phase)).addScaledVector(this.cross,side*2.76)
      m.rotation.z=.021*sin(t*.95+i)
    }
  }
  dispose(){this.chairs.dispose();disposeTree(this.root)}
}
