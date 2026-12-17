import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const PI=Math.PI, TAU=2*PI
export const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export const up=vec(0,1,0)
export function group(parent, x=0,y=0,z=0) {
  const g=new T.Group()
  g.position.set(x,y,z)
  if(parent)parent.add(g)
  return g
}
export function put(g,geometry,material,x=0,y=0,z=0){
  const m=new T.Mesh(geometry,material)
  m.position.set(x,y,z)
  m.castShadow=m.receiveShadow=true
  g.add(m)
  return m
}
// Vertical elliptical profiles. Each row has height, two radii, longitudinal
// offset and optional lateral offset. The ends can be rounded with extra rows.
export function loft(profile,n=24,modify=null){
  const pos=[],uv=[],idx=[]
  for(let i=0;i<profile.length;i++){
    const [y,a,b,z=0,x=0]=profile[i]
    for(let j=0;j<n;j++){
      const theta=j/n*TAU
      let p=vec(x+Math.cos(theta)*a,y,z+Math.sin(theta)*b)
      if(modify)p=modify(p,i,theta)
      pos.push(p.x,p.y,p.z)
      uv.push(j/n,i/(profile.length-1))
      if(i>0){
        const k=(i-1)*n+j,l=(i-1)*n+(j+1)%n
        idx.push(k,k+n,l,l,k+n,l+n)
      }
    }
  }
  const last=(profile.length-1)*n
  for(let i=1;i<n-1;i++){idx.push(0,i,i+1,last,last+i+1,last+i)}
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  return g
}
export function ellipsoid(w,h,d,seg=18){
  return new T.SphereGeometry(1,seg,Math.max(6,Math.floor(.68*seg))).scale(w,h,d)
}
export function box(w,h,d,r=0,n=2){
  if(r<0)throw new Error('Negative radius');return r?new RoundedBoxGeometry(w,h,d,n,r):new T.BoxGeometry(w,h,d)
}
export function tube(points,r,segments=6){
  const nodes=points.map(a=>a.isVector3?a:vec(...a))
  if(nodes.length===2)return rod(nodes[0],nodes[1],r,r,segments)
  return new T.TubeGeometry(new T.CatmullRomCurve3(nodes),Math.max(6,nodes.length*2),r,segments,false)
}
export function rod(a,b,r,rt=r,n=8){
  const delta=b.clone().sub(a)
  const g=new T.CylinderGeometry(rt,r,delta.length(),n)
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,delta.normalize()))
  return g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2)
}
// Bake all the hard details on each articulated part into one draw call.
export class Parts {
  parts=[]
  add(g,color,x=0,y=0,z=0,rx=0,ry=0,rz=0){
    if(rx||ry||rz)g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz,'YXZ')))
    if(x||y||z)g.translate(x,y,z)
    if(!g.index){
      const idx=[]
      for(let i=0;i<g.attributes.position.count;i++)idx.push(i)
      g.setIndex(idx)
    }
    for(const name in g.attributes)if(!['position','normal','color'].includes(name))g.deleteAttribute(name)
    if(!g.attributes.normal)g.computeVertexNormals()
    if(color!==null){
      const col=new T.Color(color)
      const a=new Float32Array(g.attributes.position.count*3)
      for(let i=0;i<a.length;i+=3)col.toArray(a,i)
      g.setAttribute('color',new T.BufferAttribute(a,3))
    }
    this.parts.push(g)
    return this
  }
  block(c,x,y,z,w,h,d,r=0,rx=0,ry=0,rz=0,n=2){return this.add(box(w,h,d,r,n),c,x,y,z,rx,ry,rz)}
  oval(c,x,y,z,w,h,d,rx=0,ry=0,rz=0,n=16){return this.add(ellipsoid(w,h,d,n),c,x,y,z,rx,ry,rz)}
  line(c,r,...points){return this.add(tube(points,r),c)}
  bar(c,r,a,b,rt=r,n=8){return this.add(rod(vec(...a),vec(...b),r,rt,n),c)}
  geo(){
    const g=mergeGeometries(this.parts,false)
    for(const o of this.parts)o.dispose()
    this.parts=[]
    return g
  }
  mesh(parent,mat){return put(parent,this.geo(),mat)}
}
export function canvasTexture(w,h,paint,linear=false){
  const el=document.createElement('canvas')
  el.width=w
  el.height=h
  const c=el.getContext('2d')
  paint(c,w,h)
  const map=new T.CanvasTexture(el)
  if(!linear)map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}
export function disposeTree(root, keep=new Set()){
  const mats=new Set(),geos=new Set()
  root.traverse(m=>{
    if(m.geometry)geos.add(m.geometry)
    if(m.isInstancedMesh)m.dispose()
    if(m.isSkinnedMesh)m.skeleton.dispose()
    if(m.material)for(const a of [].concat(m.material))mats.add(a)
    if(m.customDepthMaterial)mats.add(m.customDepthMaterial)
  })
  for(const g of geos)if(!keep.has(g))g.dispose()
  for(const m of mats)if(!keep.has(m)){
    for(const t of [m.map,m.alphaMap,m.normalMap])if(t&&!keep.has(t)&&!t.userData.shared)t.dispose()
    m.dispose()
  }
  root.removeFromParent()
}
