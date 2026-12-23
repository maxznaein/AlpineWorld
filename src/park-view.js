// What the terrain park looks like (park.js lays it out): rails, boxes,
// jibs and walls, the pipe's coping and dye lines, the S/M/L boards at the
// entrance and a board at the pipe's drop-in (their painted faces too),
// baked into one mesh for each stretch of the run, and a few sparks or
// snow bits under a rider who is sliding (drawn only then). While riding,
// two stretches are drawn and one casts shadows, so the park costs at most
// four draw calls with the sparks. Built once a course, disposed with it
// (world.js). Snow ramps, decks, kickers and the pipe itself are the snow
// mesh (alpine.js) drawn from the same heights.
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {Parts,put,group,disposeTree,canvasTexture} from './mesh.js'
import {lines,entrance} from './park.js'
const {sin,cos,hypot,max,min,PI}=Math
const steel='#a3afbb',post='#56616d',wood='#8b5c3c',woodDark='#5d3c27',plastic='#eef2f6',snow='#f3f7fc',dye='#2f74d8',tube=['#d9532c','#f1f1ee'],frame='#2a3540'
const lineColor=i=>lines[i].color
// Metres of run in each mesh.
export const span=300
const W=1024,H=512,TH=256,TW=128
const tileId={steel:0,paint:1,deck:2,panel:3,wood:4,guide:5,frost:6}
const white=[.9375,.25]
// Paint lives in the previously blank half of the sign atlas. Fixtures keep
// the same triangles, vertex layout, material, texture fetch and draw calls.
function surface(g,skin,tcoords){
  let uv
  for(let i=0;i<g.attributes.position.count;i++){
    const spec=skin(i)
    if(!spec)continue
    if(!uv){
      uv=new Float32Array(g.attributes.position.count*2)
      for(let j=0;j<uv.length;j++)uv[j]=white[j%2]
    }
    const [u,v]=tcoords(i,spec)
    uv[2*i]=(tileId[spec]*TW+4+u*(TW-8))/W
    uv[2*i+1]=1-(TH+4+(1-v)*(TH-8))/H
  }
  if(uv)g.setAttribute('uv',new T.BufferAttribute(uv,2))
}
// Give the already-built park block its own UVs; Parts elsewhere keeps
// just positions, normals and colours.
function boxFinish(list,skins,...a){
  list.block(...a)
  const g=list.parts.at(-1),n=g.attributes.normal,p=g.attributes.position
  const bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]
  for(let i=0;i<p.count;i++){
    const q=[p.getX(i),p.getY(i),p.getZ(i)]
    q.forEach((v,k)=>{bounds[k]=min(bounds[k],v);bounds[k+3]=max(bounds[k+3],v)})
  }
  const coord=(i,k)=>([p.getX(i),p.getY(i),p.getZ(i)][k]-bounds[k])/max(.001,bounds[k+3]-bounds[k])
  if(skins[0]==='frost'){
    const color=g.attributes.color,dust=new T.Color('#c8d6e6')
    for(let i=0;i<n.count;i++)if(n.getY(i)>.9)color.setXYZ(i,dust.r,dust.g,dust.b)
  }
  surface(g,i=>n.getY(i)>.9?skins[0]:n.getY(i)<-.9?null:skins[1],(i,skin)=>{
    const x=coord(i,0),y=coord(i,1),z=coord(i,2)
    if(skin==='frost')return [x,z]
    const across=Math.abs(n.getX(i))>.7?z:x
    return skin==='wood'?[y,across]:[across,y]
  })
}

