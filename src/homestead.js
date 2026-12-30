import * as T from 'three'
import {Parts,PI} from './mesh.js'
import {random,clamp,smooth} from './trails.js'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {contact} from './solids.js'
import {snowRow,seams,chunkRows,chunkSeams} from './alpine.js'
import {groomerForm,cannonForm} from './parked-machines.js'
import {quilting} from './quilting.js'
import {GROOMER} from './groomer-mesh.js'
import {CHALETS} from './chalet-mesh.js'
import {villageModels} from './village.js'
import {sleeveShader,sleeveCase} from './lift-pad-finish.js'
// Huts as they look from a few metres off, on High and Ultra only and only
// near the skier (scenery.js showFractures). Each stands exactly where and as
// wide as the plain hut it replaces: colliders come from the plan, not from here.
const {abs,min,max,sin,cos,hypot,round,floor}=Math
export const WOOD=1,STONE=2,SNOW=3,GLASS=4,METAL=5,ICE=6,PATH=7,CHART=8,DRIFT=9
// And of the lifts (winter-buildings.js): clad sheet, poured concrete, matting, louvres,
// worn paint, a lit lamp, a staff room behind glass, milky roof panes, snow trodden to slush.
export const PANEL=10,CONCRETE=11,RUBBER=12,GRILLE=13,PAINT=14,LAMP=15,OFFICE=16,MILKY=17,SLUSH=18
// Steel out in the wind, white with rime on the side it blows from; a chair's quilted cover.
export const RIMED=19,VINYL=20
// A machine's tinted glass, swept by its wipers, and its sprayed bodywork.
export const CAB=21,COAT=22
// The quilted mattress round a tower's foot.
export const PAD=23
// And the tape round a queue.
export const TAPE=24
const flats=new Set([GLASS,CHART,OFFICE,MILKY,CAB])
const white='#eeeeea',dark='#253647',ice='#d6e9f6'
// Parts that remember what they are made of. `craftAt` is a point in the
// piece's own metres (along the grain first), `craft` its finish, a number of
// its own, and whether the face is an end of the piece (for glass: half width).
export class Crafted extends Parts{
  made=0
  constructor(table=null,panel=WOOD){super();this.table=table;this.panel=panel}
  as(finish,...block){this.made=finish;this.block(...block);this.made=0;return this}
  add(g,color,...at){
    let own=g.attributes.craft,spot=g.attributes.craftAt
    if(!own){
      const p=g.attributes.position,n=g.attributes.normal,count=p.count
      g.computeBoundingBox()
      const {min:a,max:b}=g.boundingBox,size=[b.x-a.x,b.y-a.y,b.z-a.z],mid=[(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2]
      const long=size.indexOf(max(...size)),flat=g.type==='PlaneGeometry'
      const cross=max(size[(long+1)%3],size[(long+2)%3])
      const finish=this.made||(color!==null?this.table?.[color]:flat?GLASS:g.type==='BoxGeometry'?this.panel:SNOW)||0
      const seed=(this.parts.length*.6180339+size[0]*3.7+(at[0]||0)*1.31+(at[1]||0)*2.17+40)%1
      own=new T.BufferAttribute(new Float32Array(count*3),3);spot=new T.BufferAttribute(new Float32Array(count*3),3)
      for(let i=0;i<count;i++){
        const q=[p.getX(i)-mid[0],p.getY(i)-mid[1],p.getZ(i)-mid[2]],m=n?[abs(n.getX(i)),abs(n.getY(i)),abs(n.getZ(i))]:[0,1,0]
        if(flats.has(finish))spot.setXYZ(i,q[0],q[1],q[2])
        else if(finish===STONE||finish>=PANEL)spot.setXYZ(i,m[0]>.7?p.getZ(i)+7:p.getX(i),m[1]>.7?p.getZ(i):p.getY(i)+20,0)
        // The end of something as wide as a wall is no log's end: its grain runs along it.
        else if(m[long]>.7&&cross>=.4){const u=(long+1)%3,v=(long+2)%3,w=size[u]>size[v];spot.setXYZ(i,q[w?u:v],q[w?v:u],0)}
        else spot.setXYZ(i,q[long],q[(long+1)%3],q[(long+2)%3])
        own.setXYZ(i,finish,seed,flats.has(finish)?size[0]/2:finish>=PANEL?size[1]/2:m[long]>.7&&cross<.4?1:0)
      }
    }
    super.add(g,color,...at)
    g.setAttribute('craft',own);g.setAttribute('craftAt',spot)
    return this
  }
}
// A mattress laced round something `r` thick, from v0 to v1: stuffed, and dented where it has been hit.
export function padding(b,r,v0,v1,seed,color='#e2551f',sides=14,square=0,x=0,z=0){
  const h=v1-v0,rows=5,g=new T.CylinderGeometry(r,r,h,sides,rows,true),p=g.attributes.position,uv=g.attributes.uv,own=new Float32Array(p.count*3),spot=new Float32Array(p.count*3)
  for(let i=0;i<p.count;i++){
    const a=uv.getX(i)*2*PI,v=uv.getY(i),box=1+square*(min(1.28,1/max(abs(cos(a)),abs(sin(a))))-1)
    const k=box*(1+.07*Math.pow(sin(PI*v),.6)-.05*max(0,sin(a*2+seed*9)*sin(v*7+seed*5)))
    p.setX(i,p.getX(i)*k);p.setZ(i,p.getZ(i)*k);p.setY(i,p.getY(i)-(v>.99?(.05-.035*square)*sin(a*3+seed*7):0))
    own.set([PAD,seed%1,h],i*3);spot.set([uv.getX(i)*2*PI*r,v*h,0],i*3)
  }
  g.computeVertexNormals()
  g.setAttribute('craft',new T.BufferAttribute(own,3));g.setAttribute('craftAt',new T.BufferAttribute(spot,3))
  b.add(g,color,x,(v0+v1)/2,z)
}
// People among built things: their own colours, no finish.
export function unfinished(g){
  for(const k of ['craft','craftAt'])g.setAttribute(k,new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3))
  return g
}
// A roof's snow: one thick sheet over the ridge, sagging between the rafters,
// with a rounded lip that hangs over each eave. `half` is the eave's distance
// from the ridge, `fall` the slope.
export function roofSnow(b,half,ridge,fall,long,thick,rng,colour=white){
  const N=9,M=14,pos=[],idx=[],rows=[]
  // Across, from under one lip, over the ridge, to under the other.
  for(let i=0;i<=N;i++){const t=i/N;rows.push([half*(1-t),t<.12?.72+2.3*t:1])}
  const line=[[half-.16,-.02],[half-.02,.08],[half+.03,.36],...rows.map(([u,k])=>[u,k])],all=[...line.map(([u,k])=>[u,k]),...line.slice(0,-1).reverse().map(([u,k])=>[-u,k])]
  const p1=rng()*9,p2=rng()*9
  for(let j=0;j<=M;j++){
    const w=j/M*2-1,end=min(1,(1-abs(w))*5.5),round=Math.sqrt(1-(1-end)**2),z=long/2*w
    for(const [u,k] of all){
      const wave=.10*sin(z*1.7+p1+abs(u)*.8)+.07*sin(z*3.9+p2+u*1.3)-.07*(1-abs(sin(z*2.1+.4)))*(abs(u)/half),lip=k<1?.05*sin(z*2.9+p2)+.03*sin(z*7.1+p1):0
      const ground=ridge-abs(u)*fall,crown=u===0?-.05:0
      pos.push(u+Math.sign(u)*lip,ground+thick*k*(.18+.82*round)*(1+wave)+crown,z*(1-.012*(1-k)))
    }
  }
  const W=all.length
  for(let j=0;j<M;j++)for(let i=0;i<W-1;i++){const a=j*W+i,c=a+W;idx.push(a,a+1,c,a+1,c+1,c)}
  // Blunt ends, down to the boards and no further: the gable stays open.
  for(const j of [0,M]){
    const n=pos.length/3
    for(let i=0;i<W;i++)pos.push(pos[3*(j*W+i)],min(pos[3*(j*W+i)+1],ridge-abs(all[i][0])*fall-.03),long/2*(j?.985:-.985))
    for(let i=0;i<W-1;i++){const t=j*W+i,u=n+i;idx.push(...(j?[u,t,t+1,u,t+1,u+1]:[u,t+1,t,u,u+1,t+1]))}
  }
  const g=new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.computeVertexNormals()
  b.made=SNOW;b.add(g,colour);b.made=0
}
// Snow lying on something narrow: a loaf of 32 triangles, not a rounded box of 300.
export function heap(b,x,y,z,w,h,d,rx=0,rz=0){
  const raw=new T.BoxGeometry(w,h,d,2,1,2);raw.deleteAttribute('uv');raw.deleteAttribute('normal')
  const g=mergeVertices(raw,1e-4),p=g.attributes.position
  raw.dispose()
  for(let i=0;i<p.count;i++)if(p.getY(i)>0){
    const u=abs(p.getX(i))>.01,v=abs(p.getZ(i))>.01
    p.setXYZ(i,p.getX(i)-Math.sign(p.getX(i))*min(w*.2,h*.45),p.getY(i)-h*(.22*u+.3*v),p.getZ(i)*.72)
  }
  g.computeVertexNormals()
  b.made=SNOW;b.add(g,white,x,y,z,rx,0,rz);b.made=0
}
// In families: a few long ones where the drip is, small ones between.
export function icicles(b,x,y,z0,z1,rng,most=.75){
  b.made=ICE
  for(let z=z0;z<z1;z+=.07+.2*rng()){
    const l=min(most,.07+.62*rng()**2.6*(.6+.8*abs(sin(z*1.9+x)))),r=.012+.028*l
    b.add(new T.ConeGeometry(r,l,5,1,true).rotateX(PI),ice,x+(rng()-.5)*.05,y-l/2,z)
  }
  b.made=0
}
export function pane(b,x,y,z,w,h,yaw=0,finish=GLASS){b.made=finish;b.add(new T.PlaneGeometry(w,h),'#ffffff',x,y,z,0,yaw);b.made=0}
// A window set back in its frame, with bars, a sill, snow on it and shutters.
function windowOn(b,x,y,z,w,h,yaw,trim,shutter,rng){
  const o=new Crafted(),t=.085
  pane(o,0,0,.012,w-.06,h-.06)
  for(const s of [-1,1])o.as(WOOD,trim,s*(w/2),0,.07,t,h+t,.15).as(WOOD,trim,0,s*(h/2),.07,w+t,t,.15)
  o.as(WOOD,trim,0,0,.045,.04,h,.05).as(WOOD,trim,0,h*.12,.045,w,.035,.05)
  o.as(WOOD,trim,0,-h/2-.06,.12,w+.26,.055,.25)
  heap(o,(rng()-.5)*.1,-h/2+.005,.14,w*(.72+.25*rng()),.1,.19)
  if(shutter)for(const s of [-1,1]){
    const X=s*(w/2+.045+w*.22)
    for(let k=0;k<3;k++)o.as(WOOD,shutter,X+(k-1)*w*.137,0,.045,w*.13,h+.04,.035)
    for(const v of [-.3,.3])o.as(WOOD,shutter,X,v*h,.072,w*.4,.07,.025)
  }
  b.add(o.geo(),null,x,y,z,0,yaw)
}
export function lantern(b,x,y,z){
  b.as(METAL,dark,x,y+.17,z,.16,.03,.16).as(METAL,dark,x,y-.12,z,.13,.025,.13).as(METAL,dark,x,y+.2,z-.07,.03,.03,.16)
  for(const [u,v,r] of [[0,.055,0],[.055,0,PI/2],[-.055,0,-PI/2]]){b.made=GLASS;b.add(new T.PlaneGeometry(.1,.26),'#ffffff',x+u,y+.02,z+v,0,r);b.made=0}
}
// A pair of skis stood on their tails against something, tips in the air.
export function skis(b,x,y,z,colour,lean=.12,yaw=0,l=1.7){
  const o=new Crafted()
  for(const s of [-1,1]){
    o.block(colour,s*.055,l/2,0,.085,l,.022).block(colour,s*.055,l+.07,.035,.075,.17,.018,0,.45)
    o.as(METAL,dark,s*.055,l*.46,.04,.07,.3,.06)
  }
  b.add(o.geo(),null,x,y,z,-lean,yaw)
}
const cloth=['#b7322c','#2f5d8a','#d9a12c','#3f7a55','#8c3f6b']
const accents={arolla:'#7d2f28',kestrel:'#2f5d3a',asahi:'#7a2f28',lumiere:'#46586a',boreal:'#e4e0d4',tasman:'#a23a2a',cairn:'#4d6a86',condor:'#8f4a2f',vento:'#3d6b52'}
export function chaletForm(id,[wall,boardA,boardB,roof],seed,drop=0,ground=()=>0){
  const b=new Crafted(),rng=random(seed),trim='#4b3022',beam='#5a3b29',accent=accents[id]||accents.vento
  // Footing, down to the snow, with a course of big corner stones.
  b.as(STONE,'#7d8287',0,.09-drop/2,0,6.24,1.7+drop,4.66)
  for(const s of [-1,1])for(const t of [-1,1])for(let k=0;k<3;k++)b.as(STONE,k%2?'#8b8f92':'#73797f',s*2.93,.12+k*.3,t*2.16,k%2?.42:.52,.27,k%2?.42:.5)
  b.block('#1b1512',0,2.2,0,5.9,2.7,4.3)
  // Logs, notched past each other at the corners so their ends show.
  for(let i=0;i<14;i++){
    const y=1.02+i*.174,col=[boardA,boardB,wall][floor(rng()*3)]
    for(const s of [-1,1]){
      b.as(WOOD,col,0,y,s*(2.165+.012*rng()),6.36+.1*rng(),.162,.17)
      b.as(WOOD,i%2?boardB:boardA,s*(2.985+.012*rng()),y+.087,0,.17,.162,4.62+.1*rng())
    }
  }
  const top=x=>4.745-abs(x)*.4346
  for(const s of [-1,1]){
    for(let k=0;k<18;k++){
      const w=6.1/18,x=(k-8.5)*w,g=new T.BoxGeometry(w-.014,1,.09+.02*(k%2)),p=g.attributes.position
      for(let i=0;i<p.count;i++)p.setY(i,p.getY(i)>0?max(3.4,top(x+p.getX(i))):3.3)
      b.made=WOOD;b.add(g,[boardA,boardB,wall][k%3],x,0,s*2.2);b.made=0
    }
    windowOn(b,0,3.98,s*2.25,.62,.62,s<0?PI:0,trim,null,rng)
    // Bearing timbers run out under the roof and show their ends.
    for(const x of [0,-1.52,1.52,-2.9,2.9])b.as(WOOD,beam,x,top(x)-.13,s*2.56,.19,.22,.78)
    for(const t of [-1,1])b.as(WOOD,trim,1.84*t,4.05,s*2.93,4.0,.27,.055,0,0,0,-t*.41)
  }
  for(const s of [-1,1]){
    b.as(WOOD,roof,1.8*s,4.1,0,4.06,.13,5.86,0,0,0,-s*.41)
    for(let j=0;j<10;j++)b.as(WOOD,beam,3.22*s,3.36,(j-4.5)*.6,.95,.13,.1,0,0,0,-s*.41)
    b.as(METAL,'#59636b',3.68*s,3.215,0,.09,.07,5.8)
  }
  roofSnow(b,3.72,4.98,.4346,6.02,.5,rng)
  for(const s of [-1,1])icicles(b,s*3.7,3.36,-2.75,2.75,rng)
  for(const s of [-1,1]){
    for(let j=-1;j<2;j++)windowOn(b,3.08*s,2.12,j*1.42,.72,1.12,s*PI/2,trim,accent,rng)
    const door=s>0
    for(const j of door?[-1,1]:[-1,0,1])windowOn(b,j*1.86,2.18,2.262*s,.86,1.16,s<0?PI:0,trim,accent,rng)
    // Balcony: joists, boards, turned posts, a cut-out board rail with snow on it.
    for(let k=0;k<6;k++)b.as(WOOD,beam,(k-2.5)*1.28,1.0,2.82*s,.14,.16,1.2)
    for(let k=0;k<5;k++){
      const z=s*(2.40+k*.225),w=door&&k>1?2.86:0
      if(w)for(const t of [-1,1])b.as(WOOD,k%2?'#7b5a42':'#6e4f3a',t*(.64+w/2-.02),1.12,z,w,.05,.21)
      else b.as(WOOD,k%2?'#7b5a42':'#6e4f3a',0,1.12,z,6.94,.05,.21)
    }
    for(const [a,e] of door?[[-3.46,-.66],[.66,3.46]]:[[-3.46,3.46]]){
      const l=e-a,m=(a+e)/2
      b.as(WOOD,beam,m,1.86,3.36*s,l,.07,.12).as(WOOD,beam,m,1.27,3.36*s,l,.05,.07)
      for(let x=a+.12;x<e-.06;x+=.2)b.as(WOOD,round(x*5)%3?boardB:accent,x,1.56,3.36*s,.125,.56,.028)
      for(const x of l>4?[a,m,e]:[a,e])b.as(WOOD,beam,x,1.5,3.36*s,.12,.92,.12)
      for(let x=a+.1;x<e-.3;){const w=min(e-x,.5+1.3*rng());heap(b,x+w/2,1.95,3.36*s,w,.12+.06*rng(),.18);x+=w+.05+.35*rng()}
    }
    for(const x of [-3.4,3.4]){b.as(WOOD,beam,x,2.45,3.3*s,.13,1.3,.13);const h=1.025-clamp(ground(x*.985,3.3*s)-.2,-4.6,-.025);b.as(WOOD,beam,x*.985,1.025-h/2,3.3*s,.16,h,.16)}
    // What people leave outside.
    const z=2.72*s,t=rng()<.5?-1:1,skiPair=cloth[floor(rng()*5)]
    b.as(WOOD,'#8a6242',t*2.4,1.52,2.52*s,1.25,.05,.34).as(WOOD,'#8a6242',t*2.4,1.78,2.36*s,1.25,.2,.04)
    for(const u of [-.5,.5])b.as(WOOD,beam,t*2.4+u,1.32,2.52*s,.06,.36,.3)
    b.block(cloth[floor(rng()*5)],t*2.3,1.56,2.53*s,.42,.05,.32)
    // A striped blanket hung over the rail to air.
    const rug=[cloth[floor(rng()*5)],'#e9dfc8'],hang=.42+.12*rng()
    for(let k=0;k<7;k++)b.block(rug[k===1||k===5?1:0],-t*1.75+(k-3)*.12,1.915-hang/2,3.43*s,.118,hang,.018,0,-s*.03*(1+k%2)).block(rug[k===1||k===5?1:0],-t*1.75+(k-3)*.12,1.905,3.36*s,.118,.02,.15)
    skis(b,-t*3.02,1.14,z-.28*s,skiPair,.14,s<0?PI:0);skis(b,-t*2.76,1.14,z-.28*s,cloth[floor(rng()*5)],.12,s<0?PI:0,1.55)
    b.as(WOOD,accent,t*1.86,1.5,2.5*s,.95,.17,.2);heap(b,t*1.86,1.62,2.5*s,.88,.13,.21)
  }
  // The door, its step light, and a stair cut into the front of the balcony.
  b.as(WOOD,trim,0,2.2,2.3,1.16,2.12,.12)
  for(let k=0;k<5;k++)b.as(WOOD,accent,(k-2)*.186,2.16,2.38,.178,1.96,.05)
  b.as(WOOD,trim,0,1.62,2.415,.86,.1,.03).as(WOOD,trim,0,2.98,2.415,.86,.1,.03)
  pane(b,0,2.58,2.41,.34,.4);b.as(METAL,'#c9a45c',.35,2.12,2.43,.035,.16,.05)
  lantern(b,.76,2.62,2.44)
  // Down to the snow, however far that is.
  let steps=5;while(steps<12&&1.0-steps*.215>ground(0,2.84+steps*.13)-.08)steps++
  for(let k=0;k<steps;k++){b.as(WOOD,'#76563f',0,1.0-k*.215,2.84+k*.13,1.24,.055,.2);heap(b,.47*(k%2?1:-1),1.045-k*.215,2.84+k*.13,.24,.06,.17)}
  for(const s of [-1,1])b.as(WOOD,beam,s*.63,.52-(steps-5)*.1075,3.12+(steps-5)*.065,.06,.24,1.12+(steps-5)*.251,0,1.02)
  // Split logs stacked under the windows of one long side.
  const side=ground(3.27,0)<ground(-3.27,0)?1:-1,foot=max(ground(side*3.27,-1.5),ground(side*3.27,0),ground(side*3.27,1.5),-1.2),rows=clamp(floor((1.05-foot)/.165),0,8)
  for(let r=0;r<rows;r++)for(let k=0;k<17-r%2;k++){
    if(r===rows-1&&rng()<.35)continue
    const z=-1.55+(k+.5*(r%2))*.185,y=foot+.03+r*.165
    b.made=WOOD
    const g=new T.CylinderGeometry(.088,.088,.3,6,1).rotateZ(PI/2)
    b.add(g,['#9a7650','#a98459','#87643f'][floor(rng()*3)],side*3.27,y,z);b.made=0
    const e=g.attributes.craft;for(let i=0;i<e.count;i++)e.setZ(i,abs(g.attributes.normal.getX(i))>.7?1:0)
  }
  if(rows)heap(b,side*3.27,foot+.03+rows*.165,-.02,.36,.15,3.1)
  b.as(STONE,'#80848a',-1.8,4.87,-1,.63,2.9,.58).as(STONE,'#6d7278',-1.8,6.22,-1,.74,.12,.68)
  heap(b,-1.8,6.34,-1,.74,.18,.68)
  return b.geo()
}
// Snow the wind has packed against a wall: from (u0,v0) to (u1,v1) in the
// hut's own metres, sloping outward (nu,nv) onto the ground that is there.
export function drift(b,at,ground,u0,v0,u1,v1,nu,nv,rng,high=.6,wide=1.1){
  const N=10,M=4,pos=[],idx=[],run=[],p=rng()*9
  for(let i=0;i<=N;i++){
    const t=i/N,ends=sin(PI*clamp(t*.94+.03))**.6,h=high*ends*(.65+.3*sin(t*5+p)+.14*sin(t*13+p)),w=wide*(.55+.45*ends)*(1+.2*sin(t*7+p))
    for(let j=0;j<=M;j++){
      const k=j/M,[x,z]=at(u0+(u1-u0)*t+nu*w*k,v0+(v1-v0)*t+nv*w*k)
      pos.push(x,ground(x,z)+h*(1-k)**1.7-(k===1?.05:-.015),z);run.push(t*hypot(u1-u0,v1-v0)+p,max(k,abs(t*2-1)**3),0)
      if(i<N&&j<M){const a=i*(M+1)+j;idx.push(a,a+1,a+M+1,a+1,a+M+2,a+M+1)}
    }
  }
  sheet(b,pos,idx,DRIFT,white).setAttribute('craftAt',new T.Float32BufferAttribute(run,3))
}
// Round a village house it is one bank that turns the corners, trodden down at the door; round a street lamp, a heap.
function banked(b,h,ground){
  const seed=h.x*1.3+h.d*.7,k=h.scale,co=cos(h.yaw),si=sin(h.yaw),lamp=h.tag==='lamp',N=lamp?14:56,M=5,pos=[],idx=[],run=[]
  const m=h.form&&villageModels[h.tag]===h.form&&CHALETS[modelOf[h.tag]]
  const [x,z]=lamp?[.05,.05]:m?[m.side*h.form.hx/m.size[0],m.front*h.form.hz/m.size[1]]:h.form?[h.form.hx,h.form.hz]:[3.4,3.3],door=h.tag==='farm'?1.4:1
  for(let i=0;i<=N;i++){
    // Evenly round the walls by bearing, so that every corner gets its share.
    const a=(i%N)/N*2*PI,c=cos(a),s=sin(a),r=1/max(abs(c)/x,abs(s)/z),u=r*c,v=r*s
    const wave=.5+.27*sin(2*a+seed)+.23*sin(5*a+seed*1.7),open=!lamp&&v>z-.01?clamp((abs(u)-door)/.7):1
    const high=lamp?.62+.12*wave:(.2+.42*wave)*open,wide=lamp?.6+.15*wave:.7+1.1*wave
    for(let j=0;j<=M;j++){
      const f=j/M,U=u+c*wide*f,V=v+s*wide*f,X=h.x+k*(U*co+V*si),Z=-h.d+k*(V*co-U*si)
      pos.push(X,ground(X,Z)+high*(1-f)**1.7-.14*smooth(.62,1,f)-.2*(1-open),Z);run.push(a*(x+z),f,0)
      if(i<N&&j<M){const q=i*(M+1)+j;idx.push(q,q+M+1,q+1,q+1,q+M+1,q+M+2)}
    }
  }
  sheet(b,pos,idx,DRIFT,white).setAttribute('craftAt',new T.Float32BufferAttribute(run,3))
}
function sheet(b,pos,idx,finish,colour){
  const g=new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.computeVertexNormals()
  const n=g.attributes.normal;let up=0
  for(let i=0;i<n.count;i++)up+=n.getY(i)
  if(up<0){for(let i=0;i<idx.length;i+=3)[idx[i],idx[i+1]]=[idx[i+1],idx[i]];g.setIndex(idx);g.computeVertexNormals()}
  b.made=finish;b.add(g,colour);b.made=0
  return g
}
// A path trodden to the door, between low shoulders of thrown-up snow.
export function trodden(b,points,ground,width=.95,off=x=>x,finish=PATH){
  const curve=new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z))),n=max(6,round(curve.getLength()/.55)),pos=[],idx=[],run=[]
  const across=[-1.05,-.72,-.46,0,.46,.72,1.05],lift=[-.08,.13,.045,.03,.045,.13,-.08],W=across.length
  for(let i=0;i<=n;i++){
    const p=curve.getPointAt(i/n),t=curve.getTangentAt(i/n),l=hypot(t.x,t.z)||1,end=min(1,(n-i)/2.5)
    for(let j=0;j<W;j++){
      const o=across[j]*width*(1+.12*sin(i*1.3+j)),z=p.z+t.x/l*o,x=off(p.x-t.z/l*o,z)
      const y=ground(x,z)
      pos.push(x,y+.05+lift[j]*(j===0||j===W-1?1:end*(1+.4*sin(i*2.1+j*3))),z);run.push(i/n*curve.getLength(),across[j],max(0,1-(n-i)/4,finish===SLUSH?1-i/3:0))
      if(i<n&&j<W-1){const a=i*W+j;idx.push(a,a+1,a+W,a+1,a+W+1,a+W)}
    }
  }
  const g=sheet(b,pos,idx,finish,white)
  g.setAttribute('craftAt',new T.Float32BufferAttribute(run,3))
}
// How bright the lamps are: full in the polar night (weather 5), nearly so
// at last lift, and a little on a grey day.
export function lamps(c){
  const day=c.day?.day
  return c.m.weather===5?1:day?.hour===4?.9:day?.hour===0?.45:(day?.cloud>.5||c.m.weather===3)?.4:.2
}
export function homeMaterial(c){
  const m=new T.MeshLambertMaterial({vertexColors:true}),glow=lamps(c)
  const wind=c.wind??{dx:0,dz:0},uniforms={homeWind:{value:new T.Vector2(-wind.dx,-wind.dz)},homeGlow:{value:glow},homeSky:{value:new T.Color(c.m.weather===5?'#0b1a33':'#8db4dc')}}
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    s.vertexShader='attribute vec3 craft,craftAt; varying vec3 vCraft,vAt,vFacing;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCraft=craft;vAt=craftAt;vFacing=normal;')
    s.fragmentShader=`uniform float homeGlow; uniform vec2 homeWind; uniform vec3 homeSky; varying vec3 vCraft,vAt,vFacing;
    vec3 homeLit; vec3 homeTurn;
    float h2(vec2 p){p=fract(p*vec2(.1031,.1137));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*17.);}
    float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),f.x),f.y);}
    ${quilting('n2')}
    ${sleeveShader}
    `+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      homeLit=vec3(0.);homeTurn=vec3(0.);
      {
        float kind=floor(vCraft.x+.5),seed=vCraft.y,far=smoothstep(8.,45.,vViewPosition.z);
        vec3 col=diffuseColor.rgb;
        if(kind==1.){
          if(vCraft.z>.5){
            // Sawn end: rings round a heart that is never quite in the middle, and drying cracks.
            vec2 q=vAt.yz-.02*vec2(sin(seed*40.),cos(seed*23.));float r=length(q),a=atan(q.y,q.x);
            float ring=.5+.5*sin(r*mix(260.,60.,far)+3.*n2(q*22.+seed*9.));
            float split=smoothstep(.12,.0,abs(fract(a*.477+seed)-.5)-.01-.02*r)*smoothstep(.0,.03,r);
            col=mix(col*1.5+.035,col*1.05,ring*.7*(1.-far*.7))*(1.-.5*split*(1.-far));
          }else{
            float across=vAt.y+vAt.z,grain=n2(vec2(vAt.x*1.4+seed*61.,across*46.+seed*19.)),fine=n2(vec2(vAt.x*9.+seed*7.,across*170.));
            float tone=n2(vec2(vAt.x*.7+seed*31.,seed*17.));
            vec2 k=vec2(fract(vAt.x*.55+seed*3.)-.5,across*9.-1.6*(seed-.5));float knot=smoothstep(.16,.05,length(k*vec2(4.,1.)))*step(.45,seed);
            col*=mix(.50+.72*grain+.34*(fine-.5)*(1.-far),.95,far*.6)*(.78+.44*tone)*(1.-.55*knot);
            // Sun and frost leave old timber grey.
            col=mix(col,vec3(dot(col,vec3(.36)))*vec3(1.02,1.,.97)+.012,.30*smoothstep(.45,.8,n2(vec2(vAt.x*.9+seed*5.,across*5.+seed*13.))));
          }
          float rest=smoothstep(.75,.95,vFacing.y)*smoothstep(.40,.62,n2(vAt.xy*vec2(5.,17.)+seed*29.));
          col=mix(col,vec3(.80,.86,.95),rest*.8);
        }else if(kind==2.){
          // Rubble in rough courses, pointed with pale mortar.
          vec2 p=vAt.xy+.05*vec2(n2(vAt.xy*3.1)-.5,n2(vAt.xy*2.7+7.)-.5);float row=floor(p.y/.27),h=fract(p.y/.27);
          float w=.36+.24*h2(vec2(row,3.)),u=p.x/w+h2(vec2(row,9.))*7.,cellx=floor(u),fx=fract(u);
          float e=min(min(fx,1.-fx)*w,min(h,1.-h)*.27),stone=smoothstep(.008,.026,e),id=h2(vec2(cellx,row));
          float rough=n2(p*21.)*.6+n2(p*63.)*.4;
          vec3 body=col*(.55+.62*id)*mix(vec3(1.),mix(vec3(1.12,1.,.86),vec3(.9,.98,1.1),h2(vec2(row,cellx))),.6)*(.62+.72*rough);
          col=mix(col*.42,body,stone);
          float bevel=1.-smoothstep(.02,.07,e);
          vec2 lean=vec2(fx<.5?-1.:1.,h<.5?-1.:1.)*bevel*(min(fx,1.-fx)*w<min(h,1.-h)*.27?vec2(1.,0.):vec2(0.,1.));
          homeTurn=vec3(lean.x*.5+(rough-.5)*.6,lean.y*.7+(n2(p*33.+3.)-.5)*.5,lean.x*.5);
          col=mix(col,vec3(.82,.88,.96),smoothstep(.55,.95,h)*bevel*step(.35,n2(p*4.))*.75+smoothstep(.8,.95,vFacing.y));
        }else if(kind==3.){
          float a=n2(vAt.xy*2.2+seed*9.),g=n2(vAt.xz*34.+vAt.y*17.);
          col*=.93+.07*a+.035*(g-.5);homeTurn=vec3(n2(vAt.xz*3.+4.)-.5,0.,n2(vAt.zx*3.+9.)-.5)*.16;
        }else if(kind==4.){
          // A room behind the glass: the eye's ray is carried in to a back wall.
          vec3 N=normalize(vNormal),U=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz),R=normalize(cross(U,N)),ray=normalize(-vViewPosition);
          float into=max(.12,-dot(ray,N));vec2 q=vAt.xy+vec2(dot(ray,R),dot(ray,U))*(1.5/into);
          vec2 room=vec2(1.5,1.05),o=clamp(q,-room,room);float past=length(q-o);
          vec3 wall=mix(vec3(.42,.22,.10),vec3(.55,.33,.17),n2(vec2(floor(o.x*6.)*3.+seed*50.,o.y*2.)))*(.75+.25*step(.06,fract(o.x*6.)));
          vec2 pic=abs(o-vec2(.55*sin(seed*30.),.15));wall=mix(wall,mix(vec3(.16,.24,.28),vec3(.62,.60,.50),step(.0,o.y-.15+.1*sin(o.x*9.))),step(pic.x,.26)*step(pic.y,.19));
          if(o.y<-.55)wall=vec3(.20,.10,.05)*(.8+.4*n2(o*9.));
          vec2 bulb=o-vec2(.7*cos(seed*41.),.55);float light=.35+1.5/(1.+7.*dot(bulb,bulb));
          vec3 inside=wall*light*vec3(1.,.70,.40)*(1./(1.+.5*past))+vec3(1.,.8,.5)*smoothstep(.11,.05,length(bulb));
          float drape=smoothstep(.52,.60,abs(vAt.x)/max(vCraft.z,.01)+.05*sin(vAt.y*4.+seed*9.))*step(.2,vCraft.z);
          inside=mix(inside,mix(vec3(.62,.34,.20),vec3(.75,.60,.42),step(.5,seed))*(.55+.45*sin(vAt.x*95.))*vec3(1.,.72,.45),drape*.85);
          float glance=.05+.75*pow(1.-into,3.);
          col=homeSky*.02;
          homeLit=inside*homeGlow*1.25*(1.-glance*.7)+homeSky*glance*(.45+.4*smoothstep(-.4,.6,vAt.y))*(1.-.6*homeGlow);
          // The narrowest panes are the lanterns'.
          if(vCraft.z<.06)homeLit+=vec3(1.5,.85,.34)*homeGlow*(.4+.6*smoothstep(.16,.0,abs(vAt.y)));
        }else if(kind==24.){
          // Tape: woven, creased along its pull, rubbed pale where people lean on it.
          col*=(.78+.3*n2(vAt.xy*vec2(2.,17.)+seed*9.)+.1*n2(vAt.xy*70.)*(1.-far));col=mix(col,vec3(dot(col,vec3(.33)))+.06,.18*n2(vAt.xy*3.+seed));
        ${sleeveCase}}else if(kind==23.){
          vec2 turn;vec3 N=normalize(vFacing);col=quilted(col,vAt.xy,vCraft.z,seed,N.y,1.-far,turn);
          homeTurn=normalize(cross(vec3(0.,1.,0.),N)+vec3(1e-4,0.,0.))*turn.x+vec3(0.,turn.y,0.);
        }else if(kind==6.){
          float rim=1.-abs(dot(normalize(vNormal),normalize(vViewPosition)));
          col=mix(vec3(.42,.60,.74),vec3(.92,.97,1.),rim*.8+.2*n2(vAt.xy*30.));homeLit=homeSky*.16*rim;
          // After dark it holds the light of the windows: all along its edges, and in sparks.
          float warm=max(0.,homeGlow-.45)*1.8;homeLit+=vec3(1.,.66,.32)*warm*(.13+.42*rim*rim+1.1*smoothstep(.72,.95,n2(vAt.xy*vec2(60.,38.)+seed*17.))*rim*(1.-far));
        }else if(kind==9.){
          // Both thin out into the snow they lie on, grain by grain.
          if(.55*n2(vAt.xy*vec2(7.,9.))+.45*n2(vAt.xy*vec2(55.,60.))<smoothstep(.35,1.,vAt.y))discard;
          col*=.95+.05*n2(vAt.xy*vec2(3.,8.));
        }else if(kind==7.||kind==18.){
          if(.55*n2(vAt.xy*8.)+.45*n2(vAt.xy*52.)<max(smoothstep(.52,1.02,abs(vAt.y)),vAt.z))discard;
          // Boot prints left and right of the middle, and the scuffed bed between them.
          float bed=1.-smoothstep(.45,.72,abs(vAt.y));vec2 g=vec2(vAt.x*1.55+step(0.,vAt.y)*.5,abs(vAt.y)-.2);
          vec2 f=vec2(fract(g.x)-.5+.12*(h2(vec2(floor(g.x),2.))-.5),g.y+.10*(h2(vec2(floor(g.x),5.))-.5));
          float boot=smoothstep(.115,.075,length(f*vec2(.42,1.15)));
          col*=mix(vec3(1.),vec3(.80,.84,.89)*(.92+.14*n2(vAt.xy*8.)),bed)*(1.-.24*boot*bed);
          homeTurn=vec3(0.,0.,0.)+vec3(f.y,0.,f.x)*1.6*boot*bed;
          if(kind==18.){
            // So many boots that it has gone grey and wet, with water standing in the lowest of it.
            float wet=smoothstep(.35,.7,n2(vAt.xy*vec2(1.7,3.)))*bed;
            col=mix(col,vec3(.50,.53,.56)*(.8+.4*n2(vAt.xy*19.)),bed*.72);col=mix(col,vec3(.24,.28,.32),wet*.62);homeLit=homeSky*.10*wet;
          }
        }else if(kind==8.){
          // The invented mountain: sky, three ranges, pistes in their colours, two lifts and a key.
          vec2 p=vAt.xy/vec2(.86,.54);float x=p.x;
          float big=.62-.95*abs(x+.12)+.16*n2(vec2(x*7.,2.))+.05*n2(vec2(x*31.,5.)),small=.30-.8*abs(x-.62)+.14*n2(vec2(x*9.,8.)),back=.42+.25*n2(vec2(x*4.+9.,1.));
          col=mix(vec3(.62,.80,.93),vec3(.24,.50,.78),p.y*.5+.5);
          if(p.y<back)col=vec3(.60,.73,.87);
          float hill=max(big,small)+.16;
          if(p.y<hill){float lit=n2(vec2(x*13.+p.y*7.,p.y*9.-x*4.));col=mix(vec3(.70,.80,.93),vec3(.97,.98,1.),smoothstep(.3,.6,lit));if(p.y>hill-.10*n2(vec2(x*23.,3.)))col=mix(col,vec3(.42,.42,.46),.55);}
          float wood=step(p.y,-.18+.2*n2(vec2(x*6.,4.)))*step(.45,n2(p*vec2(38.,30.)));col=mix(col,vec3(.20,.40,.32),wood*.8);
          for(int i=0;i<5;i++){
            float k=float(i),start=i<3?-.12:.62,from=i<3?.60:.26;
            float down=clamp((from-p.y)/(from+.66),0.,1.),way=start+(k-1.4-step(2.5,k)*2.)*.34*down+.07*sin(down*11.+k*2.1)*down;
            vec3 ink=i==0||i==3?vec3(.10,.33,.78):i==1||i==4?vec3(.80,.10,.12):vec3(.06);
            float line=smoothstep(.022,.013,abs(x-way))*step(p.y,from)*step(-.66,p.y);col=mix(col,ink,line);
          }
          vec2 a=vec2(-.62,-.62),d=vec2(-.13,.60)-a;float s=clamp(dot(p-a,d)/dot(d,d),0.,1.);col=mix(col,vec3(.12),smoothstep(.012,.006,length(p-a-d*s))+smoothstep(.022,.016,length(p-a-d*clamp(floor(s*7.+.5)/7.,0.,1.))));
          a=vec2(.80,-.60);d=vec2(.62,.27)-a;s=clamp(dot(p-a,d)/dot(d,d),0.,1.);col=mix(col,vec3(.12),smoothstep(.012,.006,length(p-a-d*s))+smoothstep(.022,.016,length(p-a-d*clamp(floor(s*4.+.5)/4.,0.,1.))));
          if(p.y<-.72){
            col=vec3(.93,.94,.92);float cell=floor((x+1.)*2.5),u=fract((x+1.)*2.5);
            vec3 ink=cell<1.?vec3(.10,.33,.78):cell<2.?vec3(.80,.10,.12):cell<3.?vec3(.06):cell<4.?vec3(.95,.62,.08):vec3(.15,.5,.3);
            col=mix(col,ink,smoothstep(.055,.04,length(vec2((u-.2)*.4*1.6,p.y+.86))));
            col=mix(col,vec3(.35),step(.34,u)*step(u,.85)*step(abs(p.y+.86),.022)*step(.25,n2(vec2(x*60.,1.))));
          }
          // Frost creeping in from the frame, and the weather's bleaching.
          float rime=smoothstep(.80,1.02,max(abs(p.x),abs(p.y))+.16*n2(vAt.xy*14.));col=mix(col*.86,vec3(.90,.94,1.),rime*.7);
        }else if(kind==5.)col*=.8+.35*n2(vAt.xy*vec2(6.,40.));
        else if(kind==21.){
          // Dark glass: two headrests and a dash behind it, the sky on it, frost where no wiper reaches.
          vec3 N=normalize(vNormal),ray=normalize(-vViewPosition);float into=max(.12,-dot(ray,N)),glance=.07+.62*pow(1.-into,3.),wide=max(vCraft.z,.01);
          vec3 U=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz),R=normalize(cross(U,N));vec2 q=vAt.xy+vec2(dot(ray,R),dot(ray,U))*(.7/into);
          float seat=smoothstep(.02,.0,max(abs(abs(q.x)-.38)-.17,q.y+.02))+step(q.y,-.36);
          vec3 inside=mix(vec3(.030,.038,.046),vec3(.006,.007,.009),clamp(seat,0.,1.))*(.6+.4*step(.0,q.y))+vec3(1.,.78,.48)*.004*homeGlow*smoothstep(-.5,.5,q.y);
          float ridge=.10*n2(vec2(q.x*2.3+seed*9.,3.))+.05*n2(vec2(q.x*11.,7.));
          float swept=min(abs(length(vAt.xy-vec2(-wide*.34,-.62))-.55),abs(length(vAt.xy-vec2(wide*.34,-.62))-.55));
          float rime=smoothstep(.80,1.10,max(abs(vAt.x)/wide,abs(vAt.y)/.48*.93)+.30*(n2(vAt.xy*8.+seed*9.)-.4))*step(.3,wide)+.10*smoothstep(.02,.0,swept)*step(.8,wide);
          col=vec3(.62,.70,.78)*rime*.7;homeLit=inside*(1.-glance)+homeSky*glance*mix(.22,1.,smoothstep(-.02,.03,vAt.y+.18*vAt.x-ridge+.02));homeLit*=1.-.6*rime;
        }
        else if(kind==16.||kind==17.){
          vec3 N=normalize(vNormal),ray=normalize(-vViewPosition);float into=max(.12,-dot(ray,N)),glance=.05+.75*pow(1.-into,3.);
          if(!gl_FrontFacing)glance=.05;
          float rime=smoothstep(.72,1.05,abs(vAt.x)/max(vCraft.z,.01)+.35*n2(vAt.xy*9.)-.1)+smoothstep(.35,.0,n2(vAt.xy*2.+seed*31.))*.35;
          if(kind==17.){
            // Double-walled sheet: daylight comes through it from either side, the lamps after dark.
            col*=.25;homeLit=(homeSky*.62*(1.-.45*homeGlow-.35*smoothstep(.5,.9,homeGlow))+vec3(1.,.74,.42)*homeGlow*.42)*(.82+.10*step(.12,fract(vAt.x*9.))+.12*n2(vAt.xy*vec2(3.,.9)+seed*7.));
            homeLit=mix(homeLit,homeSky*.8+vec3(.08),rime*.35);
          }else{
            // The staff room: pale walls, a row of lockers, a desk of lit instruments, one long tube.
            vec3 U=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz),R=normalize(cross(U,N));
            vec2 q=vAt.xy+vec2(dot(ray,R),dot(ray,U))*(2.1/into),room=vec2(1.9,1.05),o=clamp(q,-room,room);float past=length(q-o),k=o.x*2.6+seed*9.;
            vec3 wall=vec3(.46,.47,.43);
            if(o.y<.42&&sin(floor(k/4.)*7.+seed*30.)>-.1)wall=mix(vec3(.13,.22,.28),vec3(.30,.13,.09),step(.6,h2(vec2(floor(k),3.))))*(.55+.5*step(.07,fract(k)))*(1.-.5*step(.72,fract(o.y*7.))*step(.15,o.y));
            if(o.y<-.42){wall=vec3(.09,.10,.11);vec2 g=vec2(o.x*11.,o.y*13.),b=fract(g)-.5;float id=h2(floor(g)+seed*9.);if(id>.55&&o.y>-.62)homeLit+=smoothstep(.3,.16,length(b))*(id>.85?vec3(1.,.18,.08):id>.7?vec3(.25,1.,.4):vec3(1.,.7,.2))*.5;}
            float tube=smoothstep(.05,.03,abs(o.y-.86))*step(abs(o.x),1.1),light=.45+1.1/(1.+3.*(o.y-.86)*(o.y-.86));
            vec3 inside=wall*light*vec3(1.,.86,.62)/(1.+.5*past)+vec3(1.,.93,.74)*tube;
            // Someone at the window now and then, seen against the light.
            vec2 man=vAt.xy-vec2((seed-.5)*.7,-.28);if(seed>.84)inside*=1.-.82*max(smoothstep(.13,.115,length(man-vec2(0.,.34))),smoothstep(.02,.0,max(abs(man.x)-.2+.25*max(man.y,0.),man.y-.2)));
            col=homeSky*.02;homeLit=homeLit*homeGlow+inside*(homeGlow*1.05+.12)*(1.-glance*.7)+homeSky*glance*(.45+.4*smoothstep(-.4,.6,vAt.y))*(1.-.6*homeGlow);
            homeLit=mix(homeLit,homeSky*.55+vec3(.10),clamp(rime,0.,1.)*.45);
          }
        }else if(kind==15.){homeLit=col*(.35+.9*homeGlow);col*=.3;}
        else if(kind>=10.&&kind<15.||kind>18.5){
          vec2 p=vAt.xy;float up=smoothstep(.55,.9,vFacing.y),foot=clamp((p.y-20.)/max(vCraft.z,.05)*.5+.5,0.,1.),close=1.-far;
          float rough=n2(p*2.3+seed*13.),grit=n2(p*47.),drip=n2(vec2(p.x*11.+seed*5.,p.y*.55));
          if(kind==10.){
            // Sheets half a metre wide, folded together at a standing seam and bolted along it.
            float u=p.x/.5,cell=floor(u),e=(fract(u)-.5)*.5,seam=.25-abs(e),lap=abs(fract(p.y/1.8)-.5)*1.8;
            col*=.90+.16*h2(vec2(cell,floor(p.y/1.8)+seed*7.));
            col*=1.-.55*smoothstep(.016,.004,seam)*(1.-.5*far);col*=1.-.4*smoothstep(.012,.0,lap)*(1.-up);
            homeTurn.x=(smoothstep(.034,.018,seam)*sign(e)*.75+(smoothstep(.05,.03,abs(abs(e)-.085))-smoothstep(.02,.0,abs(abs(e)-.085)))*.25*sign(e)*sign(abs(e)-.085))*close;
            vec2 b=vec2(seam-.052,(fract(p.y/.30)-.5)*.30);float r=length(b);
            col=mix(col,vec3(.52,.56,.58),smoothstep(.015,.011,r)*close*.8);col*=1.-.55*smoothstep(.024,.014,r)*step(.013,r)*close;
            float run=smoothstep(.013,.0,abs(b.x))*step(b.y,0.)*smoothstep(-.15,0.,b.y)*step(.72,h2(vec2(cell,floor(p.y/.30))));
            col=mix(col,vec3(.30,.14,.07),run*.5*close);
            col*=.86+.2*drip;col=mix(col,vec3(.42,.43,.42),.22*(1.-foot)*smoothstep(.35,.75,rough)*(1.-up));
            homeLit=homeSky*.10*pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),3.);
          }else if(kind==11.){
            // Cast against boards, tie holes left open; rust and meltwater have run down it since.
            float board=abs(fract(p.y/.24)-.5)*.24,id=h2(vec2(floor(p.y/.24),seed*9.));
            col*=(.74+.30*rough+.16*(grit-.5)*close)*(.95+.09*id);col*=1.-.22*smoothstep(.010,.0,board-.0)*(1.-up);
            vec2 t=vec2((fract(p.x/1.2)-.5)*1.2,(fract(p.y/.96)-.5)*.96);float hole=smoothstep(.026,.018,length(t))*(1.-up);col*=1.-.65*hole;
            float below=step(t.y,0.)*smoothstep(-.45,0.,t.y)*smoothstep(.030,.0,abs(t.x+.008*sin(p.y*17.)))*step(.45,h2(floor(vec2(p.x/1.2,p.y/.96))+3.));
            col=mix(col,vec3(.33,.17,.09),below*.55*(1.-up));
            float wet=smoothstep(.48,.82,drip)*(1.-up);col*=1.-.42*wet*(.35+.65*foot);col=mix(col,vec3(.78,.80,.80),smoothstep(.70,.9,n2(vec2(p.x*17.,p.y*.7+4.)))*.25*(1.-up));
            col*=1.-.30*smoothstep(.35,.0,foot)*(1.-up);
            // On the flat: damp, boot-dragged snow in the hollows, wet round its edge.
            float lie=.6*n2(p*1.1)+.3*n2(p*4.7)+.1*grit;col*=1.-.30*up*smoothstep(.36,.50,lie);col=mix(col,vec3(.66,.71,.78),up*smoothstep(.52,.62,lie)*.85);
            homeTurn=vec3((grit-.5)*.35,(n2(p*31.+9.)-.5)*.35,(grit-.5)*.35)*close;
          }else if(kind==12.){
            float rib=abs(fract(p.y/.055)-.5)*2.,edge=abs(fract(p.y/1.5)-.5)*1.5,lie=.55*n2(p*1.5+3.)+.3*n2(p*6.)+.15*grit;
            col*=(.8+.6*rough)*(1.-.45*smoothstep(.45,.1,rib)*close);col*=1.-.6*smoothstep(.02,.0,edge);
            col=mix(col,vec3(.24,.26,.28),.35*smoothstep(.4,.7,n2(p*vec2(3.,.8))));homeLit=homeSky*.05*smoothstep(.40,.52,lie);
            col=mix(col,vec3(.56,.61,.67)*(.85+.3*grit),smoothstep(.55,.66,lie)*(.55+.45*rib));
            homeTurn=vec3(0.,0.,(fract(p.y/.055)-.5)*.8*close);
          }else if(kind==13.){
            float s=fract(p.y/.07);col*=mix(.75,mix(.10,1.15,smoothstep(.25,.95,s)),close*.6+.4);homeTurn=vec3(0.,.6*close,0.);
            col=mix(col,vec3(.82,.88,.95),smoothstep(.62,.85,n2(p*vec2(7.,3.))+.25*(1.-foot))*smoothstep(.7,1.,s)*.8);
          }else if(kind==22.){
            // Sprayed sheet: the sky slides over it, road grey and frozen spray climb it from below, a few stone chips.
            float graze=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),3.),spray=smoothstep(.62,.0,foot+.35*(rough-.5))*(1.-up);
            col*=.93+.10*rough;float chip=smoothstep(.87,.89,.45*n2(p*vec2(31.,27.)+seed*17.)+.55*n2(p*5.+seed*3.))*close;col=mix(col,vec3(.34,.35,.36),chip*.8);
            col=mix(col,vec3(.36,.35,.34),spray*.30);col*=1.-.12*smoothstep(.62,.8,drip);
            homeLit=homeSky*(.015+.28*graze)*(1.-spray);
          }else if(kind==20.){
            // Quilted in squares, creased at the seams, rubbed pale where people slide in, split here and there.
            vec2 q=abs(fract(p/vec2(.42,.19)+vec2(0.,.5))-.5)*vec2(.42,.19);float seam=min(q.x,q.y),worn=smoothstep(.42,.72,n2(p*vec2(3.1,5.)+3.));
            col*=(.80+.3*rough)*(1.-.5*smoothstep(.009,.0,seam)*close);col=mix(col,col*1.35+vec3(.05),worn*.55);
            float split=smoothstep(.90,.94,n2(p*vec2(7.,31.)+seed*5.))*worn;col=mix(col,vec3(.62,.54,.36),split*close);
            homeTurn=vec3((fract(p.x/.42)-.5)*.5,0.,(fract(p.y/.19+.5)-.5)*.5)*close;homeLit=homeSky*.09*pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.);
          }else{
            // Painted steel that hands, boots and skis have been at: chips to primer, rust at their rim.
            float chip=.62*n2(p*vec2(9.,6.)+seed*17.)+.38*n2(p*39.),low=.05*(1.-foot);
            col*=.88+.18*rough;col=mix(col,vec3(.31,.15,.08),smoothstep(.735-low,.775-low,chip)*.7*(1.-.6*far));col=mix(col,vec3(.42,.45,.47),smoothstep(.785-low,.815-low,chip)*(1.-.6*far));
            float scratch=smoothstep(.93,.97,n2(vec2(p.x*90.+p.y*22.,p.y*2.5)))*close;col=mix(col,col*1.7+.05,scratch*.6);col*=.90+.13*drip;
            homeLit=homeSky*.07*pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),3.);
          }
          // Lamplight off the ceiling and on the deck under it, after dark.
          homeLit+=col*vec3(1.,.80,.52)*max(0.,homeGlow-.45)*((kind==10.?smoothstep(.6,.95,-vFacing.y):kind==14.?.25:up)*.55);
          if(kind==19.||kind==11.){
            // Rime builds out into the wind, in feathers.
            float into=dot(normalize(vFacing.xz+vec2(1e-4)),homeWind)*(1.-abs(vFacing.y));
            float feather=smoothstep(.10,.75,into+.55*(n2(p*vec2(13.,8.)+seed*7.)-.5)+.25*(grit-.5))*(kind==11.?.55:1.);
            col=mix(col,vec3(.83,.89,.96)*(.86+.2*grit),feather*.92);homeTurn+=vec3(grit-.5,n2(p*31.)-.5,grit-.5)*feather*.9*close;
          }
          if(kind==22.){
            // One unbroken blanket on whatever faces up, hanging over the top edge in a ragged lip; the steep faces below stay bare.
            float wave=.6*n2(vec2(p.x*5.+seed*31.,3.))+.4*n2(vec2(p.x*17.,seed*9.)),drop=vCraft.z-(p.y-20.),hang=min(.13,vCraft.z*.8)*(.25+.95*wave);
            float top=smoothstep(.60,.80,vFacing.y+.30*(n2(p*vec2(6.,7.)+seed*9.)-.5)+.10*(grit-.5));
            float lip=smoothstep(.022,-.012,drop-hang)*(1.-smoothstep(.45,.7,abs(vFacing.y)))*step(.02,vCraft.z);
            float lie=max(top,lip);
            col=mix(col,vec3(.80,.86,.95)*(.92+.10*n2(p*vec2(3.,4.)))*(1.-.16*lip*smoothstep(.0,1.,drop/max(hang,.01))),lie);homeLit*=1.-lie;
          }else if(kind!=12.&&kind!=11.)col=mix(col,vec3(.80,.86,.95),smoothstep(.75,.95,vFacing.y)*smoothstep(.34,.5,n2(p*vec2(4.,5.)+seed*9.))*.9);
        }
        diffuseColor.rgb=col;
      }`).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      {vec3 turn=mat3(viewMatrix)*homeTurn;normal=normalize(normal+turn-normal*dot(normal,turn));}`)
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=homeLit;')
  }
  m.customProgramCacheKey=()=>'homestead'
  return m
}
// The ticket hut: a counter under an awning, boarded walls, a bench-high
// ledge with leaflets, a lamp, and its own small thick roof of snow.
export function kioskForm(seed){
  const b=new Crafted(),rng=random(seed),wood=['#6c4232','#5f392b','#754a37'],trim='#3f2a20'
  b.as(STONE,'#7d8287',0,-1.,0,2.5,2.2,2).block('#1b1512',0,1.2,-.05,2.3,2.4,1.7)
  for(let i=0;i<13;i++){
    const y=.17+i*.18,c=()=>wood[floor(rng()*3)]
    b.as(WOOD,c(),0,y,-.91,2.44,.168,.08)
    for(const s of [-1,1])b.as(WOOD,c(),s*1.17,y,0,.08,.168,1.86)
    if(i<5||i>10)b.as(WOOD,c(),0,y,.91,2.44,.168,.08)
    else for(const s of [-1,1])b.as(WOOD,c(),s*1.01,y,.91,.42,.168,.08)
  }
  for(const s of [-1,1])for(const t of [-1,1])b.as(WOOD,trim,s*1.19,1.2,t*.93,.12,2.4,.12)
  pane(b,0,1.56,.93,1.6,.98)
  for(const x of [-.82,0,.82])b.as(WOOD,trim,x,1.56,.96,.05,1.02,.07)
  b.as(WOOD,trim,0,2.07,.96,1.72,.07,.09).as(WOOD,trim,0,1.06,1.1,1.8,.06,.38).as(WOOD,trim,0,.96,1.02,1.7,.12,.06)
  b.block('#f2ead2',-.45,1.10,1.12,.16,.02,.22).block('#c8443a',-.22,1.10,1.1,.12,.02,.18,0,0,.3)
  // Awning in stripes, sagging a little under what fell on it.
  for(let k=0;k<8;k++)b.block(k%2?'#efe9dc':'#c23a2e',(k-3.5)*.275,2.0,1.24,.272,.03,.56,0,.35)
  heap(b,-.3,2.07,1.16,1.1,.09,.36,.35)
  b.block('#f2c21b',0,2.27,.99,1.6,.24,.05).as(METAL,dark,0,2.27,.97,1.68,.32,.03)
  b.as(WOOD,trim,0,2.5,0,2.9,.16,2.4)
  for(let k=0;k<5;k++)b.as(WOOD,wood[k%3],(k-2)*.62,2.4,0,.1,.12,2.36)
  const g=new Crafted();roofSnow(g,1.44,.02,.06,2.44,.42,rng);b.add(g.geo(),null,0,2.62,0)
  for(const s of [-1,1])icicles(b,s*1.43,2.45,-1.1,1.1,rng,.4)
  lantern(b,1.02,1.86,1.05)
  return b.geo()
}
// Small things people use, each built round its own middle, front to +z.
// A rack: two trestles, a notched rail, some of its places taken.
export function rackForm(rng){
  const b=new Crafted(),beam='#6b4a34'
  for(const s of [-1,1])for(const t of [-1,1])b.as(WOOD,beam,s*1.02,.36,t*.16,.08,1.3,.08,0,-t*.27)
  b.as(WOOD,beam,0,.95,0,2.3,.09,.12).as(WOOD,beam,0,.28,.2,2.1,.06,.08)
  for(let k=0;k<8;k++)b.as(WOOD,beam,(k-3.5)*.26-.13,1.0,.09,.035,.07,.16)
  for(let k=0;k<7;k++){
    if(rng()<.3)continue
    const x=(k-3)*.26,c=cloth[floor(rng()*5)]
    skis(b,x,-.06,.33,c,.24,0,1.5+.3*rng())
    if(rng()<.6)for(const s of [-1,1]){
      b.bar(dark,.011,[x+s*.09,-.1,.42],[x+s*.05,1.12,.12],.009,5)
      b.bar(c,.018,[x+s*.055,1.06,.135],[x+s*.05,1.2,.10],.018,5)
    }
  }
  heap(b,-.55,1.02,0,.85,.09,.15);heap(b,.62,1.02,0,.6,.07,.14)
  return b.geo()
}
// A bench somebody has just sat on: snow pushed to one end and off the front.
// `ground(u,v)` gives the snow under a leg, as in chaletForm.
export function benchForm(rng,ground=()=>0){
  const b=new Crafted(),slat=['#8a6242','#7d573a','#946b49'],side=rng()<.5?-1:1
  for(const x of [-.8,.8]){for(const z of [-.14,.15]){const h=.45-clamp(ground(x,z)-.1,-1.2,-.05);b.as(METAL,dark,x,.45-h/2,z,.06,h,.05)}b.as(METAL,dark,x,.43,0,.06,.05,.42).as(METAL,dark,x,.68,-.21,.06,.52,.05,0,-.14)}
  for(let k=0;k<4;k++)b.as(WOOD,slat[k%3],0,.475,(k-1.5)*.108,2,.04,.092)
  for(let k=0;k<2;k++)b.as(WOOD,slat[k],0,.68+k*.15,-.21-k*.02,2,.11,.035,0,-.14)
  heap(b,side*.68,.55,0,.6,.17,.42);heap(b,side*.22,.51,-.13,.42,.07,.14);heap(b,-side*.1,.9,-.235,1.5,.07,.09)
  heap(b,-side*.4,-.02,.42,1.1,.2,.42)
  b.block(cloth[floor(rng()*5)],-side*.72,.53,-.05,.2,.07,.13).block(dark,-side*.62,.52,.06,.17,.05,.1,0,0,.4)
  return b.geo()
}
export function binForm(rng){
  const b=new Crafted(),paint=['#2f5d3a','#3c5566'][floor(rng()*2)]
  b.as(METAL,dark,0,.35,-.24,.07,1.3,.07)
  b.made=METAL;b.add(new T.CylinderGeometry(.21,.18,.62,12),paint,0,.55,0);b.add(new T.CylinderGeometry(.215,.215,.04,12),'#8b979d',0,.86,0);b.made=0
  for(let k=0;k<7;k++){const a=(k-3)*.42;b.as(WOOD,'#7d573a',.215*sin(a),.55,.215*cos(a),.07,.5,.02,0,0,a)}
  for(const s of [-1,1])b.as(METAL,dark,s*.2,.98,-.05,.03,.3,.03)
  b.as(METAL,'#59636b',0,1.12,-.02,.5,.03,.5);heap(b,0,1.19,-.02,.5,.13,.5)
  return b.geo()
}
// The piste map: a mountain nobody can find, on a board under a little roof.
export function mapForm(){
  const b=new Crafted(),beam='#5f4130'
  for(const s of [-1,1])b.as(WOOD,beam,s*.98,.90,0,.12,2.8,.12)
  b.as(WOOD,beam,0,1.4,-.03,1.9,1.24,.05)
  b.made=CHART;b.add(new T.PlaneGeometry(1.72,1.08),'#ffffff',0,1.42,.03);b.made=0
  for(const s of [-1,1])b.as(WOOD,beam,0,1.42+s*.58,.03,1.86,.08,.08).as(WOOD,beam,s*.89,1.42,.03,.07,1.1,.08)
  for(const s of [-1,1])b.as(WOOD,'#6e4f3a',0,2.24,s*.19,2.34,.05,.46,0,s*.5)
  heap(b,0,2.38,0,2.3,.2,.62)
  return b.geo()
}
// A shovel and a sledge, left by whoever cleared the step, each on its own snow.
function shovelForm(rng){
  const b=new Crafted(),c=cloth[floor(rng()*5)]
  b.bar('#8a6242',.018,[0,.3,0],[0,1.45,-.2],.018,6);b.as(WOOD,'#8a6242',0,1.45,-.2,.16,.035,.035)
  b.as(METAL,c,0,.12,.04,.34,.44,.025,0,-.17)
  return b.geo()
}
function sledgeForm(c){
  const b=new Crafted()
  for(const s of [-1,1])b.as(WOOD,'#9a7048',s*.15,.46,.02,.03,1.15,.07,0,-.2)
  for(let k=0;k<5;k++)b.as(WOOD,k%2?c:'#9a7048',0,.16+k*.17,.075-k*.034,.36,.09,.02,0,-.2)
  return b.geo()
}
// What a hut shows of the people in it and the weather on it, over whichever
// design it is: its roof's own eaves in ice, skis at the rail, a bench.
// Where their smoke comes out: Vambril's own chimney, a stove pipe through the other two roofs.
export const flues={
  ildervale:[2.24,6.04,-1.30],sereclast:[2.60,5.10,-1.69],
  vambril:[2.48,6.85,-1.65],thimbrake:[1.9,6.7,-1.6],purliven:[1.05,5.6,-1.7],
  isvel:[2.14,5.39,-1.81],karnvoss:[-2.53,5.53,-1.91]
}
export function landmarkExtras(b,id,rng,ground){
  const eaves={vambril:[[-3.9,4.98,-3.2,3.2]],thimbrake:[[-4.28,2.86,-3.6,3.6],[4.28,2.86,-3.6,3.6]],purliven:[[.14,3.86,-3.5,3.4]]}[id]
  // The authored roofs and fixtures of later huts do not take the
  // first expansion's site-specific stairs, skis or rows of icicles.
  if(!eaves)return
  if(id!=='vambril'){
    const [x,y,z]=flues[id]
    b.made=METAL;b.add(new T.CylinderGeometry(.11,.11,1.9,12),'#3a4650',x,y-1.05,z).add(new T.ConeGeometry(.2,.13,12),'#3a4650',x,y+.0,z).add(new T.CylinderGeometry(.17,.2,.09,12),'#77848d',x,y-1.02+(id==='thimbrake'?.1:.22),z);b.made=0
  }
  for(const [x,y,z0,z1] of eaves)icicles(b,x,y,z0,z1,rng,.6)
  const [y,z,xs]={vambril:[2.98,2.98,[2.6,2.3]],thimbrake:[.63,3.3,[2.9,2.6]],purliven:[1.08,3.22,[3.9,3.6,.6]]}[id]
  xs.forEach(x=>skis(b,x,y,z,cloth[floor(rng()*5)],.13,0,1.5+.2*rng()))
  const bx={vambril:-1.9,thimbrake:.9,purliven:1.9}[id],bz=z+.32
  b.as(WOOD,'#8a6242',bx,y+.42,bz,1.4,.05,.36).as(WOOD,'#8a6242',bx,y+.72,bz-.2,1.4,.2,.04)
  for(const u of [-.55,.55])b.as(WOOD,'#5a3b29',bx+u,y+.2,bz,.07,.42,.32).as(WOOD,'#5a3b29',bx+u,y+.6,bz-.17,.05,.42,.04)
  b.block(cloth[floor(rng()*5)],bx+.2,y+.47,bz,.44,.05,.34)
  const w={vambril:.6,thimbrake:-.6,purliven:-3}[id]
  if(id==='vambril'){
    // Its door stands clear of the snow: a steep stair, inside the balcony's reach.
    const x=-.35,foot=ground(x,4.1),n=max(3,round((.42-foot)/.24)),fall=.42-foot
    for(let k=1;k<=n;k++)b.as(WOOD,'#76563f',x,.42-fall*k/n+.06,2.9+1.2*k/n,1.05,.05,.24)
    for(const s of [-1,1])b.as(WOOD,'#4f3a2b',x+s*.55,.42-fall/2,3.5,.06,hypot(fall,1.2)+.2,.2,0,Math.atan2(-1.2,fall))
  }
  lantern(b,w,{vambril:2.2,thimbrake:2.15,purliven:1.62}[id],{vambril:2.95,thimbrake:3.4,purliven:3.2}[id])
}
// The snow as it is drawn, not as it is ridden: off the piste its columns are
// metres apart (alpine.js snowChunk), and what lies on it must follow them.
export function drawnGround(c){
  if(c.open)return (x,z)=>c.heightAt(x,-z)
  const all=seams(c),step=90/chunkRows(c),rows=new Map()
  const row=(d0,j)=>{const key=d0+j*step;if(!rows.has(key))rows.set(key,snowRow(c,key,chunkSeams(all,d0)));return rows.get(key)}
  const height=(r,o)=>{let i=1;while(i<r.length-1&&r[i][0]<o)i++;const [a,p]=r[i-1],[b,q]=r[i];return b>a?p+(q-p)*(o-a)/(b-a):p}
  return (x,z)=>{
    const d0=floor((-z+28)/90)*90-28,t=(-z-d0)/step,j=min(floor(t),chunkRows(c)-1),at=k=>height(row(d0,k),x-c.center(d0+k*step))
    return at(j)+(at(j+1)-at(j))*(t-j)
  }
}
// Wheels and stands lie as the slope does; the groomer lies on it whole. `lean` is the slope along x and z.
export function settle(pos,{kind,yaw,lean:[gx,gz]}){
  const co=cos(yaw),si=sin(yaw)
  for(let i=0;i<pos.length;i+=3){
    const w=kind==='groomer'?1:clamp(1-pos[i+1]/.5,0,1)
    pos[i+1]+=w*(gx*(pos[i]*co+pos[i+2]*si)+gz*(pos[i+2]*co-pos[i]*si))
  }
}
// Every hut of one section, one a step, in the run's own metres.
// Each entry: {kind,x,y,d,scale,yaw,colours,geometry}.
export function* homesteads(homes,c){
  // One thing of use at (u,v) of a hut, or nowhere: it needs fairly level
  // snow, must stand off the piste, and clear of all else a rider meets.
  // shortcut: not solid (collisions are the same on every quality setting), give them colliders in sceneryPlan if they should stop a skier.
  const put=(h,own,at,ground,form,u,v,turn,wide,deep)=>{
    const co=cos(turn),si=sin(turn),spots=[[0,0],[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,e])=>at(u+a*wide*co+e*deep*si,v-a*wide*si+e*deep*co))
    const ys=spots.map(([x,z])=>ground(x,z)),[x,z]=spots[0]
    const rise=max(...ys)-min(...ys)
    if(rise>(wide<.5?.3:.55)||spots.some(([x,z])=>abs(x-c.center(-z))<c.half(-z)+.35||c.solids?.some(o=>o!==own&&abs(o.d+z)<12&&contact(o,x,-z,.25))))return false
    out.add(form,null,x,min(...ys)+min(rise/2,.04),z,0,h.yaw+turn)
    return true
  }
  const out=new Crafted(),ground=drawnGround(c)
  for(const h of homes){
    if(h.kind==='village'||h.closeVillage){
      const k=h.scale
      out.add(h.geometry().scale(k,k,k),null,h.x,h.y,-h.d,0,h.yaw)
      if(h.tag!=='groomer')banked(out,h,ground)
      yield;continue
    }
    if(h.kind==='groomer'||h.kind==='cannon'){
      const form=(h.kind==='groomer'?groomerForm:cannonForm)(round(h.x*7+h.d*3))
      settle(form.attributes.position.array,h)
      out.add(form,null,h.x,h.y,-h.d,0,h.yaw)
      yield;continue
    }
    const seed=round(h.x*7+h.d*3),rng=random(seed+5),co=cos(h.yaw),si=sin(h.yaw),k=h.scale,z0=-h.d
    const at=(u,v)=>[h.x+k*(u*co+v*si),z0+k*(v*co-u*si)],local=(u,v)=>(ground(...at(u,v))-h.y)/k
    let g,door=0,walls=[],front=0
    if(h.kind==='chalet'){
      let drop=0
      for(let i=-3;i<=3;i++)for(const s of [-1,1])drop=max(drop,-.76-local(i*1.04,s*2.33),-.76-local(s*3.12,i*.78))
      g=chaletForm(c.m.id,h.colours,seed,clamp(drop+.1,0,4.2),(u,v)=>local(u,v))
      front=3.5;walls=[[-3.12,-2.3,-3.12,2.3,-1,0],[3.12,2.3,3.12,-2.3,1,0],[3.3,-3.1,-3.3,-3.1,0,-1]]
    }else if(h.kind==='bench')g=benchForm(rng,local)
    else if(h.kind==='kiosk'){
      g=kioskForm(seed);front=1.35;walls=[[-1.25,-1,-1.25,1,-1,0],[1.25,1,1.25,-1,1,0],[1.25,-1,-1.25,-1,0,-1]]
    }else{
      const b=new Crafted();b.add(h.geometry(),null);landmarkExtras(b,h.kind,rng,local);g=b.geo()
      const [w,back,fore,deck]=h.base
      door=h.door;front=deck
      walls=[[-w,-back,-w,fore,-1,0],[w,fore,w,-back,1,0],[w,-back,-w,-back,0,-1]]
    }
    out.add(g.scale(k,k,k),null,h.x,h.y,z0,0,h.yaw)
    const own=c.solids?.find(o=>abs(o.x-h.x)<1.5&&abs(o.d-h.d)<1.5),s=Math.sign(h.x-c.center(h.d))||1,use=(form,...where)=>where.some(w=>put(h,own,at,ground,form,...w))
    if(h.kind==='chalet'){
      use(rackForm(rng),[s*2.2,4.15,0,1.15,.35],[-s*2.3,4.15,0,1.15,.35],[s*4.2,.6,s*PI/2,1.15,.35])
      use(shovelForm(rng),[s*.98,3.62,0,.2,.05],[-s*1.5,3.62,0,.2,.05])
      use(sledgeForm(cloth[abs(seed)%5]),[s*1.6,3.62,0,.2,.05],[-s*.9,3.62,0,.2,.05],[s*3.7,4,0,.2,.05])
    }else if(h.kind==='kiosk'){
      use(binForm(rng),[1.75,.75,0,.2,.2],[-1.75,.75,0,.2,.2])
      use(mapForm(),[-2.7,.2,0,1,.1],[3.2,.2,0,1,.1],[-2.7,1.6,0,1,.1])
      use(rackForm(rng),[3.4,.3,0,1.15,.35],[-4.9,.3,0,1.15,.35])
    }else if(h.kind==='bench'){
      use(binForm(rng),[1.5,-.05,0,.2,.2],[-1.5,-.05,0,.2,.2])
      // At a viewpoint the bench looks down the valley, and so does whoever reads the map.
      const turn=co<-.9?PI:0
      use(mapForm(),[-2.7,-.3,.25+turn,1,.1],[2.9,-.3,-.25+turn,1,.1])
    }
    if(h.kind==='bench'){yield;continue}
    // Deepest on the side the wind comes over the hut from, a skirt elsewhere.
    const lee=c.wind<0?-1:1
    for(const [u0,v0,u1,v1,nu,nv] of walls){
      // No drift against a wall that stands clear of the snow on its piers.
      if(h.base&&min(local(u0,v0),local(u1,v1),local((u0+u1)/2,(v0+v1)/2))<0)continue
      const full=nu*lee>0||nv<0;drift(out,at,ground,u0,v0,u1,v1,nu,nv,rng,(full?.75:.4)*(h.kind==='kiosk'?.6:1),(full?1.35:.8)*(h.kind==='kiosk'?.6:1))}
    // Out from the door and round to the edge of the piste, never onto it.
    const [px,pz]=at(door,front),[qx,qz]=at(door,front+1.6)
    const D=-qz-1.6,edge=c.center(D)+s*(c.half(D)+.75)
    if(s*(qx-edge)>.2&&(!h.base||h.kind==='vambril'||local(door,front)>-.6))trodden(out,[[px,pz],[qx,qz],[(qx+edge)/2,(qz-D)/2-.2],[edge,-D]],ground,h.kind==='kiosk'?.8:.9,(x,z)=>s*max(s*x,s*c.center(-z)+c.half(-z)-.1))
    yield
  }
  return out.geo()
}

