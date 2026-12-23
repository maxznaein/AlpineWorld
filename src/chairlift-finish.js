// Small visual primitives for the chairlift. Shapes stay in their existing
// envelopes; plans, carrier sample, restraint and rider contacts live elsewhere.
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// A shallow chamfer in X/Z, with the same flat height and maximum extent as
// the original box. With distinct face normals, 28 triangles including caps.
export function trimBox(w,h,d,bevel){
  const x=w*.5,y=h*.5,z=d*.5,k=Math.min(bevel,x*.9,z*.9)
  const ring=[[-x,-z+k],[-x+k,-z],[x-k,-z],[x,-z+k],[x,z-k],[x-k,z],[-x+k,z],[-x,z-k]]
  const p=[],index=[]
  for(let a=0;a<8;a++){
    const [ax,az]=ring[a],[bx,bz]=ring[(a+1)%8],j=p.length/3
    p.push(ax,-y,az,ax,y,az,bx,y,bz,bx,-y,bz)
    index.push(j,j+1,j+2,j,j+2,j+3)
  }
  for(const s of [-1,1]){
    const j=p.length/3
    for(const [a,b] of ring)p.push(a,s*y,b)
    for(let a=1;a<7;a++)s>0?index.push(j,j+a+1,j+a):index.push(j,j+a,j+a+1)
  }
  const g=new T.BufferGeometry()
  g.setIndex(index)
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.computeVertexNormals()
  return g
}

