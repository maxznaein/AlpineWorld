import {Chairlift} from './chairlift.js'
import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {vec,group,Parts,put,canvasTexture,disposeTree,PI,TAU} from './mesh.js'
import {random,clamp,mix,smooth} from './trails.js'
import {Forest} from './forest.js'
import {rocks} from './alpine.js'
import {cable,dragLine} from './chairlift.js'
import {people,fixed} from './people.js'
import {keepClear} from './folk.js'
import {Signage,poleColor,poleTop} from './signage.js'
const {abs,min,max,cos,sin,round}=Math
const posts='#ff451c',netRed='#e3261c',padYellow='#f4c417',navy='#122336',wood='#6c4232',snow='#edf3ff',slate='#495967',iron='#253647',glass='#283c4e',lamp='#ffcf80'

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
     .block(snow,1.8*s,4.43,0,4.3,.6,6.12,.2,0,0,-s*.41)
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
  // Icicles hang from the snow overhang, longest where the eave drips most.
  const icy=random(round(x*7+z*3))
  for(const s of [-1,1])for(let k=0;k<13;k++){
    const l=.15+.6*icy()**2,u=(k-6)*.44+(icy()-.5)*.2
    house.add(new T.ConeGeometry(.04+.03*icy(),l,4,1,true).rotateX(PI),'#d6e9f6',3.62*s,3.22-l/2,u)
  }
  // Someone's skis and poles stuck upright in the bank by the wall.
  for(const [dx,c] of [[0,'#d8322a'],[.13,'#d8322a'],[.42,iron],[.5,iron]])house.block(c,3.5,.62,-1.7+dx,.05,1.62,c===iron?.025:.085,0,0,0,-.12)
  house.add(new T.ConeGeometry(.6,.4,7,1,true),snow,3.45,.05,-1.4)
  b.add(house.geo().scale(scale,scale,scale),null,x,y,z,0,.29)
}
function boulder(b,x,y,z,r,random,beds,wind){
  // One craggy mesh: jittered lump split by joint planes into flat faces,
  // cold strata, dark lichen on the steep shaded faces, snow where a face
  // looks up and a drift tail in the lee. Same rng calls as before so the
  // shared placement sequence is unchanged.
  const shape=random(),axis=random()*PI,tone=random()
  const h=.53+.48*shape,w=.79+.38*tone,l=1.03+.51*(1-shape)
  const raw=new T.DodecahedronGeometry(r,1)
  raw.deleteAttribute('normal');raw.deleteAttribute('uv')
  const g=mergeVertices(raw,1e-4),p=g.attributes.position
  raw.dispose()
  const hash=(a,b,c)=>{const v=sin(a*127.1+b*311.7+c*74.7+x*.37+z*.71)*43758.5;return v-Math.floor(v)}
  // A bedding plane tilted with the mountain's dip, then steep joints.
  const cuts=[[.18*(hash(1,1,1)-.5),1,.18*(hash(2,2,2)-.5),.62+.22*hash(3,3,3)]]
  for(let k=0;k<4;k++){const a=hash(k,7,1)*TAU,t=.5*hash(k,8,2)-.15;cuts.push([cos(a)*cos(t),sin(t),sin(a)*cos(t),.72+.26*hash(k,9,3)])}
  const v=new T.Vector3()
  for(let i=0;i<p.count;i++){
    const k=1+.24*(hash(Math.round(p.getX(i)*40),Math.round(p.getY(i)*40),Math.round(p.getZ(i)*40))-.5)
    v.set(p.getX(i)*k,p.getY(i)*k,p.getZ(i)*k)
    for(const [nx,ny,nz,o] of cuts){
      const n=Math.hypot(nx,ny,nz),e=(v.x*nx+v.y*ny+v.z*nz)/n-o*r
      if(e>0)v.set(v.x-nx/n*e,v.y-ny/n*e,v.z-nz/n*e)
    }
    p.setXYZ(i,v.x,v.y,v.z)
  }
  g.scale(w,h,l).rotateX(.19*(shape-.5)).rotateY(axis)
  // Hard facets: broken rock, not a pebble.
  const f=g.toNonIndexed();g.dispose()
  f.computeVertexNormals()
  const q=f.attributes.position,n=f.attributes.normal,col=new Float32Array(q.count*3),rock=new T.Color(tone<.32?'#6c737d':tone<.67?'#5a616b':'#4a5058').lerp(new T.Color(beds[tone<.5?1:0]),.5),white=new T.Color(snow),lichen=new T.Color('#2c312c'),c=new T.Color()
  for(let v=0;v<q.count;v++){
    const fy=q.getY(v)/(r*h),band=.84+.3*hash(Math.round(fy*5+q.getX(v)*.06),1,2),ny=n.getY(v)
    // Lichen and wet streaks darken the steep faces turned away from the sun.
    const dark=Math.max(0,.45-Math.abs(ny))*(.5+.5*n.getZ(v))
    const cover=clamp((ny-.34-.2*hash(v/3|0,3,4)+.2*fy)/.16)
    c.copy(rock).multiplyScalar(band).lerp(lichen,min(.6,dark*1.4)).lerp(white,cover)
    c.toArray(col,v*3)
  }
  f.setAttribute('color',new T.BufferAttribute(col,3))
  b.add(f,null,x,y,z)
  // Drifted snow trails downwind of the bigger rocks and banks against them.
  if(r>1.1){
    const tail=new T.SphereGeometry(1,7,4,0,TAU,0,PI/2).scale(r*.62*w,r*.34*h,r*1.1).rotateY(Math.atan2(wind.dx,wind.dz))
    b.add(tail,snow,x+wind.dx*r*.7,y+.24,z+wind.dz*r*.7)
  }
  if(tone>.54){
    const chip=new T.IcosahedronGeometry(.5*r)
    chip.scale(1,.86,1.32).rotateY(axis+.75)
    b.add(chip,new T.Color('#44505b').lerp(new T.Color(beds[0]),.5),x-.52*r,y+.07*r,z+.87*r)
  }
}
// B-net: red poles carrying a tall red net that sags from pole to pole,
// with a yellow crash pad where a faller would meet the first and last pole.
export function netRun(b,net,run){
  run.forEach((p,i)=>{
    b.block(netRed,p.x,p.y+.95,p.z,.07,2.1,.07,0,0,0,.06*sin(p.x*3.1+p.z*1.7))
    const q=run[i+1]
    if(!i||!q){
      const o=q||run[i-1]
      b.block(padYellow,p.x,p.y+.7,p.z,.34,1.3,.62,0,0,Math.atan2(o.x-p.x,o.z-p.z))
    }
    if(!q)return
    const u=Math.hypot(q.x-p.x,q.z-p.z)/.42,v=net.u,i0=net.pos.length/3,mx=(p.x+q.x)/2,my=(p.y+q.y)/2,mz=(p.z+q.z)/2
    net.pos.push(p.x,p.y+.1,p.z,mx,my+.1,mz,q.x,q.y+.1,q.z,q.x,q.y+1.86,q.z,mx,my+1.7,mz,p.x,p.y+1.86,p.z)
    net.uv.push(v,0,v+u/2,0,v+u,0,v+u,1,v+u/2,.91,v,1)
    net.idx.push(i0,i0+1,i0+4,i0,i0+4,i0+5,i0+1,i0+2,i0+3,i0+1,i0+3,i0+4)
    net.u=v+u
  })
}
function fencing(b,net,c,d0,rng){
  const lit=c.m.weather===5
  for(let i=0;i<5;i++){
    const d=d0+18*i+4
    if(d<8||d>c.length-15)continue
    // Edge poles in the run's colour (signage.js). Looking downhill the
    // right-hand pole has an orange top, the left-hand one does not, so a
    // rider in flat light knows which edge is which. Each stands in a
    // little cone of snow kicked up against it.
    for(const s of [-1,1]){
      const x=c.center(d)+s*(c.half(d)-.38),z=-d,y=c.heightAt(x,d),t=-.05*s
      b.block(poleColor(c),x,y+.78,z,.09,1.96,.09,0,0,0,t)
       .block(snow,x-.045*s,y+1.2,z,.093,.13,.093,0,0,0,t)
       .add(new T.ConeGeometry(.21,.17,6,1,true),snow,x,y+.02,z)
      if(s>0)b.block(poleTop(c),x-.083,y+1.63,z,.096,.3,.096,0,0,0,t)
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
    const run=[]
    for(let i=0;i<11;i++){
      const d=d0+3.3*i,x=c.center(d)+s*(c.half(d)+.68)
      run.push({x,y:c.heightAt(x,d),z:-d})
    }
    netRun(b,net,run)
    snowBank(b,run)
  }
}
// Red safety netting on the outside of the sharpest bends (top tenth), where a fall runs off the piste.
export function bendEdges(c,d0,d1){
  const runs=[]
  for(const s of [-1,1]){
    let run=null
    for(let d=Math.max(d0,10);d<Math.min(d1,c.length-15);d+=3){
      const x=c.center(d)+s*(c.half(d)+.9),bend=c.center(d+8)-2*c.center(d)+c.center(d-8)
      if(-s*bend>.52){(run??=(runs.push([]),runs.at(-1))).push({x,d,y:c.heightAt(x,d)})}else run=null
    }
  }
  return runs.filter(r=>r.length>1)
}
function dropFence(b,net,c,d0){
  for(const run of bendEdges(c,d0,d0+90)){
    const pts=run.map(p=>({x:p.x,y:p.y,z:-p.d}))
    netRun(b,net,pts)
    // Where a fall would carry into the net, long yellow mattresses line its
    // piste side, as on any race slope.
    const s=Math.sign(run[0].x-c.center(run[0].d))
    for(let i=0;i+1<pts.length;i++){
      const p=pts[i],q=pts[i+1],dx=q.x-p.x,dz=q.z-p.z,l=Math.hypot(dx,dz)
      b.block(padYellow,(p.x+q.x)/2-s*.22,(p.y+q.y)/2+.42,(p.z+q.z)/2,l-.12,.86,.24,0,0,Math.atan2(-dz,dx),Math.atan2(q.y-p.y,l))
    }
    snowBank(b,pts,.42)
  }
}
// A low ridge of snow along the foot of a fence, drifted and pushed up by
// the groomer: two sloped faces per span.
export function snowBank(b,run,w=.34){
  const pos=[]
  for(let i=0;i+1<run.length;i++){
    const p=run[i],q=run[i+1],l=Math.hypot(q.x-p.x,q.z-p.z)||1,nx=-(q.z-p.z)/l*w,nz=(q.x-p.x)/l*w
    const h=k=>.13+.09*sin(k*2.3+p.x),ridge=(o,k)=>[o.x,o.y+h(k),o.z],foot=(o,sg)=>[o.x+sg*nx,o.y-.06,o.z+sg*nz]
    for(const sg of [-1,1]){
      const a=foot(p,sg),b2=foot(q,sg),cc=ridge(q,i+1),d=ridge(p,i)
      pos.push(...(sg>0?[...a,...cc,...b2,...a,...d,...cc]:[...a,...b2,...cc,...a,...cc,...d]))
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  b.add(g,snow)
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
// Each resort dresses its guests differently; helmets and pants stay muted.
const outfits=[['#d8322a','#1f5fbf','#f2f2f2','#f0b323','#2d2d2d'],['#2a7d6f','#e86f2c','#3a3f8f','#c9c2b0','#9c2638'],
  ['#5b8f2a','#f4d03f','#2b2b2b','#4a7fb5','#e45b9a'],['#ff4f6d','#33c1d6','#7d4dc2','#ffe14d','#1e1e1e'],
  ['#1b3b6f','#c8a165','#8c1c13','#e9e4d8','#4f6d7a'],['#ff7a00','#00a19a','#e8e8e8','#b51f5a','#3155c4']]
const pants=['#1c2230','#2f3a2c','#3b3f46','#121212','#4b3a2a'],helmets=['#f4f4f4','#1d1d1d','#c0c6cc','#2c4f7c']
// Static resort life kept clear of the piste: a lift queue with an attendant at
// the loading terminal, one at the top terminal, and spectators past the finish.
export function crowdSpots(c){
  const rng=random(c.seed*7+3),{nodes}=cable(c),spots=[]
  const low=nodes.at(-1),top=nodes[0]
  for(let i=0;i<7;i++){
    const kind=['queue','queue','board','queue','carry','queue','board'][(i+Math.floor(rng()*3))%7]
    spots.push({kind,x:low.x+4.8+i*1.15+rng()*.25,d:-low.z+(rng()-.5)*.7+(i%2)*.45,ry:-PI/2+(rng()-.5)*.5})
  }
  spots.push({kind:'attendant',x:low.x+4.2,d:-low.z+2.6,ry:-PI*.8})
  spots.push({kind:'attendant',x:top.x+4.4,d:-top.z-2.4,ry:-PI*.3})
  for(let i=0;i<5;i++){
    const s=i%2?1:-1,d=c.length+5+i*2.2+rng()
    spots.push({kind:['queue','carry','board'][i%3],x:c.center(d)+s*(c.half(d)+3+rng()*2),d,ry:s*PI/2+(rng()-.5)*.8})
  }
  // A groomer parked beside the loading terminal and snow cannons along the lower piste edge.
  const gd=-low.z-9,gs=low.x>c.center(gd)?-1:1
  spots.push({kind:'groomer',x:c.center(gd)+gs*(c.half(gd)+5.5),d:gd,ry:gs*PI/2+.35})
  for(let d=120;d<c.length-20;d+=70+rng()*30){
    const s=Math.round(d/10)%2?1:-1,x=c.center(d)+s*(c.half(d)+3.2)
    if(nodes.some(n=>Math.hypot(x-n.x,d+n.z)<8))continue
    spots.push({kind:'cannon',x,d,ry:-s*PI/2+(rng()-.5)*.6})
  }
  // Ski school past the finish: an instructor in school red facing five small pupils.
  const kd=c.length+16,ks=-1,kx=c.center(kd)+ks*(c.half(kd)+7)
  spots.push({kind:'queue',x:kx,d:kd,ry:ks*PI/2,jacket:'#d42a22'})
  for(let i=0;i<5;i++){
    const a=(i-2)*.42
    spots.push({kind:['carry','queue','board','queue','carry'][i],x:kx-ks*2.6*Math.cos(a),d:kd+2.6*Math.sin(a),ry:-ks*PI/2-a,s:.62,jacket:['#f0b323','#33c1d6','#ff7a00'][i%3]})
  }
  // Ticket hut at the end of the lift queue, and a bench facing the finish.
  const hut={x:low.x+3.2,d:-low.z-5.5,ry:-PI/2}
  const bd=c.length+10.5,bench={x:c.center(bd)+c.half(bd)+8.5,d:bd,ry:-PI/2}
  // Trail board at the start, on the side away from the lift line.
  const sd=19,ss=low.x>c.center(sd)?-1:1
  const sign={x:c.center(sd)+ss*(c.half(sd)+2.6),d:sd,ry:-ss*.55}
  return {spots,sign,hut,bench,palette:outfits[Math.floor(rng()*outfits.length)]}
}
// Run colours follow the European grading: blue, red, black, then the
// orange of an itinerary and the green of the road home.
const grades=[['#1f5fd1','EASY'],['#d42a22','INTERMEDIATE'],['#16181c','EXPERT'],['#d9820a','ITINERARY'],['#1e8f4d','HOME RUN']]
function trailSign(at,parent,c){
  const {sign:{x,d,ry}}=crowdSpots(c),y=c.heightAt(x,d),[col,label]=grades[c.route]||grades[2],b=at(d)
  // Turned toward the piste so riders read it on approach.
  const ax=Math.cos(ry),az=-Math.sin(ry)
  for(const s of [-1,1])b.bar(iron,.05,[x+s*.82*ax,y-.3,-d+s*.82*az],[x+s*.82*ax,y+2.35,-d+s*.82*az])
  b.block(navy,x-.04*Math.sin(ry),y+1.78,-d-.04*Math.cos(ry),1.92,1.08,.06,0,0,ry)
  const map=canvasTexture(512,256,(ctx,w,h)=>{
    ctx.fillStyle='#0d2c4f';ctx.fillRect(0,0,w,h)
    ctx.strokeStyle='#f4f7fb';ctx.lineWidth=10;ctx.strokeRect(12,12,w-24,h-24)
    ctx.fillStyle=col;ctx.beginPath();ctx.arc(92,h/2,52,0,TAU);ctx.fill()
    ctx.strokeStyle='#f4f7fb';ctx.lineWidth=6;ctx.stroke()
    ctx.fillStyle='#f4f7fb';ctx.font='bold 54px sans-serif';ctx.textAlign='center'
    ctx.fillText(String(c.route+1),92,h/2+19)
    ctx.textAlign='left';ctx.font='bold 52px sans-serif'
    ctx.fillText(c.name.toUpperCase().slice(0,12),168,h/2-8,320)
    ctx.font='600 30px sans-serif';ctx.fillStyle='#bcd2ea'
    ctx.fillText(`${c.m.name} · ${label}`,168,h/2+42,320)
  })
  const face=put(parent,new T.PlaneGeometry(1.8,.96),new T.MeshLambertMaterial({map}),x+.002*Math.sin(ry),y+1.78,-d+.002*Math.cos(ry))
  face.rotation.y=ry
  return face
}
// `at(d)` is the batch of the stretch of run at d, so figures are drawn and
// shadowed only with the stretch they stand in, not from the far end.
function crowd(at,c){
  const {spots,hut,bench,palette}=crowdSpots(c),rng=random(c.seed*11+5)
  for(const {kind,x,d,ry,s=1,jacket} of spots){
    // After dark the lifts are shut: the groomer and the cannons stay, the people go home.
    if(c.m.dark&&kind!=='groomer'&&kind!=='cannon')continue
    const {p,c:slot,i:index}=people[kind],pos=new Float32Array(p.length),col=new Float32Array(p.length)
    for(let i=0;i<p.length;i++)pos[i]=p[i]*s/1000
    const tint=[palette[Math.floor(rng()*5)],pants[Math.floor(rng()*5)],helmets[Math.floor(rng()*4)],...fixed.slice(3)].map(h=>new T.Color(h))
    if(jacket)tint[0].set(jacket)
    tint[10]=new T.Color([palette[Math.floor(rng()*5)],'#f2f4f6','#1d2026'][Math.floor(rng()*3)])
    for(let v=0;v<slot.length;v++)tint[slot[v]].toArray(col,v*3)
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(pos,3))
    g.setAttribute('color',new T.BufferAttribute(col,3))
    g.setIndex(Array.from(index))
    // Weld each body part so jackets and helmets shade round, not faceted.
    const smooth=mergeVertices(g,1e-4)
    g.dispose()
    smooth.computeVertexNormals()
    at(d).add(smooth,null,x,c.heightAt(x,d),-d,0,ry)
  }
  // Built at the origin, then dropped in place facing +z (local front).
  const h=new Parts()
  // A stone plinth keeps the hut grounded on steep banks.
  h.block(slate,0,-1.,0,2.5,2.2,2).block(wood,0,1.2,0,2.4,2.4,1.9).block(slate,0,2.55,0,2.9,.3,2.4).block(snow,0,2.93,0,3,.5,2.5,.2)
   .block(glass,0,1.55,.96,1.5,.8,.04).block(wood,0,1.05,1.12,1.7,.08,.36).block('#f2c21b',0,2.15,.98,1.6,.34,.05)
   .block('#d42a22',0,1.98,1.22,2.2,.06,.55,0,-.35)
  at(hut.d).add(h.geo(),null,hut.x,Math.min(...[[-1.3,-1],[-1.3,1],[1.3,-1],[1.3,1]].map(([u,v])=>c.heightAt(hut.x+u,hut.d+v))),-hut.d,0,hut.ry)
  // Blue fabric lane dividers funnel the lift queue, as at any busy base station.
  const low=cable(c).nodes.at(-1),blue='#1763d6'
  for(const side of [-1,1])for(let k=0;k<4;k++){
    const x=low.x+4.4+k*2.3,d=-low.z+.2+side*1.5,y=c.heightAt(x,d),y1=c.heightAt(x+1.5,d)
    at(d).block(blue,x,y+.5,-d,.05,1.2,.05).block(blue,x+1.5,y1+.5,-d,.05,1.2,.05)
     .block(blue,x+.75,(y+y1)/2+.72,-d,1.5,.5,.03,0,0,0,Math.atan((y1-y)/1.5))
  }
  const e=new Parts()
  for(const x of [-.8,.8])e.block(iron,x,.22,0,.07,.44,.42).block(iron,x,.62,-.2,.07,.5,.06)
  e.block(wood,0,.46,0,2,.06,.42).block(wood,0,.7,-.22,2,.18,.05).block(snow,0,.5,0,2,.03,.4)
  at(bench.d).add(e.geo(),null,bench.x,c.heightAt(bench.x,bench.d),-bench.d,0,bench.ry)
}
// Packed, footprinted snow where people stand (ski school, bench): terrain-hugging decals sharing one texture.
function trampled(parent,c){
  // shortcut: flat finish-area patches only; on steep banks (lift queue, hut) a decal cannot follow the drawn terrain, needs a snow-shader mask.
  const {bench}=crowdSpots(c)
  const kd=c.length+16,kx=c.center(kd)-(c.half(kd)+7)
  const patches=[[kx+1.4,kd,4.2,4.6],[bench.x-1.9,bench.d,2.4,2.4]]
  const pos=[],uv=[],idx=[],n=8
  for(const [x0,d0,sx,sd] of patches){
    const base=pos.length/3
    for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){
      const x=x0+(i/n-.5)*sx,d=d0+(j/n-.5)*sd
      // The drawn terrain is linear between samples, so in hollows it sits above heightAt: take the local high.
      let y=-Infinity
      for(const [u,v] of [[0,0],[-2,0],[2,0],[0,-2],[0,2]])y=Math.max(y,c.heightAt(x+u,d+v))
      pos.push(x,y+.06,-d);uv.push(i/n,j/n)
      if(i<n&&j<n){const a=base+i*(n+1)+j;idx.push(a,a+n+1,a+1,a+1,a+n+1,a+n+2)}
    }
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  const map=canvasTexture(128,128,(ctx,w,h)=>{
    const r=random(17)
    const fade=ctx.createRadialGradient(w/2,h/2,8,w/2,h/2,w/2)
    fade.addColorStop(0,'rgba(168,180,198,.75)');fade.addColorStop(.65,'rgba(178,190,208,.45)');fade.addColorStop(1,'rgba(190,200,218,0)')
    ctx.fillStyle=fade;ctx.fillRect(0,0,w,h)
    // Boot and ski-tail prints, dense in the middle, sparse at the edge.
    for(let k=0;k<70;k++){
      const a=r()*TAU,q=Math.sqrt(r())*w*.42,x=w/2+Math.cos(a)*q,y=h/2+Math.sin(a)*q
      ctx.fillStyle=`rgba(132,146,170,${.22+.28*r()})`
      ctx.beginPath();ctx.ellipse(x,y,2.2,4.4,r()*PI,0,TAU);ctx.fill()
    }
  })
  const m=put(parent,g,new T.MeshLambertMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}))
  m.receiveShadow=true
  return m
}
// Moves a footprint of radius f at (x,d) outward, to side s, until it is
// clear of the boxes and people in `keep` (folk.js keepClear).
export function outward(keep,x,d,f,s){
  for(let moved=true;moved;){
    moved=false
    for(const [x0,x1,d0,d1] of keep.boxes)if(x>x0-f&&x<x1+f&&d>d0-f&&d<d1+f){x=s>0?x1+f:x0-f;moved=true}
    for(const p of keep.spots){const w=(f+.5)**2-(d-p.d)**2;if(w>0&&abs(x-p.x)<Math.sqrt(w)-1e-9){x=p.x+s*Math.sqrt(w);moved=true}}
  }
  return x
}
export class Scenery{
  constructor(parent,c,assets){
    this.root=group(parent)
    this.sections=[]
    const rng=random(c.seed),keep=keepClear(c)
    this.forest=new Forest(this.root,c,assets,keep)
    const mat=new T.MeshLambertMaterial({vertexColors:true})
    const net={pos:[],uv:[],idx:[],u:0},drag=dragLine(c),beds=rocks[c.m.id]||rocks.vento,batch=[]
    this.rocks=[]
    for(let d=-28;d<c.length+230;d+=90){
      const g=group(this.root)
      const b=new Parts(),n0=net.idx.length
      batch.push(b)
      fencing(b,net,c,d,rng)
      dropFence(b,net,c,d)
      for(let i=0;i<12;i++){
        const u=d+rng()*90,s=(i%2?1:-1),out=rng()
        if(u<5)continue
        // A boulder's whole footprint (up to 1.8 radii) keeps off the piste.
        const r=.67+rng()*2.4
        let x=c.center(u)+s*(c.half(u)+1.2+1.8*r+out*16)
        // Clear of the drag lift, the bottom station and the people at the piste side: further out.
        for(let x0=NaN;x0!==x;){
          x0=x
          if(drag&&u>drag.d0-5&&u<drag.d1+5&&Math.abs(x-drag.at(u))<5+1.8*r)x=drag.at(u)-6-1.8*r
          x=outward(keep,x,u,1.8*r+.4,s)
        }
        this.rocks.push({x,d:u,r})
        boulder(b,x,c.heightAt(x,u)-.39-.12*r,-u,r,rng,beds,c.wind)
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
      this.sections.push({g,d,n0,n1:net.idx.length})
    }
    const folk=group(this.root),at=d=>batch[clamp(Math.floor((d+28)/90),0,batch.length-1)]
    crowd(at,c)
    trampled(folk,c)
    this.sign=trailSign(at,folk,c)
    this.signs=new Signage(this.root,c)
    this.sections.forEach((q,i)=>{if(batch[i].parts.length)batch[i].mesh(q.g,mat)})
    this.folk=folk
    if(net.idx.length){
      const g=new T.BufferGeometry()
      g.setIndex(net.idx)
      g.setAttribute('position',new T.Float32BufferAttribute(net.pos,3))
      g.setAttribute('uv',new T.Float32BufferAttribute(net.uv,2))
      g.computeVertexNormals()
      // Up close the mesh is open; from far off the cords merge into a red veil, as netting does.
      const map=canvasTexture(64,64,(ctx,w,h)=>{
        ctx.fillStyle='rgba(227,38,28,.46)';ctx.fillRect(0,0,w,h)
        ctx.strokeStyle=netRed;ctx.lineWidth=4.5
        for(let k=0;k<=w;k+=16){ctx.beginPath();ctx.moveTo(k,0);ctx.lineTo(k,h);ctx.moveTo(0,k);ctx.lineTo(w,k);ctx.stroke()}
      })
      map.wrapS=map.wrapT=T.RepeatWrapping
      map.repeat.set(1,4.4)
      const mesh=put(this.root,g,new T.MeshLambertMaterial({map,transparent:true,alphaTest:.08,depthWrite:false,side:T.DoubleSide}))
      mesh.castShadow=false
      mesh.renderOrder=2
      this.net=g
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
    // The netting is one mesh for the whole run; only the stretch whose poles and snow are drawn is shown.
    let n0=Infinity,n1=0
    for(const q of this.sections)if(q.g.visible=q.d<d+245&&q.d+90>d-18){n0=Math.min(n0,q.n0);n1=Math.max(n1,q.n1)}
    if(this.net)this.net.setDrawRange(Math.min(n0,n1),Math.max(0,n1-n0))
    for(const {g,gate} of this.flags)g.visible=flags&&gate.d>d-12&&gate.d<d+186
    this.finish.visible=d>this.length-208
  }
  dispose(){disposeTree(this.root)}
}
export function gondola(){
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
  update(t,d,air=t,scene=null){
    this.chairs.update(t,d,air,scene)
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
