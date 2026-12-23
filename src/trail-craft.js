// Three small working structures encountered on the run. Only the appearance of a
// planned site changes. Its original position, solid, seed and low-tier form survive.
import {hash,propFinish as F,slab,tube} from './furniture-form.js'
const {cos,sin,PI,hypot}=Math, oak='#70533e', timber='#574333', iron='#3d4444', ice='#e4eaf0', shadow='#352d27'
const work=new Set(['barn','tent','cart'])
export const detailedTrailProp=k=>work.has(k)
export const fixedScreen=(nav=globalThis.navigator,media=globalThis.matchMedia?.bind(globalThis))=>!(nav?.maxTouchPoints>0||media?.('(any-pointer: coarse)')?.matches)

// Emit in local metres into the existing furniture batch. Ground is sampled at
// each footing so the supports end in the actual sloping snow, not a white disc.
function site(f,p,ground){
  const {x,d,a,size:k}=p,z=-d,y=ground(x,z),c=cos(a),s=sin(a)
  const at=([u,v,w])=>[x+k*(u*c+w*s),y+k*v,z+k*(w*c-u*s)]
  const N=([u,v,w])=>[u*c+w*s,v,w*c-u*s]
  const foot=(u,w)=>{const [X,,Z]=at([u,0,w]);return (ground(X,Z)-y)/k}
  const vertex=(p,n,col,fin)=>f.vertex(at(p),N(n),col,fin,[0,p[1],0,0])
  function face(points,col,fin,side){
    const [p,q,r]=points,e=q.map((v,i)=>v-p[i]),b=r.map((v,i)=>v-p[i])
    const n=[e[1]*b[2]-e[2]*b[1],e[2]*b[0]-e[0]*b[2],e[0]*b[1]-e[1]*b[0]],l=hypot(...n)
    if(l<1e-7)return
    const sign=side&&n.reduce((v,w,i)=>v+w*side[i],0)<0?-1:1,ix=points.map(w=>vertex(w,n.map(v=>v*sign/l),col,fin))
    for(let i=1;i+1<ix.length;i++)f.I.push(ix[0],ix[i],ix[i+1])
  }
  const box=(x,y,z,w,h,b,col,fin)=>{const P=at([x,y,z]);slab(f,...P,w*k,h*k,b*k,col,fin,a)}
  const bar=(p,q,r,col,fin,n=5)=>tube(f,at(p),at(q),r*k,col,fin,n)
  return {foot,face,box,bar}
}

function barn(g,seed){
  const {foot,face,box,bar}=g,w=1.42,d=1.20,eave=2.55,ridge=3.42,floor=.65
  for(const u of [-w+.12,w-.12])for(const z of [-d+.08,d-.08]){
    const lo=Math.min(.23,foot(u,z)-.13);box(u,(floor+lo)/2,z,.28,floor-lo,.28,'#807a70',F.stone)
    box(u,floor-.015,z,.42,.12,.39,'#74695d',F.stone)
  }
  box(0,floor,0,w*2+.14,.19,d*2+.09,timber,F.wood)
  // Spaces between the sun-greyed boards ventilate the hay. Extend both gables up to the rake.
  box(0,1.59,0,w*2-.09,1.80,d*2-.09,shadow,F.wood)
  for(const side of [-1,1]){
    for(let i=0;i<10;i++){
      const u=w*((i+.5)/5-1),top=eave+(ridge-eave)*(1-Math.abs(u/w)),low=floor+.05+.033*hash(seed,i+side)
      box(u,(top+low)/2,side*d,w*.19,top-low,.082,['#8d7864','#75614e','#9b8b77','#695849'][(hash(i+side,seed)*4)|0],F.wood)
    }
    for(let i=0;i<5;i++)box(side*w,.85+i*.36,0,.095,.33,2*d+.09*(i%2),'#775f4b',F.wood)
    box(0,1.54,side*(d+.068),1.21,1.55,.07,'#45372b',F.wood)
    for(let j=0;j<5;j++)box((j-2)*.212,1.51,side*(d+.119),.199,1.41,.04,'#67513b',F.wood)
    for(const y of [1.03,2.02])box(0,y,side*(d+.158),1.18,.09,.045,oak,F.wood)
    bar([-.5,1.08,side*(d+.17)],[.49,1.97,side*(d+.17)],.043,oak,F.wood,4)
    box(.43,1.51,side*(d+.192),.16,.08,.04,iron,F.steel)
    // A dark slotted loft vent and a sill; no bright frame behind it.
    box(0,2.71,side*(d+.066),.66,.31,.049,shadow,F.wood)
    for(const u of [-.22,0,.22])box(u,2.72,side*(d+.102),.071,.32,.042,'#98816a',F.wood)
    const x=side*1.69,Z=d+.22
    const roof=(u,z)=>[u,ridge+.10-Math.abs(u)*(ridge-eave)/w,z]
    face([roof(0,-Z),roof(x,-Z),roof(x,Z),roof(0,Z)],'#635343',F.wood,[side,1,0])
    // The rake and its soffit have thickness: a white, edge-on roof would
    // disappear into the snowbank when approached directly from the piste.
    const lip=p=>[p[0],p[1]-.17,p[2]]
    face([lip(roof(0,-Z)),lip(roof(x,-Z)),lip(roof(x,Z)),lip(roof(0,Z))],'#49382b',F.wood,[-side,-1,0])
    for(const z of [-Z,Z]){
      const R=roof(0,z),E=roof(x,z)
      face([R,E,lip(E),lip(R)],'#514234',F.wood,[0,0,z])
    }
    box(x,roof(x,0)[1]-.075,0,.12,.17,Z*2,'#685543',F.wood)
    for(let j=0;j<5;j++){
      const z0=Z*(j*2/5-1),z1=z0+2*Z/5+.012
      const line=side*(1.30+.32*hash(seed,15+j+side)),P=(u,z,extra=0)=>{const v=roof(u,z);v[1]+=.10+extra;return v}
      face([P(.01*side,z0,.035),P(line,z0),P(line*.98,z1),P(.01*side,z1,.035)],ice,F.cap,[side,1,0])
      face([P(line,z0),roof(line,z0),roof(line*.98,z1),P(line*.98,z1)],'#cad5e0',F.cap,[side,0,0])
    }
  }
}

