import * as T from 'three'
import {vec,group,Parts,put,disposeTree,PI} from './mesh.js'
import {clamp,smooth} from './trails.js'
import {dragKind} from './lifts.js'

const steel='#415768',dark='#1e2d3e',snow='#eef6ff',orange='#ed5421',zinc='#98a4ae',plate='#f4c417',black='#15181c',timber='#6c4232'
const radius=2.32,arc=PI*radius

// Keep the actual carrier and the drawn cable on the same sagging spans.
// Parameterise by arc length so steep spans don't speed the chairs up.
export function cable(c){
  const nodes=[]
  for(let d=52;d<=388;d+=56){
    const x=c.center(d)+c.half(d)+6.7
    nodes.push(vec(x,c.heightAt(x,d)+13.8,-d))
  }
  // Survey both tracks on each span. A steep outside bank can be higher
  // than either tower base, particularly with Studio bends at maximum.
  for(let i=1;i<nodes.length;i++){
    const a=nodes[i-1],b=nodes[i]
    let rise=0
    for(let j=0;j<=56;j++){
      const t=j/56,v=a.clone().lerp(b,t)
      for(const side of [-1,1]){
        const floor=c.heightAt(v.x+side*radius,-v.z)
        rise=Math.max(rise,floor+7.5+6.2*t*(1-t)-v.y)
      }
    }
    a.y+=rise;b.y+=rise
  }
  const path=[nodes[0]],distance=[0]
  for(let i=1;i<nodes.length;i++){
    const a=nodes[i-1],b=nodes[i]
    for(let j=1;j<=16;j++){
      const t=j/16,v=a.clone().lerp(b,t)
      v.y-=6.2*t*(1-t)
      distance.push(distance.at(-1)+v.distanceTo(path.at(-1)))
      path.push(v)
    }
  }
  const length=distance.at(-1),total=2*(length+arc)
  function sample(s){
    const forward=s<length+arc
    const q=forward?s:s-length-arc,side=forward?1:-1
    if(q>length){
      const p=(q-length)/radius,v=forward?nodes.at(-1):nodes[0]
      return {point:vec(v.x+side*radius*Math.cos(p),v.y,v.z-side*radius*Math.sin(p)),yaw:(forward?PI:0)+p}
    }
    const u=clamp(forward?q:length-q,0,length)
    let i=1
    while(i<distance.length-1&&distance[i]<u)i++
    const a=path[i-1],b=path[i],point=a.clone().lerp(b,(u-distance[i-1])/(distance[i]-distance[i-1]))
    point.x+=side*radius
    return {point,yaw:Math.atan2(side*(b.x-a.x),side*(b.z-a.z))}
  }
  return {nodes,path,length,total,sample}
}

// `bar` leaves the restraint bar off, for a chair that is drawn with its bar raised (boardview.js).
export function chair(occupied,bar=true){
  const b=new Parts()
  b.block(steel,0,0,0,.18,.17,.55)
   .bar(steel,.053,[0,0,0],[0,-1.18,-.26])
   .bar(steel,.054,[-1.25,-1.18,-.26],[1.25,-1.18,-.26])
   .block(dark,0,-2.17,0,2.6,.15,.62,.06)
   .block('#187293',0,-1.84,-.28,2.59,.64,.13,.055,-.08)
  for(const s of [-1,1]){
    b.bar(steel,.044,[1.25*s,-1.18,-.26],[1.25*s,-2.18,0])
    if(bar)b.bar(steel,.032,[1.25*s,-1.64,-.16],[1.25*s,-1.73,.58])
  }
  if(bar)b.bar(steel,.04,[-1.25,-1.73,.58],[1.25,-1.73,.58])
  if(occupied)for(const x of [-.72,.06,.77]){
    b.block(x<0?orange:x<.4?'#f6b82a':'#1e4d6e',x,-1.79,0,.46,.66,.36,.12)
     .oval(dark,x,-1.31,.04,.164,.183,.166,0,0,0,8)
     .block('#c1d3dd',x,-1.3,.18,.26,.089,.059)
    for(const side of [-1,1]){
      const u=x+side*.14
      b.bar(dark,.096,[u,-2,.09],[u,-2.03,.49])
       .bar(dark,.081,[u,-2.03,.49],[u,-2.54,.52])
       .block(steel,u,-2.55,.59,.14,.16,.29)
       .block('#dbef53',u,-2.66,.59,.103,.035,1.72,0,-.12)
    }
  }
  return b.geo()
}