// A straight piece between two world points: a cuboid whose top runs along
// a-b, `w` wide and `h` deep below it, down to the snow when `ground` gives
// the snow heights at both ends. Faces are not shared, so it shades flat.
function slab(list,a,b,w,h,top,side,ground=null,finish=null){
  const dx=b[0]-a[0],dz=b[2]-a[2],l=hypot(dx,dz)||1,nx=-dz/l*w,nz=dx/l*w
  const ya=a[1],yb=b[1],la=ground?ground[0]:ya-h,lb=ground?ground[1]:yb-h
  const P=[[a[0]-nx,ya,a[2]-nz],[a[0]+nx,ya,a[2]+nz],[b[0]+nx,yb,b[2]+nz],[b[0]-nx,yb,b[2]-nz],
    [a[0]-nx,la,a[2]-nz],[a[0]+nx,la,a[2]+nz],[b[0]+nx,lb,b[2]+nz],[b[0]-nx,lb,b[2]-nz]]
  const faces=[[0,1,2,3,top],[1,5,6,2,side],[3,7,4,0,side],[0,4,5,1,side],[2,6,7,3,side]]
  const pos=[],col=[]
  for(const [i,j,k,m,c] of faces){
    const cc=new T.Color(c)
    for(const n of [i,j,k,i,k,m]){pos.push(...P[n]);col.push(cc.r,cc.g,cc.b)}
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(col,3))
  g.computeVertexNormals()
  list.add(g,null)
  if(finish){
    const uTop=[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]],uSide=[[0,1],[0,0],[1,0],[0,1],[1,0],[1,1]]
    surface(g,i=>finish[i<6?0:1],i=>(i<6?uTop:uSide)[i%6])
  }
}
// A round bar between two world points.
function bar(list,a,b,r,color,n=6,skin=null){
  const A=new T.Vector3(...a),B=new T.Vector3(...b),D=B.clone().sub(A),g=new T.CylinderGeometry(r,r,D.length(),n,1,true)
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),D.normalize()))
  g.translate((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2)
  const baseUV=skin&&g.attributes.uv
  list.add(g,color)
  if(skin)surface(g,()=>skin,i=>{
    const u=baseUV.getX(i),v=baseUV.getY(i)
    // The buffed crown follows the actual upper normals on the riding rail.
    // The paint and timber marks instead follow the cylinder as it turns.
    if(skin==='steel')return [.5+.5*g.attributes.normal.getY(i),v]
    return skin==='wood'?[v,u]:[u,v]
  })
}
// The top line of a feature as world points, and the snow under each.
function track(c,f){
  return f.pts.map(([t,y])=>{const x=f.xa+(f.xb-f.xa)*t,d=f.d0+(f.d1-f.d0)*t;return {p:[x,y,-d],g:c.heightAt(x,d),t,x,d}})
}
function feature(list,c,f){
  const pts=track(c,f),L=lineColor(f.line)
  const seg=(fn)=>{for(let i=1;i<pts.length;i++)fn(pts[i-1],pts[i],i)}
  if(f.jib==='rail'){
    seg((a,b)=>bar(list,a.p,b.p,.035,steel,6,'steel'))
    // Posts every few metres on base plates, in the line's colour.
    const n=max(2,Math.round(f.len/3.2))
    for(let k=0;k<=n;k++){
      const t=.04+.92*k/n,x=f.xa+(f.xb-f.xa)*t,d=f.d0+(f.d1-f.d0)*t,y=topOf(f,t),g=c.heightAt(x,d)
      if(y-g>.12)bar(list,[x,y-.03,-d],[x,g-.15,-d],.045,L,5,'paint')
      boxFinish(list,['steel','paint'],post,x,g+.01,-d,.34,.06,.34)
    }
  }else if(f.jib==='box'){
    // A plastic top with a skirt to the snow in the line's colour.
    seg((a,b)=>{slab(list,a.p,b.p,f.w,.02,plastic,L,[min(a.g,a.p[1])-.12,min(b.g,b.p[1])-.12],['deck','panel'])})
  }else if(f.jib==='log'){
    seg((a,b)=>bar(list,[a.p[0],a.p[1]-.2,a.p[2]],[b.p[0],b.p[1]-.2,b.p[2]],.21,wood,9,'wood'))
    for(const k of [0,pts.length-1]){const q=pts[k];bar(list,[q.p[0],q.p[1]-.2,q.p[2]+(k?-.03:.03)],[q.p[0],q.p[1]-.2,q.p[2]+(k?.03:-.03)],.215,'#c9a57a',9)}
    for(const t of [.2,.8]){const x=f.xa+(f.xb-f.xa)*t,d=f.d0+(f.d1-f.d0)*t,y=topOf(f,t),g=c.heightAt(x,d);boxFinish(list,['wood','wood'],woodDark,x,(y-.3+g)/2,-d,.55,max(.1,y-.3-g+.1),.22)}
  }else if(f.jib==='tube'){
    // Striped bands, so the eye reads it rolling past.
    const n=6
    for(let k=0;k<n;k++){
      const t0=k/n,t1=(k+1)/n,p0=[f.xa+(f.xb-f.xa)*t0,topOf(f,t0)-.32,-(f.d0+(f.d1-f.d0)*t0)],p1=[f.xa+(f.xb-f.xa)*t1,topOf(f,t1)-.32,-(f.d0+(f.d1-f.d0)*t1)]
      bar(list,p0,p1,.33,tube[k%2],10,'paint')
    }
    for(const t of [.15,.85]){const x=f.xa+(f.xb-f.xa)*t,d=f.d0+(f.d1-f.d0)*t,y=topOf(f,t),g=c.heightAt(x,d);list.block(L,x,(y-.55+g)/2,-d,.8,max(.1,y-.55-g+.1),.25)}
  }else if(f.jib==='wall'){
    // The wall stands just off the line ridden, taller than the path up it.
    const s=f.wallSide,ox=f.ed*.42*s,oz=f.ex*.42*s
    const a=pts[0],b=pts.at(-1)
    const ga=c.heightAt(a.x+ox,a.d+oz)-.2,gb=c.heightAt(b.x+ox,b.d+oz)-.2
    const A=[a.x+ox,ga+f.tall,-(a.d+oz)],B=[b.x+ox,gb+f.tall,-(b.d+oz)]
    slab(list,A,B,.06,0,woodDark,wood,[ga,gb],['wood','wood'])
    // Posts at the ends and the middle, and a capping rail.
    for(const t of [0,.5,1]){const x=mix(A[0],B[0],t),z=mix(A[2],B[2],t),g=mix(ga,gb,t),y=mix(A[1],B[1],t);boxFinish(list,['steel','paint'],frame,x,(g+y)/2,z,.16,y-g+.1,.16,0,0,f.dir)}
    bar(list,[A[0],A[1]+.04,A[2]],[B[0],B[1]+.04,B[2]],.05,L,6,'paint')
  }
}
const mix=(a,b,t)=>a+(b-a)*t
function topOf(f,t){
  const p=f.pts
  for(let i=1;i<p.length;i++)if(t<=p[i][0]){const a=p[i-1],b=p[i];return a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0])}
  return p.at(-1)[1]
}
// The pipe's vertical: a crisp face at each wall top, and a blue dye line
// on each deck so the lip reads from the drop-in.
function pipe(chunk,c,P){
  const step=4
  for(const side of [-1,1]){
    for(let d=P.d0;d<P.d1;d+=step){
      // A stretch is asked for only where a slab goes in it: the exit's
      // taper adds none, and an empty stretch has nothing to merge.
      const list={add:(...a)=>chunk(d).add(...a)}
      const e=min(P.d1,d+step),dep0=P.depth(d),dep1=P.depth(e)
      const at=(dd,u)=>[c.center(dd)+u,P.base(dd),-dd]
      const u=side*P.lip
      if(dep0>P.V&&dep1>P.V){
        const a=at(d,u),b=at(e,u)
        // The face, from the top of the circle to the deck.
        slab(list,[a[0]+side*.04,a[1],a[2]],[b[0]+side*.04,b[1],b[2]],.04,0,snow,snow,[a[1]-P.V-.25,b[1]-P.V-.25])
      }
      if(dep0>.4&&dep1>.4){
        const a=at(d,side*(P.lip+.55)),b=at(e,side*(P.lip+.55))
        // This is the visible dye strip outside the lip, not the skiable wall.
        slab(list,[a[0],a[1]+.025,a[2]],[b[0],b[1]+.025,b[2]],.22,0,dye,dye,[a[1]-.02,b[1]-.02],['guide','guide'])
      }
    }
  }
}
// The boards: one over each lane at the entrance, and one at the pipe.
// Four unchanged sign faces above the park's material strips.
function paint(ctx){
  ctx.fillStyle='#ffffff';ctx.fillRect(0,TH,W,H-TH)
  paintSurfaces(ctx)
  const tiles=[...lines.map(L=>({mark:L.id,word:L.name.toUpperCase()+' LINE',color:L.color})),{mark:'U',word:'HALFPIPE',color:'#2f74d8'}]
  tiles.forEach((t,i)=>{
    const x=i*256
    ctx.fillStyle='#0d2c4f';ctx.fillRect(x,0,256,TH)
    ctx.strokeStyle='#f4f7fb';ctx.lineWidth=8;ctx.strokeRect(x+8,8,240,TH-16)
    ctx.fillStyle=t.color;ctx.beginPath()
    // Small is a circle, medium a square, large a diamond: told apart by shape too.
    if(i===0)ctx.arc(x+128,100,62,0,2*PI)
    else if(i===1)ctx.rect(x+70,42,116,116)
    else if(i===2){ctx.moveTo(x+128,30);ctx.lineTo(x+198,100);ctx.lineTo(x+128,170);ctx.lineTo(x+58,100);ctx.closePath()}
    else ctx.arc(x+128,100,62,0,2*PI)
    ctx.fill();ctx.lineWidth=6;ctx.stroke()
    ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.font='bold 84px sans-serif'
    if(i<3)ctx.fillText(t.mark,x+128,129)
    else{ctx.lineWidth=12;ctx.strokeStyle='#ffffff';ctx.beginPath();ctx.moveTo(x+92,72);ctx.lineTo(x+92,112);ctx.arc(x+128,112,36,PI,0,true);ctx.lineTo(x+164,72);ctx.stroke()}
    ctx.font='bold 34px sans-serif';ctx.fillStyle='#f4f7fb'
    ctx.fillText(t.word,x+128,220,224)
  })
}
function paintSurfaces(ctx){
  const tile=(name,stops,horizontal,mark)=>{
    const x=tileId[name]*TW
    ctx.save();ctx.translate(x,TH);ctx.beginPath();ctx.rect(0,0,TW,TH);ctx.clip()
    const grad=ctx.createLinearGradient(0,0,horizontal?TW:0,horizontal?0:TH)
    for(const [i,c] of stops)grad.addColorStop(i,c)
    ctx.fillStyle=grad;ctx.fillRect(0,0,TW,TH)
    // Stable on every load and every device; independent of scenery/course RNG.
    let bits=7419+tileId[name]*39989
    const next=()=>{bits=(Math.imul(bits,1664525)+1013904223)>>>0;return bits/4294967296}
    mark(next);ctx.restore()
  }
  const scratches=(rnd,num,vertical=false,alpha=.15)=>{
    for(let i=0;i<num;i++){
      const x=rnd()*TW,y=rnd()*TH,l=1+rnd()**2*46
      ctx.strokeStyle=i%3?'rgba(48,36,30,'+alpha+')':'rgba(255,255,255,'+(alpha*.9)+')'
      ctx.lineWidth=.28+rnd()*.66
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(vertical?1.1:l),y+(vertical?l:1.3));ctx.stroke()
    }
  }
  tile('steel',[[0,'#7e8994'],[.25,'#a8b0b8'],[.68,'#c3cbd0'],[.88,'#f5f7f8'],[1,'#e0e7eb']],true,r=>{
    scratches(r,400,true,.18)
    for(let i=0;i<90;i++){ctx.fillStyle=i%2?'#6f777e55':'#e7eff26d';ctx.fillRect(r()*TW,r()*TH,1.2,1.4+r()*2)}
  })
  tile('paint',[[0,'#f9f7f4'],[.16,'#eae5df'],[.76,'#d4d0cb'],[1,'#8d8580']],false,r=>{
    scratches(r,125,true,.21)
    for(let i=0;i<52;i++){ctx.fillStyle=i%3?'#77737865':'#ebebedbb';ctx.fillRect(4+r()*120,10+r()*232,.8+r()*3,1+r()*4)}
  })
  tile('deck',[[0,'#c2c9cf'],[.13,'#e4e9ed'],[.33,'#f9f9f6'],[.67,'#f6f5ed'],[.87,'#e4e9ec'],[1,'#bac4cd']],true,r=>{
    scratches(r,430,true,.26)
    for(let i=0;i<8;i++){ctx.fillStyle='#a99c8b29';ctx.fillRect(39+r()*51,r()*40,1.2,120+r()*130)}
  })
  tile('panel',[[0,'#f9f5ed'],[.13,'#dcdedf'],[.82,'#a9abb1'],[1,'#838995']],false,r=>{
    for(const x of [9,TW-10]){
      ctx.fillStyle='#28384675';ctx.fillRect(x-4,0,1,TH)
      for(const y of [28,TH-30]){
        ctx.fillStyle='#303941aa';ctx.beginPath();ctx.arc(x,y,3.1,0,2*PI);ctx.fill()
        ctx.fillStyle='#f3e9dcdb';ctx.beginPath();ctx.arc(x+.45,y-.55,1.5,0,2*PI);ctx.fill()
      }
    }
    scratches(r,155,false,.21)
  })
  tile('wood',[[0,'#e1bb95'],[.21,'#d6c2aa'],[.61,'#b9a285'],[1,'#a78a6d']],false,r=>{
    for(let y=0;y<TH;y+=31.7){ctx.fillStyle='#54412b77';ctx.fillRect(0,y,TW,1.2);ctx.fillStyle='#e5c8a088';ctx.fillRect(0,y+1.3,TW,1.2)}
    for(let i=0;i<240;i++){
      const x=r()*TW,y=r()*TH,w=5+r()*63
      ctx.lineWidth=.3+r()*.70;ctx.strokeStyle=i%3?'#68503a51':'#ffe2be70'
      ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x+w*.27,y-3,x+w*.63,y+2.4,x+w,y+.6);ctx.stroke()
    }
  })
  tile('guide',[[0,'#c3d6ee'],[.13,'#e4eef9'],[.55,'#fdfcfa'],[.93,'#d2e0ef'],[1,'#b2c1d7']],true,r=>{
    // Small lengthwise gouges/weathered flecks in the blue marking only.
    scratches(r,165,true,.16)
    for(let i=0;i<33;i++){ctx.fillStyle='#95a6bf64';ctx.fillRect(r()*TW,r()*TH,1+r()*6,2+r()*14)}
  })
  tile('frost',[[0,'#f1f4fc'],[.38,'#d5e2f3'],[.68,'#eaf1ff'],[1,'#9faec7']],false,r=>{
    // Traces of powder on elevated sign casings. Never on a riding surface.
    for(let i=0;i<240;i++){
      const x=r()*TW,y=r()*TH
      ctx.fillStyle=i%3?'#fdfeffb8':'#7696be43'
      ctx.fillRect(x,y,.4+2*r(),.5+3*r())
    }
    for(let i=0;i<22;i++){ctx.fillStyle='#7e9bb45c';ctx.fillRect(r()*TW,r()*TH,1+r()*11,2+r()*7)}
  })
}
function boards(chunk,faces,c,P){
  let list=chunk(entrance),at=entrance
  const tile=(i,w,h,x,y,z,ry=0)=>{
    const g=new T.PlaneGeometry(w,h),uv=g.attributes.uv
    for(let k=0;k<uv.count;k++)uv.setXY(k,(i+uv.getX(k))*256/W,1-(1-uv.getY(k))*TH/H)
    if(ry)g.rotateY(ry)
    g.translate(x,y,z)
    faces(at).push(g)
  }
  for(const b of P.boards){
    const d=b.d,x=b.x,g=c.heightAt(x,d),top=g+3.3
    for(const s of [-1,1]){const px=x+s*1.75,pg=c.heightAt(px,d);boxFinish(list,['wood','wood'],wood,px,(pg+top)/2,-d,.16,top-pg+.3,.16)}
    boxFinish(list,['frost','paint'],'#0d2c4f',x,top-.1,-d-.04,2.7,1,.06)
    tile(b.line,2.5,.625*1.25,x,top-.1,-d+.001)
  }
  // At the drop-in, on the left deck, turned a little toward the run.
  const d=P.pipe.d0-4,x=c.center(d)-(c.half(d)-.8),g=c.heightAt(x,d)
  list=chunk(d);at=d
  boxFinish(list,['wood','wood'],wood,x,g+1.3,-d,.14,2.6,.14)
  boxFinish(list,['frost','paint'],'#0d2c4f',x+.3,g+2.35,-d-.04,1.7,.75,.05,0,0,.35)
  tile(3,1.6,.62,x+.3+.02*sin(.35),g+2.35,-d+.001+.02*cos(.35),.35)
}

