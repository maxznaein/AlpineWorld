// What the ski-based co-op jobs leave on the piste: the three posts of a
// patrol sweep, the class that follows an instructor, the crate of a
// delivery and the probe flags of a snow survey.
import * as T from 'three'
import {Parts,group,put,disposeTree,loft} from './mesh.js'
import {Children} from './lesson-view.js'
import {roles} from './resort.js'
const {atan2,sin,cos,hypot}=Math
const orange='#f4791f',dark='#202a32',steel='#8f99a3',white='#edf3f9',glass='#2c4c69'

// A panel hung on the same post even in flat light. Both faces are present
// without introducing another draw or a transparent/two-sided material.
function panel(b,points,front,back=front){
  for(const [reverse,paint] of [[false,front],[true,back]]){
    const ix=[]
    for(let i=1;i<points.length-1;i++)ix.push(0,reverse?i+1:i,reverse?i:i+1)
    const p=new Float32Array(points.flatMap(([x,y,z])=>[x,y,reverse?z-.002:z]))
    b.add(new T.BufferGeometry().setIndex(ix).setAttribute('position',new T.BufferAttribute(p,3)),paint)
  }
}
function post(side,fine){
  const b=new Parts(),x=-side*.42
  b.bar(steel,.045,[0,0,0],[0,2.58,0],.039,6)
   .bar(dark,.068,[0,2.55,0],[0,2.69,0],.075,6)
  const sign=(width,height,depth,paint)=>{
    const a=width/2,c=height/2,k=.075
    panel(b,[[x-a+k,2.2-c,depth],[x+a-k,2.2-c,depth],[x+a,2.2-c+k,depth],[x+a,2.2+c-k,depth],[x+a-k,2.2+c,depth],[x-a+k,2.2+c,depth],[x-a,2.2+c-k,depth],[x-a,2.2-c+k,depth]],paint,'#495c6b')
  }
  sign(.84,.5,.017,'#a6b4bf');sign(.75,.41,.022,orange)
  // High contrast wayfinding chevron, in the original checked-half direction.
  for(const f of [-1,1]){
    const z=f>0?.033:.009,uv=[[-.095,-.11],[.01,-.11],[.15,0],[.01,.11],[-.095,.11],[.048,0]]
    const g=new T.BufferGeometry().setIndex(f*side>0?[0,1,5,1,2,5,2,3,5,3,4,5]:[0,5,1,1,5,2,2,5,3,3,5,4])
      .setAttribute('position',new T.Float32BufferAttribute(uv.flatMap(([u,v])=>[x+u*side,2.2+v,z]),3))
    b.add(g,white)
  }
  if(fine){
    b.bar('#63717d',.079,[0,0,0],[0,.21,0],.067,8)
    b.bar(orange,.048,[0,.42,0],[0,.54,0],.048,8)
    for(const u of [-.28,.28])b.add(new T.CircleGeometry(.025,6),steel,x+u,2.2,.029)
  }
  return b.geo()
}
function flags(c,fine){
  const b=new Parts()
  for(let d=60;d<c.length-40;d+=55)for(const s of [-1,1]){
    const x=c.center(d)+s*c.half(d)*.72,y=c.heightAt(x,d),z=-d
    b.bar(steel,.014,[x,y,z],[x,y+1.25,z],.012,6)
    const p=[[x,y+1.035,z],[x+.119,y+1.052,z+.014],[x+.26,y+1.094,z+.035],[x+.26,y+1.184,z+.035],[x+.117,y+1.197,z+.018],[x,y+1.205,z]]
    panel(b,p,roles.survey.color,'#73bad7')
    if(fine){
      b.bar('#bf7839',.018,[x,y+.94,z],[x,y+1.192,z],.018,6)
      panel(b,[[x+.058,y+1.084,z+.014],[x+.21,y+1.114,z+.037],[x+.21,y+1.135,z+.037],[x+.058,y+1.104,z+.014]],white)
    }
  }
  return b.geo()
}
function crate(fine){
  const b=new Parts()
  // A compact, latched timber case, with a harness against the back and
  // an outward-facing painted service label and dry/rubber bumpers.
  b.block('#946c44',0,0,0,.34,.30,.2,.017,0,0,0,1)
   .block('#af8252',0,.071,.098,.304,.124,.012)
   .block('#3c4348',0,.124,0,.322,.033,.204)
   .block('#e78c32',0,-.018,.107,.104,.058,.008)
   .block('#343b40',0,.104,.111,.077,.027,.014)
  for(const s of [-1,1]){
    b.block('#454748',s*.121,0,.107,.027,.279,.012)
     .block('#a8b4be',s*.121,.035,.114,.041,.04,.012)
     .block('#313940',s*.12,0,-.108,.037,.27,.018)
  }
  if(fine){
    for(const v of [-.087,-.051,.012,.058])b.block('#6e5035',0,v,.105,.212,.004,.003)
    for(const x of [-.032,.032])b.block(white,x,-.018,.114,.015,.027,.005)
    for(const s of [-1,1])b.block(steel,s*.169,.088,0,.008,.038,.074)
  }
  return b.geo()
}
export class DutyView{
  constructor(scene,c,run){
    this.c=c;this.run=run
    this.root=group(scene)
    this.mat=new T.MeshLambertMaterial({vertexColors:true})
    this.models=[];this.lamps=[];this.lampState=[]
    if(run.kind==='scout'){
      this.model(fine=>{
        const all=new Parts()
        for(const p of run.posts)all.add(post(p.side,fine),null,p.x,c.heightAt(p.x,p.d),-p.d)
        return all.geo()
      })
      const orb=new T.SphereGeometry(.13,8,6) // exact old lamp anchor and colours
      for(const p of run.posts){
        this.lamps.push(put(this.root,orb,new T.MeshBasicMaterial({color:roles.scout.color}),p.x,c.heightAt(p.x,p.d)+2.82,-p.d))
      }
    }
    this.class=run.kind==='school'?new Children(this.root):null
    this.trail=[]
    if(run.kind==='supplies'){
      this.crate=this.model(crate)
      this.crate.rotation.order='YXZ'
    }
    if(run.kind==='survey')this.model(fine=>flags(c,fine))
  }
  model(build){
    const low=build(false),m=put(this.root,low,this.mat)
    this.models.push({m,low,build,high:null})
    return m
  }
  detail(w){
    // Medium and Eco share one lean mesh. Never build the larger mesh
    // for a low preset, and never rebuild geometry while that tier stays set.
    const fine=w.rung===0||w.rung===1
    if(this.fine===fine)return
    this.fine=fine
    for(const p of this.models)p.m.geometry=fine?(p.high??=p.build(true)):p.low
  }
  frame(w,dt,r){
    const c=this.c,run=this.run
    this.detail(w)
    for(const [i,lamp] of this.lamps.entries()){
      const s=run.posts[i].passed
      if(this.lampState[i]===s)continue
      this.lampState[i]=s
      lamp.material.color.set(s>0?'#58e08a':s<0?'#ff5a4d':roles.scout.color)
    }
    if(this.class){
      const last=this.trail.at(-1)
      if(!last||hypot(r.x-last[0],r.d-last[1])>=1){this.trail.push([r.x,r.d]);if(this.trail.length>40)this.trail.shift()}
      this.class.begin()
      for(let i=0;i<3;i++){
        const at=this.trail.length-1-(5+i*4),p=this.trail[at],q=this.trail[at+1]
        if(!p)continue
        // Each pupil snowploughs a touch wide of the line in front.
        const x=p[0]+sin(p[1]*.21+i*2)*.35,y=c.heightAt(x,p[1])
        this.class.add(i,x,y+.01,p[1],-atan2(q[0]-p[0],q[1]-p[1])+Math.PI,atan2(y-c.heightAt(x,p[1]+1),1),r.x,r.y+1.5,r.d,w.time||0,r.speed)
      }
      this.class.end()
    }
    if(this.crate){
      const y=r.yaw
      this.crate.position.set(r.x-sin(y)*.24,r.y+1.16*(w.riderScale||1)+r.jump,-r.d+cos(y)*.24)
      this.crate.rotation.set(r.pitch,-y,r.bank)
      this.crate.visible=w.cameraMode!=='eyes'&&!(r.down>0)
    }
    return false
  }
  dispose(){
    for(const p of this.models)for(const g of [p.low,p.high])if(g&&g!==p.m.geometry)g.dispose()
    if(!this.models.length&&!this.lamps.length)this.mat.dispose()
    disposeTree(this.root)
  }
}
