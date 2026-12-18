import {batch,person,flush} from './crowd-rig.js'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {vec,group,Parts,put,disposeTree,canvasTexture,PI} from './mesh.js'
import {clamp,smooth,random,towLine} from './trails.js'
import {dragKind} from './lifts.js'
import {towBar} from './stance.js'
import {GondolaLift} from './gondola-view.js'
import {Crowd,folkMaterials,folkMesh,palette,passengers,keys,jackets,hash} from './folk.js'
import {liftPlan,radius,sag} from './lift-plan.js'

const blue='#1763d6',steel='#415768',dark='#1e2d3e',snow='#eef6ff',orange='#ed5421',zinc='#98a4ae',plate='#f4c417',black='#15181c',timber='#6c4232'
const arc=PI*radius

// Keep the actual carrier and the drawn cable on the same sagging spans.
// Parameterise by arc length so steep spans don't speed the chairs up.
// The rope sags more on the loaded side going up (people on the chairs)
// than on the slack side coming down empty (lift-plan.js sag).
export {sag}
export const speed=4.1
// The line runs where lift-plan.js puts it for this run: its side, its
// extent and its towers, already raised so both tracks clear the snow.
// `side` is the side of the piste: the chairs come down on the outer track
// and go up loaded on the one nearer the piste.
export function cable(c){
  const plan=liftPlan(c),side=plan.side
  const nodes=plan.nodes.map(p=>vec(p.x,p.y,-p.d))
  // One centre line per side, top to bottom, with its own sag.
  const span=k=>{
    const path=[nodes[0]],dist=[0]
    for(let i=1;i<nodes.length;i++){
      const a=nodes[i-1],b=nodes[i]
      for(let j=1;j<=16;j++){
        const t=j/16,v=a.clone().lerp(b,t)
        v.y-=k*t*(1-t)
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
  // Down the slack side (outside), round the bottom wheel, up the loaded side (inside), round the top wheel.
  function sample(s){
    s=(s%total+total)%total
    if(s<length){
      const {a,b,point}=at(down,s)
      point.x+=side*radius
      return {point,yaw:Math.atan2(b.x-a.x,b.z-a.z)}
    }
    if(s<length+arc){
      const p=(s-length)/radius,v=nodes.at(-1)
      return {point:vec(v.x+side*radius*Math.cos(p),v.y,v.z-radius*Math.sin(p)),yaw:PI+side*p}
    }
    if(s<length+arc+back){
      const {a,b,point}=at(up,clamp(back-(s-length-arc),0,back))
      point.x-=side*radius
      return {point,yaw:Math.atan2(a.x-b.x,a.z-b.z)}
    }
    const p=(s-length-arc-back)/radius,v=nodes[0]
    return {point:vec(v.x-side*radius*Math.cos(p),v.y,v.z+radius*Math.sin(p)),yaw:side*p}
  }
  // Where along the loop each chair runs over a tower's sheaves.
  const towers=[]
  for(let k=1;k<nodes.length-1;k++)towers.push(down.dist[k*16],length+arc+back-up.dist[k*16])
  towers.sort((a,b)=>a-b)
  return {nodes,path:up.path,down,up,length,back,total,sample,towers,side,plan}
}

// Chairs: the frame, the restraint bar with its footrest on a hinge, and the
// people. The bar hinges at (0,-1.64,-.16) and turns about x: 0 is down.
export const hinge=[0,-1.64,-.16],barUp=-1.95
function frame(){
  const b=new Parts()
  b.block(steel,0,0,0,.18,.17,.55)
   .bar(steel,.053,[0,0,0],[0,-1.18,-.26],.053,6)
   .bar(steel,.054,[-1.25,-1.18,-.26],[1.25,-1.18,-.26],.054,6)
   .block(dark,0,-2.17,0,2.6,.15,.62)
   .block('#187293',0,-2.08,.01,2.5,.04,.56)
   .block('#187293',0,-1.84,-.28,2.59,.64,.13,0,-.08)
  for(const s of [-1,1])b.bar(steel,.044,[1.25*s,-1.18,-.26],[1.25*s,-2.18,0],.044,6).block(steel,1.25*s,-1.64,-.16,.08,.11,.11)
  return b.geo()
}
// Built about the hinge. The footrest sits under the passengers' skis.
export function restraint(){
  const b=new Parts()
  for(const s of [-1,1])b.bar(steel,.032,[1.25*s,0,0],[1.25*s,-.09,.74],.032,5)
  b.bar(steel,.04,[-1.25,-.09,.74],[1.25,-.09,.74],.04,6)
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
const sheave=.9,cableH=6.4,towSpeed=2.4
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
// The queue maze below the bottom wheel, on the far side from the piste:
// three lanes in a zigzag to a pair of wicket gates. `path` runs from the
// gate back to the entry; fences are [x0,d0,x1,d1] lines of posts and tape.
export function dragMaze(c,line){
  const {d1,at}=line,x=at(d1),P=(u,w)=>[x-u,d1+w]
  const path=[P(1.4,2.2),P(1.4,3.6),P(3.6,3.6),P(3.6,4.8),P(1,4.8),P(1,6),P(3.8,6)]
  const fences=[[2.1,2.9,4.3,2.9],[.4,4.2,3,4.2],[1.6,5.4,4.3,5.4],[.4,6.6,4.3,6.6],[.4,2.9,.4,6.6],[4.3,2.9,4.3,5.4]].map(([a,b,e,f])=>[...P(a,b),...P(e,f)])
  return {path,fences,gate:P(1.4,2.9)}
}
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
      return a.y+(e.y-a.y)*(d-a.d)/(e.d-a.d)-.42*Math.sin(PI*(d-a.d)/(e.d-a.d))
    }
    for(const s of [-1,1]){
      const pts=[]
      for(let d=d0;d<=d1+.01;d+=(d1-d0)/(n*6))pts.push(vec(at(d)+s*sheave,this.cableY(d),-d))
      b.line(steel,.025,...pts)
    }
    // Blue fabric lanes and a pair of wicket gates at the head of the queue.
    const maze=dragMaze(c,line)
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
    b.mesh(this.root,mat)
    this.ground=d=>c.heightAt(at(d)+sheave,d)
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
  }
  // Distance up the line of bar i, as update() draws it.
  along(time,i){return (time*2.4+i*2*this.length/this.count)%(2*this.length)}
  // People being towed up: those who left the queue (folk.js) on a taken
  // hanger. Not the one under the player (`me`, a distance up the run) or the one being reached for.
  riders(time,me,out){
    const {d1,at}=this.line,L=this.length,gap=2*L/this.count,two=this.kind==='tbar'
    for(let i=0;i<this.count;i++){
      const s=this.along(time,i)
      if(s<7||s>L-3||this.pull?.i===i)continue
      const k=Math.round((time*2.4-s)/gap)
      if(!taken(k))continue
      const d=d1-s,u=d+towBar.back
      if(Math.abs(u-me)<.4)continue
      // Behind the grip, the bar's pole leaning up to its cord: a T-bar takes two side by side.
      for(let j=0;j<(two?2:1);j++){
        const id=k*2+j,x=at(d)+sheave+(two?(j?.36:-.36):0)
        out.push({pose:'ski',x,d:u,y:this.ground(u),yaw:0,pitch:-Math.atan((this.ground(d-.6)-this.ground(d+.6))/1.2),roll:0,s:1,
          look:[jackets[Math.floor(hash(id,1)*10)],Math.floor(hash(id,2)*10),12+Math.floor(hash(id,3)*4),15]})
      }
    }
    return out
  }
  // `crew`: people ride the taken hangers (riders()). Their bars, and the
  // player's once `pull.hold` comes on (world.js dragFrame), lean from
  // under the seat up to the cord; the others hang straight.
  update(time,crew=true){
    const {d0,d1,at}=this.line,L=this.length,o=this.o??=new T.Object3D(),[rope,box,bar]=this.parts,turn=PI*sheave
    const gap=2*L/this.count,pull=this.pull,top=this.top??=new T.Vector3(),lean=this.lean??=new T.Quaternion()
    for(let i=0;i<this.count;i++){
      const s=(time*2.4+i*2*L/this.count)%(2*L),up=s<L,back=s-L
      // The last of the way down is the half turn round the bottom wheel, so a hanger comes round to the loading side.
      const a=!up&&back>L-turn?(back-L+turn)/sheave:-1
      const d=up?d1-s:a<0?d0+back*L/(L-turn):d1+sheave*Math.sin(a),x=a<0?at(d)+(up?sheave:-sheave):at(d1)-sheave*Math.cos(a),y=this.cableY(Math.min(d,d1))
      // Uphill bars hang at hip height off the spring box, paid out over the first metres; returning ones hang free at their full 2.3 m.
      const drop=up?2.25+(Math.max(2.2,y-(this.ground(d)+.95))-2.25)*smooth(0,3,s):2.25
      // A rider taking hold: the cord pays out behind the grip until the spring takes up (boardview.js).
      const mine=pull?.i===i,lag=mine?pull.lag:0
      o.position.set(x,y,-d);o.rotation.set(0,0,0);o.scale.set(1,1,1);o.updateMatrix();box.setMatrixAt(i,o.matrix)
      o.position.set(x,y-drop,-d-lag);o.quaternion.identity()
      if(mine&&pull.hold>0&&pull.figure){
        // Under the player's seat, eased in as the spring takes up.
        const f=pull.figure
        f.updateWorldMatrix(true,false)
        o.position.lerp(top.set(pull.x||0,towBar.y,towBar.z).applyMatrix4(f.matrixWorld),pull.hold)
        o.quaternion.slerp(f.getWorldQuaternion(lean).multiply(forward),pull.hold)
      }else if(crew&&up&&!mine&&s>=7&&s<=L-3&&taken(Math.round((time*2.4-s)/gap))){
        // Someone on it (riders()): facing up the line, the pole leaning up the hill.
        const u=d+towBar.back
        o.position.set(at(d)+sheave,this.ground(u)+towBar.y,-(u+towBar.z))
        o.quaternion.copy(uphill)
      }
      o.scale.set(1,1,1);o.updateMatrix();bar.setMatrixAt(i,o.matrix)
      // The cord from the spring box to the top of the pole.
      top.set(0,towBar.length,0).applyQuaternion(o.quaternion).add(o.position)
      top.x-=x;top.y-=y;top.z+=d
      const len=top.length()
      o.position.set(x,y,-d);o.quaternion.setFromUnitVectors(hangs,top.divideScalar(len||1));o.scale.set(1,len,1);o.updateMatrix();rope.setMatrixAt(i,o.matrix)
    }
    for(const p of this.parts)p.instanceMatrix.needsUpdate=true
  }
}
// The bar is up through each station and comes down (or goes up) over the
// first and last fifteen metres of the line: 1 up, 0 down.
export function raised({length,total},s){
  const e=Math.min(Math.abs(s-length-arc/2),Math.abs(s-total+arc/2),s+arc/2)
  return 1-smooth(arc/2+6,arc/2+14,e)
}
// People sit down as a chair comes off the bottom wheel and stand up as it
// reaches the top one; chairs come down empty.
export const loaded=({length,total},s)=>s>length+arc*.85&&s<total-arc*.9
// Seven-segment digits for the tower plates: segments a b c d e f g.
const digits=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
function number(b,n,x,y,z,face){
  // Seen from +z the right is +x; from -z it is -x.
  const r=face,seg={a:[0,.12,.12,.035],b:[.06,.06,.035,.12],c:[.06,-.06,.035,.12],d:[0,-.12,.12,.035],e:[-.06,-.06,.035,.12],f:[-.06,.06,.035,.12],g:[0,0,.12,.035]}
  const text=String(n)
  for(const [j,ch] of [...text].entries()){
    const cx=(j-(text.length-1)/2)*.17
    for(const k of digits[+ch])b.block(black,x+r*(cx+seg[k][0]),y+seg[k][1],z,seg[k][2],seg[k][3],.012)
  }
}
// Four safety signs in one small texture: lower the bar, keep tips up, raise the bar, unload here.
function signs(){
  return canvasTexture(512,128,(g,w,h)=>{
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
  })
}
// A tower, a station or the loading area, plus the people seated on the
// chairs and the resort crowd (folk.js).
export class Chairlift{
  constructor(parent,c){
    this.root=group(parent)
    this.course=c
    this.air={}
    const line=dragLine(c)
    this.drag=line&&new DragLift(parent,c,line)
    // The gondola's top section, on the left of the upper run (gondola-view.js).
    this.gondola=new GondolaLift(parent,c)
    this.track=cable(c)
    this.top=this.track.plan.from;this.bottom=this.track.plan.to
    const {nodes,down,up,length,back,total,sample,side}=this.track
    const b=new Parts(),mat=new T.MeshLambertMaterial({vertexColors:true}),N=nodes.length
    // The spans are already finely sampled: one ring of four sides per sample is round enough for a rope.
    for(const [P,s] of [[down.path,side],[up.path,-side]])b.add(new T.TubeGeometry(new T.CatmullRomCurve3(P.map(v=>vec(v.x+s*radius,v.y,v.z))),P.length-1,.038,4),steel)
    for(const base of [length,length+arc+back])b.line(steel,.038,...Array.from({length:13},(_,i)=>sample(base+i*arc/12).point))
    const wheel=new T.CylinderGeometry(.17,.17,.075,8).rotateZ(PI/2)
    for(const [index,p] of nodes.entries()){
      const {x,y,z}=p,floor=c.heightAt(x,-z),station=index===0||index===N-1
      b.block('#8191a2',x,floor,z,1.65,2.45,1.63)
       .bar(steel,.47,[x,floor,z],[x,y-.51,z],.29,10)
       .block(dark,x,y-.57,z,5.95,.36,.55)
       .block(snow,x,y-.35,z,5.98,.085,.58)
       .block(orange,x,floor+1.6,z,1.12,2.1,1.1,.13)
       // Number plates on both faces, a ladder up the side and a railed catwalk along the crossarm.
       .block(dark,x+.44*side,(floor+2.7+y-.6)/2,z,.05,y-.6-floor-2.7,.34)
       .block(steel,x,y+.42,z-.34,5.9,.05,.05).block(steel,x,y+.42,z+.34,5.9,.05,.05)
      for(const f of [-1,1]){
        b.block(plate,x-.2*f,floor+3.2,z+.44*f,.5,.4,.04)
        if(!station)number(b,N-1-index,x-.2*f,floor+3.2,z+.462*f,f)
      }
      for(const s of [-1,1]){
        b.bar(steel,.104,[x,y-2.33,z],[x+s*1.98,y-.6,z])
        b.block(steel,x+s*2.92,y-.08,z-.34,.05,.98,.05).block(steel,x+s*2.92,y-.08,z+.34,.05,.98,.05)
        if(station)continue
        // A train of four sheaves on a rocker under each rope, following the bend of the rope over the tower.
        const P=s===side?down.path:up.path,k=index*16,o=vec(s*radius,0,0)
        const ahead=P[k+1].clone().add(o),behind=P[k-1].clone().add(o),here=P[k].clone().add(o)
        const ride=q=>{const e=q>0?ahead:behind;return here.clone().lerp(e,Math.abs(q)/here.distanceTo(e))}
        const pts=[-1.02,-.34,.34,1.02].map(q=>ride(q).add(vec(0,-.2,0)))
        for(const w of pts)b.add(wheel.clone(),'#22272d',w.x,w.y,w.z)
        const a0=pts[0],a1=pts[3],mid=a0.clone().lerp(a1,.5)
        b.block(steel,mid.x,mid.y-.12,mid.z,.05,.09,a0.distanceTo(a1)+.3,0,-Math.atan2(a1.y-a0.y,a1.z-a0.z))
         .block(zinc,mid.x,(mid.y-.12+y-.39)/2,mid.z,.07,Math.max(.05,y-.39-(mid.y-.12)),.12)
      }
      if(station){
        b.block('#186680',x,y+1.09,z,6.75,1.7,6.3,.46)
         .block(snow,x,y+2.05,z,6.9,.44,6.5,.18)
         // The bullwheel the rope turns on, under the housing.
         .add(new T.CylinderGeometry(radius-.02,radius-.02,.2,20),'#2a2f36',x,y,z)
         .add(new T.CylinderGeometry(.5,.5,.5,12),steel,x,y+.25,z)
        // Dark glazing across both ends of the station.
        for(const e of [-1,1])b.block('#16222e',x,y+1.12,z+e*3.13,5.6,.95,.06)
      }
    }
    wheel.dispose()
    // Loading gates at the head of the queue, and the operator's hut beside it, on the outside.
    const low=nodes.at(-1),G=(u,w)=>c.heightAt(low.x+u,-low.z+w),gx=low.x+side*3.5
    for(const w of [-1.4,0,1.4]){
      const g=G(side*3.5,w)
      b.bar(zinc,.05,[gx,g-.2,low.z-w],[gx,g+1.05,low.z-w],.05,6).block(black,gx,g+1.08,low.z-w,.11,.08,.11)
      if(w)b.block(plate,gx,g+.82,low.z-w*.75,.05,.07,.66)
    }
    // Level floor at the high side of the bank, on a stone plinth down to the low side.
    const hut=operatorHut(c,low),h=new Parts(),base=hut.low-hut.y-.3
    h.block('#8191a2',0,base/2,0,1.95,-base,1.95).block(timber,0,.45,0,1.9,.9,1.9).block('#e9e4d8',0,.95,0,1.92,.12,1.92)
    for(const [u,w] of [[-1,-1],[-1,1],[1,-1],[1,1]])h.block(timber,u*.92,1.5,w*.92,.09,1.05,.09)
    h.block(dark,0,2.05,0,2.3,.14,2.3).block(snow,0,2.25,0,2.35,.34,2.35,.14)
    // Its panel faces the gates; a red stop button the size of a hand.
    h.block('#3b3f46',-.62,1.08,0,.3,.22,.9).block('#d42a22',-.7,1.22,.2,.06,.04,.06)
    // Turned about to face the gates when the lift is on the left.
    b.add(h.geo(),null,hut.x,hut.y,-hut.d,0,side>0?0:PI)
    // Safety signs where riders read them: bar down after loading, tips up
    // on the first tower, bar up before the top and unload at the top wheel.
    const sg=[],face=new T.PlaneGeometry(.8,.8)
    for(const [cell,index,y0] of [[0,N-2,-2.4],[1,N-3,-2.4],[2,1,-2.4],[3,0,-3.1]]){
      const p=nodes[index],g=face.clone(),uv=g.attributes.uv
      for(let i=0;i<uv.count;i++)uv.setX(i,(cell+uv.getX(i))/4)
      g.rotateY(PI).translate(p.x-.3*side,p.y+y0,p.z-.4)
      sg.push(g)
      b.block(steel,p.x-.3*side,p.y+y0,p.z-.37,.84,.84,.04)
    }
    face.dispose()
    b.mesh(this.root,mat)
    this.signs=put(this.root,mergeGeometries(sg,false),new T.MeshLambertMaterial({map:typeof document==='undefined'?null:signs()}))
    for(const g of sg)g.dispose()
    this.signs.castShadow=false
    // Chairs: one instanced frame, bar and set of passengers for the whole line.
    const n=Math.round(total/31)
    this.count=n
    const inst=(g,m,cap=n)=>{const im=new T.InstancedMesh(g,m,cap);im.instanceMatrix.setUsage(T.DynamicDrawUsage);im.frustumCulled=false;im.castShadow=im.receiveShadow=true;im.count=0;this.root.add(im);return im}
    // Frame and passengers are one draw: the folk shader shows the people a
    // chair carries (look.w) and keeps the steel. The bar is its own draw so
    // it can come down; on the lightest level it stays down in the frame.
    this.folk=folkMaterials()
    const seated=g=>{const m=mergeGeometries([frame(),...g],false);m.setAttribute('look',new T.InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage));return m}
    this.people=[false,true].map(f=>batch(this.root,3,f,3*n,palette))
    this.seatMatrix=new T.Matrix4()
    this.seatLook=[0,0,0,15]
    this.full=seated([])
    this.lite=seated([restraint().translate(...hinge)])
    this.frames=inst(this.full,this.folk.mat)
    this.frames.customDepthMaterial=this.folk.depth
    this.bars=inst(restraint(),mat)
    this.riderAt=new Int16Array(n).fill(-1)
    // world.js hides the chair the player rides by its `visible`: that keeps
    // the chair and its bar but takes its passengers off.
    this.seats=Array.from({length:n},(_,i)=>new Seat(this,i))
    this.crowd=new Crowd(parent,c)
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
  setDetail(level){
    this.crowd.setDetail(level)
    this.gondola.setDetail(level)
    this.frames.geometry=level>0?this.full:this.lite
    this.frames.castShadow=this.bars.visible=this.bars.castShadow=level>0
    this.signs.visible=level>0
  }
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
    this.gondola.update(time,d,air)
    // From well above the top station to just past the bottom one.
    this.root.visible=d>this.top-400&&d<this.bottom+39
    if(this.root.visible){
      const {sample,total,length,towers}=this.track
      const c=this.course,n=this.count,o=this.o
      for(let i=0;i<n;i++){
        const seat=this.seats[i],s=(time*speed+i*total/n)%total,ch=this.chairs[i]
        const {point}=sample(s)
        ch.near=seat.shown=Math.abs(point.z+d)<165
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
        ch.mask=0
        if(loaded(this.track,s)&&!closed){
          const lap=Math.floor((time*speed+i*total/n-length-arc*.85)/total),h=hash(i,lap)
          ch.mask=[0,1,2,4,3,6,5,7,7,3,6,2,7,5,1,4][Math.floor(h*16)]
          ch.look[0]=jackets[Math.floor(hash(lap,i)*10)];ch.look[1]=Math.floor(hash(i+lap,7)*10);ch.look[2]=12+Math.floor(h*37)%4;ch.look[3]=ch.mask
        }
      }
    }
    this.draw(this.view)
  }
  // Write the chairs and people in the camera's view into the instance
  // buffers. Runs from the scene's onBeforeRender with this frame's camera,
  // so it also decides what casts a shadow: a chair just out of view casts none.
  draw(cam){
    const seen=cam?this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)):null
    this.crowd.eye=cam?.position
    this.crowd.draw(seen)
    this.gondola.draw(seen)
    if(!this.root.visible)return
    const {frames,bars}=this,look=frames.geometry.attributes.look,ball=this.ball
    let k=0
    for(const m of this.people)m.count=0
    let budget=[3,9,15][this.crowd.level]
    ball.radius=3.6
    for(const [i,ch] of this.chairs.entries()){
      this.riderAt[i]=-1
      if(!ch.near)continue
      ball.center.copy(ch.at)
      if(seen&&!seen.intersectsSphere(ball))continue
      frames.setMatrixAt(k,ch.frame)
      bars.setMatrixAt(k,ch.bar)
      // The chair the player rides keeps its frame and bar but not its passengers.
      look.setXYZW(k,ch.look[0],ch.look[1],ch.look[2],this.seats[i].shown?ch.mask:0)
      if(this.seats[i].shown)for(let j=0;j<3;j++){
        if(!(ch.mask&(1<<j)))continue
        const near=budget>0&&cam&&cam.position.distanceTo(ch.at)<[15,32,48][this.crowd.level]
        if(near)budget--
        const id=i*3+j,l=this.seatLook
        l[0]=(ch.look[0]+j*3)%10;l[1]=(ch.look[1]+id)%10;l[2]=12+(id%4)
        const m=this.seatMatrix.makeTranslation([-.72,.06,.77][j],-2.45,0).premultiply(ch.frame)
        person(this.people[near?1:0],m,l,this.crowd.time*(1.85+.08*j)+id*2.45,0,0,0)
      }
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
  dispose(){this.parent?.userData?.drawHooks?.delete(this.hook);this.full.dispose();this.lite.dispose();disposeTree(this.root);disposeTree(this.crowd.root);if(this.drag)disposeTree(this.drag.root);this.gondola.dispose()}
}
class Seat{
  constructor(lift,i){this.lift=lift;this.i=i;this.shown=false;this.position=new T.Vector3();this.rotation=new T.Euler()}
  get visible(){return this.shown}
  set visible(v){
    if(!v&&this.shown)this.lift.vacate(this.i)
    this.shown=v
  }
}
// The operator's hut stands beside the loading gates, clear of the queue
// lane, the ticket hut and the chairs swinging round the bottom wheel.
export function operatorHut(c,low=cable(c).nodes.at(-1)){
  const x=low.x+liftPlan(c).side*6.4,d=-low.z-4.6,g=[[-1,-1],[-1,1],[1,-1],[1,1]].map(([u,w])=>c.heightAt(x+u,d+w))
  return {x,d,y:Math.max(...g)-.15,low:Math.min(...g)}
}
