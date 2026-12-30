// Shared baked finishes for buildings. All colours use the scenery's
// existing vertex-colour materials; there are no lamps, texture downloads
// or standalone meshes to render each frame.
import {liftPad} from './lift-pad-finish.js'
import * as T from 'three'
import {PI} from './mesh.js'
import {random} from './trails.js'
import {Crafted,heap,icicles,pane,WOOD,SNOW,METAL,PANEL,CONCRETE,RUBBER,GRILLE,PAINT,LAMP,OFFICE,MILKY,RIMED,TAPE,padding} from './homestead.js'
const {abs,min,max,sin,cos,hypot,atan2,round,floor,sqrt,sign}=Math

function painted(g,paint){
  const p=g.attributes.position,colors=new Float32Array(3*p.count)
  const c=new T.Color()
  for(let i=0;i<p.count;i++)paint(c,p.getX(i),p.getY(i),p.getZ(i)).toArray(colors,3*i)
  g.setAttribute('color',new T.BufferAttribute(colors,3))
  return g
}

export function wornPanel(b,base,x,y,z,w,h,d,seed=0){
  const color=new T.Color(base),primer=new T.Color('#879199')
  const g=painted(new T.BoxGeometry(w,h,d), (c,u,v,t)=>{
    const salt=(Math.sin(x*.34+u*4+v*2+t+seed)*.5+.5)
    return c.copy(color).lerp(primer,.09+salt*.13+(.5-v/h)*.08).multiplyScalar(1.10+v/h*.19)
  })
  b.add(g,null,x,y,z)
}

// Five shared cross-sections create a softly slumping snow edge. The
// ridge is recessed below the old roof box envelope, never above it.
export function snowLoad(b,base,x,y,z,w,h,d,tilt=0,seed=0){
  const position=[],index=[],color=new T.Color(base)
  const xs=[-.5,0,.5],zs=[-.5,-.24,.04,.29,.5]
  for(let j=0;j<zs.length;j++){
    for(let i=0;i<3;i++){
      const u=xs[i],v=zs[j],wave=.5+.5*Math.sin(j*1.9+i*.87+seed)
      const left=i===0?.055*wave:0,right=i===2?.055*wave:0
      const y0=(i===1?.5-.09*wave:.16+.30*wave)*h
      position.push((u+left-right)*w,y0,v*d)
    }
    position.push(-w/2,-h/2,zs[j]*d,w/2,-h/2,zs[j]*d)
  }
  const quad=(a,b,c,d)=>index.push(a,b,d,b,c,d)
  for(let j=0;j<4;j++){
    const a=5*j,q=a+5
    quad(a,q,q+1,a+1);quad(a+1,q+1,q+2,a+2)
    quad(a+3,q+3,q,a);quad(a+2,q+2,q+4,a+4)
  }
  index.push(3,0,1,3,1,4,4,1,2,23,21,20,23,24,21,24,22,21)
  const g=new T.BufferGeometry().setIndex(index).setAttribute('position',new T.Float32BufferAttribute(position,3))
  g.computeVertexNormals()
  b.add(painted(g,(c,u,v)=>c.copy(color).multiplyScalar(.90+.12*(v/h+.5)+.045*(.5-u/w))),null,x,y,z,0,0,tilt)
}

// Window reflection is cool at the top; a warm gradient and subtly uneven
// bays read as a lit interior without light leaking onto the piste.
export function glazing(b,x,y,z,w,h,yaw=0,lit=false,seed=0){
  const blue=new T.Color(['#335465','#435970','#274459','#547384'][seed%4])
  const sky=new T.Color('#87aebf'),warm=new T.Color('#ce9c60')
  const g=painted(new T.PlaneGeometry(w,h,2,1),(c,u,v)=>{
    const n=u/w+.5,t=v/h+.5
    const reflection=t*(.27+n*.27)
    const amber=lit?Math.max(0,(1-t)*(.86-n*.4)):.08*(1-t)
    return c.copy(blue).lerp(sky,reflection).lerp(warm,amber)
  })
  b.add(g,null,x,y,z,0,yaw)
}

// Original refuge trail plaques: coloured enamel, a hand-set mountain mark
// and one/two/three pips. Thin front faces stay within the building envelope.
export function refugePlaque(b,x,y,z,paint,number){
  b.block('#263643',x,y,z,.94,.43,.065).block(paint,x,y,z+.035,.87,.36,.025)
  const mark=new T.BufferGeometry()
  mark.setAttribute('position',new T.Float32BufferAttribute([
    -.29,-.09,.055,-.17,.11,.055,-.07,-.09,.055,
    -.17,-.09,.055,-.049,.067,.055,.041,-.09,.055
  ],3));mark.setIndex([0,2,1,3,5,4])
  b.add(mark,'#fbf0cd',x,y,z)
  for(let i=0;i<number;i++)b.add(new T.PlaneGeometry(.036,.088),'#fbf0cd',x+.10+i*.067,y-.005,z+.055)
}

