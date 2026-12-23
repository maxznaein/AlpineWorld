// Shallow detached plates under the rock face. Added to the two halves of the
// existing render-only ridge batch, never to the ski terrain or its colliders.
import {Float32BufferAttribute} from 'three'
export function addShelves(g,c,safe,rows){
  const attrs=g.attributes,p=attrs.position,half=p.count/2,top=p.getZ(0),bottom=p.getZ(rows)
  const lo=g.boundingSphere.center,rad=g.boundingSphere.radius,seed=c.m.seed
  const hash=(x,k)=>{const t=Math.sin(x*13.13+k*74.18+seed*.723)*4375.381;return t-Math.floor(t)}
  // The paper-looking bank across Loch Path is the outer decorative ridge,
  // not the skiable SnowField beneath it. Read its exact cut triangles. A
  // small spatial index is thrown away as soon as this chunk has its plates.
  const cells=new Map(),cell=v=>Math.floor(v/8),key=(x,z)=>x+':'+z,idx=g.index.array
  for(let i=0;i<idx.length;i+=3){
    const q=[idx[i],idx[i+1],idx[i+2]],X=q.map(j=>p.getX(j)),Z=q.map(j=>p.getZ(j))
    for(let x=cell(Math.min(...X));x<=cell(Math.max(...X));x++)
      for(let z=cell(Math.min(...Z));z<=cell(Math.max(...Z));z++){
        const k=key(x,z);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(q)
      }
  }
  function ground(x,z){
    for(const [a,b,c] of cells.get(key(cell(x),cell(z)))||[]){
      const ax=p.getX(a),az=p.getZ(a),dx=p.getX(b)-ax,dz=p.getZ(b)-az,ex=p.getX(c)-ax,ez=p.getZ(c)-az
      const det=dx*ez-dz*ex;if(Math.abs(det)<1e-8)continue
      const u=((x-ax)*ez-(z-az)*ex)/det,v=(dx*(z-az)-dz*(x-ax))/det
      if(u>=-.00001&&v>=-.00001&&u+v<=1.00001)return p.getY(a)+u*(p.getY(b)-p.getY(a))+v*(p.getY(c)-p.getY(a))
    }
    return NaN
  }
  const strips=[[],[]]
  for(const [sideIdx,sgn] of [[0,-1],[1,1]]){
    const out=strips[sideIdx]
    for(let d=-top+5;d<-bottom-4;d+=8+7*hash(d,1+sideIdx)){
      let best=null,score=.21
      for(const b of [65,69,75,84]){
        const x=c.center(d)+sgn*(c.half(d)+b+3*(hash(d,b)-.5)),z=-d
        const gx=(ground(x+1,z)-ground(x-1,z))*.5,gz=(ground(x,z+1)-ground(x,z-1))*.5,grade=Math.hypot(gx,gz)
        const v=Math.min(1.7,grade)*(.27+.73*hash(d,b+17*sideIdx))
        if(v>score&&safe(x,d)>.99){best=[x,z,gx/grade,gz/grade];score=v}
      }
      if(!best)continue
      const [x,z,ux,uz]=best,tx=uz,tz=-ux
      const count=2+Math.floor(2*hash(d,3))
      for(let k=0;k<count;k++){
        const f=hash(d,27+k),w=(k? .36+1.22*f:1.8+2.3*f),l=w*(.35+.30*hash(d,11+k)),h=Math.min(1.05,w*(.29+.11*f))
        const run=k?(2.5+3*f)*(k%2?1:-1):0,down=k?1.8+1.2*f:0
        const X=x+run*tx-down*ux,Z=z+run*tz-down*uz,Y=ground(X,Z)
        // Asymmetrical pentagon: one slumped end, one sharp undercut.
        const ring=[[-.92,-.67],[.23,-1],[1,-.31],[.62,.83],[-.79,.64]]
        const foot=[],cap=[],points=[]
        for(const [a,b] of ring){
          const pt=(f,cap)=>{const x=X+f*(a*w*tx+b*l*ux),z=Z+f*(a*w*tz+b*l*uz),floor=ground(x,z)
            const y=cap?Math.min(floor+1.4*h,Math.max(floor-.07,Y+h*(.68+.17*a)+.14*b*l)):floor-.095
            return [x,y,z]}
          foot.push(pt(1,false));cap.push(pt(.87,true))
        }
        const all=[...foot,...cap]
        // A plate may bridge a small crack, never span a deep gully.
        if(foot.some(([x,y,z],i)=>{const b=foot[(i+1)%5];return Math.abs(.5*(y+b[1])-ground(.5*(x+b[0]),.5*(z+b[2])))>.42}))continue
        if(all.some(([x,y,z])=>!Number.isFinite(y)||Math.abs(x-c.center(-z))-c.half(-z)<58.5||safe(x,-z)<.99||z>top||z<bottom||
          Math.hypot(x-lo.x,y-lo.y,z-lo.z)>rad-.01))continue
        const tri=(a,b,c)=>{const [i,j,k]=b.map((x,i)=>x-a[i]),[u,v,w]=c.map((x,i)=>x-a[i]),n=[j*w-k*v,k*u-i*w,i*v-j*u],m=Math.hypot(...n)||1
          for(const p of [a,b,c])points.push([p,n.map(x=>x/m)])}
        // tx,ux is a positive x-z chart, so reverse the top winding.
        for(let i=0;i<5;i++){const j=(i+1)%5;tri(foot[i],cap[j],foot[j]);tri(foot[i],cap[i],cap[j])}
        for(let i=1;i<4;i++)tri(cap[0],cap[i+1],cap[i])
        for(const v of points)out.push(v)
      }
    }
  }
  const extra=Math.max(...strips.map(x=>x.length));if(!extra)return
  const spare=rows+2,bands=half+extra,ix=Array.from(g.index.array,i=>i<half?i:i+extra)
  for(const [name,size] of [['position',3],['uv',2],['normal',3],['cond',4]]){
    const old=attrs[name].array,data=new Float32Array(2*bands*size)
    for(let s=0;s<2;s++){
      const off=s*bands;data.set(old.subarray(s*half*size,(s+1)*half*size),off*size)
      for(let k=0;k<extra;k++){
        // Unindexed padding keeps the old two seam strips exactly aligned; it copies a point inside the strip, never one on a seam.
        const v=strips[s][k],i=(off+half+k)*size
        if(!v){data.set(old.subarray((s*half+spare)*size,(s*half+spare+1)*size),i);continue}
        const [[x,y,z],n]=v
        data.set(name==='position'?[x,y,z]:name==='normal'?n:name==='uv'?[x-c.center(-z),c.half(-z)]:[-1,0,0,0],i)
        if(name==='position')ix.push(off+half+k)
      }
    }
    g.setAttribute(name,new Float32BufferAttribute(data,size))
  }
  g.setIndex(ix)
}
