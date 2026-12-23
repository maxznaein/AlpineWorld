// What a side job (side-jobs.js) puts on the piste: the people of the piste crowd, a child of the ski school, the lost
// thing, a camera and small flags to find the place by. A rescue is drawn by rescue.js.
import * as T from 'three'
import {Parts,group,put,loft,disposeTree} from './mesh.js'
import {palette} from './folk.js'
import {batch,flush} from './crowd-rig.js'
import {RescueView,show,standing} from './rescue.js'
import {Children} from './lesson-view.js'
const {atan2,sin,cos,min,max,hypot,abs,PI}=Math
const clamp=(v,a,b)=>max(a,min(b,v))
// As the crowd dresses them: patrol yellow, ski school, and two people on a day out.
const looks={net:[11,3,12,15],child:[10,9,12,15],photo:[3,8,14,15],lost:[1,3,12,15]}

export class SideView{
  constructor(scene,c,job){
    this.c=c;this.job=job;this.root=group(scene);this.clock=0
    this.cam=new T.Vector3();this.back=new T.Vector3();this.ease=0
    if(job.rescue){this.rescue=new RescueView(this.root,c,job.rescue);return}
    this.o=new T.Object3D();this.v=new T.Vector3()
    const mat=new T.MeshLambertMaterial({vertexColors:true}),b=new Parts(),{at}=job
    // Bamboo and a pennant, as the resort marks things.
    const flag=(x,d)=>{const y=c.heightAt(x,d);b.bar('#d9b45a',.016,[x,y-.1,-d],[x,y+1.45,-d]).block('#f26a1b',x+.17,y+1.32,-d,.32,.2,.012)}
    if(job.kind==='lost'||job.kind==='child')flag(at.x+.7,at.d)
    if(job.kind==='photo')for(const s of [-1,1]){const d=at.d-12;flag(c.center(d)+s*c.half(d)*.4,d)}
    if(b.parts.length)b.mesh(this.root,mat)
    if(job.kind==='lost')this.item=put(this.root,thing(job.thing),mat)
    if(job.kind==='photo')this.item=put(this.root,camera(),mat)
    this.folk=batch(this.root,2,true,1,palette)
    if(job.kid)this.kids=new Children(this.root)
  }
  // Someone on their feet at p, turned to the piste, with their eyes on the rider. `hands` puts the hands elsewhere.
  stand(p,look,r,hands){
    const {c,o,clock:t}=this,y=c.heightAt(p.x,p.d),dx=r.x-p.x,dz=p.d-r.d,far=max(1,hypot(dx,dz)),yaw=atan2(dx,dz)
    const pose=standing([clamp(atan2(y+1.58-(r.y+1.4),far),-.35,.6),0],t)
    if(hands){pose.hand=hands;if(hands[0][1]>1.4)pose.elbow=[[-.45,-1,-.1],[.45,-1,-.1]]}
    o.position.set(p.x,y+.01,-p.d);o.rotation.set(0,yaw,0);o.updateMatrix()
    show(this.folk,o.matrix,look,pose)
  }
  frame(w,dt,r,freeze){
    const {c,job,clock:t}=this,motion=freeze?0:dt
    this.clock+=motion
    if(this.rescue)return this.tow(w,motion,r,freeze)
    const {kind,at}=job,done=job.phase==='done'
    this.folk.count=0
    const who=kind==='lost'?job.owner:kind==='child'?job.home:at
    if(abs(r.d-who.d)<170){
      const wave=done||kind==='lost'&&job.held&&who.d-r.d>12
      const up=[[-.27,.93,.17],[.36+.10*sin(t*7),1.84,.14]]
      // The camera is at the eye until the picture is taken.
      const aim=kind==='photo'&&job.phase==='go'
      this.stand(who,looks[kind],r,aim?[[-.10,1.52,.27],[.10,1.52,.27]]:wave?up:null)
      if(kind==='photo'){
        this.item.position.copy(this.v.set(aim?0:.17,aim?1.585:1.12,aim?.25:.33).applyMatrix4(this.o.matrix))
        this.item.quaternion.copy(this.o.quaternion)
      }
    }
    flush([this.folk])
    if(kind==='lost'){
      this.item.visible=!job.held||done
      const p=done?who:at,x=p.x-(done?p.side*.9:0),d=p.d
      this.item.position.set(x,c.heightAt(x,d)+.03,-d)
    }
    if(this.kids){
      const k=job.kid,x=k.x,d=k.d,y=c.heightAt(x,d),dx=k.q[0]-x,dd=k.q[1]-d,run=hypot(dx,dd)||1
      const yaw=atan2(dx/run,-dd/run),to=done?job.home:r
      this.kids.begin()
      if(abs(r.d-d)<170)this.kids.add(0,x,y+.01,d,yaw,atan2(y-c.heightAt(x+dx/run,d+dd/run),1),to.x,(to===r?r.y:c.heightAt(to.x,to.d))+1.5,to.d,t,k.speed)
      this.kids.end()
    }
    return false
  }
  // Once the sled has been handed over it stays where it was, and the camera comes back behind the rider without a jump.
  tow(w,dt,r,freeze){
    const {cam,back,job}=this,left=job.left
    cam.copy(w.camera.position)
    this.rescue.frame(w,dt,left||r,freeze,!!left)
    if(!left){back.subVectors(w.camera.position,cam);this.ease=1}
    else if((this.ease*=Math.exp(-3*dt))>.01)w.camera.position.addScaledVector(back,this.ease)
    return false
  }
  dispose(){disposeTree(this.root)}
}
export function thing(kind){
  const b=new Parts()
  // Lofts run along y with their depth in z, so laid down (rotateX) the top faces up.
  const lay=(rows,n,color,x=0,ry=0)=>b.add(loft(rows,n).rotateX(PI/2).rotateY(ry).translate(x,0,0),color)
  if(kind==='ski'){
    lay([[-.80,.012,.004],[-.78,.036,.006],[-.70,.045,.007],[0,.034,.012],[.60,.050,.007],[.70,.046,.006,-.016],[.77,.030,.005,-.045],[.80,.008,.004,-.062]],12,'#d8362f',0,.5)
    for(const [z,l,h] of [[.10,.11,.05],[-.20,.13,.06]])b.block('#1b232d',sin(.5)*z,.012+h/2,cos(.5)*z,.062,h,l,.012,0,.5).block('#c9d2da',sin(.5)*z,.014+h,cos(.5)*z,.036,.012,l*.6,.004,0,.5)
    return b.geo()
  }
  // A mitten: cuff, palm and fingers in one piece, and the thumb.
  lay([[-.13,.052,.030],[-.10,.056,.034],[-.055,.045,.030]],18,'#1b232d')
  lay([[-.07,.040,.026],[-.04,.047,.031],[.02,.055,.034],[.07,.050,.031],[.105,.034,.023],[.12,.010,.008]],18,'#c8372d')
  lay([[-.03,.020,.018],[.02,.021,.019],[.05,.015,.014],[.06,.004,.004]],12,'#c8372d',.055,.45)
  return b.geo().translate(0,.03,0)
}
function camera(){
  return new Parts().block('#15191f',0,0,0,.145,.09,.06,.012).block('#15191f',0,.055,0,.055,.035,.05,.008)
    .bar('#1d2229',.036,[0,0,.02],[0,0,.13],.04,14).bar('#5f7487',.03,[0,0,.128],[0,0,.133],.03,14).geo()
}
