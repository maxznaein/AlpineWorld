import * as T from 'three'
import {figure,baked,batch,person,flush,company} from './crowd-rig.js'
import {SKI,at,WIDTH,usual} from './crowd-pose.js'
import {meet} from './crowd-talk.js'
import {Parts} from './mesh.js'
import {stitchCabinPassenger} from './cabin-clothing.js'

const clothes=[
  ['#497c97','#293e4b','#ecc874','#bd8569','#85b2cb','#1e2d44'],
  ['#a65336','#393d47','#e4e5e0','#80533e','#26717a','#46302d'],
  ['#625880','#263a46','#b1c7cc','#e0b89e','#81a9bb','#3b4163'],
  ['#37766e','#343f4c','#e2a66a','#c58564','#283f65','#254850'],
  ['#8f683e','#2c3c51','#d0dee5','#9c654e','#628ba9','#5f4837'],
  ['#586e84','#343d49','#9eaac8','#d6a387','#adbcd7','#304354']
]

// Anatomical seat bind pose from the piste rig. Omit the bind pose's ski
// strip: skis live in the existing exterior racks, not through the aisle.
function seatedBase(style){
  const g=figure(3,false),{position:p,joint:j,color:c,normal:n}=g.attributes
  const [coat,pants,hat,skin,lens,collar]=clothes[style],lifted=style%3!==1
  const dyes=[null,coat,pants,hat,null,skin,null,lens,collar].map(v=>v&&new T.Color(v))
  const pos=[],nor=[],colors=[],index=[],remap=new Map()
  for(let k=0;k<g.index.count;k+=3){
    const a=g.index.getX(k)
    if(j.getX(a)===3&&j.getZ(a)===4)continue
    for(let m=0;m<3;m++){
      const i=g.index.getX(k+m)
      if(!remap.has(i)){
        const dye=j.getZ(i),x=p.getX(i),y=p.getY(i),z=p.getZ(i),color=dyes[dye]?.clone()??new T.Color().fromBufferAttribute(c,i)
        // Variation between cuffs, canvas sleeve panels and shoulder yokes
        // is sewn into vertex colours, not a separate fabric material.
        if(dye===1)color.multiplyScalar(.83+.31*(y-.40)+.16*Math.abs(x))
        if(dye===3)color.multiplyScalar(.80+(.95-y)*-.66)
        remap.set(i,pos.length/3)
        pos.push(x,y+(lifted&&dye===7?.076:0)+(dye===3?.032:0),z-(lifted&&dye===7?.01:0))
        nor.push(n.getX(i),n.getY(i),n.getZ(i));colors.push(color.r,color.g,color.b)
      }
      index.push(remap.get(i))
    }
  }
  g.dispose()
  const base=new T.BufferGeometry().setIndex(index).setAttribute('position',new T.Float32BufferAttribute(pos,3))
    .setAttribute('normal',new T.Float32BufferAttribute(nor,3)).setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return base
}
const panel=(b,c,x,y,z,w,h,tilt=0)=>b.add(new T.PlaneGeometry(w,h).rotateZ(tilt),c,x,y,z)
const builds=new Map()
export function cabinPassenger(style,close=false){
  const key=style+(close?6:0)
  if(close){
    if(!builds.has(key))builds.set(key,stitchCabinPassenger(clothes[style],style))
    return builds.get(key).clone()
  }
  if(!builds.has(key)){
    const b=new Parts(),skin=clothes[style][3],lifted=style%3!==1,head=1.087,hz=.178
    b.add(seatedBase(style),null)
    // Nose against the lens line, then lips and discernible eyes. The
    // passengers wearing goggles down retain the wrap and lens highlight.
    const nose=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(
      [-.018,head-.028,hz+.103,.019,head-.027,hz+.103,0,head+.018,hz+.103,.006,head-.018,hz+.143],3))
      .setIndex([0,3,2,3,1,2,0,1,3])
    b.add(nose,skin)
    panel(b,'#5d3b36',.006,head-.056,hz+.081,.037,.009,-.07)
    if(lifted)for(const s of [-1,1])panel(b,'#273443',s*.041,head+.004,hz+.104,.021,.011)
    panel(b,'#d4e4ea',-.034,head+(lifted?.103:.028),hz+.141,.049,.009,.17)
    panel(b,'#253746',0,.726,.228,.014,.28,-.06)
    panel(b,'#b3b8b5',.008,.82,.24,.018,.033,-.07)
    builds.set(key,b.geo())
  }
  return builds.get(key).clone()
}

