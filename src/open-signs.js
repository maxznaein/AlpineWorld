// What tells a rider on the open mountain where to go (open-mountain.js `signs`): boards in the colour of their piste, with
// its number, name and an arrow, on two padded posts; and the arches over the timed line. One mesh and one texture for
// all the boards, drawn as far as they are in the picture.
import * as T from 'three'
import {canvasTexture,put,group,TAU} from './mesh.js'
import {Signage,archCut,wearMaterial,weatherPanel,wornPrint} from './signage.js'
import {levels} from './identity.js'
import {propFinish as F,hash,Form,stake,slab,wrap,mound} from './furniture-form.js'
const {cos,sin,ceil}=Math
// A board in metres, how far apart they hang, and its tile of the texture.
const wide=3,tall=.575,rise=.64,low=1.3,W=896,w=448,h=86,white='#f4f7fb'

const key=b=>b.name+b.to
function paintBoards(ctx,all,H){
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H)
  all.forEach((b,i)=>{
    const x=i%2*w,y=(i>>1)*h,color=b.n?levels[b.level].paint:'#6a4526',mid=y+h/2
    ctx.fillStyle=color;ctx.fillRect(x,y,w,h);weatherPanel(ctx,x,y,w,h)
    ctx.strokeStyle=white;ctx.lineWidth=4;ctx.strokeRect(x+5,y+5,w-10,h-10)
    // The arrow stands on the side it points to.
    const left=b.to<0,ax=x+(left?42:w-42)
    ctx.save();ctx.translate(ax,mid);ctx.rotate(b.to*TAU/4);ctx.beginPath()
    for(const [u,v] of [[0,-25],[21,-2],[7,-2],[7,24],[-7,24],[-7,-2],[-21,-2]])ctx.lineTo(u,v)
    ctx.fillStyle=white;ctx.fill();ctx.restore()
    const cx=x+(left?104:46)
    ctx.fillStyle=white;ctx.beginPath();ctx.arc(cx,mid,28,0,TAU);ctx.fill()
    ctx.fillStyle=color;ctx.textAlign='center'
    if(b.n){ctx.font='bold 40px sans-serif';ctx.fillText(String(b.n),cx,mid+14)}
    else{ctx.beginPath();for(let k=0;k<10;k++){const r=k%2?9:22,a=(k/10-.25)*TAU;ctx.lineTo(cx+r*cos(a),mid+r*sin(a))}ctx.fill()}
    ctx.fillStyle=white;ctx.textAlign='left';ctx.font='bold 42px sans-serif'
    ctx.fillText(b.name.toUpperCase(),cx+40,mid+15,w-168)
    wornPrint(ctx,x,y,w,h,i+3)
  })
  // The bare white everything without print is coloured from.
  ctx.fillStyle='#fff';ctx.fillRect(W-8,H-8,8,8)
}
function boardsForm(signs,all,c,H){
  const f=new Form(),wind=[-c.wind.dx,-c.wind.dz],prints=[],parts=[]
  for(const {x,d,a,boards} of [...signs].sort((p,q)=>p.d-q.d)){
    const from=f.I.length,co=cos(a),si=sin(a),n=boards.length,seed=hash(x,d),y=c.terrain(x,d),at=(u,v,o)=>[x+u*co+o*si,y+v,-d-u*si+o*co],top=low+rise*n
    for(const s of [-1,1]){
      const [px,,pz]=at(s*1.05,0,-.1),g=c.terrain(px,-pz)
      stake(f,px,g,pz,[0,0],[[-.3,y+top+.06-g,.055,'#8a949d',F.steel]],wind,seed+s,9)
      wrap(f,px,g-.15,pz,.17,y+low-g+.06,'#e2551f',seed+s,a)
    }
    boards.forEach((b,i)=>{
      const v=low+rise*(n-i-.5),tile=all.findIndex(o=>key(o)===key(b)),first=f.F.length
      slab(f,...at(0,v,-.02),wide+.02,tall+.02,.035,'#c3ccd4',F.steel,a)
      const face=f.F.length,q=[[0,0],[1,0],[1,1],[0,1]].map(([u,t])=>f.vertex(at((u-.5)*wide,v+(t-.5)*tall,.001),[si,0,co],white,F.paint,[u*wide,t*tall,0,1]))
      f.I.push(q[0],q[1],q[2],q[0],q[2],q[3]);prints.push([face,tile])
    })
    mound(f,at(-wide/2,top-.02,-.02),at(wide/2,top-.02,-.02),.07,.12,seed,7)
    parts.push([from,f.I.length,new T.Sphere(new T.Vector3(x,y+2,-d),3.2)])
  }
  const g=f.geo(),uv=new Float32Array(f.F.length*2)
  for(let i=0;i<uv.length;i+=2){uv[i]=(W-4)/W;uv[i+1]=4/H}
  for(const [i,tile] of prints)for(const [k,u,v] of [[0,0,1],[1,1,1],[2,1,0],[3,0,0]]){uv[2*(i+k)]=(tile%2*w+u*w)/W;uv[2*(i+k)+1]=1-((tile>>1)*h+v*h)/H}
  g.setAttribute('uv',new T.BufferAttribute(uv,2));g.userData.parts=parts
  return g
}
export class OpenSigns{
  constructor(parent,c){
    const {signs,arches}=c.plan(),all=[...new Map(signs.flatMap(s=>s.boards).map(b=>[key(b),b])).values()],H=ceil(all.length/2+.1)*h
    this.map=canvasTexture(W,H,ctx=>paintBoards(ctx,all,H));this.map.anisotropy=8
    this.plain=new T.MeshLambertMaterial({map:this.map,vertexColors:true})
    this.mesh=put(parent,boardsForm(signs,all,c,H),this.plain)
    this.mesh.onBeforeRender=(r,s,cam,g)=>archCut(g,cam);this.mesh.onBeforeShadow=(r,m,cam,sun,g)=>archCut(g,sun)
    // The arch of a race start (signage.js), 12 m down a course that begins 12 m above it.
    this.arches=arches.map(({name,q,x,d,half})=>{
      const root=group(parent,0,0,12-d),own={center:()=>x,half:()=>half,heightAt:(X,D)=>c.heightAt(X,D+d-12),name,route:q.n-1,level:q.level,length:0,m:{...c.m,name:'Timed line'}}
      const a=new Signage(root,Object.create(c,Object.fromEntries(Object.entries(own).map(([k,value])=>[k,{value}]))))
      a.mesh.onBeforeRender=a.mesh.onBeforeShadow=()=>{} // it has no plates down the piste to leave out
      return Object.assign(a,{root,d,x})
    })
  }
  setDecorDetail(level){
    this.mesh.material=level?this.worn??=wearMaterial(new T.MeshLambertMaterial({map:this.map,vertexColors:true})):this.plain
    for(const a of this.arches)a.setDecorDetail(level)
  }
  update({x,d},far){for(const a of this.arches)a.root.visible=Math.hypot(a.x-x,a.d-d)<far}
  dispose(){for(const a of this.arches)a.dispose();this.mesh.geometry.dispose();this.plain.dispose();this.worn?.dispose();this.map.dispose();this.mesh.removeFromParent()}
}
