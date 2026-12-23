import * as T from 'three'
import {fleeAt} from './fauna-herd.js'
import {animalSites} from './fauna-sites.js'
import {FaunaForms} from './fauna-form.js'

// A few low contrast imprints on the drawn snow. A shaded inner bowl and a pale
// leading lip read as hollows, unlike dark discs; all prints share one draw.
function prints(parent){
  const pos=[],color=[],idx=[],n=8
  // Two splayed toes make one split hoof, not a boot-shaped oval.
  for(const toe of [-1,1]){
    const base=pos.length/3
    pos.push(toe*.025,.002,0);color.push(.54,.61,.69)
    for(const outer of [false,true])for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n,k=outer?1:.66,z=Math.sin(a)*.074*k
      pos.push(toe*(.026+.1*z)+Math.cos(a)*.021*k,outer?.012:.006,z)
      const light=outer?.85+.13*Math.cos(a):.61+.07*Math.cos(a)
      color.push(light*.97,light,Math.min(1,light*1.04))
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n,v=1+base
      idx.push(base,v+j,v+i,v+i,v+j,v+n+i,v+j,v+n+j,v+n+i)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(color,3))
  g.setIndex(idx);g.computeVertexNormals()
  const mesh=new T.InstancedMesh(g,new T.MeshLambertMaterial({vertexColors:true}),28)
  mesh.count=0;mesh.frustumCulled=false;parent.add(mesh)
  return mesh
}
function imprint(p,ground){
  const {x,d,yaw=0,scale=1}=p,z=-d,h=.12
  const up=new T.Vector3((ground(x-h,z)-ground(x+h,z))/(2*h),1,(ground(x,z-h)-ground(x,z+h))/(2*h)).normalize()
  const fore=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw)).projectOnPlane(up).normalize(),side=new T.Vector3().crossVectors(up,fore)
  return new T.Matrix4().makeBasis(side,up,fore).scale(new T.Vector3(scale,scale,scale)).setPosition(x,ground(x,z)+.012,z)
}
const dog=k=>k==='dog'||k==='rescueDog'
const clamp=v=>Math.max(0,Math.min(1,v))
const ease=u=>u*u*(3-2*u)
const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t
// The trained dog never runs at the skier. On noticing a local passer-by,
// it checks a little patch of snow on the sled's already validated side
// and returns to the handler. No clear corridor: search on the spot.
function patrolPose(s,t){
  const dx=s.roamX||0,dd=s.roamD||0,len=Math.hypot(dx,dd),normal=s.yaw||0
  const face=s.lookYaw??normal,out=len?Math.atan2(dx,-dd):face,back=out+Math.PI
  const f=t<1?0:t<2.8?ease((t-1)/1.8):t<4.8?1:t<6.6?1-ease((t-4.8)/1.8):0
  const angle=t<.4?turn(normal,face,ease(t/.4)):t<1?turn(face,out,ease((t-.4)/.6)):t<4.1?out:t<4.8?turn(out,back,ease((t-4.1)/.7)):t<6.6?back:turn(back,normal,ease(clamp((t-6.6)/.7)))
  const sniff=t>=2.8&&t<4.1,pose=sniff?'sniff':len&&(t>=1&&t<2.8||t>=4.8&&t<6.6)?'trot':t<.5?'greet':'stand'
  return {x:s.x+dx*f,d:s.d+dd*f,travel:len*(t<4.8?f:2-f),angle:len?angle:turn(normal,face,ease(clamp(t/.4))*(1-ease(clamp((t-4.1)/2)))),pose,alert:0,lower:0}
}
// Translation and leg phase use the same distance. Pause to look first; the
// dog turns while stopped rather than flipping around in the middle of a step.
export function animalMotion(s,t,now,near,r,calm){
  const hare=s.kind==='hare',hound=dog(s.kind),phase=s.phase||0
  const browsing=clock=>ease(clamp((Math.sin(.22*clock+phase)+.2)/.60))
  let x=s.x,d=s.d,angle=s.yaw||0,travel=0,alert=0,lower=hound||hare?0:browsing(now)
  let pose=hare?'upright':Math.sin(.22*now+phase)>.15?'graze':'stand'
  if(hound){
    const age=now-s.searchAt
    if(!calm&&age>=0&&age<7.4)return patrolPose(s,age)
    const k=s.searchAt!=null&&!calm?(age-7.4)%26:(now+phase)%26,dx=s.roamX||0,dd=s.roamD||0,len=Math.hypot(dx,dd)
    pose=k<9?'sit':k<18?'lie':'stand'
    if(len&&!calm&&k>=18&&k<25){
      const dest=Math.atan2(dx,-dd),f=k<19?0:k<21?ease((k-19)/2):k<22?1:k<24?1-ease((k-22)/2):0
      x+=dx*f;d+=dd*f
      angle=k<19?turn(angle,dest,ease(k-18)):k<21?dest:k<22?turn(dest,dest+Math.PI,ease(k-21)):k<24?dest+Math.PI:turn(dest+Math.PI,angle,ease(k-24))
      travel=len*(k<22?f:2-f)
      if(k>=19&&k<21||k>=22&&k<24)pose='trot'
    }else if(near!=null&&near<5&&r){pose='greet';angle=Math.atan2(r.x-x,d-r.d)}
  }else if(s.fledAt!=null){
    const wait=hare?.16:.13
    alert=ease(clamp(t/wait))
    lower=hare?0:browsing(s.fledAt)*(1-alert)
    const q=clamp((t-wait)/(1-wait)),f=q*q*(3-2*q)
    travel=f*Math.hypot(s.dx||0,s.dd||0);x+=f*(s.dx||0);d+=f*(s.dd||0)
    angle=turn(angle,Math.atan2(s.dx||0,-(s.dd||0)),alert)
    pose=t<=wait?'alert':q>=1?'stand':hare?'bound':'walk'
  }
  return {x,d,angle,travel,alert,lower,pose}
}
export class Animals{
  constructor(w,sites){
    const c=w.c,g=this.ground=w.scenery.ground
    this.sites=sites??animalSites(c,w.scenery.sections.map(q=>q.plan),w.lift.chairs.crowd.plan.list,w.scenery.forest.sections,g)
    this.root=new T.Group();w.scene.add(this.root)
    this.pv=new T.Matrix4();this.frustum=new T.Frustum();this.eye=new T.Sphere(new T.Vector3(),1)
    this.media=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
    // Bound the whole short escape corridor so off-screen actors never pose,
    // change their timers, upload instance data or query ground per frame.
    for(const s of this.sites){
      const pts=s.points??[s,{x:s.x+(s.dx||s.roamX||0),d:s.d+(s.dd||s.roamD||0),y:s.y}]
      const box=new T.Box3()
      for(const p of pts)box.expandByPoint(new T.Vector3(p.x,p.y??g(p.x,-p.d),-p.d))
      s.bound=box.expandByScalar(s.points ? .2 : 1.8).getBoundingSphere(new T.Sphere())
    }
  }
  update(w,r,freeze){
    const cam=w.camera,now=w.mode==='ride'&&Number.isFinite(r?.time)?r.time:w.time,calm=w.calm||w.vrView||w.renderer?.xr?.isPresenting||this.media?.matches
    const reset=now<this.last;this.last=now;this.root.visible=true
    cam.updateWorldMatrix(true,false)
    this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
    if(reset)for(const s of this.sites)if(s.herd)s.herd.at=undefined
    let n=0,mask=0
    for(let i=0;i<this.sites.length;i++){
      const s=this.sites[i],track=s.kind==='tracks',hound=dog(s.kind),far=track?40:hound?102:s.kind==='hare'?65:205
      if(reset){s.fledAt=undefined;s.progress=0;s.called=false;s.searchAt=undefined;s.visit=false}
      if(cam.position.distanceToSquared(s.bound.center)>(s.bound.radius+far)**2||!this.frustum.intersectsSphere(s.bound))continue
      if(track){
        mask|=1<<i
        if(!s.matrices)s.matrices=s.points.map(p=>imprint(p,this.ground))
        continue
      }
      const near=r&&Math.hypot(s.x-r.x,s.d-r.d),hare=s.kind==='hare'
      const active=w.mode==='ride'&&!calm&&!w.vrView&&!freeze
      if(s.kind==='rescueDog'&&active&&near!=null){
        if(near>18)s.visit=false
        const k=(s.searchAt!=null?now-s.searchAt-7.4:now+(s.phase||0))%26
        if(!s.visit&&near<12&&(s.searchAt==null||now-s.searchAt>10)&&(!(s.roamX||s.roamD)||k<18||k>=25)){
          s.visit=true;s.searchAt=now;s.lookYaw=Math.atan2(r.x-s.x,s.d-r.d)
        }
      }
      if(!hound&&s.fledAt==null)s.fledAt=fleeAt(s,now,near,!active)
      const duration=hare?1.6:6.5
      if(calm&&s.fledAt!=null)s.fledAt=now-(s.progress||0)*duration
      const t=s.progress=s.fledAt==null?0:clamp((now-s.fledAt)/duration)
      if(hare&&t>=1)continue
      const sim=calm?0:now,phase=s.phase||0
      const {x,d,angle,travel,alert,lower,pose}=animalMotion(s,t,sim,near,r,calm),z=-d,y=s.y??this.ground(x,z)
      const ball=this.eye;ball.center.set(x,y+.55,z);ball.radius=1.7
      if(!this.frustum.intersectsSphere(ball)||r&&Math.hypot(x-r.x,d-r.d)<1.35)continue
      const detail=cam.position.distanceToSquared(ball.center)<(hare?12:25)**2
      if(n===0){this.forms??=new FaunaForms(this.root);this.forms.begin()}
      this.forms.animal({kind:s.kind,x,y,z,angle,pose,time:sim,phase,scale:s.scale??1,near:detail,travel,alert,lower,ground:s.y==null?this.ground:null,snow:+(w.c.m.snowing??w.c.m.weather===3)});n++
      if(hound&&near!=null&&near<5&&!calm&&!freeze&&pose==='greet'&&!s.called){
        s.called=true
        const sound=w.localAmbience
        if(sound?.enabled&&sound.ctx&&sound.volume>0&&!globalThis.document?.hidden)sound.thump?.(180,86,.026,.12)
      }
    }
    if(this.forms){if(n)this.forms.end();this.forms.mesh.visible=n>0}
    if(mask!==this.mask){
      if(mask&&!this.tracks)this.tracks=prints(this.root)
      if(this.tracks){
        let k=0
        this.sites.forEach((s,i)=>{if(mask&(1<<i))for(const m of s.matrices)if(k<28)this.tracks.setMatrixAt(k++,m)})
        this.tracks.count=k;this.tracks.visible=k>0;this.tracks.instanceMatrix.needsUpdate=true
      }
      this.mask=mask
    }
  }
  dispose(){
    this.forms?.dispose()
    if(this.tracks){this.tracks.geometry.dispose();this.tracks.material.dispose();this.tracks.dispose()}
    this.root.removeFromParent()
  }
}
export function updateAnimals(w,r,freeze=false){
  if(!w.localAmbience||w.rung>1||!w.c||w.c.m.dark||w.c.open||!w.animals&&(!w.scenery?.ground||!w.lift?.chairs?.crowd?.plan)){if(w.animals)w.animals.root.visible=false;return}
  ;(w.animals??=new Animals(w)).update(w,r,freeze)
}