// The two existing benches look toward each other. Stagger jackets,
// eyelines and seated heights without letting boots meet in the aisle.
const xs=[-.56,-.005,.54,-.55,0,.54],turns=[.16,.02,-.16,-.10,.06,.12],bench=i=>i<3?-.64:.64
const palette=['#d8322a','#1f5fbf','#f0b323','#2a7d6f','#e86f2c','#7d4dc2','#ff4f6d','#33c1d6','#5b8f2a','#f2f2f2','#d42a22','#dbef53','#1c2230','#2f3a2c','#3b3f46','#121212'] // folk.js has the same; importing it here closes a circle
const looks=[[1,4,12,15],[4,1,14,15],[5,7,13,15],[3,2,15,15],[8,5,12,15],[9,6,14,15]]
// Seen from outside on High and Ultra: the piste crowd's own body, each sitting their own way. One talks, one points, one reads.
const ways=[{look:.55,talk:.8},{look:-.6,loose:.8},{read:1,loose:.3},{look:.7,loose:.5},{look:-.5,listen:1},{point:1,look:.75,loose:.9}]
const rich=new Map()
export function seatPassenger(b,index,close=false,fine=false){
  const z=bench(index),turn=turns[index]+(index<3?0:Math.PI),scale=[.89,.94,.87,.94,.89,.91][index]
  if(fine){
    if(!rich.has(index))rich.set(index,baked(palette,looks[index],3,{...usual,floor:1,loose:0,...ways[index]}).scale(...SIZE))
    b.add(rich.get(index).clone(),null,xs[index],FLOOR,z,0,turn)
    return
  }
  const g=cabinPassenger(index,close)
  if(close){
    // Both soles contact the real floor and the thigh begins on its bench.
    g.scale(.82*scale,.96+(scale-.9)*.9,.79*scale)
    b.add(g,null,xs[index],-3.069,z,0,turn)
  }else{
    g.scale(.82*scale,scale,.79*scale)
    b.add(g,null,xs[index],-2.54-.43*scale,z,0,turn)
  }
}
const FLOOR=-3.07,SIZE=[.84,.93,.84]
// The people beside the rider on High and Ultra: the crowd itself, alive, in one draw. Hang the answer on the clock.
export function seatCrew(root,seats){
  const near=batch(root,3,true,seats.length,palette),o=new T.Object3D(),matrix=[]
  const people=seats.map(i=>{
    o.position.set(xs[i],FLOOR,bench(i));o.rotation.y=turns[i]+(i<3?0:Math.PI);o.scale.set(...SIZE);o.updateMatrix();matrix.push(o.matrix.clone())
    return {look:looks[i],act:{}}
  })
  for(const m of root.children)if(m.userData.crowd)m.castShadow=false
  // Who talks with whom (crowd-talk.js): those on one bench, or two across the aisle.
  const rows=[people.filter((_,k)=>seats[k]<3),people.filter((_,k)=>seats[k]>2)].filter(r=>r.length>1),circles=rows.length?rows:people.length>1?[people]:[],world=new T.Matrix4()
  return time=>{
    circles.forEach((all,k)=>meet(5e6+k,'gondola',time,all.map(p=>{
      const i=people.indexOf(p),e=world.multiplyMatrices(root.matrixWorld,matrix[i]).elements
      return {id:seats[i],x:e[12],d:-e[14],y:e[13]-.5,yaw:Math.atan2(e[8],e[10]),size:1,look:p.look,act:p.act}
    })))
    company.now=2 // in this picture and the next
    near.count=0
    people.forEach((p,i)=>person(near,matrix[i],p.look,time*1.85+i*9.3,0,0,0,0,0,0,null,p.act))
    // Their skis are in the rack outside.
    for(const m of [near,near.userData.crowd.finest]){
      const d=m.userData.crowd.bones.image.data
      for(let i=0;i<Math.max(m.count,m.userData.next|0);i++)for(const s of [-1,1])d[4*WIDTH*i+8*at(SKI,s)+5]=-9
    }
    flush([near])
  }
}
