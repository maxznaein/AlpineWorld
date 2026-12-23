import * as T from 'three'
// The shapes the things along the piste are made of (piste-furniture.js, signage.js), on High and Ultra.
const {abs,min,max,sin,cos,hypot,floor,PI}=Math
// What a vertex is made of, for wearMaterial() in signage.js.
export const propFinish={wood:1,steel:2,stone:3,paint:4,fabric:5,cap:6,reflector:7,pad:8,pole:9,cloth:10}
const {pad:PAD}=propFinish,snow='#edf3ff'
export const hash=(a,b=0)=>{const v=sin(a*12.9898+b*78.233)*43758.5453;return .001+.999*(v-floor(v))}

// Triangles with a colour, a finish and a point in the piece's own metres.
export class Form{
  P=[];N=[];C=[];F=[];A=[];I=[]
  tint=new T.Color()
  vertex(p,n,color,finish,at){
    this.tint.set(color)
    this.P.push(...p);this.N.push(...n);this.C.push(this.tint.r,this.tint.g,this.tint.b);this.F.push(finish);this.A.push(...at)
    return this.F.length-1
  }
  // Rows of equal length, joined. geo() turns every triangle to the side its normals are on.
  sheet(rows,closed=false){
    for(let i=0;i+1<rows.length;i++){
      const a=rows[i],b=rows[i+1],n=a.length
      for(let j=0;j<n-(closed?0:1);j++){const k=(j+1)%n;this.I.push(a[j],b[j],a[k],a[k],b[j],b[k])}
    }
  }
  geo(){
    const {P,N,I}=this,a=new T.Vector3(),b=new T.Vector3(),n=new T.Vector3()
    for(let i=0;i<I.length;i+=3){
      const [p,q,r]=I.slice(i,i+3)
      a.set(P[3*q]-P[3*p],P[3*q+1]-P[3*p+1],P[3*q+2]-P[3*p+2]);b.set(P[3*r]-P[3*p],P[3*r+1]-P[3*p+1],P[3*r+2]-P[3*p+2])
      n.set(N[3*p]+N[3*q]+N[3*r],N[3*p+1]+N[3*q+1]+N[3*r+1],N[3*p+2]+N[3*q+2]+N[3*r+2])
      if(a.cross(b).dot(n)<0){I[i+1]=r;I[i+2]=q}
    }
    const g=new T.BufferGeometry()
    for(const [k,a,n] of [['position',this.P,3],['normal',this.N,3],['color',this.C,3],['propAt',this.A,4]])g.setAttribute(k,new T.Float32BufferAttribute(a,n))
    g.setAttribute('propFinish',new T.Uint8BufferAttribute(this.F,1));g.setIndex(this.I)
    return g
  }
}
// A round thing standing up: `bands` are [y0,y1,radius,colour,finish], `lean` its slope along x and z.
export function stake(f,x,y,z,lean,bands,wind,seed,sides=7){
  const up=[lean[0],1,lean[1]]
  const ring=(h,r,color,finish,slope=0)=>Array.from({length:sides},(_,j)=>{
    const a=-j/sides*2*PI,cx=cos(a),cz=sin(a)
    return f.vertex([x+up[0]*h+cx*r,y+h,z+up[2]*h+cz*r],[cx,slope,cz],color,finish,[cx*wind[0]+cz*wind[1],h,seed,1])
  })
  for(const [h0,h1,r,color,finish] of bands)f.sheet([ring(h0,r,color,finish),ring(h1,r,color,finish)],true)
  // Closed by a low dome.
  const [,h,r,color,finish]=bands.at(-1),rim=ring(h,r,color,finish,.5),tip=f.vertex([x+up[0]*(h+r*.7),y+h+r*.7,z+up[2]*(h+r*.7)],[0,1,0],color,finish,[0,h,seed,1])
  for(let j=0;j<sides;j++)f.I.push(rim[j],tip,rim[(j+1)%sides])
}
// A mattress from p to q standing on the slope, `low` to `high` over it, `thick` across.
export function mattress(f,p,q,low,high,thick,color,seed,steps=4){
  const dx=q[0]-p[0],dz=q[2]-p[2],l=hypot(dx,dz)||1,ux=dx/l,uz=dz/l,nx=-uz,nz=ux,h=high-low,w=thick/2,rows=[]
  const lean=.10*(hash(seed,1)-.5)
  // Down one side, over the rounded top and down the other: [across, up, normal across, normal up].
  const round=[[-w,0,-1,0],[-w,h-.07,-1,.2],[-w*.62,h,-.45,1],[w*.62,h,.45,1],[w,h-.07,1,.2],[w,0,1,0]]
  for(let i=0;i<=steps;i++){
    const t=i/steps,end=i===0||i===steps,dent=.03*(hash(seed,i+3)-.5),fat=(end?.8:1)+.16*(hash(seed,i+9)-.5)
    rows.push(round.map(([a,v,na,nv])=>{
      const o=a*fat+dent+lean*v,y=v+low-(v>h*.7?.045*hash(seed,i+17)+(end?.025:0):0)
      return f.vertex([p[0]+dx*t+nx*o,p[1]+(q[1]-p[1])*t+y,p[2]+dz*t+nz*o],[nx*na,nv,nz*na],color,PAD,[t*l,min(v,h),seed,h])
    }))
  }
  f.sheet(rows)
  for(const [r,s] of [[0,-1],[steps,1]]){
    const at=rows[r].map((i,k)=>f.vertex(f.P.slice(3*i,3*i+3),[ux*s,0,uz*s],color,PAD,[(round[k][0]+w)*.9,min(round[k][1],h),seed+.5,h]))
    for(let k=1;k+1<at.length;k++)f.I.push(at[0],at[k],at[k+1])
  }
}
// A straight round bar.
export function tube(f,p,q,r,color,finish,sides=6){
  const axis=new T.Vector3(q[0]-p[0],q[1]-p[1],q[2]-p[2]),l=axis.length(),side=new T.Vector3(abs(axis.y)<l*.9?0:1,abs(axis.y)<l*.9?1:0,0).cross(axis).normalize(),other=side.clone().cross(axis).normalize()
  f.sheet([p,q].map((o,k)=>Array.from({length:sides},(_,j)=>{
    const a=j/sides*2*PI,n=[0,1,2].map(i=>side.getComponent(i)*cos(a)+other.getComponent(i)*sin(a))
    return f.vertex(o.map((v,i)=>v+n[i]*r),n,color,finish,[k*l,0,0,1])
  })),true)
}
// A box, turned `yaw`, centred on x,y,z.
export function slab(f,x,y,z,w,h,d,color,finish,yaw=0){
  const c=cos(yaw),s=sin(yaw),size=[w/2,h/2,d/2]
  for(let a=0;a<3;a++)for(const e of [-1,1]){
    const b=(a+1)%3,k=(a+2)%3,corner=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{
      const p=[0,0,0],n=[0,0,0];p[a]=e*size[a];p[b]=u*size[b];p[k]=v*size[k];n[a]=e;n[b]=u*.12;n[k]=v*.12
      return f.vertex([x+c*p[0]+s*p[2],y+p[1],z-s*p[0]+c*p[2]],[c*n[0]+s*n[2],n[1],-s*n[0]+c*n[2]],color,finish,[p[b]+size[b],p[k]+size[k],0,1])
    })
    f.I.push(corner[0],corner[1],corner[2],corner[0],corner[2],corner[3])
  }
}
// Cloth between lashings, both faces. `at(u,v)`, 0 to 1 each, is where it hangs, `free(u,v)` how far it can swing.
export function cloth(f,nu,nv,at,[w,h],seed,color,free,finish=propFinish.cloth,back=color){
  // Folds are shaded deeper than they are, or cloth this thin reads as board from afar.
  const a=new T.Vector3(),b=new T.Vector3(),e=.01,rows=[[],[]],V=q=>new T.Vector3(...q),flat=V(at(1,.5)).sub(V(at(0,.5))).cross(V(at(.5,1)).sub(V(at(.5,0)))).normalize()
  for(let i=0;i<=nu;i++){
    const r=[[],[]]
    for(let j=0;j<=nv;j++){
      const u=i/nu,v=j/nv,p=at(u,v),[u0,u1]=[max(0,u-e),min(1,u+e)],[v0,v1]=[max(0,v-e),min(1,v+e)]
      a.fromArray(at(u1,v)).sub(b.fromArray(at(u0,v)));const n=a.clone()
      a.fromArray(at(u,v1)).sub(b.fromArray(at(u,v0)));n.cross(a).normalize().sub(flat).multiplyScalar(2.6).add(flat).normalize()
      // The far side's normal is turned about and so is its swing: both faces move as one.
      for(const [k,s] of [[0,1],[1,-1]])r[k].push(f.vertex([p[0]+n.x*s*.004,p[1]+n.y*s*.004,p[2]+n.z*s*.004],[s*n.x,s*n.y,s*n.z],k?back:color,finish,[u*w,v*h,seed,s*free(u,v)]))
    }
    rows[0].push(r[0]);rows[1].push(r[1])
  }
  f.sheet(rows[0]);f.sheet(rows[1])
}
// A mattress laced round a square post, `r` from its middle to a face.
export function wrap(f,x,y,z,r,h,color,seed,yaw=0){
  const ring=[],n=4
  for(let k=0;k<4;k++)for(const t of [.8,0,-.8])ring.push([k*PI/2,t])
  f.sheet(Array.from({length:n+1},(_,i)=>{
    const v=i/n
    return ring.map(([a,t],j)=>{
      const fat=r*(1+.06*sin(PI*v)**.5+.07*(hash(seed+i,j)-.5)),u=t*fat,c=cos(a+yaw),s=sin(a+yaw),top=i===n?.03*(hash(seed,j)-.5):0
      return f.vertex([x+c*fat+s*u,y+v*h+top,z-s*fat+c*u],[c+s*t*.7,0,-s+c*t*.7],color,PAD,[(j+.5)*r*.66,v*h,seed,h])
    })
  }),true)
  mound(f,[x-r*.8*cos(yaw),y+h-.03,z+r*.8*sin(yaw)],[x+r*.8*cos(yaw),y+h-.03,z-r*.8*sin(yaw)],r*.95,.16,seed)
}
// Snow lying along a narrow top, from p to q, `w` to either side.
export function mound(f,p,q,w,h,seed,n=5){
  const dx=q[0]-p[0],dz=q[2]-p[2],l=hypot(dx,dz)||1,nx=-dz/l,nz=dx/l,rows=[]
  for(let i=-1;i<=n+1;i++){
    const t=min(1,max(0,i/n)),end=i<0||i>n,lift=end?0:h*(.62+.6*hash(seed,i)),over=end?.55:1+.16*(hash(seed+3,i)-.5)
    const along=(i<0?-1:i>n?1:0)*.04
    rows.push([[-1,0,-1,.15],[-.82,.68,-.6,.8],[0,1,0,1],[.82,.68,.6,.8],[1,0,1,.15]].map(([o,v,a,b])=>
      f.vertex([p[0]+dx*t+dx/l*along+nx*w*o*over,p[1]+(q[1]-p[1])*t+lift*v-(v?0:.012),p[2]+dz*t+dz/l*along+nz*w*o*over],[nx*a,b,nz*a],snow,propFinish.cap,[0,0,0,1])))
  }
  f.sheet(rows)
}
// A filled sack, slumped on what it lies on.
export function sandbag(f,x,y,z,yaw,color,seed,long=.52){
  const n=8,rows=[],c=cos(yaw),s=sin(yaw)
  for(let i=0;i<=5;i++){
    const t=i/5*2-1,r=Math.sqrt(max(.03,1-Math.abs(t)**3))
    rows.push(Array.from({length:n},(_,j)=>{
      const a=j/n*2*PI,u=t*long/2,v=sin(a)*r*.10*(sin(a)<0?.5:1)+.05,k=cos(a)*r*.17*(1+.15*(hash(seed+i,j)-.5))
      return f.vertex([x+c*u+s*k,y+v,z-s*u+c*k],[c*t*.7+s*cos(a),sin(a),-s*t*.7+c*cos(a)],color,propFinish.fabric,[u,v,seed,1])
    }))
  }
  f.sheet(rows,true)
}
// A rope to a peg weighed down with two sacks.
export function guy(f,p,q,seed,color='#d8dee4'){
  tube(f,p,q,.012,color,propFinish.fabric,4)
  tube(f,[q[0],q[1]-.25,q[2]],[q[0],q[1]+.12,q[2]],.02,'#495967',propFinish.steel,5)
  const yaw=seed*6;sandbag(f,q[0]+.12,q[1],q[2]+.1,yaw,'#c9b98f',seed);sandbag(f,q[0]-.1,q[1]+.07,q[2]-.03,yaw+1.2,'#b9a87c',seed+1)
}