// ---- Finish villages ----
// Common craft, different silhouettes. These objects are sited and given
// their collision box by village.js, never by the render tier.
const villageSnow='#ecf2f8',villageInk='#384750'
const roofCurve=(type,u,v)=>{
  const a=abs(u),b=abs(v),g=1-a
  if(type==='hip')return min(g,(1-b)*1.85)
  if(type==='cross')return max(g,.80*(1-b)*(1-smoothVillage(.56,.96,a)))
  if(type==='swept')return max(.09>g?.12*(1-g/.09)**2:0,1-.77*a-.23*a**4)
  if(type==='shed')return .26+.74*(u+1)/2
  if(type==='lean')return .15+.85*(1-(u+.17)**2/1.38)
  if(type==='mansard')return min(1,g*2.27)
  if(type==='gambr')return min(g*1.42,.61+.39*g)
  if(type==='steps')return .1+.34*Number(a<.78)+.37*Number(a<.52)+.16*Number(abs(v)<.45&&a<.55)
  if(type==='parapet')return .22
  return g
}
const mesh=(pos,idx)=>{
  const g=new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.computeVertexNormals();return g
}
function roofSurface(b,hx,hz,y,delta,type,seed,detail){
  const M=detail?9:4,N=detail?14:6
  const thick=.17
  const skin=(snowed,under)=>{
    const pos=[],idx=[]
    for(let j=0;j<=M;j++)for(let i=0;i<=N;i++){
      const u=i/N*2-1,v=j/M*2-1,k=min(1-abs(u),1-abs(v)),p=y+delta*roofCurve(type,u,v)
      const flow=snowed?(.2+.12*smoothVillage(0,.3,k))*(1+.20*sin(v*13+seed)*sin(u*12+v*5)):0
      pos.push(u*hx,p+flow-(under?thick:0),v*hz)
    }
    const l=N+1
    for(let j=0;j<M;j++)for(let i=0;i<N;i++){
      const a=j*l+i;idx.push(...(under?[a,a+1,a+l,a+1,a+l+1,a+l]:[a,a+l,a+1,a+1,a+l,a+l+1]))
    }
    // The edge all round: of the snow down to the boards, and of the boards themselves.
    if(snowed||under)for(const [n,at,out] of [[N,i=>i,1],[N,i=>M*l+i,-1],[M,j=>j*l,-1],[M,j=>j*l+N,1]])for(let i=0;i<n;i++){
      const k=pos.length/3
      for(const v of [at(i),at(i+1)]){
        const u=v%l/N*2-1,w=(v/l|0)/M*2-1
        pos.push(pos[3*v],pos[3*v+1],pos[3*v+2],u*hx,y+delta*roofCurve(type,u,w)-.02,w*hz)
        if(under)pos.splice(-6,6,pos.at(-3),pos.at(-2)+.02,pos.at(-1),pos.at(-6),pos.at(-5),pos.at(-4))
      }
      idx.push(...(out>0?[k,k+2,k+1,k+1,k+2,k+3]:[k,k+1,k+2,k+1,k+3,k+2]))
    }
    return mesh(pos,idx)
  }
  let g=skin(false);b.made=WOOD;b.add(g,type==='parapet'||type==='steps'?'#704c3d':'#414d56');b.made=0
  b.made=WOOD;b.add(skin(false,true),'#5b4636')
  g=skin(true);b.made=SNOW;b.add(g,villageSnow);b.made=0
}
function smoothVillage(lo,hi,x){const t=clamp((x-lo)/(hi-lo));return t*t*(3-2*t)}
function fillGable(b,wx,z,y,delta,type,wall,v,made){
  const cuts=16,pos=[],idx=[]
  for(let i=0;i<=cuts;i++){
    const u=i/cuts*2-1,p=roofCurve(type,u,v)
    pos.push(wx*u,y-.05,z,wx*u,y+delta*p,z)
    if(i){const a=2*i-2;idx.push(...(v>0?[a,a+2,a+1,a+1,a+2,a+3]:[a,a+1,a+2,a+1,a+3,a+2]))}
  }
  b.made=made;b.add(mesh(pos,idx),wall);b.made=0
}
function fillSides(b,hx,hz,y,delta,type,wall,made){
  for(const side of [-1,1]){
    const pos=[],idx=[],cuts=10
    for(let i=0;i<=cuts;i++){
      const v=i/cuts*2-1,p=roofCurve(type,side,v)
      pos.push(side*hx,y-.05,hz*v,side*hx,y+delta*p,hz*v)
      if(i){const a=2*i-2;idx.push(...(side>0?[a,a+1,a+2,a+1,a+3,a+2]:[a,a+2,a+1,a+1,a+2,a+3]))}
    }
    b.made=made;b.add(mesh(pos,idx),wall);b.made=0
  }
}
// Opaque, recessed, layered glazing. Curtains, shelves and mullions sit in
// front of a warm pane, below the cooler reflection; no light per window.
function villageWindow(b,x,y,z,w,h,a,trim,seed,detail,shop=false){
  const o=new Crafted(),amber=['#e6b979','#e7ae67','#c58b56','#c6a881'][abs(seed)%4],deep='#484954'
  o.block('#4b423a',0,0,.032,w+.19,h+.18,.07)
  o.block(deep,0,0,.077,w,h,.025)
  o.block(amber,0,-h*.10,.099,w*.94,h*.77,.017)
  o.block('#63747b',0,h*.33,.111,w*.93,h*.20,.012)
  // What the glass looks into: hanging curtains, an interior sill, and
  // uneven stock on the shelf, not flat glowing yellow cubes.
  for(const s of [-1,1]){
    o.block(s<0?'#a67357':'#6c5349',s*w*.34,.02,.117,w*.21,h*.91,.012,0,0,s*.075)
    o.as(WOOD,trim,s*(w*.5+.035),0,.176,.073,h+.16,.11)
    o.as(WOOD,trim,0,s*(h*.5+.035),.176,w+.10,.073,.11)
  }
  if(detail)for(let i=-1;i<=1;i++){
    const h0=.11+.13*abs(sin(seed*4+i*9)),k=i+(seed&1)*.45
    o.block(['#8d5141','#887b57','#48616b'][i+1],k*w*.23,-h*.29+h0*.5,.121,w*.12,h0,.011,0,0,.06*i)
  }
  if(shop||detail)o.as(WOOD,villageInk,0,-.19*h,.14,w,.047,.04)
  o.as(WOOD,villageInk,0,0,.154,.043,h,.056)
  o.as(STONE,'#a6a49a',0,-h/2-.06,.16,w+.26,.055,.19)
  if(detail)o.as(SNOW,villageSnow,0,-h/2-.019,.18,w*.86,.032,.16)
  b.add(o.geo(),null,x,y,z,0,a)
}
const plankTint=(paint,shift)=>new T.Color(paint).multiplyScalar(shift)
export function villageWalls(b,p,tag,seed,detail){
  const {roof,wall,trim,stone,top,hx:x,hz:z,wallH:y,lift}=p,wallMat=p.style==='stone'?STONE:p.style==='stucco'?CONCRETE:WOOD
  b.as(wallMat,wall,0,y/2,0,2*x,y,2*z)
  b.as(STONE,stone,0,.36,0,2*x+.12,.74,2*z+.12)
  fillGable(b,x,z,y,lift,roof,wall,1,wallMat);fillGable(b,x,-z,y,lift,roof,wall,-1,wallMat)
  fillSides(b,x,z,y,lift,roof,wall,wallMat)
  // Siding and stone courses are selective, and vary by region. Medium/eco
  // keeps the coarse ledges; the close batch gains local texture, not a draw.
  if(p.style==='boards'||p.style==='timber'){
    const n=detail?min(15,round(3.5*y)):5
    for(let i=1;i<n;i++){
      const v=.70+(y-.8)*i/n
      b.as(WOOD,plankTint(wall,i%3?.83:1.07),0,v,0,2*x+.055,p.style==='timber'?.06:.025,2*z+.055)
    }
  }else if(p.style==='stone'){
    for(let i=1;i<(detail?8:4);i++)b.as(STONE,plankTint(stone,i%3?.86:1.1),0,y*i/(detail?8:4),0,2*x+.05,.033,2*z+.05)
  }
  for(const u of [-1,1])for(const v of [-1,1]){
    b.as(p.style==='timber'?WOOD:STONE,trim,u*x,y*.53,v*z,.19,.94*y,.18)
    if(detail&&p.style!=='boards')for(let j=1;j<4;j++)b.as(STONE,plankTint(stone,1+j*.03),u*(x-.17),j*.23,v*z,.43,.19,.15)
  }
  const fx=x+.6,fz=z+.6
  roofSurface(b,fx,fz,y+.07,lift,roof,seed,detail)
  for(const s of [-1,1]){
    b.as(METAL,top,s*(edgeVillage(x)),y+.075+lift*roofCurve(roof,s,0),0,.10,.105,2*z+.64)
    if(detail)for(let k=0;k<4;k++)b.as(WOOD,trim,s*(x+.07),y-.07,(k-1.5)*z*.42,.39,.12,.116)
  }
  if(roof==='parapet'||roof==='steps'){
    for(const s of [-1,1]){
      b.as(STONE,wall,s*(x-.16),y+.19,0,.26,.63,2*z)
      b.as(STONE,wall,0,y+.20,s*(z-.12),2*x,.66,.25)
      b.as(SNOW,villageSnow,0,y+.56,s*(z-.12),2*x+.05,.12,.25)
    }
  }
  if(p.signature==='vigas'||p.signature==='adobe'){
    for(let k=-2;k<=2;k++)b.as(WOOD,'#6a4c39',k*x*.285,y-.23,z+.15,.18,.14,.64)
  }
  const front=z+.012,doorW=tag==='farm'?1.95:tag==='hotel'?1.45:1.1,doorH=tag==='farm'?2.55:2.07
  b.as(WOOD,trim,0,doorH*.53,front+.07,doorW+.23,doorH+.23,.16)
  b.as(WOOD,'#51443a',0,doorH*.51,front+.178,doorW,doorH,.058)
  b.as(METAL,'#a78a60',doorW*.33,.98,front+.223,.10,.14,.05)
  b.as(STONE,stone,0,.12,front+.25,doorW+.19,.245,.47)
  const barn=['farm','barn'].includes(tag)&&['barn','byre'].includes(p.signature)
  const inn=p.signature==='hotel'||tag==='inn'
  const business=p.signature==='shops'
  for(const s of [-1,1]){
    const y0=tag==='church'?2.65:business?1.77:1.62
    villageWindow(b,s*x*.54,y0,front,business?x*.67:barn?.82:1.18,tag==='church'?2.32:business?1.47:1.22,0,trim,seed+s+8,detail,business)
    villageWindow(b,s*x*.53,y0,-front,.89,1.22,PI,trim,seed+s+9,detail)
    villageWindow(b,s*(x+.02),y0,0,1.23,1.21,s*PI/2,trim,seed+s+12,detail)
  }
  if(inn||y>4.28){
    const n=tag==='hotel'?7:3,L=tag==='hotel'?2:1
    for(let f=0;f<L;f++)for(let i=0;i<n;i++){
      const xx=(i/(n-1)*2-1)*x*.80,y1=y-(f===0?1.05:3.34)
      villageWindow(b,xx,y1,front,tag==='hotel'?1.30:.77,1.10,0,trim,seed+i+f*7,detail)
      if(detail&&i%2===0)villageWindow(b,xx,y1,-front,.87,.97,PI,trim,seed+i+2,detail)
    }
  }
  if(p.signature==='balcony'||p.signature==='gallery'||p.signature==='hotel'){
    const yy=p.signature==='hotel'?y-2.32:y-.86
    b.as(WOOD,trim,0,yy,front+.29,1.66*x,.13,.53)
    b.as(WOOD,trim,0,yy+.74,front+.54,1.66*x,.07,.058)
    for(let i=0;i<9;i++)b.as(WOOD,trim,(i-4)*x*.196,yy+.37,front+.54,.057,.73,.053)
  }
  if(p.signature==='porch'||p.signature==='veranda'||p.signature==='arcade'||business){
    const yy=business?2.74:2.77,v=z+.22,w=business?x*1.67:x*1.42
    b.as(p.signature==='arcade'?STONE:WOOD,trim,0,yy,v,w,.14,.62,0,.18)
    b.as(SNOW,villageSnow,0,yy+.13,v,w+.06,.12,.66,0,.16)
    for(const s of [-1,1])b.as(p.signature==='arcade'?STONE:WOOD,trim,s*w*.42,yy*.5,v+.24,.14,yy,.14)
  }
  if(p.signature==='screens'){
    // A winter inn with a lower snow visor and break-up by slim shoji mullions.
    b.as(WOOD,top,0,2.65,front+.23,1.9*x,.16,.62,0,.19)
    b.as(SNOW,villageSnow,0,2.81,front+.23,1.90*x,.14,.65,0,.15)
    for(let i=-4;i<=4;i++)b.as(WOOD,trim,i*x*.17,1.72,front+.225,.048,1.23,.02)
  }
  if(p.signature==='timberFrame'||p.signature==='cross'){
    for(const s of [-1,1])b.as(WOOD,trim,s*x*.68,y-1.0,front+.085,.14,1.93,.09,0,0,s*.51)
    b.as(WOOD,trim,0,y-.29,front+.09,2*x,.11,.1)
  }
  if(p.signature==='dormers'||(p.signature==='hotel'&&tag==='hotel')){
    const n=tag==='hotel'?4:2
    for(let i=0;i<n;i++){
      const xx=(i/(n-1)*2-1)*x*.59,yy=y+.9,v=z-.78
      b.as(WOOD,trim,xx,yy,v,1.55,1.55,1.46)
      villageWindow(b,xx,yy,v+.74,.75,.84,0,trim,seed+i+71,detail)
      for(const s of [-1,1])b.as(SNOW,villageSnow,xx+s*.41,yy+.94,v,1.01,.16,1.66,0,0,-s*.43)
    }
  }
  if(p.signature==='oculus'){
    b.add(new T.CircleGeometry(.58,16),'#596575',0,y+.66,front+.03)
    b.add(new T.CircleGeometry(.47,16),'#d8b879',0,y+.66,front+.05)
    b.as(WOOD,trim,0,y+.66,front+.075,.87,.053,.06).as(WOOD,trim,0,y+.66,front+.075,.052,.87,.06)
  }
  if(p.signature.endsWith('Glass')){
    // A glazed wind lobby, with angled cold reflections and a warm door.
    for(const s of [-1,1])villageWindow(b,s*x*.78,2.52,front,.88,1.43,0,'#42535e',seed+s+3,detail)
    b.as(METAL,trim,0,2.08,front+.2,2.02,.10,.29)
  }
  if(p.signature==='basalt')for(const s of [-1,1]){
    b.as(STONE,'#45464b',s*(x-.18),2.02,front+.27,.34,4.02,.61)
    b.as(STONE,'#7b6057',s*x*.52,2.53,front+.135,1.35,.23,.32)
  }
  // Bell tower, a simple open belfry with a real bronze bell and a steep
  // slate spire. An asymmetric porch makes it read from the ski run.
  if(tag==='church'){
    const t=y+3.0,xx=-x*.57,v=z*.40
    b.as(STONE,'#999888',xx,(t+.7)/2,v,2.65,t+.70,2.65)
    for(const a of [-1,1])b.as(WOOD,'#5a5141',xx+a*.95,t+1.18,v,.25,1.65,2.0)
    b.add(new T.CylinderGeometry(.265,.50,.58,12),'#9a7348',xx,t+1.09,v+.20)
    b.add(new T.ConeGeometry(1.98,3.25,4).rotateY(PI/4),top,xx,t+3.36,v)
    b.add(new T.ConeGeometry(.66,1.36,4).rotateY(PI/4),villageSnow,xx,t+4.34,v)
    b.as(METAL,'#8d7356',xx,t+5.25,v,.055,.58,.055).as(METAL,'#8d7356',xx,t+5.38,v,.38,.055,.055)
  }
  const flueY=y+lift*.72+.78,flueX=-.46*x,flueZ=-.48*z
  if(tag!=='church'){
    b.as(STONE,stone,flueX,flueY-.91,flueZ,.55,1.82,.55)
    b.as(STONE,'#555655',flueX,flueY+.018,flueZ,.67,.13,.66)
    b.as(SNOW,villageSnow,flueX,flueY+.09,flueZ,.67,.055,.64)
  }
  return {flue:tag==='church'?null:[flueX,flueY+.11,flueZ],window:[0,1.6,front+.24]}
}
const edgeVillage=x=>x+.39
// A five-row enamel hand letter, cut into the same batch as the plaque.
const signGlyph={
 A:['010','101','111','101','101'],B:['110','101','110','101','110'],C:['011','100','100','100','011'],
 E:['111','100','110','100','111'],H:['101','101','111','101','101'],I:['111','010','010','010','111'],
 K:['101','101','110','101','101'],L:['100','100','100','100','111'],M:['101','111','111','101','101'],
 N:['101','111','111','111','101'],O:['111','101','101','101','111'],R:['110','101','110','101','101'],
 T:['111','010','010','010','010'],Y:['101','101','010','010','010']
}
function plaqueLetters(b,name,y,z){
  const chars=name.toUpperCase().split(''),p=[],idx=[],w=min(.048,1.88/max(1,4*chars.length-1)),h=.052
  chars.forEach((c,j)=>signGlyph[c]?.forEach((row,r)=>[...row].forEach((bit,k)=>{
    if(bit!=='1')return
    const x=(4*j+k-(4*chars.length-2)/2)*w,Y=y+(2-r)*h,i=p.length/3
    p.push(x-w*.44,Y-h*.46,z,x+w*.44,Y-h*.46,z,x-w*.44,Y+h*.46,z,x+w*.44,Y+h*.46,z)
    idx.push(i,i+1,i+2,i+1,i+3,i+2)
  })))
  if(idx.length)b.add(mesh(p,idx),'#eee4d0')
}
// Somebody lives here: split logs along a wall, skis by the door, a lamp and icicles. All of it under the eaves, inside the solid box.
// `eave`: where the roof of a house drips, if not where villageWalls() has it.
function lived(b,{hx,hz,wallH,eave=[hx+.44,wallH+.05],pile=7},tag,seed){
  const rng=random(seed^0x51f3),side=rng()<.5?1:-1,front=hz+.02,z0=-hz*.9,z1=min(-.85,z0+2.6)
  if(tag!=='church'){
    const rows=tag==='hotel'?0:pile+floor(4*rng())
    for(let row=0;row<rows;row++)for(let z=z0+(row%2)*.075;z<z1-.03*row;z+=.15){
      const out=hx+.36+.09*rng(),y=.44+.115*row
      b.bar(['#7c5b3c','#8a6847','#654b36'][floor(3*rng())],.058+.014*rng(),[side*(hx+.04),y,z],[side*out,y,z],.064,7)
    }
    if(rows){
      b.as(WOOD,'#5a4637',side*(hx+.24),.34,(z0+z1)/2,.44,.08,z1-z0+.1)
      for(const z of [z0-.03,z1])b.as(WOOD,'#5a4637',side*(hx+.24),.4+.06*rows,z,.4,.12*rows+.12,.05)
      for(const z of [z0+.2,z1-.2])b.as(WOOD,'#5a4637',side*(hx+.24),.05,z,.3,.55,.08)
      heap(b,side*(hx+.24),.43+.115*rows,(z0+z1)/2,.44,.13,z1-z0)
    }
    if(tag!=='farm')for(let i=0,n=1+floor(3*rng());i<n;i++)skis(b,-side*(.98+.24*i),.02,front+.3,cloth[floor(cloth.length*rng())],.13,0,1.5+.2*rng())
    lantern(b,side*.86,2.12,front+.1)
  }
  if(eave)for(const s of [-1,1])icicles(b,s*eave[0],eave[1],-hz*.95,hz*.95,rng,.42)
}
// ---- The houses of the open villages, modelled in Blender (art/chalets.py) ----
const unpack=(text,Kind)=>new Kind(Uint8Array.from(atob(text),q=>q.charCodeAt(0)).buffer)
const modelOf={home:'chalet',cottage:'chalet',farmhouse:'chalet',bakery:'shop',shop:'shop',farm:'barn',yard:'barn',hotel:'hotel',church:'church'}
const models={}
// One of them in the colours of profile p and stretched to its size; every part keeps its finish, and is darker where little sky reaches it.
function modelled(p,kind,seed,detail){
  const m=CHALETS[kind],[X,Z,Y,lift]=m.size,k=[p.hx/X,(p.wallH+p.lift)/(Y+lift),p.hz/Z],b=new Crafted(),c=new T.Color()
  const {parts,sides,at,shade}=models[kind]??={parts:unpack(m.parts,Uint8Array),sides:unpack(m.sides,Uint8Array),at:unpack(m.position,Int16Array),shade:unpack(m.shade,Uint8Array)}
  for(let i=0,f=0,v=0;i<parts.length;i+=5){
    const end=f+parts[i]+256*parts[i+1],paint=CHALETS.paint[parts[i+3]],when=parts[i+4]&3,skip=when===(detail?2:1),pos=[],color=[],idx=[]
    c.set(p[paint.replace(/[+-]$/,'')]??paint)
    if(paint[0]!=='#')c.multiplyScalar({'-':.8,'+':1.15}[paint.at(-1)]??1)
    for(;f<end;v+=sides[f++])if(!skip){
      for(let j=1,o=pos.length/3;j<sides[f]-1;j++)idx.push(o,o+j,o+j+1)
      for(let q=v;q<v+sides[f];q++){
        const l=.4+.6*shade[q]/255
        pos.push(at[3*q]*CHALETS.step,at[3*q+1]*CHALETS.step,at[3*q+2]*CHALETS.step);color.push(c.r*l,c.g*l,c.b*l)
      }
    }
    if(skip)continue
    const g=new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals()
    if(parts[i+4]&4){
      const h=new T.BufferGeometry().setIndex(idx).setAttribute('position',g.attributes.position.clone()),round=mergeVertices(h);round.computeVertexNormals()
      const n=round.attributes.normal;for(let q=0;q<round.index.count;q++){const w=round.index.getX(q);g.attributes.normal.setXYZ(idx[q],n.getX(w),n.getY(w),n.getZ(w))}
    }
    g.setAttribute('color',new T.Float32BufferAttribute(color,3))
    b.made=parts[i+2];b.add(g,null)
  }
  b.made=0
  // From afar there is no glass to see into: dark, and here and there a lamp behind it.
  for(const [i,[x,y,z,w,h,a]] of m.panes.entries())detail?pane(b,x,y,z,w,h,a):b.add(new T.PlaneGeometry(w,h),(i*7+abs(seed))%5?'#4f5458':'#c9965c',x,y,z,0,a)
  const front=m.front*k[2],side=m.side*k[0],church=kind==='church'
  return {g:b.geo().scale(...k),front,side,flue:church?null:m.flue.map((v,i)=>v*k[i]),window:[0,1.6*k[1],front+.1],
    // The name hangs on the balcony over the door.
    plaque:[3.17*k[1],front+.89*k[2]],lived:{hx:side,hz:front,wallH:p.wallH,pile:2,eave:church||kind==='hotel'?null:[(X+.49)*k[0],(Y+.03-lift*.5/X)*k[1]]}}
}
function plainGroomer(){
  const read=(k,Kind)=>unpack(GROOMER[k],Kind),g=new T.BufferGeometry()
  const shade=read('shade',Uint8Array),tone=read('tone',Uint8Array),n=read('normal',Int8Array),normal=new Float32Array(3*shade.length),color=normal.slice()
  const paint=GROOMER.paint.map(c=>new T.Color(c)),c=new T.Color()
  shade.forEach((v,i)=>{
    const t=floor(i/3);normal.set([n[3*t]/127,n[3*t+1]/127,n[3*t+2]/127],3*i)
    c.copy(paint[tone[t]]).multiplyScalar(.4+.6*v/255).toArray(color,3*i)
  })
  for(const [k,v] of [['position',Float32Array.from(read('position',Int16Array),v=>v*GROOMER.step)],['normal',normal],['color',color]])g.setAttribute(k,new T.BufferAttribute(v,3))
  return g.setIndex([...shade.keys()])
}
function villageGeometry(h,detail){
  const b=new Crafted(),seed=round(h.x*7+h.d*3)
  if(h.tag==='groomer'){
    return {g:detail?groomerForm(seed):plainGroomer()}
  }
  if(h.tag==='lamp'){
    b.as(METAL,villageInk,0,1.53,0,.10,3.06,.10).as(STONE,'#81858c',0,.16,0,.42,.31,.39)
    b.as(METAL,villageInk,0,3.42,0,.31,.12,.28).as(METAL,villageInk,0,3.07,0,.25,.10,.25)
    b.as(LAMP,'#e4b976',0,3.23,0,.21,.24,.22)
    return {g:b.geo(),window:[0,3.23,0]}
  }
  const s=h.scale,p=h.form,{hx,hz,signature}=p,kind=villageModels[h.tag]===p&&modelOf[h.tag],own=kind&&modelled(p,kind,seed,detail)
  if(own){
    b.as(STONE,p.stone,0,(h.base/s+.1)/2,0,2*own.side+.1,.1-h.base/s,2*own.front+.1);b.made=1;b.add(own.g,null);b.made=0
    if(detail)lived(b,own.lived,h.tag,seed)
  }else b.as(STONE,p.stone,0,(h.base/s+.72)/2,0,2*hx+.15,.72-h.base/s,2*hz+.15)
  const accents=own?{flue:own.flue,window:own.window}:villageWalls(b,p,h.tag,seed,detail)
  if(detail&&!own)lived(b,p,h.tag,seed)
  if(h.name&&h.tag!=='church'){
    // Raised, original trade plaque without a font download or world-space
    // text draw. Hotel, bakery and shop have different enamel markings.
    const [y,z]=own?.plaque??[2.43,hz+.21],col=h.tag==='hotel'?'#273f48':h.tag==='bakery'?'#813f39':'#55756b'
    b.as(WOOD,'#444a47',0,y,z+.02,2.30,.53,.095).as(PAINT,col,0,y,z+.078,2.15,.44,.028)
    plaqueLetters(b,h.tag==='hotel'?'RIME HOTEL':h.tag==='bakery'?'BAKERY':'MARKET',y,z+.105)
  }
  return {g:b.geo(),...accents,signature}
}
export function drawVillageHome(batch,h){
  const {g,flue,window}=villageGeometry(h,false),s=h.scale
  batch.add(g.scale(s,s,s),null,h.x,h.y,-h.d,0,h.yaw)
  batch.parts.at(-1).userData.home={...h,kind:'village',flue,window,geometry:()=>villageGeometry(h,true).g}
}
// Roads of packed snow on the drawn snow: worn grey where wheels and boots go, and gone without an edge on either side.
// The colour's fourth number is how much of it there is.
export function villagePathGeometry(c,paths){
  const pos=[],idx=[],colors=[],across=[[-.66,0,1.5],[-.5,.45,1.35],[-.3,.85,.9],[-.1,.7,1.12],[.1,.7,1.12],[.3,.85,.9],[.5,.45,1.35],[.66,0,1.5]],n=across.length
  for(const {a,b,w,role} of paths){
    const dx=b.x-a.x,dd=b.d-a.d,l=hypot(dx,dd),ux=dd/l,ud=-dx/l,over=.45*w,steps=max(2,round((l+2*over)/2.5))
    const tint=new T.Color(role==='street'?'#a9a9a4':role==='square'?'#aea397':'#bcc0c2'),cl=new T.Color(),first=pos.length/3
    for(let i=0;i<=steps;i++){
      const s=-over+(l+2*over)*i/steps,x0=a.x+dx*s/l,d0=a.d+dd*s/l,end=smoothVillage(-over,.35*w,s)*smoothVillage(-over,.35*w,l-s)
      for(const [j,[o,much,pale]] of across.entries()){
        const wave=1+.13*sin(x0*.7+d0*.5+(o<0?0:2.1))+.07*sin(d0*1.9-x0*1.3),x=x0+o*w*wave*ux,d=d0+o*w*wave*ud
        pos.push(x,c.heightAt(x,d)+.07,-d)
        cl.copy(tint).multiplyScalar(pale*(1+.07*sin(x*1.7+j)*sin(d*1.3)));colors.push(min(1,cl.r),min(1,cl.g),min(1,cl.b),much*end)
        if(i&&j){const q=first+i*n+j;idx.push(q-n-1,q-n,q-1,q-n,q,q-1)}
      }
    }
  }
  const g=mesh(pos,idx);g.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  return g
}