// One grooved wheel with alternating spokes cast in relief via vertex paint.
// Its pivots are fixed; only the wheels' marked vertices turn, in the
// original single infrastructure draw. Zeroed attributes mark everything else.
export function ropeWheel(r,width,segments){
  const p=[],n=[],co=[],ix=[]
  const a=new T.Color('#272f39'),b=new T.Color('#8c9aa6'),c=new T.Color('#71818e'),hub=new T.Color('#566777')
  const v=(x,y,z,nx,ny,nz,paint)=>{const j=p.length/3;p.push(x,y,z);n.push(nx,ny,nz);co.push(paint.r,paint.g,paint.b);return j}
  const scale=r<1?.82:.87
  const rings=[[-width/2,r],[0,r*scale],[width/2,r]]
  for(let k=0;k<segments;k++){
    const t=k*2*Math.PI/segments,u=(k+1)*2*Math.PI/segments
    const x=Math.cos(t),z=Math.sin(t),X=Math.cos(u),Z=Math.sin(u)
    for(let j=1;j<rings.length;j++){
      const [y0,r0]=rings[j-1],[y1,r1]=rings[j],d=Math.hypot(y1-y0,r1-r0),oy=(r0-r1)/d,ox=(y1-y0)/d
      const paint=s=>s?c:a
      const i=v(r0*x,y0,r0*z,ox*x,oy,ox*z,paint(j===1))
      v(r1*x,y1,r1*z,ox*x,oy,ox*z,paint(j===2));v(r0*X,y0,r0*Z,ox*X,oy,ox*Z,paint(j===1));v(r1*X,y1,r1*Z,ox*X,oy,ox*Z,paint(j===2))
      ix.push(i,i+1,i+2,i+2,i+1,i+3)
    }
    for(const s of [-1,1]){
      const y=s*width/2,color=k%2?hub:b
      const i=v(0,y,0,0,s,0,hub)
      v(r*x,y,r*z,0,s,0,color);v(r*X,y,r*Z,0,s,0,color)
      if(s>0)ix.push(i,i+2,i+1)
      else ix.push(i,i+1,i+2)
    }
  }
  const g=new T.BufferGeometry()
  g.setIndex(ix)
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(n,3))
  g.setAttribute('color',new T.Float32BufferAttribute(co,3))
  return g
}
export function wheelAt(parts,g,x,y,z,rate){
  const v=new Float32Array(g.attributes.position.count*4)
  for(let k=0;k<v.length;k+=4){v[k]=x;v[k+1]=y;v[k+2]=z;v[k+3]=rate}
  parts.add(g,null,x,y,z)
  g.setAttribute('wheelPivot',new T.BufferAttribute(v,4))
  return parts
}
export function wheelBatch(parts){
  for(const g of parts.parts)if(!g.hasAttribute('wheelPivot')){
    g.setAttribute('wheelPivot',new T.BufferAttribute(new Float32Array(g.attributes.position.count*4),4))
  }
  return parts.geo()
}
// The shadow map cannot show a bolt: a second list behind the triangles that are seen, with those of 20 cm and
// more only, for the shadow pass. `pieces`: {from,to} stretches that keep one of their own, `dark`.
export function shadowList(g,pieces=[{from:0,to:g.index.count}]){
  const p=g.attributes.position.array,ix=g.index.array,n=ix.length,out=[]
  const far=(a,b)=>(p[a]-p[b])**2+(p[a+1]-p[b+1])**2+(p[a+2]-p[b+2])**2>.04
  for(const q of pieces){
    const at=n+out.length
    for(let i=q.from;i<q.to;i+=3){
      const a=3*ix[i],b=3*ix[i+1],c=3*ix[i+2]
      if(far(a,b)||far(b,c)||far(c,a))out.push(ix[i],ix[i+1],ix[i+2])
    }
    q.dark=[at,n+out.length]
  }
  const all=new ix.constructor(n+out.length);all.set(ix);all.set(out,n)
  g.setIndex(new T.BufferAttribute(all,1)).setDrawRange(0,n)
  g.userData.seen=n;g.userData.dark=[n,out.length]
  return g
}
export function thriftyShadow(mesh){
  mesh.onBeforeShadow=(r,m,c,s,g)=>{if(g.userData.dark)g.setDrawRange(...g.userData.dark)}
  mesh.onAfterShadow=(r,m,c,s,g)=>{if(g.userData.dark)g.setDrawRange(g.userData.first??0,g.userData.seen)}
}
// A line of kilometres in one batch, its pieces {d,g} in order down the hill, of which nearPieces() leaves those within
// `reach` metres of d, in the shadows too.
export function pieced(list){
  let to=0
  const pieces=list.sort((a,b)=>a.d-b.d).map(({d,g})=>({d,from:to,to:to+=g.index.count})),g=mergeGeometries(list.map(q=>q.g),false)
  for(const q of list)q.g.dispose()
  shadowList(g,pieces).userData.pieces=pieces
  return g
}
export function nearPieces(mesh,d,reach=230){
  const g=mesh.geometry,near=g.userData.pieces.filter(q=>Math.abs(q.d-d)<reach),a=near[0],z=near.at(-1),u=g.userData
  if(!(mesh.visible=near.length>0))return
  u.first=a.from;u.seen=z.to-a.from;if(a.dark)u.dark=[a.dark[0],z.dark[1]-a.dark[0]]
  g.setDrawRange(u.first,u.seen)
}
// `axis`: a line that does not run along z turns its small wheels about its own.
export function wheelMotion(material,time,range,hasNormals,axis=null){
  material.customProgramCacheKey=()=>hasNormals?'chairlift-wheel-paint':'chairlift-wheel-shadow'
  material.onBeforeCompile=s=>{
    s.uniforms.chairTime=time;s.uniforms.chairWheelRange=range
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
attribute vec4 wheelPivot;
uniform float chairTime;
uniform float chairWheelRange;
vec3 chairRotate(vec3 p,vec3 home,float rate){
  bool drive=abs(rate)<3.;
  float a=chairTime*rate,s=sin(a),c=cos(a);
  vec3 q=p-home;
  return home+(drive?vec3(c*q.x+s*q.z,q.y,c*q.z-s*q.x):vec3(q.x,c*q.y-s*q.z,s*q.y+c*q.z));
}
bool wheelNear(vec4 w) {
  return w.w!=0. && distance(cameraPosition,(modelMatrix*vec4(w.xyz,1.)).xyz)<chairWheelRange;
}`)
    if(axis){
      s.uniforms.chairAxis={value:axis}
      s.vertexShader=s.vertexShader.replace('uniform float chairTime;','uniform float chairTime;\nuniform vec3 chairAxis;')
        .replace(':vec3(q.x,c*q.y-s*q.z,s*q.y+c*q.z)',':q*c+cross(chairAxis,q)*s+chairAxis*dot(chairAxis,q)*(1.-c)')
    }
    if(hasNormals){
      // This exact warm colour belongs only to lit glazing in this batch.
      // Simulate the little glow without adding a light, texture or draw.
      const pane=new T.Color('#efbc78').toArray().map(v=>v.toFixed(6)).join(',')
      s.vertexShader=s.vertexShader
        .replace('#include <common>','#include <common>\nvarying float litChairPane;')
        .replace('#include <color_vertex>',`#include <color_vertex>
litChairPane=1.-step(.001,distance(color,vec3(${pane})));`)
      s.fragmentShader=s.fragmentShader
        .replace('#include <common>','#include <common>\nvarying float litChairPane;')
        .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.14,.067,.025)*litChairPane;')
      s.vertexShader=s.vertexShader.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
if(wheelNear(wheelPivot))objectNormal=chairRotate(objectNormal,vec3(0.),wheelPivot.w);`)
    }
    s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