function tent(g,seed){
  const {foot,bar,face}=g,n=12,r=1.54,peak=2.85
  // The hem follows the bank. Stitched radial gores sag between seams;
  // an actual gap with two tied-back door leaves replaces the painted rectangle.
  const polar=(a,R,y)=>[sin(a)*R,y,cos(a)*R],hem=a=>{const p=polar(a,r,0);return foot(p[0],p[2])+.045}
  const shade=['#9f977f','#ada58a','#bab19a','#aba18b'],top=[.035,peak,.049]
  for(let j=1;j<n;j++){
    const a=(j-.5)*2*PI/n,b=(j+.5)*2*PI/n,mid=(a+b)/2
    const ring=(ang,R,height,slack=0)=>polar(ang,R+slack,height)
    const lw=[ring(a,r,hem(a)),ring(mid,r-.038,hem(mid)+.016),ring(b,r,hem(b))]
    const shoulder=[ring(a,r*.74,1.05),ring(mid,r*.74-.068,.98),ring(b,r*.74,1.05)]
    const col=shade[(j+(seed*5|0))%4]
    for(let i=0;i<2;i++){
      face([lw[i],lw[i+1],shoulder[i+1],shoulder[i]],col,F.fabric,polar(mid,1,0))
      face([shoulder[i],shoulder[i+1],top],col,F.fabric,polar(mid,1,.4))
    }
    bar(lw[0],shoulder[0],.017,'#746c59',F.fabric,4);bar(shoulder[0],top,.014,'#887e69',F.fabric,4)
    if(j%3===0){const A=shoulder[0],X=1.69*sin(a),Z=1.69*cos(a),Y=foot(X,Z)
      bar([X,Y-.05,Z],[X+.014,Y+.17,Z],.031,oak,F.wood)
      bar(A,[X,Y+.12,Z],.012,'#71634f',F.fabric,4)
    }
    if(j===1||j===n-1){
      const sg=j===1?1:-1,gr=foot(.40*sg,1.43)
      face([top,[sg*.37,1.27,1.04],[sg*.42,gr+.03,1.49],[sg*.22,gr+.08,1.30]],'#b2a78b',F.fabric,[0,0,1])
      bar([sg*.39,1.10,1.12],[sg*.24,1.11,1.17],.024,'#63543b',F.wood,4)
    }
  }
  face([[-.44,foot(-.44,.85),.85],[.44,foot(.44,.85),.85],[.28,1.35,.58],[0,2.22,.25],[-.28,1.35,.58]],'#474438',F.fabric,[0,0,1])
  // The three poles stand on the ground, meet under the peak, and cross
  // through a common lashing. They are not three loose sticks on the canvas.
  const joint=[top[0],peak-.055,top[2]]
  for(const a of [-1.5,.5,2.3]){
    const p=polar(a,1.30,0);p[1]=foot(p[0],p[2])-.04
    bar(p,joint.map((v,i)=>v+(v-p[i])*.14),.04,'#6d5946',F.wood)
  }
  bar([joint[0],joint[1]-.045,joint[2]],[joint[0],joint[1]+.075,joint[2]],.075,'#786749',F.fabric,8)
}

