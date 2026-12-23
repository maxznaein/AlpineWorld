// What a lesson sets out on the piste (lesson.js `layout`): cones, flags,
// bamboo poles, a box and a line dyed into the snow, and the coach standing
// beside the try that is being ridden. Everything static is one mesh; the
// coach is a second one that walks on to the next try.
import * as T from 'three'
import {Parts,group,disposeTree} from './mesh.js'
import {palette} from './folk.js'
import {batch,person,flush} from './crowd-rig.js'
import {HEAD,WIDTH} from './crowd-pose.js'
import {show,standing} from './rescue.js'
const {atan2,sin,cos,min,max,hypot,abs}=Math
const orange='#f26a1b',red='#d6202f',blue='#1f5fd1',white='#eef3f8',bamboo='#d9b45a',dye='#2a63d8',dark='#20252c'
// The coaches as the piste crowd dresses people (crowd-people.js): Dad in shop green with his beard, Lena in the club's navy,
// the physio in a borrowed white shell.
const kit={dad:[8,8,14,15],lena:[1,6,14,15],marta:[9,6,13,15]}

// Children of about 1.2 m: the crowd's own, small, in a snowplough, with their eyes on whoever teaches them.
const pupils=[[2,5,12],[6,1,15],[7,8,14]],turned=new T.Quaternion(),euler=new T.Euler(),o=new T.Object3D()
const wrap=a=>atan2(sin(a),cos(a))
export class Children{
  constructor(parent){this.root=group(parent);this.mesh=batch(this.root,0,true,pupils.length,palette)}
  begin(){this.mesh.count=0}
  // Pupil i on the snow at (x, y, d), facing `yaw` (0 is up the hill), looking at the teacher's face at (tx, ty, td);
  // `speed` in m/s.
  add(i,x,y,d,yaw,pitch,tx,ty,td,t=0,speed=0){
    const m=this.mesh,size=.72+.03*i
    o.position.set(x,y,-d);o.rotation.set(pitch,yaw,0,'YXZ');o.scale.setScalar(size);o.updateMatrix()
    // The light near body is plenty for them: the finest is kept for grown-ups close by.
    this.root.userData.finest=4
    person(m,o.matrix,[...pupils[i],31],t+i*2,min(1,speed/8),0,true)
    const far=max(.5,hypot(tx-x,td-d)),up=atan2(ty-(y+1.62*size),far),side=min(1.2,max(-1.2,wrap(atan2(tx-x,d-td)-yaw)))
    turned.setFromEuler(euler.set(-up-pitch,side+.06*sin(t*.7+i*2),0,'YXZ')).toArray(m.userData.crowd.bones.image.data,4*WIDTH*(m.count-1)+8*HEAD)
  }
  end(){flush([this.mesh])}
}

export class LessonView{
  constructor(scene,c,run){
    this.c=c;this.run=run
    this.root=group(scene)
    const mat=this.mat=new T.MeshLambertMaterial({vertexColors:true})
    const b=new Parts(),h=(x,d)=>c.heightAt(x,d)
    // A dyed stripe laid on the snow in short pieces, so it follows the ground.
    const stripe=(x0,d0,x1,d1,w=.14)=>{
      const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,d1-d0)/1.2))
      for(let i=0;i<n;i++){
        const x=x0+(x1-x0)*(i+.5)/n,d=d0+(d1-d0)*(i+.5)/n,len=Math.hypot(x1-x0,d1-d0)/n+.04
        b.block(dye,x,h(x,d)+.015,-d,w,.025,len,0,0,-atan2(x1-x0,d1-d0))
      }
    }
    for(const s of run.drill.stations)for(const m of s.marks){
      const {d,x}=m
      if(m.type==='cone')b.add(new T.ConeGeometry(.21,.56,10),orange,x,h(x,d)+.28,-d).block(white,x,h(x,d)+.36,-d,.15,.06,.15)
      else if(m.type==='flag'){
        // A short stubby gate flag, panel towards the piste.
        const y=h(x,d),col=m.side>0?red:blue
        b.bar(dark,.022,[x,y,-d],[x,y+1.5,-d]).block(col,x-m.side*.28,y+1.25,-d,.52,.4,.02)
      }else if(m.type==='pole'){
        const y=h(x,d)
        b.bar(bamboo,.02,[x,y,-d],[x,y+1.7,-d]).block(red,x,y+1.62,-d,.05,.16,.05)
      }else if(m.type==='box'){
        const {d0,d1,w}=m
        stripe(x-w,d0,x-w,d1);stripe(x+w,d0,x+w,d1);stripe(x-w,d1,x+w,d1)
      }else if(m.type==='line')stripe(x-m.w,d,x+m.w,d,.24)
    }
    this.marks=b.parts.length?b.mesh(this.root,mat):null
    // `coach` is where the coach stands; the body is one of the crowd's. Lena teaches the ski club, so some of it is there.
    this.coach=group(this.root)
    this.folk=batch(this.root,2,true,1,palette)
    this.club=run.item.coach==='lena'?new Children(this.root):null
    this.clock=0;this.o=new T.Object3D()
    this.at=-1
    this.place()
  }
  // The coach stands at the edge beside the try being ridden, looking up the piste at the rider.
  place(){
    const k=Math.min(this.run.drill.k,this.run.drill.stations.length-1),s=this.run.drill.stations[k]
    this.at=this.run.drill.k
    const m=s?.marks.find(m=>m.type==='coach')
    this.coach.visible=!!m
    if(!m)return
    this.out=Math.sign(m.x-this.c.center(m.d))||1
    this.coach.position.set(m.x,this.c.heightAt(m.x,m.d)+.01,-m.d)
  }
  frame(w,dt,r,freeze){
    if(this.run.drill.k!==this.at)this.place()
    if(!freeze)this.clock+=dt
    const {c,o,folk,club,clock:t}=this,at=this.coach.position,near=this.coach.visible&&abs(r.d+at.z)<150
    folk.count=0;club?.begin()
    if(near){
      const dx=r.x-at.x,dz=-r.d-at.z,yaw=min(.6,max(-.6,atan2(dx,dz)*.6))
      o.position.copy(at);o.rotation.set(0,yaw,0);o.updateMatrix()
      show(folk,o.matrix,kit[this.run.item.coach]||kit.lena,standing([-atan2(r.y+1.4-at.y-1.6,max(1,hypot(dx,dz))),min(1.1,max(-1.1,wrap(atan2(dx,dz)-yaw)))],t))
      // In a half ring below her, skis across the hill so that nobody slides away.
      club&&[[-.8,1.6],[.35,2.4],[1.35,1.5]].forEach(([q,down],i)=>{
        const x=at.x+this.out*q,d=down-at.z,to=atan2(at.x-x,d+at.z),yaw=to+this.out*.75,fx=sin(yaw)*.5,fz=cos(yaw)*.5
        club.add(i,x,c.heightAt(x,d)+.01,d,yaw,-atan2(c.heightAt(x+fx,d-fz)-c.heightAt(x-fx,d+fz),1),at.x,at.y+1.55,-at.z,t)
      })
    }
    flush([folk]);club?.end()
    return false
  }
  dispose(){disposeTree(this.root)}
}
