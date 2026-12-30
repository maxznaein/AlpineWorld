import {fractureGLSL,footChips,dryScreen} from './fracture-outcrop.js'
// The boulders beside the runs as broken alpine rock, for High and Ultra.
// A picture only: each one fills the bounds of the plain boulder it stands in
// for (scenery.js), so places, sizes and collisions stay as they were.
import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {rocks,resortCharacter,rockScan,rockScanShader} from './alpine.js'
import {clamp,mix,smooth} from './trails.js'
const {abs,min,max,floor,sin,cos,sqrt,hypot,round}=Math,TAU=2*Math.PI
// How each mountain's stone breaks: thickness of a bed (m), how far beds stand
// out, how deep joints cut, how sharp the edges stay, dip of the beds.
export const stones={
  vento:[.52,.15,.06,24,.10],arolla:[.24,.12,.08,28,.42],kestrel:[.34,.14,.06,22,.16],asahi:[.75,.05,.10,30,.05],
  lumiere:[1.1,.05,.09,18,.12],boreal:[.42,.08,.09,26,.30],tasman:[.20,.11,.08,28,.55],cairn:[.62,.07,.08,15,.08],
  condor:[.30,.16,.05,18,.20],vambril:[.17,.11,.07,30,.48],thimbrake:[.44,.09,.09,22,.26],purliven:[.36,.13,.05,18,.14],
  isvel:[.18,.07,.12,31,.36],         // thin icy planes and sharp crevasse lips
  karnvoss:[.48,.12,.07,27,.23],      // thicker basalt blocks and cooling joints
  ildervale:[.87,.055,.11,23,.07],   // granular granite is less bedded, with deep joints
  sereclast:[.31,.17,.064,25,.32]}   // copper sandstone broken along offset beds