function cart(g,seed){
  const {foot,bar,box,face}=g,wx=.50,ax=.49,rz=.25
  // Axles and flanged wheel rims sit on two short, true sleepers; wheel
  // spokes leave air all the way through. The hopper flares above its chassis.
  const ties=[-.87,0,.87],lo=Math.max(...ties.flatMap(x=>[-wx,wx].map(z=>foot(x,z))))+.11
  for(const x of ties){
    const y=Math.min(foot(x,-wx),foot(x,wx))-.06;box(x,(y+lo-.054)/2,0,.18,lo-.054-y,1.17,'#6d5b49',F.wood)
  }
  for(const z of [-wx,wx]){box(0,lo,z,2.15,.075,.077,iron,F.steel);box(0,lo-.04,z,2.15,.031,.13,iron,F.steel)}
  const Y=lo+.06+rz
  for(const x of [-ax,ax]){
    bar([x,Y,-wx-.06],[x,Y,wx+.06],.045,iron,F.steel)
    for(const z of [-wx,wx]){const ring=Array.from({length:12},(_,i)=>[x+rz*cos(i*PI/6),Y+rz*sin(i*PI/6),z])
      for(let i=0;i<12;i++)bar(ring[i],ring[(i+1)%12],.032,'#474547',F.steel,4)
      for(let i=0;i<6;i++)bar([x,Y,z],ring[2*i],.024,'#5c5047',F.steel,4)
    }
  }
  box(0,Y+.15,0,1.53,.17,.83,'#534c45',F.steel)
  const A=[[-.60,.0,-.33],[.60,.0,-.33],[.60,.0,.33],[-.60,.0,.33]],B=[[-.86,.72,-.48],[.86,.72,-.48],[.86,.72,.48],[-.86,.72,.48]]
  for(const p of [...A,...B])p[1]+=Y+.24
  for(let i=0;i<4;i++){const j=(i+1)%4,col=['#715040','#78503b','#82513e','#655147'][i]
    const n=[A[i][0]+A[j][0],0,A[i][2]+A[j][2]]
    face([A[i],A[j],B[j],B[i]],col,F.paint,n)
    const u=B[i].map((v,k)=>v*.97+(k===1?.018:0)),v=B[j].map((w,k)=>w*.97+(k===1?.018:0))
    face([A[i],A[j],v,u],'#51483e',F.steel,n.map(k=>-k))
    bar(B[i],B[j],.035,'#51473c',F.steel,5);bar(A[i],B[i],.041,'#534639',F.steel,4)
    for(const t of [.18,.82]){const P=B[i].map((v,k)=>v+(B[j][k]-v)*t);box(P[0],P[1]-.115,P[2],.056,.05,.058,'#a88661',F.steel)}
  }
  face(A,'#56493a',F.steel,[0,1,0])
  const fill=[[-.70,Y+.67,-.36],[.71,Y+.74,-.36],[.70,Y+.68,.36],[-.70,Y+.73,.36]]
  for(let i=0;i<4;i++)face([fill[i],fill[(i+1)%4],[.03,Y+.88,-.03]],'#6e6253',F.stone,[0,1,0])
  // Angular fragments stay below the lip, rather than the old single oval load.
  for(let i=0;i<8;i++){
    const u=(hash(seed,i)-.5)*1.13,v=(hash(i+21,seed)-.5)*.56,h=Y+.73+.13*hash(i,seed+2),s=.10+.09*hash(i,seed+1)
    const top=[u+.02,h+s*.6,v],corn=[[-s,-s],[-s,s],[s*.7,s*.85],[s,-s*.7]].map(([x,z])=>[u+x,h-s*.24,v+z])
    for(let j=0;j<4;j++)face([top,corn[j],corn[(j+1)%4]],['#7b746a','#5e5a55','#897965','#746554'][i%4],F.stone,[0,1,0])
  }
}
export function craftTrailProp(f,prop,ground){
  const make=({barn,tent,cart})[prop.kind]
  if(make)make(site(f,prop,ground),hash(prop.x,prop.d))
}
