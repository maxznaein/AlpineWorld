import {liftPad} from './lift-pad-finish.js'
import {batch,person,flush,attendant} from './crowd-rig.js'
import {meet} from './crowd-talk.js'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {vec,group,Parts,put,disposeTree,canvasTexture,PI} from './mesh.js'
import {clamp,smooth,random,towLine} from './trails.js'
import {dragKind} from './lifts.js'
import {towBar} from './stance.js'
import {GondolaLift} from './gondola-view.js'
import {Crowd,folkMaterials,folkMesh,palette,passengers,keys,jackets,hash,boarded,dressedAs,SCHOOL} from './folk.js'
import {liftPlan,radius,sag,spanLength,wait,load} from './lift-plan.js'
import {trimBox,ropeWheel,wheelAt,wheelBatch,pieced,shadowList,thriftyShadow,wheelMotion,craftedWheels,terminal,terminalRings,terminalStructure,terminalSignPlanes} from './chairlift-finish.js'
import {terminalForm,dragEndForm,dragMastForm,dragMazeForm,operatorForm,queueForm,pylonForm,wheelCarriage,latticed} from './winter-buildings.js'
import {Crafted,unfinished,drawnGround,homeMaterial,drift,trodden,heap,padding,METAL,SLUSH,CONCRETE,PAINT,RIMED,VINYL,RUBBER,WOOD,SNOW,GLASS} from './homestead.js'

// Each resort paints its lift stations its own colour, so no two mountains start the same.
export const covers={vento:'#186680',arolla:'#a3271f',kestrel:'#2f5d3a',asahi:'#d9dde2',lumiere:'#c98a1b',boreal:'#22324a',tasman:'#d2562a',cairn:'#5a4a8a',condor:'#8a5a2b'}
const blue='#1763d6',steel='#415768',dark='#1e2d3e',snow='#eef6ff',orange='#ed5421',zinc='#98a4ae',plate='#f4c417',black='#15181c',timber='#6c4232'
const arc=PI*radius

// Keep the actual carrier and the drawn cable on the same sagging spans.
// Parameterise by arc length so steep spans don't speed the chairs up.
// The rope sags more on the loaded side going up (people on the chairs)
// than on the slack side coming down empty (lift-plan.js sag).
export {sag,wait,load}
export const speed=4.1
// The line runs where lift-plan.js puts it for this run: its side, its
// extent and its towers, already raised so both tracks clear the snow.
// `side` is the side of the piste. The queue comes from outside, so the chairs go up loaded on the outer track and come
// down empty on the one nearer the piste (`slack`: 1 or -1, as `side`).
export function cable(c){
  const plan=liftPlan(c),{side}=plan,slack=-side
  const nodes=plan.nodes.map(p=>Object.assign(vec(p.x,p.y,-p.d),{stub:p.stub}))
  // One centre line per side, top to bottom, with its own sag.
  const span=k=>{
    const path=[nodes[0]],dist=[0]
    for(let i=1;i<nodes.length;i++){
      const a=nodes[i-1],b=nodes[i]
      for(let j=1;j<=16;j++){
        const t=j/16,v=a.clone().lerp(b,t)
        v.y-=k*((a.z-b.z)/spanLength)**2*t*(1-t)
        dist.push(dist.at(-1)+v.distanceTo(path.at(-1)))
        path.push(v)
      }
    }
    return {path,dist,len:dist.at(-1)}
  }
  const down=span(sag.slack),up=span(sag.loaded),length=down.len,back=up.len,total=length+back+2*arc
  const at=(P,u)=>{
    let lo=1,hi=P.dist.length-1
    while(lo<hi){const m=(lo+hi)>>1;if(P.dist[m]<u)lo=m+1;else hi=m}
    const a=P.path[lo-1],b=P.path[lo]
    return {a,b,point:a.clone().lerp(b,clamp((u-P.dist[lo-1])/(P.dist[lo]-P.dist[lo-1])))}
  }
  // Down the slack side (by the piste), round the bottom wheel, up the loaded side (outside), round the top wheel.
  function sample(s){
    s=(s%total+total)%total
    if(s<length){
      const {a,b,point}=at(down,s)
      point.x+=slack*radius
      return {point,yaw:Math.atan2(b.x-a.x,b.z-a.z)}
    }
    if(s<length+arc){
      const p=(s-length)/radius,v=nodes.at(-1)
      return {point:vec(v.x+slack*radius*Math.cos(p),v.y,v.z-radius*Math.sin(p)),yaw:PI+slack*p}
    }
    if(s<length+arc+back){
      const {a,b,point}=at(up,clamp(back-(s-length-arc),0,back))
      point.x-=slack*radius
      return {point,yaw:Math.atan2(a.x-b.x,a.z-b.z)}
    }
    const p=(s-length-arc-back)/radius,v=nodes[0]
    return {point:vec(v.x-slack*radius*Math.cos(p),v.y,v.z+radius*Math.sin(p)),yaw:slack*p}
  }
  // Where along the loop each chair runs over a tower's sheaves.
  const towers=[]
  for(let k=1;k<nodes.length-1;k++)towers.push(down.dist[k*16],length+arc+back-up.dist[k*16])
  towers.sort((a,b)=>a-b)
  return {nodes,path:up.path,down,up,length,back,total,sample,towers,side,slack,plan}
}

