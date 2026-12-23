// Hands seen close, on High and Ultra: a palm, four fingers that bend at three joints each and a thumb of its own, bare or in a
// glove. A grip is a few numbers; closeHand() writes the points of one hand for it, only when the grip changes.
import * as T from 'three'
import {smooth} from './trails.js'

const {sin,cos,abs,sign,max,hypot,PI}=Math
// The hand's own frame, in metres: P out of the palm, y up the forearm, Q to the thumb's side. The fingers hang down from the knuckles.
const fingers=[[.0290,-.050,.072,.0098],[.0098,-.053,.080,.0100],[-.0096,-.049,.074,.0095],[-.0278,-.040,.058,.0085]] // Q, y, length, half width
const FULL=[1.45,1.70,1.10],JOINT=[0,.48,.77]
const along=L=>[-.026,-.004,.010,.30*L,.48*L-.007,.48*L+.001,.48*L+.009,.63*L,.77*L-.005,.77*L+.006,.90*L,L-.0025,L]
const palm=[[.080,.0265,.0205],[.058,.0265,.0190],[.034,.0315,.0180],[.010,.0365,.0175],[-.014,.0395,.0168],[-.034,.0400,.0150],[-.049,.0390,.0132],[-.059,.0360,.0085]] // y, half width, half depth
const AROUND=8,PALM=14,THUMB=[0,.14,.28,.38,.46,.56,.66,.76,.88,.97,1]
const base=[.004,.036,.017]
// [how far each finger is closed, index first; how far they spread; how far the hand sits off its pole; the thumb's two joints and its tip]
export const grips={
  rest:[.20,.27,.33,.38,.02,0, .012,.002,.040, .020,-.026,.047, .026,-.049,.045],
  open:[.06,.09,.12,.16,.16,0, .010,.002,.046, .014,-.022,.063, .017,-.044,.071],
  flat:[.03,.03,.04,.05,.05,0, .008,-.002,.040, .010,-.030,.046, .011,-.054,.046],
  point:[.03,.80,.86,.88,0,0, .024,.002,.036, .040,-.020,.026, .044,-.036,.010],
  fist:[.94,.96,.97,.95,0,0, .026,.002,.036, .046,-.018,.026, .052,-.034,.008],
  cup:[.26,.27,.29,.32,.10,0, .024,.004,.044, .042,-.018,.049, .054,-.038,.045],
  drape:[.17,.19,.21,.24,.10,0, .012,.004,.046, .020,-.020,.056, .028,-.043,.057],
  hold:[.48,.50,.52,.54,.03,0, .026,.004,.042, .048,-.016,.040, .060,-.034,.030],
  pole:[.40,.50,.49,.38,0,1, .026,.002,.038, .050,-.026,.034, .062,-.050,.024]
}
export const SIZE=grips.rest.length
// Where the middle of a pole lies in a closed hand: out of the palm, and down from the wrist.
const POLE=[.0340,-.0520]
const rings=fingers.length*13*AROUND,count=palm.length*PALM+1+fingers.length*(13*AROUND)+THUMB.length*AROUND
function points(grip,s,ride,thick,out,normal){
  const f=ride?1:-1,shift=grip[5];let k=0
  const put=(P,y,Q,a,b,c)=>{
    // A hand on a pole sits beside it, and slopes back to the middle of the cuff.
    const off=shift*(1-smooth(-.015,.055,y));P-=off*POLE[0];y-=shift*POLE[1]*(1-.55*smooth(.0,.08,y))
    out[k]=s*f*P;out[k+1]=y;out[k+2]=f*Q;normal[k]=s*f*a;normal[k+1]=b;normal[k+2]=f*c;k+=3
  }
  for(const [y,w,d] of palm)for(let j=0;j<PALM;j++){
    const a=j/PALM*2*PI,C=cos(a),S=sin(a),e=q=>sign(q)*abs(q)**.78
    // The ball of the thumb and the edge of the hand stand out, the middle of the palm lies deeper.
    const ball=max(0,C)*(.0060*Math.exp(-(((y-.022)/.026)**2)-((S-.6)/.45)**2)+.0030*Math.exp(-(((y-.010)/.035)**2)-((S+.8)/.35)**2)-.0025*Math.exp(-(((y+.012)/.025)**2)-(S/.4)**2))
    put(e(C)*(d+thick)+ball,y,e(S)*(w+thick),C,0,S)
  }
  put(0,-.063,0,0,-1,0)
  fingers.forEach(([Q,y0,L,r],i)=>{
    const c=grip[i],lean=grip[4]*(1.5-i)*.55,bend=u=>c*FULL.reduce((n,a,j)=>n+a*smooth(-.009,.009,u-JOINT[j]*L),0)
    let P=0,y=y0,last=0
    for(const u of along(L)){
      for(let h=0;h<4;h++){const a=bend(last+(u-last)*(h+.5)/4),d=(u-last)/4;P+=d*sin(a);y-=d*cos(a)}
      last=u
      const a=bend(u),end=u>L-.0001?.42:u>L-.003?.80:1,knuckle=.0006*Math.exp(-(((u-.48*L)/.006)**2))-.0006*smooth(.5,1,u/L),w=(r+thick*.9+knuckle)*end*(u<0?1.02:1),q=Q*(1+thick*4)+lean*max(0,u)*(1-.8*c)
      for(let j=0;j<AROUND;j++){const t=j/AROUND*2*PI,C=cos(t),S=sin(t);put(P+C*w*cos(a),y+C*w*sin(a),q+S*w*.96,C*cos(a)*end+(1-end)*sin(a),C*sin(a)*end-(1-end)*cos(a),S*end)}
    }
  })
  // The thumb: from its root on the wrist through its two joints.
  const bone=[base,[grip[6],grip[7],grip[8]],[grip[9],grip[10],grip[11]],[grip[12],grip[13],grip[14]]],spot=t=>{const n=Math.min(2,Math.floor(t*3)),u=t*3-n;return bone[n].map((v,i)=>v+(bone[n+1][i]-v)*u)}
  const curve=t=>{const a=spot(max(0,t-.05)),b=spot(t),c=spot(Math.min(1,t+.05));return b.map((v,i)=>(a[i]+2*v+c[i])/4)}
  for(const t of THUMB){
    const p=curve(t),a=curve(max(0,t-.06)),b=curve(Math.min(1,t+.06)),d=b.map((v,i)=>v-a[i]),l=hypot(...d)||1,[dx,dy,dz]=d.map(v=>v/l)
    let nx=1-dx*dx,ny=-dx*dy,nz=-dx*dz;const m=hypot(nx,ny,nz)||1;nx/=m;ny/=m;nz/=m
    const bx=dy*nz-dz*ny,by=dz*nx-dx*nz,bz=dx*ny-dy*nx,r=(.0138-.0036*t+.0007*Math.exp(-(((t-.66)/.05)**2))+thick*.9)*(t>.99?.45:t>.96?.80:1),tip=t>.99?.6:t>.96?.25:0
    for(let j=0;j<AROUND;j++){const h=j/AROUND*2*PI,C=cos(h),S=sin(h),x=nx*C+bx*S,y=ny*C+by*S,z=nz*C+bz*S;put(p[0]+x*r,p[1]+y*r,p[2]+z*r,x+(dx-x)*tip,y+(dy-y)*tip,z+(dz-z)*tip)}
  }
  return k/3
}
// The same grip as places of bones, for the gloves of outfit.js: the cuff, the palm, three joints of each finger and of the thumb.
const step=new T.Matrix4(),[ax,ay,az]=[0,1,2].map(()=>new T.Vector3())
export function handBones(grip,out){
  const shift=grip[5],palm=out[1].makeTranslation(-shift*POLE[0],-shift*POLE[1],0)
  out[0].makeTranslation(0,-shift*POLE[1]*.45,0)
  fingers.forEach(([Q,y,L],i)=>FULL.forEach((turn,j)=>{
    const k=2+3*i+j,m=out[k].copy(j?out[k-1]:palm).multiply(j?step.makeTranslation(0,-L*(JOINT[j]-JOINT[j-1]),0):step.makeTranslation(0,y,Q*1.06))
    if(!j)m.multiply(step.makeRotationX(-Math.atan(grip[4]*(1.5-i)*.55*(1-.8*grip[i]))))
    m.multiply(step.makeRotationZ(grip[i]*turn))
  }))
  const bone=[base,grip.slice(6,9),grip.slice(9,12),grip.slice(12,15)]
  for(let j=0;j<3;j++){
    ay.fromArray(bone[j]).sub(az.fromArray(bone[j+1])).normalize()
    ax.set(1,0,0).addScaledVector(ay,-ay.x).normalize()
    step.makeBasis(ax,ay,az.crossVectors(ax,ay)).setPosition(...bone[j])
    out[14+j].multiplyMatrices(palm,step)
  }
}
// One hand as a mesh. `glove`: in leather, thicker; else skin, with nails and creases. `ride`: turned as rider.js turns a hand on its pole.
export function handShape(paint,s,glove,grip=grips.rest,ride=false){
  const pos=new Float32Array(count*3),normal=new Float32Array(count*3),col=[],idx=[],c=new T.Color(),thick=glove?.0022:0
  points(grip,s,ride,thick,pos,normal)
  const face=(a,b,d)=>s>0?idx.push(a,b,d):idx.push(a,d,b),tube=(from,n,m,skip=[])=>{for(let i=1,o=0;i<n;i++)if(!skip.includes(i)){for(let j=0;j<m;j++){const p=from+o*m+j,q=from+o*m+(j+1)%m,d=(i-o)*m;face(p,q,p+d);face(q,q+d,p+d)}o=i}},shade=k=>{c.set(paint).multiplyScalar(k);col.push(c.r,c.g,c.b)}
  tube(0,palm.length,PALM);const mid=palm.length*PALM
  for(let j=0;j<PALM;j++)face(mid-PALM+j,mid-PALM+(j+1)%PALM,mid)
  palm.forEach((_,i)=>{for(let j=0;j<PALM;j++)shade(glove?(cos(j/PALM*2*PI)>.4?1.7:1):1-.05*(i%2))});shade(1)
  const limb=(from,n,creases,nail,straight)=>{ // `straight`: rings halfway a straight piece, which need no triangles of their own
    tube(from,n,AROUND,straight);for(let j=1;j<AROUND-1;j++)face(from+(n-1)*AROUND,from+(n-1)*AROUND+j,from+(n-1)*AROUND+j+1)
    for(let i=0;i<n;i++)for(let j=0;j<AROUND;j++){const C=cos(j/AROUND*2*PI);shade(glove?1+.35*(i%4===3):nail.includes(i)&&C<-.6?1.16:creases.includes(i)?(abs(C)>.6?.84:.93):1)}
  }
  fingers.forEach((_,i)=>limb(mid+1+i*13*AROUND,13,[1,5,8],[10,11],[3,7]));limb(mid+1+rings,THUMB.length,[3,6],[8,9],[1,4])
  return new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.BufferAttribute(pos,3)).setAttribute('normal',new T.BufferAttribute(normal,3)).setAttribute('color',new T.Float32BufferAttribute(col,3))
}
const pos=new Float32Array(count*3),turn=new Float32Array(count*3)
// Closes the hand that begins at vertex `from` of a figure.
export function closeHand(g,from,s,glove,grip,ride){
  const p=g.attributes.position,n=g.attributes.normal
  points(grip,s,ride,glove?.0022:0,pos,turn)
  p.array.set(pos,from*3);n.array.set(turn,from*3)
  for(const a of [p,n]){a.addUpdateRange(from*3,count*3);a.needsUpdate=true}
}
