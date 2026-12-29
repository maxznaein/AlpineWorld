// Draws the wing (open-wing.js): the blue arch, the rings to land on, the wing itself with its lines, and the camera behind it.
import * as T from 'three'
import {Parts,group,put,disposeTree} from './mesh.js'
import {arch} from './open-zipline-view.js'
import {clamp,damp,mix,smooth} from './trails.js'
import {wing} from './open-wing.js'
import {WING} from './wing-mesh.js'
const {sin,cos,PI}=Math

const blue='#2389d8',white='#ffffff',red='#d6202a',dark='#20262d'
// Where a line meets the belly of the cloth: `u` across from tip to tip, `v` back along it. The same arc as art/wing.py.
const place=(u,v)=>{
  const a=u*1.02,c=2*(1-.38*u*u)
  return [4.1*sin(a),1.7+4.1*cos(a),-.55*c+c*v+.12*u*u]
}
function canopy(){
  const read=(k,Kind)=>new Kind(Uint8Array.from(atob(WING[k]),q=>q.charCodeAt(0)).buffer),g=new T.BufferGeometry(),tint=new T.Color()
  const color=Float32Array.from(read('color',Uint8Array),v=>v/255)
  for(let i=0;i<color.length;i+=3)tint.setRGB(color[i],color[i+1],color[i+2],T.SRGBColorSpace).toArray(color,i)
  g.setAttribute('position',new T.BufferAttribute(Float32Array.from(read('position',Int16Array),v=>v*WING.step),3))
  g.setAttribute('normal',new T.BufferAttribute(read('normal',Int8Array),3,true));g.setAttribute('color',new T.BufferAttribute(color,3));g.setIndex(new T.BufferAttribute(read('index',Uint16Array),1))
  return g
}

export class WingView{
  constructor(world,c,flight){
    this.world=world;this.c=c;this.flight=flight;this.open=0;this.far=0
    this.root=group(world.scene);this.root.name='wing'
    this.mat=new T.MeshLambertMaterial({vertexColors:true});this.cloth=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
    const [d,x]=wing.from
    arch(this.root,this.mat,c,{x,d,y:c.heightAt(x,d)},wing.head,wing.half,4.7,blue,'FLY',white)
    put(this.root,this.rings(),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}))
    // The wing hangs from the rider's shoulders: `lift` swings it up from behind them.
    this.rig=group(this.root);this.lift=group(this.rig,0,1.3,0);this.lift.position.y=1.3
    this.sail=group(this.lift,0,-1.3,0)
    put(this.sail,canopy(),this.cloth)
    const lines=new Parts()
    for(const s of [-1,1])for(const u of [.12,.4,.68,.96])for(const v of [.12,.7])lines.bar(dark,.008,[.2*s,1.35,0],place(u*s,v),.008,3)
    put(this.sail,lines.geo(),this.mat);this.rig.visible=false
  }
  // Red and white rings painted on the snow, over its bumps.
  rings(){
    const [d0,x0]=wing.to,pos=[],color=[],index=[],n=48,tint=new T.Color()
    let inner=0
    for(const [k,outer] of wing.rings.entries()){
      const steps=Math.ceil((outer-inner)/2)
      for(let j=0;j<steps;j++)for(let i=0;i<n;i++){
        const from=pos.length/3
        tint.set(k%2?white:red)
        for(const [a,b] of [[i,j],[i+1,j],[i,j+1],[i+1,j+1]]){
          const r=mix(inner,outer,b/steps),x=x0+r*sin(a/n*2*PI),d=d0+r*cos(a/n*2*PI)
          pos.push(x,this.c.heightAt(x,d)+.1,-d);color.push(tint.r,tint.g,tint.b)
        }
        index.push(from,from+1,from+2,from+1,from+3,from+2)
      }
      inner=outer
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(color,3));g.setIndex(index);g.computeVertexNormals()
    return g
  }
  update(r,dt){
    const w=this.flight,{rig,lift,sail}=this
    // It fills while the skis run, and drops behind the rider after the landing.
    this.open=clamp(this.open+(w.on?dt/1.1:-dt/.8));this.far=damp(this.far,w.on?1:0,1.8,dt)
    if(!(rig.visible=this.open>0&&this.world.cameraMode!=='eyes'))return
    const k=smooth(0,1,this.open)
    rig.position.set(r.x,r.y,-r.d);rig.rotation.set(0,-r.yaw,r.bank,'YXZ')
    // Small and low behind the rider first, so that it never sweeps through the camera.
    lift.scale.setScalar(.12+.88*k);lift.rotation.x=1.2*(1-k)+.012*sin(w.time*2.1);lift.rotation.z=.02*sin(w.time*1.3)
    sail.scale.set(.35+.65*k,1,1-.05*(w.pull||0))
  }
  // The camera of the ride goes back until the wing is in the picture.
  get follows(){return this.far>.01}
  behind(draw,r){
    const cam=this.world.camera,p=cam.position.clone(),q=cam.quaternion.clone(),k=smooth(0,1,this.far),a=r.yaw*.85
    return (...args)=>{
      const x=r.x-12.5*sin(a),d=r.d-12.5*cos(a),y=Math.max(r.y+5.2,this.c.heightAt(x,d)+1.6)
      cam.position.set(x,y,-d);cam.lookAt(r.x+6*sin(a),r.y+1.9,-(r.d+6*cos(a)));cam.rotateZ(-.12*r.bank)
      cam.position.lerpVectors(p,cam.position.clone(),k);cam.quaternion.slerpQuaternions(q,cam.quaternion.clone(),k);cam.updateMatrixWorld()
      try{draw(...args)}finally{cam.position.copy(p);cam.quaternion.copy(q);cam.updateMatrixWorld()}
    }
  }
  dispose(){disposeTree(this.root)}
}
