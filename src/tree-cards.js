// Upload-ready buffers. Each tree still gets the same two crossed quads,
// vertices and winding. In an open plot all leading quads precede the crosses:
// drawRange can show just one card per distant tree without a second index.
import * as T from 'three'
import {put} from './mesh.js'
export function* treeCards(parent,items,material,silver,bare,split=false){
  if(!items.length)return
  const n=items.length,v=n*8,pos=new Float32Array(v*3),uv=new Float32Array(v*2),color=new Float32Array(v*3),bend=new Float32Array(v*4)
  const idx=v-1>=65535?new Uint32Array(n*12):new Uint16Array(n*12),crowned=new Array(n)
  let k=0
  for(const t of items){
    const {x,y,d,h,tx,sway,lean,facing,glow}=t,z=-d,width=.25*h*t.width
    const ambient=.56+.14*Math.sin(x),u=.25*(tx%4),vv=tx<4?.5:0
    for(let cross=0;cross<2;cross++){
      const rot=cross?t.rot+1.38:t.rot,w=cross?width*.89:width,ax=w*Math.cos(rot)*facing,dz=Math.sin(rot)*w*facing
      const i=8*k+4*cross,j=split?6*(k+cross*n):12*k+6*cross
      idx[j]=i;idx[j+1]=i+1;idx[j+2]=i+2;idx[j+3]=i;idx[j+4]=i+2;idx[j+5]=i+3
      const bright=glow*(cross?.74:1),white=silver&&bare(tx)
      for(let c=0;c<4;c++){
        const p=i+c,top=c>=2,right=c===1||c===2,f=top?1:ambient
        pos[p*3]=top?(right?x+ax+sway:x-ax+sway):(right?x+ax:x-ax)
        pos[p*3+1]=top?y+h:y;pos[p*3+2]=top?(right?z+dz+lean:z-dz+lean):(right?z+dz:z-dz)
        uv[p*2]=u+(right?.2493:.0007);uv[p*2+1]=vv+(top?.499:.001)
        if(white){
          const q=Math.min(1.14,bright)*(.26+.74*f);color[p*3]=color[p*3+1]=color[p*3+2]=q
        }else{color[p*3]=f*bright;color[p*3+1]=f*bright*(.965+.035*f);color[p*3+2]=bright*(.59+.41*f)}
        bend[p*4]=x;bend[p*4+1]=z;bend[p*4+2]=h;bend[p*4+3]=t.e
      }
    }
    crowned[k]=+(t.near||!!t.dry)
    if((++k&127)===0)yield
  }
  const g=new T.BufferGeometry();g.setIndex(new T.BufferAttribute(idx,1))
  for(const [name,a,size] of [['position',pos,3],['uv',uv,2],['color',color,3],['bend',bend,4]])g.setAttribute(name,new T.BufferAttribute(a,size))
  const mesh=put(parent,g,material);mesh.userData.crowned=crowned;mesh.renderOrder=4
  return mesh
}
