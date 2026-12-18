// What the ski-based co-op jobs leave on the piste: the three posts of a
// patrol sweep, the class that follows an instructor, the crate of a
// delivery and the probe flags of a snow survey.
import * as T from 'three'
import {Parts,group,put,disposeTree} from './mesh.js'
import {figure} from './rescue.js'
import {roles} from './resort.js'
const {atan2,sin,cos,hypot}=Math
const orange='#f4791f',dark='#1c1f24',steel='#8f99a3',white='#e8eef5'

function post(side){
  const b=new Parts()
  b.bar(orange,.045,[0,0,0],[0,2.6,0]).block(dark,0,2.62,0,.12,.06,.12)
   .block(white,side*-.42,2.2,0,.84,.5,.03).block(orange,side*-.42,2.2,.02,.7,.36,.02)
  // A chevron pointing to the half of the piste the post is checked from.
  for(const k of [-1,1])b.block(white,side*-.42+side*.08,2.2+k*.07,.035,.3,.07,.02,0,0,0,side*k*-.6)
  return b.geo()
}
const kids=[['#e24a3b','#1c2230','#f2c21b'],['#2f7fd0','#20242c','#e8eef5'],['#3aa66a','#1c2230','#c4202b']]

export class DutyView{
  constructor(scene,c,run){
    this.c=c;this.run=run
    this.root=group(scene)
    const mat=this.mat=new T.MeshLambertMaterial({vertexColors:true})
    this.lamps=[]
    if(run.kind==='scout')for(const p of run.posts){
      const y=c.heightAt(p.x,p.d)
      put(this.root,post(p.side),mat,p.x,y,-p.d)
      const lamp=put(this.root,new T.SphereGeometry(.13,10,8),new T.MeshBasicMaterial({color:roles.scout.color}),p.x,y+2.82,-p.d)
      this.lamps.push(lamp)
    }
    // The class: three small riders who take the instructor's line a few metres behind.
    this.class=[]
    this.trail=[]
    if(run.kind==='school')for(const [i,k] of kids.entries()){
      const m=put(this.root,figure(i===1?'board':'queue',...k),mat)
      m.scale.setScalar(.72+.06*i)
      m.visible=false
      this.class.push(m)
    }
    if(run.kind==='supplies'){
      const b=new Parts()
      b.block('#8a6a43',0,0,0,.34,.3,.2,.02).block(steel,0,0,.105,.3,.05,.01).block(orange,0,.09,.105,.12,.08,.012)
      this.crate=put(this.root,b.geo(),mat)
      this.crate.rotation.order='YXZ'
    }
    if(run.kind==='survey'){
      // Probe flags down both edges mark where the samples are wanted.
      const b=new Parts()
      for(let d=60;d<c.length-40;d+=55)for(const s of [-1,1]){
        const x=c.center(d)+s*c.half(d)*.72,y=c.heightAt(x,d)
        b.bar(steel,.014,[x,y,-d],[x,y+1.25,-d]).block(roles.survey.color,x+.13,y+1.12,-d,.26,.17,.012)
      }
      put(this.root,b.geo(),mat)
    }
  }
  frame(w,dt,r){
    const c=this.c,run=this.run
    for(const [i,lamp] of this.lamps.entries()){
      const s=run.posts[i].passed
      lamp.material.color.set(s>0?'#58e08a':s<0?'#ff5a4d':roles.scout.color)
    }
    if(this.class.length){
      const last=this.trail.at(-1)
      if(!last||hypot(r.x-last[0],r.d-last[1])>=1){this.trail.push([r.x,r.d]);if(this.trail.length>40)this.trail.shift()}
      for(const [i,m] of this.class.entries()){
        const at=this.trail.length-1-(5+i*4),p=this.trail[at],q=this.trail[at+1]
        m.visible=!!p
        if(!p)continue
        // Each pupil snowploughs a touch wide of the line in front.
        const wide=sin(p[1]*.21+i*2)*.35
        m.position.set(p[0]+wide,c.heightAt(p[0]+wide,p[1])+.01,-p[1])
        m.rotation.y=-atan2(q[0]-p[0],q[1]-p[1])+Math.PI
      }
    }
    if(this.crate){
      const y=r.yaw
      this.crate.position.set(r.x-sin(y)*.24,r.y+1.16*(w.riderScale||1)+r.jump,-r.d+cos(y)*.24)
      this.crate.rotation.set(r.pitch,-y,r.bank)
      this.crate.visible=w.cameraMode!=='eyes'&&!(r.down>0)
    }
    return false
  }
  dispose(){disposeTree(this.root)}
}