if(wheelNear(wheelPivot))transformed=chairRotate(transformed,wheelPivot.xyz,wheelPivot.w);`)
  }
  return material
}

// Wheel-centred dimensions. The terminal supports stay inside the existing
// post's collider and the old cowling envelope. Keep clear of the chair
// sweep below the rope; everything wider is above the carrier grip.
export const terminal={baseWidth:1.65,baseDepth:1.63,roof:[3.45,3.25,2.27],deck:.24,
  feet:[[-.34,-.17],[.34,-.17],[0,.47]],footWidth:.41,footDepth:.37,stemWidth:.35,stemDepth:.31,
  name:{end:3.228,side:3.428,y:1.10,w:3.15,h:.67}}
// The housing, bottom to top: height over the rope, width, depth, chamfer.
export const terminalRings=[[terminal.deck,6.44,6.08,.52],[.46,6.86,6.40,.53],[1.36,6.82,6.38,.54],[1.82,6.16,5.84,.59],[1.98,4.78,5.04,.49]]

// Eight chamfered corners at each height. This continuous rolled roof skin
// replaces the box + slab surfaces without new meshes or materials.
function cowling(rings){
  const verts=[],indices=[]
  const ring=([y,w,d,k])=>{
    const x=w/2,z=d/2
    return [[-x,y,-z+k],[-x+k,y,-z],[x-k,y,-z],[x,y,-z+k],[x,y,z-k],[x-k,y,z],[-x+k,y,z],[-x,y,z-k]]
  }
  const rows=rings.map(ring)
  for(let j=1;j<rows.length;j++)for(let i=0;i<8;i++){
    const k=(i+1)%8,o=verts.length/3,a=rows[j-1],b=rows[j]
    verts.push(...a[i],...b[i],...b[k],...a[k])
    indices.push(o,o+1,o+2,o,o+2,o+3)
  }
  for(const [i,reverse] of [[0,false],[rows.length-1,true]]){
    const o=verts.length/3
    for(const point of rows[i])verts.push(...point)
    for(let j=1;j<7;j++)reverse?indices.push(o,o+j+1,o+j):indices.push(o,o+j,o+j+1)
  }
  const g=new T.BufferGeometry().setIndex(indices).setAttribute('position',new T.Float32BufferAttribute(verts,3))
  g.computeVertexNormals()
  return g
}

// Separate local groups are useful for bounding the supports away from the
// wheel sweep. Both are merged into the existing infrastructure draw.
export function terminalStructure(frame,skin,paint,ground,gripHeight,top){
  const {baseWidth,baseDepth,feet,footWidth,footDepth,stemWidth,stemDepth,name}=terminal
  // Keep the uphill-facing unload plate ahead of the leg fronts below the drive.
  const zinc='#8d9ca8',charcoal='#293742',steel='#495b6a',blueGrey='#738c9b'
  for(const [x,z] of feet){
    const y=ground(x,z)
    const foot=top?'#516574':'#637486'
    frame.block(foot,x,y+.055,z,footWidth,.30,footDepth)
      .block(steel,x,(y+.16+gripHeight)/2-.16,z,stemWidth,gripHeight-y-.18,stemDepth)
      .block(zinc,x,y+.25,z,stemWidth+.045,.12,stemDepth+.042)
      .block(charcoal,x,gripHeight-1.4,z,stemWidth+.036,.47,stemDepth+.03)
    // A small bright front flange is enough; no geometry under either rope.
    frame.block(blueGrey,x+.199,gripHeight-3.2,z,.017,2.10,.065)
  }
  // The three legs make the end a structure at either the piste or the
  // line viewpoint. Short diagonals tie its drive frame and base together.
  for(let i=0;i<feet.length;i++){
    const a=feet[i],b=feet[(i+1)%feet.length],low=Math.max(ground(...a),ground(...b))+.72
    for(const [y,h] of [[low,low+3.4],[gripHeight-5.1,gripHeight-1.42]])
      frame.bar(i===0?charcoal:steel,.082,[a[0],y,a[1]],[b[0],h,b[1]],.082,6)
  }
  frame.block(steel,0,gripHeight-.64,0,.72,.24,1.08)
    .block(charcoal,0,gripHeight-.305,0,1.12,.69,.92)
  skin.add(cowling(terminalRings),paint,0,gripHeight,0)
    .add(cowling([[1.83,6.15,5.82,.59],[2.10,5.60,5.40,.63],[2.25,4.34,4.77,.64],[2.27,3.86,4.31,.60]]),'#eef6ff',0,gripHeight,0)
  for(const f of [-1,1]){
    // Riveted push-out fascia: the plaque faces the viewer, ahead of the
    // cowl shoulder and low enough for the names to read from below.
    skin.block(charcoal,0,gripHeight+name.y,f*3.203,3.27,.75,.046)
      .block(blueGrey,0,gripHeight+.40,f*3.187,4.46,.085,.04)
      .block(charcoal,f*3.404,gripHeight+name.y,0,.045,.75,3.27)
      .block(blueGrey,f*3.403,gripHeight+.40,0,.04,.085,4.55)
    for(const e of [-1,1]){
      // Smoked inspection windows and small pinned steel panel ends.
      skin.block('#3e535e',e*2.02,gripHeight+.93,f*3.148,.65,.54,.048)
        .add(new T.PlaneGeometry(.48,.37).rotateY(f>0?0:Math.PI),e===f?'#efbc78':'#78949f',e*2.02,gripHeight+.93,f*3.175)
        .add(new T.PlaneGeometry(.36,.32).rotateY(f*Math.PI/2),'#48646f',f*3.41,gripHeight+.92,e*2.14)
    }
  }
}

// The placards sit outside the opaque fascia on all four faces but still
// inside the old envelope. Side ones are legible when riding beside a station.
export function terminalSignPlanes(){
  const {end,side,y,w,h}=terminal.name
  return [
    ...[-1,1].map(f=>new T.PlaneGeometry(w,h).rotateY(f>0?0:Math.PI).translate(0,y,f*end)),
    ...[-1,1].map(f=>new T.PlaneGeometry(w,h).rotateY(f*Math.PI/2).translate(f*side,y,0))
  ]
}
// The close finish of homestead.js on a batch that has wheels in it.
export function craftedWheels(mat,time,range,axis=null){
  const craft=mat.onBeforeCompile
  wheelMotion(mat,time,range,true,axis)
  const turn=mat.onBeforeCompile
  mat.onBeforeCompile=s=>{turn(s);craft(s)}
  mat.customProgramCacheKey=()=>'homestead-wheels'+(axis?'-axis':'')
  return mat
}
