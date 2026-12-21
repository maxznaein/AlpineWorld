import * as T from 'three'
import {group,put,disposeTree,canvasTexture,vec} from './mesh.js'
import {random,mix,clamp,smooth} from './trails.js'
import {driftThreshold} from './wind.js'
import {stance} from './stance.js'
import {SnowFlow,limits} from './snow-flow.js'
import {SnowClouds} from './snow-clouds.js'
import {SnowCurl} from './snow-curl.js'
import {SnowBanks} from './snow-banks.js'
import {lightSets,sunShade} from './alpine.js'
const {abs,cos,sin,min,max}=Math

// A track is a pair of shallow, broken grooves (one wide one for a board),
// laid from where stance.js puts the skis. The local pressure widens the
// displaced snow and the texture repeats along the actual travel path.
export class Tracks{
  constructor(parent,c){
    this.course=c
    // Height of the pushed-up edge: a hint on hardpack, a real lip in deep snow.
    this.berm=.012+.085*clamp(c.m.snow/55)
    const rand=random(c.seed*3)
    const map=canvasTexture(160,384,(ctx,w,h)=>{
      const pixels=ctx.createImageData(w,h)
      const pow=clamp(c.m.snow/55)
      // Coarse cells break the edge into chunks, the way pushed snow piles up.
      const cw=10,ch=12,cells=Array.from({length:(w/cw|0)*(h/ch|0)},rand)
      const clump=(i,j)=>cells[((j/ch|0)%(h/ch|0))*(w/cw|0)+((i/cw|0)%(w/cw|0))]
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const wave=cos(j*.03272)*.042+sin(j*.1473)*.014+.012*sin(j*.31)
        const grit=rand(),lump=clump(i+((j/ch|0)%2)*5,j),u=i/w*2-1+wave+(grit-.5)*(.08+pow*.1)+(lump-.5)*.09
        const side=abs(u)
        const trough=1-smooth(.18,.66,side)
        const wall=Math.exp(-((side-.55)**2)*45)*(u<0?1:.55)
        const ridge=Math.exp(-((side-.76)**2)*70)*(.55+.6*lump)
        const spill=(1-smooth(.84,1,side))*smooth(.78,.86,side)*(lump*.7+grit*.3>.58?1:0)
        const a=min(1,(.6*trough+.46*wall)*(.72+.28*pow)+.8*ridge+.7*spill)*(.9+.1*cos(j*.049))
        // The floor and shaded wall take blue skylight. The rims catch the sun.
        const lit=min(1,ridge*1.3+spill)
        const r=mix(.6-.1*wall+.04*grit,.97+.03*grit,lit),g=mix(.67-.08*wall+.04*grit,.985,lit),b=mix(.9-.02*wall,1,lit)
        const k=(j*w+i)*4
        pixels.data[k]=r*255
        pixels.data[k+1]=g*255
        pixels.data[k+2]=b*255
        pixels.data[k+3]=a*255
      }
      ctx.putImageData(pixels,0,0)
    })
    map.wrapT=T.RepeatWrapping
    const mat=new T.MeshBasicMaterial({map,opacity:.86,depthWrite:false,transparent:true,polygonOffset:true,polygonOffsetUnits:-2,polygonOffsetFactor:-1,side:T.DoubleSide})
    this.n=276
    this.geom=new T.BufferGeometry()
    this.pos=new T.BufferAttribute(new Float32Array(this.n*2*18*3),3)
    this.pos.setUsage(T.DynamicDrawUsage)
    this.uv=new T.BufferAttribute(new Float32Array(this.n*2*18*2),2)
    this.uv.setUsage(T.DynamicDrawUsage)
    this.geom.setAttribute('uv',this.uv)
    this.geom.setAttribute('position',this.pos)
    this.mesh=put(parent,this.geom,mat)
    this.mesh.frustumCulled=false
    this.mesh.castShadow=false
    this.mesh.renderOrder=4
    // Lines from earlier in the descent and from earlier descents stay on
    // the snow as a coarser ribbon, and fill in slowly while it snows.
    this.kept=6200
    this.oldPos=new T.BufferAttribute(new Float32Array(this.kept*6*3),3)
    this.oldUV=new T.BufferAttribute(new Float32Array(this.kept*6*2),2)
    this.oldPos.setUsage(T.DynamicDrawUsage);this.oldUV.setUsage(T.DynamicDrawUsage)
    const og=new T.BufferGeometry()
    og.setAttribute('position',this.oldPos);og.setAttribute('uv',this.oldUV)
    const om=mat.clone()
    om.opacity=c.m.snowing?.34:.62
    this.old=put(parent,og,om)
    this.old.frustumCulled=false
    this.old.castShadow=false
    this.old.renderOrder=3
    this.oi=0;this.written=0;this.queue=[];this.mark=-9
    this.corner=[[0,0],[0,0],[0,0],[0,0]]
    og.setDrawRange(0,0)
    this.reset()
  }
  // Hand rows that the fine ribbon has moved past to the coarse one.
  keep(until){
    const q=this.queue
    let wrote=false
    while(q.length>1&&q[1].length<until){
      const a=q.shift(),b=q[0]
      if(a.rows.length!==b.rows.length||b.d-a.d>6||b.d<a.d)continue
      for(let s=0;s<a.rows.length;s++){
        const [p,q2]=a.rows[s],[u,v]=b.rows[s]
        for(const [point,side,len] of [[p,0,a.length],[q2,1,a.length],[u,0,b.length],[u,0,b.length],[q2,1,a.length],[v,1,b.length]]){
          this.oldPos.setXYZ(this.oi,point[0],point[1],point[2])
          this.oldUV.setXY(this.oi,side,len*.82)
          this.oi=(this.oi+1)%this.oldPos.count
        }
        this.written=min(this.oldPos.count,this.written+6)
      }
      wrote=true
    }
    if(wrote){
      this.oldPos.needsUpdate=this.oldUV.needsUpdate=true
      this.old.geometry.setDrawRange(0,this.written)
    }
  }
  // A loose ski (crash.js) sliding on its brake arms scores the snow: two
  // narrow furrows in the kept ribbon, one for each arm, from where it was
  // to where it is. The arms are .11 m apart across the ski: side by side
  // when it runs straight, one behind the other when it slides sideways-on.
  // Each is laid twice from the middle of the ribbon's picture (its shaded
  // floor and wall, without the bright rims), so it shows as a dark line:
  // one wide pale band, as wide as the ski lay across its slide, did not
  // show on a piste. `g` is r.crash.gear[i], or nothing.
  groove(g,i){
    const m=(this.cuts??=[{on:false,x:0,d:0,y:0,w:0,nx:0,nd:0,len:0},{on:false,x:0,d:0,y:0,w:0,nx:0,nd:0,len:0}])[i]
    if(!g||g.on||g.held||g.h>0){m.on=false;return}
    const dx=g.x-m.x,dd=g.d-m.d,far=Math.hypot(dx,dd)
    if(m.on&&far<.5)return
    const w=max(.045,.075*abs(cos(g.yaw-Math.atan2(dx,dd)))),nx=far>0?dd/far:1,nd=far>0?-dx/far:0,y=this.course.heightAt(g.x,g.d)+.016
    if(m.on&&g.cut&&far<3){
      const a=this.oldPos,u=this.oldUV,v0=m.len*2.4,v1=(m.len+far)*2.4
      // For each arm two triangles: the old edge and the new one, left to right.
      for(let arm=-2;arm<2;arm++)for(let j=0;j<6;j++){
        const here=j===2||j===3||j===5,k=j===1||j===4||j===5?1:-1,o=arm&1?1:-1
        if(here)a.setXYZ(this.oi,g.x+nx*(w*o+.045*k),y,-(g.d+nd*(w*o+.045*k)))
        else a.setXYZ(this.oi,m.x+m.nx*(m.w*o+.045*k),m.y,-(m.d+m.nd*(m.w*o+.045*k)))
        u.setXY(this.oi,.5+.25*k,here?v1:v0)
        this.oi=(this.oi+1)%a.count
      }
      this.written=min(a.count,this.written+24)
      a.needsUpdate=u.needsUpdate=true
      this.old.geometry.setDrawRange(0,this.written)
      m.len+=far
    }else m.len=0
    m.on=true;m.x=g.x;m.d=g.d;m.y=y;m.w=w
    if(far>0){m.nx=nx;m.nd=nd}
  }
  reset(){
    this.keep(Infinity)
    if(this.cuts)for(const m of this.cuts)m.on=false
    this.queue.length=0;this.mark=-9
    this.last=null;this.head=0;this.i=0;this.pos.array.fill(0);this.pos.needsUpdate=true
  }
  // Leave the snow: the stretch drawn up to the skis stays where it is.
  lift(){
    this.i=(this.i+this.head)%this.pos.count
    this.head=0;this.last=null
  }
  // One row across each ski's mark (or the board's), at its trailing edge:
  // [x,y,z,u,v] for a lip, the floor, the floor and the other lip. The row
  // follows the back of the ski, so a carve starts at the tail, a skid
  // runs along the ski's back edge and a plough leaves a V from the tips.
  rows(r,st,out){
    const c=this.course,yaw=st.travel,tx=sin(yaw),td=cos(yaw),nx=cos(yaw),nd=-sin(yaw),q=this.corner
    const soft=r.soft||0,loose=1+.45*soft+.5*(r.off||0)+2.2*(r.sink||0)
    const displaced=.24*abs(r.skid||0)+.043*(r.carve||0)+.056*(r.land||0)+.05*(r.slip||0)
    for(let i=0;i<st.skis.length;i++){
      const e=st.skis[i],row=out[i]
      // The cut: the whole base when it skids flat, a slot at the loaded
      // edge when the edge bites, wider again where loose snow gives way.
      const bx=cos(e.heading),bd=-sin(e.heading)
      const w=e.width*(1-.72*e.bite)*min(1.7,loose),shift=e.edge*(e.width-w)/2
      for(let j=0;j<4;j++){
        const end=j<2?e.tail:e.tip,side=shift+(j===0||j===3?-w/2:w/2)
        const x=end.x+bx*side-r.x,d=end.d+bd*side-r.d
        q[j][0]=x*nx+d*nd;q[j][1]=x*tx+d*td
      }
      let lo=Infinity,hi=-Infinity
      for(const p of q){lo=min(lo,p[0]);hi=max(hi,p[0])}
      // The back of the footprint at a lateral offset: where the ski has just been.
      const behind=u=>{
        let s=Infinity
        for(let j=0;j<4;j++){
          const a=q[j],b=q[(j+1)%4],du=b[0]-a[0]
          if(abs(du)<1e-6){if(abs(u-a[0])<1e-4)s=min(s,a[1],b[1]);continue}
          const t=(u-a[0])/du
          if(t>=-1e-6&&t<=1+1e-6)s=min(s,a[1]+t*(b[1]-a[1]))
        }
        return s<Infinity?s:q[0][1]
      }
      // Bend the row along the ski only once the sweep beyond the base
      // shows: a skid, a plough, a stop. A ski a hair off the line of
      // travel still starts its groove at the tail, not along its side.
      const back=min(q[0][1],q[1][1],q[2][1],q[3][1]),bend=smooth(.06,.24,e.length*abs(sin(e.skid)))
      const s0=back+(behind(lo)-back)*bend,s1=back+(behind(hi)-back)*bend
      // Raised lips just outside the cut: biggest beyond the loaded edge,
      // a hint on hardpack under a clean edge, a real berm in deep snow.
      const margin=((st.board?.05:.03)+(st.board?.7:.34)*displaced)*loose+.012*sin(r.length*2.6+e.side)*(1-e.bite)
      const lift=this.berm*(.55+.45*min(1,(hi-lo+2*margin)/.3))*(1-.7*e.bite)*min(2.2,loose+.6*soft)
      const loaded=e.edge*(bx*nx+bd*nd)
      const v=r.length*.82+e.side*.31
      for(let j=0;j<4;j++){
        const u=j===0?lo-margin:j===1?lo:j===2?hi:hi+margin,s=j<2?s0:s1
        const up=j===1||j===2?0:lift*(loaded===0?1:(j===0)===(loaded<0)?1.25:.45)
        const x=r.x+nx*u+tx*s,d=r.d+nd*u+td*s,p=row[j]
        p[0]=x;p[1]=this.course.heightAt(x,d)+.014+up;p[2]=-d;p[3]=j===0?0:j===1?.29:j===2?.71:1;p[4]=v+s*.82
      }
    }
    return out
  }
  update(r,scale=this.scale||1){
    // Where the skis are comes from stance.js, the same as the figure's.
    const st=this.st=stance(r,{scale},this.st)
    // Edges leave almost nothing on ice, so the line breaks across a patch.
    if(!st.contact||r.d<.28||r.ice>.62){this.lift();return}
    const n=st.skis.length,now=this.rows(r,st,this.now??=[0,1].map(()=>[0,1,2,3].map(()=>[0,0,0,0,0])))
    let last=this.last
    if(last&&(last.rows.length!==n||Math.hypot(r.x-last.x,r.d-last.d)>6)){this.lift();last=null}
    const copy=()=>({x:r.x,d:r.d,length:r.length,rows:now.slice(0,n).map(row=>row.map(p=>p.slice()))})
    if(!last){this.last=copy();return}
    // The newest stretch runs from the last row laid down to the skis as
    // they are this frame, so the mark always starts right under them.
    let k=this.i
    for(let s=0;s<n;s++){
      const a=last.rows[s],row=now[s]
      for(let q=0;q<3;q++)for(const [x,y,z,u,v] of [a[q],a[q+1],row[q],row[q],a[q+1],row[q+1]]){
        this.pos.setXYZ(k,x,y,z)
        this.uv.setXY(k,u,v)
        k=(k+1)%this.pos.count
      }
    }
    this.head=n*18
    this.pos.needsUpdate=this.uv.needsUpdate=true
    if(r.length-last.length<.156)return
    // Far enough: keep this stretch and start the next from here.
    this.i=k;this.head=0
    const rows=(this.last=copy()).rows
    if(r.length-this.mark>=1){
      this.mark=r.length
      this.queue.push({d:r.d,length:r.length,rows:rows.map(row=>[row[0],row[3]])})
      this.keep(r.length-46)
    }
  }
}
const particleVertex=`
attribute vec3 custom;
uniform float focal,cap;
varying vec3 sprite;
void main(){
 vec4 pt=modelViewMatrix*vec4(position,1.);
 float size=custom.x*focal/max(.25,-pt.z);
 gl_PointSize=clamp(size,1.1,cap);
 sprite=vec3(custom.y*smoothstep(.24,1.18+2.2*custom.x,-pt.z),custom.z,custom.x);
 gl_Position=projectionMatrix*pt;
}`
const particleFragment=`
varying vec3 sprite;
uniform vec3 tint;
uniform sampler2D grain;
void main(){
 vec2 xy=gl_PointCoord-.5;
 float dist=dot(xy,xy)*4.;
 if(dist>1.||sprite.x<=.0001)discard;
 float a=1.-smoothstep(.05,.98,dist);
 if(sprite.z>.13){
   vec3 n=texture2D(grain,xy*.46+vec2(sprite.y,.37+sprite.y*.53)).rgb;
   a*=max(.0,a*(.43+n.r)+n.g*1.54-.615);
 }
 gl_FragColor=vec4(tint*vec3(.93+sprite.y*.1-xy.y*.31,.965+sprite.y*.07-xy.y*.215,1.03+sprite.y*.035-xy.y*.11),clamp(a*sprite.x,0.,.91));
 #include <colorspace_fragment>
}`
function particles(parent,maxCount,tint,noise,order){
  const geometry=new T.BufferGeometry()
  const position=new T.BufferAttribute(new Float32Array(3*maxCount),3)
  const custom=new T.BufferAttribute(new Float32Array(3*maxCount),3)
  position.setUsage(T.DynamicDrawUsage)
  custom.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',position)
  geometry.setAttribute('custom',custom)
  const material=new T.ShaderMaterial({
    uniforms:{tint:{value:new T.Color(tint)},grain:{value:noise},focal:{value:700},cap:{value:274}},
    vertexShader:particleVertex,fragmentShader:particleFragment,depthWrite:false,transparent:true
  })
  const mesh=new T.Points(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=order
  parent.add(mesh)
  return {mesh,position,custom,material}
}
// The most particles alive at once at each level of detail, and the widest
// a sprite may be drawn in pixels. Lite (0) is the old spray of round
// sprites at half its counts, with slightly larger, denser sprites to make
// up. Standard (1) and full (2) fly the source model in snow-flow.js:
// `flow` is the most mist, grains and clods alive, and `spray` their sum.
// The widest sprite is a share of the picture's height, so the spray is the
// same shape on a phone and on a tablet.
const flowBudget=[null,[144,632,84],limits]
export const fxBudget=level=>level>0?{spray:flowBudget[level][0]+flowBudget[level][1]+flowBudget[level][2],flow:flowBudget[level],flakes:1800,grains:460,clumps:280,share:1,cap:level>1?.3:.21}:{spray:430,flakes:900,grains:230,clumps:140,share:.5,cap:.13}
export class SnowFX{
  // `field` is the snow field (for the shade the plume casts on it), `light`
  // the offset of the sun from what it lights, and `hero()` the rider model
  // being drawn, so the snow leaves the skis where they really are.
  constructor(parent,c,assets,field,{light,hero}={}){
    this.root=group(parent)
    this.c=c
    this.rng=random(c.seed)
    const tint=['#f7fdff','#eef5ff','#ffe9cf','#fdfdff','#ffe4ea','#acc8fb'][c.m.weather]
    this.field=field
    this.made={tint,noise:assets.noise,light}
    this.hero=hero
    this.stance={spread:0,lead:[0,0],toe:[0,0]}
    this.tracks=new Tracks(this.root,c)
    this.spray=particles(this.root,860,tint,assets.noise,12)
    this.drift=particles(this.root,1800,tint,assets.noise,13)
    this.data=Array.from({length:860},()=>({life:0}))
    this.snow=c.m.snowing??c.m.weather===3
    this.flakes=Array.from({length:1800},()=>[this.rng()*26,this.rng()*19,this.rng()*30,this.rng()])
    // Spindrift: loose grains streaming just above the surface in a gust.
    this.snakes=particles(this.root,460,tint,assets.noise,11)
    this.grains=Array.from({length:460},()=>[this.rng()*44,this.rng()*52,this.rng(),this.rng()])
    // Snow knocked off loaded branches.
    this.shed=particles(this.root,280,tint,assets.noise,12)
    this.clumps=Array.from({length:280},()=>({life:0}))
    this.clump=0
    this.air={x:0,z:-1,speed:0,gust:0}
    this.blowX=this.blowZ=0
    this.i=0
    this.residue=0
    this.contact=put(this.root,new T.PlaneGeometry(1.16,2.12),new T.MeshBasicMaterial({
      map:canvasTexture(128,128,(ctx,w,h)=>{
        const g=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2)
        g.addColorStop(0,'#405474a0');g.addColorStop(.5,'#4b628876');g.addColorStop(1,'#6887ac00')
        ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
      }),
      depthWrite:false,side:T.DoubleSide,transparent:true,opacity:.67,polygonOffset:true,polygonOffsetFactor:-2
    }))
    this.contact.castShadow=false
    this.contact.renderOrder=5
    this.setDetail(1)
  }
  // 0 lite, 1 standard, 2 full. The two spray engines never fly together:
  // a change between lite and the others clears the one being left.
  setDetail(level){
    level=level>=2?2:level>=1||level==null?1:0
    if(level===this.detail)return
    this.detail=level
    const b=this.budget=fxBudget(level)
    for(let i=level?0:b.spray;i<this.data.length;i++)this.data[i].life=0
    for(let i=b.clumps;i<this.clumps.length;i++)this.clumps[i].life=0
    if(level){
      this.spray.mesh.geometry.setDrawRange(0,0)
      this.flow?.setBudget(b.flow)
      this.clouds?.setFull(level>1)
    }else this.clearAir()
  }
  // The source model and its three batches are made the first time they
  // are drawn, so a device that stays on lite never builds or compiles them.
  build(){
    const c=this.c,{tint,noise,light}=this.made,set=c.m.light||lightSets[c.m.weather],sun=sunShade(c)
    this.flow=new SnowFlow(c,{shade:(x,y,d)=>1-sun.at(x,y,-d),budget:this.budget.flow})
    this.clouds=new SnowClouds(this.root,{tint,noise,sunK:clamp(set[11]/3.2,.3,1),
      sunlight:light||vec(set[8]<0?-33:33,set[9]<11.5?12:set[9]>24?26:17,-20)})
    this.clouds.setFull(this.detail>1)
    this.curl=new SnowCurl(this.root,this.clouds.uniforms)
    this.banks=new SnowBanks()
    this.was=vec();this.move=vec()
  }
  // Half the gap between the skis, and how far each boot leads and is toed
  // in, as the model stands this frame. Left ski first, as the rider travels.
  feet(r){
    const hero=this.hero?.(),parts=hero?.parts,out=this.stance
    if(!parts||hero.board||parts.length!==2||!parts[0].base||!parts[1].base)return null
    const flip=r.switch?-1:1,k=hero.root?.scale.x||1
    for(const {s,base} of parts){
      const i=s*flip>0?1:0
      out.lead[i]=-base.position.z*flip*k
      out.toe[i]=base.rotation.y
    }
    out.spread=abs(parts[1].base.position.x-parts[0].base.position.x)*.5*k
    return out
  }
  clearAir(){
    this.flow?.reset()
    this.clouds?.clear()
    if(this.curl)this.curl.mesh.visible=false
    this.field?.powderShade?.clear()
    this.flying=this.seen=false
  }
  // Standard and full detail. The plume also darkens the snow under it,
  // through the small shade map the snow field owns.
  fly(dt,cam,r,high,focal,cap,windX,windZ){
    if(!this.flow)this.build()
    const {flow,clouds}=this,u=clouds.uniforms,shade=this.field?.powderShade
    this.flying=true
    flow.wind.x=windX;flow.wind.z=windZ
    // The banks beside the cut only exist in the shade map.
    flow.banks=shade&&high?this.banks:null
    flow.scale=this.hero?.()?.root?.scale.x||1
    flow.advance(r,dt,high,this.feet(r))
    u.focal.value=focal;u.cap.value=cap
    // A fleck streaks by how fast it crosses the picture, so the camera's
    // own speed is taken off it.
    const seen=u.observer.value
    if(dt>0&&this.seen){
      const v=this.move.subVectors(cam.position,this.was)
      if(v.lengthSq()<max(3,dt*58)**2)seen.lerp(v.multiplyScalar(1/dt).clampLength(0,48),1-Math.exp(-dt*14))
      else seen.set(0,0,0)
    }
    this.seen=true
    this.was.copy(cam.position)
    this.curl.draw(flow,high)
    if(shade){
      shade.begin(r)
      flow.banks?.paint(shade,flow.current,flow.clock)
    }
    clouds.draw(flow,cam,shade)
    shade?.finish()
  }
  reset(){
    this.tracks.reset()
    this.clearAir()
    this.spray.mesh.geometry.setDrawRange(0,0)
    for(const v of this.data)v.life=0
    for(const v of this.clumps)v.life=0
    this.landed=0
    this.residue=this.wake=this.billow=0
  }
  capFor(height){return Math.max(48,Math.round(height*this.budget.cap))}
  // Particles in the air of each kind, whichever engine is flying.
  get live(){
    const n=q=>q.mesh.geometry.drawRange.count
    return {spray:this.detail?this.flow?.live||0:n(this.spray),flakes:n(this.drift),grains:n(this.snakes),clumps:n(this.shed)}
  }
  burst(r,n,depth){
    const rand=this.rng,b=this.budget
    n=Math.ceil(n*b.share)
    for(let j=0;j<n;j++){
      const v=this.data[this.i++%b.spray]
      const a=rand()*6.283,out=1.2+rand()*3.4,cloud=rand()<.55
      v.x=r.x+sin(a)*.3;v.z=-r.d+cos(a)*.5;v.y=r.y+.06
      v.vx=sin(a)*out+sin(r.yaw)*r.speed*.5
      v.vz=cos(a)*out-cos(r.yaw)*r.speed*.5
      v.vy=.9+rand()*2.6
      v.life=v.total=.45+rand()*.5
      v.hang=0
      v.seed=rand()
      v.cloud=cloud
      v.size=cloud?(.2+rand()*.3)*(.6+.3*min(depth,1.8)):.012+rand()**3*.04
      v.grow=2.3;v.drag=1.6
      v.opacity=cloud?(.24+rand()*.26)/(.6+.4*b.share):.6+rand()*.4
    }
  }
  // A branch lets go: a soft cloud that drifts downwind and a few heavier
  // lumps that drop straight through it.
  puff(x,y,z,h=8){
    const rand=this.rng,b=this.budget,n=Math.ceil((5+Math.floor(rand()*5+h*.4))*b.share)
    for(let j=0;j<n;j++){
      const v=this.clumps[this.clump++%b.clumps]
      const lump=j<2
      v.x=x+(rand()-.5)*h*.2;v.y=y+(rand()-.5)*h*.12;v.z=z+(rand()-.5)*h*.2
      v.vx=(rand()-.5)*.7;v.vz=(rand()-.5)*.7;v.vy=-.3-rand()*.9
      v.life=v.total=lump?.9+rand()*.5:1.5+rand()*1.5
      v.cloud=!lump
      v.size=lump?.03+rand()*.05:(.5+rand()*.75)*(.6+h*.045)
      v.opacity=lump?.9:.16+rand()*.2
      v.seed=rand()
    }
  }
  tick(dt,t,cam,r,ride,angle,height,high=true,enabled=true){
    const focal=height*.5/Math.tan(cam.fov*Math.PI/360)
    const c=this.c,rand=this.rng,budget=this.budget,share=budget.share
    // One sample of the course wind at the camera moves every loose particle.
    const air=c.wind.sample(this.windTime??t,cam.position.x,cam.position.z,c.exposure(-cam.position.z),this.air)
    const windX=air.x*air.speed,windZ=air.z*air.speed
    this.blowX+=windX*dt;this.blowZ+=windZ*dt
    this.contact.position.set(r.x,r.ground+.011,-r.d)
    this.contact.rotation.set(ride?r.pitch-Math.PI/2:-Math.PI/2-.043,0,angle,ride?'YXZ':'XYZ')
    this.contact.quaternion.copy(new T.Quaternion().setFromEuler(new T.Euler(ride?r.pitch:-.043,ride?-r.yaw:angle,ride?r.bank:0,ride?'YXZ':'XYZ'))).multiply(new T.Quaternion().setFromAxisAngle(vec(1,0,0),-Math.PI/2))
    this.contact.material.opacity=.61*(1-smooth(0,1.8,r.jump))
    const flow=this.detail>0
    this.spray.mesh.visible=ride&&!flow
    this.tracks.mesh.visible=ride
    if(ride){
      this.tracks.update(r)
      // Skis that came off in a fall cut their own grooves as they slide.
      const gear=r.crash?.gear
      for(let i=0;i<2;i++)this.tracks.groove(gear?.[i],i)
    }
    if(flow){
      if(ride&&enabled)this.fly(dt,cam,r,high,focal,this.capFor(height),windX,windZ)
      else if(this.flying)this.clearAir()
    }else if(ride){
      const k=clamp(r.speed/22)
      const load=clamp(c.m.snow/54)
      // How much snow the edges move: little in a clean carve, a wall of it
      // in a skid, chips and dust on ice, a deep plume in soft snow.
      const ice=r.ice||0,soft=r.soft||0,slip=r.slip||0,down=r.down>0?1:0,wet=r.wet||0
      const p=clamp(.5*r.carve+.3*abs(r.edge)*(r.load||1)+r.land*1.19+r.off*.82+.35*abs(r.skid||0)+.62*slip+down)
      const depth=(.6+load*.8)*(c.mode==='free'?1.37:1)*(1+.9*soft+.5*r.off+1.6*(r.sink||0))*(1-.72*ice)*(1-.3*wet)
      const rate=(108+598*p+315*r.land+500*down)*k*(r.board?1.22:1)*(high?1:.55)*(.59+depth*.51)*(1-.45*ice)
      if(r.contact&&enabled)this.residue+=rate*share*(1+.5*clamp(1.3*max(slip,abs(r.skid||0))+r.brake))*dt
      // The moment of landing throws a ring of snow out from under the feet.
      if(r.land>.3&&this.landed<.12&&enabled)this.burst(r,22+Math.round(40*r.land*(.5+depth*.5)),depth)
      this.landed=r.land
      const ca=cos(r.yaw),sa=sin(r.yaw)
      // A carving edge throws a narrow rooster tail up and back off the
      // tail of the ski. A skid ploughs a low, wide wall of snow ahead of
      // the skis and to the outside of the turn.
      const wall=clamp(1.3*max(slip,abs(r.skid||0))+r.brake+down)
      const dry=(1-ice)*(1-wet),deep=min(depth,1.8)
      // Deep, soft snow lifts a cloud that hangs; packed snow only a brief curl.
      const mistShare=clamp(.1+.2*soft+.8*(r.sink||0)+.1*wall+.15*r.off)*dry
      while(this.residue>=1){
        this.residue--
        const v=this.data[this.i++%budget.spray]
        let s=rand()<.5?-1:1
        if(rand()<abs(r.edge)*.86)s=-Math.sign(r.edge)
        // Wet snow comes off the edge in heavy clots, not in a cloud.
        const splash=rand()<(.46*(1-.8*ice)+.2*soft)*(1-.65*wet)
        const mist=splash&&rand()<mistShare
        const offset=s*((r.board?.125:.224)+abs(r.skid||0)*rand()*.54)+down*(rand()-.5)*1.1
        const back=.12+.62*rand()+r.speed*dt*rand()
        v.x=r.x+ca*offset-back*sa;v.z=-r.d+sa*offset+back*ca
        v.y=r.y+.03-back*sin(r.pitch)+r.bank*offset
        // A slow skid only lifts a low puff off the edge; the wall of snow needs speed.
        const force=(.28+p*.88+.36*r.land)*k*(.45+.55*clamp(r.speed/16))
        const throwX=(.5+rand()*rand()*5.4)*s*force*mix(.5,1.35,wall)
        const throwZ=mix(.34+rand()*.3,.6+rand()*.42,wall)*r.speed
        v.vx=throwX*ca+throwZ*sa
        v.vz=throwX*sa-throwZ*ca
        v.vy=throwZ*sin(r.pitch)+(.7+rand()*3.5)*force*(.72+depth*.32)*mix(1.25,.82,wall)
        if(mist){v.vx*=.85;v.vz*=.85;v.vy=.35+v.vy*.4}
        // In deep or soft snow the cloud hangs and billows for a second or
        // more. On hardpack and ice it is gone almost at once.
        v.hang=mist?clamp(load*depth*(.5+.5*p)+.5*soft)*dry:0
        v.life=v.total=mist?.7+rand()*.6+v.hang*(.5+rand()*.9):splash?.32+rand()*.38+.15*soft+.1*load:.33+rand()*.42+load*.14
        v.seed=rand()
        v.cloud=splash
        // A curl is small, dense and bright and opens as it slows. The mist
        // behind it is wide and thin.
        v.size=mist?(.3+rand()*.3)*(.6+.4*deep):splash?(.15+rand()*.2)*(.7+.45*deep)*(.6+.6*p)*(1+.45*wall):(.009+rand()**3*.041)*(1+1.6*wet)
        v.grow=mist?1.9+.8*v.hang:2.1
        v.drag=mist?1.2+.9*v.hang:2.6
        v.opacity=mist?(.16+rand()*.15)*(.75+.25*deep)/(.6+.4*share):splash?(.36+rand()*.3)/(.6+.4*share):.56+rand()*.43
      }
      // The cloud itself. A turn at speed in deep or soft snow throws a few
      // big, soft puffs to the outside that rise to the hip or the shoulder,
      // hang for a second and go with the wind. Running straight leaves a
      // lower plume behind, and packed snow gives a smaller spray.
      const turn=clamp(.8*abs(r.edge)*(r.load||1)+.8*wall+.3*r.carve)
      const deepK=clamp(.75*soft+4*(r.sink||0)+.5*r.off)*dry
      const puffs=r.contact&&enabled?k*((10+38*turn)*deepK+22*turn*(1-deepK)*(1-.7*ice)*(1-wet)):0
      this.billow=(this.billow||0)+puffs*share*dt
      while(this.billow>=1){
        this.billow--
        const v=this.data[this.i++%budget.spray]
        const s=abs(r.edge)>.08?-Math.sign(r.edge):rand()<.5?-1:1
        const offset=s*(.2+rand()*.4),back=.15+.75*rand()
        v.x=r.x+ca*offset-back*sa;v.z=-r.d+sa*offset+back*ca
        v.y=r.y+.1+rand()*.22
        // It keeps most of the rider's speed, so it opens beside and behind
        // them where it can be seen, and is not left in the camera's face.
        const out=(1.1+rand()*2.7)*s*(.3+.7*turn)*(.5+.5*k),keep=(.7+rand()*.2)*r.speed
        v.vx=out*ca+keep*sa;v.vz=out*sa-keep*ca
        v.vy=(1.4+rand()*2.3)*(.45+.55*turn)*mix(.6,1,deepK)
        v.hang=mix(.3,1,deepK)
        v.life=v.total=(.75+rand()*.6)*mix(.62,1.25,deepK)
        v.cloud=true;v.seed=rand()
        v.size=(.46+rand()*.36)*mix(.44,1,deepK)*(.55+.45*turn);v.grow=2.6;v.drag=1
        v.opacity=(.24+rand()*.18)*mix(.85,1.1,deepK)/(.6+.4*share)
      }
      // Sunk in loose snow, the legs push a bow wave that boils up round the shins.
      const sunk=r.contact&&enabled?clamp((r.sink||0)*7)*clamp(r.speed/5):0
      this.wake=(this.wake||0)+sunk*150*share*dt
      while(this.wake>=1){
        this.wake--
        const v=this.data[this.i++%budget.spray]
        const side=(rand()-.5)*.62,ahead=.05+rand()*.55
        v.x=r.x+ca*side+ahead*sa;v.z=-r.d+sa*side-ahead*ca
        v.y=r.y+.04+rand()*.2
        const keep=(.72+rand()*.2)*r.speed,out=(rand()-.5)*2.6+side*3
        v.vx=keep*sa+out*ca;v.vz=-keep*ca+out*sa
        v.vy=.5+rand()*1.5
        v.hang=0;v.cloud=true;v.seed=rand()
        v.life=v.total=.22+rand()*.25
        v.size=(.1+rand()*.12)*(1+1.5*sunk*.25);v.grow=1.5;v.drag=2.4
        v.opacity=(.3+rand()*.25)*sunk/(.6+.4*share)
      }
      const spray=this.spray
      let count=0
      for(const v of this.data){
        v.life-=dt
        if(v.life<=0)continue
        const age=1-v.life/v.total
        const hang=v.hang||0
        v.vy-=dt*(v.cloud?5.9*(1-.5*min(1,hang)):9.81)
        const drag=1-min(.9,(v.cloud?v.drag:.28)*dt)
        if(v.cloud){v.vx=windX+(v.vx-windX)*drag;v.vz=windZ+(v.vz-windZ)*drag}
        else{v.vx*=drag;v.vz*=drag}
        v.x+=v.vx*dt;v.y+=v.vy*dt;v.z+=v.vz*dt
        if(v.vy<0&&v.y<r.y-1.44-abs(r.d+v.z)*.83){v.life=0;continue}
        spray.position.setXYZ(count,v.x,v.y,v.z)
        spray.custom.setXYZ(count++,v.size*(v.cloud?.5+age*v.grow:1),v.opacity*(1-age*age)*smooth(.0,.068,age),v.seed)
      }
      spray.position.needsUpdate=spray.custom.needsUpdate=true
      spray.mesh.geometry.setDrawRange(0,count)
      spray.material.uniforms.focal.value=focal
    }
    const cap=this.capFor(height)
    for(const q of [this.spray,this.drift,this.snakes,this.shed])q.material.uniforms.cap.value=cap
    const drift=this.drift
    let count=enabled?(this.snow?(high?1800:890):high?210:100):0
    count=Math.round(clamp(count*(.82+c.m.snow/83)*share,0,budget.flakes))
    const flake=1.6-.6*share
    drift.material.uniforms.focal.value=focal
    const sx=cam.position.x,sy=cam.position.y,sz=cam.position.z
    const modulo=(x,span)=>x-span*Math.floor(x/span)
    // Dendrites fall at about half a metre a second and rimed flakes at
    // about one, so even a moderate wind carries them nearly sideways.
    const blowX=this.blowX,blowZ=this.blowZ
    for(let i=0;i<count;i++){
      const [x,y,z,k]=this.flakes[i]
      const carry=.72+.5*k
      const px=modulo(x+blowX*carry+sin(t*.84+k*5)*.34-sx,26)-13
      const py=modulo(y-(.46+.72*k)*t-sy,19)-10
      const pz=modulo(z+blowZ*carry-sz,30)-26
      const alpha=clamp((pz+26)/3)*(.26+.57*k)
      drift.position.setXYZ(i,sx+px,sy+py,sz+pz)
      drift.custom.setXYZ(i,((this.snow?.017:.009)+k*.025)*flake,alpha,k)
    }
    drift.mesh.geometry.setDrawRange(0,count)
    drift.position.needsUpdate=drift.custom.needsUpdate=true
    // Snow snakes. Transport starts near 6 m/s and loose, deep snow feeds it.
    const snakes=this.snakes
    const blowing=enabled?clamp((air.speed-driftThreshold)/3.4)*clamp(.5+c.m.snow/46):0
    let live=0
    if(blowing>.01){
      const total=Math.round((high?460:170)*share)
      snakes.material.uniforms.focal.value=focal
      const ax=-air.z,az=air.x
      for(let i=0;i<total;i++){
        const [x,z,k,j]=this.grains[i]
        const carry=.7+.5*k
        const px=modulo(x+blowX*carry-sx,44)-22
        const pz=modulo(z+blowZ*carry-sz,52)-41
        const wx=sx+px,wz=sz+pz
        const band=smooth(.3,.92,.5+.5*sin((wx*ax+wz*az)*.42+t*.55+1.7*sin((wx*air.x+wz*air.z)*.11+j*3)))
        const fade=clamp((pz+41)/6)*clamp((11-pz)/5)*clamp((22-abs(px))/5)
        const alpha=blowing*band*fade*(.07+.19*k)*mix(.25,1,c.exposure(-wz))*flake
        if(alpha<.004)continue
        snakes.position.setXYZ(live,wx,c.heightAt(wx,-wz)+.06+j*j*.5+.05*sin(t*3.1+k*9),wz)
        snakes.custom.setXYZ(live++,.42+.66*j,alpha,k)
      }
      snakes.position.needsUpdate=snakes.custom.needsUpdate=true
    }
    snakes.mesh.geometry.setDrawRange(0,live)
    const shed=this.shed
    let falling=0
    shed.material.uniforms.focal.value=focal
    for(const v of this.clumps){
      if(v.life<=0)continue
      v.life-=dt
      if(v.life<=0)continue
      const age=1-v.life/v.total
      if(v.cloud){
        const ease=1-.8*dt
        v.vx=windX+(v.vx-windX)*ease;v.vz=windZ+(v.vz-windZ)*ease
        v.vy=Math.max(-1.5,v.vy-1.9*dt)
      }else v.vy-=9.81*dt
      v.x+=v.vx*dt;v.y+=v.vy*dt;v.z+=v.vz*dt
      shed.position.setXYZ(falling,v.x,v.y,v.z)
      shed.custom.setXYZ(falling++,v.size*(v.cloud?.5+age*1.7:1),v.opacity*(1-age*age)*smooth(0,.1,age),v.seed)
    }
    shed.position.needsUpdate=shed.custom.needsUpdate=true
    shed.mesh.geometry.setDrawRange(0,falling)
  }
  dispose(){disposeTree(this.root)}
}
