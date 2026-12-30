// What stands beside one piste and beside no other on its mountain (piste-looks.js `by`, and its own kind of `fence`):
// hay barns, ice blocks, birches, a stone wall. scenery.js plans it with its other props, so it is solid and
// clear of the lifts and the piste, and bakes it into the section's one mesh: no draw call of its own.
import * as T from 'three'
import {loft} from './mesh.js'
import {propFinish} from './furniture-form.js'
import {fixedScreen} from './trail-craft.js'
const {sin,cos,atan2,hypot,min,max,floor,round,PI}=Math
const snow='#edf3ff',wood='#6b4a33',old='#8b7a68',pale='#d9d4c8',iron='#3c4650',straw='#b9964f',bark='#5e4a42'
const grey=['#7d8288','#6a7078','#8f9396','#5c636b']

// Each thing: metres from one to the next, how far from the edge its middle stands (from, to), footprint radius,
// height and collider kind (none: a rider brushes through), and how it is built from `o`, its own corner of the world.
export const things={
  birch:[8,2.2,10,.45,7,'tree',(o,h)=>{
    for(let i=0;i<2;i++){
      const u=.5*(i-.5)+.2*(h(i)-.5),w=.3*(h(i+5)-.5),t=6+4*h(i+9),l=1.3*(h(i+3)-.5),up=k=>[u+l*k*k,t*k,w+.4*l*k]
      o.bar(pale,.1,up(-.18),up(1),.02,5)
      for(let j=1;j<5;j++)o.box('#3b3633',...up(.1*j+.05*h(i+j)),.19,.04,.19)
      for(let j=0;j<13;j++){
        const p=up(.34+.05*j),a=j*2.4+h(i*7+j),r=1.7*(1.1-.05*j)*(.7+.5*h(j+i)),q=[p[0]+.5*r*cos(a),p[1]+.55*r,p[2]+.5*r*sin(a)]
        o.twig(bark,.022,p,q)
        for(let m=-1;m<2;m++)o.twig(bark,.013,q,[p[0]+r*cos(a+.55*m),p[1]+(1.25-.2*m*m)*r,p[2]+r*sin(a+.55*m)])
      }
    }}],
  bush:[7,1.4,6,0,0,'',(o,h)=>{for(let j=0;j<16;j++){const a=j*2.4+h(j),r=.3+.6*h(j+4),t=.7+.9*h(j+8),q=[.55*r*cos(a),.55*t,.55*r*sin(a)];o.twig('#5b3b34',.028,[0,-.1,0],q);for(const m of [-.5,.4])o.twig('#6f4a3c',.017,q,[r*cos(a+m),t,r*sin(a+m)])}}],
  reed:[5,.9,5,0,0,'',(o,h)=>{for(let j=0;j<26;j++){const a=j*2.4+h(j),r=.1+.6*h(j+3);o.twig([straw,'#a5874a','#cdb377'][j%3],.024,[r*cos(a),-.1,r*sin(a)],[1.4*r*cos(a)+.14,.4+.65*h(j+7),1.4*r*sin(a)])}}],
  lantern:[26,1.5,1.7,.3,1.7,'sign',o=>{o.box(grey[0],0,-.11,0,.62,.5,.62).box(grey[1],0,.5,0,.2,.78,.2).box(grey[0],0,.94,0,.5,.1,.5).box('#ffd98c',0,1.15,0,.32,.32,.32).box(grey[1],0,1.36,0,.62,.1,.62).add(new T.ConeGeometry(.47,.3,4),snow,0,1.52,0)}],
  lamp:[30,1.4,1.6,.12,2.6,'sign',o=>{o.bar(wood,.06,[0,-.2,0],[0,2.5,0]).bar(wood,.035,[0,2.35,0],[.55,2.45,0]).box('#ffcf78',.52,2.12,0,.22,.3,.22).box(iron,.52,2.3,0,.28,.06,.28).box(snow,.52,2.36,0,.26,.07,.26)}],
  barn:[44,4.2,7,2.1,3.4,'building',o=>{
    for(const u of [-1.3,1.3])for(const w of [-1.1,1.1])o.box(grey[1],u,.1,w,.4,.9,.4)
    for(let j=0;j<9;j++)o.box(j%2?'#5a3f2c':'#664833',0,.72+.3*j,0,min(3.1,7.6-.85*j)+.1*(j%2),.29,2.7+.1*(j%2))
    o.box('#2e221a',0,1.2,1.4,.8,1.1,.08)
    for(const s of [-1,1])o.box('#4d3a2c',s*.98,2.95,0,2.3,.12,3.5,0,0,-.5*s).box(snow,s*1.02,3.12,0,2.3,.28,3.56,0,0,-.5*s)}],
  rack:[24,2.6,4.5,1.5,2,'sign',(o,h)=>{
    for(const u of [-1.4,1.4])for(const w of [-.5,.5])o.bar(old,.055,[u,-.2,w],[u,2.1,-.12*w])
    for(let j=0;j<3;j++)o.bar(old,.045,[-1.7,.7+.55*j,0],[1.7,.7+.55*j,0])
    o.form(loft([[.35,1.2,.4],[.75,1.38,.5],[1.4,1.3,.38],[1.95,1.2,.16]],11,(p,i,a)=>{p.y+=.16*h(i*11+(a*9|0));p.z*=.8+.4*h(i+(a*7|0));return p}),straw,'#8f7238').ball(snow,0,2,0,1.25,.17,.27)}],
  bale:[15,1.9,5,.72,1.3,'rock',(o,h)=>{o.bar(['#b3914f','#a58447'][+(h(1)>.5)],.68,[-.62,.55,0],[.62,.55,0],.68,11).ball(snow,0,1.16,0,.6,.17,.52)}],
  cairn:[30,1.7,4,.75,1.7,'rock',(o,h)=>{let y=0;for(let j=0;j<6;j++){const r=.8-.115*j;o.ball(grey[(j+(h(2)*4|0))%4],.2*(h(j)-.5),y+.14,.2*(h(j+6)-.5),r,.19,r*(.7+.4*h(j+3)),6);y+=.25}o.ball(snow,0,y+.04,0,.3,.1,.27,6).bar(old,.03,[0,y,0],[.05,y+1.1,0])}],
  serac:[12,2.8,9,2,3.2,'rock',(o,h)=>{
    // Five leaning blocks, broken along their layers.
    for(let j=0;j<5;j++){
      const t=(1.3+3*h(j+3))*(j===1?1.2:.75),r=.5+.35*h(j),l=.35*(h(j+9)-.5)
      o.form(loft([...Array(7)].map((_,i)=>{const w=r*(1-.06*i)*(.86+.28*h(i*3+j));return [i?t*i/6:-.5,w,w*(.8+.4*h(i+j*5)),l*t*i/6,.1*(h(i+j)-.5)]}),8,(p,i,a)=>{const k=.8+.4*h(i*8+(a*1.27|0)+j*3);p.x*=k;p.z*=k;p.y+=(i>5?.35:.12)*(h(i+(a*1.27|0)*5+j)-.5);return p}).toNonIndexed(),snow,['#8fbdd6','#a5cee2','#7fb0cc','#b5d8e8','#98c4db'][j],.75*(j-2)+.3*(h(j+6)-.5),0,1.5*(h(j+7)-.5))
    }}],
  monster:[8,2.4,14,1.15,4,'tree',(o,h)=>{
    // A fir under a crust of rime: drooping lumps, and the top bent over by the wind.
    const l=.9*(h(1)-.5),t=3+1.8*h(2)
    o.form(loft([...Array(9)].map((_,j)=>{const k=j/8,r=(1.25-.95*k*k)*(.78+.4*h(j+3))*(j===8?.4:1);return [j?t*k-.3:-2,r,r*(.85+.3*h(j+5)),.3*k*(h(j)-.5),l*k*k*t*.5]}),9,
      (p,i,a)=>{const k=.72+.46*h(i*9+(a*1.43|0));p.y-=.5*(1.1-k)*(i>0);p.x*=k;p.z*=k;return p}),snow,'#7891ae')
  }],
  blade:[4,1.2,9,.5,1.3,'rock',(o,h)=>{for(let j=0;j<9;j++){const l=.4+1.5*h(j)*h(j+2);o.form(new T.ConeGeometry(.24+.14*h(j+1),l+1.6,4).scale(1,1,.5),snow,'#bdd6ea',h(j+3)-.5,l/2-.8,.8*(h(j+6)-.5),.35)}}],
  logs:[34,2.4,4,1.5,1.5,'sign',o=>{for(const [w,y] of [[-.62,.26],[0,.26],[.62,.26],[-.31,.76],[.31,.76],[0,1.24]])o.bar('#6f4c36',.3,[-1.6,y,w],[1.6,y,w],.3,7).bar('#c89f70',.23,[-1.62,y,w],[1.62,y,w],.23,7);o.ball(snow,0,1.5,0,1.5,.16,.4)}],
  stump:[9,1.5,8,.4,1.1,'tree',(o,h)=>{const t=.5+1.6*h(1)*h(2);o.bar('#5f4636',.38,[0,-1.2,0],[.1*t,t,0],.27,8);if(t>.9)o.bar('#8a6a4d',.16,[.1*t,t-.1,0],[.1*t+.1,t+.5,0],.02,5);o.ball(snow,.1*t,t+.03,0,.3,.13,.29,7)}],
  wand:[12,1.1,1.5,.05,2.4,'pole',o=>{o.bar('#c9b06a',.025,[0,-.2,0],[.12,2.6,0],.018,5).box('#ff6a1f',.34,2.38,0,.46,.26,.02,0,0,.12)}],
  wire:[32,3.2,3.2,.16,6.6,'tower',o=>{
    o.bar(old,.12,[0,-.5,0],[0,6.6,0],.09).box(old,0,6.1,0,1.7,.12,.12).box(snow,0,6.2,0,1.6,.07,.13)
    for(const u of [-.75,.75]){o.box('#5f7f78',u,6.26,0,.1,.2,.1);if(o.next)o.wire('#2f3840',.014,[u,6.34,0],o.next(u,6.34),.55)}}],
  boat:[40,2.8,5,1.7,1.1,'sign',(o,h)=>{o.add(new T.SphereGeometry(1,12,6,0,2*PI,0,PI/2).scale(2,.62,.72),['#9c3b32','#2f5f86','#3f6f57'][h(3)*3|0],0,.42,0).bar(pale,.05,[-1.95,.5,0],[1.95,.5,0]).bar(pale,.05,[-1.3,1.05,0],[1.3,1.05,0]).ball(snow,0,.98,0,1.5,.14,.42);for(const u of [-1,1])o.box(old,u,.2,0,.14,.5,1.3)}],
  tent:[52,3.6,6,1.7,3,'sign',o=>{o.add(new T.ConeGeometry(1.75,3.1,10),'#c6b28c',0,1.5,0).add(new T.ConeGeometry(2.05,.6,10),snow,0,.1,0).box('#4a372b',0,.8,1.27,.7,1.5,.08,0,-.5);for(let j=0;j<6;j++){const a=j*1.05;o.bar(old,.03,[.25*cos(a),2.7,.25*sin(a)],[-.35*cos(a),3.7,-.35*sin(a)],.02,4)}}],
  mile:[50,1.3,1.4,.3,1.2,'sign',o=>{o.box(grey[2],0,.5,0,.5,1.2,.24,.06).box('#4b5158',0,.72,.125,.3,.34,.02).box(snow,0,1.14,0,.54,.12,.28,.05)}],
  tripod:[40,1.9,3.4,.6,2.6,'sign',o=>{for(let j=0;j<3;j++){const a=j*2.09;o.bar('#b58a4a',.04,[.85*cos(a),-.1,.85*sin(a)],[0,2,0],.03,6)}o.box('#d8a832',0,2.12,0,.24,.2,.34).bar(iron,.02,[0,2.2,0],[0,2.9,0]).box('#e3402c',.22,2.76,0,.42,.26,.02)}],
  cart:[44,2,3.4,1,1.2,'sign',(o,h)=>{o.box('#7a4a34',0,.75,0,1.5,.72,.95,.05).ball(h(2)>.5?snow:'#7b6450',0,1.12,0,.7,.26,.42);for(const u of [-.45,.45])for(const w of [-.5,.5])o.add(new T.CylinderGeometry(.24,.24,.08,10).rotateX(PI/2),iron,u,.24,w);for(const w of [-.42,.42])o.box(iron,0,.03,w,3.4,.07,.08)}],
  frame:[48,2.4,3,1.5,3.4,'sign',o=>{for(const u of [-1.4,1.4])o.box(wood,u,1.5,0,.3,3.4,.3).bar(wood,.09,[u,2.4,0],[u*.45,3.1,0]);o.box(wood,0,3.2,0,3.7,.32,.34).box(snow,0,3.42,0,3.7,.14,.36)}],
  flag:[34,1.6,2,.08,4.6,'pole',(o,h)=>{
    o.bar(iron,.045,[0,-.3,0],[0,4.6,0],.03,6)
    // A pennant in the wind, seen from both sides.
    const g=new T.PlaneGeometry(1.8,.64,7,1),p=g.attributes.position
    for(let i=0;i<p.count;i++){const u=p.getX(i)/1.8+.5;p.setXYZ(i,1.8*u+.03,p.getY(i)*(1-.6*u)-.3*u*u,.13*u*sin(7*u+6*h(2)))}
    g.computeVertexNormals();const q=[...g.index.array];g.setIndex([...q,...q.reverse()])
    o.add(g,['#e4572e','#f3b61f','#2e86ab','#7a5195','#4caf7a'][h(1)*5|0],0,4.2,0)
  }]
}
// The game's own boulders (scenery.js), up on end: metres apart, from, to, radius, and how many times as high as they lie.
export const crags={crag:[15,4.9,10,2.3,2.1],tower:[17,3.4,11,1.5,4.6]}
// Posts and two rails. / A dry stone wall. / Leaning slats that stop the drifting snow. / Bamboo and a rope with pennants.
export const fenceTop={rail:1.3,dyke:1.15,slats:1.86,rope:1.35}
const fences={
  rail(o,l){for(const y of [.5,.92])o.bar(old,.05,[0,y,0],[l,y+o.rise,0]);o.bar(wood,.075,[0,-.3,0],[0,1.22,0]).box(snow,0,1.26,0,.17,.08,.17)},
  dyke(o,l,h){
    // Stones of every length in uneven courses, each cut to its neighbours: a face that stands proud, and a dark joint round it.
    // On phones each is its face alone.
    const at=[],ink=[],idx=[],plain=!fixedScreen(),c=new T.Color(),tops=[-.35,.2,.45,.68,.87,1.02],half=y=>.27-.09*max(0,y)
    const row=(k,u)=>{const q=u*2.6+k*7,i=floor(q),f=q-i;return tops[k]+(k&&k<5?.075*(h(i)*(1-f)+h(i+1)*f-.5):0)+u/l*o.rise}
    const quad=(side,...p)=>{
      const o=at.length/3;idx.push(...(side>0?[o,o+1,o+2,o,o+2,o+3]:[o,o+2,o+1,o,o+3,o+2]))
      for(const [x,y,z,v] of p){at.push(x,y,z);ink.push(c.r*v,c.g*v,c.b*v)}
    }
    for(const side of [1,-1])for(let k=0;k<5;k++)for(let u=0,n=k*13+side*41;u<l-.01;n++){
      const long=.34+.62*h(n),e=l-u-long<.28?l:u+long,out=.05*h(n+3)
      c.set(grey[h(n+5)*4|0]).multiplyScalar(.85+.4*h(n+9))
      const ring=[[u,row(k,u)],[e,row(k,e)],[e,row(k+1,e)],[u,row(k+1,u)]]
      const back=ring.map(([x,y])=>[x,y,side*(half(y-x/l*o.rise)-.03),.3]),face=ring.map(([x,y],i)=>{const a=.035+.05*h(n+i+17);return [x+(i%3?-a:a),y+(i<2?a*.6:-a*.6),side*(half(y-x/l*o.rise)+out),i>1?1.1:.8]})
      if(!plain)for(let i=0;i<4;i++)quad(side,back[i],back[(i+1)%4],face[(i+1)%4],face[i])
      quad(side,...face);u=e
    }
    // The dark inside, seen in the joints, and at both ends of the wall.
    c.set('#3d4247')
    const core=(u,s,y)=>[u,y+u/l*o.rise,s*(half(y)-.03),1]
    for(const s of [1,-1]){
      quad(s,core(0,s,-.35),core(l,s,-.35),core(l,s,0),core(0,s,0));quad(s,core(0,s,0),core(l,s,0),core(l,s,1.02),core(0,s,1.02))
      const u=s>0?l:0;quad(1,core(u,s,-.35),core(u,-s,-.35),core(u,-s,0),core(u,s,0));quad(1,core(u,s,0),core(u,-s,0),core(u,-s,1.02),core(u,s,1.02))
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(at,3));g.setAttribute('color',new T.Float32BufferAttribute(ink,3));g.setIndex(idx)
    o.add(g,null);o.finish(propFinish.stone)
    // What has settled along the top, deeper here and thinner there.
    const lie=[],n=max(2,round(l/.35)),cover=[]
    for(let i=0;i<=n;i++){const u=l*i/n,d=i%n?.07+.09*h(i*3+1):.11,w=.23+.05*(i%n?h(i*5+2):.5);for(const [z,y] of [[-w,-.05],[-w*.8,d*.75],[0,d],[w*.8,d*.75],[w,-.05]])lie.push(u,1.02+y+u/l*o.rise,z)}
    for(let i=0;i<n;i++)for(let j=0;j<4;j++){const a=i*5+j;cover.push(a,a+1,a+5,a+1,a+6,a+5)}
    for(let j=1;j<4;j++)cover.push(0,j+1,j,n*5,n*5+j,n*5+j+1) // both ends closed
    const cap=new T.BufferGeometry();cap.setAttribute('position',new T.Float32BufferAttribute(lie,3));cap.setIndex(cover);o.add(cap,snow)},
  slats(o,l){for(let k=0;k<6;k++)o.box(k%2?old:'#9a8a77',l/2,.38+.24*k+o.rise/2,.09*k,hypot(l,o.rise),.13,.03,0,0,atan2(o.rise,l));o.bar(wood,.06,[0,-.3,-.1],[0,1.85,.55])},
  rope(o,l,h){o.bar('#c9b06a',.03,[0,-.3,0],[0,1.35,0],.022,5).wire('#d8542a',.012,[0,1.2,0],[l,1.2+o.rise,0],.14);for(let j=1;j<4;j++)o.box(['#f3b61f','#e4572e','#f2f2f2'][(j+(h(1)*3|0))%3],l*j/4,1.0+o.rise*j/4,0,.2,.24,.012,0,0,PI/4)}
}
const finish={[wood]:propFinish.wood,[old]:propFinish.wood,[snow]:propFinish.cap,[iron]:propFinish.steel}
// A thing's own corner of the world: metres to its right, up and toward the rider, turned by `a`.
function corner(b,x,y,z,a,size=1){
  const c=cos(a),s=sin(a),at=(u,v,w)=>[x+size*(u*c+w*s),y+size*v,z+size*(w*c-u*s)]
  const o={
    add(g,color,u=0,v=0,w=0,rx=0,rz=0,ry=0){
      b.add(g.scale(size,size,size),color,...at(u,v,w),rx,a+ry,rz)
      const f=finish[color]??(grey.includes(color)?propFinish.stone:0)
      if(f)b.parts.at(-1).userData.propFinish=f
      return o
    },
    finish(f){b.parts.at(-1).userData.propFinish=f},
    // One colour where a face looks up, the other where it does not: snow on ice, hay or itself in the shade.
    form(g,top,side,...place){
      g.computeVertexNormals()
      const n=g.attributes.normal,p=[new T.Color(side),new T.Color(top)],color=[]
      for(let i=0;i<n.count;i++)color.push(...p[0].clone().lerp(p[1],min(1,max(0,.35+1.5*n.getY(i)))))
      g.setAttribute('color',new T.Float32BufferAttribute(color,3))
      return o.add(g,null,...place)
    },
    box:(color,u,v,w,l,h,d,r=0,rx=0,rz=0,ry=0)=>(b.block(color,...at(u,v,w),size*l,size*h,size*d,size*r,rx,a+ry,rz,1),finish[color]&&(b.parts.at(-1).userData.propFinish=finish[color]),o),
    ball:(color,u,v,w,l,h,d,n=9)=>o.add(new T.SphereGeometry(1,n,max(4,n*.6|0)).scale(l,h,d),color,u,v,w),
    bar:(color,r,p,q,rt=r,n=5)=>(b.bar(color,size*r,at(...p),at(...q),size*rt,n),finish[color]&&(b.parts.at(-1).userData.propFinish=finish[color]),o),
    // A blade of two triangles, seen from both sides.
    twig(color,r,p,q){
      const l=hypot(q[0]-p[0],q[2]-p[2])||1,u=r*(p[2]-q[2])/l||r,w=r*(q[0]-p[0])/l,A=at(p[0]-u,p[1],p[2]-w),B=at(p[0]+u,p[1],p[2]+w),C=at(...q),g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute([...A,...B,...C,...B,...A,...C],3))
      b.add(g,color)
      return o
    },
    wire(color,r,p,q,sag){let last=p;for(let i=1;i<=6;i++){const k=i/6,next=p.map((v,j)=>v+(q[j]-v)*k-(j===1?4*sag*k*(1-k):0));o.bar(color,r,last,next,r,3);last=next}return o}
  }
  return o
}
const hashed=(x,d)=>i=>{const v=sin(x*12.9898+d*78.233+i*37.719)*43758.5453;return v-Math.floor(v)}
export function drawBeside(b,{kind,x,d,a,size,next},ground){
  const o=corner(b,x,ground(x,-d),-d,a,size)
  // The same point on the next pole of the line, seen from this one.
  if(next)o.next=(i,j)=>{const c=cos(a),s=sin(a),u=next.x-x+cos(next.a)*i,w=d-next.d-sin(next.a)*i;return [u*c-w*s,ground(next.x,-next.d)-ground(x,-d)+j,u*s+w*c]}
  const [, , ,r, ,solid,build]=things[kind]
  build(o,hashed(x,d))
  // On a slope it stands on a drift, not in the air.
  if(r>=.6&&solid!=='tree')o.add(new T.CylinderGeometry(1.1*r,1.7*r,.9*r+.6,9),snow,0,-.45*r-.24,0)
}
export function drawFence(b,kind,run){
  for(let i=0;i+1<run.length;i++){
    const p=run[i],q=run[i+1],dx=q.x-p.x,dz=q.z-p.z,o=corner(b,p.x,p.y,p.z,atan2(-dz,dx))
    o.rise=q.y-p.y;fences[kind](o,hypot(dx,dz),hashed(p.x,p.z))
  }
}