export class ParkView{
  constructor(scene,c){
    const P=c.layout
    this.root=group(scene)
    // In stretches down the run, so what is out of sight is not drawn.
    const parts=new Map(),faces=new Map(),key=d=>Math.floor(d/span)
    const chunk=d=>{const k=key(d);if(!parts.has(k))parts.set(k,new Parts());return parts.get(k)}
    const facesAt=d=>{chunk(d);const k=key(d);if(!faces.has(k))faces.set(k,[]);return faces.get(k)}
    for(const f of P.features)feature(chunk(f.d0),c,f)
    pipe(chunk,c,P.pipe)
    boards(chunk,facesAt,c,P)
    this.map=typeof document!=='undefined'?canvasTexture(W,H,paint):null
    this.mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.15,map:this.map})
    this.chunks=[...parts].sort((a,b)=>a[0]-b[0]).map(([k,list])=>{
      // Untreated parts still sample the original flat white. A stretch
      // with nothing in it is left out (mergeGeometries([]) throws,
      // and a throw here stops the whole mountain loading).
      const painted=faces.get(k)?.length?mergeAll(faces.get(k)):null
      if(!list.parts.length&&!painted)return null
      for(const part of list.parts)if(!part.attributes.uv){
        const coordinates=new Float32Array(part.attributes.position.count*2)
        for(let i=0;i<coordinates.length;i+=2){coordinates[i]=white[0];coordinates[i+1]=white[1]}
        part.setAttribute('uv',new T.BufferAttribute(coordinates,2))
      }
      let g=list.parts.length?list.geo():null
      if(painted)g=g?mergeGeometries([g,painted],false):painted
      return {from:k*span,to:(k+1)*span,mesh:put(this.root,g,this.mat)}
    }).filter(Boolean)
    this.meshes=this.chunks.map(q=>q.mesh)
    this.sparks=new Sparks(this.root)
  }
  // A frame: which stretches are drawn, and sparks under a rider on a rail,
  // snow off a box or a log. Riding, the stretch the rider is in and the
  // next one are drawn (the next from 20 m in, the last until 20 m past
  // it), and only the one under the rider casts shadows (the sun's shadow
  // reaches some 30 m round the rider). Otherwise (menus, lifts) all of it.
  update(r,dt,c){
    for(const q of this.chunks){
      if(!r){q.mesh.visible=true;q.mesh.castShadow=true;continue}
      q.mesh.visible=q.from-r.d<span-20&&q.to+20>r.d
      q.mesh.castShadow=q.from<=r.d-12&&q.to>r.d-12
    }
    this.sparks.update(r,dt,c)
  }
  // Draw calls and triangles, for the budget (tests, scene.py): all of it,
  // and what is drawn now (with each shadow).
  get cost(){
    let calls=0,tris=0,drawn=0,shown=0
    for(const m of this.meshes){
      const n=(m.geometry.index?m.geometry.index.count:m.geometry.attributes.position.count)/3
      calls++;tris+=n
      if(m.visible){drawn+=1+m.castShadow;shown+=n*(1+m.castShadow)}
    }
    return {calls,tris,drawn:drawn+(this.sparks.points.visible?1:0),shown}
  }
  dispose(){this.map?.dispose();disposeTree(this.root)}
}
function mergeAll(list){
  const pos=[],uv=[],nor=[],idx=[]
  let base=0
  for(const g of list){
    const p=g.attributes.position,u=g.attributes.uv,n=g.attributes.normal
    for(let i=0;i<p.count;i++){pos.push(p.getX(i),p.getY(i),p.getZ(i));uv.push(u.getX(i),u.getY(i));nor.push(n.getX(i),n.getY(i),n.getZ(i))}
    for(let i=0;i<g.index.count;i++)idx.push(base+g.index.getX(i))
    base+=p.count
    g.dispose()
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('normal',new T.Float32BufferAttribute(nor,3))
  g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(pos.length).fill(1),3))
  return g
}
// A few dozen points, only while something is flying: orange sparks off
// steel, white snow off plastic, wood and the wall. Their own small random
// stream (the look only; physics never reads it).
const COUNT=48
class Sparks{
  constructor(parent){
    const g=new T.BufferGeometry()
    this.pos=new Float32Array(COUNT*3);this.col=new Float32Array(COUNT*3);this.vel=new Float32Array(COUNT*3);this.life=new Float32Array(COUNT)
    g.setAttribute('position',new T.BufferAttribute(this.pos,3))
    g.setAttribute('color',new T.BufferAttribute(this.col,3))
    this.points=new T.Points(g,new T.PointsMaterial({size:.045,vertexColors:true,transparent:true,depthWrite:false}))
    this.points.frustumCulled=false
    this.points.visible=false
    parent.add(this.points)
    this.next=0;this.seed=17;this.owed=0
  }
  rand(){this.seed=(this.seed*1103515245+12345)&0x7fffffff;return this.seed/0x7fffffff}
  update(r,dt,c){
    if(!(dt>0))return
    let alive=0
    const g=r?.grind,f=g&&c?.layout?.features[g.fi]
    if(f&&r.speed>2){
      this.owed+=dt*(f.jib==='rail'?70:40)*Math.min(1,r.speed/10)
      const steel=f.jib==='rail',color=steel?[1,.62+.3*this.rand(),.2]:[.95,.97,1]
      while(this.owed>=1){
        this.owed--
        const i=this.next;this.next=(this.next+1)%COUNT
        const a=this.rand()*2*PI,s=.6+1.6*this.rand()
        this.pos.set([r.x+.1*(this.rand()-.5),r.y+.02,-r.d+.2],i*3)
        this.vel.set([cos(a)*s,1.2+1.5*this.rand(),sin(a)*s+(steel?1.2:.6)],i*3)
        const k=steel?1:.9;this.col.set([color[0]*k,color[1]*k,color[2]*k],i*3)
        this.life[i]=steel?.3+.2*this.rand():.45
      }
    }
    for(let i=0;i<COUNT;i++){
      if(this.life[i]<=0)continue
      this.life[i]-=dt
      if(this.life[i]<=0){this.pos[i*3+1]=-1e5;continue}
      alive++
      this.vel[i*3+1]-=9.8*dt
      for(let k=0;k<3;k++)this.pos[i*3+k]+=this.vel[i*3+k]*dt
    }
    this.points.visible=alive>0
    if(alive){this.points.geometry.attributes.position.needsUpdate=true;this.points.geometry.attributes.color.needsUpdate=true}
  }
}