// Chairs: the frame, the restraint bar with its footrest on a hinge, and the
// people. The bar hinges at (0,-1.64,-.16) and turns about x: 0 is down.
export const hinge=[0,-1.64,-.16],barUp=-1.95
function frame(fine=true){
  const b=new Parts(),cushion='#22778e',vinyl='#1b5268'
  // A forged grip at the same point on the rope, and round tubing down to
  // the original seat. The hinge and ski clearance are not moved.
  b.add(trimBox(.18,.17,.55,.038),steel)
   .bar(steel,.053,[0,0,0],[0,-1.18,-.26],.053,6)
   .bar(steel,.054,[-1.25,-1.18,-.26],[1.25,-1.18,-.26],.054,6)
   .block(dark,0,-2.175,0,2.6,.14,.62)
  if(fine){
    b.add(trimBox(2.5,.055,.56,.068),cushion,0,-2.0875,.01)
     .add(trimBox(2.59,.64,.13,.036),vinyl,0,-1.84,-.28,-.08)
    // Cushioned back seats have seams and a reflective top edge. The
    // steel shoe behind each restraint is where its real pivot already is.
    for(const x of [-.89,-.325,.375,.94]){
      const g=new T.PlaneGeometry(.013,.48).rotateX(-.08)
      b.add(g,'#90aeac',x,-1.835,-.212)
    }
    for(const z of [-.14,.14]){
      const g=new T.CircleGeometry(.048,6).rotateY(PI/2)
      b.add(g,'#acbcc4',.0905,-.006,z)
    }
  }else{
    b.block(cushion,0,-2.08,.01,2.5,.04,.56)
     .block(vinyl,0,-1.84,-.28,2.59,.64,.13,0,-.08)
  }
  for(const s of [-1,1]){
    b.bar(steel,.044,[1.25*s,-1.18,-.26],[1.25*s,-2.18,0],.044,6)
     .block(steel,1.25*s,-1.64,-.16,.08,.11,.11)
    if(fine)b.add(new T.CircleGeometry(.032,6).rotateY(s*PI/2),zinc,s*1.291,-1.64,-.16)
  }
  return b.geo()
}
// The same chair from close by. The hanger bows out on the side away from the
// towers (`out`: 1 or -1) so its grip runs over their wheels; seat, back,
// hinge and the room for legs and skis are those of frame().
function closeFrame(out){
  const b=new Crafted(),tube=(r,...p)=>{b.made=RIMED;b.line(steel,r,...p.map(q=>vec(...q)));b.made=0}
  b.made=METAL;b.add(trimBox(.18,.17,.55,.038),'#7d8a94').add(new T.CylinderGeometry(.05,.05,.26,8).rotateZ(PI/2),zinc,out*.1,-.02,0);b.made=0
  for(const z of [-.18,.18])b.as(METAL,zinc,0,.05,z,.1,.09,.06)
  tube(.045,[0,-.03,0],[out*.24,-.06,0],[out*.33,-.25,0],[out*.33,-.75,-.06],[out*.2,-1.05,-.18],[0,-1.18,-.26])
  // One bent tube is the whole frame: along the top, down both sides, under the seat.
  b.made=RIMED;b.bar(steel,.045,[-1.2,-1.18,-.26],[1.2,-1.18,-.26],.045,8);b.made=0
  b.as(METAL,zinc,0,-1.18,-.26,.3,.12,.12)
  for(const s of [-1,1]){
    tube(.04,[s*1.18,-1.18,-.26],[s*1.245,-1.2,-.255],[s*1.255,-1.3,-.24],[s*1.255,-2.05,-.05],[s*1.24,-2.17,.05],[s*1.2,-2.18,.24])
    b.as(METAL,zinc,1.25*s,-1.64,-.16,.08,.13,.13);b.made=METAL;b.add(new T.CylinderGeometry(.035,.035,.1,8).rotateZ(PI/2),'#c5ced4',1.262*s,-1.64,-.16);b.made=0
    // Foam on the arm where a hand goes.
    b.made=VINYL;b.bar('#20272c',.052,[s*1.255,-1.42,-.21],[s*1.255,-1.58,-.17],.052,8);b.made=0
  }
  b.as(PAINT,dark,0,-2.175,0,2.5,.05,.56)
  for(const x of [-.9,-.3,.3,.9])b.as(PAINT,dark,x,-2.215,0,.05,.05,.6)
  // Three places to sit, each its own cushion, sagging a little in the middle; a slatted back behind.
  const pads=[-.835,0,.835]
  for(const x of pads){
    const seat=new T.BoxGeometry(.81,.09,.56,4,1,4),p=seat.attributes.position
    for(let i=0;i<p.count;i++){const u=p.getX(i)/.405,w=p.getZ(i)/.28,e=Math.max(Math.abs(u),Math.abs(w));if(p.getY(i)>0)p.setY(i,.045-.016*(1-u*u)*(1-w*w)-.028*(e>.9?1:0));p.setX(i,p.getX(i)*(p.getY(i)<0?.97:1))}
    seat.computeVertexNormals()
    b.made=VINYL;b.add(seat,'#22778e',x,-2.105,.01);b.made=0
    const back=new T.BoxGeometry(.81,.6,.11,4,3,1),q=back.attributes.position
    for(let i=0;i<q.count;i++){const u=q.getX(i)/.405,v=q.getY(i)/.3,e=Math.max(Math.abs(u),Math.abs(v));if(q.getZ(i)>0)q.setZ(i,.055-.012*(1-u*u)*(1-v*v)-.03*(e>.9?1:0))}
    back.computeVertexNormals()
    b.made=VINYL;b.add(back,'#1b5268',x,-1.82,-.27,-.08);b.made=0
    // Snow that has not been sat on: in the crease and along the top edge.
    heap(b,x+.1,-2.055,-.17,.5,.05,.12);heap(b,x-.08,-1.505,-.285,.6,.05,.1)
  }
  for(const y of [-1.62,-2.0])b.as(PAINT,dark,0,y,-.335+.04*(y<-1.8?1:0),2.44,.06,.03)
  return b.geo()
}
export function closeRestraint(){
  const b=new Crafted()
  for(const s of [-1,1]){
    b.made=RIMED;b.line(steel,.03,vec(1.25*s,0,0),vec(1.25*s,-.06,.45),vec(1.24*s,-.09,.68),vec(1.16*s,-.09,.74));b.made=0
    b.made=METAL;b.add(new T.CylinderGeometry(.055,.055,.05,10).rotateZ(PI/2),zinc,1.25*s,0,0);b.made=0
  }
  b.made=PAINT;b.bar(steel,.034,[-1.17,-.09,.74],[1.17,-.09,.74],.034,8)
  for(const x of [-.45,.45])b.bar(steel,.026,[x,-.09,.74],[x,-.9,.78],.026,7)
  b.bar(steel,.03,[-1.2,-.9,.78],[1.2,-.9,.78],.03,8);b.made=VINYL
  // Foam where hands lie, cracked and taped at the ends.
  for(const x of [-.72,.06,.77])b.bar('#262d32',.05,[x-.28,-.09,.74],[x+.28,-.09,.74],.05,9)
  b.made=0
  for(const x of [-.72,.06,.77]){
    for(const e of [-1,1]){b.made=PAINT;b.bar(plate,.052,[x+e*.255,-.09,.74],[x+e*.285,-.09,.74],.052,9);b.made=0}
    b.as(RUBBER,black,x,-.872,.78,.42,.04,.15);for(const e of [-1,1])b.as(METAL,zinc,x+e*.17,-.9,.78,.04,.07,.08)
  }
  return b.geo()
}
// Built about the hinge. The footrest sits under the passengers' skis.
export function restraint(){
  const b=new Parts()
  for(const s of [-1,1])b.bar(steel,.032,[1.25*s,0,0],[1.25*s,-.09,.74],.032,5)
  // This is the same cross-section, with room for the hands and a rubbed
  // rubber centre. Ends go back to paint where passengers aren't holding it.
  b.bar(steel,.04,[-1.25,-.09,.74],[-.82,-.09,.74],.04,4)
   .bar('#3a515b',.04,[-.82,-.09,.74],[.82,-.09,.74],.04,5)
   .bar(steel,.04,[.82,-.09,.74],[1.25,-.09,.74],.04,4)
  for(const x of [-.45,.45])b.bar(steel,.026,[x,-.09,.74],[x,-.9,.78],.026,5)
  b.bar(steel,.03,[-1.2,-.9,.78],[1.2,-.9,.78],.03,6)
  for(const x of [-.72,.06,.77])b.block(black,x,-.875,.78,.42,.035,.14)
  return b.geo()
}
// Swap the key colours of a folk figure for fixed ones, for places that draw it as a plain mesh.
export function paint(g,map){
  const col=g.attributes.color,c=new T.Color()
  map={skin:'#d9a27f',dark:'#1c1f24',ski:'#dbef53',...map}
  const to=Object.fromEntries(Object.entries(map).map(([k,v])=>[new T.Color(keys[k]).getHexString(),new T.Color(v)]))
  for(let i=0;i<col.count;i++){
    const hit=to[c.fromBufferAttribute(col,i).getHexString()]
    if(hit)col.setXYZ(i,hit.r,hit.g,hit.b)
  }
  return g
}
// The close chair as one mesh; the crowd sits on it (boardview.js).
export const closeChair=()=>new Crafted().add(closeFrame(1),null).geo()
// `bar` leaves the restraint bar off, for a chair that is drawn with its bar raised (boardview.js).
export function chair(occupied,bar=true){
  const parts=[frame()]
  if(bar)parts.push(restraint().translate(...hinge))
  if(occupied)parts.push(paint(passengers(),{jacket:orange,gear:'#f6b82a',helmet:'#1e4d6e',pants:dark,prop:dark}))
  const g=mergeGeometries(parts,false)
  for(const p of parts)p.dispose()
  return g
}