// Points on a ball for each level: 20(n+1)² faces, shared by every rock.
const balls=new Map()
function ball(n){
  if(!balls.has(n)){
    const raw=new T.IcosahedronGeometry(1,n)
    raw.deleteAttribute('normal');raw.deleteAttribute('uv')
    const g=mergeVertices(raw,1e-4)
    balls.set(n,{p:g.attributes.position.array,idx:g.index.array})
    raw.dispose();g.dispose()
  }
  return balls.get(n)
}
const hash=(a,b,c)=>{const v=sin(a*127.1+b*311.7+c*74.7)*43758.5453;return v-floor(v)}
const chance=Float32Array.from({length:4096},(_,i)=>hash(i,7,3))
function noise(x,y,z){
  const i=floor(x),j=floor(y),k=floor(z),f=x-i,g=y-j,h=z-k
  const u=f*f*(3-2*f),v=g*g*(3-2*g),w=h*h*(3-2*h)
  const at=(a,b,c)=>chance[(Math.imul(a,73856093)^Math.imul(b,19349663)^Math.imul(c,83492791))&4095]
  const row=(b,c)=>mix(at(i,b,c),at(i+1,b,c),u)
  return mix(mix(row(j,k),row(j+1,k),v),mix(row(j,k+1),row(j+1,k+1),v),w)*2-1
}
// One rock in world space. `ground` is the snow's height at a place.
export function rockForm(s,n,form,ground,chips=false){
  const [thick,ledge,crack,sharp,dip]=form,{x,y,z,r,scale:[w,h,l],tilt,axis,box}=s
  const {p:dirs,idx}=ball(n),count=dirs.length/3,seed=x*.37+z*.71
  const h1=(a,b,c)=>{const v=sin(a*127.1+b*311.7+c*74.7+seed)*43758.5;return v-floor(v)}
  // The plain boulder's own cuts, so the outline is the same rock from afar,
  // and a few more of its own that knock off corners.
  const cuts=[[.18*(h1(1,1,1)-.5),1,.18*(h1(2,2,2)-.5),.62+.22*h1(3,3,3)]]
  for(let k=0;k<4;k++){const a=h1(k,7,1)*TAU,t=.5*h1(k,8,2)-.15;cuts.push([cos(a)*cos(t),sin(t),sin(a)*cos(t),.72+.26*h1(k,9,3)])}
  for(let k=0;k<15;k++){const a=h1(k,17,1)*TAU,t=1.5*h1(k,18,2)-.25;cuts.push([cos(a)*cos(t),sin(t),sin(a)*cos(t),.80+.17*h1(k,19,3)])}
  for(const c of cuts){const q=hypot(c[0],c[1],c[2])*c[3];c[0]/=q;c[1]/=q;c[2]/=q}
  // The beds dip with the mountain; a loose block has rolled a little.
  const beds=[dip+.34*(h1(4,1,5)-.5),1,.34*(h1(5,2,6)-.5)],bl=hypot(...beds)
  for(let i=0;i<3;i++)beds[i]/=bl
  const ja=h1(6,3,7)*Math.PI,joint=[cos(ja),.22*(h1(7,1,1)-.5),sin(ja)],other=[-sin(ja),.3*(h1(8,1,1)-.5),cos(ja)]
  const spacing=max(.55,r*(.62+.4*h1(9,1,1))),ct=cos(tilt),st=sin(tilt),ca=cos(axis),sa=sin(axis)
  const pos=new Float32Array(count*3),wear=new Float32Array(count),lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9]
  for(let i=0;i<count;i++){
    const a=dirs[3*i],b=dirs[3*i+1],c=dirs[3*i+2]
    let sum=1
    for(const q of cuts){const e=q[0]*a+q[1]*b+q[2]*c;if(e>.6)sum+=e**sharp}
    const R=r*sum**(-1/sharp)
    // Into the world's axes, about the rock's middle.
    let X=a*R*w,Y=b*R*h,Z=c*R*l
    const Y1=Y*ct-Z*st,Z1=Y*st+Z*ct
    Y=Y1;Z=X*-sa+Z1*ca;X=X*ca+Z1*sa
    const L=hypot(X,Y,Z),ux=X/L,uy=Y/L,uz=Z/L
    const big=noise(X*1.1+seed,Y*1.1,Z*1.1),small=noise(X*3.1,Y*3.1+seed,Z*3.1)
    // Beds stand out or lie back one by one, with a worn step between them.
    const up=(X*beds[0]+Y*beds[1]+Z*beds[2])/thick+.35*big+h1(1,9,9),k=floor(up),f=up-k
    const flat=sqrt(max(0,1-(ux*beds[0]+uy*beds[1]+uz*beds[2])**2))
    const inset=mix(h1(k-1,3,1),h1(k,3,1),smooth(0,.24,f)),part=1-smooth(.02,.2,min(f,1-f))
    // Two sets of joints: a cleft here and there, blocks shifted between them.
    let cleft=0,shift=0
    for(const [j,q] of [[joint,1],[other,2]]){
      const at=(X*j[0]+Y*j[1]+Z*j[2])/spacing+.16*big+h1(q,4,4),m=floor(at),g=at-m
      cleft=max(cleft,(1-smooth(.01,.11,min(g,1-g)))*(h1(round(at),q,8)>.35?1:.25))
      shift+=mix(h1(m-1,q,6),h1(m,q,6),smooth(0,.2,g))
    }
    const depth=flat*ledge*(inset+.35*part)+crack*(cleft+.45*shift)-.05*big-.03*small
    const keep=1-depth
    X*=keep;Y*=keep;Z*=keep
    wear[i]=clamp(.75*cleft+.5*part*flat+.25*inset*flat)
    pos[3*i]=X;pos[3*i+1]=Y;pos[3*i+2]=Z
    for(let m=0;m<3;m++){lo[m]=min(lo[m],pos[3*i+m]);hi[m]=max(hi[m],pos[3*i+m])}
  }
  // Snow has weight: it fills out level ledges, less towards their edge.
  const nor=new Float32Array(count*3)
  normals(pos,idx,nor)
  const deep=min(.14,.06*r)
  for(let i=0;i<count;i++)pos[3*i+1]+=deep*smooth(.55,.95,nor[3*i+1])*(.6+.4*noise(pos[3*i]*1.7,seed,pos[3*i+2]*1.7))
  for(let i=0;i<count;i++)hi[1]=max(hi[1],pos[3*i+1])
  // Exactly the room the plain boulder takes up.
  for(let m=0;m<3;m++){
    const k=(box.max[m]-box.min[m])/(hi[m]-lo[m]),at=[x,y,z][m]
    for(let i=m;i<pos.length;i+=3)pos[i]=min(box.max[m],max(box.min[m],box.min[m]+(pos[i]-lo[m])*k))-at
  }
  // The snow under it, on a grid: the run's own height is dear to ask.
  const G=6,x0=box.min[0],z0=box.min[2],dx=(box.max[0]-x0)/G,dz=(box.max[2]-z0)/G,grid=[]
  for(let j=0;j<=G;j++)for(let i=0;i<=G;i++)grid.push(ground(x0+i*dx,z0+j*dz)-y)
  const under=(X,Z)=>{
    const a=clamp((X+x-x0)/dx,0,G-.001),b=clamp((Z+z-z0)/dz,0,G-.001),i=floor(a),j=floor(b),q=j*(G+1)+i
    return mix(mix(grid[q],grid[q+1],a-i),mix(grid[q+G+1],grid[q+G+2],a-i),b-j)
  }
  const height=new Float32Array(count)
  for(let i=0;i<count;i++){
    const g=under(pos[3*i],pos[3*i+2]),Y=pos[3*i+1]
    // On a steep bank the underside would hang clear: it reaches down to the snow.
    const foot=1-smooth(-.5,.12,dirs[3*i+1])
    if(Y>g-.3)pos[3*i+1]=mix(Y,max(g-.3,Y-.8*r),foot)
    height[i]=pos[3*i+1]-g
  }
  normals(pos,idx,nor)
  // What the snow hides is not kept.
  const at=new Int32Array(count).fill(-1),P=[],N=[],Q=[],E=[],I=[],tone=1+h1(3,8,4)
  for(let i=0;i<idx.length;i+=3){
    if(max(height[idx[i]],height[idx[i+1]],height[idx[i+2]])<-.12)continue
    for(let j=0;j<3;j++){
      const v=idx[i+j]
      if(at[v]<0){
        at[v]=P.length/3
        const X=pos[3*v],Y=pos[3*v+1],Z=pos[3*v+2]
        P.push(X+x,Y+y,Z+z);N.push(nor[3*v],nor[3*v+1],nor[3*v+2])
        Q.push(X*ca-Z*sa+seed%7,(X*beds[0]+Y*beds[1]+Z*beds[2])/thick,X*sa+Z*ca,tone);E.push(wear[v],height[v])
      }
      I.push(at[v])
    }
  }
  // How far the stone reaches where it goes into the snow, all the way round,
  // and how high it stands over that side.
  const rim=new Float32Array(turns),tall=new Float32Array(turns)
  for(let i=0;i<count;i++){
    const a=round((Math.atan2(pos[3*i+2],pos[3*i])/TAU+1)*turns)%turns,far=hypot(pos[3*i],pos[3*i+2])
    if(abs(height[i])<.3)rim[a]=max(rim[a],far)
    if(far>.45*r)tall[a]=max(tall[a],height[i])
  }
  const out={P,N,Q,E,I,rim,tall,x,z,r}
  if(chips)footChips(out,s,form,(X,Z)=>under(X-x,Z-z)+y,h1)
  return out
}
const turns=20
// The shade a rock throws on the snow at its foot: dark against the stone,
// gone within a stride. One see-through mesh for a whole section.
function footShade(forms,ground){
  const P=[],C=[],I=[]
  for(const {rim,tall,x,z,r} of forms){
    const at=P.length/3,wide=.35+.22*r
    for(let a=0;a<turns;a++){
      const b=(a+1)%turns,c=(a+turns-1)%turns,v=max(rim[a],min(rim[b]||rim[c],rim[c]||rim[b]))
      const ca=cos(a/turns*TAU),sa=sin(a/turns*TAU)
      // None where the stone hardly clears the snow, nor up or down a wall.
      const rise=abs(ground(x+(v+wide)*ca,z+(v+wide)*sa)-ground(x+v*ca,z+v*sa))/wide
      const full=v?smooth(.25,1.1,min(tall[a],max(tall[b],tall[c])))*(1-smooth(.75,1.1,rise)):0
      for(const [q,dark] of [[max(.05,v-.3),.5],[v+.05,.42],[v+.35*wide,.15],[v+wide,0]]){
        const X=x+q*ca,Z=z+q*sa
        P.push(X,ground(X,Z)+.045,Z);C.push(.07,.12,.24,dark*full)
      }
      for(let k=0;k<3;k++){const i=at+4*a+k,j=at+4*((a+1)%turns)+k;I.push(i,j,i+1,i+1,j,j+1)}
    }
  }
  const g=new T.BufferGeometry()
  g.setIndex(I)
  g.setAttribute('position',new T.Float32BufferAttribute(P,3))
  g.setAttribute('color',new T.Float32BufferAttribute(C,4))
  return g
}
export const shadeMaterial=()=>new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4})
function normals(p,idx,out){
  out.fill(0)
  for(let i=0;i<idx.length;i+=3){
    const a=3*idx[i],b=3*idx[i+1],c=3*idx[i+2]
    const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2]
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx
    for(const v of [a,b,c]){out[v]+=nx;out[v+1]+=ny;out[v+2]+=nz}
  }
  for(let i=0;i<out.length;i+=3){const q=hypot(out[i],out[i+1],out[i+2])||1;out[i]/=q;out[i+1]/=q;out[i+2]/=q}
}
// Fineness by tier (1 High, 2 Ultra) and by whether the section is near.
const fine={1:[4,8],2:[6,13]}
// A section's props with its plain boulders taken out and these put in: still
// one mesh and one draw. The props keep their vertices and their addresses.
// Yields after each rock, so a run in progress can spread the work over frames.
export function* brokenRocks(base,plain,course,tier,near){
  const ground=(x,z)=>course.heightAt(x,-z),form=stones[course.m.id]||stones.vento,p=base.attributes.position
  const gone=new Uint8Array(p.count),forms=[],chips=near&&dryScreen()
  for(const s of plain){
    gone.fill(1,s.start,s.start+s.count)
    if(s.lid)continue
    if(forms.length)yield
    const box={min:[1e9,1e9,1e9],max:[-1e9,-1e9,-1e9]}
    for(let i=3*s.start;i<3*(s.start+s.count);i++){const m=i%3;box.min[m]=min(box.min[m],p.array[i]);box.max[m]=max(box.max[m],p.array[i])}
    const n=round(fine[tier][+near]*clamp(.45+.28*s.r,.5,1.2))
    forms.push(rockForm({...s,box},n,form,ground,chips))
  }
  yield
  const index=[]
  for(let i=0;i<base.index.count;i+=3)if(!gone[base.index.getX(i)])index.push(base.index.getX(i),base.index.getX(i+1),base.index.getX(i+2))
  let total=p.count
  for(const f of forms)total+=f.P.length/3
  const geo=new T.BufferGeometry(),data={}
  for(const [name,size] of [['position',3],['normal',3],['color',3],['stoneAt',4],['stoneEdge',2]])geo.setAttribute(name,new T.BufferAttribute(data[name]=new Float32Array(total*size),size))
  for(const k of ['position','normal','color'])data[k].set(base.attributes[k].array)
  data.color.fill(1,3*p.count)
  let at=p.count
  for(const f of forms){
    data.position.set(f.P,3*at);data.normal.set(f.N,3*at);data.stoneAt.set(f.Q,4*at);data.stoneEdge.set(f.E,2*at)
    for(const i of f.I)index.push(i+at)
    at+=f.P.length/3
  }
  geo.setIndex(new T.BufferAttribute(new (total>65535?Uint32Array:Uint16Array)(index),1))
  yield
  return {geo,shade:near&&forms.length?footShade(forms,ground):null}
}
// Broken stone as a repeating tile, made once: two kinds of stain (r, a) and
// the slope of small chipped facets (g, b), so the shader need not work slopes
// out from neighbouring pixels, which shows as squares.
let skin=null
export function stoneSkin(){
  if(skin)return skin
  const S=256,out=new Uint8Array(S*S*4),slope=new Float32Array(S*S*2)
  for(const [n,k,seed] of [[7,.62,3],[19,.38,11]]){
    const cells=[]
    for(let i=0;i<n*n;i++)cells.push([hash(i,seed,1),hash(i,seed,2),hash(i,seed,3)*2-1,hash(i,seed,4)*2-1])
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){
      const u=x/S*n,v=y/S*n,a=floor(u),b=floor(v)
      let best=9,q
      for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){
        const c=cells[(b+j+n)%n*n+(a+i+n)%n],e=(a+i+c[0]-u)**2+(b+j+c[1]-v)**2
        if(e<best){best=e;q=c}
      }
      slope[2*(y*S+x)]+=k*q[2];slope[2*(y*S+x)+1]+=k*q[3]
    }
  }
  const stain=(x,y,seed)=>{
    let sum=0
    for(let n=4,k=.5;n<=128;n*=2,k*=.74){
      const u=x/S*n,v=y/S*n,a=floor(u),b=floor(v),f=u-a,g=v-b,at=(i,j)=>hash((a+i)%n,(b+j)%n,seed+n)
      sum+=k*(mix(mix(at(0,0),at(1,0),f*f*(3-2*f)),mix(at(0,1),at(1,1),f*f*(3-2*f)),g*g*(3-2*g))-.5)
    }
    return clamp(.5+.9*sum)
  }
  for(let i=0;i<S*S;i++){
    const x=i%S,y=floor(i/S)
    out.set([255*stain(x,y,5),127.5+127.5*slope[2*i],127.5+127.5*slope[2*i+1],255*stain(x,y,400)],4*i)
  }
  skin=new T.DataTexture(out,S,S,T.RGBAFormat)
  skin.wrapS=skin.wrapT=T.RepeatWrapping
  skin.magFilter=T.LinearFilter;skin.minFilter=T.LinearMipmapLinearFilter
  skin.generateMipmaps=true;skin.anisotropy=4;skin.needsUpdate=true
  skin.userData.shared=true
  return skin
}
// The plain boulders of a phone, and the far ones of a computer: grain, chips and clefts on the colours they already have
// (`stoneMark` 1), and an edge to their snow. Mixed from corner to corner it smeared down every face like folded paper.
export function plainStone(mat){
  mat.onBeforeCompile=s=>{
    s.uniforms.stoneSkin={value:stoneSkin()}
    s.vertexShader='attribute float stoneMark; varying vec4 vMark; varying vec3 vMarkN;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvMark=vec4(position,stoneMark);vMarkN=normal;')
    s.fragmentShader='uniform sampler2D stoneSkin; varying vec4 vMark; varying vec3 vMarkN; vec3 stoneTurn;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      stoneTurn=vec3(0.);
      if(vMark.w>.5){
        vec3 p=vMark.xyz,a=abs(vMarkN);
        bool east=a.x>max(a.y,a.z),level=a.y>a.z;
        vec2 uv=east?p.zy:level?p.xz:p.xy;
        vec4 big=texture2D(stoneSkin,uv*.23),fine=texture2D(stoneSkin,uv*1.13+.3);
        const vec3 white=vec3(.855,.855,.823);
        float cover=smoothstep(.2,.8,dot(diffuseColor.rgb,vec3(.3,.56,.14)));
        vec3 rock=max((diffuseColor.rgb-white*cover)/max(.2,1.-cover),vec3(.03))*(.5+fine.r)*(.7+.6*big.a);
        rock*=1.-.5*smoothstep(.54,.62,big.a+.4*(fine.r-.5));
        cover=smoothstep(.46,.58,cover+.4*(fine.a-.5)+.3*(big.r-.5));
        vec2 chip=(big.gb-.5+.7*(fine.gb-.5))*2.*(1.-.9*cover);
        stoneTurn=east?vec3(0.,chip.y,chip.x):level?vec3(chip.x,0.,chip.y):vec3(chip,0.);
        diffuseColor.rgb=mix(rock,vec3(.835,.855,.875),cover);
        // Snow lies rounded over the corners under it.
        stoneTurn.y+=1.6*cover;
      }`).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      normal=normalize(normal+(viewMatrix*vec4(stoneTurn,0.)).xyz);`)
  }
  return mat
}
// The stone itself: beds in the mountain's two tones, cracks, chips, and snow
// that lies where a face looks up and thins out raggedly at its edge.
export function rockMaterial(course,snow){
  const mat=new T.MeshLambertMaterial({vertexColors:true}),id=course.m.id,fractures=dryScreen()
  // The bedrock's two tones, halfway to what the cliffs show from High up.
  const own=course.look?.stone,[dark,pale]=(own||rocks[id]||rocks.vento).map((c,i)=>new T.Color(c).lerp(new T.Color((own||(resortCharacter[id]||resortCharacter.vento).stone)[i]),.7))
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{rockScan,stoneSkin:{value:stoneSkin()},stoneSnow:{value:new T.Color(snow)},stoneDark:{value:dark},stonePale:{value:pale}})
    s.vertexShader='attribute vec4 stoneAt; attribute vec2 stoneEdge; varying vec4 vStone; varying vec2 vEdge; varying vec3 vFace,vSpot;\n'+
      s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvStone=stoneAt;vEdge=stoneEdge;vFace=normal;vSpot=position;')
    s.fragmentShader=(fractures?fractureGLSL:'')+rockScanShader+'uniform sampler2D stoneSkin; uniform vec3 stoneSnow,stoneDark,stonePale; varying vec4 vStone; varying vec2 vEdge; varying vec3 vFace,vSpot;\nvec3 stoneTurn;\n'+
      s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      stoneTurn=vec3(0.);
      vec3 spotDx=dFdx(vSpot),spotDy=dFdy(vSpot);
      if(vStone.w>.5){
        vec3 q=vStone.xyz,p=vSpot,face=normalize(vFace),side=pow(abs(face),vec3(3.));side/=side.x+side.y+side.z;
        vec4 ax=texture2D(stoneSkin,p.zy*.23),ay=texture2D(stoneSkin,p.xz*.23),az=texture2D(stoneSkin,p.xy*.23);
        vec4 bx=texture2D(stoneSkin,p.yz*1.13+.3),by=texture2D(stoneSkin,p.zx*1.13+.3),bz=texture2D(stoneSkin,p.yx*1.13+.3);
        vec2 coarse=ax.ra*side.x+ay.ra*side.y+az.ra*side.z,grain=bx.ra*side.x+by.ra*side.y+bz.ra*side.z;
        vec3 turn=vec3(0.,ax.b-.5,ax.g-.5)*side.x+vec3(ay.g-.5,0.,ay.b-.5)*side.y+vec3(az.g-.5,az.b-.5,0.)*side.z;
        turn+=.7*(vec3(0.,bx.g-.5,bx.b-.5)*side.x+vec3(by.b-.5,0.,by.g-.5)*side.y+vec3(bz.b-.5,bz.g-.5,0.)*side.z);
        float blur=min(1.,vViewPosition.z*.006);
        float bed=q.y+1.1*(coarse.x-.5)+.3*(grain.y-.5),row=floor(bed),in01=bed-row;
        float shade=fract(sin(row*12.99+vStone.w*78.2)*437.58);
        float lines=(1.-smoothstep(0.,.07+blur,min(in01,1.-in01)))*smoothstep(.36,.54,coarse.y);
        float joint=q.x*.71+.4*q.z+.9*(coarse.y-.5)+.2*(grain.x-.5);
        float cracks=(1.-smoothstep(0.,.03+.5*blur,abs(fract(joint)-.5)))*smoothstep(.48,.6,coarse.x);
        vec3 stone=mix(stoneDark,stonePale,clamp(.2+.42*shade+.8*(coarse.x-.5)+.6*(grain.y-.5)+.22*(vStone.w-1.5),0.,1.));
        stone*=.45+1.1*grain.x;
        vec3 scan=scanned(p,spotDx,spotDy,face,.3);
        stone*=mix(1.,scan.r,.8);
        // Dark crust and pale lichen on weathered faces, damp in the clefts and just above the snow.
        stone=mix(stone,vec3(.035,.038,.04),.62*smoothstep(.54,.62,coarse.y+.4*(grain.x-.5)));
        stone=mix(stone,vec3(.27,.28,.27),.5*smoothstep(.55,.61,1.-coarse.x+.45*(grain.y-.5)));
        stone*=(1.-.62*lines)*(1.-.62*cracks)*(1.-.5*vEdge.x);
        stone*=.5+.5*smoothstep(-.05,.55,vEdge.y+.3*(grain.x-.5));
        float lie=face.y+.4*(coarse.y-.5)+.34*(grain.x-.5)+.5*turn.y+.12*vEdge.x+.16*(1.-smoothstep(0.,.35,vEdge.y));
        ${fractures?`vec3 split=beddingBreak(bed,joint*.81,coarse,min(.18,blur*.17));
        stone*=.84+.26*split.z-.47*split.x+.35*split.y;
        float shelf=smoothstep(.35,.69,face.y);`:''}
        float cover=smoothstep(.55,.65+.1*blur,lie)${fractures?'*shelf':''};
        float dust=${fractures?'shelf*':''}.4*smoothstep(.3,.55,lie)*smoothstep(.45,.62,grain.y);
        stoneTurn=mix(turn*2.3,turn*.12,cover);
        diffuseColor.rgb=mix(stone,stoneSnow,max(cover,dust));
      }`).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      if(vStone.w>.5){
        vec3 turn=mat3(viewMatrix)*stoneTurn;
        normal=normalize(normal+turn-normal*dot(normal,turn));
      }`)
  }
  mat.customProgramCacheKey=()=>'broken-rock'
  return mat
}