// ---- The lift stations from a few metres off, on High and Ultra only. Each
// takes the place of the plain one in the same draw (gondola-view.js,
// chairlift.js): same pad, same openings, nothing new where people walk.
const steelwork='#46586a',galvanised='#98a4ae',iron='#253647',pour='#8b9298',hazard='#e3b21c',black='#1b1f24'
// A sheet of settled snow over any roof: `at(x,z)` the roof under it, `thick`
// how much lies there. It rounds off to a lip that hangs a hand over the edge.
export function snowSheet(b,w,d,at,thick,rng,nx=16,nz=20){
  const pos=[],idx=[],p=rng()*9,q=rng()*9,W=nx+3,line=(n,l)=>[-1,...Array.from({length:n+1},(_,i)=>i/n*2-1),1].map((t,i,a)=>({t:t*l/2,rim:i===0||i===a.length-1}))
  const X=line(nx,w),Z=line(nz,d)
  for(const z of Z)for(const x of X){
    const e=min(w/2-abs(x.t),d/2-abs(z.t)),k=min(1,e/.42),rise=.48+.52*sqrt(1-(1-k)**2),low=x.rim||z.rim
    const wave=1+.13*sin(x.t*1.3+p)*sin(z.t*.9+q)+.06*sin(x.t*3.1+z.t*2.3+q),lip=e<.01?.05+.035*sin((x.t+z.t)*2.7+p):0
    const u=x.t+(abs(x.t)>w/2-.01?sign(x.t)*(low?lip-.05:lip):0),v=z.t+(abs(z.t)>d/2-.01?sign(z.t)*(low?lip-.05:lip):0)
    pos.push(u,at(x.t,z.t)+(low?-.045:thick(x.t,z.t)*rise*wave),v)
  }
  for(let j=0;j<Z.length-1;j++)for(let i=0;i<W-1;i++){const a=j*W+i;idx.push(a,a+W,a+1,a+1,a+W,a+W+1)}
  const g=new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.computeVertexNormals()
  b.made=SNOW;b.add(g,'#edf3ff');b.made=0
}
// Two pipes on posts through `points` [x,y,z], every post bolted down through a plate.
function railing(b,points,h=1.05,paint=galvanised){
  for(let i=1;i<points.length;i++){
    const [a,e]=[points[i-1],points[i]],l=hypot(e[0]-a[0],e[2]-a[2]),n=max(1,round(l/1.45)),p=(t,y)=>[a[0]+(e[0]-a[0])*t,a[1]+(e[1]-a[1])*t+y,a[2]+(e[2]-a[2])*t]
    b.made=PAINT
    for(const y of [h,h*.52])b.bar(paint,.024,p(0,y),p(1,y),.024,6)
    for(let k=i>1?1:0;k<=n;k++){const q=p(k/n,0);b.bar(paint,.022,q,p(k/n,h),.022,6);b.as(METAL,galvanised,q[0],q[1]+.008,q[2],.13,.016,.13)}
    b.made=0
  }
}
const bolt=(b,x,y,z,r=.026,h=.03)=>{b.made=METAL;b.add(new T.CylinderGeometry(r,r,h,6),galvanised,x,y,z);b.made=0}
// A rolled-steel post, web and two flanges, on a plate held by four nuts.
function column(b,x,z,y0,y1,paint=steelwork,w=.22,plate=true){
  const y=(y0+y1)/2,h=y1-y0
  b.as(PAINT,paint,x,y,z,.05,h,w-.04)
  for(const s of [-1,1])b.as(PAINT,paint,x,y,z+s*(w/2-.015),w,h,.03)
  if(!plate)return
  b.as(METAL,galvanised,x,y0+.015,z,w+.18,.03,w+.18)
  for(const s of [-1,1])for(const t of [-1,1])bolt(b,x+s*(w/2+.045),y0+.045,z+t*(w/2+.045))
}
// The gondola station. Its own frame: x across, toward the piste, y over the
// deck, z along, `Z(u)` for u metres from the wheel toward the line.
export function stationForm({W,L,mid,u0,u1,dir,hang,wheel:R,half:G,mouth,paint,gate,seed}){
  const b=new Crafted(),rng=random(seed),Z=u=>-dir*u,box=(f,c,x,y,u,w,h,l,rz=0,rx=0)=>b.as(f,c,x,y,Z(u),w,h,l,0,rx,0,rz)
  const top=hang,Wr=W/2+.9,crown=top+2.22,eave=top+1.55,arc=x=>crown-(crown-eave)*(x/Wr)**2,side=W/2-.15,ends=[u0+.15,u1-.1],frames=[u0+.3,mid,u1-.3]
  // The pad: poured, with a steel nosing along its edge that skis have dented.
  box(CONCRETE,pour,0,-1.6,mid,W,3.2,L)
  for(const s of [-1,1])box(METAL,'#7f8b94',s*(W/2+.015),-.06,mid,.05,.13,L+.06)
  for(const u of [u0,u1])box(METAL,'#7f8b94',0,-.06,u+(u===u0?-.015:.015),W+.06,.13,.05)
  for(const s of [-1,1]){
    // Mats in lengths, a drain between them and the cabins, and the painted edge people wait behind.
    const n=8,l=(L-2.5)/n
    for(let k=0;k<n;k++)box(RUBBER,'#262b30',s*(G+1.75),.022,mid+1-(L-2.5)/2+(k+.5)*l,2.5,.05,l-.03)
    box(GRILLE,'#5d676f',s*(G+.36),.012,mid+1,.12,.03,L-2.5);box(PAINT,hazard,s*(G+.5),.035,mid+1,.12,.02,L-2.5)
    // The rail a cabin's grip runs on, hung from the rafters, and the tyres that drive it.
    box(PAINT,steelwork,s*G,top+.12,mouth/2,.1,.16,mouth);box(PAINT,iron,s*G,top+.40,mouth/2+3,.16,.20,mouth-6)
    for(const u of [mouth-.5,mouth-5.5,mouth-10.5,4.4])for(const e of [-.14,.14])b.made=METAL,b.bar(galvanised,.018,[s*(G+e),top+.46,Z(u)],[s*(G+e*2.4),arc(G+e*2.4)-.2,Z(u)],.018,5),b.made=0
    let k=0
    for(let u=6.6;u<mouth-.3;u+=.75,k++){
      b.made=RUBBER;b.add(new T.CylinderGeometry(.17,.17,.13,14).rotateZ(PI/2),black,s*G,top+.27,Z(u));b.made=METAL
      b.add(new T.CylinderGeometry(.085,.085,.145,8).rotateZ(PI/2),'#a3adb4',s*G,top+.27,Z(u));b.made=0
      // Belt from one tyre to the next, under a yellow guard on every third pair.
      if(k%3)box(PAINT,black,s*(G-.12),top+.27,u-.37,.03,.07,.75)
      else box(PAINT,hazard,s*(G-.13),top+.27,u-.37,.06,.2,.86)
      if(k%5===2)box(PAINT,paint,s*(G-.30),top+.42,u,.34,.2,.24),box(GRILLE,iron,s*(G-.48),top+.42,u,.02,.16,.2)
    }
  }
  box(CONCRETE,pour,0,.35,mid+.5,2*G-2.6,.7,L-4)
  // On the island: a cable tray, a grit bin, what the crew need every day.
  box(METAL,'#6d7a83',.6,.74,mid+.5,.3,.07,L-5);box(PAINT,hazard,-.7,.98,mid+4,.95,.55,.62);box(PAINT,hazard,-.7,1.29,mid+4,1.02,.07,.7,0,.05)
  for(const k of [0,1,2])b.made=PAINT,b.add(new T.ConeGeometry(.13,.42,10,1,true),'#e2551f',-.9+.02*k,.93+.07*k,Z(mid-3)),b.made=0
  b.made=0;b.bar('#8a6242',.017,[.9,.72,Z(mid+3.6)],[1.0,2.05,Z(mid+3.9)],.017,5);b.as(PAINT,'#c8452c',.89,.84,Z(mid+3.57),.36,.38,.03,0,-.2)
  // Bullwheel: a deep rim lined in black, eight arms, the shaft and its bearing.
  b.made=METAL
  b.add(new T.CylinderGeometry(R+.1,R+.1,.1,40,1,true),'#59656f',0,top+.17,0).add(new T.CylinderGeometry(R+.1,R+.1,.1,40,1,true),'#59656f',0,top-.07,0)
  b.add(new T.CylinderGeometry(R-.02,R-.02,.16,40,1,true),black,0,top+.05,0)
  for(const y of [.22,-.12])b.add(new T.RingGeometry(R-.2,R+.1,40).rotateX(y>0?-PI/2:PI/2),'#6d7982',0,top+y,0)
  for(let k=0;k<8;k++){const a=k*PI/4;for(const y of [.17,-.07])b.block('#5d6973',cos(a)*R/2,top+y,sin(a)*R/2,R-.3,.04,.2,0,0,-a);b.block('#4f5b65',cos(a)*R/2,top+.05,sin(a)*R/2,R-.3,.22,.03,0,0,-a)}
  b.add(new T.CylinderGeometry(.62,.62,.42,20),'#59656f',0,top+.05,0).add(new T.CylinderGeometry(.34,.34,1.0,16),galvanised,0,top+.6,0);b.made=PAINT
  b.add(new T.CylinderGeometry(.5,.5,.12,20),hazard,0,top-.2,0);b.made=0
  for(let k=0;k<8;k++){const a=(k+.5)*PI/4;bolt(b,cos(a)*.4,top-.27,sin(a)*.4)}
  b.made=PAINT;b.add(new T.TorusGeometry(G,.07,8,28,PI).rotateX(dir*PI/2),steelwork,0,top+.12,0);b.made=0
  // Drive housing: folded sheet with louvres, a motor at one end, lamps beneath.
  const case_=new T.Shape();[[-1.3,-.25],[-1.2,-.35],[1.2,-.35],[1.3,-.25],[1.3,.25],[1.2,.35],[-1.2,.35],[-1.3,.25]].forEach(([x,y],i)=>i?case_.lineTo(x,y):case_.moveTo(x,y))
  b.made=PANEL;b.add(new T.ExtrudeGeometry(case_,{depth:3.2,bevelEnabled:false}),paint,0,top+1.32,Z(-.2)-1.6);b.made=0
  for(const s of [-1,1])for(const k of [-1,0,1])box(GRILLE,'#37434d',s*1.31,top+1.32,-.2+k*.95,.03,.42,.7),box(METAL,galvanised,s*1.315,top+1.56,-.2+k*.95,.045,.03,.78)
  b.made=PAINT;b.add(new T.CylinderGeometry(.27,.27,.9,14).rotateX(PI/2),'#3f7f9a',0,top+1.3,Z(1.85));b.made=GRILLE;b.add(new T.CylinderGeometry(.285,.285,.2,14).rotateX(PI/2),iron,0,top+1.3,Z(2.3));b.made=0
  // Roof: painted sheet over a ribbed liner, a rafter over every pair of columns.
  for(let i=0;i<8;i++){
    const xa=-Wr+i*Wr/4,xb=xa+Wr/4,x=(xa+xb)/2,y=(arc(xa)+arc(xb))/2,l=hypot(xb-xa,arc(xb)-arc(xa))+.03,tilt=atan2(arc(xb)-arc(xa),xb-xa)
    box(PANEL,paint,x,y,mid,l,.14,L+1.6,tilt);box(PANEL,'#8d999f',x,y-.082,mid,l,.02,L+1.5,tilt)
    for(const u of ends)box(PANEL,paint,x,y-.3,u,l,.46,.3,tilt),box(METAL,galvanised,x,y-.54,u,l,.03,.36,tilt)
    for(const u of frames)box(PAINT,steelwork,x,y-.19,u,l,.2,.05,tilt),box(PAINT,steelwork,x,y-.29,u,l,.025,.2,tilt)
    if(i)box(METAL,'#7b8790',xa,arc(xa)-.15,mid,.08,.12,L+1.2)
  }
  const snow=new Crafted(),deep=.30
  snowSheet(snow,2*Wr+.02,L+1.62,x=>arc(x)+.06,x=>deep+.34*(x/Wr)**2,rng);b.add(snow.geo(),null,0,0,Z(mid))
  for(const s of [-1,1]){
    // Gutter full of ice, brackets, a pipe down behind the last columns.
    b.made=METAL;b.add(new T.CylinderGeometry(.085,.085,L+1.6,8,1,true,PI/2-s*0,PI).rotateX(PI/2),galvanised,s*(Wr+.05),eave-.02,Z(mid));b.made=0
    box(METAL,'#7f8b94',s*(Wr-.03),eave-.02,mid,.04,.2,L+1.6)
    for(let u=u0;u<=u1;u+=1.9)box(METAL,iron,s*(Wr+.05),eave-.11,u,.19,.02,.04)
    icicles(b,s*(Wr+.09),eave-.09,Z(mid)-L/2-.6,Z(mid)+L/2+.6,rng,.5)
    b.made=PAINT;for(const u of [frames[0]+.02,frames[2]-.02]){b.bar(paint,.05,[s*Wr,eave-.08,Z(u)],[s*(side+.19),eave-.6,Z(u)],.05,8).bar(paint,.05,[s*(side+.19),eave-.6,Z(u)],[s*(side+.19),.12,Z(u)],.05,8)}b.made=0
    const yt=arc(side)-.07
    for(const u of frames){
      box(CONCRETE,pour,s*side,.1,u,.52,.22,.52);column(b,s*side,Z(u),.21,yt,steelwork,.24)
      // A knee to the rafter, and the guard round the foot that skis get leaned against.
      b.made=PAINT;b.bar(steelwork,.045,[s*side,yt-1.0,Z(u)],[s*(side-.95),arc(side-.95)-.28,Z(u)],.045,6);b.made=0
      box(PAINT,hazard,s*side,.78,u,.29,.95,.29);for(const y of [.5,.78,1.06])box(PAINT,black,s*side,y,u,.295,.11,.295)
      if(rng()<.8)heap(b,s*(side+.05),.21,Z(u)+.1,.5,.13,.34)
    }
    box(PAINT,steelwork,s*side,3.5,mid,.06,.26,L-.6);for(const e of [-1,1])box(PAINT,steelwork,s*side,3.5+e*.12,mid,.2,.025,L-.6)
    const h=yt-3.72,y=3.68+h/2,run=(L-.6)/12
    for(let i=0;i<12;i++){
      const u=u0+.3+run*(i+.5)
      pane(b,s*(side+.03),y,Z(u),run-.07,h-.04,s*PI/2,MILKY);pane(b,s*(side-.03),y,Z(u),run-.07,h-.04,-s*PI/2,MILKY)
      box(METAL,'#7b8b93',s*side,y,u+run/2,.1,h,.07)
    }
    for(const u of [2,8,15])box(METAL,'#d6dcdf',s*(G+1.6),arc(G+1.6)-.30,u,.34,.08,1.5),box(LAMP,'#ffe9b8',s*(G+1.6),arc(G+1.6)-.345,u,.2,.02,1.36)
    // Along the open edge, but never across the way in; and at the end of the platform.
    if(s<0)railing(b,[[s*(W/2-.12),0,Z(u0+.7)],[s*(W/2-.12),0,Z(u1-.35)],[s*(G+1.45),0,Z(u1-.35)]])
    else{
      railing(b,[[W/2-.12,0,Z(u0+.7)],[W/2-.12,0,Z(gate-1.95)]])
      railing(b,[[W/2-.12,0,Z(gate+1.95)],[W/2-.12,0,Z(u1-.35)],[G+1.45,0,Z(u1-.35)]])
      // Queue lane: one long rail with a turn at its end.
      railing(b,[[G+2.05,0,Z(gate+2.6)],[G+2.05,0,Z(gate+8.2)]],.98,'#3d6f9c')
    }
  }
  // The back wall: sheet below, the staff room's windows, ribbed sheet to the roof; outside, its door.
  const face=dir>0?0:PI,out=u=>Z(ends[0]-u),inn=u=>Z(ends[0]+u)
  box(PANEL,paint,0,.55,ends[0],W,1.1,.3)
  for(let k=0;k<6;k++){
    const x=(k-2.5)*W/6,w=W/6,yt=arc(x)-.3,door=k===4
    box(PANEL,'#c3ccd2',x,(3+yt)/2,ends[0],w,yt-3,.14)
    pane(b,x,2.05,inn(.07),w-.16,1.75,face+PI,OFFICE)
    if(!door){
      pane(b,x,2.05,out(.07),w-.16,1.75,face,OFFICE)
      for(const s of [-1,1])b.as(PAINT,iron,x+s*(w/2-.05),2.05,out(.06),.1,1.9,.2)
      b.as(PAINT,iron,x,2.42,out(.09),w-.16,.05,.06).as(METAL,galvanised,x,1.12,out(.2),w-.1,.04,.24)
      if(rng()<.85)heap(b,x+(rng()-.5)*.3,1.14,out(.2),w*(.5+.4*rng()),.1,.2)
    }else{
      b.as(PAINT,'#c3ccd2',x,1.55,out(.05),w,2.9,.16)
      b.as(PAINT,'#a4401f',x,1.06,out(.19),.98,2.1,.05).as(METAL,'#8f9aa2',x,.22,out(.225),.86,.3,.012).as(METAL,'#d9dde0',x+.38,1.05,out(.24),.03,.22,.06)
      pane(b,x,1.62,out(.222),.42,.5,face,OFFICE)
      for(const s of [-1,1])b.as(PAINT,'#75828c',x+s*.55,1.08,out(.2),.12,2.24,.12)
      b.as(PAINT,'#75828c',x,2.2,out(.2),1.22,.12,.12).as(METAL,iron,x,2.52,out(.3),.34,.07,.26).as(LAMP,'#ffe2a6',x,2.475,out(.32),.24,.03,.16)
      b.as(GRILLE,'#5f6b74',x,-.05,out(.72),1.3,.07,.8).as(METAL,iron,x,.0,out(.3),1.0,.03,.1)
    }
    b.as(PAINT,iron,(k-2.5)*W/6-W/12,2.05,inn(.1),.09,1.9,.1)
  }
  for(const x of [-W/3,-.4])b.as(GRILLE,'#6c7982',x,.56,out(.165),1.15,.5,.03).as(METAL,galvanised,x,.84,out(.18),1.25,.05,.08)
  b.as(PAINT,'#6f7c85',W/2-.62,1.75,out(.24),.62,1.0,.3).as(PAINT,hazard,W/2-.62,1.95,out(.395),.2,.2,.01)
  b.made=METAL;b.bar(galvanised,.028,[W/2-.62,2.25,out(.24)],[W/2-.62,arc(W/2-.62)-.35,out(.16)],.028,6);b.bar(galvanised,.028,[W/2-.62,1.25,out(.24)],[W/2-.62,-.3,out(.2)],.028,6);b.made=0
  for(const s of [0,1])box(PAINT,steelwork,0,s?3.02:1.1,ends[0],W,.08,.34)
  // Inside it: the board that runs the lift, a red button the size of a hand, a horn, an extinguisher.
  box(PAINT,'#59646c',-W/2+1.3,1.6,u0+.46,.72,1.02,.28);b.as(PAINT,'#d42a22',-W/2+1.3,1.85,Z(u0+.62),.1,.1,.05)
  for(let k=0;k<6;k++)b.as(LAMP,['#4fd06a','#ffb43c','#4fd06a'][k%3],-W/2+1.08+(k%3)*.11,1.62-.12*floor(k/3),Z(u0+.605),.035,.035,.012)
  b.made=PAINT;b.add(new T.CylinderGeometry(.08,.08,.46,10),'#c22a20',-W/2+2.1,1.0,Z(u0+.44)).add(new T.CylinderGeometry(.16,.05,.3,10).rotateX(dir*PI/2),'#c9d0d4',W/2-1.2,3.2,Z(u0+.6));b.made=0
  // The mouth, and the board the name hangs on.
  box(PAINT,steelwork,0,top+1.15,ends[1],W+.2,.2,.06);for(const e of [-1,1])box(PAINT,steelwork,0,top+1.15+e*.1,ends[1],W+.2,.025,.26)
  for(let k=0;k<6;k++){const x=(k-2.5)*W/6,h=arc(x)-.3-top-1.25;if(h>.05)box(PANEL,'#c3ccd2',x,top+1.25+h/2,ends[1],W/6,h,.12)}
  box(PAINT,'#f6f8fb',0,top+1.5,u1+.08,4.3,.5,.05);box(PAINT,paint,0,top+1.27,u1+.1,4.3,.06,.03)
  for(const s of [-1,1])box(METAL,iron,s*1.5,top+1.86,u1+.24,.05,.05,.4),box(METAL,iron,s*1.5,top+1.84,u1+.44,.42,.08,.12),box(LAMP,'#ffe9b8',s*1.5,top+1.795,u1+.42,.34,.02,.1)
  heap(b,.3,top+1.75,Z(u1+.08),3.6,.12,.14)
  // The way in from the piste: a worn steel portal bolted to the pad.
  const f=W/2-.03
  for(const u of [gate-1.65,gate+1.65]){
    column(b,f,Z(u),0,2.44,steelwork,.19);box(LAMP,'#ffe6a3',f+.112,1.75,u,.03,.82,.085);box(METAL,iron,f+.1,1.75,u,.02,.9,.14)
  }
  box(PANEL,paint,f+.06,2.61,gate,.32,.56,3.57);box(LAMP,'#fff0c4',f+.07,2.325,gate,.3,.035,3.28)
  for(const e of [-1,1])box(METAL,galvanised,f+.06,2.61+e*.29,gate,.36,.03,3.62)
  heap(b,f+.05,2.9,Z(gate),.42,.2,3.4);icicles(b,f+.22,2.33,Z(gate)-1.6,Z(gate)+1.6,rng,.16)
  box(PAINT,hazard,f-.32,.055,gate,.16,.016,2.7)
  return b.geo()
}
// The chairlift's end stations: a housing over the wheel, on three legs. Same
// supports, same shell; `ground(x,z)` is the snow under it from its foot.
export function terminalForm({paint,ground,grip,feet,rings,deck,name,seed,low}){
  const b=new Crafted(),rng=random(seed),half=rings.map(([y,w,d])=>[y,w/2,d/2])
  // Poured down past the lowest snow round it, a chamfered block with a wet foot.
  const k=.14,w=.825,d=.815,s=new T.Shape();[[-w,-d+k],[-w+k,-d],[w-k,-d],[w,-d+k],[w,d-k],[w-k,d],[-w+k,d],[-w,d-k]].forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y))
  b.made=CONCRETE;b.add(new T.ExtrudeGeometry(s,{depth:1.225-low,bevelEnabled:false}).rotateX(-PI/2),pour,0,low,0);b.made=0
  heap(b,-.5,1.21,.15,.5,.16,1.1);heap(b,.45,1.21,.55,.6,.12,.36)
  for(const [x,z] of feet){
    b.as(METAL,galvanised,x,1.24,z,.44,.03,.40);for(const e of [-1,1])for(const t of [-1,1])bolt(b,x+e*.19,1.27,z+t*.17)
    b.as(RIMED,steelwork,x,(1.24+grip-.32)/2,z,.27,grip-1.56,.25)
    // Bolted flanges where one length was lifted onto the next.
    for(const y of [4.6,8.6])if(y<grip-2){b.as(METAL,galvanised,x,y,z,.37,.05,.35);for(const e of [-1,1])for(const t of [-1,1])bolt(b,x+e*.155,y+.035,z+t*.145,.02)}
    b.as(PAINT,iron,x,grip-1.4,z,.34,.47,.32)
  }
  b.made=RIMED
  for(let i=0;i<3;i++){
    const a=feet[i],e=feet[(i+1)%3]
    for(let y=1.6,f=i%2;y<grip-2.2;y+=2.1,f++){const [p,q]=f%2?[a,e]:[e,a];b.bar(steelwork,.036,[p[0],y,p[1]],[q[0],y+1.95,q[1]],.036,6)}
  }
  // The ladder up its back, hooped from head height.
  for(const e of [-1,1])b.bar(galvanised,.022,[e*.19,1.3,.735],[e*.19,grip+.2,.735],.022,5)
  b.made=METAL;for(let y=1.6;y<grip;y+=.3)b.bar(galvanised,.013,[-.19,y,.735],[.19,y,.735],.013,4);b.made=0
  b.as(PAINT,steelwork,0,grip-.64,0,.72,.24,1.08).as(PANEL,'#6d7982',0,grip-.305,0,1.12,.69,.92)
  for(const e of [-1,1])b.as(GRILLE,iron,e*.565,grip-.3,0,.02,.4,.62)
  // The housing: folded sheet, one ring of eight faces on the next.
  const shell=new Crafted(),ring=([y,w,d,k])=>{const x=w/2,z=d/2;return [[-x,y,-z+k],[-x+k,y,-z],[x-k,y,-z],[x,y,-z+k],[x,y,z-k],[x-k,y,z],[-x+k,y,z],[-x,y,z-k]]},rows=rings.map(ring)
  const pos=[],idx=[]
  for(let j=1;j<rows.length;j++)for(let i=0;i<8;i++){const n=(i+1)%8,o=pos.length/3;pos.push(...rows[j-1][i],...rows[j][i],...rows[j][n],...rows[j-1][n]);idx.push(o,o+1,o+2,o,o+2,o+3)}
  for(const [i,up] of [[0,0],[rows.length-1,1]]){const o=pos.length/3;for(const p of rows[i])pos.push(...p);for(let j=1;j<7;j++)idx.push(...(up?[o,o+j+1,o+j]:[o,o+j,o+j+1]))}
  const g=new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals()
  shell.made=PANEL;shell.add(g,paint);shell.made=0
  const over=(x,z)=>{const u=max(abs(x)/half[2][1],abs(z)/half[2][2]);let j=2;while(j<half.length-1&&u<half[j+1][1]/half[2][1])j++;const [ya,xa]=half[j],[yb,xb]=half[min(j+1,half.length-1)];return j===half.length-1||xa===xb?ya:ya+(yb-ya)*min(1,max(0,(xa/half[2][1]-u)/((xa-xb)/half[2][1])))}
  snowSheet(shell,6.3,5.95,over,()=>.42,rng,12,12)
  // Belt course, gutter lip and ice; louvres, staff windows and the plate behind the name.
  for(const f of [-1,1]){
    shell.as(METAL,galvanised,0,.46,f*3.215,5.36,.07,.06).as(METAL,galvanised,f*3.42,.46,0,.05,.07,5.30)
    icicles(shell,f*3.38,.44,-2.5,2.5,rng,.42);const row=new Crafted();icicles(row,f*3.18,.44,-2.5,2.5,rng,.42);shell.add(row.geo(),null,0,0,0,0,-PI/2)
    shell.as(PAINT,iron,0,name.y,f*3.203,3.27,.75,.046).as(PAINT,iron,f*3.404,name.y,0,.045,.75,3.27)
    for(const e of [-1,1]){
      const yaw=f>0?0:PI
      shell.as(PAINT,iron,e*2.16,.93,f*3.185,.86,.62,.04);pane(shell,e*2.16,.93,f*3.21,.74,.5,yaw,OFFICE);heap(shell,e*2.16,.64,f*3.22,.7,.07,.09)
      shell.as(GRILLE,'#55636d',f*3.40,.93,e*2.18,.04,.56,.78).as(METAL,galvanised,f*3.42,1.23,e*2.18,.05,.03,.84)
    }
  }
  // Underneath, clear of the grips: two floodlights, a hatch, the rim the tyres run on.
  for(const e of [-1,1]){shell.as(METAL,iron,e*1.3,deck-.03,e*2.4,.5,.05,.3).as(LAMP,'#ffe9b8',e*1.3,deck-.06,e*2.4,.42,.015,.22)}
  shell.as(PAINT,'#7b8790',-1.7,deck-.015,-1.9,.8,.03,.8)
  // On the roof, a wind vane mast, kept free of snow.
  shell.made=METAL;shell.bar(galvanised,.02,[1.7,1.8,1.5],[1.7,2.95,1.5],.016,5);shell.made=0;shell.block('#e2551f',1.7,2.9,1.62,.02,.14,.22).as(METAL,iron,1.7,2.72,1.5,.3,.02,.02)
  b.add(shell.geo(),null,0,grip,0)
  return b.geo()
}
// The chair operator's hut: open to the gates on both sides, `low` its plinth's foot.
export function operatorForm({low,seed}){
  const b=new Crafted(),rng=random(seed),boards=['#6c4232','#754a37','#5f392b'],trim='#3f2a20',c=()=>boards[floor(rng()*3)]
  b.as(CONCRETE,pour,0,low/2,0,1.95,-low,1.95).as(WOOD,'#7d6a55',0,.03,0,1.86,.05,1.86).as(RUBBER,'#262b30',.05,.066,0,1.1,.03,1.5)
  for(let k=0;k<5;k++){const y=.1+k*.17;for(const s of [-1,1])b.as(WOOD,c(),0,y,s*.92,1.9,.16,.06).as(WOOD,c(),s*.92,y,0,.06,.16,1.9)}
  for(const s of [-1,1])for(const t of [-1,1])b.as(WOOD,trim,s*.92,1.02,t*.92,.11,2.04,.11)
  for(const s of [-1,1])b.as(METAL,'#a9b4bb',0,.955,s*.93,1.98,.03,.24).as(METAL,'#a9b4bb',s*.93,.955,0,.24,.03,1.98)
  for(const f of [-1,1]){
    pane(b,0,1.51,f*.925,1.7,1.0,f>0?0:PI,OFFICE)
    b.as(PAINT,'#5b6770',0,1.51,f*.95,.06,1.02,.05).as(PAINT,'#5b6770',0,1.99,f*.95,1.76,.07,.06)
    heap(b,f*.35,.97,f*.98,.9,.09,.14)
    // Shutters folded up under the eave on the open sides.
    b.as(PAINT,'#5b6770',f*.93,1.96,0,.06,.08,1.76)
  }
  // The board with its lit keys, the red stop, a radio, and a cup still hot.
  b.as(PAINT,'#3b3f46',-.73,1.08,0,.3,.22,.9,0,0,0,.12).as(PAINT,'#d42a22',-.79,1.21,.2,.09,.05,.09)
  for(let k=0;k<5;k++)b.as(LAMP,['#4fd06a','#ffb43c'][k%2],-.74,1.205,-.32+k*.09,.03,.015,.03)
  b.as(PAINT,black,.85,1.04,-.6,.1,.14,.2);b.made=METAL;b.bar(galvanised,.006,[.85,1.1,-.66],[.85,1.5,-.66],.004,4);b.made=0
  b.made=PAINT;b.add(new T.CylinderGeometry(.04,.034,.1,8),'#d9533a',.86,1.02,.4);b.made=0
  b.as(WOOD,trim,0,2.05,0,2.34,.12,2.34);const roof=new Crafted();snowSheet(roof,2.36,2.36,()=>2.11,()=>.40,rng,8,8);b.add(roof.geo(),null)
  for(const s of [-1,1]){b.as(METAL,galvanised,s*1.18,2.05,0,.03,.09,2.36);icicles(b,s*1.18,2.01,-1.1,1.1,rng,.34)}
  b.as(LAMP,'#ffe2a6',0,1.975,0,.5,.03,.12)
  b.made=METAL;b.bar(iron,.05,[.6,2.1,.6],[.6,2.95,.6],.05,8).add(new T.ConeGeometry(.11,.1,8),iron,.6,3.0,.6);b.made=0
  return b.geo()
}
// Rails either side of the chairlift's queue and mats to stand on at its
// gates, on the snow as it lies. In the run's own metres; `side` is the way
// the queue goes from the station.
export function queueForm(b,x0,z0,side,ground){
  const on=(u,v)=>{const x=x0+side*u,z=z0-v;return [x,ground(x,z),z]}
  for(const v of [-1.95,2.45]){
    const pts=[];for(let u=4.4;u<=13;u+=1.72)pts.push(on(u,v))
    railing(b,pts,1.0,'#3d6f9c')
  }
  // Three mats down to the line, each lying as the snow under it lies.
  for(let k=0;k<3;k++){
    const pos=[],at=[],idx=[],N=8,z=(k-1)*1.4
    for(let i=0;i<=N;i++)for(const v of [-.62,0,.62]){const [x,y,q]=on(1.05+i*.28,z+v);pos.push(x,y+.06,q);at.push(v,i*.28,0)}
    for(let i=0;i<N;i++)for(const a of [i*3,i*3+1])idx.push(a,a+3,a+1,a+1,a+3,a+4)
    const g=new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals()
    if(g.attributes.normal.getY(0)<0){for(let i=0;i<idx.length;i+=3)[idx[i],idx[i+1]]=[idx[i+1],idx[i]];g.setIndex(idx);g.computeVertexNormals()}
    b.made=RUBBER;b.add(g,'#262b30');b.made=0;g.setAttribute('craftAt',new T.Float32BufferAttribute(at,3))
  }
}
// ---- The line between them.
// A tower: tube or lattice, standing on `top` (its foundation), the middle of
// its crossarm at `y`, `reach` metres long either way. Ladder up one side,
// a walkway to the wheels. `front` is where its number plate hangs.
// The older resorts still have lattice masts.
export const latticed=new Set(['kestrel','boreal','cairn','vambril','thimbrake'])
export function pylonForm({top,y,reach,r0,r1,lattice,seed,climb=1,paint='#5a6874',pad=null,arm=.36,deep=.5}){
  const b=new Crafted(),rng=random(seed),h=y-arm/2-top,at=t=>r0+(r1-r0)*t,mast=new Crafted()
  // The plate it stands on and its ring of nuts, in a collar of blown snow.
  b.made=METAL;b.add(new T.CylinderGeometry(r0+.17,r0+.17,.05,lattice?4:18).rotateY(PI/4),galvanised,0,top+.025,0);b.made=0
  for(let k=0;k<12;k++){const a=k*PI/6,r=lattice?r0+.02:r0+.09;if(!lattice||k%3)bolt(b,cos(a)*r,top+.075,sin(a)*r,.032,.06)}
  heap(b,(rng()-.5)*.2,top-.02,.1,r0*2.5,.22,r0*2.2)
  if(lattice){
    // Four angles leaning in, crossed on every face, a frame at each joint.
    const n=round(h/1.35),leg=t=>at(t)*.86,beam=(p,q,w)=>{b.made=RIMED;b.bar(paint,w,p,q,w,4);b.made=0}
    for(const s of [-1,1])for(const t of [-1,1])beam([s*leg(0),top,t*leg(0)],[s*leg(1),top+h,t*leg(1)],.062)
    for(let k=0;k<n;k++){
      const a=leg(k/n),e=leg((k+1)/n),u=top+h*k/n,v=top+h*(k+1)/n
      for(const s of [-1,1]){
        beam([-s*a,u,s*a],[s*e,v,s*e],.026);beam([s*a,u,s*a],[-s*e,v,s*e],.026)
        beam([s*a,u,-s*a],[s*e,v,s*e],.026);beam([s*a,u,s*a],[s*e,v,-s*e],.026)
        beam([-e,v,s*e],[e,v,s*e],.03);beam([s*e,v,-e],[s*e,v,e],.03)
      }
    }
  }else{
    b.made=RIMED;b.add(new T.CylinderGeometry(r1,r0,h,18,1,true),paint,0,top+h/2,0);b.made=0
    // Lengths of tube, flange to flange.
    for(const t of h>11?[.34,.68]:[.5]){
      const r=at(t),v=top+h*t
      b.made=METAL;for(const e of [-1,1])b.add(new T.CylinderGeometry(r+.10,r+.10,.045,18),galvanised,0,v+e*.026,0);b.made=0
      for(let k=0;k<12;k++)bolt(b,cos(k*PI/6)*(r+.055),v,sin(k*PI/6)*(r+.055),.02,.15)
    }
  }
  // Ladder on brackets, hooped above head height, up to the walkway.
  const lx=t=>climb*(at(t)*(lattice?.9:1)+.22),from=2.3,to=y+.2-top
  for(const e of [-.19,.19]){mast.made=METAL;mast.bar(galvanised,.02,[lx(from/h),top+from,e],[lx(1),top+to,e],.02,5)}
  for(let v=from+.2;v<to;v+=.3)mast.bar(galvanised,.012,[lx(v/h),top+v,-.19],[lx(v/h),top+v,.19],.012,4)
  for(let v=from+.6;v<h;v+=2.1)for(const e of [-.19,.19])mast.as(METAL,galvanised,lx(v/h)-climb*.12,top+v,e,.26,.04,.03)
  for(let v=from+2.2;v<to-.4;v+=1.15){mast.made=METAL;mast.add(new T.TorusGeometry(.34,.011,3,10,PI).rotateZ(-PI/2).rotateX(PI/2).rotateY(climb>0?0:PI),galvanised,lx(v/h)+climb*.02,top+v,0)}
  mast.made=METAL;for(const a of [-1,0,1])mast.bar(galvanised,.009,[lx((from+2.2)/h)+climb*(.02+.34*cos(a)),top+from+2.2,.34*sin(a)],[lx(1)+climb*(.02+.34*cos(a)),top+to-.4,.34*sin(a)],.009,3)
  mast.made=0;b.add(mast.geo(),null)
  // Crossarm: a welded box, stiffened over the mast, end plates bolted on, snow along it.
  b.as(RIMED,paint,0,y,0,reach*2,arm,deep)
  for(const s of [-1,1]){
    b.as(METAL,galvanised,s*reach,y,0,.03,arm+.09,deep+.09);for(const u of [-1,1])for(const v of [-1,1])b.as(METAL,'#6d7982',s*(reach+.02),y+u*(arm/2-.0),v*deep/2,.03,.04,.04)
    for(const f of [-1,1])b.as(RIMED,paint,s*(r1+.2),y-arm/2-.24,f*r1*.6,.42,.5,.03,0,0,0,s*.75)
    heap(b,s*reach*.52,y+arm/2-.02,0,reach*(.62+.25*rng()),.16,deep*1.02)
  }
  icicles(b,.3,y-arm/2,-deep/2,deep/2,rng,.3)
  const drip=new Crafted();icicles(drip,deep/2-.03,y-arm/2,-min(reach*.8,1.9),min(reach*.8,1.9),rng,.26);b.add(drip.geo(),null,0,0,0,0,-PI/2)
  // Walkway: grating either side of the arm, a rail along its outer edge.
  // Shorter than the arm: where the line runs aslant its corners come nearest the hangers.
  const walk=reach-.18
  for(const f of [-1,1]){
    const z=f*(deep/2+.30)
    b.as(GRILLE,'#77848d',0,y+.02,z,walk*2-.1,.04,.52).as(METAL,galvanised,0,y+.05,z+f*.26,walk*2-.1,.1,.02)
    for(let x=-walk+.3;x<walk;x+=(walk*2-.6)/4)b.as(METAL,galvanised,x,y-.03,z-f*.05,.05,.05,.56)
    railing(b,[[-walk+.08,y+.04,z+f*.24],[walk-.08,y+.04,z+f*.24]],.86)
  }
  // Mattress round the foot, strapped on (quilting.js).
  if(pad){
    const [v0,v1,w]=pad
    if(!liftPad(b,w*1.07,v0,v1,seed*.317+.21)){padding(b,w*1.07,v0,v1,seed*.317+.21);heap(b,0,v1-.02,.02,w*1.7,.14,w*1.7)}
  }
  return b.geo()
}
// What holds a train of wheels under a rope: a main beam, two rockers and the
// guard that catches a rope that jumps. `pts` are the wheels' middles.
export function wheelCarriage(b,pts,arm,side){
  // From the uphill end, or the guard would land on the hangers' side.
  if(pts[3][2]<pts[0][2])pts=[...pts].reverse()
  const mid=(a,e)=>[(a[0]+e[0])/2,(a[1]+e[1])/2,(a[2]+e[2])/2],plate=(a,e,x,drop,h,grow)=>{const m=mid(a,e),l=hypot(e[0]-a[0],e[1]-a[1],e[2]-a[2]),yaw=atan2(e[0]-a[0],e[2]-a[2]);b.as(RIMED,'#6c7a85',m[0]+x*cos(yaw),m[1]-drop,m[2]-x*sin(yaw),.022,h,l+grow,0,-atan2(e[1]-a[1],hypot(e[0]-a[0],e[2]-a[2])),yaw)}
  for(const x of [-.085,.085]){plate(pts[0],pts[1],x,.03,.10,.22);plate(pts[2],pts[3],x,.03,.10,.22);plate(mid(pts[0],pts[1]),mid(pts[2],pts[3]),x,.13,.13,.24)}
  const m=mid(pts[0],pts[3]);b.as(RIMED,'#5a6874',m[0],(m[1]-.12+arm)/2,m[2],.15,max(.08,m[1]-.10-arm),.22)
  plate(pts[0],pts[3],-side*.19,-.12,.03,.3)
}
// ---- The button and T-bar line, in the run's own metres.
// An end of it: the mast at x,z on snow at `g`, its rope at `y` round a wheel `r` wide (the wheel itself
// turns, and is the caller's), the winch over it at the bottom, the crew's hut 2.6 m to the -x side.
export function dragEndForm(b,{x,g,z,y,r,paint,seed,ground,winch}){
  const rng=random(seed),hx=x-2.6
  b.made=RIMED;b.bar(steelwork,.2,[x,g-.3,z],[x,y-.16,z],.16,16);b.made=0
  b.made=METAL;b.add(new T.CylinderGeometry(.33,.33,.04,16),galvanised,x,g+.05,z)
  for(const v of [g+3.4,y-1.1])for(const e of [-1,1])b.add(new T.CylinderGeometry(.265,.265,.035,16),galvanised,x,v+e*.02,z);b.made=0
  for(let k=0;k<10;k++){const a=k*PI/5;for(const v of [g+3.4,y-1.1])bolt(b,x+cos(a)*.235,v,z+sin(a)*.235,.016,.12)}
  // Under the wheel its bearing, and hoops that keep a loose rope off a skier's head.
  b.made=PAINT;b.add(new T.CylinderGeometry(.26,.2,.22,14),iron,x,y-.2,z);b.made=METAL
  b.add(new T.TorusGeometry(r+.2,.022,6,32).rotateX(PI/2),hazard,x,y-.16,z)
  for(let k=0;k<4;k++){const a=k*PI/2+PI/4;b.bar(galvanised,.018,[x+cos(a)*.2,y-.24,z+sin(a)*.2],[x+cos(a)*(r+.2),y-.16,z+sin(a)*(r+.2)],.018,5)}
  b.made=0
  if(winch){
    // Gearbox on the shaft, the motor lying beside it, its fan behind louvres, the brake with a yellow guard.
    b.made=PAINT;b.add(new T.CylinderGeometry(.3,.34,.3,16),paint,x,y+.27,z).add(new T.CylinderGeometry(.2,.2,.12,12),iron,x,y+.48,z)
    b.add(new T.CylinderGeometry(.19,.19,.62,16).rotateX(PI/2),paint,x,y+.36,z-.58);b.made=0
    for(let k=0;k<7;k++)b.as(METAL,'#6d7a83',x,y+.36,z-.36-k*.075,.44,.4,.018)
    b.as(GRILLE,iron,x,y+.36,z-.905,.3,.3,.04).as(PAINT,hazard,x+.02,y+.36,z-.2,.5,.42,.1).as(PAINT,black,x+.25,y+.3,z-.55,.12,.16,.2)
    heap(b,x,y+.53,z-.4,.5,.17,1.0)
    b.made=RUBBER;b.bar(black,.018,[x+.25,y+.24,z-.55],[x+.2,y-.6,z-.12],.018,5).bar(black,.018,[x+.19,y-.6,z-.1],[x+.215,g+2.5,z-.08],.018,5);b.made=0
  }else heap(b,x,y+.09,z,.6,.16,.6)
  icicles(b,x+.05,y-.32,z-.2,z+.2,rng,.22)
  // The crew's hut, as the chairlift's, on snow that slopes away under it.
  const low=min(...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>ground(hx+u*1.05,z+v*1.05)))-g-.4
  const hut=operatorForm({low:min(-.35,low/1.1),seed:seed+5});b.add(hut.scale(1.1,1.12,1.1),null,hx,g+.02,z)
  // The red button by the track, its lamp lit while the lift runs, under a little roof.
  const px=x-.75,pz=z+1.25,pg=ground(px,pz)
  b.made=PAINT;b.bar(hazard,.04,[px,pg-.3,pz],[px,pg+1.15,pz],.04,8);b.made=0
  b.as(PAINT,hazard,px,pg+1.25,pz,.2,.28,.13).as(PAINT,iron,px,pg+1.41,pz+.02,.27,.02,.2).as(LAMP,'#4fd06a',px,pg+1.33,pz+.068,.035,.035,.01)
  b.made=PAINT;b.add(new T.CylinderGeometry(.045,.04,.05,10).rotateX(PI/2),'#d42a22',px,pg+1.22,pz+.085);b.made=0
  heap(b,px,pg+1.41,pz+.02,.27,.08,.2)
  // The floodlight on the mast.
  b.as(PAINT,iron,x+.3,g+4.72,z,.3,.12,.22).as(LAMP,'#ffe2a6',x+.32,g+4.65,z,.22,.03,.16)
}
// A mast along it: flanged tube, step irons to a railed walk, a rocker for the wheels at each end.
export function dragMastForm(b,{x,g,z,y,r}){
  b.made=RIMED;b.bar('#98a4ae',.17,[x,g-.3,z],[x,y+.42,z],.13,14);b.made=METAL
  b.add(new T.CylinderGeometry(.29,.29,.04,14),galvanised,x,g+.06,z);for(const e of [-1,1])b.add(new T.CylinderGeometry(.225,.225,.03,14),galvanised,x,g+3.3+e*.017,z);b.made=0
  for(let k=0;k<8;k++){const a=k*PI/4;bolt(b,x+cos(a)*.195,g+3.3,z+sin(a)*.195,.013,.1)}
  b.made=METAL;for(let v=g+2.75,k=0;v<y+.2;v+=.32,k++)b.bar(galvanised,.012,[x,v,z-.1],[x+(k%2?.24:-.24),v,z-.15],.012,4);b.made=0
  for(const e of [-.2,.2])b.as(RIMED,'#98a4ae',x,y+.4,z+e,2.6,.10,.07)
  for(const s of [-1,-.34,.34,1])b.as(RIMED,'#98a4ae',x+s*1.26,y+.4,z,.06,.07,.46)
  b.as(GRILLE,'#77848d',x,y+.47,z,2.3,.03,.34)
  for(const e of [-1,1])railing(b,[[x-1.22,y+.48,z+e*.3],[x+1.22,y+.48,z+e*.3]],.72,galvanised)
  for(const s of [-1,1]){
    for(const e of [-.06,.06])b.as(RIMED,'#6c7a85',x+s*r+e,y+.17,z,.02,.13,1.15)
    b.as(METAL,'#5a6874',x+s*r,y+.30,z,.14,.18,.2).as(PAINT,hazard,x+s*(r+.11),y+.02,z,.02,.1,1.05)
  }
  heap(b,x,y+.49,z,1.9,.1,.34)
}
// The lanes below it: tape on round posts, and a pair of gates with a reader's green light.
export function dragMazeForm(b,{fences,gate:[gx,gd]},ground,blue){
  for(const [x0,d0,x1,d1] of fences){
    const l=hypot(x1-x0,d1-d0),n=max(1,round(l/1.3)),at=t=>{const x=x0+(x1-x0)*t,z=-(d0+(d1-d0)*t);return [x,ground(x,z),z]}
    for(let k=0;k<=n;k++){
      const [x,y,z]=at(k/n);b.made=PAINT
      b.bar(blue,.03,[x,y-.2,z],[x,y+1.0,z],.03,8).add(new T.SphereGeometry(.042,8,5),black,x,y+1.02,z);b.made=RUBBER
      b.add(new T.CylinderGeometry(.13,.16,.07,10),black,x,y+.03,z);b.made=0
      if(k===n)continue
      const q=at((k+1)/n),pos=[],idx=[]
      for(let i=0;i<=6;i++)for(const v of [.46,.63,.8]){const t=i/6;pos.push(x+(q[0]-x)*t+.02*sin(t*7+v*4)*sin(PI*t),y+(q[1]-y)*t+v-.05*sin(PI*t),z+(q[2]-z)*t+.02*sin(t*6)*sin(PI*t))}
      for(let i=0;i<6;i++)for(const a of [i*3,i*3+1])idx.push(a,a+3,a+1,a+1,a+3,a+4)
      for(const back of [0,1]){
        const g=new T.BufferGeometry().setIndex(back?idx.flatMap((_,i)=>i%3?[]:[idx[i],idx[i+2],idx[i+1]]):idx).setAttribute('position',new T.Float32BufferAttribute(pos,3))
        g.computeVertexNormals();b.made=TAPE;b.add(g,blue);b.made=0
      }
    }
  }
  for(const s of [-1,1]){
    const x=gx+s*.62,z=-gd,y=ground(x,z)
    b.made=METAL;b.bar(galvanised,.045,[x,y-.2,z],[x,y+.8,z],.045,10).add(new T.CylinderGeometry(.11,.11,.03,10),galvanised,x,y+.04,z)
    b.bar(galvanised,.02,[x,y+.78,z],[x-s*.52,y+.78,z],.02,6).bar(galvanised,.02,[x,y+.5,z],[x-s*.52,y+.5,z],.02,6).bar(galvanised,.02,[x-s*.52,y+.5,z],[x-s*.52,y+.78,z],.02,6);b.made=0
    b.as(PAINT,iron,x,y+.98,z,.16,.38,.13).as(LAMP,'#4fd06a',x,y+1.08,z-.067,.07,.05,.01).as(LAMP,'#4fd06a',x,y+1.08,z+.067,.07,.05,.01).as(PAINT,black,x,y+.95,z+.067,.1,.1,.01)
    heap(b,x,y+1.16,z,.17,.06,.14)
  }
}