// Beginner drag lift: a straight T-bar line up the last stretch of the easy run,
// on the side away from the chairlift, kept clear of the piste edge. Its
// track is groomed smooth into the bank (trails.js towTrack).
export function dragLine(c){
  return c.tow!==undefined?c.tow:towLine(c.route,c.length,c.center,c.half)
}
const cableH=6.4
export const sheave=.9,towSpeed=2.4
// A towed bar's pole leans forward of the rider (figure frame), or up the hill (world); a cord hangs down.
const forward=new T.Quaternion().setFromAxisAngle(vec(1,0,0),-towBar.tilt),uphill=new T.Quaternion().setFromAxisAngle(vec(1,0,0),towBar.tilt),hangs=vec(0,-1,0)
// Hanger spacing and timing, shared with the queue (folk.js): a hanger
// leaves the bottom wheel every `step` seconds, two in three are taken,
// each by one rider on a button and two on a T-bar.
export function dragStep(c,line){
  const L=line.d1-line.d0,count=Math.round(2*L/12)
  return {count,gap:2*L/count,step:2*L/count/towSpeed,per:dragKind(c)==='tbar'?2:1}
}
export const taken=k=>((k%3)+3)%3!==2
// How far behind the grip a rider is `s` metres after the bottom wheel: the cord pays out first. All of it from HOOKED on.
// TAKEN: where a rider waiting at the line of a laid tow is taken along.
export const HOOKED=5,TAKEN=3.4+towBar.back,lags=s=>towBar.back*(1-(1-Math.min(1,s/HOOKED))**4)
// The queue maze below the bottom wheel, on the far side from the piste:
// three lanes in a zigzag to a pair of wicket gates. `path` runs from the
// gate back to the entry; fences are [x0,d0,x1,d1] lines of posts and tape.
export function dragMaze(c,line){
  const {d1,at}=line,x=at(d1),P=(u,w)=>[x-u,d1+w]
  const path=[P(1.4,2.2),P(1.4,3.6),P(3.6,3.6),P(3.6,4.8),P(1,4.8),P(1,6),P(3.8,6)]
  const fences=[[2.1,2.9,4.3,2.9],[.4,4.2,3,4.2],[1.6,5.4,4.3,5.4],[.4,6.6,4.3,6.6],[.4,2.9,.4,6.6],[4.3,2.9,4.3,5.4]].map(([a,b,e,f])=>[...P(a,b),...P(e,f)])
  return {path,fences,gate:P(1.4,2.9)}
}
export class DragLift{
  constructor(parent,c,line){
    this.root=group(parent)
    this.line=line;this.course=c;this.turn={value:0}
    const {d0,d1,at}=line,mat=this.plain=new T.MeshLambertMaterial({vertexColors:true})
    // The finishes are there from the start; only setNear() lets them be seen.
    this.still=put(this.root,this.plainForm=this.lay(false),mat)
    thriftyShadow(this.still)
    // Looked up every half metre, once: asked for all the hangers in every picture, heightAt() took a tenth of the lifts' and the crowd's time.
    const heights=[],high=k=>heights[k]??=c.heightAt(at(k/2)+sheave,k/2)
    this.ground=d=>{const k=Math.floor(2*d);return high(k)+(high(k+1)-high(k))*(2*d-k)}
    this.length=d1-d0
    // A hanger every twelve metres: a gooseneck grip on the cable, a small
    // grey spring box, a thin cord and the pole it pays out.
    const count=Math.round(2*this.length/12)
    const rope=new Parts().add(new T.CylinderGeometry(.011,.011,1,4).translate(0,-.5,0),black).geo()
    const box=new Parts().add(new T.TubeGeometry(new T.CatmullRomCurve3([vec(0,0,0),vec(.03,.07,0),vec(.17,.02,0),vec(.2,-.2,0),vec(.06,-.4,0),vec(0,-.5,0)]),7,.022,4),steel)
      .block(zinc,0,-.66,0,.15,.3,.13).block(dark,0,-.83,0,.09,.05,.09).geo()
    // A T-bar carries two riders side by side, its bar across the line behind
    // them. A button is one small black disc on an orange pole that goes
    // between the legs, its face to the way up. Both hang from their top end,
    // under a black sleeve where the cord goes in.
    this.kind=dragKind(c)
    const bar=(this.kind==='button'
      ?new Parts().add(new T.CylinderGeometry(.14,.14,.04,12).rotateX(PI/2),black,0,.02,0).add(new T.CylinderGeometry(.05,.05,.07,8).rotateX(PI/2),black,0,.02,0)
      :new Parts().bar(timber,.034,[-.55,0,0],[.55,0,0]).bar(black,.04,[-.12,0,0],[.12,0,0]))
      .bar(orange,.024,[0,0,0],[0,1.02,0],.024,6).bar(black,.031,[0,1.02,0],[0,1.3,0],.031,6).geo()
    this.parts=[rope,box,bar].map(g=>{const im=new T.InstancedMesh(g,mat,count);im.frustumCulled=false;this.root.add(im);return im})
    this.count=count
    this.sheave=sheave
    this.towed=[]
  }
  // Its still parts; those of a laid line mast by mast (chairlift-finish.js nearPieces).
  lay(near){
    const {d0,d1,laid}=this.line,n=Math.round((d1-d0)/30),form=k=>{const b=this.built(near,k);return near?wheelBatch(b):b.geo()}
    return laid?pieced(Array.from({length:n+1},(_,k)=>({d:d0+(d1-d0)*k/n,g:form(k)}))):near?shadowList(form()):form()
  }
  setNear(on){
    this.still.material=on?this.near??=craftedWheels(homeMaterial(this.course),this.turn,{value:180}):this.plain
    this.still.geometry=on?this.closeForm??=this.lay(true):this.plainForm
  }
  // What stands still: towers, stations and the queue's fences, `near` as they look on High and Ultra; of mast `only` alone, with the rope below it.
  built(near,only=null){
    const c=this.course,line=this.line,{d0,d1,at}=line,b=new Crafted({[timber]:WOOD,[dark]:METAL,[snow]:SNOW,[zinc]:RIMED,[steel]:METAL,[orange]:VINYL,[plate]:PAINT,'#283c4e':GLASS})
    const n=Math.round((d1-d0)/30),towers=[],ground=near&&drawnGround(c),wheel=near&&ropeWheel(.11,.06,10).rotateZ(PI/2)
    for(let k=0;k<=n;k++){
      const d=d0+(d1-d0)*k/n,x=at(d),g=c.heightAt(x,d)
      towers.push({d,y:g+cableH})
      if(only!=null&&k!==only)continue
      if(near&&(k===0||k===n)){
        dragEndForm(b,{x,g,z:-d,y:g+cableH,r:sheave,paint:covers[c.m.id]||'#186680',seed:c.seed+k,ground,winch:k===n})
        b.made=METAL;wheelAt(b,ropeWheel(sheave+.05,.15,28),x,g+cableH,-d,-towSpeed/sheave);b.made=0
        const at=(u,v)=>[x-2.6+u,-d+v],rng=random(c.seed+k)
        for(const [u0,v0,u1,v1,nu,nv] of [[-1.1,1.1,1.1,1.1,0,1],[-1.1,-1.1,-1.1,1.1,-1,0],[1.1,-1.1,-1.1,-1.1,0,-1]])drift(b,at,ground,u0,v0,u1,v1,nu,nv,rng,.4,.8)
      }else if(near){
        dragMastForm(b,{x,g,z:-d,y:g+cableH,r:sheave})
        b.made=METAL;for(const s of [-1,1])for(const e of [-.42,.42])wheelAt(b,wheel.clone(),x+s*sheave,g+cableH+.1,-d+e,-s*towSpeed/.11);b.made=0
      }else if(k===0||k===n){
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
      if(!near||!liftPad(b,.42,g-.1,g+2,d,x,-d,k+1,ground)){
        if(near){padding(b,.42,g-.1,g+2,d,'#e2551f',16,1,x,-d);heap(b,x,g+1.93,-d,.8,.2,.8)}else b.block(orange,x,g+.95,-d,.74,2.1,.74)
        for(const e of [-1,1])b.block(plate,x,g+2.5,-d+e*.2,.34,.28,.03).block(black,x,g+2.5,-d+e*.218,.08,.16,.012)
      }
    }
    this.cableY=d=>{
      const k=clamp(Math.floor((d-d0)/(d1-d0)*n),0,n-1),a=towers[k],e=towers[k+1]
      return a.y+(e.y-a.y)*(d-a.d)/(e.d-a.d)-.42*Math.sin(PI*(d-a.d)/(e.d-a.d))
    }
    const span=(d1-d0)/n,[a,z]=only==null?[d0,d1]:[d0+only*span,d0+(only+1)*span]
    if(only==null||only>=0&&only<n)for(const s of [-1,1]){
      const pts=[]
      for(let d=a;d<=z+.01;d+=span/6)pts.push(vec(at(d)+s*sheave,this.cableY(d),-d))
      b.line(steel,.025,...pts)
    }
    if(only!=null&&only!==n)return b
    // Blue fabric lanes and a pair of wicket gates at the head of the queue.
    const maze=dragMaze(c,line)
    if(near){
      wheel.dispose();dragMazeForm(b,maze,ground,blue)
      // Trodden to slush from the gates to where a bar is taken.
      const x=at(d1);trodden(b,[...maze.path.slice(0,2).reverse(),[x-.2,d1+1.3],[x+sheave,d1-.4]].map(([x,d])=>[x,-d]),ground,1.1,undefined,SLUSH)
      return b
    }
    for(const [x0,e0,x1,e1] of maze.fences){
      const L=Math.hypot(x1-x0,e1-e0),n=Math.max(1,Math.round(L/1.3))
      for(let k=0;k<n;k++){
        const xa=x0+(x1-x0)*k/n,da=e0+(e1-e0)*k/n,xb=x0+(x1-x0)*(k+1)/n,db=e0+(e1-e0)*(k+1)/n
        const ya=c.heightAt(xa,da),yb=c.heightAt(xb,db)
        b.bar(blue,.03,[xa,ya-.2,-da],[xa,ya+1.02,-da],.03,5).bar(blue,.03,[xb,yb-.2,-db],[xb,yb+1.02,-db],.03,5)
         .bar(blue,.07,[xa,ya+.8,-da],[xb,yb+.8,-db],.07,3)
      }
    }
    for(const s of [-1,1]){
      const gx=maze.gate[0]+s*.62,gd=maze.gate[1],gy=c.heightAt(gx,gd)
      b.bar(zinc,.045,[gx,gy-.2,-gd],[gx,gy+1.05,-gd],.045,6).block(plate,gx-s*.27,gy+.78,-gd,.5,.07,.05).block(black,gx,gy+1.1,-gd,.1,.1,.1)
    }
    return b
  }
  // The hangers go by the crowd's own clock (folk.js place()): those who come down the run to the lift find theirs there.
  clock(time){return time+(this.plan?.shift||0)}
  // Distance up the line of bar i, as update() draws it.
  along(time,i){return (this.clock(time)*towSpeed+i*2*this.length/this.count)%(2*this.length)}
  // Whether hanger k has somebody on it s metres up. On an open mountain those that left while the rider was near took only whoever stood there.
  carries(k,s,from){
    const t=k*2*this.length/this.count/towSpeed
    if(!this.line.quiet?.(t))return s>=from&&taken(k)
    if(s<TAKEN)return false
    // Whoever took it stays on it to the top.
    const own=this.own??=[],i=(k%this.count+this.count)%this.count
    if(own[i]?.k!==k)own[i]={k,on:this.line.aboard(t+TAKEN/towSpeed)}
    return own[i].on
  }
  // People being towed up: those who left the queue (folk.js) on a taken
  // hanger. Not the one under the player (`me`, a distance up the run) or the one being reached for, nor
  // those who were just on the run: they and both ends of the way up are folk.js's.
  riders(time,me,out){
    const {d1,at}=this.line,L=this.length,gap=2*L/this.count,two=this.kind==='tbar',tow=this.plan?.tow,from=this.stands||this.line.laid?7:HOOKED
    if(tow){tow.mine=null;tow.from=this.stands?from:-Infinity}
    for(let i=0;i<this.count;i++){
      const s=this.along(time,i),k=Math.round((this.clock(time)*towSpeed-s)/gap)
      if(this.sharedPulls?.has(i))continue // real players already occupy these two open-map buttons
      if(this.pull?.i===i){if(tow)tow.mine=k;continue}
      const on=s<=L-3&&this.carries(k,s,from)
      if(!on)continue
      const d=d1-s,u=d+towBar.back
      if(Math.abs(u-me)<.4)continue
      // Behind the grip, the bar's pole leaning up to its cord: a T-bar takes two side by side.
      for(let j=0;j<(two?2:1);j++){
        const id=boarded(k-1,two?2:1)+j,x=at(d)+sheave+(two?(j?-.36:.36):0)
        if(tow?.ours(id,this.clock(time)))continue
        // One object all the way up: the crowd keeps notes on it from one picture to the next.
        let q=this.towed[id&511]
        if(q?.id!==id)q=this.towed[id&511]=dressedAs(id,{id,pose:'ski',x,d:u,y:0,yaw:0,pitch:0,roll:0,s:1,look:null,off:2})
        if(on[0])q.look=on[0].look
        q.x=x;q.d=u;q.y=this.ground(u);q.pitch=-Math.atan((this.ground(d-.6)-this.ground(d+.6))/1.2)
        out.push(q)
      }
    }
    return out
  }
  // `crew`: people ride the taken hangers (riders()). Their bars, and the
  // player's once `pull.hold` comes on (world.js dragFrame), lean from
  // under the seat up to the cord; the others hang straight.
  update(time,crew=true){
    this.turn.value=time;time=this.clock(time)
    const {d0,d1,at}=this.line,L=this.length,o=this.o??=new T.Object3D(),[rope,box,bar]=this.parts,turn=PI*sheave
    const gap=2*L/this.count,top=this.top??=new T.Vector3(),lean=this.lean??=new T.Quaternion()
    let k=0
    for(let i=0;i<this.count;i++){
      const s=(time*2.4+i*2*L/this.count)%(2*L),up=s<L,back=s-L
      // The last of the way down is the half turn round the bottom wheel, so a hanger comes round to the loading side.
      const a=!up&&back>L-turn?(back-L+turn)/sheave:-1
      const d=up?d1-s:a<0?d0+back*L/(L-turn):d1+sheave*Math.sin(a),x=a<0?at(d)+(up?sheave:-sheave):at(d1)-sheave*Math.cos(a),y=this.cableY(Math.min(d,d1))
      // Uphill bars hang at hip height off the spring box, paid out over the first metres; returning ones hang free at their full 2.3 m.
      const drop=up?2.25+(Math.max(2.2,y-(this.ground(d)+.95))-2.25)*smooth(0,3,s):2.25
      // A rider taking hold: the cord pays out behind the grip until the spring takes up (boardview.js).
      const pull=this.sharedPulls?.get(i)||this.pull,mine=pull?.i===i,lag=mine?pull.lag:0
      if(this.line.laid&&Math.hypot(d-this.course.at.d,x-this.course.at.x)>this.line.laid)continue
      o.position.set(x,y,-d);o.rotation.set(0,0,0);o.scale.set(1,1,1);o.updateMatrix();box.setMatrixAt(k,o.matrix)
      o.position.set(x,y-drop,-d-lag);o.quaternion.identity()
      if(mine&&pull.hold>0&&pull.figure){
        // Under the player's seat, eased in as the spring takes up.
        const f=pull.figure
        f.updateWorldMatrix(true,false)
        o.position.lerp(top.set(pull.x||0,towBar.y,towBar.z).applyMatrix4(f.matrixWorld),pull.hold)
        o.quaternion.slerp(f.getWorldQuaternion(lean).multiply(forward),pull.hold)
      }else if(crew&&up&&!mine&&s<=L-1.8&&this.carries(Math.round((time*2.4-s)/gap),s,this.stands||this.line.laid?7:0)){
        // Someone on it (riders()): facing up the line, the pole leaning up the hill. Taken hold of as it comes, let go at the top.
        const u=d+lags(s),w=smooth(0,1.5,s)*smooth(L-1.8,L-3,s)
        o.position.lerp(top.set(at(d)+sheave,this.ground(u)+towBar.y,-(u+towBar.z)),w)
        o.quaternion.slerp(uphill,w)
      }
      o.scale.set(1,1,1);o.updateMatrix();bar.setMatrixAt(k,o.matrix)
      // The cord from the spring box to the top of the pole.
      top.set(0,towBar.length,0).applyQuaternion(o.quaternion).add(o.position)
      top.x-=x;top.y-=y;top.z+=d
      const len=top.length()
      o.position.set(x,y,-d);o.quaternion.setFromUnitVectors(hangs,top.divideScalar(len||1));o.scale.set(1,len,1);o.updateMatrix();rope.setMatrixAt(k++,o.matrix)
    }
    for(const p of this.parts){p.count=k;p.instanceMatrix.needsUpdate=true}
  }
}
// The bar is up through each station and comes down (or goes up) over the
// first and last fifteen metres of the line: 1 up, 0 down.
export function raised({length,total},s){
  const e=Math.min(Math.abs(s-length-arc/2),Math.abs(s-total+arc/2),s+arc/2)
  return 1-smooth(arc/2+6,arc/2+14,e)
}
// People sit down where a chair comes over the loading line (`load`) and stand up as it
// reaches the top one; chairs come down empty.
export const loaded=({length,total},s)=>s>length+arc+load.d&&s<total-arc*.9
// Seven-segment digits for the tower plates: segments a b c d e f g.
const digits=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
export function number(b,n,x,y,z,face){
  // Seen from +z the right is +x; from -z it is -x.
  const r=face,seg={a:[0,.12,.12,.035],b:[.06,.06,.035,.12],c:[.06,-.06,.035,.12],d:[0,-.12,.12,.035],e:[-.06,-.06,.035,.12],f:[-.06,.06,.035,.12],g:[0,0,.12,.035]}
  const text=String(n)
  for(const [j,ch] of [...text].entries()){
    const cx=(j-(text.length-1)/2)*.17
    for(const k of digits[+ch])b.block(black,x+r*(cx+seg[k][0]),y+seg[k][1],z,seg[k][2],seg[k][3],.012)
  }
}
// Four safety signs in one small texture: lower the bar, keep tips up, raise the bar, unload here.
function signs(mountain,plates=['SUMMIT','CHAIRLIFT']){
  return canvasTexture(512,192,(g,w,h)=>{
    const ink='#0d2c4f'
    for(let i=0;i<4;i++){
      const x=i*128
      g.fillStyle='#f6f8fb';g.fillRect(x+4,4,120,120)
      g.fillStyle=i===3?'#1e8f4d':i===2?'#d42a22':'#1f5fd1';g.fillRect(x+4,4,120,30)
      g.strokeStyle=ink;g.lineWidth=4;g.strokeRect(x+6,6,116,116)
      g.fillStyle='#fff';g.font='bold 17px sans-serif';g.textAlign='center'
      g.fillText(['BAR DOWN','TIPS UP','BAR UP','UNLOAD'][i],x+64,26)
      g.strokeStyle=ink;g.fillStyle=ink;g.lineWidth=7;g.lineCap='round';g.lineJoin='round'
      const line=(...p)=>{g.beginPath();g.moveTo(x+p[0],p[1]);for(let k=2;k<p.length;k+=2)g.lineTo(x+p[k],p[k+1]);g.stroke()}
      const arrow=(x0,y0,x1,y1)=>{line(x0,y0,x1,y1);const a=Math.atan2(y1-y0,x1-x0);line(x1-14*Math.cos(a-.5),y1-14*Math.sin(a-.5),x1,y1,x1-14*Math.cos(a+.5),y1-14*Math.sin(a+.5))}
      if(i===0||i===2){
        // A chair from the side: back, seat and the bar swinging over the lap.
        line(30,52,34,96,84,96)
        g.lineWidth=5;g.beginPath();g.arc(x+34,62,44,i?-1.2:-.2,i?-.5:.55);g.stroke()
        arrow(100,i?78:56,100,i?52:84)
      }else if(i===1){
        line(22,104,96,104,108,90)
        arrow(60,92,92,58)
      }else{
        g.beginPath();g.arc(x+46,50,8,0,7);g.fill()
        line(46,60,46,86,36,106);line(46,86,58,106);line(22,108,74,108)
        arrow(76,80,110,80)
      }
    }
    for(const [i,label] of plates.entries()){
      const x=i*256
      g.fillStyle='#203243';g.fillRect(x+2,130,252,60)
      g.strokeStyle='#d2dbe0';g.lineWidth=2;g.strokeRect(x+3,131,250,58)
      g.fillStyle='#f5f7fa';g.font='bold 25px sans-serif';g.textAlign='center'
      const name=mountain.toUpperCase(),width=g.measureText(name).width
      if(width>232)g.font='bold '+Math.floor(25*232/width)+'px sans-serif'
      g.fillText(name,x+128,156,232)
      g.fillStyle='#edc47f';g.font='bold 17px sans-serif';g.fillText(label,x+128,180)
    }
  })
}
// The signs along the line: which one, on which tower, how far under the rope.
const boards=nodes=>{const e=+!!nodes[1].stub;return [[0,nodes.length-2-e,-2.4],[1,nodes.length-3-e,-2.4],[2,1+e,-2.4],[3,0,e?-1.05:-3.1]]}
// The four wheels under a rope at a tower, along the bend of the rope over it.
function rollers(P,k,s){
  const o=vec(s*radius,0,0),ahead=P[k+1].clone().add(o),behind=P[k-1].clone().add(o),here=P[k].clone().add(o)
  const ride=q=>{const e=q>0?ahead:behind;return here.clone().lerp(e,Math.abs(q)/here.distanceTo(e))}
  return [-1.02,-.34,.34,1.02].map(q=>ride(q).add(vec(0,-.2,0)))
}
// Everything of the line that stands still, and its wheels, as one batch.
// `close` is the same line as it looks from a few metres off, `only` one tower or station of it with the rope below.
export function steelwork(c,track,close=false,only=null){
  const {nodes,down,up,side:out,slack:side,plan}=track,b=close?new Crafted():new Parts(),N=nodes.length,ground=drawnGround(c),here=k=>only==null||k===only
  const finish=()=>{
    for(const [,index,y0] of boards(nodes))if(here(index)){const p=nodes[index];b.block(steel,p.x-.3*side,p.y+y0,p.z-.37,.84,.84,.04)}
    return wheelBatch(b)
  }
  // The spans are already finely sampled: one ring of four sides per sample is round enough for a rope.
  for(const [all,s] of [[down.path,side],[up.path,-side]]){
    const P=only==null?all:all.slice(16*only,16*only+17)
    if(P.length>1)b.add(new T.TubeGeometry(new T.CatmullRomCurve3(P.map(v=>vec(v.x+s*radius,v.y,v.z))),P.length-1,.038,4),steel)
  }
  for(const [k,dir] of [[N-1,-1],[0,1]])if(here(k)){
    const p=nodes[k],rope=new T.TorusGeometry(radius,.038,4,20,PI).rotateX(dir*PI/2)
    b.add(rope,steel,p.x,p.y,p.z)
  }
  const wheel=ropeWheel(.17,.075,close?14:8).rotateZ(PI/2),drive=ropeWheel(radius-.02,.2,close?36:20)
  for(const [index,p] of nodes.entries()){
    if(!here(index))continue
    const {x,y,z,stub}=p,floor=c.heightAt(x,-z),station=index===0||index===N-1,plateNo=N-2-index
    if(station&&close){
      const at=(u,w)=>ground(x+u,z+w)-floor,low=Math.min(...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,w])=>at(u*.83,w*.82)))-.35
      b.add(terminalForm({paint:covers[c.m.id]||'#186680',grip:y-floor,feet:terminal.feet,rings:terminalRings,deck:terminal.deck,name:terminal.name,seed:index+c.seed,low:Math.min(low,-1.2)}),null,x,floor,z)
      b.made=METAL;wheelAt(b,drive.clone(),x,y,z,side*(plan.speed??speed)/radius);b.made=0
      b.add(new T.CylinderGeometry(.5,.5,.5,12),steel,x,y+.25,z)
      continue
    }
    // Its foundation goes down past the lowest snow round it.
    const low=Math.min(...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,w])=>ground(x+u*.83,z+w*.82)))-.35,h=Math.max(floor+1.225-low,2.45)
    // A low frame's pole stands on a round one, on the brink of the levelled snow.
    if(stub){b.made=close?CONCRETE:0;b.add(new T.CylinderGeometry(.46,.46,floor+.02-low,close?16:8),'#8b9298',x,(floor+.02+low)/2,z);b.made=0}
    if(close){
      // The arm ends short of the hangers, which bow out round the wheels (closeFrame).
      if(stub)b.add(pylonForm({top:.06,y:y-.57-floor,reach:2.42,r0:.26,r1:.2,seed:c.seed+index*17,climb:side,arm:.24,deep:.34}),null,x,floor,z)
      else{
      b.made=CONCRETE;b.add(trimBox(terminal.baseWidth,h,terminal.baseDepth,.14),'#8b9298',x,floor+1.225-h/2,z);b.made=0
      b.add(pylonForm({top:1.225,y:y-.57-floor,reach:2.42,r0:.44,r1:.27,lattice:latticed.has(c.m.id),seed:c.seed+index*17,climb:side,pad:[1.3,2.7,.56],arm:.3,deep:.42}),null,x,floor,z)
      for(const f of [-1,1]){
        const X=x-.2*f,Z=z+.6*f
        b.as(PAINT,plate,X,floor+3.3,Z,.5,.4,.03).as(METAL,zinc,X,floor+3.3,z+.42*f,.06,.06,.36).as(METAL,zinc,x,floor+3.3,z+.36*f,.8,.06,.06);number(b,plateNo,X,floor+3.3,Z+.022*f,f)
      }
      }
      for(const s of [-1,1]){
        const pts=rollers(s===side?down.path:up.path,index*16,s)
        b.made=METAL;for(const w of pts)wheelAt(b,wheel.clone(),w.x,w.y,w.z,(s===side?-1:1)*(plan.speed??speed)/.17);b.made=0
        wheelCarriage(b,pts.map(p=>p.toArray()),y-.42,s)
      }
      continue
    }
    if(!stub)b.add(trimBox(terminal.baseWidth,h,terminal.baseDepth,.14),'#8896a2',x,floor+1.225-h/2,z)
    if(station){
      const support=new Parts(),skin=new Parts(),paint=covers[c.m.id]||'#186680'
      terminalStructure(support,skin,paint,(u,w)=>c.heightAt(x+u,-z-w)-floor,y-floor,index===0)
      b.add(support.geo(),null,x,floor,z).add(skin.geo(),null,x,floor,z)
      wheelAt(b,drive.clone(),x,y,z,side*(plan.speed??speed)/radius)
      b.add(new T.CylinderGeometry(.5,.5,.5,12),steel,x,y+.25,z)
      continue
    }
    if(stub)b.bar(steel,.26,[x,floor-.3,z],[x,y-.51,z],.2,8).block(dark,x,y-.57,z,5.2,.24,.34)
    else{
    b.bar(steel,.47,[x,floor,z],[x,y-.51,z],.29,10)
     .add(trimBox(5.95,.36,.55,.060),dark,x,y-.57,z)
     .block(snow,x,y-.35,z,5.98,.085,.58)
     .add(trimBox(1.12,2.1,1.1,.13),orange,x,floor+1.6,z)
     // Number plates on both faces, a ladder up the side and a railed catwalk along the crossarm.
     .block(dark,x+.44*side,(floor+2.7+y-.6)/2,z,.05,y-.6-floor-2.7,.34)
     .block(steel,x,y+.42,z-.34,5.9,.05,.05).block(steel,x,y+.42,z+.34,5.9,.05,.05)
    for(const f of [-1,1]){
      b.block(plate,x-.2*f,floor+3.2,z+.44*f,.5,.4,.04)
      // Zinc face bolts and a few rubbed paint marks on the catwalk end.
      for(const e of [-1,1])b.add(new T.CircleGeometry(.052,6).rotateY(f>0?0:PI),zinc,x+e*.36,y-.59,z+f*.277)
      b.add(new T.PlaneGeometry(.25,.29).rotateY(f>0?0:PI),'#b74c2e',x+.15*f,floor+.79,z+f*.551)
      number(b,plateNo,x-.2*f,floor+3.2,z+.462*f,f)
    }
    for(const s of [-1,1]){
      b.bar(steel,.104,[x,y-2.33,z],[x+s*1.98,y-.6,z])
      b.block(steel,x+s*2.92,y-.08,z-.34,.05,.98,.05).block(steel,x+s*2.92,y-.08,z+.34,.05,.98,.05)
    }
    }
    for(const s of [-1,1]){
      // A train of four sheaves on a rocker under each rope, following the bend of the rope over the tower.
      const pts=rollers(s===side?down.path:up.path,index*16,s)
      for(const w of pts)wheelAt(b,wheel.clone(),w.x,w.y,w.z,(s===side?-1:1)*(plan.speed??speed)/.17)
      const a0=pts[0],a1=pts[3],mid=a0.clone().lerp(a1,.5)
      b.block(steel,mid.x,mid.y-.12,mid.z,.05,.09,a0.distanceTo(a1)+.3,0,-Math.atan2(a1.y-a0.y,a1.z-a0.z))
       .block(zinc,mid.x,(mid.y-.12+y-.39)/2,mid.z,.07,Math.max(.05,y-.39-(mid.y-.12)),.12)
    }
  }
  wheel.dispose();drive.dispose()
  if(!here(N-1))return finish()
  // The loading place at the head of the queue, and the operator's hut beside it, on the outside.
  const low=nodes.at(-1)
  loadingArea(b,low,(u,w)=>c.heightAt(low.x+u,-low.z+w),close,out)
  // Level floor at the high side of the bank, on a stone plinth down to the low side.
  const hut=operatorHut(c,low),h=new Parts(),base=hut.low-hut.y-.3
  if(close){
    const yaw=out>0?0:PI,at=(u,v)=>[hut.x+out*u,-hut.d+out*v],rng=random(c.seed+41)
    b.add(operatorForm({low:Math.min(base,...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>ground(...at(u,v))-hut.y-.3)),seed:c.seed+7}),null,hut.x,hut.y,-hut.d,0,yaw)
    for(const [u0,v0,u1,v1,nu,nv] of [[1,1,1,-1,1,0],[1,-1,-1,-1,0,-1],[-1,1,1,1,0,1]])drift(b,at,ground,u0,v0,u1,v1,nu,nv,rng,.42,.8)
    // Where everyone stands and shuffles: up the lane to the gates, and from there to the hut.
    const lane=low.z+wait.d
    queueForm(b,low.x+out*radius,lane,out,ground)
    trodden(b,[[low.x+out*12.8,lane-.25],[low.x+out*8,lane-.2],[low.x+out*4.2,lane-.25],[low.x+out*2.9,lane-.2]],ground,1.55,undefined,SLUSH)
    return finish()
  }
  h.add(trimBox(1.95,-base,1.95,.11),'#8896a2',0,base/2,0)
   .block(timber,0,.45,0,1.9,.9,1.9)
   .block('#bec4bf',0,.95,0,1.92,.12,1.92)
  for(const f of [-1,1]){
    // A sash with a warm interior, small glass reflections and worn board
    // grooves. Leave the actual operator's counted floor and roof alone.
    const pane=new T.PlaneGeometry(1.63,.88).rotateY(f>0?0:PI)
    h.add(pane,'#63757a',0,1.51,f*.914)
    for(const s of [-1,1]){
      h.add(new T.PlaneGeometry(.745,.72).rotateY(f>0?0:PI),s===f?'#efbc78':'#8c9e96',s*.405,1.53,f*.916)
      h.add(new T.PlaneGeometry(1.85,.023).rotateY(f>0?0:PI),'#493a33',0,.28+.28*(s+1),f*.951)
    }
    h.block(timber,0,1.52,f*.929,.062,.89,.045)
     .block(timber,0,1.49,f*.925,1.79,.054,.045)
  }
  for(const [u,w] of [[-1,-1],[-1,1],[1,-1],[1,1]])h.block(timber,u*.92,1.5,w*.92,.09,1.05,.09)
  h.add(trimBox(2.30,.14,2.30,.12),dark,0,2.05,0)
   .add(trimBox(2.35,.22,2.35,.14),'#c1d0dd',0,2.19,0)
   .add(trimBox(2.26,.18,2.26,.19),snow,0,2.33,0)
  // Its panel faces the gates; a red stop button the size of a hand.
  h.block('#3b3f46',-.62,1.08,0,.3,.22,.9).block('#d42a22',-.7,1.22,.2,.06,.04,.06)
  // Turned about to face the gates when the lift is on the left.
  b.add(h.geo(),null,hut.x,hut.y,-hut.d,0,out>0?0:PI)
  return finish()
}
function loadingArea(b,low,G,close,out){
  const line=(p,color,w)=>b.block(color,low.x+out*p.x,G(out*p.x,-p.d)+(close?.11:.03),low.z+p.d,w,.05,.16)
  line(wait,'#d42a22',2.1);line(load,'#1763d6',2.7)
  for(const s of [-1,1])b.block('#d42a22',low.x+out*wait.x+s*1.15,G(out*wait.x+s*1.15,-wait.d)+.45,low.z+wait.d,.07,1,.07)
  // The liftie: one of the crowd's own attendants, in the lift company's red.
  const who=attendant(palette,[SCHOOL,1,12,7])
  b.add(close?unfinished(who):who,null,low.x+out*.07,G(out*.07,-4.4),low.z+4.4,0,out*PI*.62)
}
// A tower, a station or the loading area, plus the people seated on the
// chairs and the resort crowd (folk.js). A laid line (`c.chair`, open-lifts.js)
// is the chairs and the steel alone, its steel in pieces of which only the near ones are drawn.
export class Chairlift{
  constructor(parent,c){
    this.root=group(parent)
    this.course=c
    this.air={}
    const line=dragLine(c),laid=c.chair
    this.drag=line&&new DragLift(parent,c,line)
    // The gondola's top section, on the left of the upper run (gondola-view.js).
    this.gondola=laid?null:new GondolaLift(parent,c)
    this.track=cable(c);this.speed=laid?.speed??speed
    this.top=this.track.plan.from;this.bottom=this.track.plan.to
    const {nodes,total,slack}=this.track
    const mat=new T.MeshLambertMaterial({vertexColors:true}),low=nodes.at(-1)
    // Safety signs where riders read them: bar down after loading, tips up
    // on the first tower, bar up before the top and unload at the top wheel.
    const sg=[],face=new T.PlaneGeometry(.8,.8)
    for(const [cell,index,y0] of boards(nodes)){
      const p=nodes[index],g=face.clone(),uv=g.attributes.uv
      for(let i=0;i<uv.count;i++)uv.setXY(i,(cell+uv.getX(i))/4,1/3+uv.getY(i)*2/3)
      g.rotateY(PI).translate(p.x-.3*slack,p.y+y0,p.z-.4)
      sg.push(g)
    }
    face.dispose()
    for(const [i,p] of [nodes[0],low].entries())for(const g of terminalSignPlanes()){
      g.translate(p.x,p.y,p.z)
      const uv=g.attributes.uv
      for(let k=0;k<uv.count;k++)uv.setXY(k,(i+uv.getX(k))/2,uv.getY(k)/3)
      sg.push(g)
    }
    this.wheelTime={value:0}
    this.wheelRange={value:62}
    this.steel=put(this.root,this.plain=laid?new T.BufferGeometry():steelwork(c,this.track),this.paint=wheelMotion(mat,this.wheelTime,this.wheelRange,true))
    thriftyShadow(this.steel)
    this.steel.customDepthMaterial=wheelMotion(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}),this.wheelTime,this.wheelRange,false)
    this.signs=put(this.root,mergeGeometries(sg,false),new T.MeshLambertMaterial({map:typeof document==='undefined'?null:laid?signs(laid.name,['TOP STATION','VALLEY STATION']):signs(c.m.name)}))
    for(const g of sg)g.dispose()
    this.signs.castShadow=false
    // Chairs: one instanced frame, bar and set of passengers for the whole line.
    const n=Math.round(total/(laid?.gap??31)),room=this.room=laid?48:n
    this.count=n
    const inst=(g,m,cap=room)=>{const im=new T.InstancedMesh(g,m,cap);im.instanceMatrix.setUsage(T.DynamicDrawUsage);im.frustumCulled=false;im.castShadow=im.receiveShadow=true;im.count=0;this.root.add(im);return im}
    // Frame and passengers are one draw: the folk shader shows the people a
    // chair carries (look.w) and keeps the steel. The bar is its own draw so
    // it can come down; on the lightest level it stays down in the frame.
    this.folk=folkMaterials()
    const seated=(fine,g)=>{
      const parts=[frame(fine),...g],m=mergeGeometries(parts,false)
      for(const part of parts)part.dispose()
      m.setAttribute('look',new T.InstancedBufferAttribute(new Float32Array(room*4),4).setUsage(T.DynamicDrawUsage));return m
    }
    this.people=[false,true].map(f=>batch(this.root,3,f,3*room,palette))
    this.seatMatrix=new T.Matrix4()
    this.seatLook=[0,0,0,15];this.sitters=[]
    this.full=seated(true,[])
    this.lite=seated(false,[restraint().translate(...hinge)])
    this.frames=inst(this.full,this.folk.mat)
    this.frames.customDepthMaterial=this.folk.depth
    this.bars=inst(this.plainBar=restraint(),this.barPaint=new T.MeshLambertMaterial({vertexColors:true}))
    this.riderAt=new Int16Array(n).fill(-1)
    // world.js hides the chair the player rides by its `visible`: that keeps
    // the chair and its bar but takes its passengers off.
    this.seats=Array.from({length:n},(_,i)=>new Seat(this,i))
    this.crowd=laid?.crowd??new Crowd(parent,c)
    if(this.drag)this.drag.plan=this.crowd.plan
    this.chairs=Array.from({length:n},()=>({near:false,frame:new T.Matrix4(),bar:new T.Matrix4(),at:new T.Vector3(),mask:0,look:[0,0,0,0]}))
    // Chairs and people out of the camera's view are left out. The scene
    // calls this just before it draws, with this frame's camera.
    this.frustum=new T.Frustum()
    this.pv=new T.Matrix4()
    this.ball=new T.Sphere()
    this.hook=(r,scene,cam)=>{this.view=cam;this.draw(cam)}
    if(parent?.isScene){
      const hooks=parent.userData.drawHooks
      if(!hooks){
        const set=parent.userData.drawHooks=new Set(),before=parent.onBeforeRender
        parent.onBeforeRender=function(...a){before.apply(this,a);for(const f of set)f(...a)}
      }
      parent.userData.drawHooks.add(this.hook)
    }
    this.parent=parent
    this.towed=[]
    this.o=new T.Object3D()
    this.bar=new T.Matrix4()
    this.zero=new T.Matrix4().makeScale(0,0,0)
  }
  // Level 0 keeps the bars down in the frames and drops the chairs' shadows, the sign faces and some people.
  setDetail(level){for(const _ of this.detailRows(level)){} }
  *detailRows(level){
    this.crowd.setDetail(level)
    this.gondola?.setDetail(level)
    this.frames.geometry=level>0?this.full:this.lite
    this.frames.castShadow=this.bars.visible=this.bars.castShadow=level>0
    this.signs.visible=this.fine=level>0
    this.wheelRange.value=level>0?180:62
    // scenery.js notes on the course whether this is High or Ultra: `level` is 1 on Medium too.
    const near=level>0&&this.course.decor>0
    if(near&&!this.close){
      const mat=craftedWheels(homeMaterial(this.course),this.wheelTime,this.wheelRange),chairs=homeMaterial(this.course),frame=closeFrame(this.track.slack)
      frame.setAttribute('look',this.full.attributes.look)
      this.close={geometry:yield* this.layRows(true),mat,chairs,frame,bar:closeRestraint()}
    }
    if(!near&&this.course.chair&&!this.plain.index)this.plain=yield* this.layRows(false)
    this.steel.geometry=near?this.close.geometry:this.plain
    this.steel.material=near?this.close.mat:this.paint
    if(near)this.frames.geometry=this.close.frame
    this.frames.material=near?this.close.chairs:this.folk.mat;this.frames.customDepthMaterial=near?undefined:this.folk.depth
    this.bars.geometry=near?this.close.bar:this.plainBar;this.bars.material=near?this.close.chairs:this.barPaint
    this.drag?.setNear(near)
  }
  // The still steel. That of a laid line comes in pieces, a tower or a station each (chairlift-finish.js nearPieces).
  *layRows(close){
    const {course:c,track}=this
    if(!c.chair)return close?shadowList(steelwork(c,track,true)):steelwork(c,track)
    const pieces=[]
    for(const [k,p] of track.nodes.entries()){pieces.push({d:-p.z,g:steelwork(c,track,close,k)});yield}
    return pieced(pieces)
  }
  lay(close){const rows=this.layRows(close);let r;do{r=rows.next()}while(!r.done);return r.value}
  // `scene` is a story scene's layout while one is filmed: the crowd keeps out of it.
  update(time,d,air=time,scene=null){
    const towed=this.towed,closed=this.course.m.dark
    towed.length=0
    if(this.drag){
      this.drag.root.visible=d>this.drag.line.d0-260
      // After dark the hangers go round empty.
      if(this.drag.root.visible){this.drag.update(time,!closed);if(!closed)this.drag.riders(time,d,towed)}
    }
    this.crowd.update(time,d,towed,scene)
    this.gondola?.update(time,d,air)
    // From well above the top station to just past the bottom one.
    const {speed,course:{chair:laid}}=this
    this.root.visible=!!laid||d>this.top-400&&d<this.bottom+39
    if(this.root.visible){
      this.wheelTime.value=time
      const {sample,total,length,towers}=this.track
      const c=this.course,n=this.count,o=this.o
      for(let i=0;i<n;i++){
        const seat=this.seats[i],s=(time*speed+i*total/n)%total,ch=this.chairs[i]
        const {point}=sample(s)
        ch.near=seat.shown=laid?Math.hypot(point.z+d,point.x-c.at.x)<laid.near:Math.abs(point.z+d)<165
        ch.s=s;ch.point=point
        if(!ch.near)continue
        // Head along the cable over a carrier length, so a chair eases round
        // each tower instead of snapping to the next span.
        const a=sample(s-1.7).point,e=sample(s+1.7).point
        const yaw=Math.atan2(e.x-a.x,e.z-a.z)
        // A hanger is a pendulum of about two metres: it swings near 2 rad/s,
        // leans away from a crosswind and settles again. The grip running over
        // a tower's sheaves sets it rocking fore and aft.
        const wind=c.wind.sample(air,point.x,point.z,c.exposure(-point.z),this.air)
        const cross=wind.x*Math.cos(yaw)-wind.z*Math.sin(yaw)
        const push=Math.min(.13,.00105*wind.speed*wind.speed)
        let past=99
        for(const t of towers)if(t<=s)past=s-t
        const rock=.07*Math.exp(-past/(speed*2.4))*Math.sin(2.1*past/speed)
        seat.position.copy(point)
        seat.rotation.set(.012*Math.sin(.86*time+i)+.004*wind.speed*Math.sin(2.1*time+i*1.7)+rock,yaw,
          cross*push+(.014+.6*push)*Math.sin(2.1*time+i),'YXZ')
        o.position.copy(point);o.rotation.copy(seat.rotation);o.updateMatrix()
        ch.frame.copy(o.matrix)
        ch.bar.makeRotationX(barUp*raised(this.track,s)).setPosition(...hinge).premultiply(o.matrix)
        ch.at.set(point.x,point.y-1.5,point.z)
        this.party(ch,i,time)
      }
    }
    // A scene calls draw() itself, with this frame's camera (hook): once is enough.
    if(!this.parent?.isScene)this.draw(this.view)
  }
  // Who sits on chair i: which of its three places are taken, and what they wear.
  party(ch,i,time){
    ch.mask=0
    const {total,length}=this.track
    if(!loaded(this.track,ch.s)||this.course.m.dark)return
    // On an open mountain a chair that left while the rider was near took only whoever stood there (open-lifts.js).
    const {chair}=this.course,t=time-(ch.s-length-arc-load.d)/this.speed
    if(chair?.quiet(t)){
      const k=Math.round(t*this.speed*this.count/total)
      if(ch.pass!==k){ch.pass=k;ch.own=chair.aboard(t)}
      // From afar only the first one's jacket is theirs (each place adds three to its colour).
      if(ch.own){ch.mask=[0,2,3,7][ch.own.length];ch.look[0]=(ch.own[0].look[0]+(ch.mask===2?7:0))%10;ch.look[1]=k%10;ch.look[2]=12+k%4;ch.look[3]=ch.mask}
      return
    }
    ch.own=null
    const lap=Math.floor((time*this.speed+i*total/this.count-length-arc*.85)/total),h=hash(i,lap)
    ch.mask=[0,1,2,4,3,6,5,7,7,3,6,2,7,5,1,4][Math.floor(h*16)]
    ch.look[0]=jackets[Math.floor(hash(lap,i)*10)];ch.look[1]=Math.floor(hash(i+lap,7)*10);ch.look[2]=12+Math.floor(h*37)%4;ch.look[3]=ch.mask
  }
  // Write the chairs and people in the camera's view into the instance
  // buffers. Runs from the scene's onBeforeRender with this frame's camera,
  // so it also decides what casts a shadow: a chair just out of view casts none.
  draw(cam){
    const seen=cam?this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)):null
    this.crowd.eye=cam?.position
    this.crowd.draw(seen)
    this.gondola?.draw(seen,cam?.position)
    if(!this.root.visible)return
    const {frames,bars}=this,look=frames.geometry.attributes.look,ball=this.ball
    let k=0
    for(const m of this.people)m.count=0
    let budget=[3,9,15][this.crowd.level]
    ball.radius=3.6
    for(const [i,ch] of this.chairs.entries()){
      this.riderAt[i]=-1
      if(!ch.near||k>=this.room)continue
      ball.center.copy(ch.at)
      if(seen&&!seen.intersectsSphere(ball))continue
      frames.setMatrixAt(k,ch.frame)
      bars.setMatrixAt(k,ch.bar)
      // The chair the player rides keeps its frame and bar but not its passengers.
      look.setXYZW(k,ch.look[0],ch.look[1],ch.look[2],this.seats[i].shown?ch.mask:0)
      const crew=[]
      if(this.seats[i].shown)for(let j=0;j<3;j++){
        if(!(ch.mask&(1<<j)))continue
        const near=budget>0&&cam&&cam.position.distanceTo(ch.at)<[15,32,48][this.crowd.level]
        if(near)budget--
        const id=i*3+j,l=this.seatLook
        l[0]=(ch.look[0]+j*3)%10;l[1]=(ch.look[1]+id)%10;l[2]=12+(id%4)
        const who=ch.own?.[ch.mask===2?0:j]
        if(who)for(let q=0;q<4;q++)l[q]=who.look[q]
        const m=this.seatMatrix.makeTranslation([-.72,.06,.77][j],-2.45,0).premultiply(ch.frame)
        const act=near?this.sitters[id]??={chair:true}:null
        if(near){const e=m.elements;crew.push({id:id+1e3*(10*ch.look[0]+ch.look[1]),x:e[12],d:-e[14],y:e[13]-.5,yaw:Math.atan2(e[8],e[10]),size:1,look:[...l],act})}
        person(this.people[near?1:0],m,l,this.crowd.time*(1.85+.08*j)+id*2.45,0,0,0,0,0,0,null,act)
      }
      if(crew.length>1)meet(4e6+i,'chair',this.crowd.time,crew)
      this.riderAt[i]=k++
    }
    flush(this.people)
    for(const m of [frames,bars])m.instanceMatrix.needsUpdate=true
    frames.count=bars.count=k
    look.needsUpdate=true
  }
  vacate(i){
    const k=this.riderAt[i],look=this.frames.geometry.attributes.look
    if(k<0)return
    look.setW(k,0)
    look.needsUpdate=true
  }
  dispose(){this.parent?.userData?.drawHooks?.delete(this.hook);this.full.dispose();this.lite.dispose();this.plain.dispose();this.paint.dispose();this.plainBar.dispose();this.barPaint.dispose();this.folk.mat.dispose();this.folk.depth.dispose();if(this.close)for(const k of Object.values(this.close))k.dispose();disposeTree(this.root);disposeTree(this.crowd.root);if(this.drag){this.drag.plain.dispose();this.drag.plainForm.dispose();this.drag.closeForm?.dispose();this.drag.near?.dispose();disposeTree(this.drag.root)}this.gondola?.dispose()}
}
class Seat{
  constructor(lift,i){this.lift=lift;this.i=i;this.shown=false;this.position=new T.Vector3();this.rotation=new T.Euler()}
  get visible(){return this.shown}
  set visible(v){
    if(!v&&this.shown)this.lift.vacate(this.i)
    this.shown=v
  }
}
// The operator's hut stands below the loading place, clear of the queue
// lane, the ticket hut and the chairs swinging round the bottom wheel.
export function operatorHut(c,low=cable(c).nodes.at(-1)){
  const x=low.x+liftPlan(c).side*6.9,d=-low.z+3.3,g=[[-1,-1],[-1,1],[1,-1],[1,1]].map(([u,w])=>c.heightAt(x+u,d+w))
  return {x,d,y:Math.max(...g)-.15,low:Math.min(...g)}
}
