import * as T from 'three'
import {group,put,disposeTree,canvasTexture,vec} from './mesh.js'
import {random,mix,clamp,smooth} from './trails.js'
const {abs,cos,sin,min,max}=Math
const step=(e,x)=>x<e?0:1

// A track is a pair of shallow, broken grooves. The local pressure widens
// the displaced snow and the texture repeats along the actual travel path.
class Tracks{
  constructor(parent,c){
    this.course=c
    // Berm height: a hint on hardpack, a real raised lip in deep snow.
    this.berm=.012+.085*clamp(c.m.snow/55)
    const rand=random(c.seed*3)
    const map=canvasTexture(160,384,(ctx,w,h)=>{
      const pixels=ctx.createImageData(w,h)
      const pow=clamp(c.m.snow/55)
      // Coarse clump cells so the berm breaks into chunks like real pushed powder.
      const cw=10,ch=12,cells=Array.from({length:(w/cw|0)*(h/ch|0)},rand)
      const clump=(i,j)=>cells[((j/ch|0)%(h/ch|0))*(w/cw|0)+(i/cw|0)]
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const wave=cos(j*.03272)*.042+sin(j*.1473)*.014+.012*sin(j*.31)
        const grit=rand(),lump=clump(i+((j/ch|0)%2)*5,j),u=i/w*2-1+wave+(grit-.5)*(.08+pow*.1)+(lump-.5)*.09
        const side=abs(u)
        const trough=1-smooth(.18,.66,side)
        const wall=Math.exp(-((side-.55)**2)*45)*(u<0?1:.55)
        const ridge=Math.exp(-((side-.76)**2)*70)*(.55+.6*lump)
        const spill=(1-smooth(.84,1,side))*smooth(.78,.86,side)*step(.58,lump*.7+grit*.3)
        const a=min(1,(.52*trough+.4*wall)*(.62+.38*pow)+.8*ridge+.75*spill)*(.9+.1*cos(j*.049))
        // Trough and shaded wall pick up blue skylight; rims catch the sun.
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
    this.reset()
  }
  reset(){this.last=null;this.i=0;this.pos.array.fill(0);this.pos.needsUpdate=true}
  update(r) {
    if(!r.contact||r.d<.28){this.last=null;return}
    const last=this.last
    if(last&&r.d-last.d<.156)return
    const angle=r.yaw,baseX=r.x-.32*sin(angle),baseD=r.d-.32*cos(angle)
    const rows=[]
    for(const s of r.board?[0]:[-1,1]){
      const shift=cos(r.skid||0)
      const disp=(.191+.019*clamp(r.speed/17)+.094*r.brake-.019*r.tuck)*s*shift
      const displaced=.24*abs(r.skid||0)+.043*r.carve+.056*r.land
      const size=(r.board?.209:.103)+displaced*(r.board?1.95:.61)+.018*sin(r.length*2.6+s)+this.berm*(r.board?.9:.45)
      const row=[]
      // Four points across: raised berm, trough floor, trough floor, raised berm.
      const lift=this.berm*(.55+.45*min(1,size/.2))
      for(const [t,u,up] of [[-1,0,lift],[-.42,.29,0],[.42,.71,0],[1,1,lift]]){
        const x=baseX+(disp+t*size)*cos(angle),d=baseD-(disp+t*size)*sin(angle)
        const y=this.course.heightAt(x,d)+.014+up
        row.push([x,y,-d,u,r.length*.82+s*.31])
      }
      if(last&&last.rows.length===(r.board?1:2)&&r.d-last.d<6){
        const a=last.rows[rows.length]
        for(let q=0;q<3;q++){
          for(const [x,y,z,u,v] of [a[q],a[q+1],row[q],row[q],a[q+1],row[q+1]]){
            this.pos.setXYZ(this.i,x,y,z)
            this.uv.setXY(this.i,u,v)
            this.i=(this.i+1)%this.pos.count
          }
        }
      }
      rows.push(row)
    }
    this.last={d:r.d,rows}
    this.pos.needsUpdate=this.uv.needsUpdate=true
  }
}
const particleVertex=`
attribute vec3 custom;
uniform float focal;
varying vec3 sprite;
void main(){
 vec4 pt=modelViewMatrix*vec4(position,1.);
 float size=custom.x*focal/max(.25,-pt.z);
 gl_PointSize=clamp(size,1.1,274.);
 sprite=vec3(custom.y*smoothstep(.24,1.18,-pt.z),custom.z,custom.x);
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
 gl_FragColor=vec4(tint*vec3(.95+sprite.y*.08-xy.y*.30,.975+sprite.y*.06-xy.y*.21,1.03+sprite.y*.03-xy.y*.11),clamp(a*sprite.x,0.,.91));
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
    uniforms:{tint:{value:new T.Color(tint)},grain:{value:noise},focal:{value:700}},
    vertexShader:particleVertex,fragmentShader:particleFragment,depthWrite:false,transparent:true
  })
  const mesh=new T.Points(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=order
  parent.add(mesh)
  return {mesh,position,custom,material}
}
export class SnowFX{
  constructor(parent,c,assets){
    this.root=group(parent)
    this.c=c
    this.rng=random(c.seed)
    const tint=['#f7fdff','#eef5ff','#ffe9cf','#fdfdff','#ffe4ea','#acc8fb'][c.m.weather]
    this.tracks=new Tracks(this.root,c)
    this.spray=particles(this.root,860,tint,assets.noise,12)
    this.drift=particles(this.root,1800,tint,assets.noise,13)
    this.data=Array.from({length:860},()=>({life:0}))
    this.snow=c.m.weather===3
    this.flakes=Array.from({length:1800},()=>[this.rng()*26,this.rng()*19,this.rng()*30,this.rng()])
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
  }
  reset(){
    this.tracks.reset()
    this.spray.mesh.geometry.setDrawRange(0,0)
    for(const v of this.data)v.life=0
    this.residue=0
  }
  tick(dt,t,cam,r,ride,angle,height,high=true,enabled=true){
    const focal=height*.5/Math.tan(cam.fov*Math.PI/360)
    const c=this.c,rand=this.rng
    this.contact.position.set(r.x,r.ground+.011,-r.d)
    this.contact.rotation.set(ride?r.pitch-Math.PI/2:-Math.PI/2-.043,0,angle,ride?'YXZ':'XYZ')
    this.contact.quaternion.copy(new T.Quaternion().setFromEuler(new T.Euler(ride?r.pitch:-.043,ride?-r.yaw:angle,ride?r.bank:0,ride?'YXZ':'XYZ'))).multiply(new T.Quaternion().setFromAxisAngle(vec(1,0,0),-Math.PI/2))
    this.contact.material.opacity=.61*(1-smooth(0,1.8,r.jump))
    this.spray.mesh.visible=ride
    this.tracks.mesh.visible=ride
    if(ride){
      this.tracks.update(r)
      const k=clamp(r.speed/22)
      const load=clamp(c.m.snow/54)
      const p=clamp(.74*r.carve+.34*abs(r.edge)+r.land*1.19+r.off*.82+.35*abs(r.skid||0))
      const depth=(.6+load*.8)*(c.mode==='free'?1.37:1)
      const rate=(108+598*p+315*r.land)*k*(r.board?1.22:1)*(high?1:.55)*(.59+depth*.51)
      if(r.contact&&enabled)this.residue+=rate*dt
      const ca=cos(r.yaw),sa=sin(r.yaw)
      while(this.residue>=1){
        this.residue--
        const v=this.data[this.i++%this.data.length]
        let s=rand()<.5?-1:1
        if(rand()<abs(r.edge)*.86)s=-Math.sign(r.edge)
        const splash=rand()<.396
        const offset=s*((r.board?.125:.224)+abs(r.skid||0)*rand()*.54)
        const back=.21+.53*rand()+r.speed*dt*rand()
        v.x=r.x+ca*offset-back*sa;v.z=-r.d+sa*offset+back*ca
        v.y=r.y+.068-back*sin(r.pitch)+r.bank*offset
        const force=(.28+p*.88+.36*r.land)*k
        const throwX=(.78+rand()*5.14)*s*force
        const throwZ=(.20+rand()*.48)*r.speed
        v.vx=throwX*ca+throwZ*sa
        v.vz=throwX*sa-throwZ*ca
        v.vy=throwZ*sin(r.pitch)+(.78+rand()*3.77)*force*(.72+depth*.32)
        // Deep snow clouds hang and billow for a second or more, like a real powder plume.
        v.hang=splash?load*depth*(.5+.5*p):0
        v.life=v.total=.33+rand()*.42+load*.14+v.hang*(.45+rand()*.7)
        v.seed=rand()
        v.cloud=splash
        v.size=splash?(.32+rand()*.64)*(.53+depth*.59)*(.48+p*.88):(.009+rand()**3*.041)
        v.opacity=splash?(.139+rand()*.28)*(.73+depth*.34):.56+rand()*.43
      }
      const spray=this.spray
      let count=0
      for(const v of this.data){
        v.life-=dt
        if(v.life<=0)continue
        const age=1-v.life/v.total
        v.vy-=dt*(v.cloud?5.9*(1-.5*min(1,v.hang)):9.81)
        const drag=1-(v.cloud?.89+.9*v.hang:.28)*dt
        v.vx*=drag;v.vz*=drag
        v.x+=v.vx*dt;v.y+=v.vy*dt;v.z+=v.vz*dt
        if(v.vy<0&&v.y<r.y-1.44-abs(r.d+v.z)*.83){v.life=0;continue}
        spray.position.setXYZ(count,v.x,v.y,v.z)
        spray.custom.setXYZ(count++,v.size*(v.cloud?.38+age*(2.22+1.4*v.hang):1),v.opacity*(1-age*age)*smooth(.0,.068,age),v.seed)
      }
      spray.position.needsUpdate=spray.custom.needsUpdate=true
      spray.mesh.geometry.setDrawRange(0,count)
      spray.material.uniforms.focal.value=focal
    }
    const drift=this.drift
    let count=enabled?(this.snow?(high?1800:890):high?210:100):0
    count=Math.round(clamp(count*(.82+c.m.snow/83),0,1800))
    drift.material.uniforms.focal.value=focal
    const sx=cam.position.x,sy=cam.position.y,sz=cam.position.z
    const modulo=(x,span)=>x-span*Math.floor(x/span)
    for(let i=0;i<count;i++){
      const [x,y,z,k]=this.flakes[i]
      const px=modulo(x+t*(.58+k*.73)+sin(t*.84+k*5)*.34-sx,26)-13
      const py=modulo(y-(.79+k)*t-sy,19)-10
      const pz=modulo(z-sz+t*.14,30)-26
      const alpha=clamp((pz+26)/3)*(.26+.57*k)
      drift.position.setXYZ(i,sx+px,sy+py,sz+pz)
      drift.custom.setXYZ(i,(this.snow?.017:.009)+k*.025,alpha,k)
    }
    drift.mesh.geometry.setDrawRange(0,count)
    drift.position.needsUpdate=drift.custom.needsUpdate=true
  }
  dispose(){disposeTree(this.root)}
}