// Beginner drag lift: a straight T-bar line up the last stretch of the easy run,
// on the side away from the chairlift, kept clear of the piste edge.
export function dragLine(c){
  if(c.route!==0&&c.route!==4)return null
  const d0=c.length-205,d1=c.length-28,edge=d=>c.center(d)-c.half(d)
  let xa=edge(d0)-7,xb=edge(d1)-7,push=0
  const at=d=>xa+(xb-xa)*(d-d0)/(d1-d0)
  for(let d=d0;d<=d1;d+=2)push=Math.max(push,at(d)-(edge(d)-6))
  xa-=push;xb-=push
  return {d0,d1,at}
}
const sheave=.9,cableH=6.4
class DragLift{
  constructor(parent,c,line){
    this.root=group(parent)
    this.line=line
    const {d0,d1,at}=line,b=new Parts(),mat=new T.MeshLambertMaterial({vertexColors:true})
    const n=Math.round((d1-d0)/30),towers=[]
    for(let k=0;k<=n;k++){
      const d=d0+(d1-d0)*k/n,x=at(d),g=c.heightAt(x,d)
      towers.push({d,y:g+cableH})
      if(k===0||k===n){
        // Drive and return stations: a bullwheel on a short gantry over a timber hut under a thick cap of snow.
        b.block(timber,x-2.6,g+1,-d,2.2,2.6,2.2).block(dark,x-2.6,g+2.34,-d,2.5,.12,2.5).block(snow,x-2.6,g+2.62,-d,2.56,.46,2.56,.18)
         .block('#283c4e',x-1.49,g+1.5,-d,.04,.7,1.1)
         .bar(zinc,.2,[x,g-.3,-d],[x,g+cableH+.2,-d],.16,8)
         .add(new T.CylinderGeometry(sheave+.12,sheave+.12,.16,20),dark,x,g+cableH,-d)
      }else{
        // A galvanised column carrying a lattice T: two beams, a railed catwalk and a sheave train at each end.
        b.bar(zinc,.17,[x,g-.3,-d],[x,g+cableH+.42,-d],.13,8)
        for(const e of [-.2,.2])b.block(zinc,x,g+cableH+.4,-d+e,2.6,.09,.07).block(zinc,x,g+cableH+1.18,-d+e*1.6,2.6,.04,.04)
        for(const s of [-1,-.34,.34,1])b.block(zinc,x+s*1.26,g+cableH+.4,-d,.06,.07,.46).block(zinc,x+s*1.26,g+cableH+.8,-d+.32*Math.sign(s),.04,.76,.04)
        for(const s of [-1,1])b.block(dark,x+s*sheave,g+cableH+.2,-d,.1,.16,1.15).block(orange,x+s*sheave,g+cableH+.25,-d,.16,.1,.4)
      }
      // Padding round the foot of every tower, and its number where a rider can read it going up or coming down.
      b.block(orange,x,g+.95,-d,.74,2.1,.74)
      for(const e of [-1,1])b.block(plate,x,g+2.5,-d+e*.2,.34,.28,.03).block(black,x,g+2.5,-d+e*.218,.08,.16,.012)
    }
    this.cableY=d=>{
      const k=clamp(Math.floor((d-d0)/(d1-d0)*n),0,n-1),a=towers[k],e=towers[k+1]
      return a.y+(e.y-a.y)*(d-a.d)/(e.d-a.d)-.25*Math.sin(PI*(d-a.d)/(e.d-a.d))
    }
    for(const s of [-1,1]){
      const pts=[]
      for(let d=d0;d<=d1+.01;d+=(d1-d0)/(n*6))pts.push(vec(at(d)+s*sheave,this.cableY(d),-d))
      b.line(steel,.025,...pts)
    }
    b.mesh(this.root,mat)
    this.ground=d=>c.heightAt(at(d)+sheave,d)
    this.length=d1-d0
    // A hanger every twelve metres: a gooseneck grip on the cable, a small
    // grey spring box, a thin cord and the pole it pays out.
    const count=Math.round(2*this.length/12)
    const rope=new Parts().add(new T.CylinderGeometry(.011,.011,1,4).translate(0,-.5,0),black).geo()
    const box=new Parts().add(new T.TubeGeometry(new T.CatmullRomCurve3([vec(0,0,0),vec(.03,.07,0),vec(.17,.02,0),vec(.2,-.2,0),vec(.06,-.4,0),vec(0,-.5,0)]),7,.022,4),steel)
      .block(zinc,0,-.66,0,.15,.3,.13).block(dark,0,-.83,0,.09,.05,.09).geo()
    // A T-bar carries two riders side by side. A button is one small black
    // disc on an orange pole that goes between the legs. Both hang from
    // their top end, under a black sleeve where the cord goes in.
    this.kind=dragKind(c)
    const bar=(this.kind==='button'
      ?new Parts().add(new T.CylinderGeometry(.14,.14,.04,12).rotateX(PI/2),black,0,.02,0).add(new T.CylinderGeometry(.05,.05,.07,8).rotateX(PI/2),black,0,.02,0)
      :new Parts().bar(timber,.034,[-.55,0,0],[.55,0,0]).bar(black,.04,[-.12,0,0],[.12,0,0]))
      .bar(orange,.024,[0,0,0],[0,1.02,0],.024,6).bar(black,.031,[0,1.02,0],[0,1.3,0],.031,6).geo()
    this.parts=[rope,box,bar].map(g=>{const im=new T.InstancedMesh(g,mat,count);im.frustumCulled=false;this.root.add(im);return im})
    this.count=count
    this.sheave=sheave
  }
  // Distance up the line of bar i, as update() draws it.
  along(time,i){return (time*2.4+i*2*this.length/this.count)%(2*this.length)}
  update(time){
    const {d0,d1,at}=this.line,L=this.length,o=new T.Object3D(),[rope,box,bar]=this.parts,turn=PI*sheave
    for(let i=0;i<this.count;i++){
      const s=(time*2.4+i*2*L/this.count)%(2*L),up=s<L,back=s-L
      // The last of the way down is the half turn round the bottom wheel, so a hanger comes round to the loading side.
      const a=!up&&back>L-turn?(back-L+turn)/sheave:-1
      const d=up?d1-s:a<0?d0+back*L/(L-turn):d1+sheave*Math.sin(a),x=a<0?at(d)+(up?sheave:-sheave):at(d1)-sheave*Math.cos(a),y=this.cableY(Math.min(d,d1))
      // Uphill bars hang at hip height off the spring box, paid out over the first metres; returning ones hang free at their full 2.3 m.
      const drop=up?2.25+(Math.max(2.2,y-(this.ground(d)+.95))-2.25)*smooth(0,3,s):2.25
      // A rider taking hold: the cord pays out behind the grip until the spring takes up (boardview.js).
      const lag=this.pull?.i===i?this.pull.lag:0
      o.position.set(x,y,-d);o.rotation.set(0,0,0);o.scale.set(1,1,1);o.updateMatrix();box.setMatrixAt(i,o.matrix)
      o.rotation.x=Math.atan2(lag,drop);o.scale.set(1,Math.hypot(drop,lag),1);o.updateMatrix();rope.setMatrixAt(i,o.matrix)
      o.position.set(x,y-drop,-d-lag);o.scale.set(1,1,1);o.rotation.set(0,PI/2,0);o.updateMatrix();bar.setMatrixAt(i,o.matrix)
    }
    for(const p of this.parts)p.instanceMatrix.needsUpdate=true
  }
}
export class Chairlift{
  constructor(parent,c){
    this.root=group(parent)
    this.course=c
    this.air={}
    const line=dragLine(c)
    this.drag=line&&new DragLift(parent,c,line)
    this.track=cable(c)
    const {nodes,path,length,total,sample}=this.track
    const b=new Parts(),mat=new T.MeshLambertMaterial({vertexColors:true})
    for(const s of [-1,1]){
      b.line(steel,.038,...path.map(v=>vec(v.x+s*radius,v.y,v.z)))
      const base=s===1?length:2*length+arc
      b.line(steel,.038,...Array.from({length:13},(_,i)=>sample(base+i*arc/12).point))
    }
    for(const [index,p] of nodes.entries()){
      const {x,y,z}=p,floor=c.heightAt(x,-z)
      b.block('#8191a2',x,floor,z,1.65,2.45,1.63)
       .bar(steel,.47,[x,floor,z],[x,y-.51,z],.29,10)
       .block(dark,x,y-.57,z,5.95,.36,.55)
       .block(snow,x,y-.35,z,5.98,.085,.58)
       .block(orange,x,floor+1.6,z,1.12,2.1,1.1,.13)
       // Number plate, a ladder up the side and a railed catwalk along the crossarm.
       .block(plate,x-.2,floor+3.2,z+.44,.5,.4,.04).block(black,x-.2,floor+3.2,z+.462,.12,.24,.012)
       .block(dark,x+.44,(floor+2.7+y-.6)/2,z,.05,y-.6-floor-2.7,.34)
       .block(steel,x,y+.42,z-.34,5.9,.05,.05).block(steel,x,y+.42,z+.34,5.9,.05,.05)
      for(const s of [-1,1]){
        b.bar(steel,.104,[x,y-2.33,z],[x+s*1.98,y-.6,z])
        for(const dz of [-.48,0,.48])b.bar(dark,.205,[x+s*radius-.12,y-.205,z+dz],[x+s*radius+.12,y-.205,z+dz])
        b.block(steel,x+s*2.92,y-.08,z-.34,.05,.98,.05).block(steel,x+s*2.92,y-.08,z+.34,.05,.98,.05)
      }
      if(index===0||index===nodes.length-1){
        b.block('#186680',x,y+1.09,z,6.75,1.7,6.3,.46)
         .block(snow,x,y+2.05,z,6.9,.44,6.5,.18)
        // Dark glazing across both ends of the station.
        for(const e of [-1,1])b.block('#16222e',x,y+1.12,z+e*3.13,5.6,.95,.06)
      }
    }
    b.mesh(this.root,mat)
    const types=[chair(false),chair(true)]
    this.seats=Array.from({length:Math.round(total/31)},(_,i)=>put(this.root,types[+(i%3!==0)],mat))
  }
  update(time,d,air=time){
    if(this.drag){
      this.drag.root.visible=d>this.drag.line.d0-260
      if(this.drag.root.visible)this.drag.update(time)
    }
    this.root.visible=d<427
    if(!this.root.visible)return
    const {sample,total}=this.track
    const c=this.course
    this.seats.forEach((m,i)=>{
      const s=(time*4.1+i*total/this.seats.length)%total
      const {point}=sample(s)
      m.visible=Math.abs(point.z+d)<165
      if(!m.visible)return
      m.position.copy(point)
      // Head along the cable over a carrier length, so a chair eases round
      // each tower instead of snapping to the next span.
      const a=sample((s+total-1.7)%total).point,b=sample((s+1.7)%total).point
      const yaw=Math.atan2(b.x-a.x,b.z-a.z)
      // A hanger is a pendulum of about two metres: it swings near 2 rad/s,
      // leans away from a crosswind and settles again. Riders stay upright.
      const wind=c.wind.sample(air,point.x,point.z,c.exposure(-point.z),this.air)
      const cross=wind.x*Math.cos(yaw)-wind.z*Math.sin(yaw)
      const push=Math.min(.13,.00105*wind.speed*wind.speed)
      m.rotation.set(.012*Math.sin(.86*time+i)+.004*wind.speed*Math.sin(2.1*time+i*1.7),yaw,
        cross*push+(.014+.6*push)*Math.sin(2.1*time+i),'YXZ')
    })
  }
  dispose(){disposeTree(this.root);if(this.drag)disposeTree(this.drag.root)}
}
